import { chance } from './chance.js';
import { MOUTHS, OPENINGS, TONGUE_ROOM } from './mouth-shapes.js';

// The lips are on their way for so long (s) on each side of a border between two sounds, but not for more than this share of one.
const REACH = 0.05;
const SHARE = 0.45;
// They get ready so long before a sound is heard.
const LEAD = 0.04;
// Lips that meet stay together for at least so long, or nobody would see it.
const PRESSED = 0.045;
// A shorter rest does not change the shape of the lips.
const LONG_REST = 0.15;
const BESIDE = 1;
// Syllables are not equally loud. This is how much of a mouth the quietest and the loudest one get to open it.
const QUIET = 0.8;
const LOUD = 1.08;

const smooth = (x) => x * x * (3 - 2 * x);
const reachOf = ({ from, to }) => Math.min(REACH, SHARE * (to - from));

// The value of spans that follow each other, which goes from one to the next around the border between them.
function follow(spans, key, seconds) {
  const n = Math.max(0, spans.findLastIndex(({ from }) => from <= seconds)),
    span = spans[n];
  const isArriving = n > 0 && seconds < span.from + reachOf(span),
    isLeaving = n < spans.length - 1 && seconds > span.to - reachOf(span);
  if (!isArriving && !isLeaving) return span[key];
  const [before, after] = isArriving ? [spans[n - 1], span] : [span, spans[n + 1]],
    start = before.to - reachOf(before),
    share = (seconds - start) / (after.from + reachOf(after) - start);
  return before[key] + (after[key] - before[key]) * smooth(Math.min(1, share));
}

// Gives the lips time to meet, which the sounds next to them lose.
function press(spans) {
  spans.forEach((span, n) => {
    const lack = PRESSED - (span.to - span.from);
    if (span.shape !== 'm' || lack <= 0) return;
    for (const [beside, side] of [[spans[n - 1], -1], [spans[n + 1], 1]]) {
      const taken = Math.min(lack / 2, SHARE * (beside.to - beside.from));
      if (side < 0) beside.to = span.from -= taken;
      else beside.from = span.to += taken;
    }
  });
  return spans;
}

function openingOf(sounds, n) {
  const { shape, loud = chance(n) } = sounds[n],
    force = QUIET + (LOUD - QUIET) * loud;
  if (MOUTHS[shape]) return Math.min(1, MOUTHS[shape].open * force);
  if (shape !== 'c') return OPENINGS[shape];
  const next = [...sounds.slice(n + 1), ...sounds.slice(0, n).reverse()].find((sound) => MOUTHS[sound.shape]);
  return next ? MOUTHS[next.shape].open * TONGUE_ROOM : 0;
}

// Only vowels and long rests have lips of their own. What is between two of them belongs to each by half.
function lipsOf(spans) {
  const own = spans
    .filter(({ shape, from, to }) => MOUTHS[shape] || (shape === 'rest' && to - from >= LONG_REST))
    .map(({ shape, from, to }) => ({ from, to, round: 0, mouthW: 0, ...MOUTHS[shape] }));
  return own.map((span, n) => ({
    ...span,
    from: n ? (own[n - 1].to + span.from) / 2 : span.from,
    to: own[n + 1] ? (span.to + own[n + 1].from) / 2 : span.to,
  }));
}

/**
 * How a mouth moves while it says something. It depends on the time alone, so it is the same at every frame rate.
 *
 * @param {{ shape: import('./mouth-shapes.js').Shape, seconds: number, at?: number, loud?: number }[]} sounds `at` is the place
 *   in the text, and `loud` goes from 0 to 1. Without it some are a little louder than others.
 */
export function createMouthTrack(sounds) {
  let end = 0;
  const said = sounds.map(({ shape, seconds, at = 0 }, n) => {
    const from = end;
    end += seconds;
    return { shape, at, from, to: end, open: openingOf(sounds, n) };
  });
  const rest = { shape: 'rest', at: Infinity, open: 0 },
    spans = [{ ...rest, from: -BESIDE, to: 0 }, ...said, { ...rest, from: end, to: end + BESIDE }];
  const opening = press(spans.map((span) => ({ ...span }))),
    lips = lipsOf(spans);

  return {
    /** How long it takes, in seconds. */
    seconds: end,
    /** @returns {{ open: number, round: number, mouthW: number }} the mouth so many seconds after the beginning */
    at(seconds) {
      const time = seconds + LEAD;
      return { open: follow(opening, 'open', time), round: follow(lips, 'round', time), mouthW: follow(lips, 'mouthW', time) };
    },
    /** When it gets to a place of the text, or to the next one that has a sound. */
    startOf: (place) => said.find(({ at }) => at >= place)?.from ?? end,
    /** When the next rest after a place of the text is over. */
    restAfter: (place) => said.find(({ at, shape }) => at > place && shape === 'rest')?.to ?? end,
  };
}
