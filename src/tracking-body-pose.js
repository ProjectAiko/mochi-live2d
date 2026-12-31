import { clamp, mix, ramp } from './motion.js';
import { ELBOW, HANGING, HIDDEN, createArm } from './tracking-arm.js';
import { createKeeper } from './tracking-keeper.js';

// So many seconds show how somebody sits when a camera starts, and as many of the
// last ones count when a calibration asks for it. A slow computer sees few
// pictures in them, but it takes some.
const SITTING = 0.5;
const PICTURES = 3;
// Whoever moves by more than this in that time has not sat down yet. These are
// shares of the shoulders. It also looks like that when the model begins with a
// part of somebody and has to find the rest. Nobody waits for more seconds than that.
const STILL = { size: 0.06, headX: 0.15, headY: 0.15 };
const MOST_WAITING = 4;
// An arm on a desk is within these limits. One that is somewhere else when a camera
// starts usually hangs down.
const AT_REST = [-20, 45];
// How far the picture can go without tearing apart.
const MOST_LEAN = 10;
// Higher than this, the wide sleeve stands across the face. The elbow does the rest.
const ARM = [-10, 45];
// The shoulders of somebody who talks move up and down by less than this share
// of their width, and in a shrug by more than that.
const SHRUG = [0.055, 0.13];
// A raised arm takes its shoulder along, which tilts the line of the shoulders by
// up to so many degrees. It counts between these angles of the arm.
const RAISED = 10;
const RAISING = [15, 40];
// Seconds without a body after which nobody is there.
const GONE = 1.5;
const RADIANS = Math.PI / 180;

// The middle of what is known about one number.
function usual(bodies, key) {
  const values = bodies.map((body) => body[key]).filter((value) => value !== null).sort((a, b) => a - b);
  return values[values.length >> 1] ?? null;
}

function restOf(seen) {
  const bodies = seen.map(({ body }) => body);
  const rest = Object.fromEntries(Object.keys(bodies[0]).map((key) => [key, usual(bodies, key)]));
  for (const key of ['liftLeft', 'liftRight'])
    if (rest[key] === null || rest[key] < AT_REST[0] || rest[key] > AT_REST[1]) rest[key] = HANGING;
  return rest;
}

function isStill(seen) {
  const { size } = seen.at(-1).body;
  return Object.entries(STILL).every(([key, most]) => {
    const values = seen.map(({ body }) => body[key]);
    return Math.max(...values) - Math.min(...values) < size * most;
  });
}

// The part of the tilt that a raised arm explains. People differ a lot in it, so it
// only ever makes a lean smaller.
function raisedOf(body, rest, { left, right }) {
  const tilt = body.tilt - rest.tilt,
    most = RAISED * ramp(tilt > 0 ? left : right, ...RAISING);
  return clamp(tilt, -most, most);
}

// Hips that were hidden at the start have nothing to be compared with.
const leanOf = (body, rest, raised) =>
  mix(body.tilt - rest.tilt - raised, body.axis - rest.axis, Math.min(body.hips, rest.hips));

function shrugOf(body, rest, side, raised) {
  const [neck, usualNeck] = [body['neck' + side], rest['neck' + side]];
  if (neck === null || usualNeck === null) return null;
  // Without hips, the necks were measured from a line that one shoulder has tilted.
  const up = Math.sin(raised * (1 - body.hips) * RADIANS) / 2;
  return ramp(usualNeck - neck + (side === 'Left' ? up : -up), ...SHRUG);
}

const armOf = (body, side) => Object.fromEntries(Object.keys(HIDDEN).map((key) => [key, body[key + side]]));

// The body takes the arms along, but those of a person hang down as before. What the
// shoulder of the character cannot do is left to its elbow.
function limbOf({ lift, bend }, lean) {
  const wanted = lift - lean,
    arm = clamp(wanted, ...ARM);
  return [arm, clamp(bend + Math.max(0, wanted - arm), ...ELBOW)];
}

