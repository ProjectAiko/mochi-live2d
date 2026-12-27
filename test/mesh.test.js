import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { neutral, Dynamics, readSettings } from '../src/motion.js';
import {
  poseBones,
  crownOffset,
  featureFrame,
  projectFace,
  skinTorso,
  defaults,
  weights,
  solveBones,
  layerMatrix,
  point,
  pointBefore,
} from '../src/skeleton.js';
import { area, grid, deform, follow, rasterize, createPainter, beginWebGLFrame } from '../src/mesh.js';
import { featureSurface } from '../src/head-shape.js';
const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const motion = new Dynamics().positions();
test('Rest transforms are identity and ear and arm inherit the correct bones', () => {
  const bones = poseBones(doc, neutral, motion);
  assert.equal(Object.keys(bones).length, 8);
  for (const m of Object.values(bones))
    assert.deepEqual(point(m, 701, 250), [701, 250]);
  const q = solveBones(doc.skeleton, {
    head: [Math.PI / 2],
    chest: [0, 6, -9],
  });
  assert.deepEqual(point(q.earL, 977, 270), point(q.head, 977, 270));
  assert.deepEqual(point(q.armL, 977, 270), [983, 261]);
  assert.throws(() => solveBones([...doc.skeleton].reverse(), {}));
});
test('A place that a matrix has moved goes back to where it was', () => {
  const settings = [{}, { x: 40, y: -25 }, { rotation: 100, scale: 0.25 }, { rotation: -35, scale: 2.5, x: 9, pivotX: 0.1 }];
  for (const patch of settings) {
    const matrix = layerMatrix({ x: 300, y: 420, width: 500, height: 800 }, patch);
    for (const place of [[0, 0], [741, 602], [-90, 1300]])
      pointBefore(matrix, ...point(matrix, ...place)).forEach((value, n) =>
        assert.ok(Math.abs(value - place[n]) < 1e-9, `${JSON.stringify(patch)}: ${value} instead of ${place[n]}`));
  }
});
test('Skinning weights are normalized and the waist stays planted', () => {
  for (let y = 470; y <= 930; y++) {
    const w = weights(y);
    assert.ok(w.every((v) => v >= 0 && v <= 1));
    assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 1e-8);
  }
  const p = { ...neutral, yaw: 30, roll: 12, breath: 1 },
    m = poseBones(doc, p, motion);
  assert.deepEqual(skinTorso(m, 875, 930, p), [875, 930]);
  assert.ok(skinTorso(m, 875, 600, p)[1] < 586);
});
test('No collapsed or inverted triangles in 392 extreme pose combinations', () => {
  const grids = Object.entries(doc.meshes).map(([key, s]) => [key, grid(s)]);
  assert.equal(
    grids.reduce((sum, [, g]) => sum + g.triangles.length, 0),
    844,
  );
  for (let yaw = -30; yaw <= 30; yaw += 10)
    for (let pitch = -30; pitch <= 30; pitch += 10)
      for (const roll of [-12, 12])
        for (const follow of [0, 1])
          for (const open of [0, 1]) {
            const p = { ...neutral, yaw, pitch, roll, open, breath: 1 },
              rig = { ...defaults, follow, depth: 1.25 };
            const mat = poseBones(doc, p, motion, rig);
            for (const [key, g] of grids) {
              const project = key === 'face' ? projectFace : skinTorso;
              const q = deform(g, (x, y) => project(mat, x, y, p, rig));
              for (const [i, j, k] of g.triangles) {
                const rest = area(g.uv[i], g.uv[j], g.uv[k]);
                assert.ok(
                  rest > 0 &&
                    area(q.vertices[i], q.vertices[j], q.vertices[k]) >
                      0.35 * rest,
                );
              }
            }
          }
});
test('Looking up raises the chin front to reveal the independent underside; looking down sinks the lower face', () => {
  const rows = (pitch) => {
    const p = { ...neutral, pitch, jawLift: defaults.jawLift },
      m = poseBones(doc, p, motion);
    return [416, 480, 522].map((y) => projectFace(m, 874, y, p)[1]);
  };
  const [eye0, mouth0, chin0] = rows(0);
  const ratio = (pitch) => {
    const [eye, mouth, chin] = rows(pitch);
    return {
      mouth: (mouth - eye) / (mouth0 - eye0),
      chin: (chin - mouth) / (chin0 - mouth0),
      drop: eye - eye0,
    };
  };
  // The face ends at the front edge. The jaw mesh supplies the remaining depth.
  const up = ratio(30),
    down = ratio(-30);
  assert.ok(up.chin > 0.98 && up.chin < 1.03 && up.mouth < 0.98);
  assert.ok(down.chin < 0.92 && down.mouth > 0.88 && down.drop > 25);
});
test('The nose leads the side contour and the receding eye is narrower', () => {
  for (const d of [-1, 1]) {
    const p = { ...neutral, yaw: d * 30 },
      m = poseBones(doc, p, motion);
    const dx = (x) =>
      d * (projectFace(m, 874 + d * x, 443, p)[0] - (874 + d * x));
    assert.ok(dx(0) - dx(99) > 20);
    const width = (x) =>
      projectFace(m, x + 27, 415, p)[0] - projectFace(m, x - 27, 415, p)[0];
    assert.ok(width(874 + d * 60) < width(874 - d * 60));
  }
});
test('Adjacent triangles share a continuous texture without doubled alpha', () => {
  const source = {
    width: 15,
    height: 15,
    data: new Uint8ClampedArray(15 * 15 * 4).fill(166),
  };
  const out = {
    width: 15,
    height: 15,
    data: new Uint8ClampedArray(15 * 15 * 4),
  };
  const mesh = deform(grid({ xs: [1, 6, 13], ys: [1, 6, 13] }), (x, y) =>
    x === 6 && y === 6 ? [7.7, 3.5] : [x, y],
  );
  rasterize(mesh, source, 0, 0, out, 0, 0);
  for (let y = 1; y < 13; y++)
    for (let x = 1; x < 13; x++)
      assert.equal(out.data[(15 * y + x) * 4 + 3], 166);
});
test('A place is found where the triangles of a deformed mesh show it, and beyond the edge as if they went on', () => {
  const spec = { xs: [0, 10, 30], ys: [0, 20, 30] },
    near = ([x, y], [u, v]) => assert.ok(Math.hypot(x - u, y - v) < 1e-9, `${[x, y]} instead of ${[u, v]}`);
  const bent = deform(grid(spec), (x, y) => [x + 0.02 * x * y, y - 0.01 * x * x]),
    at = follow(spec, bent.vertices);
  for (const [i, place] of bent.uv.entries()) near(at(...place), bent.vertices[i]);
  for (const [i, j, k] of bent.triangles) {
    const mix = (from) => [0, 1].map((n) => 0.5 * from[i][n] + 0.3 * from[j][n] + 0.2 * from[k][n]);
    near(at(...mix(bent.uv)), mix(bent.vertices));
  }
  const slanted = (x, y) => [3 + 2 * x - y, 5 + x + 4 * y],
    beyond = follow(spec, deform(grid(spec), slanted).vertices);
  for (const place of [[-7, 5], [45, 12], [12, -30], [40, 50], [-9, 60]]) near(beyond(...place), slanted(...place));
});
test('The settings of a layer turn and scale it around its own pivot, wherever they move it', () => {
  const layer = { x: 100, y: 50, width: 200, height: 100 },
    near = ([x, y], [u, v]) => assert.ok(Math.hypot(x - u, y - v) < 1e-9, `${[x, y]} instead of ${[u, v]}`);
  for (const patch of [undefined, {}, { x: 0, y: 0, scale: 1, rotation: 0 }]) near(point(layerMatrix(layer, patch), 7, 9), [7, 9]);
  const middle = layerMatrix(layer, { x: 10, y: -5, scale: 2, rotation: 90 });
  near(point(middle, 200, 100), [210, 95]);
  near(point(middle, 201, 100), [210, 97]);
  const corner = layerMatrix(layer, { x: 10, y: -5, scale: 0.5, rotation: 180, pivotX: 0, pivotY: 1 });
  near(point(corner, 100, 150), [110, 145]);
  near(point(corner, 104, 150), [108, 145]);
});
test('Rig overrides round trip and invalid angles are rejected', () => {
  const data = {
    format: 'mochi-project/1',
    id: doc.id,
    groups: doc.groups,
    layers: {},
    rig: { ...defaults, armR: 5 },
  };
  const read = () => readSettings(doc, JSON.stringify(data));
  assert.deepEqual(read().rig, data.rig);
  data.rig.earL = 90;
  assert.throws(read);
  delete data.rig;
  assert.equal(read().rig, undefined);
});
test('Eye and mouth anchor frames stay stable before local perspective corrections', () => {
  for (const depth of [0, 1, 1.25])
    for (let yaw = -30; yaw <= 30; yaw++) {
      const rig = { ...defaults, depth },
        p = { ...neutral, yaw, pitch: 18, roll: -12 };
      for (const [side, d] of [
        ['R', -1],
        ['L', 1],
      ]) {
        const anchor = doc.pivots[side];
        const m = featureFrame(anchor, p, rig, true);
        assert.ok(m[0] >= 0.65 && m[0] <= 1);
        if (yaw === 0 || depth === 0) assert.equal(m[0], 1);
        // The near eye narrows only slightly, the far eye to about 74-78% of
        // its iris width once the local wrap is added.
        if (d * yaw < 0) assert.ok(m[0] >= 0.9);
        if (d * yaw === 30 && depth === 1)
          assert.ok(Math.abs(m[0] - 0.805) < 1e-8);
        if (d * yaw === -30 && depth === 1)
          assert.ok(Math.abs(m[0] - 0.945) < 1e-8);
        assert.deepEqual(m.slice(1, 4), [0, 0, 1]);
        const bones = poseBones(doc, p, motion, rig);
        const world = point(bones.head, ...point(m, ...anchor));
        const surface = projectFace(bones, ...anchor, p, rig);
        assert.ok(
          Math.hypot(world[0] - surface[0], world[1] - surface[1]) < 1e-8,
        );
      }
      const mouth = featureFrame(doc.pivots.mouth, p, rig);
      assert.equal(point(mouth, 852, 480)[1], point(mouth, 896, 480)[1]);
      assert.ok(mouth[0] > 0.95);
    }
});
test('Ear roots stay on the crown under combined motion, manual edits and spring extremes', () => {
  for (const yaw of [-30, 0, 30])
    for (const pitch of [-30, 30])
      for (const roll of [-12, 12])
        for (const bend of [-95, 95]) {
          const p = { ...neutral, yaw, pitch, roll, breath: 0.7, wink: 0.8 };
          const rig = { ...defaults, earR: -14, earL: 14 };
          const bones = poseBones(
            doc,
            p,
            { ...motion, ears: [0, 0, 0, bend] },
            rig,
          );
          const [dx, dy] = crownOffset(p, rig);
          for (const id of ['earL', 'earR']) {
            const [x, y] = doc.pivots[id];
            const a = point(bones.head, x + dx, y + dy),
              b = point(bones[id], x, y);
            assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8);
          }
        }
});
test('Both ear tips follow yaw even with physics disabled, and a normal blink does not kick them sideways', () => {
  for (const sign of [-1, 1]) {
    const p = { ...neutral, yaw: sign * 30 };
    const bones = poseBones(doc, p, motion);
    for (const { id, start, tip } of doc.skeleton.filter((b) =>
      b.id.startsWith('ear'),
    )) {
      for (const anchor of [start, tip])
        assert.ok(sign * (point(bones[id], ...anchor)[0] - anchor[0]) > 20);
    }
  }
  const dyn = new Dynamics();
  for (let i = 0; i < 45; i++) {
    const p = { ...neutral, blink: Math.sin((i / 44) * Math.PI) ** 2 };
    assert.equal(dyn.step(p, doc.groups, 1 / 60).ears[3], 0);
  }
});

