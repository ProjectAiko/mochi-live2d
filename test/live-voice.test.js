import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssembler } from '../src/live-protocol.js';
import { createLiveVoice } from '../src/live-voice.js';
import { readVoice } from '../src/voice-document.js';

const RATE = 8000;
const line = (seconds = 1) => ({
  samples: new Float32Array(RATE * seconds).fill(0.25), rate: RATE, phones: [['a', 10 * seconds]], frameMs: 100,
});
const how = { volume: 0.6, opening: 1.2 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

// An OBS that writes down what it gets. `answer` can hold up or refuse a message.
function open() {
  const lab = { isHeard: true, isThere: true, clock: 0, received: [], answer: async () => {} };
  const obs = {
    async isHeard() {
      if (lab.isHeard instanceof Error) throw lab.isHeard;
      return lab.isHeard;
    },
    async send(message) {
      await lab.answer(message);
      lab.received.push(message);
    },
  };
  lab.voice = createLiveVoice({ obs, isThere: () => lab.isThere, now: () => lab.clock });
  lab.lines = () => {
    const assemble = createAssembler();
    return lab.received.filter(({ type }) => type === 'voice').map(assemble).filter(Boolean).map(readVoice);
  };
  return lab;
}

test('A line goes to OBS as a whole, together with how it is said', async () => {
  const { voice, lines, received } = open(),
    made = line(20);
  assert.deepEqual(await voice.say(made, how), { wait: 0.2 });
  assert.ok(received.length > 1, 'a long one takes more than one message');
  const [{ samples, ...others }] = lines();
  assert.deepEqual(others, { rate: RATE, phones: made.phones, frameMs: 100, ...how, wait: 0.2 });
  assert.equal(samples.length, made.samples.length);
});

test('Only the first line after a while waits until OBS listens', async () => {
  const lab = open(),
    wait = async (seconds) => (await lab.voice.say(line(seconds), how)).wait;
  assert.equal(await wait(8), 0.2);
  lab.clock = 9000;
  assert.equal(await wait(1), 0);
  lab.clock = 22000;
  assert.equal(await wait(1), 0, 'the page goes on listening for a while');
  lab.clock = 60000;
  assert.equal(await wait(1), 0.2);
  // A page that has been opened anew has to begin once more.
  lab.voice.restart();
  assert.equal(await wait(1), 0.2);
});

test('The page rests as long after a line that was stopped as after one that has ended', async () => {
  const lab = open(),
    { voice } = lab;
  await voice.say(line(30), how);
  lab.clock = 1000;
  voice.hush();
  lab.clock = 22000;
  assert.deepEqual(await voice.say(line(), how), { wait: 0.2 }, 'the rest of the first line was never heard');
  voice.hush();
  lab.clock = 30000;
  assert.deepEqual(await voice.say(line(), how), { wait: 0 });
  // A stop does not wake it.
  lab.clock = 90000;
  voice.hush();
  assert.deepEqual(await voice.say(line(), how), { wait: 0.2 });
});

test('A line stays here if the page is not there, or viewers would not hear it', async () => {
  const lab = open();
  lab.isThere = false;
  assert.equal(await lab.voice.say(line(), how), null);
  Object.assign(lab, { isThere: true, isHeard: false });
  assert.equal(await lab.voice.say(line(), how), null);
  lab.isHeard = new Error('closed');
  assert.equal(await lab.voice.say(line(), how), null);
  assert.deepEqual(lab.received, []);
});

test('A line that only arrives in part is taken back and stays here', async () => {
  const lab = open();
  lab.answer = async ({ index }) => {
    if (index === 1) throw new Error('no answer');
  };
  assert.equal(await lab.voice.say(line(20), how), null);
  await settle();
  assert.equal(lab.received.at(-1).type, 'hush');
  // The page is not listening either.
  lab.answer = async () => {};
  assert.deepEqual(await lab.voice.say(line(), how), { wait: 0.2 });
});

test('A line that follows a stop cannot be stopped by it', async () => {
  const lab = open();
  await lab.voice.say(line(), how);
  let release;
  lab.answer = ({ type }) => (type === 'hush' ? new Promise((resolve) => (release = resolve)) : undefined);
  lab.voice.hush();
  const next = lab.voice.say(line(), how);
  await settle();
  assert.equal(lab.received.length, 1, 'OBS works on several messages at once, so the next one waits');
  release();
  await next;
  assert.deepEqual(lab.received.map(({ type }) => type), ['voice', 'hush', 'voice']);
  // Nobody has to hear about it when the connection is gone.
  lab.answer = async () => {
    throw new Error('closed');
  };
  lab.voice.hush();
  await settle();
});
