import { point } from './skeleton.js';
import { deformerHandles, evalGrid } from './warp.js';

// The meshes that the editor shows together.
const meshGroups = {
  body: ['armR', 'armL', 'sleeveR', 'sleeveL'],
  rear: ['back', 'midR', 'midL'],
  hair: ['bangs', 'sideR', 'sideL', 'flower'],
  eyes: ['eyeR', 'eyeL'],
  expression: ['nose', 'mouth'],
};
/** Draws the meshes, the bones and the grids over a character, for the editor alone. */
export function guides(c, skeleton, bones, meshes, debug, warps, p, { fromHead }) {
  c.save();
  const scale = Math.hypot(c.getTransform().a, c.getTransform().b) || 1;
  if (debug.mesh) {
    for (const [key, { triangles, vertices }] of Object.entries(meshes)) {
      if (
        debug.mesh !== true &&
        debug.mesh !== key &&
        !meshGroups[debug.mesh]?.includes(key)
      )
        continue;
      c.lineWidth = (['nose', 'mouth'].includes(key) ? 0.62 : 0.95) / scale;
      c.strokeStyle =
        key === 'face'
          ? '#275baa88'
          : key === 'body'
            ? '#17776599'
            : '#ba317966';
      c.beginPath();
      for (const [i, j, k] of triangles) {
        c.moveTo(...vertices[i]);
        c.lineTo(...vertices[j]);
        c.lineTo(...vertices[k]);
        c.closePath();
      }
      c.stroke();
    }
  }
  if (debug.bones) {
    for (const { id, start, tip } of skeleton) {
      const a = point(bones[id], ...start),
        b = point(bones[id], ...tip);
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]),
        s = (Math.sin(angle) * 6) / scale,
        d = (Math.cos(angle) * 6) / scale;
      const x = a[0] * 0.76 + b[0] * 0.24,
        y = a[1] * 0.76 + b[1] * 0.24;
      c.lineWidth = 1.6 / scale;
      c.strokeStyle = '#fff';
      c.fillStyle = '#8e1c56d9';
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(x + s, y - d);
      c.lineTo(...b);
      c.lineTo(x - s, y + d);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(...a, 4 / scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }
  if (debug.warp && p) {
    const info = deformerHandles(warps, debug.warp.id, p.yaw, p.pitch);
    if (info) {
      const [x0, y0, x1, y1] = info.def.bounds;
      const sample = (s, t) => {
        const rx = x0 + (x1 - x0) * s,
          ry = y0 + (y1 - y0) * t;
        let px = rx,
          py = ry;
        for (const { def: d, grid } of info.chain) {
          const [dx, dy] = evalGrid(grid, d.bounds, rx, ry);
          px += dx;
          py += dy;
        }
        return point(bones.head, ...fromHead([px, py]));
      };
      // Draw 5×5 subdivision curves (Live2D style) inside the 3×3 lattice.
      c.lineWidth = 1.2 / scale;
      c.strokeStyle = '#0d9488cc';
      c.beginPath();
      const steps = 16;
      for (let i = 0; i <= 4; i++) {
        const u = i / 4;
        for (let k = 0; k <= steps; k++) {
          const v = k / steps;
          const pt = sample(u, v);
          if (k === 0) c.moveTo(...pt);
          else c.lineTo(...pt);
        }
        for (let k = 0; k <= steps; k++) {
          const v = k / steps;
          const pt = sample(v, u);
          if (k === 0) c.moveTo(...pt);
          else c.lineTo(...pt);
        }
      }
      c.stroke();
      // Connect the actual handles over the finer, curved surface grid.
      c.lineWidth = 2 / scale;
      c.strokeStyle = '#0f766e';
      c.beginPath();
      const handles = info.points.map(({ pos }) => point(bones.head, ...fromHead(pos)));
      for (let i = 0; i < 3; i++) {
        for (const [start, step] of [[i * 3, 1], [i, 3]]) {
          c.moveTo(...handles[start]);
          c.lineTo(...handles[start + step]);
          c.lineTo(...handles[start + 2 * step]);
        }
      }
      c.stroke();
      // Draw the 9 draggable handles.
      for (let i = 0; i < info.points.length; i++) {
        const [hx, hy] = handles[i];
        const active = debug.warp.active === i;
        const hover = debug.warp.hover === i;
        const r = (active ? 7.5 : hover ? 6.5 : 5.2) / scale;
        c.lineWidth = 2 / scale;
        c.strokeStyle = '#ffffff';
        c.fillStyle = active ? '#e11d48' : hover ? '#f59e0b' : '#0f766e';
        c.beginPath();
        c.arc(hx, hy, r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    }
  }
  c.restore();
}
