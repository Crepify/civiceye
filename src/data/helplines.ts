/**
 * C11 — one-tap helplines. These work even when government websites are
 * down (a common complaint this app is built around). Numbers mirror
 * src/data/authorities.ts.
 */
export interface Helpline {
  name: string;
  detail: string;
  tel?: string;
  whatsapp?: string;
  emergency?: boolean;
}

export const HELPLINES: Helpline[] = [
  { name: 'Emergency (Police / Fire / Ambulance)', detail: 'Accidents, live wires, fallen trees blocking roads', tel: '112', emergency: true },
  { name: 'BBMP / GBA civic helpline', detail: 'Potholes, garbage, streetlights, drains — toll-free, 24×7', tel: '1533' },
  { name: 'BBMP control room', detail: '080-2266 0000 — if 1533 is busy', tel: '+918022660000' },
  { name: 'BBMP WhatsApp (roads & potholes)', detail: 'Send photo + location', whatsapp: '919480685700' },
  { name: 'BBMP WhatsApp (garbage)', detail: 'Solid-waste complaints', whatsapp: '919448197197' },
  { name: 'BESCOM (power, streetlight poles)', detail: '24×7 electricity helpline', tel: '1912' },
  { name: 'BWSSB (water / sewage)', detail: 'Water leaks, sewage overflow', tel: '19145' },
  { name: 'Traffic police', detail: 'Broken signals, traffic hazards', tel: '103' },
  { name: 'Ambulance', detail: 'Medical emergency', tel: '108', emergency: true },
];
