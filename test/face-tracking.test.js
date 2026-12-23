import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { DICT } from '../src/i18n.js';
import { controls } from '../src/keyframes.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { defaults } from '../src/skeleton.js';
import { BROW, OPEN, SHUT, attachVideo, createCamera, paintFace, settle } from './fake-camera.js';
import { createWindow, openEditor } from './open-editor.js';

// The editor behind a camera. `look` shows it a face, long enough for the
// smoothing to settle, and returns the pose of the character. The first face is
// the one that the calibration takes.
async function openCamera({ first = {}, ...globals } = {}) {
  const seen = { face: first };
  const { elements: e, tick } = await openEditor({ ...createCamera(seen), ...globals });
  attachVideo(e);
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  await e.modeCamera.onclick();
  await settle();
  let now = 0;
  const look = (face = {}, seconds = 2) => {
    seen.face = face;
    for (let i = 0; i < seconds * 10; i++) tick((now += 100));
    return Object.fromEntries(controls.map(([name], i) => [name, +e.poses.children[i].children[1].value]));
  };
  look(first);
  return { e, look };
}

// What the character shows on the left and on the right of the screen.
const lidsOf = ({ blink, wink, winkL }) => [blink + wink, blink + winkL];
const browsOf = ({ brow, browR, browL }) => [brow + browR, brow + browL];
// The smoothing never quite gets to the end.
const areCalm = (values) => assert.ok(values.every((value) => Math.abs(value) < 0.01), String(values));

test('Closing one eye closes the one on the same side of the mirror and leaves the other open', async () => {
  const { look } = await openCamera();
  assert.deepEqual(lidsOf(look()), [0, 0]);
  const [leftOfScreen, open] = lidsOf(look({ lids: { Left: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.05 } }));
  assert.ok(leftOfScreen > 0.6 && open < 0.05, `left eye: ${leftOfScreen}, ${open}`);
  const [other, rightOfScreen] = lidsOf(look({ lids: { Right: SHUT }, scores: { eyeBlinkLeft: 0.05, eyeBlinkRight: 0.6 } }));
  assert.ok(rightOfScreen > 0.6 && other < 0.05, `right eye: ${other}, ${rightOfScreen}`);
  // One sign is enough, whether it is the score or the distance of the lids.
  assert.ok(lidsOf(look({ scores: { eyeBlinkLeft: 0.6 } }))[0] > 0.6);
  assert.ok(lidsOf(look({ lids: { Left: SHUT } }))[0] > 0.6);
  assert.ok(look({ lids: { Left: SHUT, Right: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6 } }).blink > 0.6);
});

// Someone who turns and looks down, at a second screen for example, was filmed
// with these values. Both eyes are lowered, but the far one is seen at an angle
// and does not count as shut.
test('Looking down with the head turned closes both eyes instead of winking', async () => {
  const { look } = await openCamera();
  for (const [turn, near, far] of [[-28, 'Left', 'Right'], [28, 'Right', 'Left']]) {
    const down = { turn, lids: { [near]: SHUT }, scores: { ['eyeBlink' + near]: 0.75, ['eyeBlink' + far]: 0.3 } };
    const lids = lidsOf(look(down));
    assert.ok(Math.min(...lids) > 0.9, `turned by ${turn}: ${lids}`);
    assert.ok(Math.max(...lidsOf(look({ turn }))) < 0.05);
  }
  // On a head that is turned less, both eyes count. Their irises are down as well.
  for (const [turn, near, far] of [[-17, 'Left', 'Right'], [17, 'Right', 'Left']]) {
    const lids = { [near]: SHUT + 0.04, [far]: OPEN * 0.75 },
      scores = { ['eyeBlink' + near]: 0.6, ['eyeBlink' + far]: 0.3 };
    const { wink, winkL } = look({ turn, look: { y: -0.12 }, lids, scores });
    assert.ok(Math.max(wink, winkL) < 0.05, `turned by ${turn}: ${wink}, ${winkL}`);
  }
});

test('A wink still works with the head turned a little', async () => {
  const { look } = await openCamera();
  for (const turn of [-14, 14]) {
    const [shut, open] = lidsOf(look({ turn, lids: { Left: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.05 } }));
    assert.ok(shut > 0.6 && open < 0.05, `turned by ${turn}: ${shut}, ${open}`);
  }
});

test('The head turns to the same side of the mirror, also when only the landmarks tell where it points', async () => {
  const { look } = await openCamera();
  assert.ok(look({ turn: 20 }).yaw < -15);
  assert.ok(look({ turn: -20 }).yaw > 15);
  assert.ok(look({ noMatrix: true, nose: 0.6 }).yaw < -15);
  assert.ok(look({ noMatrix: true, nose: 0.4 }).yaw > 15);
});

