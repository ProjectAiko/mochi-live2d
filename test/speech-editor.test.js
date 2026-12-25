import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPRESSIONS } from '../src/expressions.js';
import { readMessage } from '../src/live-protocol.js';
import { attachVideo } from './fake-camera.js';
import { createVoiceWorkers } from './fake-chibi.js';
import { createSound } from './fake-sound.js';
import { VOICES, createSpeech } from './fake-speech.js';
import { TextUrl, createWindow, openEditor, poseRows, sliderValues } from './open-editor.js';

const KEY = 'mochi-speech-v1';
const STEP = 0.02;
// A browser gets a moment after a voice was stopped, before the next one begins.
const moment = () => new Promise((resolve) => setTimeout(resolve, 200));

// The editor with everything that a voice needs, and a window that shows the character to viewers. Nothing moves until a test
// lets time pass.
async function openSpeech({ voices = VOICES, saved = {}, lang = 'zh-TW', heard = {}, globals = {} } = {}) {
  const page = {},
    speech = createSpeech(voices),
    sound = createSound(),
    workers = createVoiceWorkers(heard),
    messages = [];
  let now = 0;
  const performance = { now: () => now },
    timers = {
      setTimeout: (act, ms) => setTimeout(act, ms).unref(), clearTimeout,
      setInterval: (act, ms) => setInterval(act, ms).unref(), clearInterval,
    };
  const window = {
    ...createWindow(page, saved), ...speech.globals, ...workers.globals, ...timers,
    AudioContext: sound.AudioContext, performance, Promise, ...globals,
  };
  const editor = await openEditor({
    window, performance, localStorage: window.localStorage, URL: TextUrl, navigator: { languages: [lang] }, ...timers,
  });
  const { elements: e } = editor,
    output = { postMessage: (message) => messages.push(message) };
  attachVideo(e);
  e.filesPage.hidden = e.settingsModal.hidden = true;
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  page.message({ source: output, origin: 'https://example.com', data: { type: 'mochi-output', fresh: true } });
  // An output that has not answered yet gets no more poses.
  const run = async (seconds) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      editor.tick((now += STEP * 1000));
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  editor.tick(now);
  return {
    ...editor, e, page, saved, speech, sound, workers, run, heard, messages,
    // What viewers see.
    pose: () => readMessage(messages.findLast(({ type }) => type === 'pose')).pose,
    type(text) {
      e.sayText.value = text;
      e.sayForm.onsubmit({ preventDefault() {} });
    },
    settings: () => JSON.parse(saved[KEY]),
    async load() {
      for (let i = 0; i < 4; i++) await workers.settle();
    },
  };
}

test('A line that is typed is spoken by the voice for the language of the page', async () => {
  const { e, speech, type, run } = await openSpeech();
  assert.equal(e.sayGo.textContent, '說出來');
  assert.equal(e.sayVoice.textContent, '聲音：美佳');
  type('大家好！今天天氣很好。');
  assert.deepEqual(speech.said.map(({ text, voice }) => [text, voice.name]), [['大家好！', '美佳']]);
  assert.equal(e.sayGo.textContent, '■ 停止');
  speech.start();
  await run(0.1);
  speech.end();
  assert.equal(speech.said[1].text, '今天天氣很好。');
  speech.start();
  speech.end();
  assert.equal(e.sayGo.textContent, '說出來');
});

test('The mouth of the character moves for viewers, and the sliders stay where they are', async () => {
  const { e, speech, type, run, pose } = await openSpeech();
  await run(0.5);
  assert.equal(pose().open, 0);
  type('啊啊啊啊啊啊啊啊。');
  speech.start();
  speech.word(0);
  await run(0.5);
  assert.ok(pose().open > 0.4, String(pose().open));
  assert.equal(sliderValues(e).open, 0);
  speech.end();
  await run(1);
  assert.equal(pose().open, 0);
});

test('The button stops a line, and Enter adds one more', async () => {
  const { e, speech, type } = await openSpeech();
  type('一。');
  speech.start();
  type('二。');
  assert.equal(speech.said.length, 1);
  e.sayGo.onclick();
  assert.deepEqual([speech.speechSynthesis.cancelled, e.sayGo.textContent], [1, '說出來']);
  e.sayText.value = '三。';
  e.sayGo.onclick();
  await moment();
  assert.equal(speech.said[1].text, '三。');
});

