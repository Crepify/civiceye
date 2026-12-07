/**
 * Re-encode a photo through a canvas before upload.
 *
 * Audit finding: original phone photos carry EXIF metadata (exact GPS,
 * device model, timestamp). Drawing to a canvas and exporting a fresh JPEG
 * drops ALL metadata, and also downsizes huge photos (C10 low-data mode
 * uses a smaller max dimension and lower quality).
 */
export interface SanitizeOptions {
  maxDim?: number;
  quality?: number;
}

export async function sanitizePhoto(dataUrl: string, opts: SanitizeOptions = {}): Promise<string> {
  const maxDim = opts.maxDim ?? 1600;
  const quality = opts.quality ?? 0.82;
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) return dataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Could not read the photo.'));
    i.src = dataUrl;
  });
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Rough byte size of a data URL payload. */
export function dataUrlBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(',');
  return i < 0 ? 0 : Math.floor(((dataUrl.length - i - 1) * 3) / 4);
}
