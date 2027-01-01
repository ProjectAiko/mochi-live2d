import { documentId } from './live-protocol.js';

// The pictures of the built-in character that have been replaced since v0.4.0, by the id of their data URL.
const REPLACED = {
  armR: ['121xmmn35py', '270w2pe3n5z'],
  armL: ['1lo1drfxfds', 'aucox0qzwg'],
  irisR: ['11ssfgg3zfz'],
  irisL: ['22sareirq1i'],
  body: ['xpt2mezij2', '177lhhp668e'],
  palm: ['26tkj91wcsi'],
  palmBack: ['exg0h5diio'],
  fist: ['1hmgu0p6blp'],
  fistBack: ['wyhb5azpeq'],
  point: ['qom2bnrpc6'],
  pointBack: ['wku95fn0f8'],
  peace: ['2ftoeumusks'],
  peaceBack: ['22o5s0sbcdd'],
  thumb: ['1eabwdzfm9'],
  thumbBack: ['jktshsneex'],
};

/** Whether a picture was once the one that the built-in character has for a layer. */
export const wasBuiltIn = (id, url, replaced = REPLACED) => !!replaced[id]?.includes(documentId(url));
