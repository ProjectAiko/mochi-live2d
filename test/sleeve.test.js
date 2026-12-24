import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { readPicture } from '../src/arm-picture.js';
import { defaults, point, readRig, turnedAbout } from '../src/skeleton.js';
import { createFrame, hangOf, hangSleeve, layOutSleeve, lineOf, measureSleeve } from '../src/sleeve.js';

const LENGTH = 200;
const HALF = 16;
const HELD = 16;
const ELBOW = [300, 100];
const REST = [1, 0, 0, 1, 0, 0];
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const range = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// A sleeve on a forearm that hangs straight down. One of its sides gets wider towards the opening, which is cut off at a slant.
const reachAt = (down) => 20 + 0.4 * Math.max(0, down);
const isWithin = (wide) => (down, inwards) => {
  const [to, other] = wide > 0 ? [inwards, -inwards] : [-inwards, inwards];
  return other <= 20 && to <= reachAt(down) && down <= 180 - (0.6 * to);
};
const sleeve = (wide = 1) => ({ ...measureSleeve(isWithin(wide), LENGTH, () => HELD), half: HALF, isLined: true });
const hangAt = (up, { painted = 35, swing = 0, amount, ...changes } = {}) =>
  hangOf({ up, painted, swing }, { ...sleeve(), ...changes }, amount);

test('Seen from a forearm, its inner side is the one next to the body, whatever arm it is', () => {
  for (const side of [-1, 1]) {
    const { length, seen } = createFrame(ELBOW, [300, 300], side);
    assert.equal(length, LENGTH);
    const [down, inwards] = seen([300 - side * 30, 150]);
    near(down, 50, 1e-9);
    near(inwards, 30, 1e-9, `side ${side}`);
  }
  const { seen, placeAt } = createFrame(ELBOW, [180, 260], -1);
  for (const place of [[0, 0], [250, 190], [410, -35]])
    placeAt(...seen(place)).forEach((value, n) => near(value, place[n], 1e-9));
});

test('A sleeve is measured on both sides of its forearm, and goes on beyond its slanted opening', () => {
  for (const wide of [1, -1]) {
    const { side, reach, leanAt } = sleeve(wide);
    assert.equal(side, wide);
    near(reach, reachAt(0.6 * LENGTH), 12, 'the wide side reaches');
    for (const down of [-10, 0, 10, HELD]) near(leanAt(down), 0, 1e-9, 'the elbow holds it');
    // It is freed along a straight line, which starts softly. At the opening it slides in full, though that has cut it off there.
    near(leanAt(HELD + 6), 0, 1, 'the line starts softly');
    const [first, middle, last] = [60, 120, 180].map((down) => wide * leanAt(down));
    assert.ok(first > 10 && first < 0.4 * 60 - 3, `${first}`);
    near(middle, (first + last) / 2, 1, 'half of the way');
    near(last, 0.4 * 180, 6, 'the opening');
    // Nothing is left of the elbow or beyond the wrist.
    assert.equal(leanAt(-500), 0);
    assert.ok(Number.isFinite(leanAt(500)));
  }
  const even = measureSleeve((down, inwards) => Math.abs(inwards) <= 25, LENGTH, () => HELD);
  for (const down of range(0, 180, 20)) near(even.leanAt(down), 0, 1);
  // One that is quite tight at first cannot slide any more than that there, however wide it gets.
  const flared = measureSleeve((down, inwards) => inwards >= -20 && inwards <= (down < 64 ? 26 : 80), LENGTH, () => HELD);
  for (const down of [45, 50]) near(flared.leanAt(down), 6, 1e-9);
  near(flared.leanAt(170), 60, 6);
  // Its other side may be the wider one next to the elbow, but no part of the cloth slides the other way.
  const puffed = measureSleeve((down, inwards) => (down < 60 ? inwards >= -70 && inwards <= 25 : inwards >= -20 && inwards <= 80),
    LENGTH, () => HELD);
  assert.equal(puffed.side, 1);
  for (const down of range(-10, 180, 5)) assert.ok(puffed.leanAt(down) >= 0, `${puffed.leanAt(down)} at ${down}`);
});

