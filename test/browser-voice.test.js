import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserVoice } from '../src/browser-voice.js';
import { createSpeech, VOICES } from './fake-speech.js';

// A voice with a clock that only a test moves, and what it tells about a line.
function openVoice(voices = VOICES) {
  const speech = createSpeech(voices),
    timers = [],
    told = [];
  const browser = {
    ...speech.globals,
    now: 0,
    performance: { now: () => browser.now * 1000 },
    setTimeout: (act, ms) => timers.push({ act, at: browser.now + ms / 1000 }),
    clearTimeout: (id) => void (timers[id - 1] = null),
  };
  let changes = 0;
  const voice = createBrowserVoice({ onChange: () => changes++ }, browser);
  const events = { onStart: () => told.push('start'), onEnd: () => told.push('end'), onFail: (why) => told.push(why) };
  return {
    ...speech, voice, browser, told,
    changes: () => changes,
    say: (text, options = {}) => voice.say(text, { id: '美佳', rate: 1, pitch: 1, volume: 1, ...options }, events),
    /** Lets time pass, and whatever was to happen in it. */
    pass(seconds) {
      browser.now += seconds;
      timers.forEach((timer, i) => {
        if (!timer || timer.at > browser.now) return;
        timers[i] = null;
        timer.act();
      });
    },
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('The voices of a browser have an address, a language, and may need the internet', () => {
  const { voice } = openVoice();
  assert.deepEqual(voice.list()[0], { id: '美佳', name: '美佳', lang: 'zh-TW', isOnline: false });
  assert.equal(voice.list()[1].isOnline, true);
  // Some browsers write languages in a way of their own.
  assert.equal(voice.list()[4].lang, 'en-US');
});

test('Browsers find out about their voices later, and tell so', () => {
  const { voice, bring, changes } = openVoice([]);
  assert.deepEqual(voice.list(), []);
  bring(VOICES);
  assert.equal(voice.list().length, VOICES.length);
  assert.equal(changes(), 1);
});

test('It is known whether a browser still looks for its voices', () => {
  const { voice, speechSynthesis, changes, pass } = openVoice([]);
  assert.equal(voice.isSearching, true);
  pass(0.5);
  assert.deepEqual([voice.isSearching, changes()], [true, 0]);
  // This one finds them without telling so.
  speechSynthesis.voices = VOICES;
  assert.equal(voice.isSearching, false);
  pass(0.5);
  assert.equal(changes(), 1);
  assert.equal(openVoice().voice.isSearching, false);
  assert.equal(createBrowserVoice({ onChange() {} }, {}).isSearching, false, 'it cannot speak at all');
});

test('A browser that has no voices is not asked forever', () => {
  const { voice, changes, pass } = openVoice([]);
  for (let i = 0; i < 30; i++) pass(0.4);
  assert.deepEqual([voice.isSearching, changes()], [false, 1]);
});

test('A line is said with the voice and the settings that were chosen', () => {
  const { say, said } = openVoice();
  say('你好', { rate: 1.3, pitch: 1.2, volume: 0.4 });
  const [{ text, voice, lang, rate, pitch, volume }] = said;
  assert.deepEqual([text, voice.name, lang, rate, pitch, volume], ['你好', '美佳', 'zh-TW', 1.3, 1.2, 0.4]);
});

test('The mouth follows the words of a voice', () => {
  const { say, start, word, end, told, pass } = openVoice();
  const line = say('好，好');
  assert.equal(line.mouth().open, 0);
  start();
  assert.deepEqual(told, ['start']);
  pass(0.05);
  word(0);
  pass(0.06);
  assert.ok(line.mouth().open > 0.3);
  // The voice pauses for longer than anybody could know.
  pass(1.5);
  assert.equal(line.mouth().open, 0);
  word(2);
  pass(0.06);
  assert.ok(line.mouth().open > 0.3);
  end();
  assert.deepEqual(told, ['start', 'end']);
});

test('Sentences are no words', () => {
  const { say, start, word, pass } = openVoice();
  const line = say('你好你好');
  start();
  pass(0.5);
  const { open } = line.mouth();
  word(0, 'sentence');
  assert.equal(line.mouth().open, open);
});

test('What a voice has shown about itself counts for its next line', () => {
  const { say, start, word, end, pass } = openVoice();
  const first = say('你好你好');
  start();
  pass(0.4);
  assert.equal(first.mouth().open, 0, 'most voices of a system tell their words');
  word(0);
  pass(0.5);
  end();
  // This time the mouth waits for the first word.
  const line = say('你好你好');
  start();
  pass(0.3);
  assert.equal(line.mouth().open, 0);
  word(0);
  pass(0.1);
  assert.ok(line.mouth().open > 0.1);
  // Another voice may be another one in this as well.
  end();
  const other = say('你好你好', { id: 'Google 國語（臺灣）' });
  start();
  pass(0.1);
  assert.ok(other.mouth().open > 0.1);
});

test('A line that is stopped tells nothing any more', async () => {
  const { say, start, told, speechSynthesis } = openVoice();
  const line = say('你好');
  start();
  line.stop();
  await settle();
  assert.equal(speechSynthesis.cancelled, 1);
  assert.deepEqual(told, ['start']);
});

test('After a line was stopped the browser gets a moment before the next one', async () => {
  const { say, start, said, told, pass } = openVoice();
  say('你好').stop();
  // Safari would take the end of the last line for the end of this one.
  const line = say('再見');
  assert.equal(said.length, 1);
  pass(0.2);
  assert.equal(said[1].text, '再見');
  start();
  await settle();
  assert.deepEqual(told, ['start']);
  // One that is stopped in this moment is never said.
  line.stop();
  say('一').stop();
  say('二').stop();
  pass(1);
  assert.equal(said.length, 2);
  say('三');
  assert.equal(said.length, 3, 'nobody has to wait later on');
});

test('A line that is over cannot stop the next one', () => {
  const { say, start, end, speechSynthesis } = openVoice();
  const line = say('你好');
  start();
  end();
  say('再見');
  line.stop();
  assert.equal(speechSynthesis.cancelled, 0);
});

test('Some voices end with an error although they have said everything', () => {
  const { say, start, fail, told } = openVoice();
  say('你好');
  start();
  fail('interrupted');
  assert.deepEqual(told, ['start', 'end']);
});

test('Whatever keeps a voice from speaking is told', () => {
  const { say, start, fail, told } = openVoice();
  say('你好');
  fail('not-allowed');
  say('你好');
  start();
  fail('network');
  assert.deepEqual(told, ['not-allowed', 'start', 'network']);
});

test('A voice that never begins or never ends does not hold up the others', async () => {
  const { say, start, told, pass, speechSynthesis } = openVoice();
  say('你好');
  pass(9);
  await settle();
  assert.deepEqual(told, ['silent']);
  say('你好');
  pass(0.2);
  start();
  pass(2);
  assert.deepEqual(told, ['silent', 'start']);
  pass(30);
  await settle();
  assert.deepEqual(told, ['silent', 'start', 'end']);
  assert.equal(speechSynthesis.cancelled, 2);
});

test('A voice that is gone, and a browser without any, say so', () => {
  const { say, told, said } = openVoice();
  say('你好', { id: 'nobody' });
  assert.deepEqual([told, said.length], [['no-voice'], 0]);
  const mute = createBrowserVoice({ onChange() {} }, {});
  assert.deepEqual(mute.list(), []);
  const heard = [];
  mute.say('你好', { id: 'nobody' }, { onFail: (why) => heard.push(why) }).stop();
  assert.deepEqual(heard, ['no-voice']);
});

test('A phone only lets a page speak after it has done so during a click', () => {
  const wakeOn = (navigator) => {
    const speech = createSpeech(VOICES),
      browser = { ...speech.globals, navigator, performance, setTimeout() {}, clearTimeout() {} },
      voice = createBrowserVoice({ onChange() {} }, browser);
    voice.wake();
    voice.wake();
    return speech.said.map(({ text, volume }) => [text.trim(), volume]);
  };
  assert.deepEqual(wakeOn({ platform: 'iPhone', maxTouchPoints: 5 }), [['', 0]]);
  assert.deepEqual(wakeOn({ platform: 'MacIntel', maxTouchPoints: 5 }), [['', 0]], 'a tablet that says it is a computer');
  assert.deepEqual(wakeOn({ platform: 'MacIntel', maxTouchPoints: 0 }), []);
  assert.deepEqual(wakeOn({ platform: 'Win32', maxTouchPoints: 10 }), []);
  assert.deepEqual(wakeOn(undefined), []);
  createBrowserVoice({ onChange() {} }, { navigator: { platform: 'iPhone', maxTouchPoints: 5 } }).wake();
});
