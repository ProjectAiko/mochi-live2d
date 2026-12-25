/** So many letters can say what a character is like. */
export const LONGEST_PERSONA = 2000;

/**
 * What a character is like, as its file or the user says it. An AI gets to know this when it talks as the character.
 *
 * @param {unknown} text
 * @returns {string | undefined} nothing if nobody has said it
 */
export const readPersona = (text) => (typeof text === 'string' && text.trim() ? text.slice(0, LONGEST_PERSONA) : undefined);
