// The part of a browser that speaks. A test decides when a voice begins, gets to a word and is done.
export function createSpeech(voices = []) {
  const said = [],
    waiting = [],
    listeners = [];
  class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
    }
  }
  const speechSynthesis = {
    voices,
    cancelled: 0,
    getVoices: () => speechSynthesis.voices,
    addEventListener: (type, heard) => void listeners.push([type, heard]),
    speak(utterance) {
      said.push(utterance);
      waiting.push(utterance);
    },
    cancel() {
      speechSynthesis.cancelled++;
      for (const utterance of waiting.splice(0)) queueMicrotask(() => utterance.onerror?.({ error: 'canceled' }));
    },
  };
  return {
    globals: { speechSynthesis, SpeechSynthesisUtterance },
    speechSynthesis,
    said,
    /** The browser has found out which voices there are. */
    bring(found) {
      speechSynthesis.voices = found;
      for (const [type, heard] of listeners) if (type === 'voiceschanged') heard();
    },
    start: () => waiting[0].onstart({}),
    word: (charIndex, name = 'word') => waiting[0].onboundary({ name, charIndex }),
    end: () => waiting.shift().onend({}),
    fail: (error) => waiting.shift().onerror({ error }),
  };
}

export const VOICES = [
  { name: '美佳', lang: 'zh-TW', voiceURI: '美佳', localService: true, default: true },
  { name: 'Google 國語（臺灣）', lang: 'zh-TW', voiceURI: 'Google 國語（臺灣）', localService: false, default: false },
  { name: '婷婷', lang: 'zh-CN', voiceURI: '婷婷', localService: true, default: false },
  { name: 'Kyoko', lang: 'ja-JP', voiceURI: 'Kyoko', localService: true, default: false },
  { name: 'Samantha', lang: 'en_US', voiceURI: 'Samantha', localService: true, default: false },
];
