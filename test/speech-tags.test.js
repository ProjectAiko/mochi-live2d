import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPRESSIONS } from '../src/expressions.js';
import { MOVES } from '../src/gestures.js';
import { DICT } from '../src/i18n.js';
import { createTagReader, markFor } from '../src/speech-tags.js';

const readTag = createTagReader();

test('A mark can be the name on a button in every language', () => {
  for (const text of Object.values(DICT)) {
    for (const face of Object.keys(EXPRESSIONS)) assert.deepEqual(readTag(text['expr.' + face]), { face }, text['expr.' + face]);
    for (const act of MOVES) assert.deepEqual(readTag(text['act.' + act]), { act }, text['act.' + act]);
  }
});

test('It can be the name that a program uses, in capital letters as well', () => {
  for (const [name, face] of Object.entries({
    happy: 'happy', HAPPY: 'happy', joy: 'happy', Fun: 'happy', relaxed: 'smile', sorrow: 'sad', sadness: 'sad', anger: 'angry',
    surprise: 'surprised', fear: 'surprised', embarrassed: 'shy', smirk: 'wink', excited: 'genki', disgust: 'tsun',
    tired: 'sleepy', 'eyes closed': 'closed', ｈａｐｐｙ: 'happy', 悲しい: 'sad', 笑顔: 'smile', 難過: 'sad', 难过: 'sad', 高興: 'happy', 眠そう: 'sleepy',
  }))
    assert.deepEqual(readTag(name), { face }, name);
  for (const [name, act] of Object.entries({
    nod: 'nod', 'shake head': 'shake', 'head-tilt': 'tilt', Bow: 'bow', jump: 'hop', うなずく: 'nod', 搖頭: 'shake', 首をかしげる: 'tilt',
    お辞儀: 'bow',
  }))
    assert.deepEqual(readTag(name), { act }, name);
});

test('One mark takes a face away again', () => {
  for (const name of ['none', 'neutral', 'Neutral', '普通', '一般']) assert.deepEqual(readTag(name), { face: 'none' }, name);
});

test('A face of the character has a mark of its own, which comes before what programs say', () => {
  const own = [{ id: 'my-1', name: '抱抱', values: {} }, { id: 'my-2', name: 'Joy', values: {} }],
    read = createTagReader(() => own);
  assert.deepEqual(read('抱抱'), { face: 'my-1' });
  assert.deepEqual([read('Joy'), read('joy')], [{ face: 'my-2' }, { face: 'my-2' }]);
  assert.deepEqual(read('happy'), { face: 'happy' });
  own.length = 0;
  assert.equal(read('抱抱'), null);
  assert.deepEqual(read('joy'), { face: 'happy' });
});

test('A name with brackets of its own has a mark as well', () => {
  const read = createTagReader(() => [{ id: 'my-1', name: '[笑] 抱抱', values: {} }, { id: 'my-2', name: '【】', values: {} }]);
  assert.equal(markFor('[笑] 抱抱'), '[笑 抱抱]');
  assert.deepEqual(read('笑 抱抱'), { face: 'my-1' });
  assert.equal(read(''), null);
});

test('Anything else between brackets is a part of the text', () => {
  for (const name of ['1', '注意', '重要なお知らせ', '新聞', 'BGM', 'toString', 'constructor', '__proto__', 'my-1', '', ' '])
    assert.equal(readTag(name), null, name);
});
