import test from 'node:test';
import assert from 'node:assert/strict';
import { soundsOfPhones } from '../src/phones.js';
import { createMouthTrack } from '../src/mouth-track.js';

const RATE = 24000,
  FRAME = 256;

// A sound in which each phone is as loud as `levels` says.
function speech(phones, levels = {}) {
  const samples = phones.flatMap(([name, frames]) => Array(frames * FRAME).fill(levels[name] ?? 0.1));
  return { phones, frameMs: (1000 * FRAME) / RATE, samples: Float32Array.from(samples), rate: RATE };
}

test('Every phone of a voice becomes the part of a mouth movement that people see', () => {
  const said = [
    ['<bos>', 14], ['k', 2], ['o', 10], ['N', 6], ['b', 2], ['a', 9], ['cl', 8], ['sh', 3], ['I', 4], ['w', 2], ['a', 8],
    ['<sp>', 3], ['_', 20], ['?', 1], ['<eos>', 23],
  ];
  assert.deepEqual(
    soundsOfPhones(speech(said)).map(({ shape }) => shape).join(' '),
    'rest c o n m a n c n f a rest rest rest rest',
  );
});

test('The parts take as long as the sound does, without those that have no length', () => {
  const said = speech([['<bos>', 14], ['a', 14], ['<sp>', 0], ['i', 9], ['!', 0], ['<eos>', 22]]),
    sounds = soundsOfPhones(said);
  assert.equal(sounds.length, 4);
  assert.ok(Math.abs(createMouthTrack(sounds).seconds - said.samples.length / RATE) < 1e-6);
});

test('A mouth opens further for a loud vowel than for a quiet one', () => {
  const said = [['<bos>', 10], ['a', 20], ['r', 2], ['e', 20], ['<eos>', 10]];
  const [, a, , e] = soundsOfPhones(speech(said, { a: 0.4, e: 0.1, r: 0.9 }));
  assert.equal(a.loud, 1, 'only vowels are compared');
  assert.ok(Math.abs(e.loud - 0.25) < 1e-6);
});

test('Silence and sounds nobody knows do not break anything', () => {
  const silent = soundsOfPhones(speech([['a', 10]], { a: 0 }));
  assert.equal(silent[0].loud, 0);
  assert.deepEqual(soundsOfPhones(speech([['<unk>', 5], ['q', 5]])).map(({ shape }) => shape), ['rest', 'c']);
  assert.deepEqual(soundsOfPhones(speech([])), []);
});
