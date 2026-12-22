import { outputUrl } from './live-protocol.js';

const NAME = 'mochi-output';
const SIZE = 720;

// The output page in a window of its own, for programs that capture windows.
// The page calls first, so nothing is sent to a window that shows another site.
export function createOutputWindow({ window, onChange }) {
  const { location } = window;
  // Browsers give every local file an origin of its own, which cannot be named.
  const isFile = location.protocol === 'file:';
  const origin = isFile ? '*' : location.origin;
  let target = null,
    isOpen = false;

  window.addEventListener('message', ({ source, origin: from, data }) => {
    if (data?.type !== 'mochi-output' || !source) return;
    if (isFile ? source !== target : from !== location.origin) return;
    if (isOpen && source === target && !data.fresh) return;
    target = source;
    isOpen = true;
    onChange('open');
  });

  return {
    send: (message) => target.postMessage(message, origin),
    // Returns false when the browser blocks the window.
    open() {
      const opened = window.open(outputUrl(location.href), NAME, `popup,width=${SIZE},height=${SIZE}`);
      if (!opened) return false;
      target = opened;
      opened.focus();
      return true;
    },
    // Browsers do not tell when another window closes.
    check() {
      if (!isOpen || !target.closed) return;
      isOpen = false;
      onChange('closed');
    },
  };
}