test('An uneven outline of a sleeve does not show up on its other side', () => {
  const { leanAt } = measureSleeve((down, inwards) =>
    inwards >= -20 && inwards <= 45 + 16 * (Math.floor(down / 5) % 2), LENGTH, () => HELD);
  for (const down of range(120, 170)) near(leanAt(down + 1), leanAt(down), 1.5, `${down}`);
});

test('A sleeve looks like its picture where its arm is painted, and as long as nobody wants it to hang', () => {
  assert.equal(hangAt(35), null);
  // Nobody could see that an arm breathes, but every frame would take longer.
  assert.equal(hangAt(35, { swing: 0.2 }), null);
  assert.equal(hangAt(34), null);
  for (const up of [-60, 90, 160]) assert.equal(hangAt(up, { swing: 20, amount: 0 }), null);
  const [all, half] = [1, 0.5].map((amount) => hangAt(150, { swing: 12, amount }));
  for (const key of Object.keys(all)) near(half[key], all[key] / 2, 1e-9, key);
});

test('The wide side of a sleeve is below its forearm in every direction', () => {
  // It slides around once the inner side of the forearm turns up.
  assert.equal(hangAt(-60).turn, 1);
  assert.ok(hangAt(0).turn > 0.3 && hangAt(0).turn < 0.7);
  assert.equal(hangAt(90, { swing: 9 }).turn, 0);
  // Over the head it is the outer side that points down.
  assert.equal(hangAt(250).turn, 1);
  // One that is painted with its wide side outside only turns when the arm goes up.
  const outer = { ...sleeve(-1) };
  assert.ok(hangOf({ up: 100, painted: -30, swing: 0 }, outer).turn > 0.95);
  assert.equal(hangOf({ up: -60, painted: -60, swing: 0 }, outer), null);
});

test('A sleeve hangs down from a raised forearm, and slips back if it is wide and there is an arm to be seen', () => {
  assert.equal(hangAt(80), null);
  near(hangAt(140).droop, 30, 1e-9);
  assert.equal(hangAt(210).droop, 52);
  assert.equal(hangAt(100).slip, 0);
  near(hangAt(170).slip, 0.42, 1e-9);
  assert.equal(hangAt(170, { isLined: false }).slip, 0, 'there would be a gap');
  assert.equal(hangAt(170, { reach: 1.4 * HALF }).slip, 0, 'a tight one stays');
});

test('Nothing about a sleeve jumps while its forearm goes all the way around', () => {
  const none = { turn: 0, droop: 0, slip: 0, swing: 0 },
    most = { turn: 0.08, droop: 0.61, slip: 0.02, swing: 0 };
  // A picture may even show the wide side of a sleeve on top.
  for (const wide of [1, -1])
    for (const painted of [-60, -20, 0, 35, 80]) {
      const all = range(-140, 250).map((up) => hangOf({ up, painted, swing: 0 }, sleeve(wide)) ?? none);
      all.slice(1).forEach((hang, i) => {
        for (const key of Object.keys(most))
          near(hang[key], all[i][key], most[key], `${key} at ${i - 139}, painted at ${painted}, wide side ${wide}`);
      });
    }
  const swings = range(-60, 60, 0.5).map((swing) => hangAt(35, { swing })?.swing ?? 0);
  swings.slice(1).forEach((value, i) => assert.ok(value >= swings[i] && value - swings[i] <= 0.5 + 1e-9));
  assert.ok(Math.abs(swings.at(-1)) <= 40);
});

