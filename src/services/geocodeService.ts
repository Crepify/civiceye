import type { Coordinates } from '@/types';
import { distanceMeters } from '@/utils/geo';
import { isGoogleMapsReady } from '@/services/mapService';

/** Mock neighbourhoods used for the fake reverse-geocoder. */
const AREAS: Array<{ name: string; lat: number; lng: number; r: number }> = [
  { name: 'Indiranagar, Bengaluru', lat: 12.9784, lng: 77.6408, r: 2600 },
  { name: 'Koramangala, Bengaluru', lat: 12.9352, lng: 77.6245, r: 2600 },
  { name: 'Whitefield, Bengaluru', lat: 12.9698, lng: 77.7499, r: 3000 },
  { name: 'MG Road, Bengaluru', lat: 12.9757, lng: 77.604, r: 1800 },
  { name: 'HSR Layout, Bengaluru', lat: 12.9116, lng: 77.6372, r: 2200 },
  { name: 'Jayanagar, Bengaluru', lat: 12.925, lng: 77.5938, r: 2200 },
  { name: 'Marathahalli, Bengaluru', lat: 12.9569, lng: 77.7011, r: 2400 },
  { name: 'Malleshwaram, Bengaluru', lat: 13.0034, lng: 77.5674, r: 2000 },
  { name: 'Electronic City, Bengaluru', lat: 12.8452, lng: 77.6602, r: 2600 },
  { name: 'BTM Layout, Bengaluru', lat: 12.9166, lng: 77.6101, r: 2000 },
  { name: 'Rajajinagar, Bengaluru', lat: 12.9917, lng: 77.5537, r: 2200 },
  { name: 'Hebbal, Bengaluru', lat: 13.0358, lng: 77.597, r: 2400 },
];

/**
 * Mock reverse geocoding: nearest known neighbourhood.
 * In production this would call the Google Geocoding API.
 */
export function mockReverseGeocode(coords: Coordinates): string {
  let best = 'Bengaluru, Karnataka';
  let bestDist = Number.POSITIVE_INFINITY;
  for (const area of AREAS) {
    const d = distanceMeters(coords, { lat: area.lat, lng: area.lng });
    if (d < bestDist) {
      bestDist = d;
      best = area.name;
    }
  }
  return bestDist < 3200 ? best : `Bengaluru (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// Address / landmark search + real reverse geocoding.
// Uses Google Places + Geocoder when the Maps key loads; otherwise falls back
// to the neighbourhood list above (and raw "lat, lng" input) so the search box
// always does *something*, even offline or in key-less environments.
// ---------------------------------------------------------------------------


export interface PlaceSuggestion {
  id: string;
  primary: string;
  secondary: string;
  /** Present for local/coordinate suggestions — no lookup needed. */
  coords?: Coordinates;
  /** Google place id — resolved to coordinates on select. */
  placeId?: string;
}

const BLR = { lat: 12.9716, lng: 77.5946 };
const COORD_RE = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

function localSuggestions(query: string): PlaceSuggestion[] {
  const q = query.trim().toLowerCase();
  const m = q.match(COORD_RE);
  if (m) {
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return [{ id: `coord-${lat},${lng}`, primary: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, secondary: 'Coordinates', coords: { lat, lng } }];
    }
  }
  if (q.length < 2) return [];
  return AREAS.filter((a) => a.name.toLowerCase().includes(q))
    .slice(0, 5)
    .map((a) => ({ id: `area-${a.name}`, primary: a.name.split(',')[0], secondary: 'Bengaluru, Karnataka', coords: { lat: a.lat, lng: a.lng } }));
}

let sessionToken: google.maps.places.AutocompleteSessionToken | null = null;

/** Suggestions for an address / landmark query, biased to Bengaluru. */
export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const local = localSuggestions(query);
  if (local[0]?.coords && local[0].secondary === 'Coordinates') return local;
  if (query.trim().length < 3 || !(await isGoogleMapsReady())) return local;
  try {
    sessionToken ??= new google.maps.places.AutocompleteSessionToken();
    const svc = new google.maps.places.AutocompleteService();
    const res = await svc.getPlacePredictions({
      input: query,
      sessionToken,
      componentRestrictions: { country: 'in' },
      locationBias: new google.maps.Circle({ center: BLR, radius: 40000 }),
    });
    const google_ = res.predictions.slice(0, 6).map((p) => ({
      id: p.place_id,
      placeId: p.place_id,
      primary: p.structured_formatting.main_text,
      secondary: p.structured_formatting.secondary_text ?? '',
    }));
    return google_.length ? google_ : local;
  } catch {
    return local;
  }
}

/** Resolve a suggestion to coordinates + a readable label. */
export async function resolvePlace(s: PlaceSuggestion): Promise<{ coords: Coordinates; label: string } | null> {
  const label = [s.primary, s.secondary].filter(Boolean).join(', ');
  if (s.coords) return { coords: s.coords, label: s.secondary === 'Coordinates' ? mockReverseGeocode(s.coords) : label };
  if (!s.placeId || !(await isGoogleMapsReady())) return null;
  try {
    const { results } = await new google.maps.Geocoder().geocode({ placeId: s.placeId });
    sessionToken = null; // a selection ends the autocomplete billing session
    const loc = results[0]?.geometry.location;
    if (!loc) return null;
    return { coords: { lat: Math.round(loc.lat() * 1e5) / 1e5, lng: Math.round(loc.lng() * 1e5) / 1e5 }, label };
  } catch {
    return null;
  }
}

/** Real reverse geocode (Google) with the neighbourhood list as fallback. */
export async function reverseGeocode(coords: Coordinates): Promise<string> {
  if (!(await isGoogleMapsReady())) return mockReverseGeocode(coords);
  try {
    const { results } = await new google.maps.Geocoder().geocode({ location: coords });
    const best =
      results.find((r) => r.types.some((t) => ['street_address', 'premise', 'route', 'point_of_interest'].includes(t))) ?? results[0];
    if (!best) return mockReverseGeocode(coords);
    // Drop the trailing "Karnataka 5600xx, India" noise.
    return best.formatted_address.replace(/,\s*Karnataka.*$/i, '').replace(/,\s*India$/i, '');
  } catch {
    return mockReverseGeocode(coords);
  }
}
