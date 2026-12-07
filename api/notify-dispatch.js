/**
 * Drains public.notification_outbox (filled by DB triggers on report
 * status changes and new reports inside a citizen's watched area).
 *
 * Callers:
 *   - Vercel Cron (Authorization: Bearer $CRON_SECRET) — daily backstop
 *   - Admin clients right after they change a report (admin JWT)
 * Anyone else gets 401/403. Uses the service-role key server-side only.
 *
 * Channels: email (SMTP_*; respects profiles.email_updates) and web push
 * (VAPID_PUBLIC_KEY/VITE_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY). Missing
 * config simply skips that channel. Failed rows are retried up to 5 times.
 */
import nodemailer from 'nodemailer';
import { bearerToken, isAdminSession, safeEqual, serviceRest, publicOrigin } from './_auth.js';

const BATCH = 50;
const STATUS_LABEL = {
  pending: 'Received',
  verified: 'Verified by the community',
  'in-progress': 'Work started',
  resolved: 'Fixed',
  rejected: 'Rejected',
};

function smtpTransport() {
  const host = process.env.SMTP_HOST;
  if (!host || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
}

async function pushClient() {
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return null;
  try {
    const mod = await import('web-push');
    const wp = mod.default || mod;
    wp.setVapidDetails(`mailto:${process.env.VAPID_CONTACT || 'info@civiceye.co.in'}`, pub, priv);
    return wp;
  } catch {
    return null;
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function messageFor(row, origin) {
  const p = row.payload || {};
  const link = `${origin}/report/${row.report_id}`;
  const code = p.code ? `${p.code} · ` : '';
  let title;
  let body;
  if (row.kind === 'status_change') {
    title = `${code}${STATUS_LABEL[p.status] || p.status}: ${p.title}`;
    body = p.status === 'rejected' && p.rejection_reason ? `Reason: ${p.rejection_reason}` : `Your report at ${p.location || 'your location'} is now "${STATUS_LABEL[p.status] || p.status}".`;
  } else if (row.kind === 'area_new_report') {
    title = `New report near you: ${p.title}`;
    body = `${p.category || 'Issue'} reported at ${p.location || 'a watched area'}.`;
  } else {
    title = `${code}${STATUS_LABEL[p.status] || p.status} near you: ${p.title}`;
    body = `A report in an area you watch changed status.`;
  }
  return { title: title.slice(0, 140), body: body.slice(0, 300), link };
}

async function authorised(req) {
  const token = bearerToken(req);
  if (!token) return false;
  if (process.env.CRON_SECRET && safeEqual(token, process.env.CRON_SECRET)) return true;
  return isAdminSession(token);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!(await authorised(req))) return res.status(401).json({ error: 'Not authorised.' });

  const list = await serviceRest(
    `notification_outbox?select=id,user_id,report_id,kind,payload,attempts&sent_at=is.null&attempts=lt.5&order=created_at.asc&limit=${BATCH}`,
  );
  if (!list) return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' });
  if (!list.ok) return res.status(502).json({ error: 'Could not read the outbox.' });
  const rows = await list.json();
  if (!rows.length) return res.status(200).json({ sent: 0, failed: 0 });

  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const inList = `(${userIds.join(',')})`;
  const [profRes, pushRes] = await Promise.all([
    serviceRest(`profiles?select=id,email,email_updates&id=in.${inList}`),
    serviceRest(`push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=in.${inList}`),
  ]);
  const profiles = new Map(((profRes && profRes.ok && (await profRes.json())) || []).map((p) => [p.id, p]));
  const pushes = (pushRes && pushRes.ok && (await pushRes.json())) || [];

  const mailer = smtpTransport();
  const push = await pushClient();
  if (!mailer && !push) {
    // Keep the queue intact until a channel is configured.
    return res.status(200).json({ sent: 0, failed: 0, queued: rows.length, note: 'No SMTP or VAPID configured.' });
  }
  const from = process.env.SMTP_FROM || 'CivicEye <info@civiceye.co.in>';
  const origin = publicOrigin(req);
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    const msg = messageFor(row, origin);
    const prof = profiles.get(row.user_id);
    const errors = [];
    let delivered = false;
    if (mailer && prof?.email && prof.email_updates !== false) {
      try {
        await mailer.sendMail({
          from,
          to: prof.email,
          subject: msg.title,
          text: `${msg.body}\n\nTrack it: ${msg.link}\n\nManage alerts: ${origin}/account`,
          html: `<p>${esc(msg.body)}</p><p><a href="${esc(msg.link)}">View the report</a></p><p style="color:#64748b;font-size:12px">Manage alerts at <a href="${esc(origin)}/account">${esc(origin)}/account</a></p>`,
        });
        delivered = true;
      } catch (e) {
        errors.push(`email: ${e?.message || e}`);
      }
    }
    if (push) {
      for (const s of pushes.filter((p) => p.user_id === row.user_id)) {
        try {
          await push.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: msg.title, body: msg.body, url: msg.link }), { TTL: 86400 });
          delivered = true;
        } catch (e) {
          if (e?.statusCode === 404 || e?.statusCode === 410) {
            await serviceRest(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
          } else errors.push(`push: ${e?.message || e}`);
        }
      }
    }
    // No channel configured / opted out → mark handled so it isn't retried forever.
    const done = delivered || errors.length === 0;
    await serviceRest(`notification_outbox?id=eq.${row.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(done ? { sent_at: new Date().toISOString(), attempts: row.attempts + 1, last_error: null } : { attempts: row.attempts + 1, last_error: errors.join('; ').slice(0, 500) }),
    });
    if (done) sent++;
    else failed++;
  }
  return res.status(200).json({ sent, failed, email: Boolean(mailer), push: Boolean(push) });
}
