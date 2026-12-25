const TURNS = ['yaw', 'pitch', 'roll', 'lean'];
const GAZE = ['gaze', 'gazeY'];
// Whatever moves one half of an arm decides about the other one as well, and about the hand. A hand on its own can turn or make a
// sign without the arm.
export const ARMS = ['R', 'L'].map((side) => ({ arm: ['arm' + side, 'elbow' + side], hand: ['wrist' + side, 'sign' + side] }));
export const MOUTH = ['open', 'round', 'mouthForm', 'mouthW', 'mouthX'];
const BROWS = ['brow', 'browR', 'browL'];
// Natural blinks go on under these, so the larger value wins.
const ADDED = ['blink', 'wink', 'winkL', 'eyeWide', 'cheekPuff', 'blush', 'shrugR', 'shrugL'];

/**
 * Lays a face over a pose that goes on moving underneath.
 *
 * @param {object} pose
 * @param {object} face the controls that the face decides about
 * @returns {object} another pose, which may be outside of the limits
 */
export function withFace(pose, face) {
  const worn = { ...pose },
    has = (key) => Object.hasOwn(face, key);
  for (const key of TURNS) worn[key] += face[key] ?? 0;
  for (const key of ADDED) worn[key] = Math.max(worn[key], face[key] ?? 0);
  // These only make sense together. A face without any of them leaves them alone.
  for (const group of [BROWS, MOUTH, ...ARMS.map(({ arm }) => arm)])
    if (group.some(has)) for (const key of group) worn[key] = face[key] ?? 0;
  for (const { arm, hand } of ARMS)
    for (const key of hand) worn[key] = face[key] ?? (arm.some(has) ? 0 : worn[key]);
  for (const key of [...GAZE, 'happyEye']) worn[key] = face[key] ?? worn[key];
  return worn;
}
