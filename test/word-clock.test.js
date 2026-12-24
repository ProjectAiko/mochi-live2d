import test from 'node:test';
import assert from 'node:assert/strict';
import { createMouthTrack } from '../src/mouth-track.js';
import { soundsOf } from '../src/speech-sounds.js';
import { createWordClock } from '../src/word-clock.js';

// What voices of macOS told while they were speaking: milliseconds, and the place in the text.
const HEARD = {
  Kyoko: {
    lang: 'ja-JP', text: 'こんにちは、今日はいい天気ですね。', end: 3520,
    words: [[734, 0], [1653, 5], [1653, 6], [2377, 9], [2551, 10], [2551, 11], [3146, 13], [3147, 14], [3467, 16]],
  },
  Meijia: {
    lang: 'zh-TW', text: '今天天氣很好，我們一起去公園散步吧！真的好開心。', end: 5569,
    words: [
      [457, 0], [854, 2], [1300, 4], [2187, 6], [2189, 7], [2484, 9], [2923, 11], [3561, 12], [3562, 14], [4138, 16], [4138, 17],
      [4341, 18], [4875, 20], [4875, 21], [5535, 23],
    ],
  },
  Tingting: {
    lang: 'zh-CN', text: '今天天气很好，我们一起去公园散步吧！', end: 4239,
    words: [
      [302, 0], [723, 2], [1241, 4], [1487, 5], [2132, 6], [2132, 7], [2362, 9], [2809, 11], [3065, 12], [3524, 14], [3940, 16],
      [4196, 17],
    ],
  },
  Samantha: {
    lang: 'en-US', text: 'Hello, how are you doing today?', end: 2271,
    words: [[305, 0], [966, 7], [1141, 11], [1243, 15], [1383, 19], [1745, 25]],
  },
};
const trackOf = ({ text, lang }) => createMouthTrack(soundsOf(text, lang));

// Lets a voice speak and calls `look` for every frame, with the time, the clock and the words so far.
function listen({ words, end }, clock, look) {
  clock.start(0);
  let n = 0;
  for (let ms = 0; ms < end; ms += 16) {
    for (; words[n]?.[0] <= ms; n++) clock.word(words[n][1], words[n][0] / 1000);
    look(ms, n);
  }
}

test('The mouth waits for the first word, as a voice takes a moment to begin', () => {
  for (const heard of Object.values(HEARD)) {
    const track = trackOf(heard),
      clock = createWordClock(track, { hasWords: true });
    listen(heard, clock, (ms, n) => {
      if (!n) assert.equal(track.at(clock.at(ms / 1000)).open, 0, heard.text + ' ' + ms);
    });
  }
});

test('The mouth is never far from the word that is heard', () => {
  for (const [name, heard] of Object.entries(HEARD)) {
    const track = trackOf(heard),
      clock = createWordClock(track, { hasWords: true }),
      // This voice tells some words late, together with the next one. The last of them is where it has got to.
      words = heard.words.filter(([ms], n) => !(heard.words[n + 1]?.[0] - ms < 5));
    clock.start(0);
    const misses = words.map(([ms, at]) => {
      const place = clock.at(ms / 1000);
      clock.word(at, ms / 1000);
      assert.ok(Math.abs(clock.at(ms / 1000) - track.startOf(at)) < 1e-9, 'a word sets it right');
      return Math.abs(place - track.startOf(at));
    });
    // There is nothing to miss before the first word.
    misses.shift();
    const mean = misses.reduce((sum, miss) => sum + miss, 0) / misses.length;
    assert.ok(mean < 0.12, name + ' ' + mean.toFixed(3));
  }
});

test('The mouth stays closed at a comma, however long the voice takes there', () => {
  const heard = HEARD.Meijia,
    track = trackOf(heard),
    clock = createWordClock(track, { hasWords: true });
  let closed = 0;
  listen(heard, clock, (ms) => {
    if (ms > 1800 && ms < 2180) closed += track.at(clock.at(ms / 1000)).open < 0.02 ? 1 : 0;
  });
  assert.ok(closed >= 14, String(closed));
});

test('The mouth goes on moving until the voice is done', () => {
  // This voice takes twice as long as the text suggests.
  const track = createMouthTrack(soundsOf('今天天氣很好我們去玩', 'zh-TW')),
    clock = createWordClock(track, { hasWords: true });
  clock.start(0);
  clock.word(0, 0.3);
  clock.word(2, 1.1);
  clock.word(4, 1.9);
  // It has noticed that the voice is slow.
  assert.ok(clock.at(2.7) < track.startOf(6) + 0.09, clock.at(2.7) + ' ' + track.startOf(6));
  assert.ok(clock.at(2.3) > track.startOf(4) + 0.1);
});

test('A voice that never tells its words is followed by the time alone', () => {
  const track = createMouthTrack(soundsOf('你好你好', 'zh-TW')),
    clock = createWordClock(track, { pace: 0.5, hasWords: false });
  clock.start(2);
  assert.equal(clock.at(1), 0);
  assert.ok(Math.abs(clock.at(3) - 0.5) < 1e-9);
  assert.equal(clock.at(99), track.seconds);
});

test('A voice that nobody has heard before gets a moment to tell its first word', () => {
  const track = createMouthTrack(soundsOf('你好你好', 'zh-TW')),
    openAt = (clock, now) => track.at(clock.at(now)).open;
  // Safari takes this long with the first line of a page.
  const slow = createWordClock(track, { hasWords: true });
  slow.start(0);
  assert.equal(openAt(slow, 1.45), 0);
  slow.word(0, 1.46);
  assert.ok(openAt(slow, 1.55) > 0.2);
  const unknown = createWordClock(track);
  unknown.start(0);
  assert.equal(openAt(unknown, 0.8), 0);
  // This one has no words to tell.
  unknown.at(0.95);
  assert.ok(openAt(unknown, 1.05) > 0.2);
});

test('What was learned from a line helps with the next one', () => {
  const track = createMouthTrack(soundsOf('今天天氣很好', 'zh-TW'));
  const silent = createWordClock(track, { hasWords: false });
  silent.start(1);
  assert.deepEqual(silent.learn(1 + 2 * track.seconds), { pace: 0.5, hasWords: false });

  const telling = createWordClock(track, {});
  telling.start(1);
  telling.word(0, 1.5);
  telling.word(2, 2);
  const { pace, hasWords } = telling.learn(1.5 + 2 * track.seconds);
  assert.equal(hasWords, true);
  assert.ok(Math.abs(pace - 0.5) < 1e-9, String(pace));
  // A line that was cut off at once, or a clock that made no sense, teaches nothing.
  const cut = createWordClock(track, { pace: 0.8, hasWords: true });
  cut.start(1);
  assert.deepEqual(cut.learn(1.01), { pace: 0.8, hasWords: true });
});
