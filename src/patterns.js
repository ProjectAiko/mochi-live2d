// A condition on what stands in front of a match. It may have brackets of its own.
const BEHIND = /\(\?<[=!](?:\\.|\[(?:\\.|[^\]\\])*\]|\((?:\\.|[^()\\])*\)|[^()[\\])*\)/g;

function canLookBehind(Pattern) {
  try {
    return !!new Pattern('(?<=a)b');
  } catch {
    return false;
  }
}

/**
 * Makes a pattern that looks behind. Safari only learned that in 2023, and an older one does not even begin a script that has
 * such a pattern written in it. It gets one without the condition, which finds a little too much. That is fine for a feeling, but
 * not for words that a voice would leave out.
 *
 * @param {string} source
 * @param {string} flags
 * @param {typeof RegExp} [Pattern] what this browser makes patterns with
 */
export const patternFor = (source, flags, Pattern = RegExp) =>
  new Pattern(canLookBehind(Pattern) ? source : source.replace(BEHIND, ''), flags);
