import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { createAssembler } from '../src/live-protocol.js';
import { createOutput } from '../src/output.js';
import { TextUrl, createWindow, listeners, openEditor } from './open-editor.js';
import { until } from './until.js';

const PAGE = 'https://example.com/mochi/';

const picture = createCanvas(8, 8);
picture.getContext('2d').fillRect(2, 2, 4, 4);

// The part of OBS that the editor talks to.
function createObs() {
  const received = [],
    sources = {};
  const answers = {
    GetInputList: () => ({ inputs: Object.keys(sources).map((inputName) => ({ inputName })) }),
    GetInputSettings: ({ inputName }) => ({ inputSettings: { url: sources[inputName] } }),
    GetSourceActive: () => ({ videoShowing: true }),
    GetSourceScreenshot: () => ({ imageData: picture.toDataURL('image/png') }),
    GetCurrentProgramScene: () => ({ sceneName: 'Main' }),
    GetVideoSettings: () => ({ baseWidth: 1920, baseHeight: 1080 }),
    CreateInput({ inputName, inputSettings }) {
      sources[inputName] = inputSettings.url;
      return { sceneItemId: 1 };
    },
    CallVendorRequest: ({ requestData }) => void received.push(requestData.event_data),
  };
  class WebSocket {
    constructor(url) {
      obs.url = url;
      queueMicrotask(() => this.say(0, {}));
    }
    say(op, d) {
      this.onmessage({ data: JSON.stringify({ op, d }) });
    }
    send(text) {
      const { op, d } = JSON.parse(text);
      queueMicrotask(() => {
        if (op === 1) return this.say(2, {});
        const responseData = answers[d.requestType]?.(d.requestData ?? {});
        this.say(7, { requestId: d.requestId, requestStatus: { result: true }, responseData });
      });
    }
    close() {}
  }
  const obs = {
    WebSocket,
    received,
    sources,
    of: (type) => received.filter((message) => message.type === type),
    documents() {
      const assemble = createAssembler();
      return obs.of('part').map(assemble).filter(Boolean).map((text) => JSON.parse(text));
    },
  };
  return obs;
}

// The page in OBS, which gets what the editor sends. It waits for a character
// that never comes, so it moves without having to draw. Returns what viewers
// would see at that moment.
function createPage(received) {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const textures = Object.fromEntries(doc.parts.map(({ id }) => [id, createCanvas(1, 1)]));
  const page = createOutput({
    doc, textures, makeCanvas: createCanvas, canvas: createCanvas(8, 8), awaitsEditor: true,
  });
  let read = 0;
  return (now) => {
    for (; read < received.length; read++) if (received[read].type !== 'part') page.receive(received[read], now);
    page.frame(now);
    return page.pose;
  };
}

