import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DICT, LANGS } from '../src/i18n.js';

test('Japanese markup matches translations before startup and all languages cover every key', () => {
  const html = readFileSync('src/index.html', 'utf8');
  assert.match(html, /<html lang="ja"/);
  const keys = Object.keys(DICT.ja).sort();
  for (const { id } of LANGS) {
    assert.deepEqual(Object.keys(DICT[id]).sort(), keys);
    for (const key of keys) {
      assert.ok(DICT[id][key].trim(), id + ' ' + key);
      const slots = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
      assert.deepEqual(
        slots(DICT[id][key]),
        slots(DICT.ja[key]),
        id + ' ' + key,
      );
    }
  }
  for (const [, key, text] of html.matchAll(
    /data-i18n="([^"]+)"[^>]*>([^<]*)</g,
  ))
    assert.equal(text, DICT.ja[key], key);
  for (const [, key] of html.matchAll(/data-i18n-\w+="([^"]+)"/g))
    assert.ok(DICT.ja[key], key);
});
