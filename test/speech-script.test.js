import test from 'node:test';
import assert from 'node:assert/strict';
import { createScript, scriptOf } from '../src/speech-script.js';
import { createTagReader } from '../src/speech-tags.js';
import { measure } from './measure.js';

const readTag = createTagReader();
const acted = (text, how) =>
  scriptOf(text, { voice: 'zh-TW', readTag, ...how }).map(({ spoken, face, act }) => [spoken, face, act]);

test('Each line has the face and the movement that its words ask for', () => {
  assert.deepEqual(acted('大家好！今天有八個關卡。謝謝你們陪我，好開心！唉，要說再見了。'), [
    ['大家好！', 'smile', 'bow'], ['今天有八個關卡。', null, null], ['謝謝你們陪我，好開心！', 'happy', 'bow'],
    ['唉，要說再見了。', 'sad', null],
  ]);
});

test('A mark decides about the face from there on, until another one ends it', () => {
  assert.deepEqual(acted('[生氣]今天天氣很好。好開心！[普通]真的好開心！'), [
    ['今天天氣很好。', 'angry', null], ['好開心！', 'angry', null], ['真的好開心！', 'none', null],
  ]);
  assert.deepEqual(acted('好開心！[難過]沒事。'), [['好開心！', 'happy', null], ['沒事。', 'sad', null]]);
});

test('A mark for a movement is for its own line, and words still move the head in the others', () => {
  assert.deepEqual(acted('[點頭]今天天氣很好。明天也是。不行！'), [
    ['今天天氣很好。', null, 'nod'], ['明天也是。', null, null], ['不行！', null, 'shake'],
  ]);
  assert.deepEqual(acted('[開心][歪頭]不行！'), [['不行！', 'happy', 'tilt']]);
});

test('A smiley or a mark on its own is acted without a word', () => {
  assert.deepEqual(acted('😂'), [['', 'laugh', null]]);
  assert.deepEqual(acted('[鞠躬]'), [['', null, 'bow']]);
  assert.deepEqual(acted('[害羞]'), [['', 'shy', null]]);
});

test('A mark behind a line is about that line, unless it has one already', () => {
  assert.deepEqual(acted('今天天氣很好。[生氣]'), [['今天天氣很好。', 'angry', null]]);
  assert.deepEqual(acted('[開心]我贏了！[普通]'), [['我贏了！', 'happy', null]]);
  assert.deepEqual(acted('[開心]我贏了！[驚訝]'), [['我贏了！', 'happy', null], ['', 'surprised', null]]);
});

test('A line with neither words nor a feeling is left out', () => {
  assert.deepEqual(acted('！？'), []);
  assert.deepEqual(acted('🍰'), []);
  assert.deepEqual(acted('  '), []);
  assert.deepEqual(acted('[普通]'), []);
});

test('Nothing is read out of the words if nobody wants that, but marks still count', () => {
  assert.deepEqual(acted('好開心！不行！[生氣]謝謝。', { isReading: false }), [
    ['好開心！', null, null], ['不行！', null, null], ['謝謝。', 'angry', null],
  ]);
  assert.deepEqual(acted('😂', { isReading: false }), []);
});

test('The language of the voice decides how characters are read that two languages share', () => {
  assert.deepEqual(acted('大丈夫。最高！', { voice: 'ja-JP' }).at(-1), ['最高！', 'happy', null]);
  assert.deepEqual(acted('大丈夫。最高！', { voice: 'zh-TW' }).at(-1), ['最高！', null, null]);
});

test('A long text is ready at once', () => {
  const { result, ms } = measure(() => scriptOf('今天真的好開心，謝謝大家！'.repeat(770), { voice: 'zh-TW', readTag }));
  assert.equal(result.length, 770);
  assert.ok(ms < 400, `${ms} ms`);
});

test('A text can come in pieces, and a face stays until another one comes', () => {
  const read = createScript(),
    facesIn = (text) => read(text, { voice: 'zh-TW', readTag }).map(({ face }) => face);
  assert.deepEqual(facesIn('好開心！'), ['happy']);
  assert.deepEqual(facesIn('[生氣]今天天氣很好。'), ['angry']);
  assert.deepEqual(facesIn('好開心！'), ['angry']);
  assert.deepEqual(facesIn('明天見。[普通]真的。'), ['angry', 'none']);
  assert.deepEqual(facesIn('好開心！'), ['none']);
  assert.deepEqual(createScript()('好開心！', { voice: 'zh-TW', readTag }).map(({ face }) => face), ['happy'], 'another text');
});