/**
 * Turns the numbers of a body into the pose of the character. It finds out by
 * itself how somebody sits, and everything is a difference to that.
 */
export function createBodyTracker() {
  let rest = null,
    recent = [],
    clock = 0,
    since = 0,
    readyAt = null,
    missing = 0,
    pose = null,
    leaning = 0,
    parts = null;

  // Nobody is there, so nothing goes on from here.
  function letGo() {
    pose = null;
    leaning = 0;
    parts = {
      lean: createKeeper(), shrugR: createKeeper(), shrugL: createKeeper(), armR: createArm(), armL: createArm(),
    };
  }

  function restart() {
    rest = readyAt = null;
    recent = [];
    missing = 0;
    letGo();
  }
  restart();

  // The start of a camera, once somebody sits in front of it.
  function find() {
    const seen = clock - since;
    if (recent.length < PICTURES || seen < SITTING) return;
    if (seen > MOST_WAITING || isStill(recent)) rest = restOf(recent);
  }

  // A calibration on request. On a slow computer the last pictures are from before
  // it, when a hand was on its way to the button, so it waits for a newer one. One
  // that comes much later is no good either, after a tab was hidden for example.
  function take() {
    if (readyAt === null || clock < readyAt) return;
    const seen = recent.filter(({ at }) => at >= readyAt && at < readyAt + MOST_WAITING);
    readyAt = null;
    if (seen.length) rest = restOf(seen);
  }

  function remember(body, seconds) {
    clock += seconds;
    if (!recent.length) since = clock;
    const next = body ? [...recent, { body, at: clock }] : [];
    recent = next.filter(({ at }, i) => at > clock - SITTING || i >= next.length - PICTURES);
  }

  // The left side of the person is on the left of a mirror, where the character
  // has its right side.
  function move(body, { bodyGain: gain, arms: hasArms = true, painted }, seconds) {
    const see = (of) => (body ? of(body) : null),
      arm = (key, side) => parts[key](body ? armOf(body, side) : HIDDEN, rest['lift' + side], seconds, painted?.[key]),
      [left, right] = [arm('armR', 'Left'), arm('armL', 'Right')],
      raised = see((b) => raisedOf(b, rest, { left: left.lift, right: right.lift })),
      shrug = (part, side) => clamp(part(see((b) => shrugOf(b, rest, side, raised)), seconds) * gain, 0, 1);
    const lean = clamp(parts.lean(see((b) => leanOf(b, rest, raised)), seconds) * gain, -MOST_LEAN, MOST_LEAN);
    const [[armR, elbowR], [armL, elbowL]] = [limbOf(left, lean), limbOf(right, -lean)];
    leaning = gain ? lean / gain : 0;
    pose = {
      lean,
      shrugR: shrug(parts.shrugR, 'Left'),
      shrugL: shrug(parts.shrugL, 'Right'),
      ...(hasArms && { armR, elbowR, armL, elbowL }),
    };
  }

  return {
    /** What the character does, or null while nobody is there. The arms may be missing. */
    get pose() {
      return pose;
    },
    /** How many degrees of the lean of the person the character shows. */
    get leaning() {
      return leaning;
    },
    restart,
    /**
     * Takes this moment as the pose of somebody who does nothing.
     * @param {number} late seconds since the last picture
     */
    calibrate(late = 0) {
      readyAt = clock + late - SITTING;
      take();
    },
    /**
     * @param {ReturnType<typeof import('./tracking-body.js').measureBody>} body
     * @param {{ bodyGain: number, arms?: boolean, painted?: { armR: number, armL: number } }} options
     *   whether the arms follow as well, and in which directions the forearms of the character are painted
     * @param {number} seconds since the picture before
     */
    step(body, options, seconds) {
      remember(body, seconds);
      missing = body ? 0 : missing + seconds;
      if (!rest) find();
      take();
      if (rest && missing <= GONE) move(body, options, seconds);
      else if (pose) letGo();
    },
  };
}
