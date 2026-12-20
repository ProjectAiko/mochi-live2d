import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Dynamics, neutral, LIFT_GROUPS, LIFT_LIMIT } from '../src/motion.js';
import { blendTurn, sweepDuration, sweepYaw } from '../src/turns.js';
import { createRenderer } from '../src/render.js';
import { defaults, poseBones, point } from '../src/skeleton.js';
import { featureSurface, hairSurface } from '../src/head-shape.js';
import { longHair } from '../src/long-hair.js';
import { area } from '../src/mesh.js';
import { crownReveal } from '../src/skull.js';
const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const still = new Dynamics().positions();
const textures = Object.fromEntries(
  await Promise.all(doc.parts.map(async (p) => [p.id, await loadImage(p.url)])),
);
const render = createRenderer(doc, textures, createCanvas);
const c = createCanvas(560, 640).getContext('2d');
c.translate(280 - 874, 0);
function frame(p, layers = {}, motion = still, rig = defaults) {
  c.clearRect(594, 0, 560, 640);
  return render(c, { ...neutral, ...p }, motion, layers, rig).meshes;
}
const pixels = () => c.getImageData(0, 0, 560, 640).data;
test('Every part renders in isolation, including masked and expression layers', () => {
  const ctx = createCanvas(doc.w / 2, doc.h / 2).getContext('2d');
  ctx.scale(0.5, 0.5);
  const layers = Object.fromEntries(
    doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: false }]),
  );
  for (const { id, x, y, width, height } of doc.parts) {
    ctx.clearRect(0, 0, doc.w, doc.h);
    layers[id].visible = true;
    render(ctx, neutral, still, layers);
    const image = ctx.getImageData(x / 2, y / 2, width / 2, height / 2);
    assert.ok(
      image.data.some((v, i) => i % 4 === 3 && v > 0),
      id,
    );
    layers[id].visible = false;
  }
  layers.irisR.visible = true;
  layers.shadow.visible = true;
  frame({}, layers);
  assert.ok(
    !pixels().some((v) => v),
    'normal composition still requires masks',
  );
});
test('Lateral sweep is continuous, hits both extremes, and returns to neutral', () => {
  assert.deepEqual(
    [0, 1.5, 3, 4.5, 6].map((t) => Math.round(sweepYaw(t)) + 0),
    [0, -30, 0, 30, 0],
  );
  for (let i = 1; i <= sweepDuration * 60; i++)
    assert.ok(Math.abs(sweepYaw(i / 60) - sweepYaw((i - 1) / 60)) < 0.7);
});
test('Turning foreshortens the far temple, keeps the part aligned and binds the shadow to moving hair', () => {
  for (const yaw of [-30, 30]) {
    const p = { ...neutral, yaw },
      key = blendTurn(yaw, 0);
    const h = hairSurface(p, defaults, key, still);
    const h2 = hairSurface(p, defaults, key, {
      ...still,
      bangs: [0, 5, 9, 14],
    });
    const d = Math.sign(yaw);
    const width = (t) =>
      Math.abs(h.bangs(867 + t * 119, 308)[0] - h.bangs(867, 308)[0]);
    assert.ok(width(d) < width(-d));
    const back = longHair(p, defaults, key, still, h).back;
    for (const y of [212, 218, 224, 230]) {
      for (const x of [855, 861, 867, 873, 879]) {
        const [a, b] = back(x, y);
        const [u, v] = h.bangs(x, y);
        assert.ok(Math.hypot(a - u, b - v) < 0.5);
      }
    }
    assert.deepEqual(h.bangs(867, 217), h2.bangs(867, 217));
    const bangsShift = h2.bangs(880, 411)[0] - h.bangs(880, 411)[0];
    const shadowShift = h2.shadow(880, 411)[0] - h.shadow(880, 411)[0];
    assert.ok(bangsShift > 7);
    assert.ok(shadowShift > 6 && shadowShift <= bangsShift);
  }
});
test('The painted shadow follows manual fringe edits and keeps its own relative offset', () => {
  const pose = { yaw: -30, pitch: 10 };
  const base = frame(pose);
  const moved = frame(pose, {
    bangs: { x: 8, y: -5 },
    shadow: { x: -2, y: 1 },
  });
  for (const [key, dx, dy] of [
    ['bangs', 8, -5],
    ['shadow', 6, -4],
  ]) {
    const [x, y] = base[key].vertices[0];
    const [u, v] = moved[key].vertices[0];
    assert.ok(Math.hypot(u - x - dx, v - y - dy) < 1e-6);
  }
  assert.equal(frame(pose, { bangs: { visible: false } }).shadow, undefined);
});
test('The far outer eyelid wraps in, and nose and lips have curved asymmetric profiles', () => {
  for (const yaw of [-30, 30]) {
    const p = { ...neutral, yaw },
      d = Math.sign(yaw);
    const [side, other] = d > 0 ? ['L', 'R'] : ['R', 'L'];
    const [x, y] = doc.pivots[side];
    const eye = featureSurface('eye' + side, [x, y], p, defaults);
    const sideWidth = (s) => Math.abs(eye(x + d * s * 37, y)[0] - eye(x, y)[0]);
    assert.ok(sideWidth(1) < sideWidth(-1));
    const [a, b] = doc.pivots[other];
    const near = featureSurface('eye' + other, [a, b], p, defaults);
    assert.ok(
      Math.abs(near(a - 37, b)[0] - near(a + 37, b)[0]) >
        sideWidth(1) + sideWidth(-1),
    );
    const nose = featureSurface('nose', doc.pivots.nose, p, defaults);
    assert.ok(
      d * (nose(871, 445)[0] - (nose(871, 437)[0] + nose(871, 453)[0]) / 2) > 2,
    );
    const mouth = featureSurface('mouth', doc.pivots.mouth, p, defaults);
    const left = mouth(853, 480),
      right = mouth(895, 480);
    assert.ok(d * (2 * mouth(874, 480)[0] - left[0] - right[0]) > 2);
    assert.ok(d * (right[1] - left[1]) > 1);
  }
});
test('Iris and inner mouth remain clipped during turns, partial blinks and speech', () => {
  for (const yaw of [-30, 30]) {
    const pose = { yaw, blink: 0.42, open: 0.84, gaze: 1, pitch: -15 };
    const result = frame(pose);
    const sample = pixels();
    // Moving the masked parts well outside the bases should match hiding them.
    const names = ['irisR', 'irisL', 'glintR', 'glintL', 'teeth', 'tongue'];
    const variants = (change) =>
      Object.fromEntries(names.map((id) => [id, change]));
    frame(pose, variants({ visible: false }));
    const hidden = pixels();
    assert.ok(sample.some((v, i) => Math.abs(v - hidden[i]) > 50));
    frame(pose, variants({ x: 142, y: 0, visible: true }));
    assert.ok(pixels().every((v, i) => Math.abs(v - hidden[i]) <= 1));
    assert.ok(result.eyeR && result.eyeL && result.mouth);
  }
});
test('All rendered surfaces including the lifted jaw keep winding in diagonal speech and hair motion', () => {
  for (const yaw of [-30, -15, 0, 15, 30])
    for (const pitch of [-30, 0, 30])
      for (const wind of [-95, 95]) {
        const curve = [0, wind, -wind, wind];
        const meshes = frame(
          { yaw, pitch, roll: 12, blink: 0.34, open: 1, wind: 2 },
          {},
          {
            ...still,
            back: curve,
            bangs: curve,
            sideL: curve,
            sideR: curve,
            lift: Object.fromEntries(
              LIFT_GROUPS.map((k) => [
                k,
                curve.map((v) => Math.sign(v) * LIFT_LIMIT),
              ]),
            ),
          },
          { ...defaults, depth: 1.25, rear: 1.25 },
        );
        assert.equal(Object.keys(meshes).length, pitch > 0 ? 16 : 15);
        for (const [id, { uv, vertices: v, triangles }] of Object.entries(
          meshes,
        )) {
          for (const [i, j, k] of triangles)
            assert.ok(
              // The jaw UVs span a 768 × 160 texture for a 156 × 6–16 strip.
              area(v[i], v[j], v[k]) > (id === 'jaw' ? 0.001 : 0.15) * area(uv[i], uv[j], uv[k]),
              [id, yaw, pitch, i, j, k].join(' '),
            );
        }
      }
});
test('Rear hair wraps opposite the chin while roots stay joined to the moving side locks', () => {
  for (const yaw of [-30, 30])
    for (const pitch of [-30, 0, 30]) {
      const d = Math.sign(yaw),
        pose = { ...neutral, yaw, pitch };
      const key = blendTurn(yaw, pitch);
      const motion = {
        ...still,
        sideR: [0, 18, 30, -20],
        sideL: [0, -13, 17, 22],
      };
      const cap = hairSurface(pose, defaults, key, motion);
      const hair = longHair(pose, defaults, key, motion, cap);
      const root = d * (hair.back(867, 193)[0] - 867);
      const front = d * (cap.bangs(867, 228)[0] - 867);
      assert.ok(root > 10 && front > 18 && front - root > 8);
      assert.ok(d * (hair.back(867, 595)[0] - 867) < -20);
      const wind = longHair(
        pose,
        defaults,
        key,
        { ...motion, back: [0, 12, 27, 48] },
        cap,
      );
      assert.deepEqual(wind.back(820, 245), hair.back(820, 245));
      assert.ok(wind.back(820, 1090)[0] - hair.back(820, 1090)[0] > 40);
      for (const [s, x] of [
        ['R', 762],
        ['L', 980],
      ]) {
        const [u, v] = hair['mid' + s](x, 490);
        const [a, b] = cap['side' + s](x, 490);
        assert.ok(Math.abs(u - a) < 0.1 && v <= b && b - v <= 14.01);
      }
    }
});
test('Gravity keeps rear tips and front locks closer to the shoulders when rolling', () => {
  for (const roll of [-12, 12]) {
    const pose = { ...neutral, roll };
    const key = blendTurn(0, 0);
    const cap = hairSurface(pose, defaults, key, still);
    const hair = longHair(pose, defaults, key, still, cap);
    assert.deepEqual(hair.back(874, 240), [874, 240]);
    assert.ok(Math.sign(roll) * (hair.back(874, 1070)[0] - 874) > 80);
    assert.ok(Math.sign(roll) * (hair.midL(998, 799)[0] - 998) > 40);
  }
});
test('Dynamic shading preserves the neutral skin and cannot spill outside the face', () => {
  const layer = Object.fromEntries(
    doc.parts
      .filter((p) => p.id !== 'face')
      .map((p) => [p.id, { visible: false }]),
  );
  const paint = (yaw, shade) => {
    frame({ yaw }, layer, still, { ...defaults, shade });
    return pixels();
  };
  assert.deepEqual(paint(0, 1), paint(0, 0));
  for (const yaw of [-30, 30]) {
    const lit = paint(yaw, 1),
      flat = paint(yaw, 0);
    let changed = 0;
    for (let i = 0; i < lit.length; i += 4) {
      assert.equal(lit[i + 3], flat[i + 3]);
      if (Math.abs(lit[i + 1] - flat[i + 1]) > 6) changed++;
    }
    assert.ok(changed > 1000);
  }
});
test('Long-hair visibility and the face camera crop agree with a full-size render', () => {
  const pose = { ...neutral, yaw: 30, pitch: -18, roll: 9 };
  const full = createCanvas(doc.w, doc.h).getContext('2d');
  const layers = Object.fromEntries(
    doc.parts
      .filter((p) => p.id !== 'back')
      .map((p) => [p.id, { visible: false }]),
  );
  render(full, pose, still, layers);
  const crop = full.getImageData(594, 0, 560, 640).data;
  const shown = frame(pose, layers);
  assert.ok(shown.back && !shown.midR && !shown.midL);
  assert.ok(crop.some((v) => v > 220));
  assert.ok(pixels().every((v, i) => Math.abs(v - crop[i]) <= 1));
  const hidden = frame(pose, { back: { visible: false } });
  assert.ok(!hidden.back && hidden.midR && hidden.midL);
});
test('Chin shadow follows the turn while preserving the neckline and neutral colours', () => {
  const layers = Object.fromEntries(
    doc.parts
      .filter((p) => !['neck', 'body', 'face'].includes(p.id))
      .map((p) => [p.id, { visible: false }]),
  );
  const sample = (yaw, shade) => {
    frame({ yaw }, layers, still, { ...defaults, shade });
    return c.getImageData(210, 525, 140, 44).data;
  };
  assert.deepEqual(sample(0, 0), sample(0, 1));
  for (const yaw of [-30, 30]) {
    const before = sample(yaw, 0),
      after = sample(yaw, 1);
    let changed = 0;
    for (let i = 0; i < before.length; i += 4) {
      assert.ok(Math.abs(before[i + 3] - after[i + 3]) <= 1);
      if (Math.abs(before[i + 1] - after[i + 1]) > 4) changed++;
    }
    assert.ok(changed > 250);
  }
});

