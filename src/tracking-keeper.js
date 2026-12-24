// Seconds. A joint that is hidden for a moment stays where it was. Then it goes
// back to rest.
const HOLD = 0.4;
const FADE = 0.6;

/**
 * Bridges the time in which a value cannot be seen, which is null.
 *
 * @returns {(next: number | null, seconds: number) => number}
 */
export function createKeeper() {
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
