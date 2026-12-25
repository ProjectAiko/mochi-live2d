import { CLOSED } from './mouth-shapes.js';
import { createMouthTrack } from './mouth-track.js';
import { soundsOf } from './speech-sounds.js';
import { createWordClock } from './word-clock.js';

// An online voice has so long (s) to begin. A line that takes this many times as long as expected, and a while more, hangs.
const LONGEST_START = 8;
const HANGING = 3;
const WHILE = 10;
// Safari needs a moment (s) after a voice was stopped. It would take the end of that line for the end of the next one.
const CLEANING = 0.15;
// Some browsers do not tell that they have found their voices. They are asked again so often, with this break (ms).
const QUESTIONS = 12;
const BREAK = 400;
// These come from somebody who stops a voice. A few voices of macOS end all of their lines like this.
const STOPPED = ['interrupted', 'canceled'];

const languageOf = ({ lang }) => lang.replace('_', '-');
// An iPad says that it is a Mac, but no Mac has a screen to touch.
const isPhone = ({ platform, maxTouchPoints } = {}) => /^iP|^Mac/.test(platform) && maxTouchPoints > 1;

// A line ends once: by itself, because somebody stops it, or because it takes too long.
function createEnding(browser, giveUp) {
  let isDone = false,
    timer = null;
  const ending = {
    get isDone() {
      return isDone;
    },
    finish(tell) {
      if (isDone) return;
      isDone = true;
      browser.clearTimeout(timer);
      tell?.();
    },
    within(seconds, tell) {
      browser.clearTimeout(timer);
      // The next line begins as soon as the end of this one is told, so the voice has to be free by then.
      const end = () => {
        giveUp();
        tell();
      };
      timer = browser.setTimeout(() => ending.finish(end), seconds * 1000);
    },
  };
  return ending;
}

/**
 * The voices that a browser and its system bring along. Nobody gets to hear their sound but the person at the computer, so the
 * mouth goes by the text, and by the words that a voice tells while it speaks.
 *
 * @param {{ onChange: () => void }} events tells that `list` has changed
 * @param {typeof globalThis} browser
 */
export function createBrowserVoice({ onChange }, browser = globalThis) {
  const { speechSynthesis } = browser,
    voices = () => speechSynthesis?.getVoices() ?? [],
    now = () => browser.performance.now() / 1000,
    // The habits of each voice at the usual speed.
    habits = new Map();
  // Chrome forgets an utterance that nobody holds, and never tells its end.
  let held = null,
    stoppedAt = -Infinity,
    questions = speechSynthesis ? QUESTIONS : 0,
    isAwake = !speechSynthesis || !isPhone(browser.navigator);

  function beQuiet() {
    stoppedAt = now();
    speechSynthesis.cancel();
  }

  function askAgain() {
    if (!questions || voices().length) return;
    browser.setTimeout(() => {
      questions--;
      if (questions && !voices().length) askAgain();
      else onChange();
    }, BREAK);
  }
  speechSynthesis?.addEventListener?.('voiceschanged', () => onChange());
  askAgain();

  // Follows an utterance from its start to its end.
  function follow(utterance, { id, track, clock, ending }, { onStart, onEnd, onFail }) {
    const { rate } = utterance;
    let isHeard = false;
    utterance.onstart = () => {
      if (ending.isDone) return;
      isHeard = true;
      clock.start(now());
      ending.within((HANGING * track.seconds) / rate + WHILE, onEnd);
      onStart();
    };
    utterance.onboundary = ({ name, charIndex }) => {
      if (name !== 'sentence') clock.word(charIndex, now());
    };
    utterance.onend = () => {
      const learned = clock.learn(now());
      if (!ending.isDone) habits.set(id, { ...learned, pace: learned.pace / rate });
      ending.finish(onEnd);
    };
    utterance.onerror = ({ error }) =>
      ending.finish(isHeard && STOPPED.includes(error) ? onEnd : () => onFail(error || 'silent'));
    ending.within(LONGEST_START, () => onFail('silent'));
  }

  /**
   * @param {string} text
   * @param {{ id: string, rate: number, pitch: number, volume: number }} options
   * @param {{ onStart: () => void, onEnd: () => void, onFail: (reason: string) => void }} events
   * @returns {{ mouth: () => { open: number, round: number, mouthW: number }, stop: () => void }}
   */
  function say(text, { id, rate, pitch, volume }, events) {
    const voice = voices().find(({ voiceURI }) => voiceURI === id);
    if (!voice) {
      events.onFail('no-voice');
      return { mouth: () => CLOSED, stop() {} };
    }
    const lang = languageOf(voice),
      track = createMouthTrack(soundsOf(text, lang)),
      // Voices from the internet hardly ever tell their words.
      { pace = 1, hasWords } = habits.get(id) ?? (voice.localService ? {} : { hasWords: false }),
      clock = createWordClock(track, { pace: pace * rate, hasWords }),
      ending = createEnding(browser, beQuiet),
      utterance = Object.assign(new browser.SpeechSynthesisUtterance(text), { voice, lang, rate, pitch, volume });
    function speak() {
      if (ending.isDone) return;
      held = utterance;
      speechSynthesis.speak(held);
    }
    follow(utterance, { id, track, clock, ending }, events);
    const wait = stoppedAt + CLEANING - now();
    if (wait > 0) browser.setTimeout(speak, wait * 1000);
    else speak();
    return {
      mouth: () => track.at(clock.at(now())),
      stop() {
        if (!ending.isDone) ending.finish(beQuiet);
      },
    };
  }

  // Safari on a phone does not let a page speak later, unless it has done so during a click. Nobody hears this.
  function wake() {
    if (isAwake) return;
    isAwake = true;
    speechSynthesis.speak(Object.assign(new browser.SpeechSynthesisUtterance(' '), { volume: 0 }));
  }

  return {
    wake,
    /** Whether the browser may still find its voices. They are not there right after a page has been opened. */
    get isSearching() {
      return questions > 0 && !voices().length;
    },
    /** @returns {{ id: string, name: string, lang: string, isOnline: boolean }[]} */
    list: () =>
      voices().map((voice) => ({
        id: voice.voiceURI,
        name: voice.name,
        lang: languageOf(voice),
        isOnline: !voice.localService,
      })),
    say,
  };
}