// The editor, connected to that OBS. Frames and ticks only come when a test
// asks for them, and so does the time.
async function openLive() {
  const obs = createObs(),
    page = {},
    saved = {};
  let now = 0,
    tick;
  const timers = {
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
    setInterval: (fn, ms) => setInterval(fn, ms).unref(),
    clearTimeout,
    clearInterval,
  };
  const window = {
    ...listeners(page),
    ...timers,
    location: new URL(PAGE),
    localStorage: { getItem: (key) => saved[key] ?? null, setItem: (key, text) => (saved[key] = text) },
  };
  class Worker {
    constructor() {
      tick = () => this.onmessage({});
    }
    postMessage() {}
  }
  const camera = { stopped: false, stop: () => (camera.stopped = true) };
  const mediaDevices = { getUserMedia: async () => ({ getTracks: () => [camera] }) };
  const editor = await openEditor({
    ...timers,
    window,
    localStorage: window.localStorage,
    navigator: { mediaDevices },
    Worker,
    WebSocket: obs.WebSocket,
    URL: TextUrl,
    performance: { now: () => now },
  });
  const { elements } = editor;
  elements.camVideo = Object.assign(createCanvas(320, 240), { play: async () => {} });
  elements.camOverlay = createCanvas(320, 240);
  // A stage without a size takes no time to draw. Asking for it is what counts.
  const { screen } = elements;
  let size = 0,
    drawn = 0;
  Object.defineProperty(screen, 'clientHeight', { get: () => (drawn++, size) });

  async function frame(ms = 16) {
    editor.tick((now += ms));
    await new Promise((resolve) => setImmediate(resolve));
  }
  await frame();
  elements.obsAddress.value = 'localhost';
  elements.obsForm.onsubmit({ preventDefault() {} });
  await until(() => elements.obsMessage.textContent && obs.documents().length);
  let show;
  return {
    ...editor, obs, page, saved, frame, camera,
    drawn: () => drawn,
    // Some seconds on air, picture by picture.
    async air(seconds) {
      show ??= createPage(obs.received);
      const poses = [];
      for (let i = 0; i < seconds * 60; i++) {
        await frame(1000 / 60);
        poses.push({ ...show(now) });
      }
      return poses;
    },
    async picture() {
      size = 640;
      await frame(0);
      size = 0;
      return screen.toBuffer('image/png');
    },
    // The browser gives no frames to a window that is covered.
    async cover(ms) {
      now += ms;
      tick();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test('Connecting puts the character into OBS, and every frame moves it', async () => {
  const { elements: e, obs, saved, frame } = await openLive();
  assert.equal(obs.url, 'ws://localhost:4455');
  assert.equal(e.obsStateText.textContent, '接続済み');
  assert.match(e.obsMessage.textContent, /まだありません/);
  assert.equal(obs.documents()[0].character, 'aiko');
  assert.doesNotMatch(JSON.stringify(saved), /password/i);

  e.obsAdd.onclick();
  await until(() => /表示されています/.test(e.obsMessage.textContent));
  assert.deepEqual(obs.sources, { 'Mochi Live2D': PAGE + '?mochi-output' });
  assert.equal(e.obsPicture.src, picture.toDataURL('image/png'));

  e.modeManual.onclick();
  // The idle motion fades out first.
  for (let i = 0; i < 20; i++) await frame();
  const yaw = e.poses.children[0].children[1];
  yaw.value = 17;
  yaw.oninput();
  await frame();
  await frame();
  assert.equal(obs.of('pose').at(-1).pose.yaw, 17);
});

test('Edits follow, and switching the physics off counts at once', async () => {
  const { elements: e, obs } = await openLive();
  const strength = e.params.children[0].children[1];
  strength.value = 1.7;
  strength.oninput();
  e.enabled.checked = false;
  e.enabled.onchange();
  await until(() => obs.of('options').at(-1).physics === false);
  await until(() => obs.documents().at(-1).settings.groups[e.group.value][0] === 1.7);
});

test('A face goes on top of the mouse and the camera instead of ending them', async () => {
  const { elements: e, obs, page, frame, picture, camera } = await openLive();
  e.stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 640 });
  e.modeMouse.onclick();
  page.pointermove({ clientX: 640, clientY: 320 });
  for (let i = 0; i < 60; i++) await frame();
  const calm = await picture();
  const status = e.status.textContent;
  const angry = e.exprBar.children.find(({ dataset }) => dataset.expr === 'angry');
  angry.onclick();
  for (let i = 0; i < 30; i++) await frame();
  assert.deepEqual(obs.of('expression'), [{ type: 'expression', name: 'angry' }]);
  assert.equal(e.status.textContent, status);
  assert.ok(obs.of('pose').at(-1).pose.yaw > 20, 'the head still follows the mouse');
  assert.ok(!calm.equals(await picture()));
  angry.onclick();
  await frame();
  assert.equal(obs.of('expression').at(-1).name, 'none');

  await e.modeCamera.onclick();
  angry.onclick();
  await frame();
  assert.deepEqual([camera.stopped, e.camBox.hidden], [false, false]);
  assert.equal(obs.of('expression').at(-1).name, 'angry');
  angry.onclick();
  await frame();

  // The idle motion goes on as well.
  e.modeIdle.onclick();
  angry.onclick();
  await frame();
  assert.match(e.status.textContent, /待機中/);
  assert.equal(obs.of('expression').length, 5);
  // By hand the same button sets the sliders.
  e.modeManual.onclick();
  e.exprBar.children[0].onclick();
  assert.equal(obs.of('expression').length, 5);
});

const valuesOf = (poses, key) => poses.map((pose) => pose[key]);
const farthestStep = (values) => Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i])));
const pressFace = (e, name) => e.exprBar.children.find(({ dataset }) => dataset.expr === name).onclick();