test('Rendered part slopes with yaw, shortens on looking up and survives hair motion', () => {
  const vertex = (mesh, y) => {
    const index = mesh.uv.findIndex(([u, v]) => u === 867 && v === y);
    assert.ok(index >= 0);
    return mesh.vertices[index];
  };
  for (const pitch of [-30, 0, 30]) {
    let previous = -Infinity;
    for (const yaw of [-30, -15, 0, 15, 30]) {
      const { back, bangs } = frame(
        { yaw, pitch },
        {},
        { ...still, back: [0, 10, 30, 40], bangs: [0, -10, 35, 40] },
      );
      const [x, y] = vertex(back, 194),
        [u, v] = vertex(bangs, 230);
      for (const row of [212, 218, 224, 230]) {
        const [a, b] = vertex(back, row);
        const [c, d] = vertex(bangs, row);
        assert.ok(Math.hypot(a - c, b - d) < 8);
      }
      const angle = (Math.atan2(u - x, v - y) * 180) / Math.PI;
      assert.ok(angle > previous + 5);
      assert.ok(Math.abs(angle - yaw) < 20);
      if (!yaw) assert.ok(Math.abs(angle) < 1e-6);
      if (pitch === 30) assert.ok(v - y < 32);
      if (pitch === -30) assert.ok(v - y > 39);
      previous = angle;
    }
  }
});
test('Looking up drops the rear hair behind the fringe; looking down reveals the crown', () => {
  const at = (pitch) => {
    const pose = { ...neutral, pitch },
      key = blendTurn(0, pitch);
    const cap = hairSurface(pose, defaults, key, still);
    const { back } = longHair(pose, defaults, key, still, cap);
    return { back, bangs: cap.bangs, pose };
  };
  const rest = at(0);
  for (const pitch of [-30, 30]) {
    const d = Math.sign(pitch),
      now = at(pitch);
    const dy = (f0, f1, x, y) => f1(x, y)[1] - f0(x, y)[1];
    const fringe = dy(rest.bangs, now.bangs, 868, 215);
    // The rear sheet lies behind the skull, so it moves against the fringe.
    // The shared crown lift fades with height and is checked separately.
    for (const [x, y] of [
      [760, 230],
      [975, 230],
      [700, 330],
      [1040, 330],
    ])
      assert.ok(
        d *
          (dy(rest.back, now.back, x, y) -
            fringe +
            crownReveal(now.pose, y) -
            crownReveal(now.pose, 215)) >
          12,
      );
  }
});
test('Looking down shows more crown above the eyes and lifts the ears', () => {
  const measure = (pitch) => {
    const p = { ...neutral, pitch },
      m = poseBones(doc, p, still, defaults),
      key = blendTurn(0, pitch);
    const cap = hairSurface(p, defaults, key, still);
    const { back } = longHair(p, defaults, key, still, cap);
    const eyeR = featureSurface('eyeR', doc.pivots.R, p, defaults);
    return {
      top: point(m.head, ...back(867, 186))[1],
      eye: point(m.head, ...eyeR(...doc.pivots.R))[1],
      ear: point(m.earR, 754, 90)[1],
    };
  };
  const front = measure(0),
    down = measure(-30);
  // Crown-to-eye distance grows modestly without stretching the bangs or detaching the rear hair.
  assert.ok((down.eye - down.top) / (front.eye - front.top) > 1.08);
  // The ears sit on the skull, so they drop less than the eyes.
  assert.ok(down.eye - front.eye - (down.ear - front.ear) > 8);
});
test('Back locks rotate across the shoulders without wind or head roll', () => {
  for (const yaw of [-30, 30]) {
    const pose = { ...neutral, yaw },
      key = blendTurn(yaw, 0);
    const cap = hairSurface(pose, defaults, key, still);
    const { back } = longHair(pose, defaults, key, still, cap);
    const d = Math.sign(yaw);
    const [lx, ly] = back(680, 585),
      [rx, ry] = back(1054, 585);
    // The sheet tilts only slightly, so long hair still hangs down.
    const tilt = d * (ry - ly);
    assert.ok(tilt > 1 && tilt < 20);
    assert.ok(d * ((lx + rx) / 2 - 867) < -18);
    const [top] = back(867, 225),
      [under] = back(867, 415);
    assert.ok(d * (top - under) > 20);
  }
});

