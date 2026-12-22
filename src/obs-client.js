// A client for obs-websocket 5, the server built into OBS since version 28.
const DEFAULT_PORT = 4455;
const CONNECT_TIME = 5000;
const RETRY_TIME = 2000;
const REQUEST_TIME = 10000;
const NOT_READY_TIME = 250;
const NOT_READY = 207;
const AUTHENTICATION_FAILED = 4009;
const UNSUPPORTED_VERSION = 4010;
const HELLO = 0,
  IDENTIFY = 1,
  IDENTIFIED = 2,
  EVENT = 5,
  REQUEST = 6,
  RESPONSE = 7;
// General carries the broadcasts of other programs, Config the changes of the
// scene collection, Inputs the list of sources and the last one which of them
// are on screen.
const SUBSCRIPTIONS = 1 | 2 | 8 | (1 << 18);

export class ObsError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function hash(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

// Accepts "host", "host:port" and complete addresses.
function socketUrl(address) {
  const text = String(address).trim(),
    host = text.replace(/\/$/, '');
  const isComplete = /^wss?:\/\//i.test(text);
  if (!isComplete && /[\s/?#@]/.test(host)) return null;
  const url = isComplete ? text : 'ws://' + host + (/:\d+$/.test(host) ? '' : ':' + DEFAULT_PORT);
  try {
    new URL(url);
    return url;
  } catch {
    return null;
  }
}

const isThisComputer = (hostname) =>
  /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/.test(hostname);

// Browsers ask the user before a page from the internet may reach this computer
// or its network. Returns null when nobody has to be asked, otherwise a promise
// for granted, denied, prompt or unknown.
export function networkPermission(address, { location, navigator } = globalThis) {
  if (location?.protocol !== 'https:' || isThisComputer(location.hostname)) return null;
  const query = async (name) => (await navigator.permissions.query({ name })).state;
  return query(isThisComputer(new URL(address).hostname) ? 'loopback-network' : 'local-network')
    .catch(() => query('local-network-access'))
    .catch(() => 'unknown');
}

// States are off, connecting, asking, ready and retrying. A connection that
// worked once is retried until disconnect(), because OBS is often restarted in
// between.
export function createObsClient({
  WebSocket = globalThis.WebSocket,
  permissionFor = networkPermission,
  setTimeout = (...args) => globalThis.setTimeout(...args),
  clearTimeout = (timer) => globalThis.clearTimeout(timer),
  onState = () => {},
  onEvent = () => {},
} = {}) {
  const waiting = new Map();
  let state = 'off',
    socket = null,
    timer = null,
    wasReady = false,
    count = 0,
    url = '',
    password = '';

  function setState(next, error) {
    if (state === next && !error) return;
    state = next;
    onState(state, error);
  }

  function release() {
    const old = socket;
    socket = null;
    clearTimeout(timer);
    for (const { reject, timer: limit } of waiting.values()) {
      clearTimeout(limit);
      reject(new ObsError('closed'));
    }
    waiting.clear();
    return old;
  }

  function end(error) {
    release()?.close();
    setState('off', error);
  }

  async function identify(own, { authentication }) {
    const d = { rpcVersion: 1, eventSubscriptions: SUBSCRIPTIONS };
    if (authentication) {
      // Browsers only offer this on https, localhost and local files.
      if (!globalThis.crypto?.subtle) return end('secure');
      const secret = await hash(password + authentication.salt);
      d.authentication = await hash(secret + authentication.challenge);
      if (own !== socket) return;
    }
    own.send(JSON.stringify({ op: IDENTIFY, d }));
  }

  function settle({ requestId, requestStatus, responseData }) {
    const request = waiting.get(requestId);
    if (!request) return;
    waiting.delete(requestId);
    clearTimeout(request.timer);
    if (requestStatus.result) return request.resolve(responseData ?? {});
    const { code, comment } = requestStatus;
    request.reject(new ObsError(request.type + ': ' + (comment || code), code));
  }

  // OBS opens its port before it has loaded the scenes, and refuses every
  // request until then.
  async function begin(own) {
    clearTimeout(timer);
    const { code } = await ask('GetVersion').catch((err) => err);
    if (own !== socket) return;
    if (code === NOT_READY) {
      timer = setTimeout(() => begin(own), NOT_READY_TIME);
      return;
    }
    wasReady = true;
    setState('ready');
  }

  function receive(own, data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {}
    const d = message?.d;
    if (!d) return;
    if (message.op === HELLO) identify(own, d);
    else if (message.op === IDENTIFIED) begin(own);
    else if (message.op === EVENT) onEvent(d.eventType, d.eventData ?? {});
    else if (message.op === RESPONSE) settle(d);
  }

  function open() {
    let own;
    try {
      own = new WebSocket(url);
    } catch (err) {
      return end(err.name === 'SecurityError' ? 'blocked' : 'address');
    }
    socket = own;
    timer = setTimeout(() => lose(own), CONNECT_TIME);
    own.onmessage = ({ data }) => own === socket && receive(own, data);
    own.onclose = ({ code }) => lose(own, code);
    waitForUser(own);
  }

  // The connection goes on once the user has answered the browser.
  async function waitForUser(own) {
    const answer = await permissionFor(url);
    if (answer !== 'prompt' || own !== socket || state === 'ready') return;
    clearTimeout(timer);
    setState('asking');
  }

  // A page is not told why a connection failed, so the permission has to
  // explain it. There is no code when nothing happened at all.
  async function lose(own, code) {
    if (own !== socket) return;
    if (code === AUTHENTICATION_FAILED) return end('auth');
    if (code === UNSUPPORTED_VERSION) return end('version');
    const question = permissionFor(url),
      answer = question && (await question);
    if (own !== socket) return;
    if (['denied', 'prompt'].includes(answer)) return end('denied');
    if (!wasReady) return end(answer === 'unknown' && !code ? 'blocked' : 'unreachable');
    release()?.close();
    timer = setTimeout(open, RETRY_TIME);
    setState('retrying');
  }

  function connect(address, secret = '') {
    release()?.close();
    wasReady = false;
    password = secret;
    url = socketUrl(address);
    if (!url) return end('address');
    setState('connecting');
    open();
  }

  function ask(type, requestData) {
    const requestId = String(++count);
    return new Promise((resolve, reject) => {
      const limit = setTimeout(() => {
        waiting.delete(requestId);
        reject(new ObsError(type + ': no answer'));
      }, REQUEST_TIME);
      waiting.set(requestId, { type, resolve, reject, timer: limit });
      socket.send(JSON.stringify({ op: REQUEST, d: { requestType: type, requestId, requestData } }));
    });
  }

  return {
    connect,
    disconnect: () => end(),
    request: (type, data) => (state === 'ready' ? ask(type, data) : Promise.reject(new ObsError('closed'))),
    get state() {
      return state;
    },
  };
}
