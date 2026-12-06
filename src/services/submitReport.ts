import type { Report, ReportDraft } from '@/types';
import { uploadAnnotatedPhoto, uploadReportPhoto } from '@/lib/storage';
import { mockReverseGeocode } from '@/services/geocodeService';
import { reportService } from '@/services/reportService';
import { idbAll, idbDel, idbSet } from '@/lib/idb';

/**
 * Shared "turn a draft into a stored report" pipeline, used by the wizard
 * and by the offline queue (C3) when connectivity returns.
 */
export interface SubmitInput {
  draft: ReportDraft;
  title: string;
  description: string;
  userId: string;
  author: string;
  scope: 'city' | 'campus';
  lowData: boolean;
  repeatDefectOf?: string[];
}

export function modelName(engine?: string): string {
  switch (engine) {
    case 'roboflow':
      return 'roboflow-detector';
    case 'ondevice':
      return 'transformers.js-ondevice';
    case 'huggingface':
      return 'huggingface-inference';
    case undefined:
      return 'manual';
    default:
      return 'mock-vision-v2.4';
  }
}

export async function submitReportDraft(input: SubmitInput): Promise<Report> {
  const { draft } = input;
  if (!draft.coordinates) throw new Error('Location is required.');
  const anonymous = Boolean(draft.isAnonymous);
  let photoUrl: string | null = null;
  let annotatedUrl: string | null = null;
  if (draft.photo && !draft.skippedPhoto) {
    photoUrl = await uploadReportPhoto(draft.photo, input.userId, { anonymous, lowData: input.lowData });
    if (draft.analysis?.annotatedImage && !input.lowData) {
      try {
        annotatedUrl = await uploadAnnotatedPhoto(draft.analysis.annotatedImage, input.userId, { anonymous });
      } catch {
        annotatedUrl = null;
      }
    }
  }
  const severity = draft.skippedPhoto ? draft.manualSeverity ?? 'medium' : draft.analysis?.severity ?? 'medium';
  return reportService.create({
    title: input.title,
    description: input.description,
    coordinates: draft.coordinates,
    locationName: draft.locationName || mockReverseGeocode(draft.coordinates),
    category: draft.category,
    severity,
    photoUrl,
    author: anonymous ? 'Anonymous' : input.author,
    userId: input.userId,
    scope: input.scope,
    isAnonymous: anonymous,
    lowData: input.lowData || Boolean(draft.skippedPhoto),
    ai: draft.analysis && !draft.skippedPhoto
      ? {
          confidence: draft.analysis.confidence,
          objects: draft.analysis.objects,
          summary: draft.analysis.description,
          model: modelName(draft.analysis.engine ?? 'mock'),
          imageQuality: draft.analysis.imageQuality ?? null,
          disclaimer: 'AI confidence is an estimate and may be inaccurate. Verify the issue before acting.',
          annotatedImage: annotatedUrl,
          originalImage: photoUrl,
          repeatDefectOf: input.repeatDefectOf?.length ? input.repeatDefectOf : undefined,
        }
      : {
          model: 'manual',
          summary: 'Reported without a photo (low-data mode). Severity chosen by the reporter.',
          repeatDefectOf: input.repeatDefectOf?.length ? input.repeatDefectOf : undefined,
        },
  });
}

/* --------------------------- offline queue ---------------------------- */

export interface QueuedReport extends SubmitInput {
  queuedAt: string;
  attempts: number;
}

export async function queueReport(input: SubmitInput): Promise<string> {
  const key = `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  await idbSet<QueuedReport>('outbox', key, { ...input, queuedAt: new Date().toISOString(), attempts: 0 });
  return key;
}

export async function queuedReports() {
  return idbAll<QueuedReport>('outbox');
}

/** Try to send every queued report. Returns how many were sent. */
export async function drainQueue(currentUserId: string | null): Promise<{ sent: Report[]; failed: number }> {
  const sent: Report[] = [];
  let failed = 0;
  if (!currentUserId || !navigator.onLine) return { sent, failed };
  for (const { key, value } of await queuedReports()) {
    // Only the account that queued a report may send it.
    if (value.userId !== currentUserId) continue;
    try {
      sent.push(await submitReportDraft(value));
      await idbDel('outbox', key);
    } catch {
      failed++;
      if (value.attempts >= 5) await idbDel('outbox', key);
      else await idbSet<QueuedReport>('outbox', key, { ...value, attempts: value.attempts + 1 });
    }
  }
  return { sent, failed };
}
