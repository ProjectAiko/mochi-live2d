// Which tones (Hz) a mouth lets through best, vowel by vowel. Smaller heads have higher ones.
const RESONANCES = {
  man: {
    a: [760, 1200, 2600, 3500],
    i: [290, 2250, 3000, 3600],
    u: [330, 850, 2300, 3300],
    e: [470, 1900, 2550, 3500],
    o: [490, 830, 2500, 3400],
  },
  woman: {
    a: [900, 1400, 2900, 4000],
    i: [330, 2700, 3400, 4200],
    u: [370, 900, 2700, 3900],
    e: [520, 2300, 3000, 4100],
    o: [530, 950, 2850, 4000],
  },
  child: {
    a: [1000, 1650, 3300, 4500],
    i: [400, 3100, 3800, 4900],
    u: [450, 1100, 3200, 4500],
    e: [600, 2650, 3500, 4800],
    o: [620, 1150, 3250, 4600],
  },
};
const WIDTHS = [70, 90, 130, 200];
const FADE = 0.03;

// One resonance after the other, as Klatt has described it (https://doi.org/10.1121/1.383940).
function resonate(sound, rate, hz, width) {
  const c = -Math.exp((-2 * Math.PI * width) / rate),
    b = 2 * Math.exp((-Math.PI * width) / rate) * Math.cos((2 * Math.PI * hz) / rate),
    a = 1 - b - c;
  let [last, before] = [0, 0];
  return sound.map((value) => {
    const next = a * value + b * last + c * before;
    before = last;
    last = next;
    return next;
  });
}

// The cords of a voice open and close `pitch` times a second, and a little less evenly than a clock.
function pulses(count, rate, pitch) {
  let phase = 0,
    soft = 0;
  return Float32Array.from({ length: count }, (_, n) => {
    phase += (pitch * (1 + 0.02 * Math.sin((2 * Math.PI * 5 * n) / rate))) / rate;
    const opened = phase >= 1;
    if (opened) phase -= 1;
    soft = 0.92 * soft + (opened ? 1 : 0);
    return soft;
  });
}

function say(shape, seconds, { rate, pitch, head }) {
  const count = Math.round(seconds * rate),
    tones = RESONANCES[head][shape];
  if (!tones) return new Float32Array(count);
  const sound = tones.reduce(
      (heard, hz, n) => (hz < rate * 0.45 ? resonate(heard, rate, hz, WIDTHS[n]) : heard),
      pulses(count, rate, pitch),
    ),
    loudest = sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return sound.map((value, n) => (0.3 * value * Math.min(1, n / rate / FADE, (count - n) / rate / FADE)) / loudest);
}

/**
 * A tone with others above it that never change, like that of a bad cable.
 *
 * @param {number} seconds
 * @param {{ rate?: number, pitch?: number, loud?: number, over?: number }} tone `over` is how many others there are
 * @returns {Float32Array}
 */
export function hum(seconds, { rate = 48000, pitch = 100, loud = 0.01, over = 20 } = {}) {
  const tones = Array.from({ length: over }, (_, n) => n + 1),
    toneAt = (n) => tones.reduce((sum, tone) => sum + Math.sin((2 * Math.PI * pitch * tone * n) / rate) / tone, 0);
  return Float32Array.from({ length: Math.round(seconds * rate) }, (_, n) => loud * toneAt(n));
}

/**
 * Somebody who says vowels, made by a computer.
 *
 * @param {[string, number][]} shapes each with its seconds. Everything that is no vowel is a rest
 * @param {{ rate?: number, pitch?: number, head?: 'man' | 'woman' | 'child', noise?: number }} voice `noise` is how loud the
 *   room is
 * @returns {Float32Array}
 */
export function speak(shapes, { rate = 48000, pitch = 120, head = 'man', noise = 0.0005 } = {}) {
  const parts = shapes.map(([shape, seconds]) => say(shape, seconds, { rate, pitch, head })),
    sound = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0,
    seed = 1;
  for (const part of parts) {
    sound.set(part, at);
    at += part.length;
  }
  return sound.map((value) => {
    seed = (seed * 16807) % 2147483647;
    return value + noise * (seed / 1073741824 - 1);
  });
}

export const PEOPLE = [
  { pitch: 100, head: 'man' },
  { pitch: 145, head: 'man' },
  { pitch: 200, head: 'woman' },
  { pitch: 245, head: 'woman' },
  { pitch: 290, head: 'child' },
];
