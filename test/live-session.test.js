import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSession } from '../src/live-session.js';
import { createAssembler, documentId } from '../src/live-protocol.js';
import { Performer } from '../src/performer.js';
import { neutral } from '../src/motion.js';

const PAGE = 'https://example.com/mochi/';
const PNG = 'data:image/png;base64,';
// OBS keeps messages in a store of its own, which knows neither null nor lists
// of plain values.
function throughObs(value) {
  if (Array.isArray(value)) return value.filter((v) => v && typeof v === 'object').map(throughObs);
  if (typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([key, v]) => [key, throughObs(v)]),
  );
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};

// A session with a pretend OBS, a pretend window and a clock that is moved by hand.
function open({ sources = {}, showing = Object.keys(sources), blank = [], others = {} } = {}) {
  let listen,
    clock = 0,
    hooks;
  const timers = new Map();
  let id = 0;
  const window = {
    location: new URL(PAGE),
    performance: { now: () => clock },
    addEventListener: (type, handler) => (listen = handler),
    open: () => popup,
    setTimeout: (fn, ms) => (timers.set(++id, { fn, at: clock + ms }), id),
    setInterval: (fn, ms) => (timers.set(++id, { fn, at: clock + ms, every: ms }), id),
    clearTimeout: (key) => timers.delete(key),
    clearInterval: (key) => timers.delete(key),
  };
  const popup = { closed: false, focus() {}, received: [], postMessage: (m) => popup.received.push(m) };
  const advance = async (ms) => {
    await settle();
    const end = clock + ms;
    for (;;) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [key, timer] = next;
      clock = timer.at;
      if (timer.every) timer.at += timer.every;
      else timers.delete(key);
      timer.fn();
      await settle();
    }
    clock = end;
  };

  const received = [],
    requests = [];
  const answers = {
    GetInputList: ({ inputKind } = {}) => ({
      inputs: [...Object.keys(sources), ...(inputKind ? [] : Object.keys(others))].map((inputName) => ({
        inputName, unversionedInputKind: others[inputName] ? 'wasapi_output_capture' : 'browser_source',
      })),
    }),
    GetInputSettings: ({ inputName }) => ({ inputSettings: { url: sources[inputName] } }),
    SetInputSettings: ({ inputName, inputSettings: { url } }) => {
      if (url) sources[inputName] = url;
    },
    GetInputMute: ({ inputName }) => ({ inputMuted: others[inputName].isMuted }),
    GetSourceActive: ({ sourceName }) => {
      const isShowing = showing.includes(sourceName) || sourceName in others;
      return { videoShowing: isShowing, videoActive: isShowing };
    },
    GetSourceScreenshot: ({ sourceName }) => ({ imageData: PNG + (blank.includes(sourceName) ? 'blank' : sourceName) }),
    GetCurrentProgramScene: () => ({ sceneName: 'Main' }),
    GetVideoSettings: () => ({ baseWidth: 1920, baseHeight: 1080 }),
    CreateInput: ({ inputName, inputSettings }) => {
      sources[inputName] = inputSettings.url;
      showing.push(inputName);
      return { sceneItemId: 1 };
    },
  };
  const client = {
    state: 'off',
    connect: (...args) => requests.push(['connect', ...args]),
    disconnect: () => client.become('off'),
    async request(type, data) {
      if (client.state !== 'ready') throw new Error('closed');
      if (type === 'CallVendorRequest') received.push(throughObs(data.requestData.event_data));
      else requests.push([type, data]);
      if (answers[type] instanceof Error) throw answers[type];
      return answers[type]?.(data) ?? {};
    },
    become(state, error) {
      client.state = state;
      hooks.onState(state, error);
    },
    event: (type, data) => hooks.onEvent(type, data),
  };

  const performer = new Performer();
  const model = { project: null, settings: { n: 1 }, tracks: {}, calibrated: 0 };
  let changes = 0;
  const session = createLiveSession({
    window,
    performer,
    read: { character: () => model.project, settings: () => model.settings, tracks: () => model.tracks },
    isBlank: async (picture) => picture === PNG + 'blank',
    onChange: () => changes++,
    onCalibrate: () => model.calibrated++,
    createClient: (given) => ((hooks = given), client),
  });
  const documents = (messages) => {
    const assemble = createAssembler();
    return messages.filter((m) => m.type === 'part').map(assemble).filter(Boolean).map((text) => JSON.parse(text));
  };
  return {
    session, client, performer, model, advance, received, requests, popup, sources, others, showing, blank, answers, documents,
    changes: () => changes,
    call: (fresh = true) => listen({ source: popup, origin: 'https://example.com', data: { type: 'mochi-output', fresh } }),
    of: (type) => received.filter((m) => m.type === type),
  };
}

