// When a shape counts: always, in one of the directions of the head, or in a pose. In between, it does so partly.
import { clamp } from './motion.js';
import { turnWeights, TURN_IDS } from './warp.js';

/** The key of what applies whatever the character does. Everything else adds something to it. */
export const ALWAYS = 'always';

const FURTHEST_LEAN = 10;
const HIGHEST_ARM = 90;
const share = (value) => clamp(value || 0, 0, 1);
// The sleeve of a raised arm has the shape of a straight one. Its forearm turns the sleeve somewhere else, the more the elbow
// bends. A hand keeps its shape, as its signs are only shown with a bent elbow.
const BENT = 30;
const SLEEVE = /^(arm|cuff)[RL]$/;
const straight = (elbow, id) => (SLEEVE.test(id) ? 1 - share(Math.abs(elbow || 0) / BENT) : 1);
// Each eye can also close by itself. Whatever is not an eye only follows both of them.
const WINKS = { eyeR: 'wink', eyeL: 'winkL' };

/** The poses that have a shape of their own: how the character gets there, and how close to it a part is now. */
export const POSES = {
  blink: { pose: { blink: 1 }, weigh: (pose, id) => share(pose.blink + (pose[WINKS[id]] ?? 0)) },
  open: { pose: { open: 1 }, weigh: (pose) => share(pose.open) },
  leanLeft: { pose: { lean: -FURTHEST_LEAN }, weigh: (pose) => share(-pose.lean / FURTHEST_LEAN) },
  leanRight: { pose: { lean: FURTHEST_LEAN }, weigh: (pose) => share(pose.lean / FURTHEST_LEAN) },
  raiseR: { pose: { armR: HIGHEST_ARM }, weigh: (pose, id) => share(pose.armR / HIGHEST_ARM) * straight(pose.elbowR, id) },
  raiseL: { pose: { armL: HIGHEST_ARM }, weigh: (pose, id) => share(pose.armL / HIGHEST_ARM) * straight(pose.elbowL, id) },
};
export const shapeKeys = () => [ALWAYS, ...TURN_IDS, ...Object.keys(POSES)];

/** Tells how much each key of a part counts in a pose. */
export function weigher(pose) {
  const turns = turnWeights(pose.yaw, pose.pitch);
  return (key, id) => {
    if (key === ALWAYS) return 1;
    return POSES[key]?.weigh(pose, id) ?? turns[TURN_IDS.indexOf(key)] ?? 0;
  };
}
