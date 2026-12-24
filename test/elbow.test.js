import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, limb, STEP, together } from './limbs.js';
import { cutAt, findElbow } from '../src/elbow.js';

const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text}: ${value} is not near ${wanted}`);

const joint = [500, 600];
const elbowIn = (places, chosen) => findElbow(places, STEP, joint, chosen);
const arm = limb([joint, [530, 1200]], 50);
const usual = elbowIn(arm).at;

test('The elbow of an arm is less than half of the way down, in the middle of the sleeve', () => {
  for (const out of [-400, -120, 0, 120, 400]) {
    const hand = [500 + out, 1200],
      length = apart(joint, hand),
      { at, down, half, isWhole, hand: end } = elbowIn(limb([joint, hand], 60)),
      wanted = joint.map((from, n) => from + ((hand[n] - from) * 0.405 * Math.min(length + 30, 709)) / length);
    near(apart(at, wanted), 0, 15, `${out}`);
    near(half, 28, 4, 'half of the width of the arm');
    near(apart(down, [out / length, 600 / length]), 0, 0.05, 'the way down the arm');
    near(Math.hypot(...down), 1, 1e-9, 'a direction');
    near(apart(end, hand), 0, 0.1 * length, 'its hand');
    assert.equal(isWhole, false);
  }
});

test('The middle of a sleeve does not depend on how wide it is', () => {
  const { at, half } = elbowIn(limb([joint, [500, 1300]], 400));
  near(at[0], 500, 4, 'the middle');
  near(half, 0.25 * 287, 4, 'no more than an arm would need');
  // A loose thread at its side does not count.
  near(elbowIn([...arm, [540, 852], [546, 852], [552, 852]]).at[0], usual[0], 3, 'a sleeve with a thread');
  // A sleeve may hang down on one side of its arm, and then goes from 487 to 640.
  const aside = elbowIn(together(arm, limb([[590, 820], [600, 1100]], 90)));
  near(aside.at[0], 563, 40, 'a sleeve on one side');
});

test('An arm that is painted bent has its elbow at the corner', () => {
  for (const [name, corner, hand] of [
    ['a little inwards', [580, 870], [540, 1190]],
    ['inwards', [600, 860], [510, 1160]],
    ['on the hip', [620, 800], [510, 980]],
    ['outwards', [510, 880], [760, 1070]],
    ['with a short forearm', [550, 900], [470, 1020]],
  ]) {
    const elbow = elbowIn(limb([joint, corner, hand], 50));
    assert.ok(apart(elbow.at, corner) < 25, `${name}: ${elbow.at} is not near ${corner}`);
    assert.equal(elbow.isWhole, false, name);
    // The way down the arm is halfway between both of its parts, so the cut leaves each of them in one piece.
    const between = (to) => corner.map((value, n) => value + 0.6 * (to[n] - value));
    for (const way of [-1, 1]) {
      const { upperAt, foreAt } = cutAt(elbow, way);
      assert.deepEqual([joint, between(joint)].map((place) => [upperAt(...place), foreAt(...place)]), [[1, 0], [1, 0]], name);
      assert.deepEqual([between(hand), hand].map((place) => [upperAt(...place), foreAt(...place)]), [[0, 1], [0, 1]], name);
    }
  }
  // A wide sleeve that hangs down looks a little bent as well.
  const sleeve = together(limb([joint, [540, 900]], 60), limb([[560, 950], [620, 1150]], 170));
  near(apart(elbowIn(sleeve).at, joint), 0.405 * 640, 25, 'a sleeve');
});

test('Dirt at the shoulder leaves the elbow where it is', () => {
  const below = limb([[504, 650], [530, 1200]], 50),
    wanted = elbowIn(below).at;
  near(apart(wanted, usual), 0, 12, 'an arm that begins below its shoulder');
  for (const [name, dirt] of Object.entries({
    'a speck on the shoulder': [[498, 600]],
    'a speck in the sleeve': [[474, 690], [474, 696]],
    'a loose piece of a sleeve': limb([[470, 590], [480, 560]], 24),
    'dust all over': Array.from({ length: 60 }, (_, i) => [300 + ((i * 78) % 480), 480 + 12 * i]),
  })) {
    const { at, isWhole } = elbowIn(together(below, dirt));
    near(apart(at, wanted), 0, 12, name);
    assert.equal(isWhole, false, name);
  }
});

test('Whatever a hand holds leaves the elbow where it is', () => {
  for (const [name, thing] of Object.entries({
    'a staff that points down': limb([[528, 1150], [600, 1700]], 12),
    'a sword that points outwards': limb([[528, 1150], [1100, 1300]], 12),
    'a sword that points inwards': limb([[528, 1190], [100, 1240]], 18),
    'a whip that turns up again, but not as far as the elbow': limb([[530, 1190], [600, 1600], [700, 1000]], 14),
  })) {
    const { at, isWhole } = elbowIn(together(arm, thing));
    near(apart(at, usual), 0, 15, name);
    assert.equal(isWhole, false, name);
  }
  const short = limb([joint, [530, 840]], 50);
  for (const tip of [[560, 1200], [700, 900]]) {
    const { at, isWhole } = elbowIn(together(short, limb([[530, 830], tip], 14)));
    near(apart(at, elbowIn(short).at), 0, 15, `a short arm with something up to ${tip}`);
    assert.equal(isWhole, false, `something up to ${tip}`);
  }
});

const wand = limb([[530, 1190], [730, 850]], 14);
test('An arm whose hand holds something up next to it turns in one piece, or that would break', () => {
  for (const [name, thing] of Object.entries({
    'a wand': wand,
    'a pole next to the arm': limb([[530, 1190], [640, 700]], 14),
    'a staff that points both ways': limb([[660, 640], [480, 1500]], 14),
    'an umbrella': together(limb([[530, 1190], [680, 800]], 14), limb([[580, 740], [820, 860]], 90)),
  })) {
    const { at, isWhole } = elbowIn(together(arm, thing));
    assert.equal(isWhole, true, name);
    near(apart(at, usual), 0, 15, `the elbow next to ${name}`);
  }
  // It has to come up to the elbow.
  assert.equal(elbowIn(together(arm, limb([[530, 1190], [650, 1040]], 14))).isWhole, false);
  // A few places are dirt, wherever they are.
  assert.equal(elbowIn([...arm, [420, 660], [426, 660], [430, 666]]).isWhole, false);
  // Some more of it may even lead up from the hand.
  const onGrid = (value) => Math.round(value / STEP) * STEP,
    trail = Array.from({ length: 50 }, (_, i) => [560 + 1.6 * i, 1130 - 8.2 * i].map(onGrid)),
    dust = Array.from({ length: 60 }, (_, i) => [300 + ((i * 78) % 480), onGrid(560 + 7 * i)]);
  assert.equal(elbowIn(together(limb([joint, [420, 850], [560, 1130]], 40), trail, dust)).isWhole, false);
});

const folded = limb([joint, [560, 900], [410, 780]], 50);
test('An arm whose hand is painted in front of the chest cannot bend any further', () => {
  for (const hand of [[410, 660], [410, 780], [410, 850], [410, 900], [640, 700]])
    assert.equal(elbowIn(limb([joint, [560, 900], hand], 50)).isWhole, true, `a hand at ${hand}`);
});

test('An arm bends exactly where somebody wants it to, whatever it looks like', () => {
  for (const [name, picture, chosen] of [
    ['further down', arm, [524, 960]],
    ['at the edge of the sleeve', arm, [492, 840]],
    ['next to the arm', arm, [700, 800]],
    ['with a wand', together(arm, wand), [512, 850]],
    ['with a hand in front of the chest', folded, [560, 900]],
  ]) {
    const elbow = elbowIn(picture, chosen);
    assert.deepEqual(elbow.at, chosen, name);
    assert.equal(elbow.isWhole, false, name);
    near(Math.hypot(...elbow.down), 1, 1e-9, name);
    assert.ok(elbow.half >= 0 && elbow.half <= 0.25 * apart(joint, chosen), `${name}: ${elbow.half}`);
  }
  // Each part of a folded arm is still in one piece.
  const { upperAt, foreAt } = cutAt(elbowIn(folded, [560, 900]), 1);
  assert.deepEqual([[512, 660], [540, 800]].map(([x, y]) => [upperAt(x, y), foreAt(x, y)]), [[1, 0], [1, 0]]);
  assert.deepEqual([[500, 852], [425, 792]].map(([x, y]) => [upperAt(x, y), foreAt(x, y)]), [[0, 1], [0, 1]]);
});

test('An elbow is somewhere, however small or far away its picture is', () => {
  for (const [name, picture] of Object.entries({
    'nothing at all': [],
    'nothing but the shoulder': [joint],
    'a single place': [[498, 600]],
    'a stub': limb([joint, [504, 640]], 40),
    'a picture far away': limb([[500, 1700], [530, 2300]], 50),
    'a speck far away': [[498, 2400]],
  }))
    for (const chosen of [undefined, joint, [510, 700]]) {
      const { at, down, half, hand } = elbowIn(picture, chosen);
      for (const value of [...at, ...down, half, ...hand]) assert.ok(Number.isFinite(value), `${name}: ${value}`);
      near(Math.hypot(...down), 1, 1e-9, name);
      if (chosen) assert.deepEqual(at, chosen, name);
    }
  assert.equal(elbowIn([]).isWhole, true, 'nothing at all has nothing to bend');
});

// Places around an elbow, by how far to the outer side of the bend and how far down the arm they are.
const elbow = { at: [300, 400], down: [0.6, 0.8], half: 40 };
const around = (way, out, below) => [300 + 0.6 * below + way * 0.8 * out, 400 + 0.8 * below - way * 0.6 * out];
const LINES = Array.from({ length: 61 }, (_, i) => -90 + 3 * i);

test('The two pieces of an arm show all of it together', () => {
  for (const way of [-1, 1]) {
    const { upperAt, foreAt, shareAt } = cutAt(elbow, way);
    for (const out of LINES)
      for (const below of LINES) {
        const place = around(way, out, below),
          [upper, fore, share] = [upperAt(...place), foreAt(...place), shareAt(...place)],
          text = `${way} at ${out}, ${below}`;
        for (const value of [upper, fore, share]) assert.ok(value >= 0 && value <= 1, `${text}: ${value}`);
        near((1 - upper) * (1 - fore), 0, 1e-9, `${text} is missing`);
        if (below < -60) assert.deepEqual([upper, fore, share], [1, 0, 0], text);
        if (below > 90) assert.deepEqual([upper, fore], [0, 1], text);
      }
  }
});

test('On the inner side of an elbow, the forearm goes on above it for a bit and fades out softly', () => {
  for (const [half, end] of [[20, 9], [40, 18], [200, 30]])
    for (const way of [-1, 1]) {
      const { foreAt } = cutAt({ ...elbow, half }, way),
        at = (inwards, above) => foreAt(...around(way, -inwards, -above)),
        text = `${way}, half ${half}`;
      near(at(0.8 * half, end / 2), 0.5, 0.05, text);
      let last = 1;
      for (let above = 0; above <= 60; above += 0.5) {
        const now = at(0.8 * half, above);
        assert.ok(now <= last && last - now < 1 / end, `${text}: ${last} to ${now} at ${above}`);
        assert.equal(now > 1e-9, above < end, `${text} at ${above}`);
        last = now;
      }
      // It is narrower next to the elbow, where the outer side goes on without it.
      const [close, away] = [1, 0.3 * half].map((inwards) => at(inwards, Math.max(5, end / 3)));
      assert.ok(close < 0.15 && away > 4 * close, `${text}: ${close} and ${away}`);
    }
});

test('Only the skin on the outer side of an elbow opens, bit by bit and in one direction', () => {
  for (const way of [-1, 1]) {
    const { upperAt, foreAt, shareAt } = cutAt(elbow, way),
      at = (fn, degrees, far) =>
        fn(...around(way, far * Math.cos((degrees * Math.PI) / 180), far * Math.sin((degrees * Math.PI) / 180)));
    for (const far of [12, 40, 120]) {
      let last = 0;
      for (let degree = -90; degree <= 39; degree++) {
        const share = at(shareAt, degree, far);
        assert.ok(share >= last && share - last < 0.027, `${way} at ${degree}: ${last} to ${share}`);
        assert.ok(at(upperAt, degree, far) === 1 || degree > 36, `${way} at ${degree} is missing`);
        last = share;
      }
      // Where the forearm goes on, it finds the skin that has turned as far as itself.
      assert.equal(last, 1);
      for (let degree = 30; degree < 90; degree++)
        if (at(upperAt, degree, far) > 0) assert.equal(at(shareAt, degree, far), 1, `${way} at ${degree}`);
      // The upper arm does not move on the inner side, and it is complete below the end of the forearm.
      for (const degree of [-180, -150, -120, -91]) {
        near(at(shareAt, degree, far), 0, 1e-9, `${way} at ${degree}`);
        assert.equal(at(upperAt, degree, far), 1);
      }
      if (far > 13) for (const degree of [-60, -30, 0, 25]) assert.equal(at(foreAt, degree, far), 0, `${way} at ${degree}`);
    }
  }
});
