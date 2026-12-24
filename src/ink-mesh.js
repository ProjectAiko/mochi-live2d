import { clamp } from './motion.js';

// Meshes that have no more cells than a picture needs.

// How many cells a mesh may have along a side.
const MOST_CELLS = 48;

/** The lines of a mesh between two others, which are about one step away from each other. */
export function lines(from, to, step) {
  const count = clamp(Math.ceil((to - from) / step), 1, MOST_CELLS);
  return Array.from({ length: count + 1 }, (_, i) => from + (i * (to - from)) / count);
}

/** The first and the last column that has something in it, with some room for soft edges. */
export const spanOf = (ink) => {
  const columns = ink.flatMap((row) => row ?? []);
  return [Math.min(...columns) - 1, Math.max(...columns) + 1];
};

/** The part of a mesh that has something to show. An arm stands off, so there is much space around it. */
export function withInk({ uv, triangles }, ink, [left, top]) {
  const isInked = (corners) => {
    const [us, vs] = [0, 1].map((n) => corners.map((i) => uv[i][n])),
      // A soft edge reaches a little further than its pixels.
      [from, to] = [Math.min(...us) - left - 1, Math.max(...us) - left + 1];
    return ink
      .slice(Math.max(0, Math.floor(Math.min(...vs) - top) - 1), Math.ceil(Math.max(...vs) - top) + 1)
      .some((row) => row && row[0] < to && row[1] > from);
  };
  const inked = triangles.filter(isInked),
    used = [...new Set(inked.flat())].sort((a, b) => a - b),
    place = new Map(used.map((i, n) => [i, n]));
  return { uv: used.map((i) => uv[i]), triangles: inked.map((corners) => corners.map((i) => place.get(i))) };
}