import {
  turns,
  tourDuration,
  tourAngles,
  turnWeights,
  blendVertices,
  faceKeyforms,
  localFace,
} from '../src/turns.js';
test('Nine independent mesh keys match the labelled grid and the animated tour reaches each one', () => {
  const g = grid(doc.meshes.face);
  const forms = faceKeyforms(g.uv);
  const reached = new Set();
  for (let i = 0; i <= tourDuration; i++) {
    const { yaw, pitch } = tourAngles(i);
    reached.add(yaw + ',' + pitch);
  }
  assert.equal(turns.length, 9);
  assert.equal(reached.size, 9);
  for (const [i, { yaw, pitch }] of turns.entries()) {
    assert.equal(yaw, ((i % 3) - 1) * 30);
    assert.equal(pitch, (1 - Math.floor(i / 3)) * 30);
    assert.ok(reached.has(yaw + ',' + pitch));
    assert.ok(turnWeights(yaw, pitch).every((w, j) => w === (i === j ? 1 : 0)));
  }
  assert.equal(new Set(forms.map((f) => JSON.stringify(f))).size, 9);
  const v = blendVertices(g.uv, forms, neutral, 1);
  assert.deepEqual(v, g.uv);
});
test('Sub-frame vertex interpolation follows landmark projection, including combined diagonal poses', () => {
  const g = grid(doc.meshes.face),
    forms = faceKeyforms(g.uv);
  for (const yaw of [-30, -24.5, -9, 0, 13, 29.5, 30])
    for (const pitch of [-30, -20, 0, 11.4, 28, 30]) {
      const p = { ...neutral, yaw, pitch, open: 0.8 };
      const v = blendVertices(g.uv, forms, p, 1.25);
      for (const [i, [x, y]] of g.uv.entries()) {
        const q = localFace(x, y, p, 1.25);
        assert.ok(Math.hypot(v[i][0] - q[0], v[i][1] - q[1]) < 1e-7);
      }
      for (const [i, j, k] of g.triangles)
        assert.ok(area(v[i], v[j], v[k]) > 0);
    }
});
test('Up and down change eye level and chin height while diagonal keys alter the eye line', () => {
  const locate = (yaw, pitch, x, y) =>
    localFace(x, y, { ...neutral, yaw, pitch }, 1);
  assert.ok(locate(0, 30, 934, 415)[1] < 390);
  assert.ok(locate(0, -30, 934, 415)[1] > 440);
  assert.ok(locate(0, 30, 874, 522)[1] < 505);
  assert.ok(locate(0, -30, 874, 522)[1] > 530);
  for (const d of [-1, 1]) {
    const slope = (p) =>
      locate(30 * d, p, 934, 415)[1] - locate(30 * d, p, 811, 415)[1];
    assert.ok(slope(30) * d > 12);
    assert.ok(slope(-30) * d < -5);
  }
});
test('Cheeks widen on the near side and the chin moves between the jaw hinge and nose', () => {
  for (const yaw of [-30, 30]) {
    const d = Math.sign(yaw),
      p = { ...neutral, yaw };
    const dx = (x, y) => d * (localFace(x, y, p, 1)[0] - x);
    const chin = dx(874, 522);
    assert.ok(chin > dx(874 - 80 * d, 465) + 13);
    // The chin follows the lips but stays behind the nose.
    assert.ok(chin < dx(874, 444) - 5);
    assert.ok(chin <= dx(874, 482));
    const span = (s) =>
      Math.abs(
        localFace(874 + s * 80, 465, p, 1)[0] - localFace(874, 465, p, 1)[0],
      );
    assert.ok(span(-d) > span(d) + 25);
  }
});
test('Turning keeps the face width and rounds the near jaw into the chin', () => {
  // Bind contour of the painted face at the cheekbone and jaw rows.
  const cheekRow = [781, 963, 440];
  for (const yaw of [-30, 30]) {
    const d = Math.sign(yaw),
      p = { ...neutral, yaw };
    const at = (x, y) => localFace(x, y, p, 1)[0];
    const front = cheekRow[1] - cheekRow[0];
    const turned = at(cheekRow[1], 440) - at(cheekRow[0], 440);
    assert.ok(turned > front * 0.97);
    // The near jaw angle trails the chin, so the contour stays curved.
    const nearJaw = d * (at(874 - 50 * d, 500) - (874 - 50 * d));
    const chin = d * (at(874, 522) - 874);
    assert.ok(chin - nearJaw > 8);
    // Below the far cheek's fade line the near cheek still widens, and
    // the jaw angle does not follow the chin across.
    const near = (dx, y) => d * (at(874 - dx * d, y) - (874 - dx * d));
    assert.ok(near(60, 535) < 26);
    assert.ok(near(82, 500) < 15);
  }
});
test('At 30 degrees the far eye and far half of the smile are foreshortened', () => {
  const width = (f, a, b, y) => f(b, y)[0] - f(a, y)[0];
  for (const yaw of [-30, 30]) {
    const p = { ...neutral, yaw };
    const eyes = {
      R: featureSurface('eyeR', doc.pivots.R, p, defaults),
      L: featureSurface('eyeL', doc.pivots.L, p, defaults),
    };
    const irisR = width(eyes.R, 790, 840, 420) / 50;
    const irisL = width(eyes.L, 906, 956, 418) / 50;
    const [far, near] = yaw > 0 ? [irisL, irisR] : [irisR, irisL];
    assert.ok(far > 0.7 && far < 0.82);
    assert.ok(near > 0.9 && near < 1);
    // The smile's lowest point slides to the far side.
    const [cx, cy] = doc.pivots.mouth;
    const m = featureSurface('mouth', doc.pivots.mouth, p, defaults);
    const left = m(cx, cy)[0] - m(849, cy)[0];
    const right = m(901, cy)[0] - m(cx, cy)[0];
    const [farHalf, nearHalf] =
      yaw > 0 ? [right / 27, left / 25] : [left / 25, right / 27];
    assert.ok(farHalf < 0.85 && nearHalf > 0.85);
  }
});
test('Both shoulder joints stay on the torso through turns and breathing', () => {
  for (const yaw of [-30, 0, 30]) {
    for (const breath of [0, 1]) {
      const p = { ...neutral, yaw, breath };
      const rig = { ...defaults, armR: -6, armL: 6 };
      const m = poseBones(doc, p, motion, rig);
      for (const id of ['armR', 'armL']) {
        const [x, y] = doc.pivots[id];
        const [u, v] = point(m[id], x, y);
        const [tx, ty] = skinTorso(m, x, y, p, rig);
        assert.ok(Math.hypot(tx - u, ty - v) < 1e-6);
      }
    }
  }
});
test('The upper body follows a turn only a little and the far shoulder narrows', () => {
  for (const yaw of [-30, 30]) {
    const d = Math.sign(yaw),
      p = { ...neutral, yaw },
      m = poseBones(doc, p, motion);
    const rest = poseBones(doc, neutral, motion);
    const move = (x, y) =>
      skinTorso(m, x, y, p)[0] - skinTorso(rest, x, y, neutral)[0];
    // Collar centre follows the head, but stays well under the face shift.
    const collar = d * move(875, 600);
    assert.ok(collar > 8 && collar < 22);
    const width = (s) =>
      Math.abs(
        skinTorso(m, 875 + s * 140, 600, p)[0] - skinTorso(m, 875, 600, p)[0],
      );
    assert.ok(width(d) < width(-d));
  }
});
test('Settings saved before rear parallax and face shading retain all earlier controls', () => {
  const { rear, shade, ...legacy } = {
    ...defaults,
    depth: 0.77,
    follow: 0.32,
    earL: -3,
  };
  const data = {
    format: 'mochi-project/1',
    id: doc.id,
    layers: {},
    groups: doc.groups,
    rig: legacy,
  };
  const read = () => readSettings(doc, JSON.stringify(data)).rig;
  assert.deepEqual(read(), { ...legacy, rear, shade });
  data.rig.rear = 1.3;
  assert.throws(read);
  data.rig.rear = 1;
  data.rig.shade = null;
  assert.throws(read);
});