test('Only Enter goes back to the field, because the button would lose its place', async () => {
  const { e, type } = await openSpeech();
  let selected = 0;
  e.sayText.select = () => selected++;
  type('一。');
  assert.equal(selected, 1);
  e.sayGo.onclick();
  e.sayGo.onclick();
  assert.equal(selected, 1);
});

test('An empty line does nothing, and one without words says why', async () => {
  const { e, speech, type } = await openSpeech();
  type('   ');
  assert.equal(e.sayMessage.textContent, '');
  type('！？');
  assert.match(e.sayMessage.textContent, /沒有可以念的內容/);
  assert.equal(speech.said.length, 0);
  type('好。');
  assert.equal(e.sayMessage.textContent, '', 'the message goes away with the next line');
});

test('The Japanese voice is made here, and the button shows how far its download is', async () => {
  let finish;
  const heard = { loading: new Promise((resolve) => (finish = resolve)) },
    { e, sound, workers, type, run, pose, load, settings } = await openSpeech({ heard });
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  assert.deepEqual([settings().voice, e.sayVoice.textContent], ['chibi:mio', '聲音：Mio']);
  type('ああああ');
  await load();
  assert.equal(workers.workers[0].program, e.voiceProgram.textContent);
  assert.match(e.sayVoice.textContent, /^下載中 \d+%$/);
  assert.match(e.sayMessage.textContent, /Hugging Face/, 'somebody else sees that this computer downloads something');
  // Another voice does not need it.
  e.speechVoice.value = '美佳';
  e.speechVoice.onchange();
  assert.deepEqual([e.sayVoice.textContent, e.sayMessage.textContent], ['聲音：美佳', '']);
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  assert.match(e.sayMessage.textContent, /Hugging Face/);
  finish();
  await load();
  assert.deepEqual([e.sayVoice.textContent, e.sayMessage.textContent], ['聲音：Mio', '']);
  const [context] = sound.contexts;
  assert.equal(context.sources.length, 1);
  assert.ok(Math.abs(context.sources[0].to.gain.value - 0.8) < 1e-9);
  context.currentTime = context.sources[0].startedAt + 0.25;
  await run(0.2);
  assert.ok(pose().open > 0.4, String(pose().open));
  context.sources[0].end();
  await run(0.5);
  assert.deepEqual([pose().open, e.sayGo.textContent], [0, '說出來']);
});

test('The head moves along in the modes in which nobody else moves it, unless that is turned off', async () => {
  const { e, speech, type, run, pose, settings } = await openSpeech();
  // Without a voice the mouse at rest looks straight ahead.
  e.modeMouse.onclick();
  await run(3);
  const headAfter = async (seconds) => {
    // Whoever greets somebody bows first.
    type('今天天氣很好，我們一起去公園玩吧。');
    speech.start();
    speech.word(0);
    await run(seconds);
    const { yaw, roll } = pose();
    e.sayGo.onclick();
    await run(3);
    return Math.abs(yaw) + Math.abs(roll);
  };
  assert.ok((await headAfter(1)) > 1.5);
  assert.ok(Math.abs(pose().yaw) < 0.01);
  e.speechSways.checked = false;
  e.speechSways.onchange();
  assert.equal(settings().sways, false);
  assert.ok((await headAfter(1)) < 0.01);
});

test('What was chosen is there again, and a voice that is gone is replaced', async () => {
  const saved = { [KEY]: JSON.stringify({ voice: '婷婷', rate: 1.5, pitch: 0.8, volume: 0.4, opening: 1, sways: true }) };
  const { e, speech, type } = await openSpeech({ saved });
  assert.equal(e.speechVoice.value, '婷婷');
  type('你好。');
  const [{ voice, rate, pitch, volume }] = speech.said;
  assert.deepEqual([voice.name, rate, pitch, volume], ['婷婷', 1.5, 0.8, 0.4]);
  const other = await openSpeech({ saved, voices: VOICES.filter(({ name }) => name !== '婷婷') });
  assert.equal(other.e.speechVoice.value, '美佳');
  assert.equal(other.settings().voice, '婷婷', 'it may only take a moment to appear');
  other.speech.bring(VOICES);
  assert.equal(other.e.speechVoice.value, '婷婷');
});

