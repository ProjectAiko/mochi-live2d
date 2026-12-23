import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { area } from '../src/mesh.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { defaults, layerMatrix, point } from '../src/skeleton.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const still = new Dynamics().positions();
const textures = Object.fromEntries(
  await Promise.all(doc.parts.map(async (p) => [p.id, await loadImage(p.url)])),
);
const partOf = (id) => doc.parts.find((p) => p.id === id);
const render = createRenderer(doc, textures, createCanvas);

// The surroundings of both shoulders, with nothing but the arms and the torso.
const LEFT = 540, TOP = 480, WIDE = 680, HIGH = 340;
const c = createCanvas(WIDE, HIGH).getContext('2d');
c.translate(-LEFT, -TOP);
function showing(ids, patches = {}) {
  return Object.fromEntries(
    doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: ids.includes(id), ...patches[id] }]),
  );
}
const bodyAndArms = ['armR', 'armL', 'body'];
function frame(pose, layers = showing(bodyAndArms), { draw = render, motion = still, rig = defaults } = {}) {
  c.clearRect(LEFT, TOP, WIDE, HIGH);
  const result = draw(c, { ...neutral, ...pose }, motion, layers, rig);
  const { data } = c.getImageData(0, 0, WIDE, HIGH);
  const start = (x, y) => ((y - TOP) * WIDE + x - LEFT) * 4;
  return { ...result, at: (x, y) => data.subarray(start(x, y), start(x, y) + 4), data };
}

// deepEqual would try to print all of the numbers.
function assertSame(picture, wanted, text) {
  const differing = wanted.reduce((sum, value, i) => sum + (picture[i] !== value), 0);
  assert.ok(picture.length === wanted.length && !differing, `${text}: ${differing} values differ`);
}
// How far two pictures are apart. The colour of a pixel that is nearly clear does not matter much.
function difference(picture, other) {
  const seen = (data, i) => (data[i] * (i % 4 === 3 ? 255 : data[i | 3])) / 255;
  return picture.reduce((most, _, i) => Math.max(most, Math.abs(seen(picture, i) - seen(other, i))), 0);
}

// Seen from an arm, side is the direction in which it is raised.
const arms = [
  { id: 'armR', side: -1, shrug: 'shrugR', cut: 741 },
  { id: 'armL', side: 1, shrug: 'shrugL', cut: 1004 },
];
const angles = [-10, 0, 10, 25, 45, 71, 90];
const stances = (arm) => [
  {},
  { yaw: 30 },
  { yaw: -30, breath: 1 },
  { lean: 10 },
  { lean: -10, yaw: 15 },
  { [arm.shrug]: 1 },
  { [arm.shrug]: 1, yaw: 30, pitch: -30, roll: 12, lean: 10, breath: 1 },
];
function* poses(arm) {
  for (const stance of stances(arm)) for (const angle of angles) yield { ...stance, [arm.id]: angle };
}

// Where a deformed mesh shows a place of its picture.
function shown({ uv, vertices, triangles }, x, y) {
  for (const [i, j, k] of triangles) {
    const all = area(uv[i], uv[j], uv[k]),
      a = area([x, y], uv[j], uv[k]) / all,
      b = area(uv[i], [x, y], uv[k]) / all,
      rest = 1 - a - b;
    if (Math.min(a, b, rest) < -1e-9) continue;
    return [0, 1].map((n) => a * vertices[i][n] + b * vertices[j][n] + rest * vertices[k][n]);
  }
  return assert.fail(`The mesh has nothing at ${x}, ${y}`);
}
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// How much the triangles of an arm grow that have some of its picture in them. One that folds over would leave a hole.
const pictures = Object.fromEntries(arms.map(({ id }) => {
  const { width, height } = partOf(id),
    g = createCanvas(width, height).getContext('2d');
  g.drawImage(textures[id], 0, 0);
  return [id, g.getImageData(0, 0, width, height)];
}));
function isInked(id, corners) {
  const { x, y } = partOf(id),
    { width, height, data } = pictures[id],
    span = (n, from, size) => {
      const all = corners.map((corner) => corner[n] - from);
      return [Math.max(0, Math.floor(Math.min(...all))), Math.min(size, Math.ceil(Math.max(...all)))];
    },
    [left, right] = span(0, x, width),
    [top, bottom] = span(1, y, height);
  for (let row = top; row < bottom; row++)
    for (let column = left; column < right; column++) if (data[(row * width + column) * 4 + 3] > 8) return true;
  return false;
}
const known = new WeakMap();
function growth(id, { uv, vertices, triangles }, scale = 1) {
  // The triangles stay the same as long as the settings of the layer do.
  if (!known.has(triangles))
    known.set(triangles, triangles.filter((corners) => isInked(id, corners.map((i) => uv[i]))));
  const size = (corners, places) => area(...corners.map((i) => places[i]));
  return known.get(triangles).map((corners) => size(corners, vertices) / size(corners, uv) / scale ** 2);
}