// The same sleeve as a picture of its own.
function pictureOf(isInside = isWithin(1)) {
  const c = createCanvas(300, 300).getContext('2d'),
    { seen } = createFrame(ELBOW, [ELBOW[0], ELBOW[1] + LENGTH], -1),
    part = { x: 200, y: 60, width: 300, height: 300 };
  c.fillStyle = '#c46';
  for (let y = 0; y < 300; y += 2)
    for (let x = 0; x < 300; x += 2) if (isInside(...seen([part.x + x, part.y + y]))) c.fillRect(x, y, 2, 2);
  return readPicture(part, c.canvas, createCanvas);
}
const frame = createFrame(ELBOW, [ELBOW[0], ELBOW[1] + LENGTH], -1);
const cloth = layOutSleeve(pictureOf(), REST, frame, sleeve().leanAt);
const still = { turn: 0, droop: 0, slip: 0, swing: 0 };
// The forearm of the right arm points outwards by so many degrees.
const boneAt = (up) => turnedAbout(REST, ELBOW, up);

test('A sleeve that does not hang goes along with its forearm like a picture', () => {
  for (const bone of [REST, boneAt(70)])
    hangSleeve(cloth, still, frame, HALF, bone).vertices.forEach((place, i) =>
      point(bone, ...cloth.mesh.uv[i]).forEach((value, n) => near(value, place[n], 1e-9)));
  // The settings of its layer may have moved it.
  const placed = [0.9, 0.1, -0.1, 0.9, 40, -25],
    moved = layOutSleeve(pictureOf(), placed, frame, sleeve().leanAt);
  hangSleeve(moved, still, frame, HALF, REST).vertices.forEach((place, i) =>
    point(placed, ...moved.mesh.uv[i]).forEach((value, n) => near(value, place[n], 1e-9)));
  const empty = readPicture({ x: 0, y: 0, width: 40, height: 40 }, createCanvas(40, 40), createCanvas);
  assert.equal(layOutSleeve(empty, REST, frame, sleeve().leanAt), null);
});

test('A sleeve is held by the elbow, however much it hangs', () => {
  const bone = boneAt(150),
    { vertices } = hangSleeve(cloth, { turn: 1, droop: 52, slip: 0.42, swing: 40 }, frame, HALF, bone);
  let held = 0;
  cloth.mesh.uv.forEach((place, i) => {
    if (frame.seen(place)[0] > -0.13 * LENGTH) return;
    point(bone, ...place).forEach((value, n) => near(vertices[i][n], value, 1e-9, `${place}`));
    held++;
  });
  assert.ok(held > 5);
  // One that slips back keeps its shape next to the elbow, and gets shorter further down.
  const { vertices: slipped } = hangSleeve(cloth, { ...still, slip: 0.42 }, frame, HALF, REST);
  cloth.mesh.uv.forEach((place, i) => {
    const [down, now] = [place, slipped[i]].map((one) => frame.seen(one)[0]);
    if (down < 20) near(now, down, 1.6, 'next to the elbow');
    if (down > 0.4 * LENGTH) near(now, 0.58 * down, 0.1, 'further down');
  });
});

test('A sleeve that hangs down lies on its arm, and bends softly along the side of it', () => {
  const { vertices } = hangSleeve(cloth, { ...still, droop: 52 }, frame, HALF, REST);
  let far = 0;
  cloth.mesh.uv.forEach((place, i) => {
    const [, inwards] = frame.seen(place),
      moved = Math.hypot(...vertices[i].map((value, n) => value - place[n]));
    if (Math.abs(inwards) < 0.8 * HALF) near(moved, 0, 1e-9, 'on the arm');
    else if (Math.abs(inwards) < 2 * HALF) assert.ok(moved < 3, `${moved} next to the arm`);
    else far = Math.max(far, moved);
    // It is not stretched.
    const away = frame.seen(vertices[i]).map((value, n) => value - [frame.seen(place)[0], 0.85 * HALF][n]);
    if (inwards > HALF) assert.ok(Math.hypot(...away) <= inwards - 0.85 * HALF + 1e-9, `${away}`);
  });
  assert.ok(far > 15, `${far}`);
});

