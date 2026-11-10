import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script id="beacon-theme-init">([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'Theme bootstrap must run in the HTML head before React loads');

for (const { name, saved, systemDark, expected, blocked } of [
  { name: 'saved dark preference wins over a light system', saved: 'dark', systemDark: false, expected: 'dark' },
  { name: 'saved light preference wins over a dark system', saved: 'light', systemDark: true, expected: 'light' },
  { name: 'new visitors follow a dark system', saved: null, systemDark: true, expected: 'dark' },
  { name: 'new visitors follow a light system', saved: null, systemDark: false, expected: 'light' },
  { name: 'invalid saved preferences follow the system', saved: 'invalid', systemDark: true, expected: 'dark' },
  { name: 'blocked browser storage does not prevent rendering', systemDark: false, expected: 'light', blocked: true },
]) {
  test(name, () => {
    let darkClass;
    let metaColor;
    const root = { dataset: {}, style: {}, classList: { toggle: (_name, enabled) => { darkClass = enabled; } } };
    runInNewContext(source, {
      localStorage: { getItem: () => { if (blocked) throw new Error('Storage unavailable'); return saved; } },
      window: { matchMedia: () => ({ matches: systemDark }) },
      document: { documentElement: root, querySelector: () => ({ setAttribute: (_name, color) => { metaColor = color; } }) },
    });
    assert.equal(root.dataset.theme, expected);
    assert.equal(root.style.colorScheme, expected);
    assert.equal(darkClass, expected === 'dark');
    assert.equal(metaColor, expected === 'dark' ? '#111111' : '#F6F5F0');
  });
}