test('The skin above the joint stays glued to the torso in every pose', () => {
  for (const arm of arms)
    for (const pose of poses(arm)) {
      const { meshes } = frame(pose);
      for (const inwards of [0, 5, 12, 20])
        for (const y of [574, 580, 586]) {
          const x = arm.cut - arm.side * inwards,
            gap = apart(shown(meshes[arm.id], x, y), shown(meshes.body, x, y));
          assert.ok(gap < 1, `${arm.id} ${JSON.stringify(pose)} is off by ${gap} at ${x}, ${y}`);
        }
    }
});

// The rows in which the bending piece of an arm lies on top of the rest, which moves in one piece with the bone.
const OVERLAP = 12;
function overlap({ uv, vertices }) {
  const end = uv.at(-1)[1];
  return { end, places: uv.flatMap((place, i) => (place[1] > end - OVERLAP - 0.01 ? [{ place, vertex: vertices[i] }] : [])) };
}

test('The sleeve moves in one piece with the bone', () => {
  for (const arm of arms)
    for (const pose of poses(arm)) {
      const { matrices, meshes } = frame(pose),
        { end, places } = overlap(meshes[arm.id]);
      assert.ok(end < 690 && places.length > 20, `${arm.id} ends at ${end} with ${places.length}`);
      for (const { place, vertex } of places)
        assert.ok(apart(vertex, point(matrices[arm.id], ...place)) < 1e-6, `${arm.id} ${JSON.stringify(pose)} at ${place}`);
    }
});

test('The outer side of an arm that hangs down goes over into the sleeve without a step when the body turns', () => {
  for (const { id, side } of arms)
    for (const yaw of [-30, 30]) {
      const { matrices, meshes } = frame({ yaw }),
        [jx, jy] = doc.pivots[id];
      // just above the places that move in one piece with the bone
      const near = meshes[id].uv.flatMap((place, i) => {
        const outwards = (place[0] - jx) * side,
          down = place[1] - jy;
        return outwards > 25 && down > outwards * 0.8 ? [apart(meshes[id].vertices[i], point(matrices[id], ...place))] : [];
      });
      assert.ok(near.length > 10, `${id} ${near.length}`);
      assert.ok(Math.max(...near) < 0.5, `${id} ${yaw}: ${Math.max(...near)}`);
    }
});

test('The skin in between bends without folding over', () => {
  for (const arm of arms)
    for (const pose of poses(arm)) {
      const sizes = growth(arm.id, frame(pose).meshes[arm.id]);
      assert.ok(Math.min(...sizes) > 0.2, `${arm.id} ${JSON.stringify(pose)} shrinks to ${Math.min(...sizes)}`);
      assert.ok(Math.max(...sizes) < 5, `${arm.id} ${JSON.stringify(pose)} grows to ${Math.max(...sizes)}`);
    }
});

test('No hole and no edge shows where the torso was cut off along the arm', () => {
  for (const arm of arms)
    for (const pose of poses(arm)) {
      const { at, meshes } = frame(pose);
      for (let y = 588; y <= 608; y += 4) {
        const row = [];
        for (let d = -9; d <= 9; d++) {
          const [u, v] = shown(meshes.body, arm.cut - arm.side * d, y);
          row.push([...at(Math.round(u), Math.round(v))]);
        }
        const text = `${arm.id} ${JSON.stringify(pose)} at ${y}`;
        assert.ok(row.every((pixel) => pixel[3] === 255), `${text} has a hole`);
        const step = Math.max(...row.slice(1).map((pixel, i) => Math.abs(pixel[1] - row[i][1])));
        // The highlight on the shoulder has a soft edge of its own.
        assert.ok(step <= 30, `${text} has an edge of ${step}`);
      }
    }
});

