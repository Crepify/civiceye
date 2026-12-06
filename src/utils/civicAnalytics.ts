import type { Report } from '@/types';

/** Haversine distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export interface Hotspot {
  key: string;
  center: { lat: number; lng: number };
  area: string;
  count: number;
  open: number;
  critical: number;
  overdue: number;
  topCategory: string;
  score: number;
}

/**
 * O4 — hotspot detection: bucket reports into ~500 m grid cells, score
 * by open count, severity and SLA breaches. Cheap enough for the client.
 */
export function hotspots(reports: Report[], cellDeg = 0.0045, now = Date.now()): Hotspot[] {
  const cells = new Map<string, Report[]>();
  for (const r of reports) {
    if (!r.coordinates) continue;
    const key = `${Math.round(r.coordinates.lat / cellDeg)}:${Math.round(r.coordinates.lng / cellDeg)}`;
    const list = cells.get(key) ?? [];
    list.push(r);
    cells.set(key, list);
  }
  const out: Hotspot[] = [];
  for (const [key, list] of cells) {
    if (list.length < 2) continue;
    const open = list.filter((r) => r.status !== 'resolved' && r.status !== 'rejected');
    const critical = open.filter((r) => r.severity === 'critical' || r.severity === 'high').length;
    const overdue = open.filter((r) => r.slaDeadline && new Date(r.slaDeadline).getTime() < now).length;
    const cats = new Map<string, number>();
    list.forEach((r) => cats.set(r.category, (cats.get(r.category) ?? 0) + 1));
    const areas = new Map<string, number>();
    list.forEach((r) => areas.set(r.locationName, (areas.get(r.locationName) ?? 0) + 1));
    out.push({
      key,
      center: {
        lat: list.reduce((s, r) => s + r.coordinates.lat, 0) / list.length,
        lng: list.reduce((s, r) => s + r.coordinates.lng, 0) / list.length,
      },
      area: [...areas.entries()].sort((a, b) => b[1] - a[1])[0][0],
      count: list.length,
      open: open.length,
      critical,
      overdue,
      topCategory: [...cats.entries()].sort((a, b) => b[1] - a[1])[0][0],
      score: open.length * 2 + critical * 3 + overdue * 4 + list.length,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

export interface RepeatDefect {
  report: Report;
  previous: Report;
  daysSinceFix: number;
  distance: number;
}

/**
 * O7 — contractor defect-liability: a new report of the same category
 * within 50 m of a report that was marked resolved less than ~6 months
 * earlier. These are typically within the contractor's defect-liability
 * period and should be re-done at the contractor's cost.
 */
export function repeatDefects(reports: Report[], radiusM = 50, windowDays = 183): RepeatDefect[] {
  const resolved = reports.filter((r) => r.status === 'resolved' && (r.resolvedAt || r.proof?.fixedDate));
  const out: RepeatDefect[] = [];
  for (const r of reports) {
    const created = new Date(r.date).getTime();
    for (const p of resolved) {
      if (p.id === r.id || p.category !== r.category) continue;
      const fixed = new Date((p.resolvedAt || p.proof?.fixedDate) as string).getTime();
      const days = (created - fixed) / 86400000;
      if (days <= 0 || days > windowDays) continue;
      const d = distanceM(r.coordinates, p.coordinates);
      if (d <= radiusM) {
        out.push({ report: r, previous: p, daysSinceFix: Math.round(days), distance: Math.round(d) });
        break;
      }
    }
  }
  return out.sort((a, b) => a.daysSinceFix - b.daysSinceFix);
}