test('OBS gets the character on connecting and every edit after that', async () => {
  const { session, client, model, advance, received, documents, of } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  session.changed('settings');
  await advance(1000);
  assert.equal(received.length, 0);
  assert.equal(session.active, false);

  client.become('ready');
  await settle();
  assert.equal(session.active, true);
  assert.deepEqual(documents(received).at(-1), { format: 'mochi-live/1', character: 'aiko', settings: { n: 1 } });
  assert.deepEqual(session.state.obs, { state: 'ready', error: null, notice: 'shown', picture: PNG + 'Mochi', source: 'Mochi' });

  // A quick series of edits is sent as one.
  received.length = 0;
  for (let n = 2; n < 9; n++) {
    model.settings = { n };
    session.changed('settings');
    await advance(10);
  }
  await advance(300);
  assert.deepEqual(documents(received), [{ format: 'mochi-live/1', character: 'aiko', settings: { n: 8 } }]);

  // Another character is sent whole, then named by its settings.
  received.length = 0;
  model.project = { format: 'art' };
  session.changed('character');
  await advance(300);
  const [art, settings] = documents(received);
  assert.deepEqual(art, { format: 'art' });
  assert.equal(settings.character, documentId(JSON.stringify(art)));

  received.length = 0;
  session.pose({ ...neutral, yaw: 5 }, 5000);
  assert.deepEqual(of('pose'), [{ type: 'pose', pose: { yaw: 5 } }]);
  client.become('retrying');
  assert.equal(session.active, false);
  assert.equal(session.state.obs.picture, null);
});

test('The picture in the panel is taken again once a new character has arrived', async () => {
  const { session, client, model, advance, requests } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  client.become('ready');
  await settle();
  const pictures = () => requests.filter(([type]) => type === 'GetSourceScreenshot').length;
  const before = pictures();
  model.settings = { n: 2 };
  session.changed('settings');
  await advance(5000);
  assert.equal(pictures(), before, 'edits come too often for that');
  model.project = { format: 'art' };
  session.changed('character');
  await advance(5000);
  assert.equal(pictures(), before + 1);
  assert.equal(session.state.obs.notice, 'shown');
});

test('A page that was still loading gets everything once more', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output' }, blank: ['Mochi'] });
  lab.client.become('ready');
  await settle();
  assert.equal(lab.session.state.obs.notice, 'checking');
  assert.equal(lab.documents(lab.received).length, 1);
  await lab.advance(3000);
  lab.blank.length = 0;
  await lab.advance(1500);
  assert.equal(lab.session.state.obs.notice, 'shown');
  assert.equal(lab.documents(lab.received).length, 2);

  // One that does not appear is reported, and still gets everything later on.
  lab.blank.push('Mochi');
  lab.session.reload();
  await lab.advance(30000);
  assert.equal(lab.session.state.obs.notice, 'blank');
  assert.equal(lab.session.state.obs.source, 'Mochi');
  lab.received.length = lab.blank.length = 0;
  await lab.advance(6000);
  assert.equal(lab.session.state.obs.notice, 'shown');
  assert.equal(lab.documents(lab.received).length, 1);
});