test('A raised arm uncovers an armpit that has an outline', () => {
  for (const arm of arms)
    for (const angle of [25, 45, 71, 90])
      for (const stance of [{}, { yaw: 30 }, { yaw: -30 }, { lean: 10 }, { [arm.shrug]: 1 }]) {
        const { at, meshes } = frame({ ...stance, [arm.id]: angle });
        let rows = 0;
        for (let y = 620; y <= 660; y++) {
          // Come from the open side towards the torso.
          const [u, v] = shown(meshes.body, arm.cut, y).map(Math.round);
          let x = u + arm.side * 9;
          if (at(x, v)[3] > 20) continue;
          while (at(x, v)[3] < 150) x -= arm.side;
          const ink = Math.min(...[0, 1, 2, 3].map((n) => at(x - arm.side * n, v)[0]));
          assert.ok(ink <= 140, `${arm.id} ${angle} ${JSON.stringify(stance)} has a bare edge of ${ink} at ${x}, ${v}`);
          rows++;
        }
        assert.ok(rows >= 8, `${arm.id} ${angle} ${JSON.stringify(stance)} shows ${rows} rows of the armpit`);
      }
});

test('The picture is the same as the plain layers while the arms hang down', () => {
  const plain = createCanvas(WIDE, HIGH).getContext('2d');
  plain.translate(-LEFT, -TOP);
  for (const id of bodyAndArms) plain.drawImage(textures[id], partOf(id).x, partOf(id).y);
  const wanted = plain.getImageData(0, 0, WIDE, HIGH).data,
    { data } = frame({});
  // The collar at the top is drawn in with the neck.
  const [below, belowWanted] = [data, wanted].map((picture) => picture.subarray((560 - TOP) * WIDE * 4)),
    most = difference(below, belowWanted);
  assert.ok(most <= 2, `${most}`);
});

test('The torso has no gap behind its edge where a hidden arm would be', () => {
  const { at } = frame({}, showing(['body']));
  for (const arm of arms)
    for (let y = 580; y <= 640; y++) {
      const row = Array.from({ length: 16 }, (_, d) => at(arm.cut + arm.side * (3 - d), y)[3]);
      assert.ok(row.every((alpha, i) => !i || alpha >= row[i - 1] - 3), `${arm.id} at ${y}: ${row}`);
    }
});

test('An arm that is see-through shows no seam between its pieces', () => {
  const sheer = character((g, id, original) => {
    g.globalAlpha = 0.6;
    original();
  });
  for (const [draw, opacity, wanted] of [[render, 0.5, 127.5], [render, 0.9, 229.5], [sheer, 1, 153], [sheer, 0.5, 76.5]])
    for (const arm of arms)
      for (const angle of [0, 30, 60]) {
        const { matrices, data } = frame({ [arm.id]: angle }, showing([arm.id], { [arm.id]: { opacity } }), { draw });
        const alphas = [];
        for (let y = 630; y <= 730; y++) {
          const [u, v] = point(matrices[arm.id], doc.pivots[arm.id][0] + arm.side * (y - 602) * 0.35, y).map(Math.round);
          alphas.push(data[((v - TOP) * WIDE + u - LEFT) * 4 + 3]);
        }
        const off = Math.max(...alphas.map((alpha) => Math.abs(alpha - wanted)));
        assert.ok(off <= 2.5, `${arm.id} ${angle}, ${opacity} of ${wanted}: ${alphas}`);
      }
});

test('An arm that is see-through takes no more work than any other', () => {
  const uvOf = (opacity) =>
    frame({}, showing(bodyAndArms, { armR: { opacity }, armL: { opacity } })).meshes;
  for (const { id } of arms) assert.deepEqual(uvOf(0.9)[id].uv, uvOf(1)[id].uv);
});

