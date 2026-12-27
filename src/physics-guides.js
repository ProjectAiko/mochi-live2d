import { bend } from './head-shape.js';
import { placement, transformPoint } from './layer-stage.js';
import { earMotion, point, rad } from './skeleton.js';

export function earCurve(motion, id) {
  const flex = 10 * Math.tanh(earMotion(motion, id.at(-1), 3) / 9);
  return Math.abs(flex) < 0.01 ? [0, 0, 0, 0] : [0, 0, 0.25 * flex, flex];
}

const DOWN = [0.08, 0.36, 0.64, 0.92];

// Sample the same posed surfaces as the artwork. Each chain starts at
// the fixed attachment and has three progressively more flexible joints.
export function physicsChains({
  index,
  layers,
  matrices,
  p,
  rig,
  turn,
  motion,
  hair,
  warpOf,
  pivots,
  sleeves,
  anatomy,
  posed,
  spanOf,
}) {
  const { frame, unit, bodyUnit, toHead, fromHead, fromBody } = anatomy;
  // The rows were chosen for the pictures of the template. In any other picture, a chain runs down its middle.
  const down = (id, share = 0.5) => {
    const { x, y, width, height } = index[id] ?? { x: 0, y: 0, width: 0, height: 0 };
    return DOWN.map((row) => [x + width * share, y + height * row]);
  };
  const isHidden = (id) => layers[id]?.visible === false || layers[id]?.opacity === 0;
  const chains = sleeves
    .filter(({ id, points }) => points && !isHidden(id))
    .map(({ points }) => ({ group: 'sleeves', points }));
  const add = (group, id, samples, project) => {
    if (!index[id] || isHidden(id)) return;
    const layer = placement(index[id], layers);
    const place = (x, y) =>
      transformPoint(layer, x + (layers[id]?.x || 0), y + (layers[id]?.y || 0));
    chains.push({
      group,
      points: samples.map(([x, y]) => project(x, y, place)),
    });
  };
  function lock(group, id, usual, share) {
    add(group, id, frame ? down(id, share).map(toHead) : usual, (x, y, place) => {
      const [u, v] = hair[id](x, y);
      const [dx, dy] = warpOf?.(id, x, y) ?? [0, 0];
      return point(matrices.head, ...place(...fromHead([u + dx, v + dy])));
    });
  }
  lock('bangs', 'bangs', [
    [867, 255],
    [872, 312],
    [880, 368],
    [889, 421],
  ]);
  lock('flower', 'flower', [
    [993, 310],
    [1000, 325],
    [1007, 340],
    [1014, 355],
  ]);
  for (const side of ['R', 'L']) {
    const d = side === 'R' ? -1 : 1;
    const strand = (rows) => rows.map(([r, y]) => [872 + d * r, y]);
    lock(
      'back',
      'back',
      strand([
        [115, 285],
        [190, 550],
        [320, 815],
        [247, 1060],
      ]),
      0.5 + d * 0.3,
    );
    lock(
      'side' + side,
      'side' + side,
      strand([
        [119, 275],
        [127, 350],
        [124, 420],
        [104, 485],
      ]),
    );
    lock(
      'side' + side,
      'mid' + side,
      strand([
        [104, 485],
        [92, 590],
        [122, 710],
        [95, 798],
      ]),
    );
    const id = 'ear' + side;
    if (anatomy.isFixedEar(id)) continue;
    const [x, y] = pivots[id], step = frame ? (y - index[id].y) / 3.2 : 57;
    const curve = earCurve(motion, id);
    add(
      'ears',
      id,
      [0, 1, 2, 3].map((i) => [x + d * i * 20 * unit, y - i * step]),
      (u, v, place) =>
        point(
          matrices[id],
          ...place(u + unit * bend(curve, (v - y) / (index[id].y - y)), v),
        ),
    );
  }
  add(
    'bust',
    'body',
    [
      [875, 602],
      [875, 640],
      [875, 680],
      [875, 720],
    ].map(fromBody),
    (x, y, place) => posed.skin(place(x, y), turn, motion),
  );
  function flow(id, usual) {
    if (!index[id]) return;
    const [root, end] = spanOf(id), rows = down(id).map(([x], i) => [x, root + ((end - root) * i) / 3]);
    add(id, id, frame ? rows : usual, (x, y, place) => {
      const [u, v] = place(
        x + bodyUnit * bend(motion[id] ?? [0, 0, 0, 0], (y - root) / (end - root)),
        y,
      );
      return id === 'belt'
        ? [u + 3 * bodyUnit * Math.sin(p.yaw * rad), v - 3 * bodyUnit * p.breath]
        : [u, v];
    });
  }
  flow(
    'skirt',
    [
      [877, 925],
      [877, 1035],
      [877, 1145],
      [877, 1255],
    ],
  );
  flow(
    'belt',
    [
      [824, 946],
      [824, 978],
      [824, 1010],
      [824, 1040],
    ],
  );
  flow(
    'tail',
    [
      [832, 1170],
      [570, 1460],
      [640, 1780],
      [990, 2030],
    ],
  );
  return chains;
}

export function drawPhysics(c, state) {
  const { contacts, group, layers } = state;
  const { a, b } = c.getTransform();
  const px = (state.pixelRatio ?? 1) / (Math.hypot(a, b) || 1);
  c.save();
  c.lineJoin = c.lineCap = 'round';
  function path(points) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (const p of points.slice(1)) c.lineTo(...p);
  }
  function stroke(color, width) {
    c.strokeStyle = '#162536cc';
    c.lineWidth = (width + 2) * px;
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = width * px;
    c.stroke();
  }
  function dot([x, y], color, size) {
    c.beginPath();
    c.arc(x, y, size * px, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = '#162536';
    c.lineWidth = px;
    c.stroke();
  }
  if (contacts) {
    const { isShown } = state.posed, [right, left] = contacts.map((trace) => trace.map((s) => isShown(s.limit)));
    path([...right, ...left.reverse()]);
    c.closePath();
    c.fillStyle = '#ec457320';
    c.fill();
    stroke('#ff7291', 1.7);
    for (const trace of contacts) {
      let last = -Infinity;
      trace.forEach(({ edge, correction, key }, i) => {
        if (
          Math.abs(correction) < 0.1 ||
          i - last < Math.max(4, 3 * px) ||
          layers[key]?.visible === false ||
          layers[key]?.opacity === 0
        )
          return;
        dot(isShown(edge), '#ff952e', 3);
        last = i;
      });
    }
  }
  if (group) {
    const chains = physicsChains(state);
    chains.sort(
      (a, b) => Number(a.group === group) - Number(b.group === group),
    );
    for (const chain of chains) {
      const selected = group === chain.group;
      const color = selected ? '#ffdd58' : '#5be5f4';
      c.globalAlpha = selected ? 1 : 0.72;
      path(chain.points);
      stroke(color, selected ? 2.6 : 1.5);
      chain.points.forEach((p, i) =>
        dot(p, i ? color : '#fff', (selected ? 3.8 : 2.6) + (i ? 0 : 1)),
      );
    }
  }
  c.restore();
}