test('OBS on a Mac has to start again after its first browser source', async () => {
  async function add({ platform, sources = {}, ...answers }) {
    const lab = open({ sources, blank: ['Mochi Live2D'] });
    const { CreateInput } = lab.answers;
    Object.assign(lab.answers, { GetVersion: () => ({ platform }), ...answers });
    // OBS tells about the new source before it answers.
    lab.answers.CreateInput = (data) => {
      const item = CreateInput(data);
      lab.client.event('InputCreated', data);
      return item;
    };
    lab.client.become('ready');
    await settle();
    lab.session.addToScene();
    return { ...lab, notice: async (ms) => (await lab.advance(ms), lab.session.state.obs.notice) };
  }
  const chat = { Chat: 'https://chat.example/' };
  for (const usual of [{ platform: 'windows' }, { platform: 'macos', sources: chat }]) {
    const { notice } = await add(usual);
    assert.equal(await notice(10000), 'checking');
    assert.equal(await notice(10000), 'blank');
  }

  const lab = await add({ platform: 'macos' });
  assert.equal(await lab.notice(4000), 'checking');
  assert.equal(await lab.notice(6000), 'restart');
  assert.equal(lab.session.state.obs.source, 'Mochi Live2D');
  // Nothing in the editor helps.
  lab.session.reload();
  assert.equal(await lab.notice(10000), 'restart');
  lab.session.addToScene();
  assert.equal(await lab.notice(10000), 'restart');
  // If OBS has started again and the page still does not appear, it has another reason.
  lab.client.become('retrying');
  lab.client.become('ready');
  assert.equal(await lab.notice(10000), 'checking');
  assert.equal(await lab.notice(10000), 'blank');
  lab.blank.length = 0;
  assert.equal(await lab.notice(6000), 'shown');

  // The source is there even if OBS then fails to put it in its place.
  const SetSceneItemTransform = () => {
    throw new Error('SetSceneItemTransform: no answer');
  };
  const misplaced = await add({ platform: 'macos', SetSceneItemTransform });
  assert.equal(await misplaced.notice(10000), 'restart');

  // A dock with a page has started the browser of OBS before, so all is well.
  const docked = await add({ platform: 'macos' });
  await docked.advance(2000);
  docked.blank.length = 0;
  assert.equal(await docked.notice(2000), 'shown');
  docked.blank.push('Mochi Live2D');
  docked.session.reload();
  assert.equal(await docked.notice(10000), 'checking');
  assert.equal(await docked.notice(10000), 'blank');
});

test('A page that finishes loading off screen gets everything when it appears', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output' }, blank: ['Mochi'] });
  const switchTo = async (isShowing) => {
    lab.received.length = lab.showing.length = 0;
    if (isShowing) lab.showing.push('Mochi');
    lab.client.event('InputShowStateChanged', { inputName: 'Mochi', videoShowing: isShowing });
    await settle();
    return [lab.session.state.obs.notice, lab.documents(lab.received).length];
  };
  lab.client.become('ready');
  await lab.advance(20000);
  assert.equal(lab.session.state.obs.notice, 'blank');
  assert.deepEqual(await switchTo(false), ['elsewhere', 0]);
  lab.blank.length = 0;
  assert.deepEqual(await switchTo(true), ['shown', 1]);
  // A change of scene must not cost an upload in the middle of a stream.
  await switchTo(false);
  assert.deepEqual(await switchTo(true), ['shown', 0]);

  // The same goes for a page that nobody has seen since the connection began.
  await switchTo(false);
  lab.client.become('retrying');
  lab.client.become('ready');
  await settle();
  assert.deepEqual(await switchTo(true), ['shown', 1]);
});

test('A page that OBS opens anew is told everything again', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  lab.client.become('ready');
  await settle();
  const documentsAfter = async (act) => {
    lab.received.length = 0;
    act();
    await lab.advance(4000);
    assert.equal(lab.session.state.obs.notice, 'shown');
    return lab.documents(lab.received).length;
  };
  // The last picture of the old page may still be on screen for a moment.
  assert.equal(await documentsAfter(() => lab.session.reload()), 1);
  assert.equal(await documentsAfter(() => lab.session.addToScene()), 1);
  const inputSettings = { url: PAGE + '?mochi-output&view=face' };
  assert.equal(await documentsAfter(() => lab.client.event('InputSettingsChanged', { inputName: 'Mochi', inputSettings })), 1);
  // OBS does not tell about the sources of another scene collection.
  assert.equal(await documentsAfter(() => lab.client.event('CurrentSceneCollectionChanged', { sceneCollectionName: 'B' })), 1);

  // The old picture is no proof of the new page, even if the scene changes now.
  const looks = () => lab.requests.filter(([type]) => type === 'GetSourceScreenshot').length;
  const before = looks();
  lab.received.length = 0;
  lab.session.reload();
  await settle();
  assert.deepEqual(lab.received, [{ type: 'clear' }]);
  lab.client.event('InputShowStateChanged', { inputName: 'Mochi', videoShowing: true });
  await lab.advance(400);
  assert.equal(looks(), before);
  await lab.advance(200);
  assert.equal(looks(), before + 1);
  assert.equal(lab.documents(lab.received).length, 1);

  // Neither may a change to a source in the meantime cut the wait short.
  lab.session.reload();
  await lab.advance(100);
  lab.client.event('InputSettingsChanged', { inputName: 'Mochi', inputSettings });
  await lab.advance(350);
  assert.equal(looks(), before + 1);
  await lab.advance(100);
  assert.equal(looks(), before + 2);
});

