import { useState } from 'react';
import { Camera } from 'lucide-react';
import { ImageUploader } from '@/components/ImageUploader';
import { uploadReportPhoto } from '@/lib/storage';
import { useAuth } from '@/hooks/useAuth';

const REJECT_REASONS = [
  'Duplicate of an existing report',
  'Not a civic issue / photo does not show the problem',
  'Location is outside our jurisdiction',
  'Private property — owner is responsible',
  'Already fixed when inspected',
  'Insufficient information to locate the issue',
];

function Shell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-400 hover:text-slate-700" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** O3 — resolving requires an after-photo (also enforced in the database). */
export function ResolveDialog({ count = 1, beforeImage, onClose, onResolve }: { count?: number; beforeImage?: string; onClose: () => void; onResolve: (afterPhotoUrl: string) => Promise<void> }) {
  const { user } = useAuth();
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Shell title={count > 1 ? `Resolve ${count} reports` : 'Mark resolved'} onClose={onClose}>
      <p className="text-sm text-slate-500">
        Upload a clear photo of the completed fix taken at the same spot. Citizens see it next to the original photo and can reopen the report if it
        isn't really fixed.
      </p>
      {beforeImage ? <img src={beforeImage} alt="Before" className="h-32 w-full rounded-xl object-cover" /> : null}
      <ImageUploader value={photo} onChange={setPhoto} />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="btn-primary"
          disabled={!photo || busy || !user}
          onClick={async () => {
            if (!photo || !user) return;
            setBusy(true);
            setError(null);
            try {
              const url = await uploadReportPhoto(photo, user.id, { folder: 'after' });
              await onResolve(url);
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not resolve.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <Camera className="h-4 w-4" />
          {busy ? 'Uploading…' : 'Upload & resolve'}
        </button>
      </div>
    </Shell>
  );
}

/** T4 — every rejection carries a reason shown publicly. */
export function RejectDialog({ count = 1, onClose, onReject }: { count?: number; onClose: () => void; onReject: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const final = reason === 'other' ? custom.trim() : reason;
  return (
    <Shell title={count > 1 ? `Reject ${count} reports` : 'Reject report'} onClose={onClose}>
      <fieldset className="space-y-2">
        <legend className="label-base">Reason (shown publicly)</legend>
        {REJECT_REASONS.map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm">
            <input type="radio" name="reject" checked={reason === r} onChange={() => setReason(r)} className="accent-primary-600" />
            {r}
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="reject" checked={reason === 'other'} onChange={() => setReason('other')} className="accent-primary-600" />
          Other
        </label>
        {reason === 'other' ? (
          <textarea className="input-base resize-none" rows={2} maxLength={300} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Explain briefly" />
        ) : null}
      </fieldset>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="btn-primary !bg-rose-600"
          disabled={busy || final.length < 5}
          onClick={() => {
            setBusy(true);
            onReject(final)
              .catch((e) => setError(e instanceof Error ? e.message : 'Could not reject.'))
              .finally(() => setBusy(false));
          }}
        >
          Reject
        </button>
      </div>
    </Shell>
  );
}
