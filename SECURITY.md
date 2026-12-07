# CivicEye — Security & key handling

This file covers the fixes from the Dec 2026 API-key and SEO audits, and the
steps you still have to do in the dashboards. Code can't do those steps for you.

## The one rule

> **Anything prefixed `VITE_` ends up in the public JavaScript bundle.**
> Anyone can open DevTools and copy it. Only public values may use `VITE_`.

| Public (may be `VITE_`) | Private (server only, **no** `VITE_`) |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (only safe because RLS is on) | `ROBOFLOW_API_KEY` (Vercel env + Worker secret) |
| `VITE_GOOGLE_MAPS_API_KEY` (only safe when referrer- and API-restricted) | `HF_API_TOKEN` |
| `VITE_EMAILJS_PUBLIC_KEY` (restrict origins in EmailJS) | `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `LLM_API_KEY` |
| Feature flags and URLs (`VITE_ROBOFLOW_ENABLED`, `VITE_ROBOFLOW_PROXY_URL`, `VITE_HF_ENABLED`, …) | `SMTP_*`, `EMAIL_WEBHOOK_SECRET`, `AUTHORITY_INBOUND_SECRET` |
| | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `DEBUG_ACCESS_KEY`, `VERCEL_DRAIN_SECRET` |

`npm run build` now runs `scripts/check-bundle-secrets.mjs`. The build fails
if a known secret format, or the value of any private-looking env var, shows
up in `dist/`. It also warns if a secret-looking variable starts with `VITE_`.

## What changed in code

| Issue | Fix |
|---|---|
| `VITE_EMAIL_WEBHOOK_SECRET` was readable in the bundle | Removed from the frontend. `/api/report-resolved` now checks the admin's Supabase session (`is_admin()`) and reads the report and reporter email from the DB itself. `EMAIL_WEBHOOK_SECRET` is now server-to-server only, compared in constant time. |
| `(import.meta as any)?.env` inlined **every** `VITE_` var into the bundle | Removed. Only named, public vars are referenced. |
| `VITE_ROBOFLOW_API_KEY` was sent from the browser in the request body | The frontend never holds or sends a key. `/api/roboflow` and the Worker ignore any `api_key` in the body and use only their own secret. Both require a signed-in user and are rate-limited. Model names are validated and can be allow-listed. |
| Worker allowed CORS `*` and anonymous use | CORS is limited to `ALLOWED_ORIGINS`. Sign-in is checked when `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set on the Worker. |
| `VITE_HF_API_TOKEN` was used straight from the browser | New `/api/huggingface` proxy holds `HF_API_TOKEN` server-side (sign-in required, model allow-list). |
| `/api/report-authority` was an open relay: anyone could send official emails in CivicEye's name | Requires sign-in and is rate-limited per IP and per user. Reply-to is the verified account email. Links in the email are built only from our own origin and Supabase storage URLs. |
| Email links trusted the `Host` header (host-header injection) | `publicOrigin()` uses `APP_URL` or the allow-listed civiceye.co.in hosts. |
| `/api/debug/*` was **open** when `DEBUG_ACCESS_KEY` was unset (Supabase logs plus free LLM use) | Fails closed: needs `DEBUG_ACCESS_KEY` **and** a signed-in admin. `/api/debug/info` was merged into `/api/debug/logs?source=info`, which tells anonymous callers nothing. The log drain fails closed without `VERCEL_DRAIN_SECRET`. The debug key is kept in sessionStorage only. |
| Admin emails (personal Gmail and student IDs) were hard-coded in the bundle | `src/data/admins.ts` was deleted. The UI asks Postgres `is_admin()`, the same check the RLS policies use. |
| Service worker cached `/api/*` GET responses | `/api/*` is never cached. Cache version bumped. |
| CSP allowed `*.workers.dev`, localhost, LLM hosts, and inline scripts | CSP tightened: no `unsafe-inline` scripts, no wildcard Workers, added `object-src 'none'`, `base-uri`, `form-action` and `frame-ancestors`. |
| `.gitignore` covered only some `.env` files | Now ignores `.env.*` (except `.env.example`), keys, certs and Worker `.dev.vars`. |

## ✅ Your checklist (dashboards)

1. **Vercel → Settings → Environment Variables**
   - **Delete** `VITE_EMAIL_WEBHOOK_SECRET`, `VITE_ROBOFLOW_API_KEY`, `VITE_HF_API_TOKEN` and `VITE_ADMIN_EMAILS`.
   - **Add** `ROBOFLOW_API_KEY`, `HF_API_TOKEN` (if you use it), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_URL=https://civiceye.co.in`, and `VITE_ROBOFLOW_ENABLED=true`.
   - Optional: `DEBUG_ACCESS_KEY` (`openssl rand -hex 32`) to turn on `/debug`.
   - **Redeploy.**
2. **Rotate anything that was ever `VITE_`.** Assume it leaked: the `EMAIL_WEBHOOK_SECRET` value, the Roboflow key (Roboflow → Settings → API Keys → revoke and create a new one) and the HF token.
3. **Cloudflare Worker** (`roboflow-proxy`): update `ROBOFLOW_API_KEY` with the new key. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `ALLOWED_ORIGINS`, then deploy `worker/roboflow-proxy.js`.
4. **Supabase → SQL Editor:** run `supabase/security-hardening.sql`. The last query lists any public table **without** RLS. It should return 0 rows. Test in an Incognito window: with only the anon key, you should not be able to read `profiles` emails or `report_flags`.
5. **Google Cloud → Credentials → Maps key:**
   - HTTP referrers: `https://civiceye.co.in/*` and `https://*.civiceye.co.in/*`
   - API restriction: Maps JavaScript API (plus Geocoding or Places only if you use them)
   - Set a budget alert.
6. **EmailJS** (if used): restrict allowed origins to civiceye.co.in.
7. **GitHub:** turn on Secret scanning and Push protection (Settings → Code security). Never paste keys in issues, PRs or chat.

## SEO (from the site audit)

- `robots.txt` and a generated `sitemap.xml` are now real files. Before this, both URLs returned the SPA shell.
- `/`, `/about`, `/features`, `/contact`, `/privacy`, `/terms` and `/food-hygiene` are now public (no login wall).
- Each public route is prerendered at build time (`scripts/prerender-seo.mjs`) with its own title, description, canonical URL, OG and Twitter tags, and crawlable text. Login-gated routes get a `noindex` shell (`dist/200.html`).
- Added JSON-LD (Organization, WebSite, WebApplication) with "CivicEye Bengaluru" naming and `sameAs` links, to separate the brand from other CivicEye products. Also added a 1200×630 `og-image.png` and PNG PWA icons.
- After deploying, go to **Google Search Console** → Sitemaps → submit `https://civiceye.co.in/sitemap.xml`, then use *URL inspection* → *Request indexing* on `/`.
