import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useReports } from '@/hooks/useReports';
import { useT } from '@/context/PreferencesContext';
import { drainQueue } from '@/services/submitReport';

/**
 * C3 — offline support: shows an offline banner and sends reports that
 * were queued while offline as soon as the device reconnects.
 */
export function OfflineSync() {
  const { user } = useAuth();
  const toast = useToast();
  const { refresh } = useReports();
  const t = useT();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  useEffect(() => {
    if (!online || !user) return;
    let cancelled = false;
    void drainQueue(user.id).then(({ sent }) => {
      if (cancelled || !sent.length) return;
      toast.success(
        sent.length === 1 ? 'Queued report sent' : `${sent.length} queued reports sent`,
        'Your offline report(s) are now live.',
      );
      void refresh();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, user?.id]);

  if (online) return null;
  return (
    <div
      role="status"
      className="no-print fixed inset-x-0 bottom-0 z-[60] flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-xs font-bold text-amber-950 shadow-lg"
    >
      <WifiOff className="h-4 w-4" />
      {t('offline.banner')}
    </div>
  );
}
