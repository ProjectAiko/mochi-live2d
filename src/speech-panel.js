import { CLOSED } from './mouth-shapes.js';
import { createSpeaker } from './speaker.js';
import { createActing } from './speech-acting.js';
import { createMarks } from './speech-marks.js';
import { createScript, scriptOf } from './speech-script.js';
import { SPEECH_RANGES, createSpeechSettings } from './speech-settings.js';
import { createSway } from './speech-sway.js';
import { createTagReader } from './speech-tags.js';
import { groupVoices, shortName, usualVoice } from './voice-list.js';
import { createVoices } from './voices.js';

// What a voice says to show how it sounds, by its language.
const SAMPLES = {
  ja: 'こんにちは！今日もよろしくね。',
  'zh-TW': '大家好！今天也請多多指教。',
  zh: '大家好！今天也请多多关照。',
  en: 'Hello! It is nice to see you again.',
};
const sampleFor = (lang) => SAMPLES[lang] ?? SAMPLES[lang.split('-')[0]] ?? SAMPLES.en;

// Somebody else moves the head and the face in the other modes.
const ACTED = ['idle', 'mouse'];
// The sliders by the place that they are in.
const SLIDERS = { speechSliders: ['rate', 'pitch', 'volume'], speechMouth: ['opening'] };

function nameOfLanguage(lang, page) {
  try {
    return new Intl.DisplayNames([page], { type: 'language' }).of(lang);
  } catch {
    // Browsers list what the voices of a system say about themselves.
    return lang;
  }
}

/**
 * The voice of the character, and the tab with its settings.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string, values?: object) => string,
 *   slider: (place: string, label: string, min: number, max: number, step: number, onChange: (to: number) => void) => Function,
 *   storage: Pick<Storage, 'getItem' | 'setItem'>,
 *   browser: typeof globalThis,
 *   stage: import('./stage-player.js').Stage | null,
 *   editor: { lang: () => string, languages: () => string[], faces: () => { id: string, name: string, values: object }[] },
 *   onChange: () => void,
 * }} page `stage` is where viewers hear the voice, `editor` is what this needs from the rest of the page, where `languages` are
 *   those that the user wants to hear, the best one first, and `onChange` tells that the voice or the line below the stage has changed
 */
