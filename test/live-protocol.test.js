import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { controls } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import {
  ACTIONS,
  EXPRESSION_NAMES,
  VIEWS,
  broadcastRequest,
  createAssembler,
  documentId,
  isOutputUrl,
  outputUrl,
  packPose,
  pageRequest,
  readMessage,
  speaks,
  splitDocument,
} from '../src/live-protocol.js';

test('Commands from other programs are cleaned before use', () => {
  assert.deepEqual(readMessage({ type: 'expression', name: 'happy', toggle: true, seconds: 5, extra: 1 }), {
    type: 'expression', name: 'happy', toggle: true, seconds: 5,
  });
  assert.deepEqual(readMessage({ type: 'expression', name: 'none' }), {
    type: 'expression', name: 'none', toggle: false, seconds: undefined,
  });
  assert.deepEqual(readMessage({ type: 'action', name: 'timeline', loop: true }), {
    type: 'action', name: 'timeline', loop: true,
  });
  assert.deepEqual(readMessage({ type: 'stop' }), { type: 'stop' });
  assert.deepEqual(readMessage({ type: 'calibrate' }), { type: 'calibrate' });
  assert.deepEqual(readMessage({ type: 'view', name: 'face' }), { type: 'view', name: 'face' });
  assert.deepEqual(readMessage({ type: 'params', values: { open: 9, yaw: -99, bodyX: 0.5 } }), {
    type: 'params', values: { open: 1, yaw: -30, bodyX: 0.5 }, seconds: 1,
  });
  assert.equal(readMessage({ type: 'expression', name: 'sad', seconds: 1e9 }).seconds, 3600);
  // Only the page that shows a character knows the faces that belong to it.
  for (const name of ['my-a1b2c3d4', '👩‍👩‍👧 哭哭', '😀'.repeat(24)])
    assert.equal(readMessage({ type: 'expression', name }).name, name);
  assert.equal(EXPRESSION_NAMES.length, 12);
  assert.ok(ACTIONS.includes('wind') && ACTIONS.includes('demo'));
});

test('Anything unknown or malformed is ignored', () => {
  for (const raw of [
    null, undefined, 1, 'expression', [], {}, { type: 'eval' }, { type: '__proto__' },
    { type: 'expression', name: '' },
    { type: 'expression', name: 'two\nlines' },
    { type: 'expression', name: 'x'.repeat(65) },
    { type: 'expression', name: ['smile'] },
    { type: 'expression', name: 4 },
    { type: 'expression', name: null },
    { type: 'expression' },
    { type: 'action', name: 'unknown' },
    { type: 'view', name: 'crown' },
    { type: 'params', values: { nope: 1 } },
    { type: 'params', values: { open: 'wide' } },
    { type: 'params', values: { open: NaN } },
    { type: 'params', values: null },
    { type: 'pose' },
    { type: 'pose', pose: { yaw: 'left' } },
    { type: 'part', id: 'a', index: 2, count: 2, data: '' },
    { type: 'part', id: 'a', index: -1, count: 2, data: '' },
    { type: 'part', id: 'a', index: 0, count: 1e9, data: '' },
    { type: 'part', id: 5, index: 0, count: 1, data: '' },
    { type: 'part', id: 'a', index: 0, count: 1, data: {} },
    { type: 'voice', id: 'a', index: 1, count: 1, data: '' },
    { type: 'voice', id: 'a', index: 0, count: 1 },
  ])
    assert.equal(readMessage(raw), null, JSON.stringify(raw));
});

test('A pose survives the trip in three decimals and is completed and clamped', () => {
  const pose = { ...neutral, yaw: 12.345678, open: 0.33333, wind: 1.5 };
  const packed = JSON.parse(JSON.stringify({ type: 'pose', pose: packPose(pose) }));
  assert.deepEqual(readMessage(packed), { type: 'pose', pose: { ...neutral, yaw: 12.346, open: 0.333, wind: 1.5 } });
  assert.deepEqual(readMessage({ type: 'pose', pose: { yaw: 400, junk: 3 } }).pose, { ...neutral, yaw: 30 });
  // Values at rest are left out, so that the message stays small.
  assert.deepEqual(packPose(neutral), {});
});

test('Options accept only known values', () => {
  assert.deepEqual(
    readMessage({ type: 'options', view: 'full', low: true, background: 'green', physics: false }),
    { type: 'options', view: 'full', low: true, background: 'green', physics: false },
  );
  assert.deepEqual(
    readMessage({ type: 'options', view: 'up', low: 'yes', background: 'url(x)' }),
    { type: 'options' },
  );
});

