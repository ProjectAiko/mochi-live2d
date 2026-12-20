import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, neutral } from '../src/motion.js';
import { defaults, poseBones, skinTorso, point } from '../src/skeleton.js';
import { blendTurn, localFace } from '../src/turns.js';
import { longHair } from '../src/long-hair.js';
import { hairSurface } from '../src/head-shape.js';
import { constrainLocks } from '../src/hair-contact.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const still = new Dynamics().positions();

function sample(p, direction) {
  const turn = blendTurn(p.yaw, p.pitch);
  const curve = [0, 22, 48, 65].map((x) => x * direction);
  const motion = { ...still, sideL: curve, sideR: curve };
  const matrices = poseBones(doc, p, motion);
  function strands(state) {
    const cap = hairSurface(p, defaults, turn, state);
    return { ...cap, ...longHair(p, defaults, turn, state, cap) };
  }
  const rest = strands(still);
  const raw = strands(motion);
  const hair = constrainLocks(raw, rest, matrices, p, defaults, turn, motion);
  return { rest, raw, hair, matrices, turn, motion };
}

test('Contact respects both cheeks, shoulders and torso through turns and roll', () => {
  for (const d of [-1, 1]) {
    const side = d < 0 ? 'R' : 'L';
    for (const yaw of [-30, 0, 30]) {
      for (const roll of [-15, 0, 15]) {
        const p = { ...neutral, yaw, roll, pitch: -yaw, breath: 0.7 };
        const { rest, raw, hair, matrices, turn, motion } = sample(p, -d);
        for (const [y, x, radius] of [
          [425, d < 0 ? 778 : 967, 89],
          [600, d < 0 ? 794 : 959, 69],
          [725, d < 0 ? 774 : 990, 78],
        ]) {
          const cheek = y === 425;
          const key = (cheek ? 'side' : 'mid') + side;
          const boundary = cheek
            ? localFace(872 + d * radius, y, p, defaults.depth)[0]
            : skinTorso(
                matrices,
                875 + d * radius,
                y,
                p,
                defaults,
                turn,
                motion,
              )[0];
          const gap = (surface) => {
            const v = surface[key](x, y);
            return (
              d * ((cheek ? v[0] : point(matrices.head, ...v)[0]) - boundary)
            );
          };
          assert.ok(
            gap(hair) >= Math.min(0, gap(rest)) - 1e-8,
            [d, yaw, roll, y, gap(hair), gap(rest)].join(' '),
          );
          assert.ok(gap(hair) <= gap(rest) + 1e-8);
          if (!yaw && !roll) assert.ok(gap(hair) > gap(raw) + 1);
          const width = (s) => s[key](x + 20, y)[0] - s[key](x, y)[0];
          assert.ok(Math.abs(width(raw) - width(hair)) < 1e-8);
        }
      }
    }
  }
});

test('Outward swing, roots and rear sheet remain unconstrained', () => {
  for (const d of [-1, 1]) {
    const { hair, raw } = sample(neutral, d);
    const side = d < 0 ? 'R' : 'L';
    for (const key of ['side' + side, 'mid' + side, 'back'])
      for (const y of [285, 425, 500, 600, 730])
        assert.deepEqual(hair[key](875 + d * 95, y), raw[key](875 + d * 95, y));
    assert.deepEqual(hair.sideL(970, 290), raw.sideL(970, 290));
    assert.deepEqual(hair.sideR(770, 290), raw.sideR(770, 290));
  }
});

test('Contact guides trace the solver without changing simulated hair', () => {
  for (const direction of [-1, 0, 1]) {
    const p = { ...neutral, yaw: 15, pitch: -10, roll: 10 };
    const { rest, raw, hair, matrices, turn, motion } = sample(p, direction);
    const traces = [];
    const inspected = constrainLocks(raw, rest, matrices, p, defaults, turn, motion, traces);
    assert.equal(traces.length, 2);
    for (const [i, trace] of traces.entries()) {
      const d = i === 0 ? -1 : 1;
      assert.equal(trace.some((s) => Math.abs(s.correction) > 0.1), direction === -d);
      for (const { edge, limit } of trace)
        assert.ok([...edge, ...limit].every(Number.isFinite));
    }
    for (const id of ['sideR', 'midR', 'sideL', 'midL'])
      for (let y = 310; y <= 830; y += 5)
        assert.deepEqual(inspected[id](800, y), hair[id](800, y));
  }
});

test('Moving a lock away clears contacts and moves its sampled edge, not the cheek', () => {
  const { raw, rest, matrices, turn, motion } = sample(neutral, 1);
  const index = Object.fromEntries(doc.parts.map((p) => [p.id, p]));
  function inspect(layers, warpOf) {
    const traces = [];
    constrainLocks(raw, rest, matrices, neutral, defaults, turn, motion, traces,
      { index, layers, warpOf });
    return traces[0].find((s) => s.limit[1] === 425);
  }
  const before = inspect({});
  assert.ok(before.correction < -1);
  for (const moved of [
    inspect({ sideR: { x: -80 } }),
    inspect({}, (id) => [id === 'sideR' ? -80 : 0, 0]),
    inspect({ face: { x: 80 } }),
  ]) assert.equal(moved.correction, 0);
  const moved = inspect({ sideR: { x: -80 } });
  assert.deepEqual(moved.limit, before.limit);
  assert.equal(moved.edge[0], raw.sideR(778, 425)[0] - 80);
});

test('Contact markers coincide with the transformed strand under rotation, scale and warp', () => {
  const p = { ...neutral, yaw: 18, pitch: 5, roll: -9 };
  const { raw, rest, matrices, turn, motion } = sample(p, 1);
  const index = Object.fromEntries(doc.parts.map((part) => [part.id, part]));
  const layers = { sideR: { x: 12, y: -7, rotation: 12, scale: 1.1 } };
  const warpOf = (id) => id === 'sideR' ? [9, 3] : [0, 0];
  const traces = [];
  const hair = constrainLocks(raw, rest, matrices, p, defaults, turn, motion, traces,
    { index, layers, warpOf });
  const trace = traces[0][(425 - 315) / 5];
  assert.ok(trace.correction < -1);
  const [u, v] = hair.sideR(778, 425);
  const { x, y, width, height } = index.sideR;
  const a = 12 * Math.PI / 180;
  const dx = (u + 9 - x - width / 2) * 1.1;
  const dy = (v + 3 - y - height / 2) * 1.1;
  const [tx, ty] = point(matrices.head,
    x + width / 2 + 12 + dx * Math.cos(a) - dy * Math.sin(a),
    y + height / 2 - 7 + dx * Math.sin(a) + dy * Math.cos(a));
  assert.ok(Math.hypot(trace.edge[0] - tx, trace.edge[1] - ty) < 1e-8);
});