test('A second source is told everything once its own page is there', async () => {
  const lab = open({ sources: { A: PAGE + '?mochi-output' } });
  lab.client.become('ready');
  await settle();
  lab.session.perform({ type: 'expression', name: 'smile' });
  lab.received.length = 0;
  lab.sources.B = PAGE + '?mochi-output&view=face';
  lab.showing.push('B');
  lab.blank.push('B');
  lab.client.event('InputCreated', { inputName: 'B', inputSettings: { url: lab.sources.B } });
  await lab.advance(3000);
  assert.equal(lab.of('expression').length, 0, 'the new page is not there to hear it');
  lab.blank.length = 0;
  await lab.advance(1500);
  assert.deepEqual(lab.of('expression'), [{ type: 'expression', name: 'smile' }]);
  assert.equal(lab.session.state.obs.source, 'B');

  // Without it the first one is the one to look at again.
  delete lab.sources.B;
  lab.client.event('InputRemoved', { inputName: 'B' });
  await settle();
  assert.deepEqual([lab.session.state.obs.notice, lab.session.state.obs.source], ['shown', 'A']);
});

test('The notices tell where the source is', async () => {
  const lab = open();
  lab.client.become('ready');
  await settle();
  assert.equal(lab.session.state.obs.notice, 'none');
  lab.session.addToScene();
  await lab.advance(1000);
  assert.equal(lab.session.state.obs.notice, 'shown');
  assert.equal(lab.session.state.obs.source, 'Mochi Live2D');

  const hidden = open({ sources: { Mochi: PAGE + '?mochi-output' }, showing: [] });
  hidden.client.become('ready');
  await settle();
  assert.equal(hidden.session.state.obs.notice, 'elsewhere');
  // Switching the scene shows it.
  hidden.showing.push('Mochi');
  hidden.client.event('InputShowStateChanged', { inputName: 'Mochi', videoShowing: true });
  await settle();
  assert.equal(hidden.session.state.obs.notice, 'shown');

  const added = open();
  added.client.become('ready');
  await settle();
  added.sources.Own = PAGE + '?mochi-output&view=face';
  added.showing.push('Own');
  added.client.event('InputCreated', { inputName: 'Own', inputSettings: { url: added.sources.Own } });
  await added.advance(1000);
  assert.equal(added.session.state.obs.source, 'Own');

  const failing = open();
  failing.answers.CreateInput = new Error('CreateInput: no space');
  failing.client.become('ready');
  await settle();
  failing.answers.CreateInput = () => {
    throw new Error('CreateInput: no space');
  };
  await failing.session.addToScene();
  assert.equal(failing.session.state.obs.notice, 'failed');
  assert.match(failing.session.state.obs.detail, /no space/);
  // The next look at OBS is not held up by that.
  failing.client.event('CurrentSceneCollectionChanged', {});
  await failing.advance(1000);
  assert.equal(failing.session.state.obs.notice, 'none');
});

test('Commands act here and in the outputs, and toggles cannot get out of step', async () => {
  const { session, client, performer, model, of, received } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  client.become('ready');
  await settle();
  received.length = 0;
  session.perform({ type: 'expression', name: 'smile', toggle: true });
  assert.equal(performer.expressionName, 'smile');
  session.perform({ type: 'expression', name: 'smile', toggle: true });
  assert.equal(performer.expressionName, null);
  session.perform({ type: 'expression', name: 'happy', seconds: 2 });
  assert.deepEqual(of('expression'), [
    { type: 'expression', name: 'smile' },
    { type: 'expression', name: 'none' },
    { type: 'expression', name: 'happy', seconds: 2 },
  ]);

  session.perform({ type: 'action', name: 'timeline' });
  assert.equal(of('action').length, 0, 'an empty timeline has nothing to play');
  model.tracks = { yaw: [[0, 0], [100, 10]] };
  session.perform({ type: 'action', name: 'timeline', loop: true });
  assert.equal(performer.actionName, 'timeline');
  assert.deepEqual(of('action'), [{ type: 'action', name: 'timeline', loop: true }]);
  session.perform({ type: 'stop' });
  assert.equal(performer.actionName, null);
  assert.equal(of('stop').length, 1);
  // The next pose will come from somewhere else.
  session.cut();
  assert.deepEqual(received.at(-1), { type: 'cut' });
});

