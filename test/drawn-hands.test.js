import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createJoints, readLimbs } from '../src/arm-layers.js';
import { alphaIn } from '../src/arm-picture.js';
import { cutAt } from '../src/elbow.js';
import { SIGNS } from '../src/hands.js';
import { createRenderer } from '../src/render.js';
import { defaults } from '../src/skeleton.js';
import { bodyAndArms, createStage, doc, partOf, showing, shown, sides, still, textures } from './arm-stage.js';

// Every layer that belongs to an arm has a colour of its own here, so that each pixel tells what can be seen there.
const limbs = ['cuff', 'fore', 'hand', 'arm'];
const signs = SIGNS.flatMap((name) => [name, name + 'Back']);
const names = [...limbs, ...signs, 'body'];
const colors = Object.fromEntries(
  names.map((name, i) => [name, [40 + 60 * (i % 4), 40 + 60 * (Math.floor(i / 4) % 4), 200 - 80 * Math.floor(i / 16)]]),
);
const nameOf = (id) => (names.includes(id) ? id : id.slice(0, -1));
const painted = Object.fromEntries(doc.parts.map(({ id }) => {
  const color = colors[nameOf(id)];
  if (!color) return [id, textures[id]];
  const c = createCanvas(textures[id].width, textures[id].height).getContext('2d');
  c.drawImage(textures[id], 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = `rgb(${color})`;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  return [id, c.canvas];
}));
const draw = createRenderer(doc, painted, createCanvas);

const letters = ['R', 'L'];
// The numbers of the signs, as `signsOf` tells them.
const ALL = SIGNS.map((name, i) => i + 1);
const STAGE = [0, 50, 1750, 1300];
const stage = createStage(STAGE);
const allOf = (letter) => limbs.map((name) => name + letter);
// What somebody sees who looks at one arm in a pose, by the names of the pictures. All signs can be seen, if they are asked for.
function look(letter, pose, { others = [], patches, rig = defaults, ...debug } = {}) {
  const own = Object.fromEntries(Object.entries(pose).map(([key, value]) => [key + letter, value])),
    drawn = debug.draw ?? withOrder(debug.order),
    seen = stage(own, showing([...allOf(letter), ...signs, ...others], patches), { draw: drawn, rig }),
    counts = Object.fromEntries(names.map((name) => [name, 0])),
    sums = Object.fromEntries(names.map((name) => [name, [0, 0]]));
  for (let i = 0; i < seen.data.length; i += 4) {
    if (seen.data[i + 3] < 250) continue;
    const name = names.find((one) => colors[one].every((value, n) => Math.abs(value - seen.data[i + n]) < 3));
    if (!name) continue;
    counts[name]++;
    sums[name][0] += STAGE[0] + ((i / 4) % STAGE[2]);
    sums[name][1] += STAGE[1] + Math.floor(i / 4 / STAGE[2]);
  }
  const middleOf = (name) => sums[name].map((sum) => sum / counts[name]);
  return { ...seen, counts, middleOf, hands: ['hand', ...signs].filter((name) => counts[name] > 60) };
}
const withOrder = (order) =>
  order ? (c, pose, motion, layers, rig) => draw(c, pose, motion, layers, rig, {}, null, order) : draw;
const isColor = (pixel, name) => pixel[3] > 250 && colors[name].every((value, n) => Math.abs(value - pixel[n]) < 3);
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

const UP = { arm: 40, elbow: 110 };
const IN_FRONT = { arm: 0, elbow: -100 };

test('A hand is shown by one picture, which goes with its arm and its sign', () => {
  for (const letter of letters)
    for (const [pose, wanted] of [
      [{}, 'hand'],
      [UP, 'palm'],
      [IN_FRONT, 'palmBack'],
      [{ sign: 2 }, 'fistBack'],
      [{ ...UP, sign: 2 }, 'fist'],
      [{ ...UP, sign: 4 }, 'peace'],
      [{ ...IN_FRONT, sign: 5 }, 'thumbBack'],
    ]) assert.deepEqual(look(letter, pose).hands, [wanted], `${letter} ${JSON.stringify(pose)}`);
});

test('The left hand makes its signs as a mirror image of the right one', () => {
  for (const sign of [1, 3, 5]) {
    const name = SIGNS[sign - 1],
      [right, left] = letters.map((letter) => look(letter, { ...UP, sign })),
      [atRight, atLeft] = [right, left].map(({ middleOf }) => middleOf(name));
    near(left.counts[name] / right.counts[name], 1, 0.04, name);
    near(atLeft[0] - 875, 875 - atRight[0], 25, name);
    near(atLeft[1], atRight[1], 25, name);
  }
});

// The same character with something else about its parts.
const drawWith = (change, pictures = painted) =>
  createRenderer({ ...doc, parts: doc.parts.map((part) => ({ ...part, ...change(part) })) }, pictures, createCanvas);

test('Signs that are painted for the left hand are the same ones for both hands', () => {
  const pictures = { ...painted };
  for (const id of signs) {
    const c = createCanvas(painted[id].width, painted[id].height).getContext('2d');
    c.scale(-1, 1);
    c.drawImage(painted[id], -c.canvas.width, 0);
    pictures[id] = c.canvas;
  }
  const flipped = drawWith(({ id, x, width }) => (signs.includes(id) ? { x: doc.w - x - width } : {}), pictures);
  for (const letter of letters)
    for (const sign of [2, 5]) {
      const [usual, now] = [undefined, flipped].map((other) => look(letter, { ...UP, sign }, { draw: other })),
        name = SIGNS[sign - 1];
      assert.deepEqual(now.hands, [name], letter);
      near(now.counts[name], usual.counts[name], 0.04 * usual.counts[name], letter);
      now.middleOf(name).forEach((value, n) => near(value, usual.middleOf(name)[n], 8, `${letter} ${name}`));
    }
});

test('A sign needs the hand that it is painted for, or nobody would know where it belongs', () => {
  const without = drawWith(({ id }) => (id === 'handR' ? { missing: true } : {}));
  for (const letter of letters) {
    const { hands } = look(letter, { ...UP, sign: 2 }, { draw: without });
    assert.deepEqual(hands, letter === 'L' ? ['hand'] : [], letter);
    assert.deepEqual(without.signsOf('arm' + letter, showing(signs)), [], letter);
  }
});

test('A sign goes along with the settings of its hand, and nobody can pick one that a character does not have', () => {
  for (const letter of letters) {
    const moves = [['hand', 0], ['fistBack', 2]].map(([name, sign]) => {
      const [rest, moved] = [{}, { ['hand' + letter]: { x: 10, y: 40 } }].map((patches) =>
        look(letter, { sign }, { patches }).middleOf(name));
      return moved.map((value, n) => value - rest[n]);
    });
    moves[1].forEach((value, n) => near(value, moves[0][n], 6, `${letter} ${moves}`));
    assert.ok(moves[0][1] > 25, `${moves}`);
  }
  const without = drawWith(({ id }) => (id.startsWith('fist') ? { missing: true } : {}),
    { ...painted, fist: null, fistBack: null });
  assert.deepEqual(look('R', { ...UP, sign: 2 }, { draw: without }).hands, ['hand']);
  assert.deepEqual(without.signsOf('armR', showing(signs)), ALL.filter((sign) => sign !== 2));
});

test('A sign can be see-through, and is narrow while its hand turns over', () => {
  for (const letter of letters) {
    const sumOf = ({ data }) => data.reduce((sum, value, i) => (i % 4 === 3 ? sum + value : sum), 0),
      alone = { arm: { visible: false }, cuff: { visible: false }, fore: { visible: false } },
      others = Object.fromEntries(Object.entries(alone).map(([name, patch]) => [name + letter, patch])),
      seen = (elbow, patches) => sumOf(look(letter, { elbow, sign: 2 }, { patches: { ...others, ...patches } })),
      wide = seen(60);
    near(seen(60, { fist: { opacity: 0.5 } }) / wide, 0.5, 0.02, letter);
    near(seen(30) / wide, 0.35, 0.05, letter);
  }
});

test('A wrist turns the hand and nothing else', () => {
  const [bent, straight] = [40, 0].map((wrist) => look('R', { ...UP, wrist }));
  near(bent.counts.palm, straight.counts.palm, 0.1 * straight.counts.palm);
  assert.ok(Math.hypot(...bent.middleOf('palm').map((value, n) => value - straight.middleOf('palm')[n])) > 25);
  for (const name of ['arm', 'fore']) near(bent.counts[name], straight.counts[name], 0.12 * straight.counts[name], name);
});

test('A hand with its thumb up leans by itself, and the wrist bends it any further', () => {
  const degrees = ([a, b]) => (Math.atan2(b, a) * 180) / Math.PI,
    bentBy = (letter, pose) => {
      const { matrices } = look(letter, pose);
      return -sides['arm' + letter] * (degrees(matrices['hand' + letter]) - degrees(matrices['fore' + letter]));
    };
  for (const letter of letters) {
    near(bentBy(letter, { ...UP, sign: 5 }), -35, 1e-6, letter);
    near(bentBy(letter, { ...IN_FRONT, sign: 5, wrist: 20 }), -15, 1e-6, letter);
    for (const sign of [0, 2, 4]) near(bentBy(letter, { ...UP, sign }), 0, 1e-6, `${letter} ${sign}`);
  }
});

test('A forearm that bends inwards lies in front of the body, and its upper arm stays behind', () => {
  const folded = { elbow: -140 },
    torso = stage({}, showing(['body']), { draw });
  for (const letter of letters) {
    const { at } = look(letter, folded, { others: ['body'] }),
      alone = look(letter, folded),
      // The rows of the picture where the arm and the torso lie on each other, by the name of what can be seen there
      seenIn = (from, to) => {
        const found = { arm: 0, body: 0 };
        for (let y = from; y < to; y += 4)
          for (let x = 400; x < 1350; x++)
            if (isColor(alone.at(x, y), 'arm') && isColor(torso.at(x, y), 'body'))
              for (const name of Object.keys(found)) if (isColor(at(x, y), name)) found[name]++;
        return found;
      };
    const below = seenIn(580, 712),
      across = seenIn(824, 912);
    assert.ok(below.body > 400 && below.arm === 0, `${letter} upper arm: ${JSON.stringify(below)}`);
    assert.ok(across.arm > 4000 && across.body === 0, `${letter} forearm: ${JSON.stringify(across)}`);
  }
});

test('A raised forearm is never covered, from where it is level until its hand is next to the head or over it', () => {
  const below = ['fore', 'cuff', 'palm', 'palmBack'];
  for (const letter of letters)
    for (const up of [96, 104, 112, 122, 150, 180, 196, 206, 218, 245]) {
      // The forearm is painted 35 degrees off the body. The shoulder helps as soon as the elbow cannot bend any further.
      const arm = Math.max(10, up - 35 - 130),
        pose = { ['arm' + letter]: arm, ['elbow' + letter]: up - 35 - arm },
        [alone, all] = [showing([...allOf(letter), ...signs]), {}].map((layers) => stage(pose, layers, { draw, rig: defaults }));
      let seen = 0,
        covered = 0;
      for (let y = 60; y < 1300; y += 4)
        for (let x = 60; x < 1700; x += 4) {
          const name = below.find((one) => isColor(alone.at(x, y), one));
          if (!name) continue;
          seen++;
          if (!isColor(all.at(x, y), name)) covered++;
        }
      assert.ok(seen > 900 && covered < 10, `${letter} at ${up}: ${covered} of ${seen} places are covered`);
    }
});

test('An arm is as dense as before while its forearm comes in front of the body', () => {
  for (const opacity of [1, 0.5]) {
    const patches = Object.fromEntries(allOf('R').map((id) => [id, { opacity }])),
      densest = [-13, -16, -18, -20, -23].map((elbow) => {
        const { data } = look('R', { elbow }, { patches: { ...patches, cuffR: { visible: false }, foreR: { visible: false } } });
        const counts = new Array(256).fill(0);
        for (let i = 3; i < data.length; i += 4) counts[data[i]]++;
        // Where the sleeve is, and nothing else
        return counts.indexOf(Math.max(...counts.slice(20)), 20);
      });
    for (const alpha of densest) near(alpha, 255 * opacity, 4, `at ${opacity}: ${densest}`);
  }
});

test('The order of its layers tells what lies on top in an arm, in front of the body as well', () => {
  const order = doc.parts.filter((part) => !part.mask).map((part) => part.id),
    raised = [...order.filter((id) => id !== 'handR'), 'handR'];
  for (const pose of [{}, IN_FRONT]) {
    const [usual, changed] = [order, raised].map((ids) => look('R', pose, { order: ids })),
      [name] = usual.hands;
    assert.deepEqual(changed.hands, [name]);
    // The sleeve no longer covers the wrist.
    assert.ok(changed.counts[name] > usual.counts[name] * 1.02, `${changed.counts[name]} after ${usual.counts[name]}`);
  }
});

test('A hidden hand has no signs either, and a hidden sign leaves the usual hand', () => {
  assert.deepEqual(look('R', { ...UP, sign: 2 }, { patches: { handR: { visible: false } } }).hands, []);
  const hidden = { fist: { visible: false }, fistBack: { opacity: 0 } };
  assert.deepEqual(look('R', { ...UP, sign: 2 }, { patches: hidden }).hands, ['hand']);
  assert.deepEqual(draw.signsOf('armR', { fist: { visible: false } }), ALL);
  assert.deepEqual(draw.signsOf('armR', { fist: { visible: false }, fistBack: { opacity: 0 } }),
    ALL.filter((sign) => sign !== 2));
});

test('A sleeve slides down a raised arm and uncovers the forearm, unless the settings hold it', () => {
  const raised = { arm: 80, elbow: 90 },
    [rest, slid, held] = [
      look('L', {}), look('L', raised), look('L', raised, { rig: { ...defaults, sleeve: 0 } }),
    ].map(({ counts }) => counts.fore);
  assert.ok(rest < 200, `${rest} pixels of the forearm at rest`);
  assert.ok(slid > 4000 && held < slid / 4, `${slid} and ${held}`);
});

test('The inner side of a sleeve hangs along with the outer one', () => {
  for (const letter of letters) {
    const patches = Object.fromEntries(['arm', 'fore', 'hand'].map((name) => [name + letter, { visible: false }])),
      [hanging, held] = [1, 0].map((sleeve) =>
        look(letter, UP, { patches, rig: { ...defaults, sleeve } }).middleOf('cuff'));
    assert.ok(Math.hypot(...hanging.map((value, n) => value - held[n])) > 40, `${letter} ${hanging} ${held}`);
  }
});

test('Nothing that is in a sleeve shines through at the elbow, wherever its layer is', () => {
  const [red] = colors.arm;
  for (const letter of letters) {
    // Further up in the sleeve
    const moved = { x: -34 * sides['arm' + letter], y: -49 };
    for (const patches of [{}, { ['fore' + letter]: moved, ['cuff' + letter]: moved }]) {
      const layers = showing(allOf(letter), patches),
        [x, y] = draw.jointsOf('arm' + letter, layers).elbow.map(Math.round);
      for (const elbow of [-100, -40, 40, 110]) {
        const { at } = look(letter, { elbow }, { patches });
        let others = 0;
        // All of these colours only have another share of red. The edge of the cut itself is one pixel wide and quite soft.
        for (let v = -70; v <= 70; v++)
          for (let u = -70; u <= 70; u++) {
            const pixel = at(x + u, y + v);
            if (Math.hypot(u, v) < 70 && pixel[3] > 250 && pixel[0] < red - 40) others++;
          }
        assert.equal(others, 0, `${letter} ${elbow} with ${JSON.stringify(patches)}`);
      }
    }
  }
});

test('An arm that can be seen without its sleeve or through it keeps its round end while it bends', () => {
  const others = { cuffL: { visible: false }, handL: { visible: false } },
    foreIn = (pose, patch) => look('L', pose, { patches: { ...others, armL: patch } }).counts.fore;
  for (const hidden of [{ visible: false }, { opacity: 0 }]) {
    const rest = foreIn({}, hidden);
    for (const pose of [{ elbow: -10 }, { arm: 30, elbow: 70 }, { elbow: -100 }, { arm: 60, elbow: 120 }])
      near(foreIn(pose, hidden), rest, 0.03 * rest, `${JSON.stringify([hidden, pose])}`);
  }
  const sheer = { opacity: 0.01 },
    rest = foreIn({}, sheer);
  for (const pose of [{ elbow: -10 }, { arm: 30, elbow: 30 }]) near(foreIn(pose, sheer), rest, 0.03 * rest, JSON.stringify(pose));
  // In front of the body, it would lie on the upper arm.
  for (const pose of [{ elbow: -100 }, { arm: 30, elbow: 70 }])
    assert.ok(foreIn(pose, sheer) < 0.95 * rest, JSON.stringify(pose));
});

test('The round end of an arm in a sleeve that is see-through fades out while the arm comes in front of the body', () => {
  const others = { cuffL: { visible: false }, handL: { visible: false }, armL: { opacity: 0.01 } },
    // This part of the stage is large enough for the left arm.
    nearby = createStage([900, 50, 700, 1300]);
  for (const opacity of [1, 0.5])
    for (const [from, to, poseOf] of [
      [-12, -24, (elbow) => ({ elbow })],
      [0, 28, (arm) => ({ arm, elbow: 62 })],
    ]) {
      // How much of the forearm there is in all
      const seenAt = (value) => {
        const { data } = nearby(
          Object.fromEntries(Object.entries(poseOf(value)).map(([key, degrees]) => [key + 'L', degrees])),
          showing(['foreL', ...allOf('L')], { ...others, foreL: { opacity } }), { draw, rig: defaults });
        let sum = 0;
        for (let i = 3; i < data.length; i += 4) sum += data[i];
        return sum / (255 * opacity);
      };
      const [first, last] = [from, to].map(seenAt),
        steps = 48;
      assert.ok(last < 0.95 * first, `${from}: ${first} to ${last}`);
      let before = first;
      for (let i = 1; i <= steps; i++) {
        const value = from + (i * (to - from)) / steps,
          now = seenAt(value);
        assert.ok(Math.abs(now - before) < 0.25 * (first - last), `${opacity}: from ${before} to ${now} at ${value}`);
        before = now;
      }
    }
});

test('A sleeve that hangs or swings still has one outline around its elbow', () => {
  for (const letter of letters) {
    const id = 'arm' + letter,
      side = sides[id],
      limbs = readLimbs(letter, partOf, textures, createCanvas),
      { elbow } = createJoints(limbs, doc.pivots[id], side)({}),
      alphaAt = alphaIn(limbs.arm.picture),
      all = limbs.arm.picture.samples.flatMap(([x, y]) => [[x, y], [x + 3, y], [x, y + 3], [x + 3, y + 3]]),
      // The skin that both pieces of the arm show, on the outer side of an elbow that bends in one way
      shared = Object.fromEntries([1, -1].map((way) => {
        const cut = cutAt(elbow, way),
          isShared = (place) => ['upperAt', 'foreAt', 'shareAt'].every((name) => cut[name](...place) > 0.9);
        return [way, all.filter((place) => alphaAt(...place) > 200 && isShared(place))];
      }));
    for (const [arm, bend] of [[0, -60], [20, -100], [0, -140], [30, -60], [10, -30], [30, 60], [30, 112], [80, 130]])
      for (const swing of [0, 25]) {
        const motion = { ...still, sleeves: [swing, swing] },
          { matrices, meshes } = stage({ [id]: arm, ['elbow' + letter]: bend }, showing([id]), { draw, motion, rig: defaults }),
          [a, b] = matrices['fore' + letter],
          places = shared[Math.sign(-side * bend)];
        assert.ok(places.length > 5, `${places.length} places`);
        for (const place of places) {
          const [upper, fore] = [meshes[id], meshes['sleeve' + letter]].map((mesh) => shown(mesh, ...place)),
            // Where the forearm points in this pose. A sleeve may slip along it, but not to the side.
            [u, v] = [a * elbow.down[0] - b * elbow.down[1], b * elbow.down[0] + a * elbow.down[1]],
            aside = Math.abs((fore[0] - upper[0]) * v - (fore[1] - upper[1]) * u);
          assert.ok(aside < 4, `${id} at ${arm} and ${bend} with a swing of ${swing}: ${aside} pixels at ${place}`);
        }
      }
  }
});

test('The guides of the physics have a line down every sleeve that can be seen', () => {
  const SELECTED = [255, 221, 88],
    linesOf = (patches, rig = defaults) => {
      const withGuides = (c, pose, motion, layers) => draw(c, pose, motion, layers, rig, { physicsGroup: 'sleeves' }),
        { data } = stage({ armR: 30, armL: 30 }, showing(bodyAndArms, patches), { draw: withGuides }),
        found = { R: 0, L: 0 };
      for (let i = 0; i < data.length; i += 4)
        if (SELECTED.every((value, n) => Math.abs(value - data[i + n]) < 3))
          found[(i / 4) % STAGE[2] < doc.w / 2 ? 'R' : 'L']++;
      return found;
    };
  const both = linesOf({});
  assert.ok(both.R > 300 && both.L > 300, JSON.stringify(both));
  assert.deepEqual(linesOf({ armR: { visible: false } }), { ...both, R: 0 });
  assert.deepEqual(linesOf({ armL: { opacity: 0 } }), { ...both, L: 0 });
  // What does not hang does not swing either.
  assert.deepEqual(linesOf({}, { ...defaults, sleeve: 0 }), { R: 0, L: 0 });
});

test('A sign can be seen alone where it is painted, but not in the whole picture', () => {
  const alone = stage({}, showing(['fist']), { draw }),
    whole = stage({}, showing([...bodyAndArms, 'fist']), { draw }),
    [colored, others] = [alone, whole].map(({ data }) => {
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (isColor(data.subarray(i, i + 4), 'fist')) count++;
      return count;
    });
  assert.ok(colored > 2000, `${colored}`);
  assert.equal(others, 0);
});