test('The two pieces of an arm meet without a gap in its outline, also when they are drawn larger', () => {
  const ZOOM = 4;
  for (const { id } of arms) {
    const { x, y, width } = partOf(id),
      seam = overlap(frame({}).meshes[id]).end - OVERLAP,
      enlarged = (paint) => {
        const large = createCanvas(width * ZOOM, 24 * ZOOM).getContext('2d');
        large.scale(ZOOM, ZOOM);
        large.translate(-x, 12 - seam);
        paint(large);
        return large.getImageData(0, 0, width * ZOOM, 24 * ZOOM).data;
      };
    const plain = enlarged((g) => g.drawImage(textures[id], x, y)),
      pieces = enlarged((g) => render(g, neutral, still, showing([id]), defaults));
    let thinner = 0;
    for (let i = 3; i < plain.length; i += 4) thinner = Math.max(thinner, plain[i] - pieces[i]);
    assert.ok(thinner <= 8, `${id} ${thinner}`);
  }
});

// Settings for the layers of both arms that put them anywhere around the shoulders.
function movesOf(id) {
  const { x: left, y: top, width, height } = partOf(id),
    joint = doc.pivots[id],
    centred = { x: joint[0] - left - width / 2, y: joint[1] - top - height / 2 };
  // turned or scaled, but with its own shoulder still at the joint
  const around = (scale, rotation) => {
    const [x, y] = point(layerMatrix(partOf(id), { scale, rotation }), ...joint);
    return { x: joint[0] - x, y: joint[1] - y, scale, rotation };
  };
  return [
    ...[-150, -92, -45, -8, 12, 45].flatMap((d) => [{ x: 0, y: d }, { x: d, y: 0 }, { x: -d, y: d }]),
    ...[-30, -12, 5, 30].flatMap((rotation) => [{ x: 0, y: 0, rotation }, around(1, rotation)]),
    ...[0.25, 0.8, 1.2, 1.6, 2.5].flatMap((scale) => [{ x: 0, y: 0, scale }, around(scale, 0)]),
    ...[-20, 20].flatMap((rotation) => [around(0.6, rotation), around(1.6, rotation)]),
    ...[-170, 180].map((rotation) => around(1, rotation)),
    // small and upside down with its middle at the joint, so that all of it bends
    ...[-170, 180].map((rotation) => ({ ...centred, scale: 0.25, rotation })),
  ];
}
const moves = movesOf('armR').map((armR, i) => ({ armR, armL: movesOf('armL')[i] }));

test('The layer settings of an arm move its picture before the bone does', () => {
  for (const move of moves) {
    const layers = showing(bodyAndArms, move),
      rest = frame({}, layers).meshes,
      { matrices, meshes } = frame({ armR: 45, armL: 45 }, layers);
    for (const { id } of arms) {
      if (!rest[id]) continue;
      const { y: top, height } = partOf(id),
        [jx, jy] = doc.pivots[id],
        placed = layerMatrix(partOf(id), move[id]),
        text = `${id} ${JSON.stringify(move[id])}`,
        isWithBone = (place, vertex) => apart(vertex, point(matrices[id], ...point(placed, ...place))) < 1e-6;
      for (const [i, place] of rest[id].uv.entries()) {
        const [x, y] = point(placed, ...place);
        assert.ok(apart(rest[id].vertices[i], [x, y]) < 1e-6, text);
        // Whatever lies here in place of the sleeve bends as little as the sleeve does.
        if (y - jy < 70 || Math.hypot(x - jx, y - jy) > 115) continue;
        assert.ok(isWithBone(place, meshes[id].vertices[i]), `${text} bends at ${place}`);
      }
      const { end, places } = overlap(meshes[id]);
      // Some settings leave nothing that is stiff.
      if (end > top + height) continue;
      for (const { place, vertex } of places) assert.ok(isWithBone(place, vertex), text);
    }
  }
});

