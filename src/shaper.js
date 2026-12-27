// Moves the meshes of the parts as their points tell. It comes after everything else that moves a part, and goes along with that.
import { influence, sharesAt } from './triangles.js';
import { weigher } from './shape-keys.js';
import { netOf } from './shape-points.js';

// The cells of a mesh are no larger than so many pixels, or a point would only move what is halfway to the next one.
const FINE = 14;
const ROUNDS = 2;
// The shadow of the fringe lies on the face, and has the shape of the fringe.
const LIKE = { shadow: 'bangs' };

// Keeps something for as long as both objects that it was made of are there.
function perPair(work) {
  const known = new WeakMap();
  return (a, b) => {
    if (!known.has(a)) known.set(a, new WeakMap());
    const inner = known.get(a);
    if (!inner.has(b)) inner.set(b, work(a, b));
    return inner.get(b);
  };
}

// Cuts every triangle into four.
function halve({ uv, triangles }) {
  const middles = new Map(), parents = [];
  const middle = (a, b) => {
    const name = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (!middles.has(name)) {
      middles.set(name, uv.length + parents.length);
      parents.push([a, b]);
    }
    return middles.get(name);
  };
  const smaller = triangles.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
  return { uv: between(uv, parents), triangles: smaller, parents };
}
const between = (places, parents) => {
  const all = [...places];
  for (const [a, b] of parents) all.push([(all[a][0] + all[b][0]) / 2, (all[a][1] + all[b][1]) / 2]);
  return all;
};
const refine = perPair((uv, triangles) => {
  let mesh = { uv, triangles }, parents = [];
  const isCoarse = () => mesh.triangles.some((corners) => [0, 1].some((n) => {
    const values = corners.map((i) => mesh.uv[i][n]);
    return Math.max(...values) - Math.min(...values) > FINE;
  }));
  for (let round = 0; round < ROUNDS && isCoarse(); round++) {
    mesh = halve(mesh);
    parents = [...parents, ...mesh.parents];
  }
  return { uv: mesh.uv, triangles: mesh.triangles, parents };
});

const influences = perPair((net, uv) => uv.map((place) => influence(net.points, net, place)));
const netFor = perPair((points, net) => ({ points, ...net }));

// How a mesh turns and stretches at one of its triangles.
export function stretchOf([a, b, c], [p, q, r]) {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]], size = ux * vy - uy * vx || 1,
    [px, py, qx, qy] = [q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]];
  return [(px * vy - qx * uy) / size, (py * vy - qy * uy) / size, (qx * ux - px * vx) / size, (qy * ux - py * vx) / size];
}

// The same at each corner of a mesh, as the mean of the triangles around it.
function stretches({ uv, triangles }, vertices) {
  const sums = new Float64Array(uv.length * 5);
  for (const corners of triangles) {
    const stretch = stretchOf(corners.map((i) => uv[i]), corners.map((i) => vertices[i]));
    for (const i of corners) {
      for (let n = 0; n < 4; n++) sums[5 * i + n] += stretch[n];
      sums[5 * i + 4]++;
    }
  }
  return sums;
}

function movesNow({ points, keys }, weightOf) {
  const shares = Object.keys(keys).map((key) => [key, weightOf(key)]).filter(([, share]) => share);
  if (!shares.length) return null;
  return points.map((_, i) => [0, 1].map((n) => shares.reduce((sum, [key, share]) => sum + share * keys[key][i][n], 0)));
}

const UNTOUCHED = { shown: {}, isSoft: () => false, shape: (id, mesh) => mesh, at: () => null, movesOf: () => null };

/**
 * @param {Record<string, object>} [shapes] the points of all parts, see shape-points.js
 * @param {object} pose what the character does
 * @param {string} [edited] the part whose points somebody is looking at
 */
