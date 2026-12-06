#!/usr/bin/env node
/**
 * Keep vercel.json rewrites in sync with the public routes in
 * src/seo/seoConfig.json: every public route is served from its
 * prerendered dist/<path>/index.html; everything else falls back to the
 * neutral noindex 200.html shell. Run: node scripts/sync-vercel-rewrites.mjs
 * (tests/seo.test.mjs fails if the two drift apart).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seo = JSON.parse(readFileSync(join(root, 'src/seo/seoConfig.json'), 'utf8'));
const file = join(root, 'vercel.json');
const vercel = JSON.parse(readFileSync(file, 'utf8'));

export function expectedRewrites() {
  return [
    { source: '/api/(.*)', destination: '/api/$1' },
    ...seo.publicRoutes.map((r) => ({
      source: r.path,
      destination: r.path === '/' ? '/index.html' : `${r.path}/index.html`,
    })),
    { source: '/((?!api/|floor-plans/|llms.txt|llms-full.txt).*)', destination: '/200.html' },
  ];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  vercel.rewrites = expectedRewrites();
  writeFileSync(file, `${JSON.stringify(vercel, null, 2)}\n`);
  console.log(`[sync-vercel-rewrites] ✓ ${vercel.rewrites.length} rewrites`);
}