test('The fringe leaves a thin rear contour on upward turns without losing the long hair', () => {
  function exposed(yaw, pitch, crownCover) {
    const rig = { ...defaults, crownCover };
    frame({ yaw, pitch }, {}, still, rig);
    const shown = pixels();
    frame({ yaw, pitch }, { back: { visible: false } }, still, rig);
    const hidden = pixels();
    let crown = 0,
      tails = 0;
    for (let y = 142; y < 635; y++) {
      for (let x = 0; x < 560; x++) {
        const k = 4 * (y * 560 + x);
        if (Math.abs(shown[k + 3] - hidden[k + 3]) < 60) continue;
        if (y < 237 && Math.abs(x - 280 - 0.55 * yaw) < 26) crown++;
        if (y > 445) tails++;
      }
    }
    return { crown, tails };
  }
  for (const yaw of [-30, 0, 30]) {
    const before = exposed(yaw, 30, 0);
    const after = exposed(yaw, 30, 1);
    assert.ok(before.crown > 300);
    assert.ok(after.crown < before.crown * 0.21);
    let previous = exposed(yaw, 0, 1).crown;
    for (const pitch of [5, 10, 15, 20, 25, 30]) {
      const current = exposed(yaw, pitch, 1).crown;
      assert.ok(current <= previous);
      previous = current;
    }
    assert.ok(after.tails > 500);
    assert.equal(after.tails, before.tails);
  }
  for (const pitch of [-30, 0])
    assert.deepEqual(exposed(0, pitch, 1), exposed(0, pitch, 0));
});

