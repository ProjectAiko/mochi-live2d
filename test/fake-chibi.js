import { createJapaneseWork } from '../src/japanese-work.js';

const SIZES = { 'chibi-yomi': 600, 'chibi-yomi:words': 100, 'chibi-tts': 300 };

// The part of chibi-runtime that is used. `heard.lines` is what it was asked to say, and each letter takes ten frames. It takes as
// long to download as `heard.loading` does, unless the browser has kept it. A text with a "!" in it breaks the program for good.
export function createChibi(heard = {}) {
  Object.assign(heard, { lines: [], files: [] });
  const speaker = {
    frameMs: 10,
    speak(text, { voice, speed, durations }) {
      if (heard.isBroken || text.includes('!')) {
        heard.isBroken = true;
        throw new WebAssembly.RuntimeError('unreachable');
      }
      if (!/[\u3040-\u30ff]/.test(text)) throw new Error('chibi-tts reads Japanese sentences only.');
      heard.lines.push({ text, voice, speed });
      const symbols = ['<bos>', ...[...text].map(() => 'a'), '<eos>'],
        frames = durations({ sentence: text, symbols, frames: symbols.map(() => 10) });
      return { audio: new Float32Array(frames.length * 10 * 80).fill(0.5), sampleRate: 8000 };
    },
  };
  return {
    sizeOf: (name) => SIZES[name],
    async fetchModel(name, { cache, progress }) {
      heard.files.push({ name, cache });
      if (heard.isKept) return name;
      if (heard.isOffline) throw new Error('offline');
      progress(0.5);
      await heard.loading;
      progress(1);
      if (heard.isFull && cache) throw new Error('no room');
      return name;
    },
    async open(files) {
      heard.opened = files;
      heard.isBroken = false;
      return speaker;
    },
  };
}

// Workers that make Japanese speech with that. What they say waits until a test delivers it.
export function createVoiceWorkers(heard = {}) {
  const workers = [];
  class Worker {
    constructor([program]) {
      Object.assign(this, { program, isStopped: false, queue: [], asked: [] });
      this.work = createJapaneseWork(createChibi(heard), (message, moved = []) =>
        this.queue.push(structuredClone(message, { transfer: moved })),
      );
      this.work.load();
      workers.push(this);
    }
    postMessage(message) {
      this.asked.push(message);
      this.work.make(message);
    }
    terminate() {
      this.isStopped = true;
    }
  }
  const globals = {
    Worker,
    URL: { createObjectURL: (blob) => blob.parts },
    Blob: class { constructor(parts) { this.parts = parts; } },
  };
  // Lets everything happen that waits for nothing but itself.
  async function settle() {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      for (const worker of workers) for (const data of worker.queue.splice(0)) worker.onmessage({ data });
    }
  }
  return { workers, globals, settle };
}
