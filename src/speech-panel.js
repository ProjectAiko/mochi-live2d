import { CLOSED } from './mouth-shapes.js';
import { createSpeaker } from './speaker.js';
import { SPEECH_RANGES, createSpeechSettings } from './speech-settings.js';
import { createSway } from './speech-sway.js';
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

// Somebody else moves the head in the other modes.
const SWAYING = ['idle', 'mouse'];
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
 * The line below the stage that makes the character speak, and the tab with the settings of its voice.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string, values?: object) => string,
 *   slider: (place: string, label: string, min: number, max: number, step: number, onChange: (to: number) => void) => Function,
 *   storage: Pick<Storage, 'getItem' | 'setItem'>,
 *   browser: typeof globalThis,
 *   editor: { lang: () => string, openTab: (name: string) => void },
 * }} page `editor` is what this needs from the rest of the page
 */
export function createSpeechPanel({ $, tr, slider, storage, browser, editor }) {
  const settings = createSpeechSettings(storage),
    voices = createVoices({ onChange: sync }, { program: () => $('voiceProgram').textContent, browser }),
    sway = createSway(),
    speaker = createSpeaker({ say: sayLine, onChange: sync, onFail: showError });
  let menu = [],
    listed = '',
    problem = '',
    // Begins the line that waits until the browser has found its voices.
    begin = null;

  function voiceNow() {
    const all = voices.list();
    return all.find(({ id }) => id === settings.now.voice) ?? usualVoice(all, editor.lang());
  }
  // Another voice would have to do until the browser has found the right one.
  function isFound() {
    const { id, lang } = voiceNow(),
      { voice } = settings.now;
    return !voices.isSearching || (voice ? id === voice : lang.split('-')[0] === editor.lang().split('-')[0]);
  }
  const nameOf = ({ name, isOnline }) => (isOnline ? tr('speech.online', { name: shortName(name) }) : shortName(name));

  function sayLine(text, events) {
    let line = null;
    begin = () => {
      const { rate, pitch, volume } = settings.now;
      begin = null;
      line = voices.say(text, { id: voiceNow().id, rate, pitch, volume }, events);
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

  // What has gone wrong, or where a download comes from. Somebody else learns that this computer asks for it.
  function showMessage() {
    const { state, isNew } = voices.download,
      isDownloading = !!voiceNow().isMade && state === 'loading' && isNew,
      message = problem || (isDownloading ? tr('speech.download') : '');
    // Screen readers read it out whenever it is set.
    if (message !== $('sayMessage').textContent) $('sayMessage').textContent = message;
  }

  function showError(reason = '') {
    const key = 'speech.error.' + reason,
      isKnown = tr(key) !== key,
      detail = reason === 'not-loaded' ? voices.download.reason : reason;
    problem = reason && tr(isKnown ? key : 'speech.error.other', { reason: detail });
    showMessage();
  }

  // Browsers let a page turn on its sound during a click, and a line that waits for others comes later.
  const wake = () => voiceNow().isMade && voices.wake();

  function say(text) {
    if (!text.trim()) return;
    showError();
    wake();
    if (!speaker.say(text, settings.now.rate)) showError('nothing');
  }

  // The menu stays as it is while nothing in it is different, so that nobody loses it while it is open.
  function syncMenu() {
    const groups = groupVoices(voices.list(), editor.lang()),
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

  function nameOnButton(voice) {
    const { state, progress } = voices.download;
    if (voice.isMade && state === 'loading') return tr('say.loading', { percent: Math.round(progress * 100) });
    return tr('say.voice', { name: isFound() ? nameOf(voice) : '…' });
  }

  function sync() {
    if (begin && isFound()) begin();
    const voice = voiceNow(),
      isBusy = speaker.state !== 'quiet';
    syncMenu();
    $('speechVoice').value = voice.id;
    $('speechAbout').textContent = tr(`speech.about.${voice.isMade ? 'made' : voice.isOnline ? 'online' : 'local'}`);
    sliders.pitch.disabled(!!voice.isMade);
    $('sayVoice').textContent = nameOnButton(voice);
    $('sayGo').textContent = tr(isBusy ? 'say.stop' : 'say.go');
    $('sayGo').classList.toggle('on', isBusy);
    showMessage();
  }

  const makeSlider = (place, key) =>
    slider(place, tr('speech.' + key), ...SPEECH_RANGES[key], (value) => settings.change({ [key]: value }));
  const sliders = Object.fromEntries(
    Object.entries(SLIDERS).flatMap(([place, keys]) => keys.map((key) => [key, makeSlider(place, key)])),
  );
  for (const [key, set] of Object.entries(sliders)) set(settings.now[key]);
  $('speechSways').checked = settings.now.sways;
  $('speechSways').onchange = () => settings.change({ sways: $('speechSways').checked });
  $('speechVoice').onchange = () => {
    settings.change({ voice: $('speechVoice').value });
    wake();
    showError();
    sync();
  };
  $('speechTry').onclick = () => {
    speaker.stop();
    say(sampleFor(voiceNow().lang));
  };

  $('sayForm').onsubmit = (event) => {
    event.preventDefault();
    say($('sayText').value);
    // The next line replaces this one, and Enter alone says it once more.
    $('sayText').select();
  };
  $('sayGo').onclick = () => (speaker.state === 'quiet' ? say($('sayText').value) : speaker.stop());
  $('sayVoice').onclick = () => editor.openTab('speech');
  // Some browsers go on speaking after a page is gone.
  browser.addEventListener?.('pagehide', () => speaker.stop());

  return {
    say,
    stop: speaker.stop,
    /** @param {number} dt the seconds that have passed */
    step(dt) {
      speaker.step(dt);
      const isMoving = settings.now.sways && speaker.state === 'speaking';
      sway.step(dt, isMoving ? { open: speaker.open, text: speaker.text } : null);
    },
    /** Lays the mouth and the movements of the head over a pose. It is the same object while nobody speaks. */
    cover(pose, mode) {
      const spoken = speaker.cover(pose, settings.now.opening);
      return SWAYING.includes(mode) ? sway.cover(spoken) : spoken;
    },
    translate() {
      for (const [key, set] of Object.entries(sliders)) set.label(tr('speech.' + key));
      showError();
      sync();
    },
  };
}