test('No daylight between the near ear and side hair on diagonal lifts', () => {
  for (const yaw of [-30, -25, 25, 30]) {
    for (const pitch of [10, 15, 18, 20, 25, 30]) {
      frame({ yaw, pitch });
      const p = pixels();
      for (let y = 215; y < 275; y++) {
        let ear = null;
        // Scan inward from the outside of the ear to the hairline.
        for (let i = 65; i < 250; i++) {
          const x = yaw < 0 ? 560 - i : i;
          const alpha = p[4 * (560 * y + x) + 3];
          if (alpha > 240 && ear === null) ear = i;
          if (ear !== null && i > 140 && i > ear + 5 && alpha < 180)
            assert.fail(`Gap at ${x},${y} for ${yaw}°, ${pitch}°`);
        }
      }
    }
  }
});

test('Paired irises, highlights and closed eyes remain inspectable in isolation', () => {
  for (const base of ['iris', 'glint', 'shut']) {
    const ids = [base + 'R', base + 'L'];
    const layers = Object.fromEntries(doc.parts.map(({ id }) => [
      id, { x: 0, y: 0, visible: ids.includes(id) },
    ]));
    frame({}, layers);
    for (const id of ids) {
      const { x, y, width, height } = doc.parts.find((part) => part.id === id);
      const tile = c.getImageData(x - 594, y, width, height);
      assert.ok(tile.data.some((v, i) => i % 4 === 3 && v > 0), id);
    }
  }
});

test('Flower cluster pivots without stretching or moving the opposite decoration', () => {
  for (const yaw of [-30, 0, 30]) {
    const pose = { ...neutral, yaw, pitch: 20 };
    const turn = blendTurn(yaw, pose.pitch);
    const rest = hairSurface(pose, defaults, turn, still).flower;
    const moved = hairSurface(pose, defaults, turn, {
      ...still, flower: [0, 4, 8, 12],
    }).flower;
    const [x, y] = rest(993, 310);
    assert.deepEqual(moved(993, 310), [x, y]);
    assert.deepEqual(moved(739, 345), rest(739, 345));
    const [a, b] = rest(1020, 360);
    const [u, v] = moved(1020, 360);
    assert.ok(Math.hypot(u - a, v - b) > 2);
    assert.ok(Math.abs(Math.hypot(a - x, b - y) - Math.hypot(u - x, v - y)) < 1e-8);
  }
});
