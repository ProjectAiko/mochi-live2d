import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutputWindow } from '../src/output-window.js';

function fakeBrowser(address, { blocked = false } = {}) {
  let listen;
  const popup = {
    closed: false,
    received: [],
    focus() {},
    postMessage: (message, origin) => popup.received.push([message, origin]),
  };
  const calls = [];
  const window = {
    location: new URL(address),
    addEventListener: (type, handler) => (listen = handler),
    open: (...args) => {
      calls.push(args);
      return blocked ? null : popup;
    },
  };
  const changes = [];
  const output = createOutputWindow({ window, onChange: (state) => changes.push(state) });
  const hear = (source, origin, data = { type: 'mochi-output', fresh: true }) => listen({ source, origin, data });
  return { output, popup, calls, changes, hear };
}

test('A window receives data once its page has called', () => {
  const { output, popup, calls, changes, hear } = fakeBrowser('https://example.com/mochi/?lang=ja#x');
  assert.equal(output.open(), true);
  assert.equal(calls[0][0], 'https://example.com/mochi/?mochi-output');
  assert.equal(calls[0][1], 'mochi-output');
  assert.match(calls[0][2], /popup/);
  assert.deepEqual(changes, []);

  hear(popup, 'https://evil.example');
  hear(popup, 'https://example.com', { type: 'other' });
  hear(popup, 'https://example.com', null);
  assert.deepEqual(changes, []);
  hear(popup, 'https://example.com');
  assert.deepEqual(changes, ['open']);
  output.send({ type: 'stop' });
  assert.deepEqual(popup.received, [[{ type: 'stop' }, 'https://example.com']]);

  // The page repeats itself while the editor has no pose to send.
  hear(popup, 'https://example.com', { type: 'mochi-output', fresh: false });
  assert.deepEqual(changes, ['open']);
  hear(popup, 'https://example.com');
  assert.deepEqual(changes, ['open', 'open'], 'a page loaded again starts over');

  output.check();
  assert.equal(changes.length, 2);
  popup.closed = true;
  output.check();
  output.check();
  assert.deepEqual(changes, ['open', 'open', 'closed']);
});

test('A window finds its editor again after the editor was loaded again', () => {
  const { changes, popup, hear, output } = fakeBrowser('https://example.com/');
  hear(popup, 'https://example.com', { type: 'mochi-output', fresh: false });
  assert.deepEqual(changes, ['open']);
  output.send({ type: 'stop' });
  assert.equal(popup.received.length, 1);
});

test('A local file only trusts the window it opened itself', () => {
  const { output, popup, changes, hear, calls } = fakeBrowser('file:///home/me/Mochi.html');
  hear(popup, 'null');
  assert.deepEqual(changes, []);
  output.open();
  assert.equal(calls[0][0], 'file:///home/me/Mochi.html?mochi-output');
  hear({}, 'null');
  assert.deepEqual(changes, []);
  hear(popup, 'null');
  assert.deepEqual(changes, ['open']);
  output.send({ type: 'stop' });
  assert.deepEqual(popup.received, [[{ type: 'stop' }, '*']]);
});

test('A blocked window is reported', () => {
  assert.equal(fakeBrowser('https://example.com/', { blocked: true }).output.open(), false);
});
