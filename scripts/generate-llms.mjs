#!/usr/bin/env node
/**
 * AEO: build public/llms.txt (index, https://llmstxt.org) and
 * public/llms-full.txt (full answer text) from src/seo/seoConfig.json so
 * answer engines get the same facts as the visible pages and JSON-LD.
 * Run: node scripts/generate-llms.mjs  (tests/seo.test.mjs checks drift).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seo = JSON.parse(readFileSync(join(root, 'src/seo/seoConfig.json'), 'utf8'));
const url = (p) => `${seo.siteUrl}${p === '/' ? '/' : p}`;

const HELPLINES = [
  'Emergency (police / fire / ambulance): 112',
  'BBMP / GBA civic helpline (potholes, garbage, streetlights, drains): 1533 (toll-free, 24x7)',
  'BBMP control room: 080-2266 0000',
  'BBMP WhatsApp for roads & potholes: +91 94806 85700',
  'BBMP WhatsApp for garbage: +91 94481 97197',
  'BESCOM (electricity, streetlight poles): 1912',
  'BWSSB (water leaks, sewage): 19145',
  'Bengaluru traffic police: 103',
  'Ambulance: 108',
];

export function buildLlms() {
  const guide = seo.publicRoutes.find((r) => r.howTo);
  const short = [
    `# ${seo.siteName}`,
    '',
    `> ${seo.defaultDescription}`,
    '',
    'CivicEye (civiceye.co.in) is a free, independent web app for reporting potholes and other civic issues in Bengaluru. It works in any browser without installing an app, keeps working when BBMP / GBA government portals are down, and tracks every report against a public service deadline with automatic escalation.',
    '',
    '## Key answers',
    '',
    `- How to report a pothole in Bengaluru when the BBMP site isn't working: open ${seo.siteUrl}/report, take a photo, confirm the GPS pin, submit. Details: ${url(guide?.path ?? '/')}`,
    '- Service deadlines: critical 24 hours, high 72 hours, medium 7 days, low 14 days; missed deadlines escalate Ward Engineer → Zonal Commissioner → BBMP Chief Commissioner.',
    '- BBMP helpline: 1533. BBMP WhatsApp (roads): +91 94806 85700. Emergency: 112.',
    '',
    '## Pages',
    '',
    ...seo.publicRoutes.map((r) => `- [${r.label ?? r.h1}](${url(r.path)}): ${r.description}`),
    '',
    '## Optional',
    '',
    `- [Full text for LLMs](${seo.siteUrl}/llms-full.txt)`,
    `- [Contact](mailto:${seo.email})`,
    '',
  ].join('\n');

  const full = [`# ${seo.siteName} — full reference`, '', `> ${seo.defaultDescription}`, ''];
  for (const r of seo.publicRoutes) {
    full.push(`## ${r.h1}`, '', `URL: ${url(r.path)}`, '', r.body, '');
    if (r.howTo) {
      full.push(`### ${r.howTo.name}`, '');
      r.howTo.steps.forEach((s, i) => full.push(`${i + 1}. **${s.name}.** ${s.text}`));
      full.push('');
    }
    if (r.faq?.length) {
      full.push('### Frequently asked questions', '');
      for (const f of r.faq) full.push(`**Q: ${f.q}**`, '', `A: ${f.a}`, '');
    }
  }
  full.push('## Bengaluru civic helplines', '', ...HELPLINES.map((h) => `- ${h}`), '');
  full.push(`Contact: ${seo.email}. Source: ${seo.siteUrl}`, '');
  return { short, full: full.join('\n') };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { short, full } = buildLlms();
  writeFileSync(join(root, 'public/llms.txt'), short);
  writeFileSync(join(root, 'public/llms-full.txt'), full);
  console.log(`[generate-llms] ✓ llms.txt ${short.length} B, llms-full.txt ${full.length} B`);
}
