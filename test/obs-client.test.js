import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createObsClient, networkPermission } from '../src/obs-client.js';
import { until } from './until.js';

const sha = (text) => createHash('sha256').update(text).digest('base64');
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Plays the server side of obs-websocket 5 for one client.
function fakeObs({ password = '', answer = () => ({}), permissionFor } = {}) {
  const sockets = [],
    timers = [];
  class Socket {
    bufferedAmount = 0;
    sent = [];
    constructor(url) {
      if (url.startsWith('ws://blocked')) throw Object.assign(Error('no'), { name: 'SecurityError' });
      this.url = url;
      sockets.push(this);
    }
    deliver(op, d) {
      this.onmessage({ data: JSON.stringify({ op, d }) });
    }
    hello() {
      this.deliver(0, {
        obsWebSocketVersion: '5.5.2',
        rpcVersion: 1,
        ...(password && { authentication: { challenge: 'CHALLENGE', salt: 'SALT' } }),
      });
    }
    send(text) {
      const { op, d } = JSON.parse(text);
      this.sent.push({ op, d });
      if (op === 1) {
        const right = sha(sha(password + 'SALT') + 'CHALLENGE');
        if (password && d.authentication !== right) return this.drop(4009, 'Authentication failed.');
        this.deliver(2, { negotiatedRpcVersion: 1 });
      }
      if (op === 6) {
        const { requestType, requestId, requestData } = d;
        const reply = answer(requestType, requestData);
        if (reply === undefined) return;
        const requestStatus = reply instanceof Error
          ? { result: false, code: Number(reply.message), comment: 'No source was found.' }
          : { result: true, code: 100 };
        this.deliver(7, { requestType, requestId, requestStatus, responseData: reply });
      }
    }
    drop(code, reason = '') {
      this.closed = true;
      this.onclose?.({ code, reason });
    }
    close() {
      if (!this.closed) this.drop(1000);
    }
  }
  const states = [],
    events = [];
  const client = createObsClient({
    WebSocket: Socket,
    permissionFor,
    setTimeout: (run, wait) => timers.push({ run, wait }) && timers.at(-1),
    clearTimeout: (timer) => timers.splice(timers.indexOf(timer), timers.includes(timer) ? 1 : 0),
    onState: (state, error) => states.push(error ? state + ':' + error : state),
    onEvent: (type, data) => events.push([type, data]),
  });
  const connect = async (text = 'right', url) => {
    client.connect(url ?? '127.0.0.1:4455', text);
    sockets.at(-1)?.hello();
    await until(() => ['ready', 'off'].includes(client.state));
  };
  return { client, sockets, timers, states, events, connect };
}

test('Connects with the password hashed as OBS expects and never sends it', async () => {
  const { client, sockets, states, connect } = fakeObs({ password: 'pä"ss' });
  await connect('pä"ss');
  assert.equal(client.state, 'ready');
  assert.deepEqual(states, ['connecting', 'ready']);
  assert.equal(sockets[0].url, 'ws://127.0.0.1:4455');
  assert.doesNotMatch(JSON.stringify(sockets[0].sent), /pä/);
});

test('Works without a password, and accepts a full address', async () => {
  const { client, sockets, connect } = fakeObs();
  await connect('', 'ws://192.168.0.20:4455/');
  assert.equal(client.state, 'ready');
  assert.equal(sockets[0].url, 'ws://192.168.0.20:4455/');
  assert.equal(sockets[0].sent[0].d.authentication, undefined);
});

test('Short addresses get the port that they leave out', async () => {
  for (const [address, url] of [
    ['localhost', 'ws://localhost:4455'],
    [' 192.168.0.20/ ', 'ws://192.168.0.20:4455'],
    ['192.168.0.20:80', 'ws://192.168.0.20:80'],
    ['[::1]', 'ws://[::1]:4455'],
    ['[::1]:4466', 'ws://[::1]:4466'],
    ['WS://192.168.0.20:80', 'WS://192.168.0.20:80'],
  ]) {
    const { sockets, connect } = fakeObs();
    await connect('', address);
    assert.equal(sockets[0]?.url, url);
  }
});

