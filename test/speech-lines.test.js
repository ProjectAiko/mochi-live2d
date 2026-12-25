import test from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, withoutTags } from '../src/speech-lines.js';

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
  assert.deepEqual(linesOf('好開心😀👍🏻！'), [{ text: '好開心😀👍🏻！', spoken: '好開心！', tags: [] }]);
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
  assert.deepEqual(spoken('真的⁉️太好了‼\ufe0e走吧❗好嗎❓'), ['真的!?', '太好了!!', '走吧!', '好嗎?']);
});

test('A smiley alone is a line without words, as it still shows a feeling', () => {
  assert.deepEqual(linesOf('你好。😀'), [{ text: '你好。😀', spoken: '你好。', tags: [] }]);
  assert.deepEqual(linesOf('😀'), [{ text: '😀', spoken: '', tags: [] }]);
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
  // Neither does one of signs that end a line for some programs only.
  const lines = '\u2028'.repeat(9999);
  for (const odd of ['a' + lines, '\u2028# '.repeat(3333) + 'a', 'a' + ' '.repeat(9999) + 'b', '#'.repeat(9999)]) {
    const start = performance.now();
    linesOf(odd);
    assert.ok(performance.now() - start < 60, `${JSON.stringify(odd.slice(0, 6))} took ${performance.now() - start}`);
  }
});

test('Letters that stand for a face are not read out one by one', () => {
  assert.deepEqual(spoken('笑死XD 太好笑了'), ['笑死 太好笑了']);
  assert.deepEqual(spoken('それなwww。もう寝るねzzz'), ['それな。', 'もう寝るね']);
  assert.deepEqual(spoken('好難過QQ'), ['好難過']);
  assert.deepEqual(spoken('麻糬QQ的，很好吃。'), ['麻糬QQ的，很好吃。']);
});

// Marks that a test knows. Everything else between brackets is a part of the text.
const readTag = (name) => ({ happy: { face: 'happy' }, sad: { face: 'sad' }, nod: { act: 'nod' } })[name.toLowerCase()] ?? null;
const tagged = (text) =>
  linesOf(text, 1, readTag).map((line) => [line.spoken, line.tags.map(({ face, act }) => face ?? act).join('+')]);

test('A mark says how a sentence is acted, and is not read out', () => {
  assert.deepEqual(tagged('[happy]やったー！[sad]でも疲れた。'), [['やったー！', 'happy'], ['でも疲れた。', 'sad']]);
  assert.deepEqual(tagged('【Happy】你好。［nod］對。'), [['你好。', 'happy'], ['對。', 'nod']]);
  assert.deepEqual(tagged('[ happy ] [nod] 好啊。'), [['好啊。', 'happy+nod']]);
  assert.deepEqual(tagged('今天[happy]真好。明天呢？'), [['今天真好。', 'happy'], ['明天呢？', '']]);
  assert.deepEqual(linesOf('[happy]好😀', 1, readTag), [{ text: '好😀', spoken: '好', tags: [{ face: 'happy' }] }]);
});

test('A mark takes no space away from the words around it, and does not hide the end of a sentence', () => {
  assert.deepEqual(tagged('Hello[happy] world'), [['Hello world', 'happy']]);
  assert.deepEqual(tagged('Yes[nod] I do.'), [['Yes I do.', 'nod']]);
  assert.deepEqual(tagged('Hello [happy] world [nod] again'), [['Hello world', 'happy'], ['again', 'nod']]);
  assert.deepEqual(tagged('Great.[happy] Thank you.'), [['Great.', ''], ['Thank you.', 'happy']]);
  assert.deepEqual(tagged('Great. [happy]Thank you.'), [['Great.', ''], ['Thank you.', 'happy']]);
});

test('A second mark in a sentence cuts it there, because the face changes in the middle', () => {
  assert.deepEqual(tagged('[happy]做完了，[sad]可是好累。'), [['做完了，', 'happy'], ['可是好累。', 'sad']]);
  assert.deepEqual(tagged('做完了，[sad]可是好累。'), [['做完了，可是好累。', 'sad']]);
});

test('A mark on a line of its own belongs to the next sentence, or to the last one if nothing follows', () => {
  assert.deepEqual(tagged('[happy]\n你好。'), [['你好。', 'happy']]);
  assert.deepEqual(tagged('你好。[happy]'), [['你好。', 'happy']]);
  assert.deepEqual(tagged('你好。[happy]。[nod]對。'), [['你好。', ''], ['對。', 'happy+nod']]);
  assert.deepEqual(tagged('[happy]'), [['', 'happy']]);
  assert.deepEqual(tagged('[nod]😀'), [['', 'nod']]);
});

test('More marks than anybody needs are left out as well', () => {
  const [line] = linesOf('[x]'.repeat(7000) + '好。', 1, () => ({ face: 'happy' }));
  assert.equal(line.spoken, '好。');
});

test('Other words between brackets are said, and nobody can write a mark in secret', () => {
  assert.deepEqual(tagged('【重要】今天停播。'), [['【重要】今天停播。', '']]);
  assert.deepEqual(tagged('[1] 陣列 a[i] 和 [happy birthday]。'), [['[1] 陣列 a[i] 和 [happy birthday]。', '']]);
  assert.deepEqual(tagged('\ue000你好\uf123。'), [['你好。', '']]);
  assert.deepEqual(linesOf('[happy]你好。').map((line) => line.spoken), ['[happy]你好。'], 'without a reader nothing is a mark');
});

test('A text can be shown without its marks', () => {
  const shown = (text) => withoutTags(text, readTag);
  assert.equal(shown('[happy] 你好！[nod]今天[1]很好。'), '你好！今天[1]很好。');
  assert.equal(shown('Hi! [sad] It rains.\n【happy】Bye.'), 'Hi! It rains.\nBye.');
  assert.equal(shown('你好！[hap'), '你好！', 'one that is still being written');
  assert.equal(shown('你好！[happy]'), '你好！');
  assert.equal(shown('[nod]'), '');
});
