import type { Coordinates } from '@/types';

/**
 * Geolocation helpers with graceful fallbacks.
 */

export type GeoState =
  | { status: 'idle'; coords: null; error: null }
  | { status: 'loading'; coords: null; error: null }
  | { status: 'success'; coords: Coordinates; error: null }
  | { status: 'error'; coords: null; error: string };

export type GeoFailure = 'unsupported' | 'insecure' | 'denied' | 'unavailable' | 'timeout';

/** Why the last requestLocation() failed — lets the UI explain + fall back. */
export let lastGeoFailure: GeoFailure | null = null;

function getPosition(opts: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, opts));
}

/**
 * Request the browser location, resolving to a typed result.
 *
 * Tries a high-accuracy fix first, then retries once in low-accuracy mode
 * (Wi-Fi / cell) — some phones time out on the GPS chip indoors. Browsers
 * with no location provider (Helium, ungoogled-Chromium and other builds
 * without a Google API key) fail with POSITION_UNAVAILABLE even when the
 * permission is granted; callers should then offer the map pin picker.
 */
export async function requestLocation(timeoutMs = 9000): Promise<GeoState> {
  lastGeoFailure = null;
  if (!('geolocation' in navigator)) {
    lastGeoFailure = 'unsupported';
    return { status: 'error', coords: null, error: 'Geolocation is not supported by this browser.' };
  }
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    lastGeoFailure = 'insecure';
    return { status: 'error', coords: null, error: 'Location needs a secure (https) connection.' };
  }

  const toState = (pos: GeolocationPosition): GeoState => ({
    status: 'success',
    coords: {
      lat: Math.round(pos.coords.latitude * 1e5) / 1e5,
      lng: Math.round(pos.coords.longitude * 1e5) / 1e5,
    },
    error: null,
  });

  try {
    return toState(await getPosition({ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }));
  } catch (first) {
    const err = first as GeolocationPositionError;
    if (err.code !== err.PERMISSION_DENIED) {
      try {
        return toState(await getPosition({ enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 120000 }));
      } catch (second) {
        return fail(second as GeolocationPositionError);
      }
    }
    return fail(err);
  }
}

function fail(err: GeolocationPositionError): GeoState {
  lastGeoFailure = err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.POSITION_UNAVAILABLE ? 'unavailable' : 'timeout';
  const message =
    lastGeoFailure === 'denied'
      ? 'Location access is blocked for this site. You can pick the spot on the map instead.'
      : lastGeoFailure === 'unavailable'
        ? "Your browser couldn't work out where you are (some privacy browsers, like Helium, can't share GPS). Pick the spot on the map instead."
        : 'Getting your location took too long. Pick the spot on the map instead.';
  return { status: 'error', coords: null, error: message };
}
