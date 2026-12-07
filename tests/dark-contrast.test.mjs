import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Guards the CivicEye "Night Issue" (dark mode) contrast repair in
// src/styles/index.css. Dark mode paints the cream comic paper navy, so every
// navy-ink utility used in the app needs a dark-mode override — otherwise it
// renders navy-on-navy (the bug behind the unreadable AI toast / PWA prompt).

const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(full);
  }
  return out;
}
const sources = walk(new URL('../src', import.meta.url).pathname).map((f) => [f, readFileSync(f, 'utf8')]);
const allSource = sources.map(([, s]) => s).join('\n');

// Tailwind class → the escaped selector form used in CSS.
const escapeClass = (cls) => cls.replace(/([:[\]#/.])/g, '\\$1');

function darkRulesMention(selector) {
  // Only count rules in the dark scope (the selector list of a `.dark` rule).
  const rules = css.split('}');
  return rules.some((rule) => {
    const head = rule.split('{')[0];
    return head.includes('.dark') && head.includes(selector);
  });
}

test('every navy-ink opacity variant used in src has a dark-mode override', () => {
  const variants = new Set(allSource.match(/(?<![\w:-])text-\[#172b44\](?:\/\d+)?/g) ?? []);
  assert.ok(variants.size > 0, 'expected comic ink utilities in src');
  const missing = [...variants].filter((cls) => !darkRulesMention(`.${escapeClass(cls)}`));
  assert.deepEqual(missing, [], `add these to the Night Issue contrast repair in index.css: ${missing.join(', ')}`);
});

test('placeholder ink variants are re-coloured in dark mode', () => {
  const variants = new Set(allSource.match(/placeholder:text-\[#172b44\](?:\/\d+)?/g) ?? []);
  const missing = [...variants].filter((cls) => !darkRulesMention(`.${escapeClass(cls)}`));
  assert.deepEqual(missing, []);
});

test('hover/focus/active fills to light comic colours are handled in dark mode', () => {
  const light = ['#fffdf4', '#fff8e7', '#91dcc4', '#ffd630'];
  const variants = new Set(
    (allSource.match(/(?:hover|focus|active):bg-\[#[0-9a-fA-F]{3,6}\]/g) ?? []).filter((cls) =>
      light.some((hex) => cls.toLowerCase().includes(hex)),
    ),
  );
  const missing = [...variants].filter((cls) => !darkRulesMention(`.${escapeClass(cls)}`));
  assert.deepEqual(missing, [], `add dark-mode handling for: ${missing.join(', ')}`);
});

test('page titles (heading-xl / heading-lg) get a light colour in CivicEye dark mode', () => {
  assert.match(css, /html:not\(\.amrita\)\.dark \.heading-xl,\s*html:not\(\.amrita\)\.dark \.heading-lg\s*\{\s*color:\s*#fff8e7 !important;/);
});

test('mobile comic repaint is scoped to the drawer, not every [role="dialog"]', () => {
  assert.doesNotMatch(css, /\[role="dialog"\]\s*>\s*div:last-child/);
  assert.match(readFileSync(new URL('../src/components/Drawer.tsx', import.meta.url), 'utf8'), /comic-drawer/);
});

test('location segmented control sizes its grid to the number of options', () => {
  const filterBar = readFileSync(new URL('../src/components/FilterBar.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(filterBar, /"grid grid-cols-3 gap-1 rounded-xl/);
  assert.match(filterBar, /isAmrita \? 'grid-cols-3' : 'grid-cols-2'/);
});

test('severity/status colours ship a dark-mode variant', () => {
  const categories = readFileSync(new URL('../src/data/categories.ts', import.meta.url), 'utf8');
  const colors = [...categories.matchAll(/color: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(colors.length >= 9);
  for (const c of colors) assert.match(c, /dark:text-/, `missing dark variant in "${c}"`);
});

test('no literal \\uXXXX escapes in TSX (they render verbatim in JSX text/attributes)', () => {
  const offenders = sources
    .filter(([file]) => file.endsWith('.tsx') && !file.endsWith('AnimatedText.tsx'))
    .filter(([, src]) => /\\u[0-9a-fA-F]{4}/.test(src))
    .map(([file]) => file.replace(/^.*\/src\//, 'src/'));
  assert.deepEqual(offenders, [], 'use the real character (’ — © · →) instead of \\uXXXX');
});
