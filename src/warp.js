import { turns } from './turns.js';
import { clamp } from './motion.js';

// Keep a hand-sculpted key local to its neighboring cells.
export function turnWeights(yaw, pitch) {
  const axis = (v) => {
    const t = clamp(v / 30, -1, 1);
    return [Math.max(0, -t), 1 - Math.abs(t), Math.max(0, t)];
  };
  const x = axis(yaw);
  return axis(-pitch).flatMap((v) => x.map((u) => u * v));
}

// Hierarchical 3×3 biquadratic Bezier Warp Deformers for custom 9-direction sculpting.
// Each deformer stores 9 direction keyforms (matching head-turns.json), each with
// 9 [dx, dy] control-point deltas in head-local bind coordinates.
export const WARP_DEFS = [
  {
    id: 'head',
    label: '頭部ルート（親）',
    parent: null,
    bounds: [640, 150, 1110, 580],
    surfaces: [
      'face',
      'eyeR',
      'eyeL',
      'nose',
      'mouth',
      'bangs',
      'shadow',
      'sideR',
      'sideL',
      'flower',
      'back',
      'midR',
      'midL',
    ],
  },
  {
    id: 'face',
    label: '輪郭と顔パーツ',
    parent: 'head',
    bounds: [740, 220, 1008, 535],
    surfaces: ['face', 'eyeR', 'eyeL', 'nose', 'mouth'],
  },
  {
    id: 'bangs',
    label: '前髪・影',
    parent: 'head',
    bounds: [735, 175, 1015, 455],
    surfaces: ['bangs', 'shadow'],
  },
  {
    id: 'hairMid',
    label: '横髪・胸元の髪束',
    parent: 'head',
    bounds: [660, 210, 1090, 780],
    surfaces: ['sideR', 'sideL', 'midR', 'midL', 'flower'],
  },
  {
    id: 'hairBack',
    label: '後ろ髪・ロング',
    parent: 'head',
    bounds: [600, 165, 1150, 920],
    surfaces: ['back'],
  },
  {
    id: 'eyes',
    label: '目と眉',
    parent: 'face',
    bounds: [755, 355, 995, 455],
    surfaces: ['eyeR', 'eyeL'],
  },
  {
    id: 'mouth',
    label: '鼻と口',
    parent: 'face',
    bounds: [825, 425, 925, 510],
    surfaces: ['nose', 'mouth'],
  },
];

export const WARP_INDEX = Object.fromEntries(WARP_DEFS.map((d) => [d.id, d]));
export const TURN_IDS = turns.map((t) => t.id);

const MIRROR_KEY = {
  upLeft: 'upRight',
  upRight: 'upLeft',
  left: 'right',
  right: 'left',
  downLeft: 'downRight',
  downRight: 'downLeft',
  up: 'up',
  center: 'center',
  down: 'down',
};

const ZERO_GRID = () => Array.from({ length: 9 }, () => [0, 0]);
const LIMIT = 250;
export const limitWarp = (value) => clamp(value, -LIMIT, LIMIT);
const corners = [
  ['upLeft', 'left', 'up'],
  ['upRight', 'right', 'up'],
  ['downLeft', 'left', 'down'],
  ['downRight', 'right', 'down'],
];

export function emptyWarps() {
  const out = {};
  for (const def of WARP_DEFS) {
    out[def.id] = Object.fromEntries(TURN_IDS.map((id) => [id, ZERO_GRID()]));
  }
  return out;
}

export function isGridNonZero(grid) {
  return !!grid && grid.some(([dx, dy]) => Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4);
}

export function readWarps(input, onLimit) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object' || Array.isArray(input))
    throw Error('error.warp');
  const out = emptyWarps();
  for (const def of WARP_DEFS) {
    const src = input[def.id];
    if (!src) continue;
    if (typeof src !== 'object' || Array.isArray(src))
      throw Error('error.warp');
    for (const keyId of TURN_IDS) {
      const pts = src[keyId];
      if (!pts) continue;
      if (!Array.isArray(pts) || pts.length !== 9)
        throw Error('error.warp');
      out[def.id][keyId] = pts.map((pt) => {
        if (
          !Array.isArray(pt) ||
          pt.length !== 2 ||
          !Number.isFinite(pt[0]) ||
          !Number.isFinite(pt[1]) ||
          Math.max(Math.abs(pt[0]), Math.abs(pt[1])) > LIMIT * 3
        )
          throw Error('error.warpLimit');
        // Older builds saved the sum of three bounded terms in diagonal keys.
        if (pt.some((v) => Math.abs(v) > LIMIT)) {
          if (!corners.some(([id]) => id === keyId))
            throw Error('error.warpLimit');
          onLimit?.();
        }
        return pt.map(limitWarp);
      });
    }
  }
  return out;
}

// Quadratic Bernstein basis for a 3-point curve (Live2D 2×2 Bezier division).
function basis3(t) {
  const u = 1 - t;
  return [u * u, 2 * u * t, t * t];
}

