import test from 'node:test';
import assert from 'node:assert/strict';
import { splitDocument } from '../src/live-protocol.js';
import { neutral } from '../src/motion.js';
import { createOutputVoice } from '../src/output-voice.js';
import { packVoice } from '../src/voice-document.js';
import { createSound } from './fake-sound.js';

const RATE = 8000;
const FRAME = 1 / 50;
// A tenth of a second of nothing, a long vowel, and nothing again.
const made = {
  samples: new Float32Array(RATE * 0.6).fill(0.5), rate: RATE,
  phones: [['<bos>', 10], ['a', 40], ['<eos>', 10]], frameMs: 10,
};
const pose = { ...neutral, yaw: 5, open: 0.1 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

// The voice of a page in OBS. A test moves the time of the sound.
function openVoice() {
  const { AudioContext, contexts } = createSound(),
    voice = createOutputVoice({ AudioContext, setTimeout: () => 0, clearTimeout() {} });
  const send = async (text) => {
    splitDocument(text, 5000, 'voice').forEach(voice.receive);
    await settle();
  };
  /** The mouth so many seconds after a sound has begun. */
  const mouthAt = (n, seconds) => {
    const [context] = contexts;
    context.currentTime = context.sources[n].startedAt + seconds;
    let shown = pose;
    for (let i = 0; i < 10; i++) shown = voice.cover(FRAME, pose);
    return shown;
  };
  return {
    voice, send, mouthAt,
    say: (how) => send(packVoice(made, { volume: 0.7, opening: 1, wait: 0.2, ...how })),
    sources: () => contexts[0]?.sources ?? [],
  };
}

test('A page in OBS plays what the editor sends, and its mouth follows the sound', async () => {
  const { voice, say, sources, mouthAt } = openVoice();
  assert.equal(voice.cover(FRAME, pose), pose);
  await say();
  const [source] = sources();
  assert.deepEqual([source.buffer.length, source.buffer.sampleRate], [made.samples.length, RATE]);
  assert.equal(source.to.gain.value, 0.7);
  assert.ok(Math.abs(source.startedAt - 0.2) < 1e-9);
  const { open, yaw } = mouthAt(0, -0.15);
  assert.ok(open < 0.01, 'the lips wait for the sound');
  assert.equal(yaw, 5);
  assert.ok(mouthAt(0, 0.3).open > 0.6);
  assert.ok(mouthAt(0, 0.59).open < 0.01);
  source.end();
  assert.equal(mouthAt(0, 0.7), pose, 'the pose has its own mouth again');
});

test('The mouth opens as far as the editor wants', async () => {
  const usual = openVoice(),
    small = openVoice();
  await usual.say();
  await small.say({ opening: 0.5 });
  const [wide, narrow] = [usual, small].map(({ mouthAt }) => mouthAt(0, 0.3).open);
  assert.ok(Math.abs(narrow / wide - 0.5) < 0.05, `${narrow} ${wide}`);
});

test('A line that comes too early waits for the end of the last one', async () => {
  const { say, sources } = openVoice();
  await say();
  await say({ volume: 0.2 });
  assert.equal(sources().length, 1);
  sources()[0].end();
  await settle();
  assert.deepEqual(sources().map(({ to }) => to.gain.value), [0.7, 0.2]);
});

test('Nothing is left to say once the editor has stopped the voice', async () => {
  const { voice, say, sources, mouthAt } = openVoice();
  await say();
  await say();
  voice.stop();
  await settle();
  assert.deepEqual([sources().length, sources()[0].isStopped], [1, true]);
  assert.equal(mouthAt(0, 0.3), pose);
  await say();
  assert.equal(sources().length, 2, 'the next line is heard');
});

test('Lines cannot pile up, because the editor sends one when the last one ends', async () => {
  const { say, sources } = openVoice();
  for (let i = 0; i < 20; i++) await say();
  for (let i = 0; i < 20; i++) {
    sources().at(-1).end();
    await settle();
  }
  assert.equal(sources().length, 5);
});

test('Something else, or a part of a line, makes no sound', async () => {
  const { voice, send, sources } = openVoice();
  await send('{"samples":"AAAA"}');
  await send('nonsense');
  splitDocument(packVoice(made, { volume: 1, opening: 1, wait: 0 }), 5000, 'voice').slice(1).forEach(voice.receive);
  await settle();
  assert.equal(sources().length, 0);
});
