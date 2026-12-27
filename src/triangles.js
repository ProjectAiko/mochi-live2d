// Connects points to triangles, as the mesh of a picture in Live2D, and tells what the corners say about a place between them.
import Constrainautor from '@kninnug/constrainautor';
import Delaunator from 'delaunator';
import { clamp } from './motion.js';

// A line passes through a point that is so close to it, in pixels.
const TOUCHING = 0.5;

const cross = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x);
const isSame = ([a, b], [i, j]) => (a === i && b === j) || (a === j && b === i);

// The place on a line that is closest to another place, as a share of the way.
function nearestOn([x, y], [u, v], [px, py]) {
  const [dx, dy] = [u - x, v - y], share = clamp(((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return { share, far: Math.hypot(x + share * dx - px, y + share * dy - py) };
}

function doCross(points, [a, b], [i, j]) {
  if ([i, j].some((n) => n === a || n === b)) return false;
  const [p, q, r, s] = [a, b, i, j].map((n) => points[n]);
  return cross(p, q, r) * cross(p, q, s) < 0 && cross(r, s, p) * cross(r, s, q) < 0;
}

/** Whether a line between two points crosses none of the others, and passes through no point. */
export function canLink(points, links, link) {
  const [a, b] = link;
  if (a === b || !points[a] || !points[b]) return false;
  return !links.some((other) => isSame(other, link) || doCross(points, link, other)) &&
    !points.some((place, i) => i !== a && i !== b && nearestOn(points[a], points[b], place).far < TOUCHING);
}

/** The lines that can all be there at once. Whoever moves a point may put it on the other side of a line. */
export const linksOf = (points, links) =>
  links.reduce((kept, link) => (canLink(points, kept, link) ? [...kept, link] : kept), []);

// Points on one line have no triangles. They are connected one after another.
function chain(points) {
  const [xs, ys] = [0, 1].map((n) => points.map((place) => place[n])),
    axis = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 0 : 1,
    order = points.map((_, i) => i).sort((a, b) => points[a][axis] - points[b][axis]);
  return order.slice(1).map((n, i) => [order[i], n]);
}

/**
 * @param {[number, number][]} points
 * @param {[number, number][]} [links] pairs of points between which there has to be a line
 * @returns {{ triangles: number[][], rim: number[][] }} the triangles, which are as round as they can be, and the lines around
 *   them
 */
export function triangulate(points, links = []) {
  const mesh = points.length > 2 ? Delaunator.from(points) : { triangles: [] };
  if (!mesh.triangles.length) return { triangles: [], rim: chain(points) };
  const strain = new Constrainautor(mesh);
  for (const [a, b] of linksOf(points, links)) strain.constrainOne(a, b);
  const triangles = Array.from({ length: mesh.triangles.length / 3 }, (_, i) => [...mesh.triangles.slice(3 * i, 3 * i + 3)]);
  return { triangles, rim: Array.from(mesh.hull, (n, i) => [n, mesh.hull[(i + 1) % mesh.hull.length]]) };
}

/** The shares of the corners of a triangle at a place, which are below 0 if it is outside. */
export function sharesAt(a, b, c, place) {
  const size = cross(a, b, c), v = cross(a, place, c) / size, w = cross(a, b, place) / size;
  return [1 - v - w, v, w];
}

/**
 * Which points tell what happens at a place, and how much each of them does. Beyond the outer lines, it is the closest place on
 * them that counts, so a single point moves everything.
 * @param {ReturnType<typeof triangulate>} net
 * @returns {[number, number][]} pairs of a point and its share
 */
export function influence(points, { triangles, rim }, place) {
  for (const corners of triangles) {
    const shares = sharesAt(...corners.map((n) => points[n]), place);
    if (shares.every((share) => share >= -1e-9)) return corners.map((n, i) => [n, shares[i]]);
  }
  if (!rim.length) return points.length ? [[0, 1]] : [];
  const { line: [a, b], share } = rim.reduce((best, line) => {
    const { share, far } = nearestOn(points[line[0]], points[line[1]], place);
    return far < best.far ? { line, share, far } : best;
  }, { far: Infinity });
  return [[a, 1 - share], [b, share]];
}