test('Tells a wrong password, a closed port, a blocked address and a bad address apart', async () => {
  const wrong = fakeObs({ password: 'right' });
  await wrong.connect('other');
  assert.deepEqual(wrong.states, ['connecting', 'off:auth']);
  assert.equal(wrong.timers.length, 0, 'a wrong password must not be tried again');

  const closed = fakeObs();
  closed.client.connect('127.0.0.1:4455', '');
  closed.sockets[0].drop(1006);
  assert.deepEqual(closed.states, ['connecting', 'off:unreachable']);

  const blocked = fakeObs();
  blocked.client.connect('blocked:4455', '');
  assert.deepEqual(blocked.states, ['connecting', 'off:blocked']);

  for (const address of ['', '   ', 'http://127.0.0.1', 'a b', 'ws://', '127.0.0.1/x', 'me@127.0.0.1', '127.0.0.1?x', '1:2:3'])
    assert.equal((() => {
      const bad = fakeObs();
      bad.client.connect(address, '');
      return bad.states.at(-1);
    })(), 'off:address', address);
});

test('A server that never answers is given up', () => {
  const { client, sockets, timers, states } = fakeObs();
  client.connect('10.0.0.1:4455', '');
  timers[0].run();
  assert.equal(sockets[0].closed, true);
  assert.deepEqual(states, ['connecting', 'off:unreachable']);
});

test('A page from the internet waits as long as the browser asks the user', async () => {
  const allowed = fakeObs({ permissionFor: async () => 'prompt' });
  allowed.client.connect('127.0.0.1:4455', '');
  await tick();
  assert.deepEqual(allowed.states, ['connecting', 'asking']);
  assert.equal(allowed.timers.length, 0);
  allowed.sockets[0].hello();
  await tick();
  assert.equal(allowed.client.state, 'ready');

  // After that, only a page that may still connect tries again by itself.
  allowed.sockets[0].drop(1006);
  await tick();
  assert.equal(allowed.states.at(-1), 'off:denied');
});

test('A refusal of the browser is told apart from an OBS that is closed', async () => {
  const outcome = async (answer, fail) => {
    const lab = fakeObs({ permissionFor: async () => answer });
    lab.client.connect('127.0.0.1:4455', '');
    await tick();
    fail(lab);
    await tick();
    return lab.states.at(-1);
  };
  const refuse = ({ sockets }) => sockets[0].drop(1006);
  assert.equal(await outcome('denied', refuse), 'off:denied');
  assert.equal(await outcome('granted', refuse), 'off:unreachable');
  assert.equal(await outcome('unknown', refuse), 'off:unreachable');
  // Older versions of Safari block the connection without a word.
  const nothing = ({ timers }) => timers[0].run();
  assert.equal(await outcome('unknown', nothing), 'off:blocked');
  assert.equal(await outcome('granted', nothing), 'off:unreachable');
});

test('Only pages from the internet need a permission', async () => {
  const asked = [];
  const older = {
    permissions: {
      async query({ name }) {
        asked.push(name);
        if (name !== 'local-network-access') throw new TypeError('unknown name');
        return { state: 'granted' };
      },
    },
  };
  const ask = (page, address, navigator = older) => networkPermission(address, { location: new URL(page), navigator });
  for (const page of ['http://127.0.0.1:8000/', 'https://localhost/', 'https://mochi.localhost/', 'file:///tmp/mochi.html'])
    assert.equal(ask(page, 'ws://127.0.0.1:4455'), null, page);
  assert.equal(await ask('https://example.com/', 'ws://localhost:4455'), 'granted');
  assert.deepEqual(asked, ['loopback-network', 'local-network-access']);
  await ask('https://example.com/', 'ws://192.168.0.20:4455');
  assert.equal(asked[2], 'local-network');
  assert.equal(await ask('https://example.com/', 'ws://127.0.0.1:4455', {}), 'unknown');
});

