import test from 'node:test';
import assert from 'node:assert/strict';
import { linesOf } from '../src/speech-lines.js';

const spoken = (text) => linesOf(text).map((line) => line.spoken);

test('A text is said sentence by sentence', () => {
  assert.deepEqual(spoken('大家好！我是伏見愛子。今天要玩什麼呢？'), ['大家好！', '我是伏見愛子。', '今天要玩什麼呢？']);
  assert.deepEqual(spoken('こんにちは。元気？ えっ！？本当に…'), ['こんにちは。', '元気？', 'えっ！？', '本当に…']);
  assert.deepEqual(spoken('Hi there! How are you? Fine.'), ['Hi there!', 'How are you?', 'Fine.']);
  assert.deepEqual(spoken('第一行\n第二行\r\n\r\n第三行'), ['第一行', '第二行', '第三行']);
});

test('A dot inside of a number or a name does not end a sentence', () => {
  assert.deepEqual(spoken('Mochi 0.9.0 is out. Try it at 3.5 GHz.'), ['Mochi 0.9.0 is out.', 'Try it at 3.5 GHz.']);
});

test('Closing quotes stay with their sentence', () => {
  assert.deepEqual(spoken('「行こう！」と言った。「うん。」'), ['「行こう！」', 'と言った。', '「うん。」']);
  assert.deepEqual(spoken('She said "Go!" Then left.'), ['She said "Go!"', 'Then left.']);
});

test('Smileys, addresses and marks of a text format are not read out', () => {
  assert.deepEqual(linesOf('好開心😀👍🏻！'), [{ text: '好開心😀👍🏻！', spoken: '好開心！' }]);
  assert.deepEqual(spoken('こんにちは♪ やったー☆'), ['こんにちは やったー']);
  assert.deepEqual(spoken('看 https://example.com/a?b=1 這裡'), ['看 這裡']);
  assert.deepEqual(spoken('請到https://example.com/，然後按「開始」。'), ['請到 ，然後按「開始」。']);
  assert.deepEqual(spoken('See https://example.com. Then go.'), ['See .', 'Then go.']);
  assert.deepEqual(spoken('**重點** 是 `code` 和 # 標題'), ['重點 是 code 和 標題']);
  assert.deepEqual(spoken('- 第一點\n* 第二點\n> 引用'), ['第一點', '第二點', '引用']);
});

test('A face between brackets is left out, and so is a remark, but nothing that says something', () => {
  for (const face of [
    '(^_^)', '（＾▽＾）', '(´・ω・`)', '(T_T)', '(>_<)', '(>w<)', '(ﾟДﾟ)', '(≧▽≦)', '(*´∀`*)', '(・・)',
    '(笑)', '（爆笑）', '(泣)', '（汗）', '(lol)', '(哭)', '(害羞)',
  ])
    assert.deepEqual(spoken('謝謝' + face), ['謝謝'], face);
  for (const word of ['（金）', '（株）', '(2)', '(A/B)', '(C++)', '(Q&A)', '（A、B）', '（重要的部分）', '(x > y)'])
    assert.deepEqual(spoken('今天' + word), ['今天' + word]);
  for (const unit of ['(°C)', '（℃）', '(°F)', '(%)', '（％）', '($)', '（€）'])
    assert.deepEqual(spoken('今天' + unit), ['今天' + unit]);
  assert.deepEqual(spoken('發財($_$)'), ['發財']);
});

test('A star between two numbers stays, because it means something', () => {
  assert.deepEqual(spoken('2*3=6'), ['2*3=6']);
  assert.deepEqual(spoken('2 * 3 = 6'), ['2 * 3 = 6']);
  assert.deepEqual(spoken('3**2'), ['3**2']);
  assert.deepEqual(spoken('**2** 個 *3*'), ['2 個 3']);
});

test('A mark that is a picture still ends its sentence', () => {
  assert.deepEqual(spoken('真的⁉️太好了‼走吧❗好嗎❓'), ['真的!?', '太好了!!', '走吧!', '好嗎?']);
});

test('A smiley alone is a line without words, as it still shows a feeling', () => {
  assert.deepEqual(linesOf('你好。😀'), [{ text: '你好。😀', spoken: '你好。' }]);
  assert.deepEqual(linesOf('😀'), [{ text: '😀', spoken: '' }]);
  for (const nothing of ['', '  \n ', '。。。', '!?']) assert.deepEqual(linesOf(nothing), []);
});

// Voices need about as long for one of these as for two letters.
const lengthOf = (line) => [...line].reduce((sum, letter) => sum + (/[\p{Script=Han}\p{Script=Hiragana}]/u.test(letter) ? 2 : 1), 0);

test('A sentence without an end is cut at its commas, or anywhere if there are none', () => {
  const clause = '這是一個很長很長的句子的其中一段，';
  const lines = spoken(clause.repeat(12));
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(lengthOf(line) <= 100 && line.endsWith('，'), line);
  assert.equal(lines.join(''), clause.repeat(12));

  const endless = spoken('哈'.repeat(400));
  assert.ok(endless.every((line) => line.length <= 50));
  assert.equal(endless.join(''), '哈'.repeat(400));
  // Words stay whole if they can, and so do numbers.
  for (const line of spoken('wonderful '.repeat(40))) assert.match(line, /^(wonderful ?)+$/);
  for (const line of spoken('1,234,567 '.repeat(30))) assert.match(line, /^(1,234,567 ?)+$/);
  assert.equal(spoken('a'.repeat(300)).join(''), 'a'.repeat(300));
  // Neither does it cut a character in two.
  for (const line of spoken('𠮷'.repeat(200))) assert.match(line, /^𠮷+$/u);
});

test('Letters take less time than syllables, and a slow voice says less in one line', () => {
  const [letters] = spoken('word '.repeat(100)),
    [syllables] = spoken('好'.repeat(100));
  assert.deepEqual([letters.length, syllables.length], [99, 50]);
  const slow = linesOf('好'.repeat(100), 0.5),
    fast = linesOf('好'.repeat(100), 2);
  assert.deepEqual([slow.length, fast.length], [4, 2]);
});

test('A very long text does not hold up the page', () => {
  const begin = performance.now();
  assert.equal(linesOf('好。'.repeat(50000)).length, 50000);
  assert.ok(performance.now() - begin < 1500, String(performance.now() - begin));
});