test('Lines that are typed before the browser has found its voices wait for the right one', async () => {
  const { e, speech, workers, type } = await openSpeech({ voices: [] });
  assert.equal(e.sayVoice.textContent, '聲音：…');
  type('你好。');
  type('再見。');
  assert.deepEqual([speech.said.length, e.sayGo.textContent], [0, '■ 停止']);
  speech.bring(VOICES);
  speech.start();
  speech.end();
  assert.deepEqual(speech.said.map(({ text, voice }) => [text, voice.name]), [['你好。', '美佳'], ['再見。', '美佳']]);
  assert.equal(e.sayVoice.textContent, '聲音：美佳');
  assert.equal(workers.workers.length, 0, 'nothing was downloaded for it');
  // They can be stopped as well.
  const stopped = await openSpeech({ voices: [] });
  stopped.type('你好。');
  stopped.e.sayGo.onclick();
  stopped.speech.bring(VOICES);
  assert.deepEqual([stopped.speech.said.length, stopped.e.sayGo.textContent], [0, '說出來']);
  // The voice for a page in Japanese is always there.
  const japanese = await openSpeech({ voices: [], lang: 'ja' });
  assert.equal(japanese.e.sayVoice.textContent, '声：Mio');
  japanese.type('こんにちは。');
  assert.equal(japanese.workers.workers.length, 1);
  // Somebody who has chosen another voice does not get that one for a moment.
  const chosen = await openSpeech({ voices: [], lang: 'ja', saved: { [KEY]: JSON.stringify({ voice: 'Kyoko' }) } });
  chosen.type('こんにちは。');
  assert.equal(chosen.workers.workers.length, 0);
  chosen.speech.bring(VOICES);
  assert.equal(chosen.speech.said[0].voice.name, 'Kyoko');
});

test('The page says so when a voice sends the text away', async () => {
  const { e } = await openSpeech();
  e.speechVoice.value = 'Google 國語（臺灣）';
  e.speechVoice.onchange();
  assert.equal(e.sayVoice.textContent, '聲音：Google 國語（線上）');
  assert.match(e.speechAbout.textContent, /傳給提供聲音的公司/);
});

test('A voice that cannot be heard tells why', async () => {
  const { e, speech, type, load, workers, heard } = await openSpeech({ heard: { isOffline: true } });
  type('你好。');
  speech.fail('not-allowed');
  assert.match(e.sayMessage.textContent, /擋住/);
  type('你好。');
  speech.fail('synthesis-failed');
  assert.match(e.sayMessage.textContent, /synthesis-failed/);
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  type('こんにちは');
  await load();
  assert.match(e.sayMessage.textContent, /下載失敗（offline）/);
  assert.equal(e.sayGo.textContent, '說出來');
  heard.isOffline = false;
  type('こんにちは');
  await load();
  assert.deepEqual([e.sayMessage.textContent, workers.workers.length], ['', 2]);
});

test('A page that may not check a download tells what to do instead', async () => {
  const { e, type, load, workers } = await openSpeech({ globals: { isSecureContext: false } });
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  type('こんにちは');
  await load();
  assert.match(e.sayMessage.textContent, /https.*請換一個聲音/);
  assert.equal(workers.workers.length, 0, 'it downloads nothing');
});

test('Every voice can be tried in its own language', async () => {
  const { e, speech } = await openSpeech();
  for (const [name, start] of [['美佳', '大家好'], ['Kyoko', 'こんにちは'], ['Samantha', 'Hello']]) {
    e.speechVoice.value = name;
    e.speechVoice.onchange();
    e.speechTry.onclick();
    await moment();
    assert.ok(speech.said.at(-1).text.startsWith(start), name);
    assert.equal(speech.said.at(-1).voice.name, name);
  }
});

test('A voice that has been downloaded before says nothing about a download', async () => {
  const { e, type, load } = await openSpeech({ heard: { isKept: true } }),
    messages = new Set();
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  type('こんにちは');
  for (let i = 0; i < 4; i++) {
    messages.add(e.sayMessage.textContent);
    await load();
  }
  assert.deepEqual([...messages], ['']);
});

test('Only the voices that the page makes turn on its sound, and do so while somebody chooses them', async () => {
  const { e, sound, type } = await openSpeech();
  type('你好。');
  assert.equal(sound.contexts.length, 0);
  // The next line is said by itself, when no browser lets a page turn on its sound any more.
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  assert.equal(sound.contexts.length, 1);
  e.speechTry.onclick();
  assert.equal(sound.contexts.length, 1);
});

test('The page says what a voice needs from the network', async () => {
  const { e } = await openSpeech();
  e.speechVoice.value = 'chibi:mio';
  e.speechVoice.onchange();
  assert.match(e.speechAbout.textContent, /Hugging Face/);
});

