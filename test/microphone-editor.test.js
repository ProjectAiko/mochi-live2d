import test from 'node:test';
import assert from 'node:assert/strict';
import { vowelOf } from '../src/vowels.js';
import { attachVideo, settle } from './fake-camera.js';
import { createMicrophones } from './fake-microphone.js';
import { speak } from './fake-voice.js';
import { createTracking } from './fake-watcher.js';
import { listeners, openEditor, openTab, sliderValues, whenever } from './open-editor.js';

const FRAME = 1 / 60;

// An editor with a microphone and with a camera that shows `seen.face`, and a way to let some seconds pass.
async function openWithVoice(shapes, { noise, seen = {}, ...options } = {}) {
  const { browser, contexts, streams } = createMicrophones(speak(shapes, { noise }), options),
    camera = createTracking(seen),
    getUserMedia = (wish) => (wish.video ? camera.globals : browser).navigator.mediaDevices.getUserMedia(wish),
    page = {},
    window = { AudioContext: browser.AudioContext, ...listeners(page) },
    { elements, tick } = await openEditor({ ...camera.globals, navigator: { mediaDevices: { getUserMedia } }, atob, window });
  attachVideo(elements);
  // The pose moves without a picture of it, which would take most of the time.
  elements.screen.clientWidth = 0;
  let time = 0;
  const wait = (seconds, look = () => {}) => {
    for (const end = time + seconds; time < end; time += FRAME) {
      for (const context of contexts) context.currentTime = time;
      tick(time * 1000);
      look(sliderValues(elements));
    }
  };
  // The same with a camera, which answers after every picture.
  const watch = async (seconds) => {
    for (const end = time + seconds; time < end; ) {
      wait(FRAME / 2);
      await camera.settle();
    }
  };
  return { elements, streams, page, wait, watch };
}

test('The mouth of the character says the vowels that somebody says', async () => {
  const words = [...'aio'].flatMap((vowel) => [['rest', 0.4], [vowel, 0.6]]),
    { elements: e, wait } = await openWithVoice(words);
  e.micToggle.onclick();
  await settle();
  assert.equal(e.micToggle.classList.contains('on'), true);
  wait(0.4, ({ open }) => assert.equal(open, 0));
  for (const vowel of 'aio') {
    wait(0.3);
    assert.equal(vowelOf(sliderValues(e)), vowel);
    wait(0.65);
    if (vowel !== 'o') assert.equal(sliderValues(e).open, 0);
  }
});

test('Closing the microphone in the middle of a word closes the mouth', async () => {
  for (const mode of ['modeManual', 'rest']) {
    const { elements: e, streams, wait } = await openWithVoice([['rest', 0.5], ['a', 2]]);
    e[mode].onclick();
    e.micToggle.onclick();
    await settle();
    wait(1);
    assert.ok(sliderValues(e).open > 0.5, mode);
    e.micToggle.onclick();
    wait(0.1);
    assert.equal(sliderValues(e).open, 0, mode);
    assert.ok(streams[0].isStopped);
    assert.equal(e.micToggle.classList.contains('on'), false);
  }
});

test('A microphone that is unplugged closes the mouth and says so', async () => {
  const { elements: e, streams, wait } = await openWithVoice([['rest', 0.5], ['a', 2]]);
  e.modeManual.onclick();
  e.micToggle.onclick();
  await settle();
  wait(1);
  assert.ok(sliderValues(e).open > 0.5);
  streams[0].end();
  wait(0.1);
  assert.equal(sliderValues(e).open, 0);
  assert.equal(e.micToggle.classList.contains('on'), false);
  assert.match(e.status.textContent, /切れました/);
});

test('A timeline has the mouth while nobody speaks, and a voice takes it over', async () => {
  // The part of the demo in which the character talks.
  const TALK = '16';
  const mouths = async (shapes, isListening) => {
    const { elements: e, wait } = await openWithVoice(shapes),
      seen = [];
    if (isListening) e.micToggle.onclick();
    await settle();
    e.clips.children.find(({ dataset }) => dataset.start === TALK).onclick();
    wait(1.5, (pose) => seen.push(pose));
    return seen;
  };
  const alone = await mouths([['rest', 2]], false),
    silent = await mouths([['rest', 2]], true),
    spoken = await mouths([['rest', 0.5], ['i', 1.5]], true),
    // As soon as the voice is there.
    late = (poses) => poses.slice(40);
  assert.ok(alone.some(({ open }) => open > 0.3));
  assert.deepEqual(silent.map(({ open }) => open), alone.map(({ open }) => open));
  assert.ok(late(spoken).every((pose) => vowelOf(pose) === 'i'));
  assert.ok(!late(alone).every((pose) => vowelOf(pose) === 'i'));
});

