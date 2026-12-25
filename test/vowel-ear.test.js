import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoundBands } from '../src/sound-bands.js';
import { HEARD, STEP, createVowelEar } from '../src/vowel-ear.js';
import { PEOPLE, speak } from './fake-voice.js';
import { measure } from './measure.js';

const RATE = 48000;

// What an ear says about every step of a sound, with the time of it.
function hearAll(sound, ear = createVowelEar(), rate = RATE) {
  const bands = createSoundBands(rate),
    steps = Math.floor(sound.length / rate / STEP);
  return Array.from({ length: steps }, (_, n) => {
    const shares = ear.hear(bands.at(sound, Math.round((n + 1) * STEP * rate)));
    return { time: (n + 1) * STEP, shares, best: HEARD[shares.indexOf(Math.max(...shares))] };
  });
}
const shareOf = (heard, shape) => heard.filter(({ best }) => best === shape).length / heard.length;
const between = (heard, from, to) => heard.filter(({ time }) => time > from && time <= to);

// Everybody says all five, because a voice is easier to understand for those who have heard it before.
test('Men, women and children say vowels that the ear tells apart', () => {
  for (const person of PEOPLE) {
    const heard = hearAll(speak([...'aiueo'].flatMap((vowel) => [['rest', 0.3], [vowel, 0.5]]), person));
    [...'aiueo'].forEach((vowel, n) => {
      const start = n * 0.8 + 0.3;
      assert.ok(shareOf(between(heard, start + 0.08, start + 0.48), vowel) > 0.8, `${vowel} of a voice with ${person.pitch} Hz`);
      assert.ok(shareOf(between(heard, start - 0.2, start), 'rest') > 0.9, `silence before ${vowel}`);
    });
  }
});

test('One vowel after the other is heard without a rest between them', () => {
  const heard = hearAll(speak([...'aiueo'].map((vowel) => [vowel, 0.4]), PEOPLE[1]));
  [...'aiueo'].forEach((vowel, n) => assert.ok(shareOf(between(heard, n * 0.4 + 0.1, n * 0.4 + 0.38), vowel) > 0.8, vowel));
});

test('A quiet microphone hears the same as a loud one', () => {
  const sound = speak([['rest', 0.3], ['a', 0.4], ['i', 0.4], ['o', 0.4]], { noise: 0 }),
    [loud, quiet] = [1, 0.05].map((gain) => hearAll(sound.map((value) => value * gain)).map(({ best }) => best));
  const same = loud.filter((best, n) => best === quiet[n]).length / loud.length;
  assert.ok(same > 0.9, `${same}`);
});

test('A room in which nobody speaks has no vowels', () => {
  for (const noise of [0, 0.0003, 0.003, 0.03]) {
    const heard = hearAll(speak([['rest', 3]], { noise }));
    assert.ok(heard.every(({ shares }) => shares.slice(0, 5).reduce((a, b) => a + b, 0) < 0.5), `noise: ${noise}`);
  }
});

test('The shares are those of a whole, and every ear has a memory of its own', () => {
  const sound = speak([['o', 0.3]]),
    [first, busy, fresh] = [createVowelEar(), createVowelEar(), createVowelEar()];
  hearAll(speak([['i', 0.5]]), busy);
  const [a, b, c] = [first, busy, fresh].map((ear) => hearAll(sound, ear));
  assert.ok(a.every(({ shares }) => Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-5));
  assert.deepEqual(a.map(({ best }) => best), c.map(({ best }) => best));
  assert.notDeepEqual(a.map(({ shares }) => shares[0]), b.map(({ shares }) => shares[0]));
});

test('Listening to a second takes a small part of it', () => {
  const sound = speak([['a', 1], ['u', 1]]);
  hearAll(sound);
  const { ms } = measure(() => hearAll(sound));
  assert.ok(ms < 200, `two seconds took ${ms} ms`);
});