test('Other programs reach the editor through the broadcasts of OBS', async () => {
  const { session, client, performer, model, of } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  client.become('ready');
  await settle();
  const say = (mochi) => client.event('CustomEvent', { mochi });
  say({ type: 'expression', name: 'laugh' });
  assert.equal(performer.expressionName, 'laugh');
  assert.equal(of('expression').length, 1);
  say({ type: 'calibrate' });
  assert.equal(model.calibrated, 1);
  assert.equal(of('calibrate').length, 0);
  say({ type: 'view', name: 'face' });
  assert.equal(session.options.view, 'face');
  assert.deepEqual(of('options').at(-1), { type: 'options', view: 'face' });
  say({ type: 'params', values: { yaw: 12 } });
  assert.equal(of('params').length, 1);

  // The editor is the one that sends options, poses and characters.
  const count = () => ['options', 'pose', 'cut', 'part', 'clear'].flatMap(of).length;
  const before = count();
  for (const wrong of [{ type: 'clear' }, { type: 'cut' }, { type: 'options', low: true }, { type: 'pose', pose: { yaw: 1 } }, { type: 'part', id: 'a', index: 0, count: 1, data: 'x' }, 'x', null, { type: 'expression', name: 'nope' }])
    say(wrong);
  client.event('CustomEvent', {});
  client.event('Unknown', {});
  assert.equal(count(), before);
  assert.equal(session.options.low, undefined);
});

test('A separate window is an output of its own', async () => {
  const { session, popup, call, advance, documents } = open();
  assert.equal(session.openWindow(), true);
  assert.equal(session.active, false);
  session.setOptions({ background: 'green' });
  call();
  await settle();
  assert.equal(session.active, true);
  assert.equal(session.state.window, true);
  assert.deepEqual(popup.received[0], { type: 'options', background: 'green' });
  assert.equal(documents(popup.received).length, 1);
  popup.closed = true;
  await advance(3000);
  assert.equal(session.active, false);
  assert.equal(session.state.window, false);
});

test('An output that joins later starts with the face that is on', async () => {
  const { session, client, popup, call, of, received, advance } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  session.perform({ type: 'expression', name: 'smile', toggle: true });
  client.become('ready');
  await settle();
  assert.deepEqual(of('expression').at(-1), { type: 'expression', name: 'smile' });
  received.length = 0;
  session.reload();
  await advance(3000);
  assert.equal(of('expression').length, 1);

  session.openWindow();
  call();
  await settle();
  assert.deepEqual(popup.received.filter((m) => m.type === 'expression'), [{ type: 'expression', name: 'smile' }]);
});

test('Every connection brings OBS to what the editor shows', async () => {
  const { session, client, performer, received } = open({ sources: { Mochi: PAGE + '?mochi-output' } });
  // Plays the page, which keeps what it has when the connection ends.
  const page = new Performer();
  page.expression('angry');
  const connect = async () => {
    received.length = 0;
    client.become('ready');
    await settle();
    for (const { type, name, ...how } of received)
      if (type === 'stop') page.stop();
      else if (['expression', 'action'].includes(type)) page[type](name, how);
    assert.deepEqual(page.state, performer.state);
  };
  await connect();
  session.perform({ type: 'action', name: 'wind', loop: true });
  client.become('retrying');
  await connect();
  assert.equal(page.actionName, 'wind');
  // What is said to a connection that is already dead does not arrive.
  session.perform({ type: 'stop' });
  client.become('retrying');
  session.perform({ type: 'expression', name: 'smile' });
  await connect();
  assert.deepEqual([page.expressionName, page.actionName], ['smile', null]);
});

test('Low load only counts while something is on air', async () => {
  const { session, client } = open();
  session.setOptions({ low: true });
  assert.equal(session.isLow, false);
  client.become('ready');
  assert.equal(session.isLow, true);
});

const made = { samples: new Float32Array(8000), rate: 8000, phones: [['a', 100]], frameMs: 10 };
const how = { volume: 0.5, opening: 1 };