test('The cloth on both sides of an arm swings in the same direction', () => {
  const wide = layOutSleeve(pictureOf((down, inwards) => down <= 180 && Math.abs(inwards) <= 70), REST, frame, () => 0),
    { vertices } = hangSleeve(wide, { ...still, swing: 30 }, frame, HALF, REST),
    ways = wide.mesh.uv.flatMap((place, i) => {
      const [down, inwards] = frame.seen(place);
      return down > 90 && Math.abs(inwards) > 50 ? [Math.sign(inwards) * (frame.seen(vertices[i])[0] - down)] : [];
    });
  assert.ok(ways.length > 10 && ways.every((way) => way > 1), `${ways}`);
});

test('The sleeves of older settings hang, and the settings can hold them', () => {
  const { sleeve: usual, ...older } = defaults;
  assert.equal(usual, 1);
  assert.equal(readRig(older).sleeve, 1);
  assert.equal(readRig({ ...older, sleeve: 0 }).sleeve, 0);
  for (const wrong of [-0.1, 1.1, '1', null]) assert.throws(() => readRig({ ...older, sleeve: wrong }), /error\.rig/);
});

// How far down the wide side of a sleeve gets, compared with one that is stiff.
const lineAt = (up, hang) => lineOf({ frame, ...sleeve() }, hang, boneAt(up));

test('The line down a sleeve begins at its elbow, and ends lower than that of a stiff one if the arm is raised', () => {
  const rest = lineAt(0, null);
  assert.equal(rest.length, 4);
  assert.deepEqual(rest[0], ELBOW);
  assert.ok(rest.at(-1)[1] > ELBOW[1] + 0.8 * LENGTH);
  // It is on the wide side.
  for (const wide of [1, -1]) {
    const [, inwards] = frame.seen(lineOf({ frame, ...sleeve(wide) }, null, REST).at(-1));
    assert.ok(wide * inwards > 2 * HALF, `${wide}: ${inwards}`);
  }
  for (const up of [150, 180, 200]) {
    const [stiff, loose] = [null, { ...hangAt(up), slip: 0 }].map((hang) => lineAt(up, hang).at(-1));
    assert.ok(loose[1] > stiff[1] + 9, `at ${up} degrees it ends at ${loose[1]} instead of ${stiff[1]}`);
  }
});

test('A sleeve that swings is ahead of its arm or behind it', () => {
  // The arm is level and on its way up, so its sleeve is ahead of it where it is further away from the elbow.
  const [behind, middle, ahead] = [-30, 0, 30].map((swing) => ELBOW[0] - lineAt(90, { ...still, droop: 20, swing }).at(-1)[0]);
  assert.ok(ahead > middle + 5 && middle > behind + 5, `${[behind, middle, ahead]}`);
});

test('The mesh of a sleeve has no cells where its picture is empty, and never turns inside out', () => {
  const area = ([a, b], [c, d], [e, f]) => (c - a) * (f - b) - (e - a) * (d - b),
    { uv, triangles } = cloth.mesh;
  assert.ok(triangles.length < 0.75 * 2 * Math.ceil(110 / 15) * Math.ceil(230 / 15), `${triangles.length} triangles`);
  for (const up of [-60, 0, 35, 90, 140, 180, 230])
    for (const swing of [-40, 0, 40]) {
      const hang = hangAt(up, { swing });
      if (!hang) continue;
      const { vertices } = hangSleeve(cloth, hang, frame, HALF, boneAt(up)),
        turned = triangles.filter((corners) => {
          const [before, after] = [uv, vertices].map((all) => area(...corners.map((i) => all[i])));
          return before * after < 0;
        });
      assert.equal(turned.length, 0, `at ${up} degrees with a swing of ${swing}`);
    }
});
