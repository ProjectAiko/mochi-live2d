// Codex is a program that can do more than draw, so it is told not to.
const FOR_CODEX = 'Use the built-in image generation tool exactly once to make one picture from the attached images, then reply with the single word DONE. Do not run any commands and do not make variants.\n\n';
const HOW_TO_DRAW = 'the user has signed in to Codex, in the list of AI programs above this conversation';

/**
 * The AI programs that are on this computer. Only the desktop program can start them, see desktop/src-tauri/src/bridge.js.
 * @param {{ programs: Function, ask: Function, draw: Function, stop: Function, signIn: Function }} desktop
 * @returns the same as `createWebAi`, without keys
 */
export const createLocalAi = ({ programs, ask, draw, stop, signIn }) => ({
  programs, ask, stop, signIn,
  draw: ({ number, text, pictures }) => draw({ number, text: FOR_CODEX + text, pictures }),
  howToDraw: HOW_TO_DRAW,
  hasKeys: false,
  isStale: false,
});