export function evalGrid(deltas, [x0, y0, x1, y1], x, y) {
  const s = clamp((x - x0) / (x1 - x0), 0, 1);
  const t = clamp((y - y0) / (y1 - y0), 0, 1);
  const bx = basis3(s);
  const by = basis3(t);
  let dx = 0,
    dy = 0;
  for (let row = 0; row < 3; row++) {
    const wy = by[row];
    for (let col = 0; col < 3; col++) {
      const w = wy * bx[col];
      const pt = deltas[row * 3 + col];
      dx += w * pt[0];
      dy += w * pt[1];
    }
  }
  return [dx, dy];
}

export function blendGrid(keys, weights) {
  const out = ZERO_GRID();
  for (let k = 0; k < 9; k++) {
    const w = weights[k];
    if (!w) continue;
    const pts = keys[TURN_IDS[k]];
    if (!pts) continue;
    for (let i = 0; i < 9; i++) {
      out[i][0] += w * pts[i][0];
      out[i][1] += w * pts[i][1];
    }
  }
  return out;
}

// Precompute active blended grids once per frame for fast per-vertex lookup.
export function createWarpEvaluator(warps, yaw, pitch) {
  if (!warps) return null;
  const w = turnWeights(yaw, pitch);
  const active = [];
  for (const def of WARP_DEFS) {
    const keys = warps[def.id];
    if (!keys) continue;
    const grid = blendGrid(keys, w);
    if (isGridNonZero(grid)) active.push({ def, grid });
  }
  if (!active.length) return null;
  const bySurface = new Map();
  for (const entry of active) {
    for (const s of entry.def.surfaces) {
      if (!bySurface.has(s)) bySurface.set(s, []);
      bySurface.get(s).push(entry);
    }
  }
  return (surfaceId, x, y) => {
    const list = bySurface.get(surfaceId);
    if (!list) return [0, 0];
    let dx = 0,
      dy = 0;
    for (const { def, grid } of list) {
      const [ux, uy] = evalGrid(grid, def.bounds, x, y);
      dx += ux;
      dy += uy;
    }
    return [dx, dy];
  };
}

// Return the 9 rest positions and current head-local positions of a deformer's
// 3×3 control points (including any ancestor deformer offsets).
export function deformerHandles(warps, id, yaw, pitch) {
  const def = WARP_INDEX[id];
  if (!def) return null;
  const [x0, y0, x1, y1] = def.bounds;
  const w = turnWeights(yaw, pitch);
  const chain = [];
  for (let cur = def; cur; cur = cur.parent ? WARP_INDEX[cur.parent] : null) {
    const keys = warps?.[cur.id];
    chain.unshift({
      def: cur,
      grid: keys ? blendGrid(keys, w) : ZERO_GRID(),
    });
  }
  const points = [];
  for (let row = 0; row < 3; row++) {
    const ry = y0 + ((y1 - y0) * row) / 2;
    for (let col = 0; col < 3; col++) {
      const rx = x0 + ((x1 - x0) * col) / 2;
      let px = rx,
        py = ry;
      for (const { def: d, grid } of chain) {
        // The selected grid stores control points, not samples of its curve.
        const [dx, dy] = d === def
          ? grid[row * 3 + col]
          : evalGrid(grid, d.bounds, rx, ry);
        px += dx;
        py += dy;
      }
      points.push({ rest: [rx, ry], pos: [px, py], row, col });
    }
  }
  return { def, chain, points };
}

// Mirror a keyform horizontally onto its opposite turn direction.
// Returns the target keyId that was written.
export function mirrorKey(warps, id, keyId) {
  const target = MIRROR_KEY[keyId];
  const src = warps[id][keyId];
  const dst = ZERO_GRID();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const mirrorCol = 2 - col;
      const [dx, dy] = src[row * 3 + mirrorCol];
      if (target === keyId && col === 1) {
        dst[row * 3 + col] = [0, dy];
      } else {
        dst[row * 3 + col] = [-dx, dy];
      }
    }
  }
  warps[id][target] = dst;
  return target;
}

// Live2D-style automatic 4-corner synthesis from left/right + up/down relative to center.
export function synthCorners(warps, id) {
  const k = warps[id];
  let limited = false;
  for (const [corner, h, v] of corners) {
    k[corner] = k.center.map((point, i) =>
      point.map((base, axis) => {
        const delta = k[h][i][axis] + k[v][i][axis] - base;
        if (Math.abs(delta) > LIMIT) limited = true;
        return limitWarp(delta);
      }),
    );
  }
  return limited;
}

export function activeTurnId(yaw, pitch) {
  return turns.find((t) => t.yaw === yaw && t.pitch === pitch)?.id ?? null;
}

export function nearestTurnId(yaw, pitch) {
  let best = turns[4],
    bestDist = Infinity;
  for (const t of turns) {
    const d = Math.hypot(t.yaw - yaw, t.pitch - pitch);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best.id;
}
