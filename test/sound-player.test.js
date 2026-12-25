import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoundPlayer } from '../src/sound-player.js';
import { createSound } from './fake-sound.js';

const sound = { samples: Float32Array.of(0, 0.5, -0.5), rate: 24000 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

function openPlayer({ isRecorded, ...options } = {}) {
  const { AudioContext, contexts } = createSound(options),
    timers = new Map();
  let ids = 0;
  const browser = {
    AudioContext,
    setTimeout: (act, ms) => (timers.set(++ids, { act, ms }), ids),
    clearTimeout: (id) => void timers.delete(id),
  };
  const player = createSoundPlayer(browser, { isRecorded });
  /** Runs what was to happen after some time. */
  const pass = () => [...timers].forEach(([id, { act }]) => (timers.delete(id), act()));
  return { player, contexts, timers, pass };
}

test('A sound is played at its own speed and as loud as it should be', async () => {
  const { player, contexts } = openPlayer();
  await player.play(sound, { volume: 0.4 });
  const [{ sources: [source] }] = contexts;
  assert.deepEqual([...source.buffer.data], [...sound.samples]);
  assert.deepEqual([source.buffer.channels, source.buffer.sampleRate], [1, 24000]);
  assert.deepEqual([source.to.gain.value, source.to.to], [0.4, 'speakers']);
});

test('It tells how much of the sound has been heard, which is later than when it was sent', async () => {
  const { player, contexts } = openPlayer({ latency: 0.05 });
  const playing = await player.play(sound, { volume: 1 }),
    [context] = contexts;
  assert.ok(playing.seconds() <= 0);
  context.currentTime = 1;
  assert.ok(Math.abs(playing.seconds() - (1 - context.sources[0].startedAt - 0.05)) < 1e-9);
});

test('It tells when a sound is over, but not when it was stopped', async () => {
  const { player, contexts } = openPlayer();
  const ends = [];
  await player.play(sound, { volume: 1, onEnd: () => ends.push(1) });
  const second = await player.play(sound, { volume: 1, onEnd: () => ends.push(2) }),
    { sources } = contexts[0];
  sources[0].end();
  assert.deepEqual(ends, [1]);
  second.stop();
  sources[1].end();
  assert.deepEqual([ends, sources[1].isStopped, contexts.length], [[1], true, 1]);
  second.stop();
});

test('A click wakes the sound, because pages may not make any on their own', async () => {
  const { player, contexts } = openPlayer({ state: 'suspended' });
  player.wake();
  assert.equal(contexts[0].resumed, 1);
  await player.play(sound, { volume: 1 });
  assert.equal(contexts[0].state, 'running');
});

test('A page that may not make any sound says so', async () => {
  const { player, contexts, pass } = openPlayer({ state: 'suspended' });
  player.wake();
  contexts[0].state = 'suspended';
  contexts[0].isBlocked = true;
  const played = assert.rejects(player.play(sound, { volume: 1 }), /not-allowed/);
  await settle();
  pass();
  await played;
  await assert.rejects(createSoundPlayer({}).play(sound, { volume: 1 }), /no-sound/);
  createSoundPlayer({}).wake();
});

test('The speakers are let go when there has been nothing to hear for a while', async () => {
  const { player, contexts, pass } = openPlayer();
  await player.play(sound, { volume: 1 });
  const [context] = contexts;
  pass();
  assert.equal(context.suspended, 0, 'something is still playing');
  context.sources[0].end();
  await player.play(sound, { volume: 1 });
  pass();
  assert.equal(context.suspended, 0, 'and again');
  context.sources[1].end();
  pass();
  assert.equal(context.suspended, 1);
  await player.play(sound, { volume: 1 });
  assert.equal(context.state, 'running');
});

test('Speakers that were woken for nothing are let go as well, but not while a sound is on its way', async () => {
  const { player, contexts, pass, timers } = openPlayer();
  player.wake();
  player.wake();
  assert.equal(timers.size, 1);
  pass();
  const [context] = contexts;
  assert.equal(context.suspended, 1);
  context.isBlocked = true;
  player.wake();
  const played = player.play(sound, { volume: 1 });
  assert.equal(timers.size, 1, 'only the time that a browser may take is left');
  pass();
  await assert.rejects(played, /not-allowed/);
  assert.equal(context.suspended, 1);
});

test('A sound can begin a little later, and nothing of it has been heard until then', async () => {
  const { player, contexts } = openPlayer();
  const playing = await player.play(sound, { volume: 1, wait: 0.2 });
  assert.ok(Math.abs(contexts[0].sources[0].startedAt - 0.2) < 1e-9);
  assert.ok(Math.abs(playing.seconds() + 0.2) < 1e-9);
});

test('A page that OBS records always makes a sound that nobody else can hear', async () => {
  const { player, contexts, pass } = openPlayer({ isRecorded: true });
  await player.play(sound, { volume: 1 });
  const [context] = contexts,
    [hum] = context.hums;
  // OBS listens as long as there is something to hear.
  assert.deepEqual([hum.to, hum.isOn], ['speakers', true]);
  assert.ok(hum.offset.value > 0 && hum.offset.value <= 0.001);
  context.sources[0].end();
  pass();
  assert.equal(context.state, 'suspended', 'it costs something, so it is over at some time');
  await player.play(sound, { volume: 1 });
  assert.deepEqual([context.state, context.hums.length], ['running', 1]);

  const other = openPlayer();
  await other.player.play(sound, { volume: 1 });
  assert.equal(other.contexts[0].hums.length, 0);
});