test('An arm bends around its joint without folding over, wherever its layer was moved', () => {
  const extreme = { shrugR: 1, shrugL: 1, pitch: -30, roll: 12, lean: 10, breath: 1 };
  let bending = 0;
  for (const move of moves)
    for (const stance of [{}, { ...extreme, yaw: -30 }, { ...extreme, yaw: 30 }])
      for (const angle of stance.yaw ? [-10, 90] : [45, 90]) {
        const { meshes } = frame({ ...stance, armR: angle, armL: angle }, showing(bodyAndArms, move));
        for (const { id } of arms) {
          if (!meshes[id]) continue;
          bending++;
          const sizes = growth(id, meshes[id], move[id].scale),
            text = `${id} ${angle} ${JSON.stringify({ ...stance, move: move[id] })}`;
          assert.ok(Math.min(...sizes) > 0.05, `${text} shrinks to ${Math.min(...sizes)}`);
          assert.ok(Math.max(...sizes) < 8, `${text} grows to ${Math.max(...sizes)}`);
        }
      }
  assert.ok(bending > 350, `${bending}`);
});

test('An arm whose layer was moved away from the shoulder turns in one piece', () => {
  for (const { id } of arms)
    for (const move of [{ x: 0, y: 150 }, { x: 0, y: 0, scale: 0.4 }]) {
      const { matrices, meshes, data } = frame({ [id]: 25 }, showing([id], { [id]: move })),
        plain = createCanvas(WIDE, HIGH).getContext('2d'),
        text = `${id} ${JSON.stringify(move)}`;
      assert.equal(meshes[id], undefined, text);
      plain.translate(-LEFT, -TOP);
      plain.transform(...matrices[id]);
      plain.transform(...layerMatrix(partOf(id), move));
      plain.drawImage(textures[id], partOf(id).x, partOf(id).y);
      const wanted = plain.getImageData(0, 0, WIDE, HIGH).data;
      assert.ok(wanted.some((value) => value), `${text} is out of sight`);
      // The soft pixels of an edge may be rounded in another way.
      assert.ok(data.every((value, i) => Math.abs(value - wanted[i]) <= 16), text);
    }
});

// An imported character may hold its arms in another way, and there may be dirt around them.
function withArms(line, addDirt = () => {}) {
  const [x, y, width, height] = [300, 420, 1140, 520],
    pictures = { ...textures };
  for (const { id, side } of arms) {
    const sheet = createCanvas(width, height),
      g = sheet.getContext('2d');
    Object.assign(g, { strokeStyle: '#c66', lineWidth: 50, lineCap: 'round', lineJoin: 'round' });
    g.translate(-x, -y);
    g.beginPath();
    // from the joint outwards
    for (const [outwards, down] of line) g.lineTo(doc.pivots[id][0] + side * outwards, doc.pivots[id][1] + down);
    g.stroke();
    addDirt(g, [x, y, width, height]);
    pictures[id] = sheet;
  }
  const parts = doc.parts.map((part) => (pictures[part.id] === textures[part.id] ? part : { ...part, x, y, width, height }));
  return { x, y, pictures, draw: createRenderer({ ...doc, parts }, pictures, createCanvas) };
}

test('An arm that does not hang down turns in one piece', () => {
  const others = {
    'a waving arm': [[-10, 5], [85, 175], [135, 40], [125, -120]],
    'an arm that is stretched out': [[-20, 5], [330, 5]],
    'an arm that is held up': [[-10, 5], [180, -170]],
    'a hand in front of the chest': [[-10, 5], [40, 150], [-170, 10]],
  };
  for (const [name, line] of Object.entries(others)) {
    const { x, y, pictures, draw } = withArms(line);
    for (const { id } of arms)
      for (const angle of [0, 45, 90]) {
        const { matrices, meshes, data } = frame({ [id]: angle }, showing([id]), { draw }),
          plain = createCanvas(WIDE, HIGH).getContext('2d'),
          text = `${name}, ${id} ${angle}`;
        assert.equal(meshes[id], undefined, text);
        plain.translate(-LEFT, -TOP);
        plain.transform(...matrices[id]);
        plain.drawImage(pictures[id], x, y);
        assertSame(data, plain.getImageData(0, 0, WIDE, HIGH).data, text);
      }
  }
  for (const line of [[[-10, -10], [10, 300]], [[-10, -10], [200, 200]], [[-10, -10], [120, 110], [40, 260]]]) {
    const { draw } = withArms(line),
      { meshes } = frame({ armR: 90, armL: 90 }, undefined, { draw });
    for (const { id } of arms) assert.ok(meshes[id], `${id} ${JSON.stringify(line)} should bend`);
  }
});

