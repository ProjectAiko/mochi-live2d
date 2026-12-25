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
  version = '30.2.3', others = {}, onAir = [],
} = {}) {
  const calls = [];
  const handlers = {
    GetVersion: () => ({ platform, obsVersion: version }),
    GetStudioModeEnabled: () => ({ studioModeEnabled: studio }),
    GetCurrentProgramScene: () => ({ currentProgramSceneName: Object.keys(scenes)[0] }),
    GetCurrentPreviewScene: () => ({ sceneName: Object.keys(scenes)[1] }),
    GetVideoSettings: () => ({ baseWidth: canvas[0], baseHeight: canvas[1] }),
    GetInputList: ({ inputKind }) => {
      assert.ok([undefined, 'browser_source'].includes(inputKind));
      const kinds = Object.entries(inputKind ? {} : others).map(([inputName, { kind }]) => [inputName, kind]),
        browsers = Object.keys(sources).map((inputName) => [inputName, 'browser_source']);
      const inputs = [...browsers, ...kinds].map(([inputName, unversionedInputKind]) => ({ inputName, unversionedInputKind }));
      return { inputs };
    },
    GetInputMute: ({ inputName }) => ({ inputMuted: !!others[inputName].isMuted }),
    GetSourceActive: ({ sourceName }) => ({ videoActive: onAir.includes(sourceName), videoShowing: true }),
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
    const { reroute_audio: _, ...picture } = sources['Mochi Live2D'];
    assert.deepEqual(picture, { url: OURS + '&voice', width, height, css: '' });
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

test('A new source has a voice, which the streamer hears through OBS as well', async () => {
  const lab = fakeObs();
  assert.equal(await lab.output.voice(), null, 'there is nothing that could have one');
  await lab.output.addToScene();
  const inputName = 'Mochi Live2D';
  assert.equal(lab.sources[inputName].reroute_audio, true);
  assert.deepEqual(lab.of('SetInputAudioMonitorType'), [{ inputName, monitorType: 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT' }]);
  assert.equal(await lab.output.voice(), 'on');
  // Some builds of OBS cannot play anything to the streamer. Viewers still hear it.
  const deaf = fakeObs();
  deaf.onRequest = (type) => {
    if (type === 'SetInputAudioMonitorType') throw new Error('not available');
  };
  assert.equal(await deaf.output.addToScene(), inputName);
});

test('A source without a voice stays silent until somebody wants it to speak', async () => {
  const chat = { url: 'https://chat.example/' };
  const old = { url: PAGE + 'old?mochi-output&view=face', width: 500 },
    lab = fakeObs({ sources: { Old: old, Chat: { ...chat } }, scenes: { Main: ['Old'] } });
  assert.equal(await lab.output.voice(), 'off');
  await lab.output.addToScene();
  assert.equal(lab.sources.Old.url, OURS + '&view=face');
  assert.equal(lab.of('SetInputAudioMonitorType').length, 0);

  await lab.output.setVoice(true);
  assert.deepEqual(lab.sources, { Old: { url: OURS + '&view=face&voice', width: 500, reroute_audio: true }, Chat: chat });
  assert.deepEqual(lab.of('SetInputAudioMonitorType').map(({ inputName }) => inputName), ['Old']);
  assert.equal(await lab.output.voice(), 'on');
  await lab.output.addToScene();
  assert.equal(lab.sources.Old.url, OURS + '&view=face&voice', 'it keeps its voice');

  // What the streamer has set in the mixer stays.
  await lab.output.setVoice(false);
  assert.deepEqual(lab.sources.Old, { url: OURS + '&view=face', width: 500, reroute_audio: true });
  assert.equal(await lab.output.voice(), 'off');
});

test('A line is said in OBS only if viewers hear it there, and only once', async () => {
  const sources = { Silent: { url: OURS }, Loud: { url: OURS + '&voice' } },
    desktop = { kind: 'wasapi_output_capture' };
  for (const [name, isHeard, voice, options] of [
    ['on air', true, 'on', { onAir: ['Loud'] }],
    ['in another scene', false, 'on', { onAir: ['Silent'] }],
    ['next to what is recorded', false, 'twice', { onAir: ['Loud', 'Desktop'], others: { Desktop: desktop } }],
    ['next to what is muted', true, 'on', { onAir: ['Loud', 'Desktop'], others: { Desktop: { ...desktop, isMuted: true } } }],
    ['with that in another scene', true, 'on', { onAir: ['Loud'], others: { Desktop: desktop } }],
    ['in an OBS that knows itself', true, 'on', { onAir: ['Loud', 'Desktop'], others: { Desktop: desktop }, version: '32.0.1' }],
    ['next to a microphone', true, 'on', { onAir: ['Loud', 'Mic'], others: { Mic: { kind: 'wasapi_input_capture' } } }],
    ['next to one program', true, 'on', { onAir: ['Loud', 'Game'], others: { Game: { kind: 'wasapi_process_output_capture' } } }],
  ]) {
    const { output } = fakeObs({ sources: structuredClone(sources), ...options });
    assert.deepEqual([await output.isHeard(), await output.voice()], [isHeard, voice], name);
  }
  assert.equal(await fakeObs({ sources: { Silent: { url: OURS } }, onAir: ['Silent'] }).output.isHeard(), false);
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