test('The voice goes to OBS as soon as its page is there, and stays here without it', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output&voice' }, blank: ['Mochi'] }),
    say = () => lab.session.voice.say(made, how);
  assert.equal(await say(), null, 'there is no connection');
  assert.equal(lab.session.state.voice, null);
  lab.client.become('ready');
  await settle();
  assert.equal(lab.session.state.voice, 'on');
  assert.equal(await say(), null, 'the page is still loading');
  lab.blank.length = 0;
  await lab.advance(1500);
  assert.deepEqual(await say(), { wait: 0.2 });
  assert.deepEqual(await say(), { wait: 0 });
  assert.equal(lab.of('voice').length, 2);
  lab.session.voice.hush();
  await settle();
  assert.deepEqual(lab.received.at(-1), { type: 'hush' });

  // A page that OBS opens anew has no sound yet, and is not there for a moment.
  lab.session.reload();
  await settle();
  assert.equal(await say(), null);
  await lab.advance(2000);
  assert.deepEqual(await say(), { wait: 0.2 });
  lab.client.become('retrying');
  assert.equal(await say(), null);
  assert.equal(lab.session.state.voice, null);
});

test('The voice of a source is turned on and off, and the state is that of OBS', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output' } }),
    state = () => lab.session.state.voice;
  lab.client.become('ready');
  await settle();
  assert.equal(state(), 'off');
  lab.received.length = 0;
  lab.session.setVoice(true);
  assert.equal(state(), 'on', 'nobody has to wait for OBS to see the choice');
  await lab.advance(2000);
  assert.deepEqual([state(), lab.sources.Mochi, lab.session.state.obs.notice], ['on', PAGE + '?mochi-output&voice', 'shown']);
  assert.equal(lab.documents(lab.received).length, 1, 'the page was opened anew, so it gets everything again');
  lab.session.setVoice(false);
  await lab.advance(2000);
  assert.deepEqual([state(), lab.sources.Mochi], ['off', PAGE + '?mochi-output']);
  // What does not work is not shown as if it did.
  lab.answers.SetInputSettings = new Error('SetInputSettings: no');
  lab.session.setVoice(true);
  await lab.advance(2000);
  assert.deepEqual([state(), lab.session.state.obs.notice], ['off', 'failed']);
});

test('It follows what else OBS records', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output&voice' }, others: { Desktop: { isMuted: false } } });
  lab.client.become('ready');
  await settle();
  assert.equal(lab.session.state.voice, 'twice');
  assert.equal(await lab.session.voice.say(made, how), null);
  const pictures = () => lab.requests.filter(([type]) => type === 'GetSourceScreenshot').length,
    before = pictures();
  lab.answers.GetInputMute = () => ({ inputMuted: true });
  lab.client.event('InputMuteStateChanged', { inputName: 'Desktop', inputMuted: true });
  await settle();
  assert.equal(lab.session.state.voice, 'on');
  assert.deepEqual([lab.session.state.obs.notice, pictures()], ['shown', before], 'the picture is still the same');
  // The settings of OBS add and remove such a source as well.
  lab.answers.GetInputMute = () => ({ inputMuted: false });
  lab.client.event('InputCreated', { inputName: 'Desktop', inputSettings: {} });
  await settle();
  assert.equal(lab.session.state.voice, 'twice');
  // OBS tells first and removes it with its next picture. Until then it answers as if the source were still there.
  lab.client.event('InputRemoved', { inputName: 'Desktop' });
  await lab.advance(100);
  delete lab.others.Desktop;
  await lab.advance(500);
  assert.deepEqual([lab.session.state.voice, pictures()], ['on', before]);
  // An answer that comes too late says nothing about a connection that is gone.
  lab.client.event('InputMuteStateChanged', { inputName: 'Desktop', inputMuted: false });
  lab.client.become('off');
  await settle();
  assert.equal(lab.session.state.voice, null);
});

test('The character is shown even if OBS does not tell what it records', async () => {
  const lab = open({ sources: { Mochi: PAGE + '?mochi-output&voice' }, others: { Desktop: { isMuted: false } } });
  lab.answers.GetInputMute = new Error('GetInputMute: no such source');
  lab.client.become('ready');
  await settle();
  assert.deepEqual([lab.session.state.obs.notice, lab.session.state.voice], ['shown', null]);
  assert.equal(await lab.session.voice.say(made, how), null);
});
