import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import type { Coordinates } from '@/types';
import { resolvePlace, searchPlaces, type PlaceSuggestion } from '@/services/geocodeService';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/utils/cn';
import { Loader } from '../Loader';
import { useBrand } from '@/hooks/useBrand';

/**
 * Address / landmark search with a suggestion list. Picking a suggestion
 * resolves it to coordinates and hands them to the parent — no GPS or
 * location permission involved.
 */
export function PlaceSearch({
  onPick,
  autoFocus = false,
  className,
}: {
  onPick: (coords: Coordinates, label: string) => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const { isAmrita } = useBrand();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const reqId = useRef(0);
  /** Set when the query text is filled in from a pick — skip that lookup. */
  const skipNext = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Debounced lookup; stale responses are dropped via reqId.
  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setItems([]);
      return;
    }
    const id = ++reqId.current;
    setBusy(true);
    const t = window.setTimeout(async () => {
      const res = await searchPlaces(q);
      if (id !== reqId.current) return;
      setItems(res);
      setActive(0);
      setOpen(true);
      setBusy(false);
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  // Close the list on outside click.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const pick = async (s: PlaceSuggestion) => {
    setOpen(false);
    reqId.current++; // drop any in-flight lookup
    setBusy(true);
    const res = await resolvePlace(s);
    setBusy(false);
    if (!res) {
      toast.warning('Could not find that place', 'Try a nearby landmark, or tap the map to drop the pin.');
      return;
    }
    skipNext.current = true;
    setQuery(s.primary);
    setItems([]);
    onPick(res.coords, res.label);
  };

  const uid = useId();
  const inputId = `place-search-${uid}`;
  const listId = `place-search-list-${uid}`;
  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <label htmlFor={inputId} className="sr-only">
        Search an address or landmark
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={inputId}
          data-place-search
          type="search"
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => items.length && setOpen(true)}
          onKeyDown={(e) => {
            if (!open || !items.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(items.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              void pick(items[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder="Search a street, shop or landmark…"
          className="input-base !pl-9 !pr-9"
        />
        {busy ? (
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            <Loader size="sm" />
          </span>
        ) : null}
      </div>
      {open && query.trim().length >= 2 ? (
        <ul
          id={listId}
          role="listbox"
          className={isAmrita ? "absolute inset-x-0 top-full z-40 mt-2 max-h-72 overflow-y-auto border-[3px] border-[#172b44] bg-[#fffdf4] shadow-[4px_4px_0_#172b44] dark:border-[#91dcc4] dark:bg-[#0d2030]" : "absolute inset-x-0 top-full z-40 mt-2 max-h-72 overflow-y-auto border border-[#3B5030] bg-[#FFFFFF] shadow-sm dark:border-[#6E8C57] dark:bg-[#0d2030]"}
        >
          {items.length ? (
            items.map((s, i) => (
              <li key={s.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => void pick(s)}
                  className={cn(
                    'flex w-full items-start gap-2.5 px-3 py-2.5 text-left',
                    i === active ? (isAmrita ? 'bg-[#ffd630] text-[#172b44]' : 'bg-[#6E8C57] text-[#3B5030]') : (isAmrita ? 'text-[#172b44] dark:text-[#fff8e7]' : 'text-[#3B5030] dark:text-[#FBF6DC]'),
                  )}
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{s.primary}</span>
                    {s.secondary ? (
                      <span className={cn('block truncate text-xs', i === active ? (isAmrita ? 'text-[#172b44]/75' : 'text-[#3B5030]/75') : 'text-slate-500 dark:text-[#b7d4cb]')}>
                        {s.secondary}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))
          ) : busy ? null : (
            <li className="px-3 py-3 text-xs text-slate-500 dark:text-[#b7d4cb]">
              No matches. Try a nearby landmark, or tap the map to drop the pin.
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
