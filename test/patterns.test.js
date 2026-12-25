import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { patternFor } from '../src/patterns.js';
import { VOICES, createSpeech } from './fake-speech.js';
import { TextUrl, createWindow, openEditor } from './open-editor.js';

// Safari before 16.4 stops at every pattern that looks behind.
class OlderRegExp extends RegExp {
  constructor(source, flags) {
    if (/\(\?<[=!]/.test(source)) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
    super(source, flags);
  }
}

test('A browser that can look behind gets the pattern as it is', () => {
  assert.equal(patternFor('(?<!a)b', 'gu').source, '(?<!a)b');
  assert.equal(patternFor('(?<!a)b', 'gu').flags, 'gu');
});

test('Another one gets everything else in the pattern', () => {
  const older = (source) => patternFor(source, 'u', OlderRegExp).source;
  assert.equal(older('(?<!a)b'), 'b');
  assert.equal(older("(?<![a-z'])(?:sad|cry(?:ing)?)(?![a-z'])"), "(?:sad|cry(?:ing)?)(?![a-z'])");
  assert.equal(older('x|(?<!だ|でし)たら|(?<=[いただ])のに'), 'x|たら|のに');
  assert.equal(older(String.raw`(?<=[()\]]|\(|(?:a|b))c(?<name>d)`), 'c(?<name>d)');
});

test('No script of the page has such a pattern of its own, because it would not even begin', async () => {
  const html = await readFile('dist/index.html', 'utf8'),
    [, program] = html.match(/<script>([\s\S]+?)<\/script>/);
  const patternsFor = async (lookingBehind) => {
    const { code } = await transform(program, { minify: true, supported: { 'regexp-lookbehind-assertions': lookingBehind } });
    return code.match(/new RegExp\(/g).length;
  };
  assert.equal(await patternsFor(false), await patternsFor(true));
});

test('The page opens in a browser that cannot look behind, and leaves out no more words than in another one', async () => {
  const speech = createSpeech(VOICES),
    window = { ...createWindow({}), ...speech.globals, performance };
  const { elements: e } = await openEditor({
    window, performance, localStorage: window.localStorage, URL: TextUrl, RegExp: OlderRegExp,
    navigator: { languages: ['zh-TW'] },
  });
  assert.equal(e.speechFaces.children.length, 13);
  e.sayText.value = '好開心 (^_^)！SCOTT, ohhh, I paid 1233 for jazzz.';
  e.sayGo.onclick();
  speech.start();
  speech.end();
  assert.deepEqual(speech.said.map(({ text }) => text), ['好開心 ！', 'SCOTT, ohhh, I paid 1233 for jazzz.']);
});