test('A camera has the mouth while nobody speaks, and a voice takes it over', async () => {
  const seen = { face: {} },
    { elements: e, watch } = await openWithVoice([['rest', 4], ['i', 1]], { seen });
  await e.modeCamera.onclick();
  e.micToggle.onclick();
  await settle();
  // The camera gets to know the face before somebody opens the mouth without a sound.
  await watch(2);
  seen.face = { mouth: { gap: 0.2 } };
  await watch(1.5);
  assert.ok(sliderValues(e).open > 0.7, `${sliderValues(e).open}`);
  await watch(1);
  assert.equal(vowelOf(sliderValues(e)), 'i');
});

test('A moment on the timeline has its own mouth, whoever had it before', async () => {
  const mouthAt = async (isListening) => {
    const { elements: e, wait } = await openWithVoice([['rest', 1]]);
    openTab(e, 'animation');
    e.keyTrack.value = 'open';
    e.keyTrack.onchange();
    e.keyValue.value = 0.6;
    e.keyValue.oninput();
    e.keySet.onclick();
    openTab(e, 'pose');
    await e.modeCamera.onclick();
    if (isListening) e.micToggle.onclick();
    await settle();
    wait(0.2);
    openTab(e, 'animation');
    e.keySeek.oninput({ target: { value: 0 } });
    return sliderValues(e).open;
  };
  const usual = await mouthAt(false);
  assert.equal(usual, 0.6);
  assert.equal(await mouthAt(true), usual);
});

test('Whoever turns the microphone off is told so, even while it is still being opened', async () => {
  const { elements: e } = await openWithVoice([]);
  for (const isOpen of [true, false]) {
    e.micToggle.onclick();
    if (isOpen) await settle();
    e.micToggle.onclick();
    await settle();
    assert.match(e.status.textContent, /オフにしました/);
    assert.equal(e.micToggle.classList.contains('on'), false);
  }
});

test('The microphone ends with the camera and comes back with it', async () => {
  const { elements: e, streams } = await openWithVoice([]);
  await e.modeCamera.onclick();
  e.micToggle.onclick();
  await settle();
  e.camClose.onclick();
  assert.ok(streams[0].isStopped);
  assert.equal(e.micToggle.classList.contains('on'), false);
  await e.modeCamera.onclick();
  await settle();
  assert.equal(streams.length, 2);
  assert.equal(e.micToggle.classList.contains('on'), true);
});

test('Whoever leaves the page leaves no microphone open', async () => {
  const { elements: e, streams, page } = await openWithVoice([]);
  e.micToggle.onclick();
  await settle();
  assert.ok(!streams[0].isStopped);
  page.pagehide();
  assert.ok(streams[0].isStopped);
});

test('The sensitivity of the microphone decides how far a voice opens the mouth', async () => {
  const openAt = async (sensitivity) => {
      const { elements: e, wait } = await openWithVoice([['rest', 0.5], ['e', 0.5]]);
      e.camMicSens.value = sensitivity;
      e.camMicSens.oninput();
      e.micToggle.onclick();
      await settle();
      wait(0.9);
      return sliderValues(e).open;
    },
    [low, usual, high] = [await openAt(0.5), await openAt(1), await openAt(2)];
  assert.ok(low < usual - 0.05 && usual < high - 0.05, `${low}, ${usual}, ${high}`);
});

test('The line on the button shows a sound that does not move the mouth', async () => {
  const { elements: e, wait } = await openWithVoice([['rest', 1]], { noise: 0.03 }),
    line = {};
  e.micToggle.style = { setProperty: (name, value) => (line[name] = value) };
  e.micToggle.onclick();
  await settle();
  wait(0.9, ({ open }) => assert.equal(open, 0));
  assert.ok(parseInt(line['--mic-lvl']) > 30, line['--mic-lvl']);
  e.micToggle.onclick();
  assert.equal(line['--mic-lvl'], '0%');
});

test('A microphone that does not open says why', async () => {
  const refuse = new Error('Permission denied'),
    { elements: e } = await openWithVoice([], { refuse });
  e.micToggle.onclick();
  await settle();
  assert.match(e.status.textContent, /Permission denied/);
  assert.equal(e.micToggle.classList.contains('on'), false);
  const { elements: bare } = await openEditor({ navigator: {} });
  bare.micToggle.onclick();
  await settle();
  assert.match(bare.status.textContent, /マイク非対応/);
});

test('The mouth stays open for its shape while the microphone is on', async () => {
  const { elements: e, wait } = await openWithVoice([['rest', 5]]),
    choose = (key) => whenever(e, key);
  e.tabs.children.find(({ dataset }) => dataset.tab === 'warp').onclick();
  e.micToggle.onclick();
  await settle();
  choose('open');
  wait(0.5);
  assert.equal(sliderValues(e).open, 1);
  choose('always');
  wait(0.1);
  assert.equal(sliderValues(e).open, 0);
});
