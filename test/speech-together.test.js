import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserVoice } from '../src/browser-voice.js';
import { createSpeaker } from '../src/speaker.js';
import { VOICES, createSpeech } from './fake-speech.js';

// A speaker with the voices of a browser. A test decides what these do, and how much time passes.
function openTogether() {
  const speech = createSpeech(VOICES),
    timers = new Map(),
    fails = [];
  let now = 0,
    ids = 0;
  const browser = {
    ...speech.globals,
    performance: { now: () => now * 1000 },
    setTimeout: (act, ms) => (timers.set(++ids, { act, at: now + ms / 1000 }), ids),
    clearTimeout: (id) => void timers.delete(id),
  };
  const voice = createBrowserVoice({ onChange() {} }, browser),
    speaker = createSpeaker({
      say: (text, events) => voice.say(text, { id: '美佳', rate: 1, pitch: 1, volume: 1 }, events),
      onChange() {},
      onFail: (reason) => fails.push(reason),
    });
  return {
    ...speech, speaker, fails,
    async pass(seconds) {
      now += seconds;
      for (const [id, { act, at }] of [...timers]) if (at <= now && timers.delete(id)) act();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test('A line whose end is never told does not take the next ones along', async () => {
  const { speaker, said, start, end, pass, fails } = openTogether();
  speaker.say('一。二。三。');
  start();
  await pass(60);
  await pass(0.2);
  assert.deepEqual([said.map(({ text }) => text), fails, speaker.state], [['一。', '二。'], [], 'preparing']);
  start();
  end();
  assert.equal(said[2].text, '三。');
});

test('A line can follow right after another one was stopped', async () => {
  const { speaker, said, start, end, pass, fails } = openTogether();
  speaker.say('一。');
  start();
  speaker.stop();
  speaker.say('二。');
  await pass(0.2);
  assert.deepEqual([said[1].text, fails, speaker.state], ['二。', [], 'preparing']);
  start();
  assert.equal(speaker.state, 'speaking');
  end();
  assert.equal(speaker.state, 'quiet');
});
