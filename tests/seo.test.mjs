import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expectedRewrites } from '../scripts/sync-vercel-rewrites.mjs';
import { buildLlms } from '../scripts/generate-llms.mjs';

const seo = JSON.parse(readFileSync(new URL('../src/seo/seoConfig.json', import.meta.url), 'utf8'));
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

test('vercel.json rewrites match public SEO routes (run scripts/sync-vercel-rewrites.mjs)', () => {
  assert.deepEqual(vercel.rewrites, expectedRewrites());
});

test('public/llms*.txt are in sync with seoConfig (run scripts/generate-llms.mjs)', () => {
  const { short, full } = buildLlms();
  assert.equal(readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8'), short);
  assert.equal(readFileSync(new URL('../public/llms-full.txt', import.meta.url), 'utf8'), full);
});

test('every public route has unique path/title and a meaningful description', () => {
  const paths = new Set();
  const titles = new Set();
  for (const r of seo.publicRoutes) {
    assert.ok(!paths.has(r.path), `duplicate path ${r.path}`);
    assert.ok(!titles.has(r.title), `duplicate title ${r.title}`);
    paths.add(r.path);
    titles.add(r.title);
    assert.ok(r.description.length >= 70 && r.description.length <= 230, `${r.path} description length ${r.description.length}`);
    assert.ok(r.h1 && r.body && r.body.length > 80, `${r.path} needs h1 + body`);
  }
});

test('AEO pothole guide targets the "BBMP site not working" query', () => {
  const g = seo.publicRoutes.find((r) => r.path === '/how-to-report-pothole-bengaluru');
  assert.ok(g, 'guide route exists');
  assert.match(g.title, /pothole/i);
  assert.match(g.title, /BBMP/);
  assert.match(g.title, /isn't working|not working|down/i);
  assert.ok(g.howTo?.steps?.length >= 4, 'HowTo steps');
  assert.ok(g.faq?.length >= 5, 'FAQ entries');
  assert.ok(g.faq.some((f) => /down|not working/i.test(f.q)), 'FAQ covers outage question');
});

test('robots.txt keeps personal/admin areas out and AEO files reachable', () => {
  const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  for (const p of ['/account', '/admin', '/api/', '/login']) assert.match(robots, new RegExp(`^Disallow: ${p.replace('/', '\\/')}`, 'm'));
  assert.doesNotMatch(robots, /^Disallow: \/(llms|how-to|report$|stats|helplines)/m);
  const catchAll = vercel.rewrites.at(-1).source;
  assert.match(catchAll, /llms\.txt|llms.txt/);
});

test('private routes are not listed as public SEO routes', () => {
  const pub = new Set(seo.publicRoutes.map((r) => r.path));
  for (const p of ['/account', '/admin', '/admin/console', '/dashboard', '/login']) assert.ok(!pub.has(p), p);
});
