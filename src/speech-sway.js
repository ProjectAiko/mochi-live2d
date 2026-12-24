import { chance } from './chance.js';
import { controls } from './keyframes.js';
import { clamp } from './motion.js';

// A phrase begins when the mouth opens this far after it has been closed for so long (s).
const OPENED = 0.15;
const PAUSE = 0.12;
// A nod lasts so long (s) until the head goes up again. A syllable that opens the mouth far may bring it about, but not each one.
const NOD = 0.15;
const STRESSED = 0.6;
const BETWEEN = 0.6;
const SOMETIMES = 0.4;
// How quickly the head goes where it wants to (1/s).
const PACES = { yaw: 4.5, pitch: 11, roll: 4, brow: 9 };
const KEYS = Object.keys(PACES);
const LIMITS = new Map(controls.map(([key, ...limits]) => [key, limits]));
// Nobody sees less than this.
const STILL = 0.004;

const REST = { yaw: 0, pitch: 0, roll: 0, brow: 0 };
const isQuestion = (text) => /[?？][」』）)】》”’"'！!]*$/.test(text);
const isLoud = (text) => /[!！][」』）)】》”’"']*$/.test(text);
const sideOf = (n, salt) => (chance(n, salt) < 0.5 ? -1 : 1);

// Where the head goes during a phrase. It mostly looks to the other side than before.
function aimFor(n, text) {
  const side = (n % 2 ? 1 : -1) * (chance(n, 1) < 0.8 ? 1 : -1),
    tilt = isQuestion(text) ? 4.6 : 1.2 + 2 * chance(n, 3);
  return {
    yaw: side * (2 + 3.5 * chance(n, 2)),
    pitch: 1.4 * chance(n, 4),
    roll: sideOf(n, 5) * tilt,
    brow: isQuestion(text) ? 0.36 : 0.18 * chance(n, 6),
  };
}

// Goes to `aim` without swinging back and forth. The result does not depend on the length of the steps.
function follow({ at, speed }, aim, dt, pace) {
  const left = Math.exp(-pace * dt),
    gap = at - aim,
    push = (speed + pace * gap) * dt;
  return { at: aim + (gap + push) * left, speed: (speed - pace * push) * left };
}

/** Moves a head along with a voice. It goes by the mouth and the text alone, so it does the same for every voice. */
export function createSway() {
  let head = Object.fromEntries(KEYS.map((key) => [key, { at: 0, speed: 0 }])),
    aim = REST,
    phrases = 0,
    syllables = 0,
    // Seconds since the mouth was open, since the last nod began, and how deep that one is.
    closed = Infinity,
    nodded = Infinity,
    depth = 0,
    wasStressed = false;

  function nod(size) {
    nodded = 0;
    depth = size;
  }

  function listen(open, text) {
    const force = isLoud(text) ? 1.4 : 1,
      isStressed = open > STRESSED;
    if (open > OPENED && closed > PAUSE) {
      aim = aimFor(++phrases, text);
      nod(force * (3.4 + 1.6 * chance(phrases, 7)));
    } else if (isStressed && !wasStressed && nodded > BETWEEN && chance(++syllables, 8) < SOMETIMES) {
      nod(force * (1.8 + 1.4 * chance(syllables, 9)));
    }
    wasStressed = isStressed;
  }

  return {
    /**
     * @param {number} dt the seconds that have passed
     * @param {{ open: number, text: string } | null} voice how far it opens the mouth, and the line that it says
     */
    step(dt, voice) {
      if (voice) listen(voice.open, voice.text);
      else aim = REST;
      closed = voice && voice.open > OPENED ? 0 : closed + dt;
      nodded += dt;
      const goal = { ...aim, pitch: aim.pitch - (voice && nodded < NOD ? depth : 0) };
      head = Object.fromEntries(KEYS.map((key) => [key, follow(head[key], goal[key], dt, PACES[key])]));
    },
    /** Lays the movement over a pose. It is the same object while the head is still. */
    cover(pose) {
      if (aim === REST && KEYS.every((key) => Math.abs(head[key].at) < STILL)) return pose;
      const moved = KEYS.map((key) => [key, clamp(pose[key] + head[key].at, ...LIMITS.get(key))]);
      return { ...pose, ...Object.fromEntries(moved) };
    },
  };
}
