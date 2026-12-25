import { readMessage } from '../src/live-protocol.js';
import { attachVideo } from './fake-camera.js';
import { createVoiceWorkers } from './fake-chibi.js';
import { createSound } from './fake-sound.js';
import { VOICES, createSpeech } from './fake-speech.js';
import { TextUrl, createWindow, openEditor } from './open-editor.js';

/** Where the page keeps the choices about the voice. */
export const SPEECH_KEY = 'mochi-speech-v1';
const STEP = 0.02;

/**
 * The editor with everything that a voice needs, and a window that shows the character to viewers. Nothing moves until a test lets
 * time pass. `globals` are more parts of a browser.
 */
export async function openSpeech({ voices = VOICES, saved = {}, lang = 'zh-TW', heard = {}, globals = {} } = {}) {
  const page = {},
    speech = createSpeech(voices),
    sound = createSound(),
    workers = createVoiceWorkers(heard),
    messages = [];
  let now = 0;
  const performance = { now: () => now },
    timers = {
      setTimeout: (act, ms) => setTimeout(act, ms).unref(), clearTimeout,
      setInterval: (act, ms) => setInterval(act, ms).unref(), clearInterval,
    };
  const window = {
    ...createWindow(page, saved), ...speech.globals, ...workers.globals, ...timers,
    AudioContext: sound.AudioContext, performance, Promise, ...globals,
  };
  const editor = await openEditor({
    window, performance, localStorage: window.localStorage, URL: TextUrl, navigator: { languages: [lang] }, ...timers, ...globals,
  });
  const { elements: e } = editor,
    output = { postMessage: (message) => messages.push(message) };
  attachVideo(e);
  e.filesPage.hidden = e.settingsModal.hidden = true;
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  page.message({ source: output, origin: 'https://example.com', data: { type: 'mochi-output', fresh: true } });
  // An output that has not answered yet gets no more poses.
  const run = async (seconds) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      editor.tick((now += STEP * 1000));
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  editor.tick(now);
  return {
    ...editor, e, page, saved, speech, sound, workers, run, heard, messages,
    // What viewers see.
    pose: () => readMessage(messages.findLast(({ type }) => type === 'pose')).pose,
    type(text) {
      e.sayText.value = text;
      e.sayForm.onsubmit({ preventDefault() {} });
    },
    settings: () => JSON.parse(saved[SPEECH_KEY]),
    async load() {
      for (let i = 0; i < 4; i++) await workers.settle();
    },
  };
}
