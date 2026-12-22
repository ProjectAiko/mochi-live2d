import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createCanvas, Image } from '@napi-rs/canvas';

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
    warnings = [];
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
  };
  globals.window = globals;
  runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1], globals);
  await started;
  return { canvas, body, events, warnings, globals, tick: (now) => tick(now) };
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
