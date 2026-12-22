// Browsers stop the animation frames of a covered window and slow its timers
// down to one per second. The timers of a worker go on. Each tick waits until
// the page is done with the last one, because a queue of them would freeze a
// page that needs longer than the interval.
const DONE = null;
const CODE = `let interval = 0, timer;
onmessage = ({ data }) => {
  if (data !== ${DONE}) interval = data;
  clearTimeout(timer);
  if (interval) timer = setTimeout(() => postMessage(0), interval);
};`;

export function createTicker(onTick, { Worker, Blob, URL } = globalThis) {
  let worker = null,
    current = 0;

  function start() {
    try {
      worker = new Worker(URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' })));
      worker.onmessage = () => {
        try {
          onTick();
        } finally {
          worker.postMessage(DONE);
        }
      };
    } catch {
      // Without a worker the outputs move by themselves while this page is hidden.
    }
  }

  return {
    // Milliseconds between two ticks, or zero to stop.
    run(interval) {
      if (interval === current) return;
      current = interval;
      if (!worker) start();
      worker?.postMessage(interval);
    },
  };
}
