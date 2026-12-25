import { chance } from './chance.js';
import { EXPRESSIONS, NO_EXPRESSION } from './expressions.js';
import { MOUTH, withFace } from './face-cover.js';
import { findFace } from './faces.js';
import { gestureAt, isOver, withGesture } from './gestures.js';
import { clampPose } from './live-protocol.js';
import { smooth } from './motion.js';
import { createSettling } from './settling.js';

// A feeling outlasts its words by so long (s), and it goes more slowly than it came.
const LINGER = 1.2;
const FADE = 0.7;

// The voice moves the lips. A face only decides how they rest: up or down at their ends. Between -0.7 and -0.3 the line of closed
// lips is too flat to be seen.
const LIPS = {
  smile: 0.6, happy: 0.8, laugh: 1, genki: 0.8, wink: 0.6, closed: 0.3, shy: 0.2,
  sad: -0.9, angry: -0.9, tsun: -0.85, surprised: -0.15, sleepy: -0.1,
};
// The mouth of a smile is most of it.
const MORE = { smile: { blush: 0.2, brow: 0.15 } };
// Whoever talks to somebody does not turn as far away as in a picture.
const TURNED = { yaw: 0.7, pitch: 0.7, roll: 0.7 };
// How far a face opens eyes that are half closed.
const LIFTS = { surprised: 0.9 };

// Nobody talks with closed eyes. These close for a moment (s) when the face comes, and some of them again now and then.
const SQUINTS = { happy: { first: 1, again: true }, laugh: { first: 1.4, again: true }, wink: { first: 0.8, again: false } };
const SLOT = 3.2;
const SQUINT = 0.75;
const LIDS = 0.14;
// Closed and laughing eyes are two drawings, and neither of them shows until the lids are a little further down than this.
const HIDDEN = 0.55;

// What the body does when a face comes. Joy only hops if it is loud.
const MOVES_ALONG = {
  surprised: () => 'startle',
  laugh: () => 'giggle',
  happy: ({ text }) => (/[!！]/.test(text) ? 'hop' : null),
};

function roleOf(name) {
  const own = Object.entries(EXPRESSIONS[name]).filter(([key]) => !MOUTH.includes(key)),
    turned = own.map(([key, value]) => [key, value * (TURNED[key] ?? 1)]);
  return { ...Object.fromEntries(turned), ...MORE[name], mouthForm: LIPS[name] };
}
const ROLES = Object.fromEntries(Object.keys(EXPRESSIONS).map((name) => [name, roleOf(name)]));

const closedFor = (t, length) => smooth(t / LIDS) * smooth((length - t) / LIDS);
// How far a face keeps the eyes closed that it closes.
function lidsAt(name, t, seed) {
  const squint = SQUINTS[name];
  if (!squint) return 1;
  if (t < squint.first) return closedFor(t, squint.first);
  if (!squint.again) return 0;
  const n = Math.floor((t - squint.first) / SLOT),
    start = squint.first + (n + 0.3 + 0.4 * chance(n, seed)) * SLOT;
  return closedFor(t - start, SQUINT);
}

function wear(pose, { name, values, since, seed }, time) {
  const lids = lidsAt(name, time - since, seed),
    { blink = 0, wink = 0 } = values,
    lifted = { ...pose, blink: pose.blink * (1 - (LIFTS[name] ?? 0)) };
  return withFace(lifted, { ...values, blink: blink * lids, wink: wink * lids });
}

/**
 * Acts the lines that a voice says: puts their faces on and makes their movements.
 *
 * @param {{ own?: () => { id: string, name: string, values: object }[] }} [character] `own` reads the faces that it has itself
 */
export function createActing({ own = () => [] } = {}) {
  const settling = createSettling();
  let time = 0,
    line = null,
    // The face of the last line that had one, what it looks like on screen, and the movement that is going on.
    face = null,
    shown = null,
    gesture = null,
    lines = 0,
    laughs = 0;

  // A face that belongs to the character can be changed or deleted at any time.
  const valuesOf = (name) => (Object.hasOwn(ROLES, name) ? ROLES[name] : (findFace(name, own())?.values ?? null));

  function move(name) {
    // Another one may be on its way.
    if (gesture) settling.cut();
    gesture = { name, since: time, side: chance(lines, 40) < 0.5 ? -1 : 1, ends: Infinity };
  }

  function end() {
    if (face) face = { ...face, until: Math.min(face.until, time + LINGER) };
    if (gesture) gesture = { ...gesture, ends: Math.min(gesture.ends, time - gesture.since) };
  }

  function begin(isTaken) {
    lines++;
    end();
    const isPlain = line.face === NO_EXPRESSION,
      isNew = !!line.face && !isPlain && line.face !== face?.name;
    if (isPlain) face = null;
    else if (isNew) face = { name: line.face, since: time, until: Infinity, seed: lines };
    else if (line.face) face = { ...face, until: Infinity };
    const act = line.act ?? (isNew && !isTaken ? MOVES_ALONG[line.face]?.(line) : null);
    if (act) move(act);
  }

  // Everything that changes the face is noticed here, so that nothing changes it all at once.
  function faceNow(isTaken) {
    if (face && time >= face.until) face = null;
    const values = face && !isTaken ? valuesOf(face.name) : null;
    if (values !== shown) settling.cut(values || isTaken ? undefined : FADE);
    shown = values;
    return values && { ...face, values };
  }

  // The eyes keep their drawing until nobody sees it change.
  function draw(pose, base) {
    if (pose === base || pose.blink + Math.max(pose.wink, pose.winkL) < HIDDEN) laughs = pose.happyEye;
    return pose.happyEye === laughs ? pose : { ...pose, happyEye: laughs };
  }

  return {
    /** Whether the head or the body makes a movement of its own. */
    get isMoving() {
      return !!gesture;
    },
    /**
     * @param {number} dt the seconds that have passed
     * @param {{ text: string, face: string | null, act: string | null } | null} next the line that is heard. It is the same
     *   object until it ends
     * @param {object} pose
     * @param {{ isTaken?: boolean }} user whether the user has chosen another face
     * @returns {object} the pose of the character. It is `pose` itself while there is nothing to act
     */
    step(dt, next, pose, { isTaken = false } = {}) {
      // Nothing came before the first frame.
      if (!time) settling.step(0, pose);
      time += dt;
      if (next !== line) {
        line = next;
        if (line) begin(isTaken);
        else end();
      }
      if (gesture && isOver(gesture.name, time - gesture.since, gesture.ends)) gesture = null;
      const worn = faceNow(isTaken);
      let target = worn ? wear(pose, worn, time) : pose;
      if (gesture) target = withGesture(target, gestureAt(gesture.name, time - gesture.since, gesture));
      const settled = settling.step(dt, target);
      return draw(settled === pose ? pose : clampPose(settled), pose);
    },
  };
}
