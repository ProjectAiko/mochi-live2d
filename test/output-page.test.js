import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createCanvas, Image } from '@napi-rs/canvas';
import { splitDocument } from '../src/live-protocol.js';
import { packVoice } from '../src/voice-document.js';
import { createSound } from './fake-sound.js';

const html = readFileSync('dist/index.html', 'utf8');
const PAGE = 'https://example.com/mochi/';

// The class that the script in the head sets before anything is shown.
function bootClasses(search) {
  const names = [];
  const documentElement = { classList: { add: (name) => names.push(name) } };
  const boot = html.match(/<script id="boot">([^<]+)<\/script>/)[1];
  runInNewContext(boot, { document: { documentElement }, location: { search }, URLSearchParams });
  return names;
}

// Runs the shipped bundle as an output page, in OBS or in a window of the editor.
async function openOutput({ search = '?mochi-output', opener, obsstudio, href = PAGE } = {}) {
  const events = {},
    warnings = [],
    { AudioContext, contexts } = createSound();
  const canvas = createCanvas(1, 1);
  const body = { style: {} };
  const elements = {
    model: { textContent: html.match(/id="model">([^<]+)<\/script>/)[1] },
    output: canvas,
    status: {},
  };
  let tick, fail, ready;
  const started = new Promise((resolve, reject) => ([ready, fail] = [resolve, reject]));
  const globals = {
    document: {
      body,
      documentElement: { classList: { contains: (name) => bootClasses(search).includes(name) } },
      getElementById: (id) => elements[id],
      createElement: () => createCanvas(1, 1),
    },
    location: new URL(href + search),
    devicePixelRatio: 2,
    innerWidth: 200,
    innerHeight: 160,
    addEventListener: (type, handler) => (events[type] = handler),
    requestAnimationFrame: (fn) => {
      tick = fn;
      ready();
    },
    setInterval: (fn) => (events.interval = fn),
    console: { error: fail, warn: (text) => warnings.push(text) },
    opener: opener ?? null,
    obsstudio,
    Image,
    URL,
    URLSearchParams,
    performance,
    structuredClone,
    atob,
    AudioContext,
    setTimeout: () => 0,
    clearTimeout() {},
  };
  globals.window = globals;
  runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1], globals);
  await started;
  return { canvas, body, events, warnings, globals, contexts, tick: (now) => tick(now) };
}

test('Only an address that asks for it opens the output page', () => {
  assert.deepEqual(bootClasses(''), []);
  assert.deepEqual(bootClasses('?lang=ja'), []);
  assert.deepEqual(bootClasses('?mochi-output'), ['is-output']);
  assert.deepEqual(bootClasses('?view=face&mochi-output'), ['is-output']);
  // The class has to be there before the styles, or the editor would flash up.
  assert.ok(html.indexOf('id="boot"') < html.indexOf('<style>'));
});

test('The output page draws only the character and obeys events from OBS', async () => {
  const { canvas, body, events, tick } = await openOutput({ search: '?mochi-output&view=face' });
  tick(1000);
  tick(1016);
  assert.deepEqual([canvas.width, canvas.height], [400, 320]);
  const pixel = (x, y) => canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
  assert.equal(pixel(2, 2), 0);
  assert.equal(pixel(200, 200), 255);

  events.mochi({ detail: { type: 'options', low: true, background: 'green' } });
  tick(1050);
  tick(1100);
  assert.deepEqual([canvas.width, canvas.height], [200, 160]);
  assert.equal(body.style.background, '#00ff00');
  assert.equal(events.message, undefined, 'nothing listens to other pages without an opener');
});

test('Only a page whose address asks for it says something aloud', async () => {
  const made = { samples: new Float32Array(800).fill(0.5), rate: 8000, phones: [['a', 10]], frameMs: 10 },
    line = splitDocument(packVoice(made, { volume: 0.5, opening: 1, wait: 0 }), undefined, 'voice');
  // OBS gives every message to all of its pages.
  const pages = await Promise.all(['?mochi-output&voice', '?mochi-output'].map((search) => openOutput({ search })));
  for (const { events } of pages) for (const detail of line) events.mochi({ detail });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(pages.map(({ contexts }) => contexts.length), [1, 0]);
  const [{ contexts: [{ sources }], events }] = pages;
  assert.deepEqual([sources.length, sources[0].buffer.length], [1, 800]);
  events.mochi({ detail: { type: 'hush' } });
  assert.equal(sources[0].isStopped, true);
});

test('An output window asks its editor for the character until poses arrive', async () => {
  const calls = [];
  const opener = { postMessage: (...args) => calls.push(args) };
  const { events, tick } = await openOutput({ opener });
  events.interval();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    [{ type: 'mochi-output', fresh: true }, 'https://example.com'],
    [{ type: 'mochi-output', fresh: false }, 'https://example.com'],
  ]);

  const pose = { type: 'pose', pose: { yaw: 10 } };
  events.message({ source: {}, origin: 'https://example.com', data: pose });
  events.message({ source: opener, origin: 'https://evil.example', data: pose });
  tick(performance.now());
  events.interval();
  assert.equal(calls.length, 3, 'strangers are not the editor');

  events.message({ source: opener, origin: 'https://example.com', data: pose });
  tick(performance.now());
  events.interval();
  assert.equal(calls.length, 3);
});
