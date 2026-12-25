import { mix } from './motion.js';
import { CLOSED } from './mouth-shapes.js';
import { linesOf } from './speech-lines.js';

// The mouth goes over to a voice in so long (s), and back to what it did before.
const TAKE_OVER = 0.06;
const LET_GO = 0.12;
// It does not jump where a voice turns out to be further than expected.
const FOLLOW = 0.02;
// Nobody reads the rest of a text that is longer. The field of the page takes far less.
const LONGEST_TEXT = 10000;
// A voice has said this about a line that is not in its language. The next one may be.
const UNREADABLE = 'unreadable';
// A line without words shows its face for so long (s).
const SILENT = 1;
const SILENCE = { mouth: () => CLOSED, stop() {} };

const readWords = (text, pace) => linesOf(text, pace).filter(({ spoken }) => spoken);

/**
 * Says texts line by line and moves the mouth along.
 *
 * @param {{
 *   say: (line: string, events: { onStart: () => void, onEnd: () => void, onFail: (reason: string) => void }) =>
 *     { mouth: () => { open: number, round: number, mouthW: number }, stop: () => void },
 *   read?: (text: string, pace: number) => { spoken: string }[],
 *   onChange: () => void,
 *   onFail: (reason: string) => void,
 * }} means `say` starts a voice, `read` cuts a text into lines, and `onChange` tells that `state` or `text` is another one
 */
export function createSpeaker({ say, read = readWords, onChange, onFail }) {
  let waiting = [],
    current = null,
    // How much of the mouth belongs to the voice.
    share = 0,
    mouth = CLOSED;

  function stop() {
    const voice = current?.voice;
    waiting = [];
    current = null;
    voice?.stop();
    onChange();
  }

  function add(lines) {
    waiting = [...waiting, ...lines];
    if (!current && waiting.length) next();
  }

  function next() {
    const [script = null, ...others] = waiting,
      isSilent = !script?.spoken,
      line = script && { script, isHeard: isSilent, voice: isSilent ? SILENCE : null, left: isSilent ? SILENT : Infinity };
    waiting = others;
    current = line;
    onChange();
    if (!line || isSilent) return;
    // A line may tell something after it has been stopped.
    const whenCurrent = (act) => (reason) => line === current && act(reason);
    line.voice = say(script.spoken, {
      onStart: whenCurrent(() => {
        line.isHeard = true;
        onChange();
      }),
      onEnd: whenCurrent(next),
      onFail: whenCurrent((reason) => {
        if (reason === UNREADABLE) next();
        else stop();
        onFail(reason);
      }),
    });
  }

  return {
    /** @returns {'quiet' | 'preparing' | 'speaking'} */
    get state() {
      if (!current) return 'quiet';
      return current.isHeard ? 'speaking' : 'preparing';
    },
    /** How many lines wait for the one that is said. */
    get waiting() {
      return waiting.length;
    },
    /** What the voice reads. */
    get text() {
      return current?.script.spoken ?? '';
    },
    /** The line that is heard, as `read` gave it, or null. */
    get line() {
      return current?.isHeard ? current.script : null;
    },
    /** How far the voice opens the mouth. */
    get open() {
      return mouth.open;
    },
    /**
     * Says a text after those that wait already.
     *
     * @param {string} text
     * @param {number} pace the speed of the voice
     * @param {typeof read} cut cuts this text into lines instead of `read`
     * @returns {boolean} whether there is anything to say or to show in it
     */
    say(text, pace = 1, cut = read) {
      const lines = cut(text.slice(0, LONGEST_TEXT), pace);
      add(lines);
      return lines.length > 0;
    },
    /** Says lines that are cut already, after those that wait. */
    add,
    stop,
    /** @param {number} dt the seconds that have passed */
    step(dt) {
      if (current && (current.left -= dt) <= 0) next();
      const isHeard = !!current?.isHeard,
        target = isHeard ? current.voice.mouth() : CLOSED,
        follow = 1 - Math.exp(-dt / FOLLOW);
      share = isHeard ? Math.min(1, share + dt / TAKE_OVER) : Math.max(0, share - dt / LET_GO);
      mouth = Object.fromEntries(Object.entries(mouth).map(([key, value]) => [key, mix(value, target[key], follow)]));
    },
    /**
     * Lays the mouth over a pose. It is the same object while nobody speaks.
     *
     * @param {object} pose
     * @param {number} opening makes the mouth larger or smaller
     */
    cover(pose, opening = 1) {
      if (!share) return pose;
      const lips = { ...mouth, open: Math.min(1, mouth.open * opening) };
      return { ...pose, ...Object.fromEntries(Object.entries(lips).map(([key, value]) => [key, mix(pose[key], value, share)])) };
    },
  };
}
