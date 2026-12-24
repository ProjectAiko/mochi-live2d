import { clamp } from './motion.js';

// Measures the ways along a picture: how far one has to go from one place to another where there is something to see.

// How long it is to the neighbours, in thirds of a step. A diagonal step is about as long as four.
const THIRDS = 3;
const STEPS = [[1, 0, 3], [0, 1, 3], [-1, 0, 3], [0, -1, 3], [1, 1, 4], [-1, 1, 4], [-1, -1, 4], [1, -1, 4]];
// A picture may be in several parts. So a way may also lead through the air, but only if there is no other way that is less than
// so many times longer.
const AIR = 100;
// What there is in a cell without a place.
const NOTHING = -1;
const EDGE = -2;

/**
 * @param {[number, number][]} places where there is something to see, every so many pixels
 * @param {number} step
 */
export function createMap(places, step) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of places)
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  // Every cell knows the number of its place. The ones around all places are an edge that no way crosses.
  const [columns, rows] = [right - left, bottom - top].map((size) => Math.round(size / step) + 3),
    cellAt = (column, row) => (row + 1) * columns + column + 1,
    cells = places.map(([x, y]) => cellAt(Math.round((x - left) / step), Math.round((y - top) / step))),
    known = new Int32Array(columns * rows).fill(EDGE),
    steps = STEPS.map(([x, y, length]) => [y * columns + x, length]);
  for (let row = 0; row < rows - 2; row++) known.fill(NOTHING, cellAt(0, row), cellAt(columns - 2, row));
  cells.forEach((cell, i) => (known[cell] = i));

  // The four cells around a place, or the ones that are closest to it, and how many steps away they are.
  function around([x, y]) {
    const [u, v] = [(clamp(x, left, right) - left) / step, (clamp(y, top, bottom) - top) / step];
    return [Math.floor(u), Math.ceil(u)].flatMap((column) => [Math.floor(v), Math.ceil(v)].map((row) =>
      [cellAt(column, row), Math.hypot(left + column * step - x, top + row * step - y) / step]));
  }

  return {
    /** How long the way from somewhere to each of the places is, in pixels. */
    waysFrom(from) {
      const first = around(from),
        least = Math.min(...first.map(([, away]) => away)),
        costs = new Float64Array(known.length).fill(Infinity),
        ways = new Float64Array(known.length),
        // the cells that cost so much
        fronts = [];
      const reach = (cell, cost, way) => {
        if (known[cell] === EDGE || costs[cell] <= cost) return;
        costs[cell] = cost;
        ways[cell] = way;
        (fronts[cost] ??= []).push(cell);
      };
      for (const [cell, away] of first) reach(cell, Math.round((away - least) * THIRDS), away * THIRDS);
      let missing = places.length;
      for (let cost = 0; cost < fronts.length && missing > 0; cost++)
        for (const cell of fronts[cost] ?? []) {
          if (costs[cell] < cost) continue;
          const isAir = known[cell] < 0;
          if (!isAir) missing--;
          for (const [offset, length] of steps)
            reach(cell + offset, cost + length * (isAir || known[cell + offset] < 0 ? AIR : 1), ways[cell] + length);
        }
      return cells.map((cell) => (ways[cell] * step) / THIRDS);
    },
    /** The numbers of the places in pieces that hang together and have the same label. */
    piecesOf(labels) {
      const isTaken = new Uint8Array(places.length);
      return cells.flatMap((_, first) => {
        if (isTaken[first]) return [];
        const piece = [first];
        isTaken[first] = 1;
        for (const i of piece)
          for (const [offset] of steps) {
            const next = known[cells[i] + offset];
            if (next < 0 || isTaken[next] || labels[next] !== labels[first]) continue;
            isTaken[next] = 1;
            piece.push(next);
          }
        return [piece];
      });
    },
  };
}