test('A little dirt far away from an arm does not keep it from bending', () => {
  const line = [[-10, -10], [10, 300]],
    dirt = {
      'one speck': (g) => g.fillRect(870, 430, 3, 3),
      'many specks': (g, [x, y, width, height]) => {
        for (let i = 0; i < 20; i++) g.fillRect(x + ((i * 197) % width), y + ((i * 121) % height), 2, 2);
      },
      'a veil that can hardly be seen': (g, sheet) => {
        g.globalAlpha = 0.02;
        g.fillRect(...sheet);
      },
    };
  const pose = { armR: 60, armL: 60 },
    clean = frame(pose, undefined, { draw: withArms(line).draw }).meshes;
  for (const [name, addDirt] of Object.entries(dirt)) {
    const { meshes } = frame(pose, undefined, { draw: withArms(line, addDirt).draw });
    for (const { id, side } of arms) {
      assert.ok(meshes[id], `${name} on ${id}`);
      for (const [outwards, down] of [[-20, -20], [-10, 20], [0, -25], [15, 0], [10, 25]]) {
        const place = [doc.pivots[id][0] + side * outwards, doc.pivots[id][1] + down],
          gap = apart(shown(meshes[id], ...place), shown(clean[id], ...place));
        assert.ok(gap < 2, `${name} moves ${id} by ${gap} at ${place}`);
      }
    }
  }
});

test('An arm lets go of the torso bit by bit while its layer is moved away', () => {
  const STEP = 2,
    AWAY = 180;
  for (const { id } of arms) {
    // the skin on top of the shoulder
    const place = [doc.pivots[id][0], 570];
    let last;
    for (let d = 0; d <= AWAY; d += STEP) {
      const { matrices, meshes } = frame({ [id]: 90 }, showing([id], { [id]: { x: 0, y: -d } })),
        here = meshes[id] ? shown(meshes[id], ...place) : point(matrices[id], place[0], place[1] - d);
      if (last) assert.ok(apart(here, last) < 8 * STEP, `${id} jumps by ${apart(here, last)} at ${d}`);
      last = here;
    }
    // Just before it lets go, all of it is already where it will be afterwards.
    const raisedBy = (d) => frame({ [id]: 90 }, showing([id], { [id]: { x: 0, y: -d } }));
    let [held, free] = [0, AWAY];
    assert.ok(raisedBy(held).meshes[id] && !raisedBy(free).meshes[id], id);
    while (free - held > 0.01) {
      const middle = (held + free) / 2;
      if (raisedBy(middle).meshes[id]) held = middle;
      else free = middle;
    }
    const { matrices, meshes } = raisedBy(held),
      gaps = meshes[id].uv.map(([x, y], i) => apart(meshes[id].vertices[i], point(matrices[id], x, y - held)));
    assert.ok(Math.max(...gaps) < 0.5, `${id} jumps by ${Math.max(...gaps)} at ${held}`);
  }
});

test('An arm looks the same, whatever settings its layer had before', () => {
  const pose = { armR: 45, armL: 45 },
    before = [{ x: 0, y: -92 }, { x: 0, y: 45 }, { x: 0, y: 0, opacity: 0.5 }];
  for (const patch of [{ x: 0, y: 0 }, { x: 0, y: -20, scale: 0.9 }, { x: 0, y: 0, opacity: 0.5 }]) {
    const layers = showing(bodyAndArms, { armR: patch, armL: patch }),
      fresh = frame(pose, layers, { draw: createRenderer(doc, textures, createCanvas) }).data.slice();
    for (const other of before) {
      frame(pose, showing(bodyAndArms, { armR: other, armL: other }));
      assertSame(frame(pose, layers).data, fresh, `${JSON.stringify(patch)} after ${JSON.stringify(other)}`);
    }
  }
});

