import { localFace } from './turns.js';
import { placement, transformPoint } from './layer-stage.js';
import { point, skinTorso, rad } from './skeleton.js';
import { smooth } from './head-shape.js';

// Bind-space samples: height, inner edges of the R/L locks and protected
// half-width. The chest locks lie on the clothing, outside the collar.
const sections = [
  [310, 770, 969, 98],
  [375, 770, 973, 96],
  [425, 778, 967, 89],
  [450, 789, 956, 80],
  [500, 797, 949, 55],
  [550, 797, 952, 62],
  [600, 794, 959, 69],
  [675, 776, 987, 82],
  [725, 774, 990, 78],
  [775, 776, 963, 68],
  [830, 805, 950, 44],
];

function section(y, d) {
  let i = 1;
  while (i < sections.length - 1 && sections[i][0] < y) i++;
  const a = sections[i - 1],
    b = sections[i];
  const t = smooth((y - a[0]) / (b[0] - a[0]));
  const mix = (k) => a[k] + (b[k] - a[k]) * t;
  return [mix(d < 0 ? 1 : 2), mix(3)];
}

const asIs = (place) => place;

// The layer stage rotates and scales around a translated pivot. Evaluate the
// collision after those edits, then map the response back to the input mesh.
// `from` and `to` lead to the picture and back from where the template has the same place.
function layerMap(id, index, layers, from = asIs, to = asIs) {
  const patch = layers[id];
  if (!patch || !index[id]) return (x, y) => [x, y];
  const layer = placement(index[id], layers);
  return (x, y) => {
    const [u, v] = from([x, y]);
    return to(transformPoint(layer, u + (patch.x ?? 0), v + (patch.y ?? 0)));
  };
}

export function constrainLocks(
  hair,
  rest,
  matrices,
  p,
  rig,
  turn,
  motion,
  traces,
  { index = {}, layers = {}, warpOf, anatomy = {}, posed = {} } = {},
) {
  const { fromHead = asIs, toHead = asIs, fromBody = asIs, toBody = asIs, unit = 1 } = anatomy,
    { toTemplate = asIs, skin = ([x, y]) => skinTorso(matrices, x, y, p, rig, turn, motion) } = posed;
  const head = matrices.head;
  const result = { ...hair };
  const face = layerMap('face', index, layers, fromHead, toHead);
  const torso = layerMap('body', index, layers);
  const enabled = (id) =>
    !index[id]?.missing &&
    layers[id]?.visible !== false &&
    layers[id]?.opacity !== 0;
  for (const side of ['R', 'L']) {
    const d = side === 'R' ? -1 : 1;
    const trace = [];
    for (const key of ['side' + side, 'mid' + side]) {
      const upper = key.startsWith('side');
      const offsets = new Map();
      const place = layerMap(key, index, layers, fromHead, toHead);
      const angle = (layers[key]?.rotation ?? 0) * rad;
      const scale = layers[key]?.scale ?? 1;
      const dx = Math.cos(angle) / scale,
        dy = -Math.sin(angle) / scale;
      function contact(y, trace) {
        if (y <= 310) return 0;
        if (offsets.has(y)) return offsets.get(y);
        const [edge] = section(y, d);
        const [wx, wy] = warpOf?.(key, edge, y) ?? [0, 0];
        const [rx, ry] = rest[key](edge, y);
        const [mx, my] = hair[key](edge, y);
        const [x, v] = place(rx + wx, ry + wy);
        const [movingX, movingY] = place(mx + wx, my + wy);
        const height = y + (v - ry);
        let inward = d * (x - movingX);
        let correction = 0;
        const approaching = inward > 0;
        if (approaching || trace) {
          const blend = smooth((height - 465) / 100);
          const faceY = height - (layers.face?.y ?? 0) / unit;
          const [fx, fy] = face(872 + d * section(faceY, d)[1], faceY);
          const cheek =
            localFace(fx, fy, p, rig.depth)[0] +
            (warpOf?.('face', fx, fy)?.[0] ?? 0);
          let clearance = d * (x - cheek);
          if (blend > 0) {
            // The body may be of another size than the head, so the row is looked up where both are in the picture.
            const [column, row] = fromHead([875, height]);
            const bodyY = toBody([column, row - (layers.body?.y ?? 0)])[1];
            const beside = fromBody([875 + d * section(bodyY, d)[1], bodyY]);
            const body = toTemplate(skin(torso(...beside), turn, motion));
            const scale = Math.max(0.1, head[0]);
            const gap = (d * (point(head, x, v)[0] - body[0])) / scale;
            // A hanging lock counter-rotates, so swing also changes local Y.
            inward += (blend * d * head[2] * (v - movingY)) / scale;
            clearance += (gap - clearance) * blend;
          }
          // Preserve painted overlap. Ease into contact over the final 6 px.
          const room = Math.max(0, clearance);
          const band = Math.min(6, room);
          const excess = inward - (room - band);
          const coverage =
            (enabled('face') ? 1 - blend : 0) + (enabled('body') ? blend : 0);
          if (enabled(key) && approaching && excess > 0 && height < 850) {
            const give = band ? band * Math.tanh(excess / band) : 0;
            correction =
              d *
              (excess - give) *
              coverage *
              smooth((height - 310) / 50) *
              (1 - smooth((height - 830) / 20));
          }
          if (trace) {
            // Show the effective limit, including any overlap in the painted pose.
            trace.push({
              limit: point(head, x - d * room, v),
              edge: point(head, movingX + correction, movingY),
              correction,
              key,
            });
          }
        }
        offsets.set(y, correction);
        return correction;
      }
      if (traces) {
        for (let y = upper ? 315 : 490; y <= (upper ? 485 : 830); y += 5)
          contact(y, trace);
      }
      result[key] = (x, y) => {
        const [u, v] = hair[key](x, y);
        const correction = contact(y);
        return [u + correction * dx, v + correction * dy];
      };
    }
    if (traces) traces.push(trace);
  }
  return result;
}