test('Mochi XY trial preserves clearance below the lips and limits diagonal tilt', () => {
  for (let yaw = -30; yaw <= 30; yaw += 2) {
    for (let pitch = -30; pitch <= 30; pitch += 2) {
      const p = { ...neutral, yaw, pitch };
      const [x, y] = doc.pivots.mouth;
      const lip = featureSurface('mouth', [x, y], p, defaults)(x, y);
      const chin = localFace(874, 522, p, 1);
      const eyeY = (side) => {
        const a = doc.pivots[side];
        return featureSurface('eye' + side, a, p, defaults)(...a)[1];
      };
      assert.ok(chin[1] - lip[1] > 28 && chin[1] - lip[1] < 56);
      assert.ok(Math.abs(eyeY('R') - eyeY('L')) < 18);
    }
  }
});

test('createPainter uses shared WebGL2 backend when available and caches static textures', () => {
  const calls = { draws: 0, texImage2D: 0, texSubImage2D: 0, contexts: 0 };
  const viewports = [], scissors = [], copies = [];
  let clears = 0;
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    ELEMENT_ARRAY_BUFFER: 6,
    FLOAT: 7,
    BLEND: 8,
    DEPTH_TEST: 9,
    CULL_FACE: 10,
    BACK: 11,
    CW: 12,
    SCISSOR_TEST: 13,
    UNPACK_FLIP_Y_WEBGL: 14,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 15,
    MAX_TEXTURE_SIZE: 16,
    TEXTURE0: 17,
    TEXTURE_2D: 18,
    TEXTURE_MIN_FILTER: 19,
    TEXTURE_MAG_FILTER: 20,
    TEXTURE_WRAP_S: 21,
    TEXTURE_WRAP_T: 22,
    LINEAR: 23,
    CLAMP_TO_EDGE: 24,
    RGBA: 25,
    UNSIGNED_BYTE: 26,
    DYNAMIC_DRAW: 27,
    COLOR_BUFFER_BIT: 28,
    TRIANGLES: 29,
    UNSIGNED_INT: 30,
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    deleteShader() {},
    createProgram: () => ({}),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    deleteProgram() {},
    createVertexArray: () => ({}),
    bindVertexArray() {},
    createBuffer: () => ({}),
    bindBuffer() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    useProgram() {},
    getUniformLocation: (_, name) => name,
    uniform1i() {},
    uniform2f() {},
    uniform4f() {},
    disable() {},
    enable() {},
    cullFace() {},
    frontFace() {},
    clearColor() {},
    pixelStorei() {},
    getParameter: () => 4096,
    isContextLost: () => false,
    createTexture: () => ({}),
    activeTexture() {},
    bindTexture() {},
    texParameteri() {},
    texImage2D() {
      calls.texImage2D++;
    },
    texSubImage2D() {
      calls.texSubImage2D++;
    },
    bufferData() {},
    bufferSubData() {},
    viewport(...rect) { viewports.push(rect); },
    scissor(...rect) { scissors.push(rect); },
    clear() { clears++; },
    drawElements() {
      calls.draws++;
    },
  };
  const makeCanvas = (width, height) => ({
    width,
    height,
    getContext(kind) {
      if (kind === 'webgl2') {
        calls.contexts++;
        return gl;
      }
      return {
        clearRect() {},
        drawImage(...args) { copies.push(args); },
        save() {},
        translate() {},
        restore() {},
        createImageData: (w, h) => ({
          width: w,
          height: h,
          data: new Uint8ClampedArray(w * h * 4),
        }),
        putImageData() {},
      };
    },
  });
  const drawn = [];
  const target = {
    canvas: { width: 200, height: 200 },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    drawImage(...args) {
      drawn.push(args);
    },
  };
  const mesh = deform(grid({ xs: [0, 10], ys: [0, 10] }), (x, y) => [x, y]);
  const staticSrc = {
    width: 10,
    height: 10,
    data: new Uint8ClampedArray(10 * 10 * 4).fill(200),
  };
  const p1 = createPainter(makeCanvas);
  const p2 = createPainter(makeCanvas);
  assert.equal(beginWebGLFrame(makeCanvas), true);
  p1(target, mesh, staticSrc, 0, 0);
  p1(target, mesh, staticSrc, 0, 0);
  const dynCanvas = { width: 10, height: 10, getContext: () => ({}) };
  p2(target, mesh, dynCanvas, 0, 0);
  p2(target, mesh, dynCanvas, 0, 0);
  assert.equal(calls.contexts, 1);
  assert.equal(calls.draws, 4);
  assert.equal(calls.texImage2D, 2);
  assert.equal(calls.texSubImage2D, 1);
  assert.equal(drawn.length, 4);
  assert.equal(clears, 1);
  const atlas = drawn[0][0];
  for (const [i, [source, x, y, w, h]] of drawn.entries()) {
    assert.equal(source, atlas);
    assert.ok(x > 0 && y > 0 && x + w < atlas.width && y + h < atlas.height);
    assert.deepEqual(viewports[i], [x, atlas.height - y - h, w, h]);
    if (i) assert.ok(x >= drawn[i - 1][1] + w + 2);
  }
  // A real torso exceeds 256px. Force a row change and exercise the
  // intermediate copy used when drawing a shadow on top of the face.
  const wide = deform(grid({ xs: [0, atlas.width - 4], ys: [0, 420] }), (x, y) => [x, y]);
  p1(target, wide, staticSrc, 0, 0, () => {});
  const [source, x, y, w, h] = copies[0];
  assert.equal(source, atlas);
  assert.ok(y >= drawn[0][2] + 12);
  assert.deepEqual(viewports.at(-1), [x, atlas.height - y - h, w, h]);
  assert.deepEqual(scissors, viewports);
  beginWebGLFrame(makeCanvas);
  p1(target, mesh, staticSrc, 0, 0);
  assert.deepEqual(viewports.at(-1), viewports[0]);
  assert.equal(clears, 2);
  assert.equal(calls.texImage2D, 2);

  // A character that is too large for the atlas gets a larger one with its next picture, and keeps it.
  const large = deform(grid({ xs: [0, atlas.width + 40], ys: [0, 90] }), (x, y) => [x, y]), before = atlas.width;
  p1(target, large, staticSrc, 0, 0);
  assert.notEqual(drawn.at(-1)[0], atlas);
  assert.equal(atlas.width, before, 'the pictures of this frame are still needed');
  for (let i = 0; i < 2; i++) {
    beginWebGLFrame(makeCanvas);
    p1(target, large, staticSrc, 0, 0);
    assert.equal(drawn.at(-1)[0], atlas);
    assert.deepEqual([atlas.width, atlas.height], [2 * before, 2 * before]);
  }

  gl.isContextLost = () => true;
  assert.equal(beginWebGLFrame(makeCanvas), false);
  p1(target, mesh, staticSrc, 0, 0);
  assert.notEqual(drawn.at(-1)[0], atlas);
  assert.equal(beginWebGLFrame(() => ({ getContext: () => null })), false);
});