export function createShaper(shapes, pose, edited) {
  const weigh = weigher(pose), shown = {}, moved = new Map();
  for (const [id, shape] of Object.entries(shapes ?? {})) {
    const moves = shape.points.length ? movesNow(shape, (key) => weigh(key, id)) : null;
    if (moves) moved.set(id, { moves, net: netFor(shape.points, netOf(shape)) });
  }
  if (!moved.size && !edited) return UNTOUCHED;
  const entryOf = (id) => moved.get(id) ?? moved.get(LIKE[id]);
  const moveOf = (moves, shares) => {
    let dx = 0, dy = 0;
    for (const [i, share] of shares) {
      dx += share * moves[i][0];
      dy += share * moves[i][1];
    }
    return [dx, dy];
  };
  return {
    /** The meshes of the edited part: where its corners are in the picture and on the stage, and where they were `before`. */
    shown,
    /** Whether a part needs a mesh. Some have none as long as nobody changes their shape. */
    isSoft: (id) => id === edited || !!entryOf(id),
    /** `isSeen` is false for a mesh that only tells others where to go. */
    shape(id, mesh, isSeen = true) {
      const entry = entryOf(id);
      if (!entry && id !== edited) return mesh;
      const { uv, triangles, parents } = refine(mesh.uv, mesh.triangles), before = between(mesh.vertices, parents);
      let vertices = before;
      if (entry) {
        const { moves, net } = entry, shares = influences(net, uv), sums = stretches({ uv, triangles }, before);
        vertices = before.map(([x, y], i) => {
          const [dx, dy] = moveOf(moves, shares[i]), count = sums[5 * i + 4] || 1, [a, b, c, d] = sums.subarray(5 * i, 5 * i + 4);
          return dx || dy ? [x + (a * dx + c * dy) / count, y + (b * dx + d * dy) / count] : [x, y];
        });
      }
      if (id === edited && isSeen) (shown[id] ??= []).push({ uv, triangles, before, vertices });
      return { ...mesh, uv, triangles, vertices };
    },
    /** How far each point of a part has moved. */
    movesOf: (id) => moved.get(id)?.moves ?? null,
    /** How far a place of a picture moves, for whatever has to follow it. */
    at(id, place) {
      const entry = entryOf(id);
      return entry ? moveOf(entry.moves, influence(entry.net.points, entry.net, place)) : null;
    },
  };
}

// The triangle that has a place, or the closest one. This looks at thousands of them, so it makes no objects on the way.
function triangleAt(places, triangles, [x, y]) {
  let best = -1, near = Infinity;
  for (let i = 0; i < triangles.length; i++) {
    const [p, q, r] = triangles[i], a = places[p], b = places[q], c = places[r],
      size = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!size) continue;
    const v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / size,
      w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / size;
    if (v >= -1e-9 && w >= -1e-9 && v + w <= 1 + 1e-9) return { triangle: triangles[i], far: 0 };
    const dx = (a[0] + b[0] + c[0]) / 3 - x, dy = (a[1] + b[1] + c[1]) / 3 - y, far = dx * dx + dy * dy;
    if (far < near) [best, near] = [i, far];
  }
  return { triangle: triangles[best], far: near };
}
// The same among several meshes, with the shares of the corners.
function placeIn(meshes, corners, place) {
  const found = meshes.map((mesh) => ({ mesh, ...triangleAt(mesh[corners], mesh.triangles, place) }))
    .reduce((best, next) => (next.triangle && !(best?.far <= next.far) ? next : best), null);
  return found && { ...found, shares: sharesAt(...found.triangle.map((i) => found.mesh[corners][i]), place) };
}
const mixed = (places, triangle, shares) =>
  [0, 1].map((n) => triangle.reduce((sum, i, k) => sum + shares[k] * places[i][n], 0));

// The points stay in the same triangles for as long as nobody puts them somewhere else.
const homes = perPair((points, first) => ({ points, first, meshes: null, found: null }));
function homesOf(meshes, points) {
  const known = homes(points, meshes[0].uv), isKnown = known.meshes?.length === meshes.length &&
    meshes.every(({ uv }, i) => uv === known.meshes[i]);
  if (!isKnown) {
    known.meshes = meshes.map(({ uv }) => uv);
    known.found = points.map((place) => {
      const { mesh, triangle, shares } = placeIn(meshes, 'uv', place) ?? {};
      return triangle && { n: meshes.indexOf(mesh), triangle, shares };
    });
  }
  return known.found;
}

/**
 * Where the stage shows the points of a part unless they have moved it, and how the picture is turned and stretched there.
 * @param {object[]} meshes see `shown`
 * @returns {({ at: [number, number], stretch: number[] } | undefined)[]}
 */
export const onStage = (meshes, points) => homesOf(meshes, points).map((home) => {
  if (!home) return undefined;
  const { n, triangle, shares } = home, { uv, before } = meshes[n],
    [from, to] = [uv, before].map((places) => triangle.map((i) => places[i]));
  return { at: mixed(before, triangle, shares), stretch: stretchOf(from, to) };
});

/** Which place of a picture the stage shows somewhere. */
export function onPicture(meshes, place) {
  const found = placeIn(meshes, 'vertices', place);
  return found && mixed(found.mesh.uv, found.triangle, found.shares);
}

/** How far a point goes in the picture if it goes so far on the stage. */
export function unstretched([a, b, c, d], [dx, dy]) {
  const size = a * d - b * c || 1;
  return [(d * dx - c * dy) / size, (a * dy - b * dx) / size];
}
export const stretched = ([a, b, c, d], [dx, dy]) => [a * dx + c * dy, b * dx + d * dy];