test('A large document travels in parts and arrives intact', () => {
  const text = JSON.stringify({ name: '伏見アイコ "x" \\ 😀', data: 'A😀'.repeat(5000) });
  const parts = splitDocument(text, 1000);
  assert.ok(parts.length > 10 && parts.every((p) => p.data.length <= 1000));
  // A pair of surrogates cut in half would be damaged by JSON in the plug-in.
  assert.ok(parts.every((p) => p.data.isWellFormed?.() ?? true));
  assert.equal(new Set(parts.map((p) => p.id)).size, 1);
  assert.equal(parts[0].id, documentId(text));
  const add = createAssembler();
  const results = parts.map((p) => add(readMessage(JSON.parse(JSON.stringify(p)))));
  assert.ok(results.slice(0, -1).every((r) => r === null));
  assert.equal(results.at(-1), text);
  // What a voice says travels in the same way, and nobody takes it for a character.
  const [spoken] = splitDocument('hello', undefined, 'voice');
  assert.deepEqual(readMessage(spoken), { type: 'voice', id: documentId('hello'), index: 0, count: 1, data: 'hello' });
  assert.deepEqual(readMessage({ type: 'hush', extra: 1 }), { type: 'hush' });
  // Sent again after a reconnect, in the middle of another document.
  const other = splitDocument('other', 2);
  assert.equal(add(other[0]), null);
  assert.equal(parts.map(add).at(-1), text);
  assert.deepEqual(other.slice(1).map(add).at(-1), 'other');
});

test('Unfinished documents cannot pile up', () => {
  const add = createAssembler({ limit: 100 });
  const [first, ...rest] = splitDocument('a'.repeat(60), 20);
  add(first);
  for (let i = 0; i < 5; i++) add(splitDocument('b' + i + 'c'.repeat(30), 20)[0]);
  // The first one was dropped to make room, so its other parts do not complete it.
  assert.deepEqual(rest.map(add), [null, null]);
  // Too large to accept at all.
  assert.ok(splitDocument('d'.repeat(200), 20).map(add).every((r) => r === null));
});

test('The output address keeps the page and drops everything else', () => {
  assert.equal(outputUrl('https://example.com/mochi/index.html?x=1#top'), 'https://example.com/mochi/index.html?mochi-output');
  assert.equal(outputUrl('https://example.com/mochi/', 'full'), 'https://example.com/mochi/?mochi-output&view=full');
  assert.equal(outputUrl('file:///Users/me/Mochi%20Live/index.html'), 'file:///Users/me/Mochi%20Live/index.html?mochi-output');
  assert.ok(isOutputUrl('https://example.com/mochi/?mochi-output'));
  // Only a page with this mark says something, because all the pages in OBS get the same messages.
  const spoken = outputUrl('https://example.com/mochi/', 'full', true);
  assert.equal(spoken, 'https://example.com/mochi/?mochi-output&view=full&voice');
  assert.equal(outputUrl('https://example.com/mochi/', null, true), 'https://example.com/mochi/?mochi-output&voice');
  // Whoever has written an address cannot bring the mark along.
  assert.equal(outputUrl('https://example.com/mochi/', 'x&voice'), 'https://example.com/mochi/?mochi-output');
  const silent = ['https://example.com/?mochi-output&view=voice', '', undefined];
  assert.deepEqual([spoken, ...silent].map(speaks), [true, false, false, false]);
  assert.ok(isOutputUrl('file:///a/index.html?mochi-output&view=full'));
  const others = ['https://example.com/mochi/', 'https://example.com/?mochi-output_mode=1', 'https://widgets.example/alerts?token=1&output=json'];
  for (const url of [...others, 'about:blank', '', undefined])
    assert.equal(isOutputUrl(url), false, url);
});

test('The guides only show messages that work, and name everything there is', () => {
  const smile = { type: 'expression', name: 'smile' };
  for (const folder of ['', 'en/', 'zh-TW/', 'zh-CN/']) {
    const guide = readFileSync(`docs/${folder}OBS.md`, 'utf8');
    const messages = [...guide.matchAll(/`(\{ "type"[^`]+\})`/g)].map(([, text]) => JSON.parse(text));
    assert.equal(messages.length, 7, folder);
    for (const message of messages) assert.ok(readMessage(message), folder + JSON.stringify(message));
    const requests = [...guide.matchAll(/```json\n([\s\S]+?)```/g)].map(([, text]) => JSON.parse(text));
    assert.deepEqual(requests, [pageRequest(smile)[1], broadcastRequest(smile)[1]]);
    // The wind of a character has settings of its own.
    const values = controls.map(([key]) => key).filter((key) => key !== 'wind');
    for (const name of [...EXPRESSION_NAMES, ...ACTIONS, ...VIEWS, ...values, 'bodyX', 'bodyY', 'bodyZ'])
      assert.ok(guide.includes('`' + name + '`'), folder + name);
  }
});