test('A slow voice gets shorter lines', async () => {
  const saved = { [KEY]: JSON.stringify({ rate: 0.5 }) },
    { speech, type } = await openSpeech({ saved });
  type('好'.repeat(40));
  assert.equal(speech.said[0].text.length, 25);
});

test('A page that is left stops speaking', async () => {
  const { page, speech, type } = await openSpeech();
  type('你好。');
  speech.start();
  page.pagehide();
  assert.equal(speech.speechSynthesis.cancelled, 1);
});

test('Another language gives another voice, and names everything in it', async () => {
  const { e } = await openSpeech();
  e.langSelect.value = 'en';
  e.langSelect.onchange();
  assert.deepEqual([e.speechVoice.value, e.sayVoice.textContent, e.sayGo.textContent], ['Samantha', 'Voice: Samantha', 'Say it']);
  e.langSelect.value = 'ja';
  e.langSelect.onchange();
  assert.equal(e.speechVoice.value, 'chibi:mio');
});

// Without a voice, the mouse at rest leaves the head and the face as they are.
async function openStill(options) {
  const opened = await openSpeech(options);
  opened.e.modeMouse.onclick();
  await opened.run(3);
  return { ...opened, hear: async (text, seconds) => (opened.type(text), opened.speech.start(), opened.run(seconds)) };
}
// The head moves along with a voice, and the brows do a little as well.
const isNear = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.1, `${value} instead of ${wanted}`);
const lit = (bar) => bar.children.filter((button) => button.classList.contains('on')).length;
const markOf = (bar, name) => bar.children.find(({ textContent }) => textContent === `[${name}]`);

test('Viewers see the feeling of a line, without a button that lights up by itself', async () => {
  const { e, speech, hear, run, pose } = await openStill();
  await hear('我好難過喔。', 1);
  isNear(pose().brow, EXPRESSIONS.sad.brow);
  assert.ok(pose().pitch < -3);
  assert.deepEqual([lit(e.exprBar), lit(e.liveExpressions), sliderValues(e).brow], [0, 0, 0]);
  speech.end();
  await run(4);
  assert.ok(Math.abs(pose().brow) < 0.01 && Math.abs(pose().pitch) < 0.05, 'it goes with the line');
});

test('A face that the user presses comes before that of a line', async () => {
  const { e, hear, run, pose } = await openStill();
  e.liveExpressions.children.find(({ dataset }) => dataset.name === 'angry').onclick();
  await hear('我好難過喔。', 1);
  assert.ok(pose().blush < 0.01 && pose().brow < 0.4, 'viewers get the face that was pressed as a command of its own');
  e.liveExpressions.children.find(({ dataset }) => dataset.name === 'angry').onclick();
  await run(1);
  assert.ok(pose().blush > 0.3);
});

test('In the other modes a voice only moves the mouth', async () => {
  const { e, hear, pose } = await openStill();
  e.modeManual.onclick();
  await hear('我好難過喔，對不起。', 1);
  assert.deepEqual([pose().brow, pose().blush, pose().pitch], [0, 0, 0]);
});

test('A face does not vanish all at once when somebody chooses another mode, and comes back in the same way', async () => {
  const { e, hear, run, messages } = await openStill();
  // How often viewers are told to lead from one pose to the next while something else takes over.
  const cutsOf = (button) => {
    const count = () => messages.filter((message) => JSON.stringify(message).includes('"cut"')).length,
      before = count();
    button.onclick();
    return count() - before;
  };
  assert.equal(cutsOf(e.modeManual), 0);
  assert.equal(cutsOf(e.modeIdle), 0, 'the idle motion leads from any pose into its own by itself');
  e.modeMouse.onclick();
  await run(1);
  await hear('我好難過喔。', 1);
  assert.equal(cutsOf(e.modeManual), 1);
  await run(1);
  assert.equal(cutsOf(e.modeIdle), 1);
});

test('A line goes on where it is when somebody comes back to a mode, and does not bow once more', async () => {
  const { e, hear, run, pose } = await openStill();
  await hear('謝謝大家。', 0.6);
  assert.ok(pose().pitch < -15, String(pose().pitch));
  e.modeManual.onclick();
  await run(1.5);
  e.modeMouse.onclick();
  let lowest = 0;
  for (let i = 0; i < 10; i++) {
    await run(0.1);
    lowest = Math.min(lowest, pose().pitch);
  }
  assert.ok(lowest > -8, String(lowest));
});