export function createSpeechPanel({ $, tr, slider, storage, browser, stage, editor, onChange }) {
  const settings = createSpeechSettings(storage),
    voices = createVoices({ onChange: sync }, { program: () => $('voiceProgram').textContent, stage, browser }),
    readTag = createTagReader(editor.faces),
    acting = createActing({ own: editor.faces }),
    sway = createSway(),
    speaker = createSpeaker({ say: sayLine, read: readerOf(scriptOf), onChange: sync, onFail: showError }),
    marks = createMarks({
      bars: { faces: $('speechFaces'), moves: $('speechMoves') }, field: $('sayText'), tr, own: editor.faces,
    });
  const firstLanguage = () => editor.languages()[0] ?? editor.lang();
  let menu = [],
    listed = '',
    problem = '',
    // Begins the line that waits until the browser has found its voices.
    begin = null,
    isActing = false;

  function voiceNow() {
    const all = voices.list();
    return all.find(({ id }) => id === settings.now.voice) ?? usualVoice(all, editor.languages());
  }
  // Another voice would have to do until the browser has found the right one.
  function isFound() {
    const { id, lang } = voiceNow(),
      { voice } = settings.now;
    return !voices.isSearching || (voice ? id === voice : lang.split('-')[0] === firstLanguage().split('-')[0]);
  }
  const nameOf = ({ name, isOnline }) => (isOnline ? tr('speech.online', { name: shortName(name) }) : shortName(name));

  function readerOf(script) {
    return (text, pace) => script(text, { pace, voice: voiceNow().lang, readTag, isReading: settings.now.acts });
  }

  function sayLine(text, events) {
    let line = null;
    begin = () => {
      const { rate, pitch, volume, opening } = settings.now;
      begin = null;
      line = voices.say(text, { id: voiceNow().id, rate, pitch, volume, opening }, events);
    };
    if (isFound()) begin();
    return {
      mouth: () => line?.mouth() ?? CLOSED,
      stop() {
        begin = null;
        line?.stop();
      },
    };
  }

  const isLoading = () => !!voiceNow().isMade && voices.download.state === 'loading',
    progress = () => `${Math.round(voices.download.progress * 100)}%`,
    // Somebody else learns that this computer asks for the download.
    isDownloading = () => isLoading() && voices.download.isNew;

  function showError(reason = '') {
    const key = 'speech.error.' + reason,
      isKnown = tr(key) !== key,
      detail = reason === 'not-loaded' ? voices.download.reason : reason;
    problem = reason && tr(isKnown ? key : 'speech.error.other', { reason: detail });
    onChange();
  }

  // Browsers let a page turn on its sound during a click, and a line that waits for others comes later.
  function prepare() {
    showError();
    voices.wake(voiceNow().id);
  }

  function say(text) {
    if (!text.trim()) return;
    prepare();
    if (!speaker.say(text, settings.now.rate)) showError('nothing');
  }

  function sayInPieces() {
    prepare();
    const read = readerOf(createScript());
    return (piece) => void speaker.say(piece, settings.now.rate, read);
  }

  // The menu stays as it is while nothing in it is different, so that nobody loses it while it is open.
  function syncMenu() {
    const groups = groupVoices(voices.list(), firstLanguage()),
      page = editor.lang(),
      known = JSON.stringify([page, groups]);
    if (known === listed) return;
    listed = known;
    for (const group of menu) group.remove();
    menu = groups.map(({ lang, isMade, voices: some }) => {
      const group = Object.assign(document.createElement('optgroup'), {
        label: isMade ? tr('speech.made') : nameOfLanguage(lang, page),
      });
      group.append(...some.map((voice) => new Option(nameOf(voice), voice.id)));
      return group;
    });
    $('speechVoice').append(...menu);
  }

  const label = () =>
    isLoading() ? tr('say.loading', { progress: progress() }) : tr('say.voice', { name: isFound() ? nameOf(voiceNow()) : '…' });

  function sync() {
    if (begin && isFound()) begin();
    const voice = voiceNow();
    syncMenu();
    $('speechVoice').value = voice.id;
    $('speechAbout').textContent = tr(`speech.about.${voice.isMade ? 'made' : voice.isOnline ? 'online' : 'local'}`);
    sliders.pitch.disabled(!!voice.isMade);
    onChange();
  }

  const makeSlider = (place, key) =>
    slider(place, tr('speech.' + key), ...SPEECH_RANGES[key], (value) => settings.change({ [key]: value }));
  const sliders = Object.fromEntries(
    Object.entries(SLIDERS).flatMap(([place, keys]) => keys.map((key) => [key, makeSlider(place, key)])),
  );
  for (const [key, set] of Object.entries(sliders)) set(settings.now[key]);
  for (const [id, key] of [['speechSways', 'sways'], ['speechActs', 'acts']]) {
    $(id).checked = settings.now[key];
    $(id).onchange = () => settings.change({ [key]: $(id).checked });
  }
  $('speechVoice').onchange = () => {
    settings.change({ voice: $('speechVoice').value });
    prepare();
    sync();
  };
  $('speechTry').onclick = () => {
    speaker.stop();
    say(sampleFor(voiceNow().lang));
  };

  // Some browsers go on speaking after a page is gone.
  browser.addEventListener?.('pagehide', () => speaker.stop());

  return {
    say,
    /**
     * Begins a text that is still being written. Call it while a click is handled.
     *
     * @returns {(piece: string) => void} says the next sentences of it
     */
    sayInPieces,
    stop: speaker.stop,
    /** The language of the voice. As long as the browser is still looking for it, that is most likely the first one that the user wants. */
    get lang() {
      return isFound() ? voiceNow().lang : firstLanguage();
    },
    /** The voice that speaks. Only one that the page makes itself can be heard somewhere else. */
    get voice() {
      const { name, isMade } = voiceNow();
      return { name: shortName(name), isMade: !!isMade };
    },
    /** The name of the voice, or how far its download is. */
    get label() {
      return label();
    },
    /** What has gone wrong, or where a download comes from. */
    get message() {
      return problem || (isDownloading() ? tr('speech.download') : '');
    },
    /** How far the download is that the message is about. */
    get progress() {
      return !problem && isDownloading() ? progress() : '';
    },
    /** Whether somebody has something to say, which includes the moment before each line. */
    get isBusy() {
      return speaker.state !== 'quiet';
    },
    /** Whether a line moves the face or the head, in the modes that let it. */
    get isActing() {
      return isActing;
    },
    /**
     * Lets time pass and lays what the voice does over a pose: the face of its line, the mouth and the movements of the head.
     *
     * @param {number} dt the seconds that have passed
     * @param {object} pose
     * @param {{ mode: string, isTaken: boolean }} page whether the user has chosen another face
     * @returns {object} the pose of the character. It is `pose` itself while nobody speaks
     */
    step(dt, pose, { mode, isTaken }) {
      speaker.step(dt);
      // A line goes on in every mode, so that it is where it should be when somebody comes back to one that shows it.
      const acted = acting.step(dt, speaker.line, pose, { isTaken }),
        // One movement at a time.
        isSwaying = settings.now.sways && speaker.state === 'speaking' && !acting.isMoving;
      sway.step(dt, isSwaying ? { open: speaker.open, text: speaker.text } : null);
      const speak = (under) => speaker.cover(under, settings.now.opening),
        spoken = speak(acted),
        shown = sway.cover(spoken);
      isActing = acted !== pose || shown !== spoken;
      return ACTED.includes(mode) ? shown : speak(pose);
    },
    /** The character has other faces. */
    syncFaces: marks.sync,
    translate() {
      for (const [key, set] of Object.entries(sliders)) set.label(tr('speech.' + key));
      marks.sync();
      showError();
      sync();
    },
  };
}
