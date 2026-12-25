import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutputVoice } from '../src/output-voice.js';
import { createObs, createPage } from './fake-obs.js';
import { createSound } from './fake-sound.js';
import { openSpeech } from './open-speech.js';
import { until } from './until.js';

const PAGE = 'https://example.com/mochi/';
const SPEAKING = PAGE + '?mochi-output&voice';

/**
 * The editor with the voice `Mio`, connected to an OBS that has one source, and the page in it. `heard` has the sounds of both,
 * and the time of a sound only passes when a test wants it to.
 */
async function openOnAir({ url = SPEAKING, voice = 'chibi:mio', ...inObs } = {}) {
  const obs = Object.assign(createObs({ Mochi: url }), inObs),
    editor = await openSpeech({ globals: { WebSocket: obs.WebSocket } }),
    { AudioContext, contexts } = createSound(),
    look = createPage(obs.received, createOutputVoice({ AudioContext, setTimeout: () => 0, clearTimeout() {} })),
    { e } = editor;
  let now = 0;
  e.speechVoice.value = voice;
  e.speechVoice.onchange();
  e.obsAddress.value = 'localhost';
  e.obsForm.onsubmit({ preventDefault() {} });
  const isShown = () => /正在顯示角色/.test(e.obsMessage.textContent);
  await until(isShown);

  const heard = { editor: () => editor.sound.contexts[0]?.sources ?? [], obs: () => contexts[0]?.sources ?? [] };
  // The page shows a few pictures, and the sound of a line in it is so many seconds old.
  async function show(seconds) {
    const { sources } = contexts[0] ?? {};
    if (sources?.length) contexts[0].currentTime = sources.at(-1).startedAt + seconds;
    let pose;
    for (let i = 0; i < 10; i++) {
      pose = look((now += 20));
      await new Promise((resolve) => setImmediate(resolve));
    }
    return pose;
  }
  return {
    ...editor, obs, heard, show, isShown,
    /** Lets the voice make a line, and waits until it is heard somewhere. */
    async say(text) {
      const { length } = heard.editor();
      editor.type(text);
      await editor.load();
      await until(() => heard.editor().length > length);
      await show(0);
    },
    async choose(isOn) {
      e.obsSpeaks.checked = isOn;
      e.obsSpeaks.onchange();
      await until(() => isShown() && !e.obsSpeaks.disabled);
    },
  };
}
const volumes = (sources) => sources.map(({ to }) => Math.round(to.gain.value * 100) / 100);

test('A line that the page makes is heard in OBS, and only there', async () => {
  const { e, say, heard, show, obs } = await openOnAir();
  assert.deepEqual([e.obsVoice.hidden, e.obsSpeaks.checked], [false, true]);
  assert.equal(e.obsVoiceAbout.textContent, '「Mio」的聲音會進 OBS 的音效混音器，你會從 OBS 的音訊監測聽到。');
  await say('ああああ');
  assert.deepEqual([volumes(heard.editor()), volumes(heard.obs())], [[0], [0.8]]);
  assert.equal(obs.of('voice')[0].count, obs.of('voice').length);
  const [here, there] = [heard.editor(), heard.obs()].map(([{ startedAt }]) => startedAt);
  assert.deepEqual([here, there], [0.2, 0.2], 'the preview moves its lips when the streamer hears the voice from OBS');
  assert.ok((await show(0.3)).open > 0.4);
  assert.ok((await show(0.59)).open < 0.05);
});

test('A line that is stopped ends in OBS as well', async () => {
  const { e, say, heard, show } = await openOnAir();
  await say('ああああ');
  e.sayGo.onclick();
  await show(0.3);
  assert.deepEqual([heard.editor(), heard.obs()].map(([{ isStopped }]) => isStopped), [true, true]);
  await say('いい');
  assert.deepEqual(volumes(heard.obs()), [0.8, 0.8]);
  assert.equal(heard.obs()[1].isStopped, undefined);
});

test('A line that nobody would hear in OBS is heard on this computer', async () => {
  const { say, heard, obs } = await openOnAir({ isOnAir: false });
  await say('ああ');
  assert.deepEqual([volumes(heard.editor()), heard.obs().length, obs.of('voice').length], [[0.8], 0, 0]);
  // Every line looks for the best way.
  heard.editor()[0].end();
  obs.isOnAir = true;
  await say('いい');
  assert.deepEqual([volumes(heard.editor()), volumes(heard.obs())], [[0.8, 0], [0.8]]);
});

test('A source from before there were voices stays silent until somebody wants it to speak', async () => {
  const { e, say, choose, heard, obs } = await openOnAir({ url: PAGE + '?mochi-output&view=face' });
  assert.equal(e.obsSpeaks.checked, false);
  assert.match(e.obsVoiceAbout.textContent, /從這台電腦播放/);
  await say('ああ');
  assert.deepEqual(volumes(heard.editor()), [0.8]);
  heard.editor()[0].end();
  await choose(true);
  assert.equal(obs.sources.Mochi, PAGE + '?mochi-output&view=face&voice');
  assert.match(e.obsVoiceAbout.textContent, /音效混音器/);
  await say('いい');
  assert.deepEqual([volumes(heard.editor()), volumes(heard.obs())], [[0.8, 0], [0.8]]);
  await choose(false);
  assert.equal(obs.sources.Mochi, PAGE + '?mochi-output&view=face');
  assert.equal(e.obsSpeaks.checked, false);
});

test('A voice that an older OBS records from the speakers stays there', async () => {
  const { e, say, heard, obs } = await openOnAir({ version: '31.0.2', recorders: ['Desktop Audio'] });
  assert.match(e.obsVoiceAbout.textContent, /觀眾已經聽得到/);
  await say('ああ');
  assert.deepEqual([volumes(heard.editor()), obs.of('voice').length], [[0.8], 0]);
});

test('A voice of the system is only heard on this computer, and the choice says so', async () => {
  const { e, obs, type, speech } = await openOnAir({ voice: '美佳' });
  assert.match(e.obsVoiceAbout.textContent, /「美佳」是系統或瀏覽器的聲音，只能從這台電腦播放/);
  type('大家好。');
  speech.start();
  assert.deepEqual([speech.said.length, obs.of('voice').length], [1, 0]);
  e.speechVoice.value = 'chibi:yamato';
  e.speechVoice.onchange();
  assert.match(e.obsVoiceAbout.textContent, /「Yamato」的聲音會進 OBS/);
});

test('There is no choice without a source in OBS', async () => {
  const { e, obs, isShown } = await openOnAir();
  delete obs.sources.Mochi;
  e.obsReload.onclick();
  await until(() => !isShown() && !e.obsReload.disabled);
  assert.equal(e.obsVoice.hidden, true);
});