// The editor exaggerates the difference between the brows, so the other one
// gives way a little.
test('Raising or lowering one brow moves the one on the same side of the mirror', async () => {
  const { look } = await openCamera();
  for (const [side, at] of [['Left', 0], ['Right', 1]]) {
    const raised = browsOf(look({ brows: { [side]: BROW * 1.3 }, scores: { ['browOuterUp' + side]: 0.7 } }));
    assert.ok(raised[at] > 0.6 && raised[1 - at] < 0.05, `${side} up: ${raised}`);
    const lowered = browsOf(look({ brows: { [side]: BROW * 0.7 }, scores: { ['browDown' + side]: 0.5 } }));
    assert.ok(lowered[at] < -0.6 && lowered[1 - at] > -0.05, `${side} down: ${lowered}`);
  }
});

test('The mouth moves to the same side as in a mirror', async () => {
  const { look } = await openCamera();
  assert.ok(look({ scores: { mouthLeft: 0.5 } }).mouthX < -0.6);
  assert.ok(look({ scores: { mouthRight: 0.5 } }).mouthX > 0.6);
});

test('With winks switched off both eyes always move alike', async () => {
  const { e, look } = await openCamera();
  const wink = { lids: { Left: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.05 } };
  assert.ok(look(wink).wink > 0.6);
  e.camOptWink.checked = false;
  e.camOptWink.onchange();
  const [left, right] = lidsOf(look(wink));
  assert.ok(left > 0.2 && Math.abs(left - right) < 0.01, `${left}, ${right}`);
});

// Somebody with narrow eyes, low brows and lips that do not quite close.
const RELAXED = {
  lids: { Left: 0.19, Right: 0.2 }, brows: { Left: BROW - 0.03, Right: BROW - 0.03 }, mouth: { gap: 0.03 },
  scores: { eyeBlinkLeft: 0.3, eyeBlinkRight: 0.3, browDownLeft: 0.4, browDownRight: 0.4 },
};
const TALKING = { ...RELAXED, mouth: { gap: 0.2 } };
const FACE_KEY = 'mochi-face-v1';

test('A calibration on request takes the usual face and keeps it for the next visit', async () => {
  const saved = {},
    { localStorage } = createWindow({}, saved);
  const first = await openCamera({ localStorage });
  assert.equal(first.e.camForget.hidden, true);
  assert.equal(saved[FACE_KEY], undefined, 'nobody asked to keep a face');
  assert.ok(first.look(RELAXED).blink > 0.1);
  first.e.camCalib.onclick();
  assert.match(first.e.camHint.textContent, /画面を見てください/);
  const pose = first.look(RELAXED);
  areCalm([...lidsOf(pose), pose.brow, pose.open]);
  assert.match(first.e.camHint.textContent, /覚えました/);
  assert.equal(first.e.camForget.hidden, false);
  first.look(RELAXED, 6);
  assert.equal(first.e.camHint.textContent, '');

  // The next camera starts in the middle of a word.
  const next = await openCamera({ localStorage, first: TALKING });
  assert.ok(next.look(TALKING).open > 0.8);
  areCalm(lidsOf(next.look(RELAXED)));

  next.e.camForget.onclick();
  assert.equal(saved[FACE_KEY], undefined);
  assert.equal(next.e.camForget.hidden, true);
  assert.match(next.e.camHint.textContent, /消しました/);
  // From here on the face that the camera sees first is the usual one again.
  next.look();
  assert.ok(next.look(RELAXED).blink > 0.1);
});

test('A face that is not at rest is not kept, and the reason shows in the picture', async () => {
  const saved = {};
  const { e, look } = await openCamera({ localStorage: createWindow({}, saved).localStorage });
  for (const face of [TALKING, { lids: { Left: SHUT, Right: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6 } }, null]) {
    e.camCalib.onclick();
    look(face, 5);
    assert.match(e.camHint.textContent, /もう一度/);
    assert.equal(saved[FACE_KEY], undefined);
  }
  areCalm(lidsOf(look()));
});

test('Where the browser blocks its storage a calibration lasts until the page is closed', async () => {
  const refuse = () => {
    throw new Error('blocked');
  };
  const { e, look } = await openCamera({ localStorage: { getItem: refuse, setItem: refuse, removeItem: refuse } });
  e.camCalib.onclick();
  areCalm(lidsOf(look(RELAXED)));
  assert.match(e.camHint.textContent, /保存できない/);
  assert.equal(e.camForget.hidden, true);
});

test('The line above the picture tells what the camera is doing', async () => {
  const { e, look } = await openCamera();
  const says = (key) => assert.equal(e.camLabel.textContent, DICT.ja[key]);
  says('cam.aiReady');
  look(null, 0.5);
  says('cam.searching');
  look({}, 0.1);
  says('cam.aiReady');
  look(null);
  says('cam.lostIdle');
  look({}, 0.1);
  says('cam.aiReady');
});

test('A camera that is closed and opened again knows the usual face, also in the middle of a word', async () => {
  const { e, look } = await openCamera({ localStorage: createWindow({}).localStorage });
  e.camCalib.onclick();
  look(RELAXED);
  e.camClose.onclick();
  await e.modeCamera.onclick();
  await settle();
  assert.equal(e.camHint.textContent, '');
  assert.ok(look(TALKING).open > 0.8);
  areCalm(lidsOf(look(RELAXED)));
});

