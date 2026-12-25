import test from 'node:test';
import assert from 'node:assert/strict';
import { MOUTHS } from '../src/mouth-shapes.js';
import { createVoiceMouth } from '../src/voice-mouth.js';
import { HEARD } from '../src/vowel-ear.js';
import { vowelOf } from '../src/vowels.js';

const LOUD = -25;
const QUIET = -80;
const sure = (...shapes) => Float32Array.from(HEARD, (name) => (shapes.includes(name) ? 1 / shapes.length : 0));
const unsure = (shares) => Float32Array.from(HEARD, (name) => shares[name] ?? 0);

// Lets a mouth hear the same for some hundredths of a second.
function hear(mouth, steps, shares, { level = LOUD, sensitivity } = {}) {
  const poses = [];
  for (let n = 0; n < steps; n++) poses.push(mouth.hear({ level, shares }, sensitivity));
  return poses;
}
// A mouth in a quiet room, and one in the middle of a word.
function ready() {
  const mouth = createVoiceMouth();
  hear(mouth, 60, sure('rest'), { level: QUIET });
  return mouth;
}
function talking() {
  const mouth = ready();
  hear(mouth, 40, sure('a'));
  return mouth;
}

test('Every vowel gets its own mouth within a tenth of a second', () => {
  const mouth = ready();
  for (const vowel of 'aiueoieauoa') {
    const [pose] = hear(mouth, 10, sure(vowel)).slice(-1);
    assert.equal(vowelOf(pose), vowel);
    for (const [key, value] of Object.entries(MOUTHS[vowel])) assert.ok(Math.abs(pose[key] - value) < 0.15, `${key} of ${vowel}`);
  }
});

test('Lips that meet close the mouth, a tongue leaves it half open, and both keep the lips round', () => {
  const mouth = ready();
  const [{ open }] = hear(mouth, 20, sure('o')).slice(-1),
    [tongue] = hear(mouth, 6, sure('c')).slice(-1);
  assert.ok(tongue.open > open * 0.35 && tongue.open < open * 0.65, `${tongue.open} of ${open}`);
  assert.equal(tongue.round, 1);
  hear(mouth, 10, sure('o'));
  const [lips] = hear(mouth, 6, sure('m')).slice(-1);
  assert.ok(lips.open < 0.08, `${lips.open}`);
  assert.equal(lips.round, 1);
});

test('Lips that have probably met are closed, and not only half', () => {
  assert.ok(hear(talking(), 7, unsure({ m: 0.5, a: 0.3, n: 0.2 })).at(-1).open < 0.08);
  assert.ok(hear(talking(), 7, unsure({ m: 0.15, a: 0.8, n: 0.05 })).at(-1).open > 0.55);
});

test('A hiss alone does not open the mouth, and a long one closes it', () => {
  assert.ok(hear(ready(), 50, sure('c')).every(({ open }) => open === 0));
  assert.ok(hear(talking(), 100, sure('c')).at(-1).open < 0.05);
});

test('Lips are round or flat, even if the ear cannot make up its mind', () => {
  const mouth = ready();
  let [between, changes, last] = [0, 0, false];
  for (let n = 0; n < 300; n++) {
    const doubt = 0.5 + 0.12 * Math.sin(n * 1.7),
      { round } = mouth.hear({ level: LOUD, shares: unsure({ o: doubt, a: 1 - doubt }) });
    between += round > 0.3 && round < 0.7;
    changes += round > 0.5 !== last;
    last = round > 0.5;
  }
  assert.ok(between < 6 && changes < 3, `${between} pictures with half round lips, ${changes} changes`);
});

test('Loud words open the mouth more than quiet ones', () => {
  const openAt = (level) => hear(talking(), 12, sure('a'), { level }).at(-1).open,
    opened = [-40, -32, -25, -18].map(openAt);
  opened.slice(1).forEach((open, n) => assert.ok(open > opened[n], `${opened}`));
  assert.ok(opened[0] > 0.5 && opened.at(-1) <= 1);
});

test('A noise in which the ear only suspects a voice does not move the mouth', () => {
  const fan = unsure({ rest: 0.58, c: 0.1, m: 0.05, n: 0.04, i: 0.08, u: 0.06, a: 0.04, o: 0.03, e: 0.02 });
  for (const level of [-46, LOUD, -10]) {
    assert.ok(hear(ready(), 200, fan, { level }).every(({ open }) => open === 0), `${level} dB`);
  }
});

test('Somebody who is far away does not move the mouth', () => {
  const mouth = talking();
  hear(mouth, 30, sure('rest'), { level: QUIET });
  assert.ok(hear(mouth, 50, sure('a'), { level: LOUD - 36 }).every(({ open }) => open === 0));
  assert.ok(hear(mouth, 20, sure('a')).at(-1).open > 0.7);
});

test('A voice that is always quiet is heard after a moment', () => {
  const mouth = ready(),
    poses = hear(mouth, 30, sure('a'), { level: -58 });
  assert.ok(poses.at(-1).open > 0.4, `${poses.at(-1).open}`);
});

test('The mouth is closed soon after the last word, and lips and voice come to rest', () => {
  const mouth = ready();
  hear(mouth, 40, sure('u'));
  assert.ok(mouth.pose.voice > 0.95);
  const silent = hear(mouth, 100, sure('rest'), { level: QUIET });
  assert.equal(silent[14].open, 0);
  const { round, mouthW, voice } = silent.at(-1);
  assert.ok(round < 0.05 && Math.abs(mouthW) < 0.05 && voice < 0.05, JSON.stringify(silent.at(-1)));
});

test('The sensitivity decides how quiet a voice may be and how far it opens the mouth', () => {
  const openAt = (sensitivity, level) => hear(talking(), 20, sure('e'), { sensitivity, level }).at(-1).open;
  assert.ok(openAt(2, LOUD) > openAt(1, LOUD) && openAt(1, LOUD) > openAt(0.5, LOUD));
  assert.equal(openAt(0.4, LOUD - 28), 0);
  assert.ok(openAt(2.2, LOUD - 28) > 0.2);
});
