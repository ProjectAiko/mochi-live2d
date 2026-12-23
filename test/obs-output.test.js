import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRequest } from '../src/live-protocol.js';
import { createObsOutput } from '../src/obs-output.js';

const PAGE = 'https://example.com/mochi/';
const OURS = PAGE + '?mochi-output';
const PNG = 'data:image/png;base64,';

// A small OBS: scenes with items, browser sources and a canvas.
function fakeObs({
  canvas = [1920, 1080], sources = {}, scenes = { Main: [] }, studio = false, pictures = [], platform = 'windows',
} = {}) {
  const calls = [];
  const handlers = {
    GetVersion: () => ({ platform }),
    GetStudioModeEnabled: () => ({ studioModeEnabled: studio }),
    GetCurrentProgramScene: () => ({ currentProgramSceneName: Object.keys(scenes)[0] }),
    GetCurrentPreviewScene: () => ({ sceneName: Object.keys(scenes)[1] }),
    GetVideoSettings: () => ({ baseWidth: canvas[0], baseHeight: canvas[1] }),
    GetInputList: ({ inputKind }) => {
      assert.equal(inputKind, 'browser_source');
      return { inputs: Object.keys(sources).map((inputName) => ({ inputName })) };
    },
    GetInputSettings: ({ inputName }) => ({ inputSettings: sources[inputName] }),
    SetInputSettings: ({ inputName, inputSettings }) => void Object.assign(sources[inputName], inputSettings),
    GetSceneItemId: ({ sceneName, sourceName }) => {
      const at = scenes[sceneName].indexOf(sourceName);
      if (at < 0) throw Object.assign(new Error('not found'), { code: 600 });
      return { sceneItemId: at };
    },
    CreateInput: ({ sceneName, inputName, inputSettings }) => {
      if (inputName in sources) throw Object.assign(new Error('exists'), { code: 601 });
      sources[inputName] = { ...inputSettings };
      return { sceneItemId: scenes[sceneName].push(inputName) - 1 };
    },
    CreateSceneItem: ({ sceneName, sourceName }) => ({ sceneItemId: scenes[sceneName].push(sourceName) - 1 }),
    GetSourceScreenshot: () => {
      const picture = pictures.shift();
      if (picture instanceof Error) throw picture;
      return { imageData: picture ?? PNG + 'blank' };
    },
  };
  const request = async (type, data) => {
    calls.push([type, data]);
    lab.onRequest?.(type, data);
    return handlers[type]?.(data ?? {}) ?? {};
  };
  let waited = 0;
  const output = createObsOutput({
    request,
    page: PAGE,
    isBlank: async (picture) => picture === PNG + 'blank',
    wait: async (ms) => void (waited += ms),
  });
  const of = (type) => calls.filter(([t]) => t === type).map(([, d]) => d);
  const lab = { output, calls, sources, scenes, of, waited: () => waited };
  return lab;
}

test('Messages travel as an event for the browser sources', async () => {
  const { output, calls } = fakeObs();
  await output.send({ type: 'stop' });
  assert.equal(output.transparent, true);
  assert.deepEqual(calls, [
    ['CallVendorRequest', {
      vendorName: 'obs-browser',
      requestType: 'emit_event',
      requestData: { event_name: 'mochi', event_data: { type: 'stop' } },
    }],
  ]);
});

test('A new source stands in the middle of the lower edge of any canvas', async () => {
  // As wide as the canvas, because raised arms would be cut off otherwise.
  for (const [canvas, width, height, scale] of [
    [[1920, 1080], 1920, 1080, 1],
    [[1080, 1920], 1080, 1080, 1],
    [[3840, 2160], 2560, 1440, 1.5],
    [[1280, 720], 1280, 720, 1],
    [[1366, 768], 1365, 768, 1],
    [[1440, 1080], 1440, 1080, 1],
    [[3440, 1440], 2560, 1440, 1],
  ]) {
    const { output, sources, of } = fakeObs({ canvas });
    assert.equal(await output.addToScene(), 'Mochi Live2D');
    assert.deepEqual(sources['Mochi Live2D'], { url: OURS, width, height, css: '' });
    const [{ sceneItemTransform: place }] = of('SetSceneItemTransform');
    assert.deepEqual(place, {
      alignment: 8, positionX: canvas[0] / 2, positionY: canvas[1], scaleX: scale, scaleY: scale,
    });
  }
});

test('An existing source is used again instead of a second one', async () => {
  const sources = {
    Chat: { url: 'https://chat.example/?token=1&output=json' },
    Clock: {},
    File: { is_local_file: true, url: OURS },
    Aiko: { url: 'file:///old/Mochi.html?mochi-output&view=face', width: 500, height: 900 },
  };
  const here = fakeObs({ sources: structuredClone(sources), scenes: { Main: ['Chat', 'Aiko'] } });
  assert.deepEqual(await here.output.find(), ['Aiko']);
  assert.equal(await here.output.addToScene(), 'Aiko');
  assert.equal(here.of('CreateInput').length + here.of('CreateSceneItem').length, 0);
  assert.equal(here.of('SetSceneItemTransform').length, 0, 'the place the streamer chose stays');
  // It now shows this page, in the view it was made for.
  assert.equal(here.sources.Aiko.url, OURS + '&view=face');

  const elsewhere = fakeObs({ sources: structuredClone(sources), scenes: { Main: [], Other: ['Aiko'] } });
  assert.equal(await elsewhere.output.addToScene(), 'Aiko');
  assert.deepEqual(elsewhere.scenes.Main, ['Aiko']);
  assert.deepEqual(elsewhere.of('SetSceneItemTransform')[0].sceneItemTransform, {
    alignment: 8, positionX: 960, positionY: 1080,
  });

  const same = fakeObs({ sources: { Mine: { url: OURS } }, scenes: { Main: ['Mine'] } });
  await same.output.addToScene();
  assert.equal(same.of('SetInputSettings').length, 0, 'the page is not loaded again for nothing');
});

