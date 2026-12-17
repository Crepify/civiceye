import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// General UI guards: severity colours ship dark variants, filter-bar grid sizing,
// and no literal \\uXXXX escapes in TSX.

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(full);
  }
  return out;
}
const sources = walk(new URL('../src', import.meta.url).pathname).map((f) => [f, readFileSync(f, 'utf8')]);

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
