import test from 'node:test';
import assert from 'node:assert/strict';
import { createJapaneseVoice } from '../src/japanese-voice.js';
import { createVoiceWorkers } from './fake-chibi.js';

const usual = { id: 'chibi:mio', rate: 1, volume: 0.7, opening: 1.1 };

// A player that plays nothing. A test says how far it is.
function createPlayer() {
  const plays = [],
    player = {
      plays,
      async play(sound, { volume, opening, onEnd }) {
        await player.waiting;
        if (player.isMuted) throw new Error('not-allowed');
        const playing = {
          sound, volume, opening, end: onEnd, at: 0, isStopped: false,
          seconds: () => playing.at, stop: () => (playing.isStopped = true),
        };
        plays.push(playing);
        return playing;
      },
    };
  return player;
}

function openVoice(heard = {}) {
  const workers = createVoiceWorkers(heard),
    browser = { ...workers.globals, setTimeout: () => 0, clearTimeout() {} },
    player = createPlayer(),
    said = [],
    events = Object.fromEntries(
      ['onStart', 'onEnd', 'onFail'].map((name) => [name, (reason) => said.push([name, reason].filter(Boolean).join(' '))]),
    );
  const voice = createJapaneseVoice({ onChange() {} }, { player, program: () => '', browser });
  return { ...workers, player, voice, said, events, heard };
}

test('There are two voices, which stay on this computer', () => {
  const { voice, workers } = openVoice();
  assert.deepEqual(voice.list(), [
    { id: 'chibi:mio', name: 'Mio', lang: 'ja-JP', isOnline: false },
    { id: 'chibi:yamato', name: 'Yamato', lang: 'ja-JP', isOnline: false },
  ]);
  assert.equal(workers.length, 0, 'looking at them downloads nothing');
});

test('A line is spoken with the chosen voice, speed, and volume, and the mouth follows the sound', async () => {
  const { voice, player, heard, said, events, settle } = openVoice();
  const line = voice.say('ああ', { ...usual, id: 'chibi:yamato', rate: 1.3 }, events);
  assert.deepEqual(line.mouth(), { open: 0, round: 0, mouthW: 0 });
  await settle();
  assert.deepEqual(heard.lines, [{ text: 'ああ', voice: 'yamato', speed: 1.3 }]);
  assert.deepEqual([player.plays[0].volume, player.plays[0].opening, said], [0.7, 1.1, ['onStart']]);
  player.plays[0].at = 0.2;
  assert.ok(line.mouth().open > 0.6);
  player.plays[0].at = 0.4;
  assert.equal(line.mouth().open, 0);
  player.plays[0].end();
  assert.deepEqual(said, ['onStart', 'onEnd']);
});

test('A line that is stopped while it is made or played stays silent', async () => {
  const { voice, player, said, events, settle, heard } = openVoice();
  voice.say('あ', usual, events).stop();
  await settle();
  assert.deepEqual([player.plays.length, said, heard.lines], [0, [], []], 'nobody makes it once the voice is there');
  const line = voice.say('い', usual, events);
  await settle();
  line.stop();
  line.stop();
  player.plays[0].end();
  assert.deepEqual([player.plays[0].isStopped, said], [true, ['onStart']]);
});

test('A line that is stopped while the sound is turned on is not heard either', async () => {
  const { voice, player, said, events, settle } = openVoice();
  let turnOn;
  player.waiting = new Promise((resolve) => (turnOn = resolve));
  const line = voice.say('あ', usual, events);
  await settle();
  line.stop();
  turnOn();
  await settle();
  assert.deepEqual([player.plays[0].isStopped, said], [true, []]);
});

test('It tells why a line cannot be heard', async () => {
  const { voice, player, said, events, settle, heard } = openVoice();
  voice.say('안녕', usual, events);
  await settle();
  player.isMuted = true;
  voice.say('あ', usual, events);
  await settle();
  assert.deepEqual(said, ['onFail unreadable', 'onFail not-allowed']);
  assert.equal(heard.lines.length, 1);
});
