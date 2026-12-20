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
