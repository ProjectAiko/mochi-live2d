import { localFace } from './turns.js';
import { point, skinTorso } from './skeleton.js';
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

// Both layers use the same correction at their join. Translate a whole
// mesh row so a contact cannot flatten the strand or change its width.
export function constrainLocks(
  hair,
  rest,
  matrices,
  p,
  rig,
  turn,
  motion,
  traces,
) {
  const head = matrices.head;
  const result = { ...hair };
  for (const side of ['R', 'L']) {
    const d = side === 'R' ? -1 : 1;
    const offsets = new Map();
    function contact(y, trace) {
      if (y <= 310) return 0;
      if (offsets.has(y)) return offsets.get(y);
      const [edge, radius] = section(y, d);
      const key = (y <= 485 ? 'side' : 'mid') + side;
      const [x, v] = rest[key](edge, y);
      const [movingX, movingY] = hair[key](edge, y);
      let inward = d * (x - movingX);
      let correction = 0;
      const approaching = inward > 0;
      if (approaching || trace) {
        const blend = smooth((y - 465) / 100);
        const cheek =
          blend < 1 ? localFace(872 + d * radius, y, p, rig.depth)[0] : 0;
        // Compare in world X at the shoulder, converting the clearance
        // back to head-local pixels to account for head roll.
        let clearance = d * (x - cheek);
        if (blend > 0) {
          const body = skinTorso(
            matrices,
            875 + d * radius,
            y,
            p,
            rig,
            turn,
            motion,
          );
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
        if (approaching && excess > 0) {
          const give = band ? band * Math.tanh(excess / band) : 0;
          correction = d * (excess - give) * smooth((y - 310) / 50);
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
      const trace = [];
      for (let y = 315; y <= 830; y += 5) contact(y, trace);
      traces.push(trace);
    }
    for (const key of ['side' + side, 'mid' + side]) {
      result[key] = (x, y) => {
        const [u, v] = hair[key](x, y);
        return [u + contact(y), v];
      };
    }
  }
  return result;
}
