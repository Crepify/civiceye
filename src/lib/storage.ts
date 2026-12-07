import { supabase } from './supabase';
import { sanitizePhoto } from '@/utils/sanitizePhoto';

/**
 * Decode a data: URL into a Blob WITHOUT fetch(). fetch('data:…') is
 * blocked by our Content-Security-Policy (connect-src has no data:), which
 * surfaced to users as "Failed to fetch" on Submit.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) throw new Error('The photo could not be read. Please retake or re-upload it.');
  const meta = dataUrl.slice(5, comma);
  const mime = meta.split(';')[0] || 'application/octet-stream';
  const payload = dataUrl.slice(comma + 1);
  if (!/;base64/i.test(meta)) return new Blob([decodeURIComponent(payload)], { type: mime });
  const bin = atob(payload);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function randomId(n = 12): string {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Upload a report photo (data URL) to Supabase Storage.
 * Returns the public URL of the stored file.
 *
 * Privacy (Dec-2026 audit): the photo is re-encoded first, which strips
 * EXIF metadata (exact GPS, device, timestamp) and downsizes it. Anonymous
 * reports are stored under a random folder so the public URL can't be
 * linked back to the reporter's account id.
 */
export async function uploadReportPhoto(
  rawDataUrl: string,
  userId: string,
  opts: { anonymous?: boolean; lowData?: boolean; folder?: string } = {},
): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: sessionData, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !sessionData.user) throw new Error('Your sign-in session expired. Sign in again before uploading a report photo.');
  if (sessionData.user.id !== userId) throw new Error('Your sign-in session does not match this report. Sign in again and retry.');
  const dataUrl = await sanitizePhoto(rawDataUrl, opts.lowData ? { maxDim: 1024, quality: 0.65 } : { maxDim: 1600, quality: 0.82 });
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const folder = opts.anonymous ? `a/${randomId(8)}` : `${userId}${opts.folder ? `/${opts.folder}` : ''}`;
  const filePath = `${folder}/${Date.now()}-${randomId(4)}.${ext}`;

  const BUCKET = 'report-photos';
  const { error } = await supabase.storage.from(BUCKET).upload(filePath, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: false,
  });

  if (error) {
    const detail = typeof error.message === 'string' && error.message ? error.message : `HTTP ${error.statusCode ?? '?'}`;
    throw new Error(`Photo upload failed (${detail}). Please try again with a JPEG/PNG/WebP under 8 MB.`);
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

/**
 * Upload AI annotated image (data URL) to Supabase Storage.
 * Returns public URL — so email and WhatsApp can include both original and annotated links.
 */
export async function uploadAnnotatedPhoto(dataUrl: string, userId: string, opts: { anonymous?: boolean } = {}): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  const { data: sessionData } = await supabase.auth.getUser();
  if (!sessionData.user || sessionData.user.id !== userId) return dataUrl;
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const filePath = `${opts.anonymous ? `a/${randomId(8)}` : `${userId}/annotated`}/${Date.now()}-${randomId(4)}.${ext}`;

  const BUCKET = 'report-photos';
  const { error } = await supabase.storage.from(BUCKET).upload(filePath, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: false,
  });

  if (error) {
    // If annotated upload fails, fallback to data URL (still usable in email as attachment)
    console.warn('[storage] annotated upload failed:', error.message);
    return dataUrl;
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}