test('A layer that is hidden takes the outline of the armpit with it', () => {
  const empty = (picture) => !picture.data.some((value) => value);
  for (const arm of arms) {
    const pose = { [arm.id]: 71 },
      torso = frame({}, showing(['body'])).data.slice();
    assertSame(frame(pose, showing(['body'])).data, torso, `${arm.id} hidden`);
    const faint = showing(['body', arm.id], { [arm.id]: { opacity: 0 } });
    assertSame(frame(pose, faint).data, torso, `${arm.id} transparent`);
    assert.ok(empty(frame(pose, showing([]))), `${arm.id} without anything`);
    // An arm on its own ends where its picture ends.
    const alone = frame(pose, showing([arm.id])),
      below = shown(frame(pose).meshes.body, arm.cut + arm.side, 652).map(Math.round);
    assert.equal(alone.at(...below)[3], 0, arm.id);
  }
});

// Another character replaces the pictures, but keeps the skeleton.
function character(replace) {
  const pictures = { ...textures };
  for (const id of bodyAndArms) {
    const { x, y, width, height } = partOf(id),
      sheet = createCanvas(width, height),
      g = sheet.getContext('2d');
    g.translate(-x, -y);
    replace(g, id, () => g.drawImage(textures[id], x, y));
    pictures[id] = sheet;
  }
  return createRenderer(doc, pictures, createCanvas);
}

// Arms that cannot be seen, because there is only a dot behind the torso. What is left are the lines at its armpits.
function withUnseenArms(paintBody, alpha = 1) {
  return character((g, id, original) => {
    if (id === 'body') return paintBody(g, original);
    const [x, y] = doc.pivots[id];
    g.globalAlpha = alpha;
    g.fillRect(x + (id === 'armR' ? 34 : -42), y - 4, 8, 8);
  });
}
const unseen = withUnseenArms((g, original) => original());

test('The line at the armpit appears only when the arm is raised', () => {
  // An arm that hangs down leans with the body.
  for (const pose of [{ lean: -10 }, { lean: 10 }, { yaw: 30 }, { yaw: -30, lean: 10 }]) {
    const torso = frame(pose, showing(['body'])).data.slice();
    assertSame(frame(pose, undefined, { draw: unseen }).data, torso, JSON.stringify(pose));
  }
  for (const arm of arms) {
    const at = (degree, opacity = 1) =>
      frame({ [arm.id]: degree }, showing(bodyAndArms, { [arm.id]: { opacity } }), { draw: unseen }).data.slice();
    const torso = at(0),
      inked = (picture) => picture.reduce((sum, value, i) => sum + (i % 4 === 3 ? value - torso[i] : 0), 0);
    assertSame(torso, frame({}, showing(['body'])).data, arm.id);
    assertSame(at(-10), torso, arm.id);
    const all = inked(at(25));
    assert.ok(all > 5000, `${arm.id} ${all}`);
    assert.ok(inked(at(3)) > 0 && inked(at(3)) < all / 2, arm.id);
    // The line is part of the arm. It fades with it.
    assert.ok(inked(at(25, 0.3)) > 0 && inked(at(25, 0.3)) < all / 2, arm.id);
  }
});

test('Without an arm at the shoulder, there is no line at the armpit either', () => {
  const pose = { armR: 71, armL: 71 },
    torso = frame({}, showing(['body'])).data.slice(),
    away = { armR: { x: 140, y: 0 }, armL: { x: -140, y: 0 } };
  for (const alpha of [0, 0.03]) {
    const draw = withUnseenArms((g, original) => original(), alpha),
      most = difference(frame(pose, undefined, { draw }).data, torso);
    assert.ok(most <= 10, `${most} with nothing but an alpha of ${alpha}`);
  }
  assertSame(frame(pose, showing(bodyAndArms, away), { draw: unseen }).data, torso, 'moved away');
});