test('A face leaves the screen on air without a last swing', async () => {
  const { elements: e, air } = await openLive();
  for (const mode of [e.modeMouse, e.modeIdle]) {
    mode.onclick();
    for (const [name, key, value] of [['angry', 'brow', -1], ['shy', 'blush', 1], ['laugh', 'open', 0.92]]) {
      await air(0.6);
      pressFace(e, name);
      const on = valuesOf(await air(0.6), key);
      pressFace(e, name);
      const off = valuesOf(await air(0.6), key);
      const most = Math.max(...[...on, ...off].map((x) => x / value));
      assert.ok(most < 1.01, `${name} reaches ${most} of its ${key}`);
      assert.ok(on.at(-1) / value > 0.99 && Math.abs(off.at(-1)) < 0.01, name);
    }
  }
});

test('The character on air does not jump when somebody takes over', async () => {
  const { elements: e, obs, air } = await openLive();
  e.idleStyle.value = 'curious';
  e.idleStyle.onchange();
  for (const mode of ['modeManual', 'modeMouse', 'modeCamera']) {
    e.modeIdle.onclick();
    let last = 0;
    for (let i = 0; i < 90 && Math.abs(last) < 10; i++) last = (await air(0.2)).at(-1).yaw;
    assert.ok(Math.abs(last) >= 10, 'the head has not turned');
    await e[mode].onclick();
    const yaws = [last, ...valuesOf(await air(0.8), 'yaw')];
    assert.ok(farthestStep(yaws) < 3, `${mode}: ${yaws.slice(0, 12)}`);
    assert.ok(Math.max(...yaws.map((yaw) => yaw / last)) < 1.05, `${mode} swings`);
    assert.ok(Math.abs(yaws.at(-1)) < 1, `${mode} ends at ${yaws.at(-1)}`);
  }

  // The face that is on stays on when the sliders take it over.
  e.modeIdle.onclick();
  pressFace(e, 'angry');
  await air(0.6);
  const before = obs.of('stop').length;
  e.modeManual.onclick();
  const poses = await air(0.6);
  assert.equal(obs.of('stop').length, before + 1);
  for (const brow of valuesOf(poses, 'brow')) assert.ok(Math.abs(brow + 1) < 0.03, `the brows go to ${brow}`);
  assert.deepEqual([poses.at(-1).yaw, poses.at(-1).brow], [4, -1]);
  // Another face by hand takes the place of one that lies over the sliders.
  e.liveExpressions.children.find(({ dataset }) => dataset.name === 'sad').onclick();
  await air(0.6);
  pressFace(e, 'sad');
  for (const { brow } of await air(0.6)) assert.ok(Math.abs(brow - 0.95) < 0.03, `the brows go to ${brow}`);
});

