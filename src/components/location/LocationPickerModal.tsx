import { useEffect, useState } from 'react';
import { Check, MapPin } from 'lucide-react';
import type { Coordinates } from '@/types';
import { Modal } from '../Modal';
import { MapView } from '../map/MapView';
import { PlaceSearch } from './PlaceSearch';
import { reverseGeocode } from '@/services/geocodeService';
import { formatCoords } from '@/utils/format';
import { CITY_CENTER } from '@/utils/geo';
import { useBrand } from '@/hooks/useBrand';

/**
 * "Pick on map" pop-up: a small map where the reporter searches a landmark
 * and/or taps to drop the pin themselves. Works without sharing GPS, and is
 * opened automatically when the browser can't provide a position (e.g.
 * Helium / ungoogled-Chromium builds have no network location provider).
 */
export function LocationPickerModal({
  open,
  onClose,
  initial,
  reason,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  initial: Coordinates | null;
  /** Optional banner, e.g. why GPS failed. */
  reason?: string | null;
  onConfirm: (coords: Coordinates, label: string | null) => void;
}) {
  const { isAmrita } = useBrand();
  const [pin, setPin] = useState<Coordinates | null>(initial);
  const [label, setLabel] = useState<string | null>(null);
  const [view, setView] = useState<{ center: Coordinates; zoom: number }>({ center: initial ?? CITY_CENTER, zoom: initial ? 16 : 13 });

  // Reset each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setPin(initial);
    setLabel(null);
    setView({ center: initial ?? CITY_CENTER, zoom: initial ? 16 : 13 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Friendly address under the map for whatever pin is currently placed.
  useEffect(() => {
    if (!pin) return;
    let cancelled = false;
    void reverseGeocode(pin).then((name) => {
      if (!cancelled) setLabel((prev) => prev ?? name);
    });
    return () => {
      cancelled = true;
    };
  }, [pin]);

  return (
    <Modal open={open} onClose={onClose} title="Pick the spot on the map" size="max-w-3xl">
      <div className="space-y-3 p-4 sm:p-5">
        {reason ? (
          <p className={isAmrita ? "border-2 border-[#172b44] bg-[#ffd630] px-3 py-2 text-xs font-bold leading-relaxed text-[#172b44]" : "border-2 border-[#3B5030] bg-[#6E8C57] px-3 py-2 text-xs font-bold leading-relaxed text-[#3B5030]"}>
            {reason}
          </p>
        ) : null}
        <PlaceSearch
          autoFocus
          onPick={(coords, name) => {
            setPin(coords);
            setLabel(name);
            setView({ center: coords, zoom: 17 });
          }}
        />
        <MapView
          reports={[]}
          selectedId={null}
          onSelect={() => undefined}
          center={view.center}
          zoom={view.zoom}
          onViewChange={(center, zoom) => setView({ center, zoom })}
          pinDropping
          onPinDrop={(coords) => {
            setPin(coords);
            setLabel(null); // re-derived by the reverse-geocode effect
          }}
          droppedPin={pin}
          className="h-[46vh] min-h-[260px]"
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-start gap-2 text-xs text-slate-600 dark:text-[#b7d4cb]">
            <MapPin className={isAmrita ? "mt-0.5 h-4 w-4 shrink-0 text-[#ef6b59]" : "mt-0.5 h-4 w-4 shrink-0 text-[#E8773A]"} />
            {pin ? (
              <span className="min-w-0">
                <b className={isAmrita ? "block truncate text-sm text-[#172b44] dark:text-[#fff8e7]" : "block truncate text-sm text-[#3B5030] dark:text-[#FBF6DC]"}>{label ?? 'Pin placed'}</b>
                {formatCoords(pin)}
              </span>
            ) : (
              <span>Search above, or tap the map where the problem is. You can drag the map and tap again to move the pin.</span>
            )}
          </p>
          <button
            type="button"
            disabled={!pin}
            onClick={() => pin && onConfirm(pin, label)}
            className="btn-primary shrink-0 justify-center disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-4 w-4" /> Use this location
          </button>
        </div>
      </div>
    </Modal>
  );
}
