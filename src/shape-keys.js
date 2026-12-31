// When a shape counts: always, in one of the directions of the head, or at one end of a slider. In between, it does so partly.
import { controls, picked } from './keyframes.js';
import { clamp } from './motion.js';
import { turnWeights, TURN_IDS } from './warp.js';

/** The key of what applies whatever the character does. Everything else adds something to it. */
export const ALWAYS = 'always';

const HIGHEST_ARM = 90;
const share = (value) => clamp(value || 0, 0, 1);
// The sleeve of a raised arm has the shape of a straight one. Its forearm turns the sleeve somewhere else, the more the elbow
// bends. A hand keeps its shape, as its signs are only shown with a bent elbow.
const BENT = 30;
const SLEEVE = /^(arm|cuff)[RL]$/;
const straight = (elbow, id) => (SLEEVE.test(id) ? 1 - share(Math.abs(elbow || 0) / BENT) : 1);
// Each eye can also close by itself. Whatever is not an eye only follows both of them.
const WINKS = { eyeR: 'wink', eyeL: 'winkL' };
// The directions of the head have keys of their own, a sign is another picture, and the settings of the wind are somewhere else.
const WITHOUT = ['yaw', 'pitch', 'wind', ...picked];
// What some ends of the sliders are called in the files that people have.
const NAMES = { 'blink+': 'blink', 'open+': 'open', 'lean-': 'leanLeft', 'lean+': 'leanRight', 'armR+': 'raiseR', 'armL+': 'raiseL' };
// What has to be there as well, or nobody would see what a slider does.
const ALONG = { round: { open: 0.6 } };
// How close some poses are, if it is not only the slider that tells.
const WEIGHTS = {
  blink: (pose, id) => share(pose.blink + (pose[WINKS[id]] ?? 0)),
  raiseR: (pose, id) => share(pose.armR / HIGHEST_ARM) * straight(pose.elbowR, id),
  raiseL: (pose, id) => share(pose.armL / HIGHEST_ARM) * straight(pose.elbowL, id),
};

function endOf(control, value) {
  if (!value) return null;
  const end = control + (value < 0 ? '-' : '+'), key = NAMES[end] ?? end;
  return { key, control, value, pose: { ...ALONG[control], [control]: value }, weigh: WEIGHTS[key] ?? ((pose) => share(pose[control] / value)) };
}

/** The sliders whose ends can have a shape. `low` is null if a slider begins where the character does nothing. */
export const SLIDERS = controls.filter(([control]) => !WITHOUT.includes(control))
  .map(([control, min, max]) => ({ control, min, max, low: endOf(control, min), high: endOf(control, max) }));
/** The poses that have a shape of their own: how the character gets there, and how close to it a part is now. */
export const POSES = Object.fromEntries(SLIDERS.flatMap(({ low, high }) => [low, high]).filter(Boolean).map((end) => [end.key, end]));
export const shapeKeys = () => [ALWAYS, ...TURN_IDS, ...Object.keys(POSES)];

/** Tells how much each key of a part counts in a pose. */
export function weigher(pose) {
  const turns = turnWeights(pose.yaw, pose.pitch);
  return (key, id) => {
    if (key === ALWAYS) return 1;
    return POSES[key]?.weigh(pose, id) ?? turns[TURN_IDS.indexOf(key)] ?? 0;
  };
}
