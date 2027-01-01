// One thing that an AI is asked for at a time. It can take a minute, so the page counts the seconds, and the user may stop it.
const SECOND = 1000;
// A number belongs to one question, also after the page was loaded again.
let latest = Math.floor(Math.random() * 1e9);

/**
 * @param {{ stop: (number: number) => Promise<void>, browser: Pick<typeof globalThis, 'setInterval' | 'clearInterval'>,
 *   onChange: () => void }} page `onChange` is also called every second while something is on its way
 */
export function createJob({ stop, browser, onChange }) {
  let current = null;

  function end() {
    if (current) browser.clearInterval(current.clock);
    current = null;
  }

  return {
    get isBusy() { return !!current; },
    get seconds() { return current?.seconds ?? 0; },
    /**
     * @template T
     * @param {(number: number) => Promise<T>} work
     * @returns {Promise<{ result?: T, problem?: unknown } | null>} null if nobody waits for it any longer
     */
    async run(work) {
      if (current) return null;
      const job = { number: ++latest, seconds: 0 };
      job.clock = browser.setInterval(() => {
        job.seconds++;
        onChange();
      }, SECOND);
      current = job;
      onChange();
      let outcome;
      try {
        outcome = { result: await work(job.number) };
      } catch (problem) {
        outcome = { problem };
      }
      if (current !== job) return null;
      end();
      return outcome;
    },
    /** Nobody waits any longer, whatever the program still does. */
    stop() {
      if (!current) return;
      const { number } = current;
      end();
      Promise.resolve(stop(number)).catch(() => {});
      onChange();
    },
  };
}
