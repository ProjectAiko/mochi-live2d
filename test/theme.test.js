import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACCENTS } from '../src/i18n.js';

const css = readFileSync('src/theme.css', 'utf8');

function tokens(theme) {
  const block = css.match(new RegExp(`\\[data-theme='${theme}'\\] \\{([^}]+)\\}`))[1];
  const raw = Object.fromEntries(
    [...block.matchAll(/--mochi-([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );
  return (name) => {
    const alias = raw[name]?.match(/^var\(--mochi-([\w-]+)\)$/);
    return alias ? raw[alias[1]] : raw[name];
  };
}

function rgba(color) {
  if (color.startsWith('#'))
    return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).concat(1);
  return color.match(/[\d.]+/g).map(Number);
}

const over = (top, base) => {
  const [r, g, b, a] = rgba(top);
  return [r, g, b].map((v, i) => v * a + rgba(base)[i] * (1 - a));
};

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('Timeline text stays readable in both themes with every accent colour', () => {
  for (const theme of ['dark', 'light']) {
    const token = tokens(theme);
    const ink = token('gold-ink');
    assert.ok(ink, theme + ' has no gold for text');
    const surfaces = { panel: token('panel'), card: token('card') };
    // The selected row tints the panel with the chosen accent.
    for (const [name, palette] of Object.entries(ACCENTS)) surfaces[name] = palette[theme].soft;
    for (const [name, surface] of Object.entries(surfaces)) {
      const back = luminance(over(surface, token('panel')));
      const text = luminance(over(ink, token('panel')));
      const ratio = (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05);
      assert.ok(ratio >= 4.5, `${theme} ${name}: ${ratio.toFixed(2)}`);
    }
  }
  const timeline = css.slice(css.indexOf('#keyEditor {'));
  assert.doesNotMatch(timeline, /var\(--mochi-gold\)/);
});
