// Mouths that are open this far belong to the next vowel, by themselves and
// while the lips are round.
const WIDE_OPEN = 0.7;
const ROUND_OPEN = 0.45;
// Lips that are drawn apart this far say "i", if the mouth is not open much.
const SPREAD = 0.35;

/**
 * The Japanese vowel that a mouth looks like. All five of them are made of how
 * far it is open, how round it is and how wide.
 *
 * @param {{ open: number, round: number, mouthW: number }} pose
 * @returns {'a' | 'i' | 'u' | 'e' | 'o' | null} null for a closed mouth
 */
export function vowelOf({ open, round, mouthW }) {
  if (open <= 0) return null;
  if (round > 0.5) return open < ROUND_OPEN ? 'u' : 'o';
  if (open >= WIDE_OPEN) return 'a';
  return mouthW > SPREAD && open < ROUND_OPEN ? 'i' : 'e';
}
