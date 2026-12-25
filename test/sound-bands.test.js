import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, createSoundBands } from '../src/sound-bands.js';
import { measure } from './measure.js';

// What microphones and their computers use, from a headset without wires to a studio.
const RATES = [16000, 24000, 44100, 48000, 96000];
const SECONDS = 0.1;

const soundOf = (rate, wave) =>
  Float32Array.from({ length: Math.round(rate * SECONDS) }, (_, n) => wave((2 * Math.PI * n) / rate));
const toneOf = (rate, hz, loud = 1) => soundOf(rate, (turn) => loud * Math.sin(hz * turn));
const look = (rate, sound) => createSoundBands(rate).at(sound, sound.length);
const loudestOf = (bands) => bands.indexOf(Math.max(...bands));

// The strings of a voice, and a mouth that lets some of their tones through better than others.
function vowel(rate, pitch, peaks) {
  const tones = Array.from({ length: Math.floor(7600 / pitch) }, (_, n) => (n + 1) * pitch).map((hz) => ({
    hz,
    loud: peaks.reduce((sum, peak) => sum + 1 / (1 + ((hz - peak) / 90) ** 2), 0.02) * (pitch / hz),
  }));
  return soundOf(rate, (turn) => 0.2 * tones.reduce((sum, { hz, loud }) => sum + loud * Math.cos(hz * turn), 0));
}

test('A higher tone is loudest in a higher band, and in the same one for every microphone', () => {
  const heard = RATES.map((rate) => [130, 300, 700, 1500, 3000, 6500].map((hz) => loudestOf(look(rate, toneOf(rate, hz)).bands)));
  heard.forEach((places, n) => {
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${RATES[n]} Hz`);
    assert.equal(new Set(places).size, places.length);
    const isSame = places.every((place, k) => Math.abs(place - heard[3][k]) <= 1);
    assert.ok(isSame, `${RATES[n]} Hz: ${places} instead of ${heard[3]}`);
  });
  assert.ok(heard[3][0] < BANDS * 0.1 && heard[3][5] > BANDS * 0.85);
});

test('A vowel looks the same through every microphone', () => {
  const [, , , usual] = RATES.map((rate) => look(rate, vowel(rate, 140, [800, 1250, 2700])));
  for (const rate of RATES) {
    const { bands, level } = look(rate, vowel(rate, 140, [800, 1250, 2700])),
      off = bands.map((value, n) => Math.abs(value - usual.bands[n]));
    assert.ok(Math.abs(level - usual.level) < 0.3, `${rate} Hz is ${level - usual.level} dB louder`);
    assert.ok(off.reduce((a, b) => a + b, 0) / BANDS < 0.7, `${rate} Hz: ${[...off].map((v) => v.toFixed(1))}`);
  }
});

test('The level tells in decibels how loud a sound is', () => {
  for (const rate of RATES) {
    assert.ok(Math.abs(look(rate, toneOf(rate, 1000)).level + 3) < 0.3);
    assert.ok(Math.abs(look(rate, toneOf(rate, 1000, 0.1)).level + 23) < 0.3);
  }
});

test('Rumble, a steady current and silence are no sound', () => {
  const rumble = soundOf(48000, (turn) => 0.3 + 0.3 * Math.sin(20 * turn)),
    silence = look(48000, new Float32Array(4800));
  assert.ok(look(48000, rumble).level < -45, `${look(48000, rumble).level}`);
  assert.ok(silence.level < -100 && silence.level > -200);
  assert.ok(silence.bands.every((value) => Number.isFinite(value)));
});

test('There is silence before the first sample', () => {
  const sound = toneOf(48000, 1000),
    bands = createSoundBands(48000),
    early = bands.at(sound, 200);
  assert.ok(Number.isFinite(early.level) && early.level < bands.at(sound, 2000).level);
  assert.ok(bands.at(sound, 0).level < -100);
});

test('A second of sound takes a few milliseconds', () => {
  const sound = vowel(48000, 140, [800, 1250, 2700]),
    bands = createSoundBands(48000);
  const { ms } = measure(() => {
    for (let n = 0; n < 100; n++) bands.at(sound, 1100 + n * 30);
  });
  assert.ok(ms < 60, `${ms} ms`);
});