test('Answers find their request, and errors name what went wrong', async () => {
  const { client, connect } = fakeObs({
    answer: (type, data) => (type === 'GetVersion' ? { obsVersion: '30.2.3' } : type === 'Echo' ? data : Error('600')),
  });
  await connect('');
  const [version, echo] = await Promise.all([client.request('GetVersion'), client.request('Echo', { a: '漢' })]);
  assert.equal(version.obsVersion, '30.2.3');
  assert.deepEqual(echo, { a: '漢' });
  await assert.rejects(client.request('GetInputSettings', { inputName: 'x' }), (err) => err.code === 600 && /GetInputSettings/.test(err.message));
});

test('Pending requests fail when the connection drops, and it comes back by itself', async () => {
  const answer = (type) => (type === 'Slow' ? undefined : {});
  const { client, sockets, timers, states, connect } = fakeObs({ password: 'right', answer });
  await connect();
  const pending = client.request('Slow');
  sockets[0].drop(1006);
  await assert.rejects(pending, /closed/);
  assert.equal(client.state, 'retrying');
  await assert.rejects(client.request('GetVersion'), /closed/);

  // OBS is still starting: the port refuses once more, then answers.
  timers.shift().run();
  sockets[1].drop(1006);
  assert.equal(client.state, 'retrying');
  timers.shift().run();
  sockets[2].hello();
  await until(() => client.state === 'ready');
  assert.deepEqual(states, ['connecting', 'ready', 'retrying', 'ready']);
});

test('An OBS that is still loading its scenes is not ready yet', async () => {
  let isLoading = true;
  const { client, sockets, timers, states } = fakeObs({ answer: () => (isLoading ? Error('207') : {}) });
  client.connect('127.0.0.1:4455', '');
  sockets[0].hello();
  await tick();
  timers.shift().run();
  await tick();
  assert.equal(client.state, 'connecting');
  await assert.rejects(client.request('GetInputList'), /closed/);
  isLoading = false;
  timers.shift().run();
  await tick();
  assert.deepEqual(states, ['connecting', 'ready']);
  assert.equal(timers.length, 0);

  isLoading = true;
  client.connect('127.0.0.1:4455', '');
  sockets[1].hello();
  await tick();
  client.disconnect();
  assert.equal(timers.length, 0);
  assert.equal(client.state, 'off');
});

test('Disconnecting ends everything, even during a retry', async () => {
  const { client, sockets, timers, states, connect } = fakeObs();
  await connect('');
  client.disconnect();
  assert.equal(sockets[0].closed, true);
  assert.deepEqual(states.slice(-1), ['off']);
  assert.equal(timers.length, 0);

  await connect('');
  sockets[1].drop(1006);
  client.disconnect();
  assert.equal(timers.length, 0);
  assert.equal(client.state, 'off');
});

test('Starting again replaces the old connection without mixing them', async () => {
  const { client, sockets, states, connect } = fakeObs();
  await connect('');
  await connect('', '127.0.0.1:4466');
  assert.equal(sockets[0].closed, true);
  sockets[0].onclose?.({ code: 1006 });
  assert.equal(client.state, 'ready');
  assert.equal(states.at(-1), 'ready');
});

test('Events and unreadable messages', async () => {
  const { sockets, events, connect, client } = fakeObs();
  await connect('');
  sockets[0].deliver(5, { eventType: 'CustomEvent', eventIntent: 1, eventData: { mochi: { type: 'stop' } } });
  sockets[0].onmessage({ data: 'not json' });
  sockets[0].onmessage({ data: 'null' });
  sockets[0].deliver(7, { requestId: 'unknown', requestStatus: { result: true } });
  assert.deepEqual(events, [['CustomEvent', { mochi: { type: 'stop' } }]]);
  assert.equal(client.state, 'ready');
});