test('A name that is taken gets a number, and studio mode edits the preview', async () => {
  const { output, scenes } = fakeObs({
    // The names of pictures and other sources count as well.
    sources: { 'Mochi Live2D': { url: 'https://example.com/' }, 'Mochi Live2D 2': {} },
    scenes: { Live: [], Next: [] },
    studio: true,
  });
  assert.equal(await output.addToScene(), 'Mochi Live2D 3');
  assert.deepEqual(scenes, { Live: [], Next: ['Mochi Live2D 3'] });
});

test('Only the first browser source of all needs a restart, and only on a Mac', async () => {
  const chat = { Chat: { url: 'https://chat.example/' } };
  for (const [platform, sources, isNeeded] of [
    ['macos', {}, true],
    ['macos', chat, false],
    ['windows', {}, false],
    ['ubuntu', {}, false],
    [undefined, {}, false],
  ])
    assert.equal(await fakeObs({ platform, sources }).output.needsRestart(), isNeeded, platform);
});

test('Other failures of OBS are not hidden', async () => {
  const { output } = fakeObs({ scenes: { Main: [] } });
  const broken = createObsOutput({
    page: PAGE,
    request: async (type) => {
      if (type === 'GetInputList') return { inputs: [] };
      if (type === 'CreateInput') throw Object.assign(new Error('CreateInput: no'), { code: 700 });
      return { studioModeEnabled: false, currentProgramSceneName: 'Main', baseWidth: 10, baseHeight: 10 };
    },
  });
  await assert.rejects(broken.addToScene(), /CreateInput/);
  assert.deepEqual(await output.find(), []);
});

test('Reloading empties the pages before OBS loads them again', async () => {
  const lab = fakeObs({ sources: { A: { url: OURS }, B: { url: OURS + '&view=face' }, C: { url: PAGE } } });
  let waitedBefore;
  const refresh = (inputName) => ['PressInputPropertiesButton', { inputName, propertyName: 'refreshnocache' }];
  lab.onRequest = (type) => {
    if (type === 'PressInputPropertiesButton') waitedBefore ??= lab.waited();
  };
  await lab.output.reload();
  const acts = lab.calls.filter(([type]) => !type.startsWith('Get'));
  // A new setting would make OBS drop the picture, which some versions do not survive.
  assert.deepEqual(acts, [pageRequest({ type: 'clear' }), refresh('A'), refresh('B')]);
  assert.ok(waitedBefore >= 100, 'the page needs a moment to take its picture away');

  // All of them are empty by now, so one that has just been deleted must not stop the rest.
  lab.onRequest = (type, data) => {
    if (type === 'PressInputPropertiesButton' && data.inputName === 'A') throw new Error('A is gone');
  };
  lab.calls.length = 0;
  await assert.rejects(lab.output.reload(), /A is gone/);
  assert.deepEqual(lab.of('PressInputPropertiesButton').map(({ inputName }) => inputName), ['A', 'B']);
});

test('The picture check waits for a page that is loading and tells about one that does not appear', async () => {
  // Every look at an empty page is told, with the time and whether it is late.
  async function watch(lab, limit = 60000) {
    const blanks = [];
    const onBlank = (isLate) => blanks.push([lab.waited(), isLate]);
    return { picture: await lab.output.picture('A', () => lab.waited() < limit, onBlank), blanks };
  }
  assert.deepEqual(await watch(fakeObs({ pictures: [PNG + 'A'] })), { picture: PNG + 'A', blanks: [] });
  const loading = await watch(fakeObs({ pictures: [PNG + 'blank', new Error('not yet'), PNG + 'A'] }));
  assert.deepEqual(loading, { picture: PNG + 'A', blanks: [[0, false], [1000, false]] });
  // A server that only pretends to be OBS must not make the page load something.
  const strange = fakeObs({ pictures: Array(99).fill('https://example.com/picture.png') });
  assert.equal((await watch(strange, 20000)).picture, null);
  // A slow connection may still bring the page, so the check goes on with more patience.
  const failed = fakeObs(),
    { picture, blanks } = await watch(failed);
  assert.equal(picture, null);
  const late = blanks.filter(([, isLate]) => isLate);
  assert.equal(late.length, 1);
  assert.ok(late[0][0] >= 10000 && late[0][0] <= 20000, String(late));
  assert.ok(failed.of('GetSourceScreenshot').length < 30);
  // Whoever knows better can give up sooner.
  const hopeless = [];
  const isLate = (late) => hopeless.push(late);
  const lab = fakeObs();
  await lab.output.picture('A', () => lab.waited() < 20000, isLate, 3);
  assert.deepEqual(hopeless.slice(0, 4), [false, false, true, false]);
  const gone = fakeObs({ pictures: [new Error('closed')] });
  await assert.rejects(gone.output.picture('A'), /closed/);
});