test('The line at the armpit goes wherever the settings of the torso put it, and fades with it', () => {
  const pose = { armR: 71, armL: 71, yaw: 20, lean: -8, breath: 1 },
    small = [{}, { x: 14, y: -9 }, { x: -6, y: 4, scale: 0.9, rotation: -5 }],
    large = [{ x: 0, y: -110 }, { x: 0, y: 40, scale: 1.8 }, { x: 30, y: 0, scale: 2.1 }];
  for (const { id } of arms)
    for (const body of [...small, ...large]) {
      const strength = (opacity) => {
        const { at, meshes } = frame(pose, showing(bodyAndArms, { body: { ...body, opacity } }), { draw: unseen });
        // the middle of the line, a little to its outer side
        const [x, y] = doc.armpits[id][5],
          [u, v] = shown(meshes.body, x + (id === 'armL' ? 0.5 : -0.5), y);
        return at(Math.floor(u), Math.floor(v))[3];
      };
      assert.ok(strength(1) > 180, `${id} ${JSON.stringify(body)} ${strength(1)}`);
      assert.ok(strength(0.4) < 170, `${id} ${JSON.stringify(body)} ${strength(0.4)}`);
    }
});

test('The settings of the torso move the torso alone, and leave the arms where they are', () => {
  const pose = { armR: 45, armL: 71, yaw: 20 },
    wanted = frame(pose).meshes;
  for (const body of [{ x: 14, y: -9 }, { x: 0, y: 0, scale: 1.3, rotation: 5 }]) {
    const { meshes } = frame(pose, showing(bodyAndArms, { body }));
    assert.notDeepEqual(meshes.body.vertices, wanted.body.vertices);
    for (const { id } of arms) assert.deepEqual(meshes[id].vertices, wanted[id].vertices, `${id} ${JSON.stringify(body)}`);
  }
});

test('A character without a cut in the torso gets no line at the armpit', () => {
  const outline = (g, corners) => {
    g.beginPath();
    for (const [x, y] of corners) g.lineTo(x, y);
    g.closePath();
    g.fill();
    g.stroke();
  };
  const cutOff = [[741, 560], [1006, 560], [1006, 860], [741, 860]],
    torsos = {
      'a wide torso': (g) => outline(g, [[700, 560], [1042, 560], [1042, 860], [700, 860]]),
      'a narrow torso': (g) => outline(g, [[752, 560], [996, 560], [996, 860], [752, 860]]),
      'no dark colours': (g, original) => {
        original();
        g.globalCompositeOperation = 'source-atop';
        g.fillRect(600, 480, 560, 460);
      },
    };
  const linesOn = (paint, id) => {
    const draw = withUnseenArms((g, original) => {
        Object.assign(g, { fillStyle: '#ffe8dc', strokeStyle: '#501020', lineWidth: 3 });
        paint(g, original);
      }),
      torso = frame({}, showing(['body']), { draw }).data.slice(),
      raised = frame({ [id]: 71 }, undefined, { draw }).data;
    assert.ok(torso.some((value) => value), 'The torso is out of sight');
    return raised.some((value, i) => Math.abs(value - torso[i]) > 8);
  };
  for (const { id } of arms) {
    assert.ok(linesOn((g) => outline(g, cutOff), id), `${id} should have a line where the torso is cut off`);
    for (const [name, paint] of Object.entries(torsos)) assert.ok(!linesOn(paint, id), `${name} ${id}`);
  }
});

test('The line at the armpit takes the colour of the ink around it', () => {
  // red and blue change places
  const blue = character((g, id, original) => {
    original();
    const { width, height } = partOf(id),
      image = g.getImageData(0, 0, width, height);
    for (let i = 0; i < image.data.length; i += 4)
      [image.data[i], image.data[i + 2]] = [image.data[i + 2], image.data[i]];
    g.resetTransform();
    g.putImageData(image, 0, 0);
  });
  for (const arm of arms) {
    const pose = { [arm.id]: 71 },
      usual = frame(pose),
      [x, y] = shown(usual.meshes.body, ...doc.armpits[arm.id][6]).map(Math.floor),
      [r, , b, alpha] = usual.at(x, y),
      other = frame(pose, undefined, { draw: blue }).at(x, y);
    assert.ok(alpha > 200 && r > b + 30, `${arm.id} ${[r, b, alpha]}`);
    assert.ok(other[3] > 200 && other[2] > other[0] + 30, `${arm.id} ${other}`);
  }
});
