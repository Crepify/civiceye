import { useState } from 'react';
import { useT } from '@/context/PreferencesContext';

/** C9 — reopen a resolved / rejected report with a reason. */
export function ReopenDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="reopen-title">
      <div className="card w-full max-w-md space-y-4 p-6">
        <h2 id="reopen-title" className="text-lg font-extrabold">{t('reopen.cta')}</h2>
        <label className="block">
          <span className="label-base">{t('reopen.reason')}</span>
          <textarea
            className="input-base resize-none"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. The pothole was only partly filled and has opened again after rain."
          />
        </label>
        {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || reason.trim().length < 5}
            onClick={() => {
              setBusy(true);
              setError(null);
              onSubmit(reason.trim())
                .catch((e) => setError(e instanceof Error ? e.message : 'Could not reopen.'))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? '…' : t('reopen.cta')}
          </button>
        </div>
      </div>
    </div>
  );
}