test('What plays along with a take does not jump at its start and at its end', async () => {
  const { elements: e, air } = await openLive();
  const chosen = (bar, key, value) => bar.children.find(({ dataset }) => dataset[key] === value);
  chosen(e.tabs, 'tab', 'animation').onclick();
  e.keySeek.oninput({ target: { value: 100 } });
  e.keyTrack.value = 'armR';
  e.keyTrack.onchange();
  e.keyValue.value = 80;
  e.keyValue.oninput();
  e.keySet.onclick();
  for (const source of ['mouse', 'camera']) {
    e.rest.onclick();
    await e[source === 'mouse' ? 'modeMouse' : 'modeCamera'].onclick();
    await air(1);
    chosen(e.tabs, 'tab', 'animation').onclick();
    const arms = valuesOf(await air(0.1), 'armR');
    assert.ok(Math.abs(arms.at(-1)) < 0.01, `${source}: the arm hangs down, not at ${arms.at(-1)}`);
    e.recordStart.onclick();
    arms.push(...valuesOf(await air(1), 'armR'));
    assert.ok(Math.abs(arms.at(-1) - 80) < 0.01, `${source}: the arm plays along, and is at ${arms.at(-1)}`);
    e.recordStart.onclick();
    arms.push(...valuesOf(await air(1), 'armR'));
    assert.ok(Math.abs(arms.at(-1)) < 0.01, `${source}: the arm ends at ${arms.at(-1)}`);
    assert.ok(farthestStep(arms) < 12, `${source}: the arm jumps by ${farthestStep(arms)}`);
  }
});

test('Saving a face leaves the character where it stands', async () => {
  const { elements: e, downloads, air } = await openLive();
  e.save.onclick();
  const settings = JSON.parse(await downloads.pop().text());
  const keyframes = { bodyX: [[0, 0.8], [1000, 0.8]], bodyY: [[0, -0.3], [1000, -0.3]] };
  await e.file.onchange({ target: { files: [new Blob([JSON.stringify({ ...settings, keyframes })])] } });
  e.tabs.children.find(({ dataset }) => dataset.tab === 'animation').onclick();
  e.seek.oninput({ target: { value: '2' } });
  const place = async () => {
    const { bodyX, bodyY } = (await air(0.6)).at(-1);
    return [bodyX, bodyY].map((x) => Math.round(x * 100) / 100);
  };
  assert.deepEqual(await place(), [0.8, -0.3]);
  e.faceNew.onclick();
  assert.match(e.status.textContent, /スライダー/, 'there is no face to save yet');
  assert.deepEqual(await place(), [0.8, -0.3]);
  e.liveExpressions.children.find(({ dataset }) => dataset.name === 'angry').onclick();
  await air(0.6);
  e.faceNew.onclick();
  assert.match(e.status.textContent, /保存しました/);
  assert.deepEqual(await place(), [0.8, -0.3]);
});

test('Following the mouse, the character on air blinks and the slider stays still', async () => {
  const { elements: e, air } = await openLive();
  const lids = e.poses.children[5].children[1];
  e.modeMouse.onclick();
  await air(0.5);
  let widest = 0;
  for (let i = 0; i < 12; i++) {
    widest = Math.max(widest, ...valuesOf(await air(0.5), 'blink'));
    assert.equal(+lids.value, 0);
  }
  assert.ok(widest > 0.8, `the lids only get to ${widest}`);
});

test('The button of a face is lit while that face is on', async () => {
  const { elements: e } = await openLive();
  const lit = () =>
    e.exprBar.children.filter(({ classList }) => classList.contains('on')).map(({ dataset }) => dataset.expr);
  const angry = e.exprBar.children.find(({ dataset }) => dataset.expr === 'angry');
  const smile = e.liveExpressions.children.find(({ dataset }) => dataset.name === 'smile');
  e.modeManual.onclick();
  angry.onclick();
  assert.deepEqual(lit(), ['angry']);
  e.modeMouse.onclick();
  assert.deepEqual(lit(), [], 'the mouse has taken over');
  angry.onclick();
  assert.deepEqual(lit(), ['angry']);
  e.modeManual.onclick();
  assert.deepEqual(lit(), []);
  smile.onclick();
  assert.deepEqual(lit(), [], 'here the button would set the sliders');
  e.modeMouse.onclick();
  assert.deepEqual(lit(), ['smile']);
});

