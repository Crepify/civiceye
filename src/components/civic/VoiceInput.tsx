import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { usePreferences } from '@/context/PreferencesContext';
import { cn } from '@/utils/cn';

/**
 * C2 — voice-to-text for report descriptions using the browser's Web
 * Speech API (on-device / browser vendor; no audio is sent to CivicEye).
 * Uses the selected UI language (kn-IN, hi-IN, ta-IN, te-IN, en-IN).
 */
type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function getCtor(): (new () => SpeechRec) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceInput({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const { t, speechLang } = usePreferences();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const supported = Boolean(getCtor());

  useEffect(() => () => recRef.current?.stop(), []);

  if (!supported) return null;

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Ctor = getCtor();
    if (!Ctor) {
      setError(t('report.voiceUnsupported'));
      return;
    }
    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let text = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) text += e.results[i][0].transcript;
      }
      if (text.trim()) onText(text.trim());
    };
    rec.onerror = (e) => {
      setError(e.error === 'not-allowed' ? 'Microphone permission was denied.' : `Voice input error: ${e.error}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setError(null);
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <span className={cn('inline-flex flex-col items-start', className)}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors',
          listening
            ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
            : 'border-slate-200 bg-white text-slate-600 hover:border-primary-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
        )}
      >
        {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        {listening ? t('report.voiceStop') : t('report.voice')}
        {listening ? <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden /> : null}
      </button>
      {error ? <span className="mt-1 text-[11px] text-rose-500">{error}</span> : null}
    </span>
  );
}
