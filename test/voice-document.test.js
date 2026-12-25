import test from 'node:test';
import assert from 'node:assert/strict';
import { packVoice, readVoice } from '../src/voice-document.js';

const made = {
  samples: Float32Array.from({ length: 100000 }, (_, i) => Math.sin(i / 7) * 0.8), rate: 24000,
  phones: [['<bos>', 4], ['k', 0], ['a', 12]], frameMs: 10.667,
};
const how = { volume: 0.6, opening: 1.2, wait: 0.2 };

test('What a voice has made arrives as it was, with the ways to say it', () => {
  const text = packVoice(made, how),
    { samples, ...others } = readVoice(text);
  assert.deepEqual(others, { rate: 24000, phones: made.phones, frameMs: 10.667, ...how });
  assert.ok(samples instanceof Float32Array);
  assert.equal(samples.length, made.samples.length);
  assert.ok(samples.every((value, i) => Math.abs(value - made.samples[i]) < 1e-4));
  assert.ok(text.length < made.samples.length * 3, 'two bytes for each sample');
});

test('A sound that is too loud stays at its limit instead of turning over', () => {
  const { samples } = readVoice(packVoice({ ...made, samples: Float32Array.of(1, -1, 1.5, -1.5, 0) }, how));
  assert.deepEqual([...samples].map((value) => Math.round(value * 1000) / 1000), [1, -1, 1, -1, 0]);
});

test('Anything else is not taken for a voice', () => {
  const good = JSON.parse(packVoice(made, how)),
    minutes = 'A'.repeat(4 * Math.ceil((24000 * 2 * 60 * 5) / 3));
  assert.ok(readVoice(JSON.stringify(good)));
  for (const change of [
    { samples: undefined }, { samples: '' }, { samples: 5 }, { samples: '%%%' }, { samples: 'QQ==' }, { samples: minutes },
    { rate: 0 }, { rate: '24000' }, { rate: 1e9 }, { rate: NaN },
    { phones: null }, { phones: {} }, { phones: ['a'] }, { phones: [['a']] }, { phones: [['a', -1]] }, { phones: [['a', 1.5]] },
    { phones: [[1, 1]] }, { phones: Array(9999).fill(['a', 1]) },
    { frameMs: 0 }, { frameMs: 1e6 }, { frameMs: null },
    { volume: 2 }, { volume: -0.1 }, { volume: undefined }, { opening: 9 }, { opening: 'wide' },
    { wait: -1 }, { wait: 60 }, { wait: null },
  ])
    assert.equal(readVoice(JSON.stringify({ ...good, ...change })), null, JSON.stringify(change).slice(0, 80));
  for (const text of ['', 'null', '5', '[]', '{}', '{"samples":', '"voice"']) assert.equal(readVoice(text), null, text);
});
