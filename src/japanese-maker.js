// A download that gets no further for so long (ms) has failed.
const PATIENCE = 30000;

/**
 * Makes Japanese speech on this computer, without holding up the page. The voice is downloaded once, when it is first needed.
 *
 * @param {{ onChange: () => void }} events tells that `state` or `progress` is another one
 * @param {{ program: () => string, browser?: typeof globalThis }} means `program` is src/japanese-worker.js as one script
 */
export function createJapaneseMaker({ onChange }, { program, browser = globalThis }) {
  // The lines that somebody waits for, by their number.
  const waiting = new Map();
  let worker = null,
    script = null,
    timer = null,
    now = { state: 'off', progress: 0, isNew: false, reason: '' },
    lines = 0;

  function change(next) {
    browser.clearTimeout(timer);
    if (next.state === 'loading') timer = browser.setTimeout(() => fail('timeout'), PATIENCE);
    now = { progress: 0, isNew: false, reason: '', ...next };
    onChange();
  }

  function fail(reason) {
    const told = now.state === 'ready' ? reason : 'not-loaded',
      lost = [...waiting.values()];
    worker?.terminate();
    worker = null;
    waiting.clear();
    change({ state: 'failed', reason });
    lost.forEach(({ reject }) => reject(new Error(told)));
  }

  function receive({ error, isReady, id, made, progress, isNew }) {
    if (error) return fail(error);
    if (isReady) {
      change({ state: 'ready', progress: 1 });
      return waiting.forEach(({ line }) => worker.postMessage(line));
    }
    if (id === undefined) return change({ state: 'loading', progress, isNew });
    const asked = waiting.get(id);
    waiting.delete(id);
    if (made) asked?.resolve(made);
    else asked?.reject(new Error('unreadable'));
  }

  function open() {
    const { Worker, Blob, URL } = browser;
    // The browser keeps every script that it gets, so all the workers share one.
    script ??= URL.createObjectURL(new Blob([program()], { type: 'text/javascript' }));
    const opened = new Worker(script);
    // What a worker has sent before it was ended may still arrive.
    opened.onmessage = ({ data }) => opened === worker && receive(data);
    opened.onerror = ({ message }) => opened === worker && fail(message || 'worker');
    return opened;
  }

  function start() {
    if (worker) return;
    try {
      worker = open();
    } catch (error) {
      return fail(error.message);
    }
    change({ state: 'loading' });
  }

  return {
    /** @returns {'off' | 'loading' | 'ready' | 'failed'} */
    get state() {
      return now.state;
    },
    /** How much has been downloaded, from 0 to 1. */
    get progress() {
      return now.progress;
    },
    /** Whether it is loading something that this browser has not kept, so that it comes from the network. */
    get isNew() {
      return now.isNew;
    },
    /** Why it has failed. */
    get reason() {
      return now.reason;
    },
    start,
    /**
     * @param {string} text
     * @param {{ voice: string, speed: number }} ways
     * @returns {{ made: Promise<import('./japanese-work.js').Made>, forget: () => void }} `made` fails with `unreadable` for a
     *   text without any Japanese, with `not-loaded` or `insecure`, or with what has broken. After `forget` nobody waits for it
     *   any more
     */
    make(text, { voice, speed }) {
      // Pages with an address such as http://192.168.0.2 may not calculate the hash that tells whether a file is the right one.
      if (browser.isSecureContext === false) return { made: Promise.reject(new Error('insecure')), forget() {} };
      const line = { id: ++lines, text, voice, speed },
        made = new Promise((resolve, reject) => waiting.set(line.id, { line, resolve, reject }));
      if (now.state === 'ready') worker.postMessage(line);
      else start();
      return { made, forget: () => void waiting.delete(line.id) };
    },
  };
}
