import { clamp } from './motion.js';
import { layerMatrix, pointBefore } from './skeleton.js';

// An arm and a hand each have a joint in their picture: the elbow and the wrist. The editor shows it as a dot between two bones,
// which can be dragged to where the layer should bend.

const JOINTS = {
  arm: { joint: 'elbow', labels: ['layer.elbowX', 'layer.elbowY'], find: 'layer.findElbow', hint: 'layer.elbowHint' },
  hand: { joint: 'wrist', labels: ['layer.wristX', 'layer.wristY'], find: 'layer.findWrist', hint: 'layer.wristHint' },
};
// The radius of the dot, and how close to its middle it can be grabbed, in pixels of the screen. A finger needs more room.
const DOT = 7;
const REACH = 14;
const ORANGE = '#f07d12';
const LOCKED = '#64748b';

/** Which joint a layer has and which arm it is a part of, with the texts of the editor for it. Most layers have none. */
export function jointOf(id) {
  const [, name, side] = id.match(/^(arm|hand)([RL])$/) ?? [];
  return name ? { ...JOINTS[name], arm: 'arm' + side } : null;
}

/** The ends of the two bones that meet at a joint, with the joint in between, or nothing if an arm does not have it. */
export function bonesAt({ shoulder, elbow, wrist, hand }, joint) {
  if (joint === 'elbow') return [shoulder, elbow, hand];
  return wrist && [elbow, wrist, hand];
}

/** Which place of its picture a layer shows at a place of the stage. There is nothing outside of the picture. */
export function placeIn(part, patch, [x, y]) {
  const [u, v] = pointBefore(layerMatrix(part, patch), x, y);
  return [clamp(Math.round(u), part.x, part.x + part.width), clamp(Math.round(v), part.y, part.y + part.height)];
}

/** How far the joint is from the pointer, if that is close enough to grab it. unit is the size of a pixel of the screen. */
export function gripOf([, joint], [x, y], unit) {
  const grip = [joint[0] - x, joint[1] - y];
  return Math.hypot(...grip) < REACH * unit ? grip : null;
}

/** Draws both bones as lines, and the dot where they meet. */
export function drawBones(c, bones, unit, isLocked) {
  const [from, joint, to] = bones,
    color = isLocked ? LOCKED : ORANGE;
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
    for (const place of bones) c.lineTo(...place);
    c.stroke();
    for (const place of [from, to]) dot(place, 2.5 + rim);
    dot(joint, DOT + rim);
  }
  c.restore();
}