test('While the character makes a movement the head does not sway as well', async () => {
  const { speech, type, run, pose } = await openStill();
  type('[點頭]今天天氣很好，我們一起去公園玩吧。');
  speech.start();
  speech.word(0);
  await run(0.7);
  assert.ok(Math.abs(pose().yaw) + Math.abs(pose().roll) < 0.1, `${pose().yaw} ${pose().roll}`);
  speech.word(8);
  await run(1.5);
  assert.ok(Math.abs(pose().yaw) + Math.abs(pose().roll) > 1.5, 'it does afterwards');
});

test('From the first line to the last one nobody hums a tune, not even while the next line is made', async () => {
  const { e, speech, type, run, pose } = await openSpeech();
  e.idleStyle.value = 'lively';
  e.idleStyle.onchange();
  const laughsIn = async (seconds) => {
    let laughs = 0;
    for (let i = 0; i < seconds * 5; i++) {
      await run(0.2);
      laughs += pose().happyEye;
    }
    return laughs;
  };
  assert.ok((await laughsIn(30)) > 0, 'this character likes to do so');
  type('今天下雨。明天也下雨。');
  speech.start();
  await run(1);
  assert.equal(await laughsIn(20), 0);
  speech.end();
  assert.equal(await laughsIn(20), 0, 'the next line has not begun yet');
  speech.start();
  speech.end();
  assert.ok((await laughsIn(30)) > 0);
});

test('The buttons with marks write them into the line where somebody types', async () => {
  const { e, speech, run, pose } = await openStill();
  e.sayText.value = '今天天氣很好。';
  e.sayText.selectionStart = 0;
  markOf(e.speechFaces, '生氣').onclick();
  assert.equal(e.sayText.value, '[生氣]今天天氣很好。');
  e.sayText.selectionStart = e.sayText.value.length;
  e.sayText.value += '你好。';
  markOf(e.speechMoves, '點頭').onclick();
  assert.equal(e.sayText.value, '[生氣]今天天氣很好。[點頭]你好。');
  e.sayGo.onclick();
  speech.start();
  await run(1);
  assert.equal(speech.said[0].text, '今天天氣很好。', 'a mark is not read out');
  isNear(pose().brow, EXPRESSIONS.angry.brow);
});

test('A smiley on its own is acted without a voice', async () => {
  const { e, speech, type, run, pose } = await openStill();
  type('😂');
  assert.deepEqual([speech.said.length, e.sayMessage.textContent, e.sayGo.textContent], [0, '', '■ 停止']);
  await run(0.6);
  assert.ok(pose().blink > 0.9 && pose().happyEye === 1);
  await run(1);
  assert.equal(e.sayGo.textContent, '說出來');
});

test('Only marks count if nothing is read out of the words', async () => {
  const { e, hear, run, pose, settings, speech, type } = await openStill();
  e.speechActs.checked = false;
  e.speechActs.onchange();
  assert.equal(settings().acts, false);
  await hear('我好難過喔。', 1);
  assert.ok(pose().blush < 0.01);
  speech.end();
  await run(1);
  await hear('[sad]你好。', 1);
  assert.ok(pose().blush > 0.3);
  type('😂');
  assert.match(e.sayMessage.textContent, /沒有可以念的內容/);
});

test('A new face of the character gets a mark as well, and another language gives other marks', async () => {
  const { e } = await openSpeech();
  assert.deepEqual([e.speechFaces.children.length, e.speechMoves.children.length], [13, 5]);
  e.modeManual.onclick();
  Object.assign(poseRows(e).brow.children[1], { value: -0.6 }).oninput();
  e.faceAdd.onclick();
  e.faceName.focus();
  e.faceName.value = '抱抱';
  e.faceName.onkeydown({ key: 'Enter' });
  assert.ok(markOf(e.speechFaces, '抱抱'));
  // Undo may bring its old name back, or take it away.
  e.editUndo.onclick();
  assert.equal(markOf(e.speechFaces, '抱抱'), undefined);
  e.editRedo.onclick();
  e.langSelect.value = 'en';
  e.langSelect.onchange();
  for (const name of ['Happy', '抱抱', 'Neutral']) assert.ok(markOf(e.speechFaces, name), name);
  assert.ok(markOf(e.speechMoves, 'Nod'));
});
