import { clamp, mix, ramp } from './motion.js';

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
// The usual angle of an arm that hangs down, for one that is somewhere else when
// a camera starts. An arm on a desk is within these limits.
const HANGING = 12;
const AT_REST = [-20, 45];
// The arms of the character already stand off by 19 degrees.
const LEVEL = 90 - 19;
// How far the picture can go without tearing apart.
const MOST_LEAN = 10;
const ARM = [-10, 90];
// The shoulders of somebody who talks move up and down by less than this share
// of their width, and in a shrug by more than that.
const SHRUG = [0.055, 0.13];
// A raised arm takes its shoulder along, which tilts the line of the shoulders by
// up to so many degrees. It counts between these angles of the arm.
const RAISED = 10;
const RAISING = [15, 40];
// Seconds. A joint that is hidden for a moment stays where it was. Then it goes
// back to rest, and after a while nobody is there.
const HOLD = 0.4;
const FADE = 0.6;
const GONE = 1.5;
// While the hand is next to the head, the arm sinks this slowly. A forearm that
// waves passes in front of the neck, where it raises the arm by much less.
const SINK = 0.8;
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

// Bridges the time in which a value cannot be seen.
function createKeeper() {
  let value = 0,
    missing = 0;
  return function keep(next, seconds) {
    if (next !== null) {
      missing = 0;
      return (value = next);
    }
    missing += seconds;
    if (missing > HOLD) value *= Math.exp(-seconds / FADE);
    return value;
  };
}

function createArm() {
  const keep = createKeeper();
  let shown = null;
  // How far the arm of the character is raised while its body stays upright.
  return function raise(lift, hand, rest, seconds) {
    if (lift === null) shown = null;
    else if (shown === null || lift >= shown) shown = lift;
    else shown += (lift - shown) * (1 - hand * Math.exp(-seconds / SINK));
    return keep(shown === null ? null : ((shown - rest) * LEVEL) / (90 - rest), seconds);
  };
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

  function restart() {
    rest = pose = readyAt = null;
    recent = [];
    missing = leaning = 0;
    parts = {
      lean: createKeeper(), shrugR: createKeeper(), shrugL: createKeeper(), armR: createArm(), armL: createArm(),
    };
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
  function move(body, gain, seconds) {
    const see = (of) => (body ? of(body) : null),
      arm = (part, side) => part(see((b) => b['lift' + side]), body?.['hand' + side] ?? 0, rest['lift' + side], seconds),
      [left, right] = [arm(parts.armR, 'Left'), arm(parts.armL, 'Right')],
      raised = see((b) => raisedOf(b, rest, { left, right })),
      shrug = (part, side) => clamp(part(see((b) => shrugOf(b, rest, side, raised)), seconds) * gain, 0, 1);
    const lean = clamp(parts.lean(see((b) => leanOf(b, rest, raised)), seconds) * gain, -MOST_LEAN, MOST_LEAN);
    leaning = gain ? lean / gain : 0;
    pose = {
      lean,
      // The body takes the arms along, but those of a person hang down as before.
      armR: clamp(left - lean, ...ARM),
      armL: clamp(right + lean, ...ARM),
      shrugR: shrug(parts.shrugR, 'Left'),
      shrugL: shrug(parts.shrugL, 'Right'),
    };
  }

  return {
    /** What the character does, or null while nobody is there. */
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
     * @param {{ bodyGain: number }} options
     * @param {number} seconds since the picture before
     */
    step(body, { bodyGain }, seconds) {
      remember(body, seconds);
      missing = body ? 0 : missing + seconds;
      if (!rest) find();
      take();
      if (rest && missing <= GONE) return move(body, bodyGain, seconds);
      pose = null;
      leaning = 0;
    },
  };
}
