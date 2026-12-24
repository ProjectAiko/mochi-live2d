import test from 'node:test';
import assert from 'node:assert/strict';
import { VOWELS } from '../src/mouth-shapes.js';
import { createMouthTrack } from '../src/mouth-track.js';
import { mouth } from '../src/motion.js';
import { vowelOf } from '../src/vowels.js';

const FRAME = 1 / 60;
const trackOf = (...sounds) => createMouthTrack(sounds.map(([shape, seconds, at = 0]) => ({ shape, seconds, at })));
const framesOf = (track, step = FRAME) =>
  Array.from({ length: Math.ceil((track.seconds + 0.4) / step) }, (_, i) => track.at(i * step - 0.2));

test('Every vowel looks like itself while it is heard', () => {
  for (const vowel of VOWELS) {
    const track = trackOf(['rest', 0.2], [vowel, 0.2], ['rest', 0.2]);
    assert.equal(vowelOf(track.at(0.28)), vowel);
  }
  // Quick speech gets to every one of them.
  const track = trackOf(...VOWELS.map((vowel) => [vowel, 0.1]));
  assert.deepEqual(VOWELS.map((_, i) => vowelOf(track.at(0.1 * i + 0.015))), VOWELS);
});

test('The mouth is closed before and after the words, and at a rest', () => {
  const track = trackOf(['a', 0.2], ['rest', 0.4], ['a', 0.2]);
  assert.equal(track.seconds, 0.8);
  for (const time of [-1, -0.2, 0.4, 1, 9]) assert.equal(track.at(time).open, 0, time + ' s');
  assert.deepEqual(createMouthTrack([]).at(0), { open: 0, round: 0, mouthW: 0 });
  assert.equal(createMouthTrack([]).seconds, 0);
});

test('The lips get ready a little before the sound', () => {
  const track = trackOf(['rest', 0.3], ['a', 0.3]);
  assert.ok(track.at(0.29).open > 0.1);
  assert.equal(track.at(0.2).open, 0);
});

test('The tongue needs the mouth to close a little between two syllables', () => {
  const track = trackOf(['a', 0.12], ['c', 0.03], ['a', 0.12], ['c', 0.03], ['i', 0.12]);
  const [first, between, second] = [0.03, 0.095, 0.17].map((time) => track.at(time).open);
  assert.ok(between < 0.75 * Math.min(first, second) && between > 0.2, [first, between, second].join(' '));
  // It never opens a mouth that is closed.
  assert.equal(trackOf(['c', 0.1], ['rest', 0.1]).at(0.01).open, 0);
});

test('Lips that meet for a moment are seen to do so', () => {
  const track = trackOf(['a', 0.12], ['m', 0.02], ['a', 0.12]);
  assert.ok(Math.min(...framesOf(track).slice(14, 22).map(({ open }) => open)) < 0.12);
  // They take that time from the vowels, so what follows is not late.
  assert.ok(Math.abs(track.seconds - 0.26) < 1e-9);
});

test('A mouth moves from one shape to the next without a jump', () => {
  const track = trackOf(['a', 0.1], ['u', 0.06], ['m', 0.02], ['i', 0.1], ['rest', 0.1], ['o', 0.1], ['n', 0.05], ['a', 0.05], ['f', 0.02], ['e', 0.1]);
  const frames = framesOf(track, 1 / 240);
  for (const key of ['open', 'round', 'mouthW'])
    frames.slice(1).forEach((frame, i) => {
      assert.ok(Math.abs(frame[key] - frames[i][key]) < 0.22, key + ' at ' + i);
    });
});

test('A round mouth closes as a round one, and opens again as the next one', () => {
  const track = trackOf(['o', 0.15], ['m', 0.05], ['a', 0.15]);
  for (const pose of framesOf(track, 1 / 240)) {
    const [, wide, round] = mouth(pose);
    // Both drawings at once would look like two mouths.
    if (pose.open > 0.3) assert.ok(Math.min(wide, round) < 0.05, JSON.stringify(pose));
  }
});

test('A long rest lets go of the shape of the lips', () => {
  const track = trackOf(['u', 0.15], ['rest', 0.5], ['i', 0.15]);
  assert.deepEqual(track.at(0.4), { open: 0, round: 0, mouthW: 0 });
});

test('Some syllables are louder than others, so that no two look the same', () => {
  const track = trackOf(...Array.from({ length: 12 }, () => [['a', 0.15], ['rest', 0.15]]).flat());
  const opens = Array.from({ length: 12 }, (_, i) => track.at(0.3 * i + 0.04).open);
  assert.ok(new Set(opens.map((open) => open.toFixed(3))).size > 6);
  for (const open of opens) assert.ok(open > 0.65 && open <= 1, open);
});

test('A track knows when a place of the text is said, and where its next rest ends', () => {
  const track = trackOf(['a', 0.1, 0], ['o', 0.1, 0], ['m', 0.05, 1], ['a', 0.15, 1], ['rest', 0.3, 2], ['e', 0.2, 5]);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' ' + expected);
  near(track.startOf(0), 0);
  near(track.startOf(1), 0.2);
  near(track.startOf(2), 0.4);
  // The place of a character that has no sound is that of the next one.
  near(track.startOf(3), 0.7);
  near(track.startOf(9), track.seconds);
  near(track.restAfter(0), 0.7);
  near(track.restAfter(5), track.seconds);
});
