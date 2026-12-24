import { documentId } from './live-protocol.js';

// The pictures of the built-in character that have been replaced since v0.4.0, by the id of their data URL.
const REPLACED = {
  armR: ['121xmmn35py', '270w2pe3n5z'],
  armL: ['1lo1drfxfds', 'aucox0qzwg'],
  body: ['xpt2mezij2', '177lhhp668e'],
};

/** Whether a picture was once the one that the built-in character has for a layer. */
export const wasBuiltIn = (id, url, replaced = REPLACED) => !!replaced[id]?.includes(documentId(url));