test('An overlay ends when the streamer takes over by hand', async () => {
  const { elements: e, obs, frame } = await openLive();
  const angry = e.exprBar.children.find(({ dataset }) => dataset.expr === 'angry');
  const [yaw] = e.poses.children.map((row) => row.children[1]);
  const takeOver = {
    manual: () => e.modeManual.onclick(),
    reset: () => e.rest.onclick(),
    slider: () => yaw.oninput(),
    face: () => (e.modeManual.onclick(), angry.onclick()),
  };
  for (const [name, act] of Object.entries(takeOver)) {
    e.modeMouse.onclick();
    angry.onclick();
    await frame();
    const before = obs.of('stop').length;
    act();
    await frame();
    assert.equal(obs.of('stop').length, before + 1, name);
  }
  // Nothing lies over the pose now, and OBS may show a face of its own.
  const before = obs.of('stop').length;
  e.modeIdle.onclick();
  assert.equal(obs.of('stop').length, before);
  // From the mouse to the camera and back it stays.
  e.modeMouse.onclick();
  angry.onclick();
  await e.modeCamera.onclick();
  e.modeMouse.onclick();
  assert.equal(obs.of('stop').length, before);
});

test('The character on air keeps following while layers are aligned', async () => {
  const { elements: e, obs, frame, camera } = await openLive();
  await e.modeCamera.onclick();
  const layers = e.tabs.children.find(({ dataset }) => dataset.tab === 'layer');
  layers.onclick();
  const before = obs.of('pose').length;
  for (let i = 0; i < 90; i++) await frame();
  assert.ok(obs.of('pose').length > before + 1);
  assert.equal(camera.stopped, false);

  // Without an output the front view needs no camera.
  e.obsLeave.onclick();
  layers.onclick();
  assert.equal(camera.stopped, true);
});

test('Low load rests the preview but not the output', async () => {
  const { elements: e, obs, frame, drawn } = await openLive();
  const run = async () => {
    const before = [drawn(), obs.of('pose').length];
    for (let i = 0; i < 60; i++) await frame(1000 / 60);
    return [drawn() - before[0], obs.of('pose').length - before[1]];
  };
  const [allPictures] = await run();
  assert.equal(allPictures, 60);
  e.liveLow.checked = true;
  e.liveLow.onchange();
  const [pictures, poses] = await run();
  assert.ok(pictures >= 8 && pictures <= 11, `${pictures} pictures`);
  assert.ok(poses >= 28 && poses <= 31, `${poses} poses`);
});

test('A covered window still moves the output and draws nothing', async () => {
  const { obs, frame, cover, drawn } = await openLive();
  await frame();
  const [pictures, poses] = [drawn(), obs.of('pose').length];
  await cover(50);
  assert.equal(obs.of('pose').length, poses, 'frames are not missing yet');
  for (let i = 0; i < 30; i++) await cover(60);
  assert.equal(obs.of('pose').length, poses + 30);
  assert.equal(drawn(), pictures);
  await frame();
  assert.equal(drawn(), pictures + 1);
});

// A browser that keeps no data for websites refuses even to hand out its storage.
test('The editor also starts where the browser blocks its storage', async () => {
  const window = createWindow({});
  Object.defineProperty(window, 'localStorage', {
    get() {
      throw new Error('blocked');
    },
  });
  const { elements: e } = await openEditor({ window, URL: TextUrl, performance });
  const views = [...e.liveViews.children];
  const lit = () => views.filter((b) => b.classList.contains('on')).map(({ dataset }) => dataset.view);
  assert.deepEqual(lit(), ['bust']);
  // A choice still counts until the page is closed.
  views.find(({ dataset }) => dataset.view === 'full').onclick();
  assert.deepEqual(lit(), ['full']);
});
