import { clamp } from './motion.js';
import { layerMatrix, pointBefore } from './skeleton.js';

// The editor shows the joints of an arm, with a dot at its elbow. The dot can be dragged to where the arm should bend.

// The radius of the dot, and how close to its middle it can be grabbed, in pixels of the screen. A finger needs more room.
const DOT = 7;
const REACH = 14;
const ORANGE = '#f07d12';
const LOCKED = '#64748b';

/** Which place of its picture a layer shows at a place of the stage. There is nothing outside of the picture. */
export function placeIn(part, patch, [x, y]) {
  const [u, v] = pointBefore(layerMatrix(part, patch), x, y);
  return [clamp(Math.round(u), part.x, part.x + part.width), clamp(Math.round(v), part.y, part.y + part.height)];
}

/** How far the elbow is from the pointer, if that is close enough to grab it. unit is the size of a pixel of the screen. */
export function gripOf({ elbow }, [x, y], unit) {
  const grip = [elbow[0] - x, elbow[1] - y];
  return Math.hypot(...grip) < REACH * unit ? grip : null;
}

/** Draws the upper arm and the forearm as lines, and the dot where they meet. */
export function drawJoints(c, { shoulder, elbow, hand }, unit, isLocked) {
  const color = isLocked ? LOCKED : ORANGE;
  const dot = (place, radius) => {
    c.beginPath();
    c.arc(...place, radius * unit, 0, 2 * Math.PI);
    c.fill();
  };
  c.save();
  Object.assign(c, { lineCap: 'round', lineJoin: 'round' });
  // The light rim makes the lines stand out on a dark sleeve.
  for (const [rim, ink] of [[1.5, '#fff'], [0, color]]) {
    Object.assign(c, { lineWidth: (2 + 2 * rim) * unit, strokeStyle: ink, fillStyle: ink });
    c.beginPath();
    for (const place of [shoulder, elbow, hand]) c.lineTo(...place);
    c.stroke();
    for (const place of [shoulder, hand]) dot(place, 2.5 + rim);
    dot(elbow, DOT + rim);
  }
  c.restore();
}