// The editor behind a camera with a painted face, for the tracker that goes by
// colors. The landmarks of the model are those of `seen`.
async function openPainted(load) {
  const camera = createCamera({ face: {} }),
    saved = {};
  const { elements: e, tick } = await openEditor({
    ...camera, localStorage: createWindow({}, saved).localStorage, importVision: () => load(camera.importVision),
  });
  attachVideo(e);
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  const show = (face) => (e.camVideo = Object.assign(paintFace(face), { readyState: 4, play: async () => {} }));
  show();
  await e.modeCamera.onclick();
  await settle();
  const yaw = controls.findIndex(([name]) => name === 'yaw');
  let now = 0;
  // Returns where the head points after so many pictures.
  const run = (pictures) => {
    for (let i = 0; i < pictures; i++) tick((now += 100));
    return +e.poses.children[yaw].children[1].value;
  };
  return { e, saved, show, run, says: (key) => assert.equal(e.camLabel.textContent, DICT.ja[key]) };
}
const fail = () => Promise.reject(new Error('offline'));

test('Without a network the camera goes by the colors of the picture', async () => {
  const { e, saved, show, run, says } = await openPainted(fail);
  run(5);
  says('cam.calibing');
  assert.ok(Math.abs(run(20)) < 1);
  says('cam.offline');
  show({ x: -30 });
  assert.ok(run(20) > 10);
  // A calibration on request makes this the front, but only for now.
  e.camCalib.onclick();
  assert.ok(Math.abs(run(40)) < 1);
  assert.match(e.camHint.textContent, /今回だけ/);
  assert.deepEqual(saved, {});
});

test('A model that breaks halfway hands over to the tracker without one', async () => {
  let left = 30,
    finish;
  const { run, says, show } = await openPainted(async (load) => {
    await new Promise((resolve) => (finish = resolve));
    const { FaceLandmarker, ...vision } = await load(),
      model = await FaceLandmarker.createFromOptions();
    const detectForVideo = () => {
      if (left-- > 0) return model.detectForVideo();
      throw new Error('lost');
    };
    return { ...vision, FaceLandmarker: { createFromOptions: async () => ({ detectForVideo }) } };
  });
  // While the model loads, the other tracker gets to know the face, but it is
  // somewhere else then.
  show({ x: 40 });
  run(20);
  finish();
  await settle();
  show();
  run(28);
  says('cam.aiReady');
  run(8);
  says('cam.calibing');
  assert.ok(Math.abs(run(12)) < 1);
  says('cam.offline');
  show({ x: -30 });
  assert.ok(run(20) > 10);
});

test('A calibration that is asked for while the model loads waits for it', async () => {
  for (const isBroken of [false, true]) {
    let finish;
    const { e, saved, run, says } = await openPainted(async (load) => {
      await new Promise((resolve) => (finish = resolve));
      return isBroken ? fail() : load();
    });
    run(20);
    says('cam.loading');
    e.camCalib.onclick();
    run(60);
    assert.match(e.camHint.textContent, /画面を見てください/);
    finish();
    await settle();
    run(20);
    assert.match(e.camHint.textContent, isBroken ? /今回だけ/ : /覚えました/);
    assert.equal(FACE_KEY in saved, !isBroken);
  }
});

test('The R side is drawn on the left of the screen, and a positive mouth shift goes right', async () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const textures = Object.fromEntries(await Promise.all(doc.parts.map(async (p) => [p.id, await loadImage(p.url)])));
  const render = createRenderer(doc, textures, createCanvas);
  const c = createCanvas(doc.w / 2, 400).getContext('2d');
  c.scale(0.5, 0.5);
  // The middle of what is drawn of these parts, from left to right and from top
  // to bottom. A part that is alone is shown without its expression, so the
  // inside of the mouth keeps it company. The mouth is closed and hides that.
  const middle = (pose, ...ids) => {
    const shown = [...ids, 'cavity', 'tongue', 'teeth'];
    const layers = Object.fromEntries(doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: shown.includes(id) }]));
    c.clearRect(0, 0, doc.w, 800);
    render(c, { ...neutral, ...pose }, new Dynamics().positions(), layers, defaults);
    const { data, width } = c.getImageData(0, 0, doc.w / 2, 400);
    let x = 0,
      y = 0,
      sum = 0;
    for (let i = 3; i < data.length; i += 4) {
      const pixel = (i - 3) / 4;
      x += data[i] * (pixel % width);
      y += data[i] * Math.floor(pixel / width);
      sum += data[i];
    }
    return [(2 * x) / sum, (2 * y) / sum];
  };
  const [nose] = middle({}, 'nose');
  assert.ok(middle({ wink: 1 }, 'shutR', 'shutL')[0] < nose - 40);
  assert.ok(middle({ winkL: 1 }, 'shutR', 'shutL')[0] > nose + 40);
  assert.ok(middle({}, 'browR')[0] < nose - 40);
  assert.ok(middle({ browR: 1 }, 'browR')[1] < middle({}, 'browR')[1] - 2);
  assert.ok(middle({ mouthX: 1 }, 'smile')[0] > middle({}, 'smile')[0] + 2);
});
