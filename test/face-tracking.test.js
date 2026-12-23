import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { controls } from '../src/keyframes.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { defaults } from '../src/skeleton.js';
import { BROW, SHUT, attachVideo, createCamera, settle } from './fake-camera.js';
import { openEditor } from './open-editor.js';

// The editor behind a camera. `look` shows it a face until the smoothing has
// settled and returns the pose of the character.
async function openCamera() {
  const seen = { face: {} };
  const { elements: e, tick } = await openEditor(createCamera(seen));
  attachVideo(e);
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  await e.modeCamera.onclick();
  await settle();
  let now = 0;
  const look = (face = {}) => {
    seen.face = face;
    for (let i = 0; i < 20; i++) tick((now += 100));
    return Object.fromEntries(controls.map(([name], i) => [name, +e.poses.children[i].children[1].value]));
  };
  // The first faces are the calibration, with everything at rest.
  look();
  return look;
}

// What the character shows on the left and on the right of the screen.
const lidsOf = ({ blink, wink, winkL }) => [blink + wink, blink + winkL];
const browsOf = ({ brow, browR, browL }) => [brow + browR, brow + browL];

test('Closing one eye closes the one on the same side of the mirror and leaves the other open', async () => {
  const look = await openCamera();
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
  const look = await openCamera();
  for (const [turn, near, far] of [[-28, 'Left', 'Right'], [28, 'Right', 'Left']]) {
    const down = { turn, lids: { [near]: SHUT }, scores: { ['eyeBlink' + near]: 0.75, ['eyeBlink' + far]: 0.3 } };
    const lids = lidsOf(look(down));
    assert.ok(Math.min(...lids) > 0.9, `turned by ${turn}: ${lids}`);
    assert.ok(Math.max(...lidsOf(look({ turn }))) < 0.05);
  }
});

test('A wink still works with the head turned a little', async () => {
  const look = await openCamera();
  for (const turn of [-14, 14]) {
    const [shut, open] = lidsOf(look({ turn, lids: { Left: SHUT }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.05 } }));
    assert.ok(shut > 0.6 && open < 0.05, `turned by ${turn}: ${shut}, ${open}`);
  }
});

test('The head turns to the same side of the mirror, also when only the landmarks tell where it points', async () => {
  const look = await openCamera();
  assert.ok(look({ turn: 20 }).yaw < -15);
  assert.ok(look({ turn: -20 }).yaw > 15);
  assert.ok(look({ noMatrix: true, nose: 0.6 }).yaw < -15);
  assert.ok(look({ noMatrix: true, nose: 0.4 }).yaw > 15);
});

// The editor exaggerates the difference between the brows, so the other one
// gives way a little.
test('Raising or lowering one brow moves the one on the same side of the mirror', async () => {
  const look = await openCamera();
  for (const [side, at] of [['Left', 0], ['Right', 1]]) {
    const raised = browsOf(look({ brows: { [side]: BROW * 1.3 }, scores: { ['browOuterUp' + side]: 0.7 } }));
    assert.ok(raised[at] > 0.6 && raised[1 - at] < 0.05, `${side} up: ${raised}`);
    const lowered = browsOf(look({ brows: { [side]: BROW * 0.7 }, scores: { ['browDown' + side]: 0.5 } }));
    assert.ok(lowered[at] < -0.6 && lowered[1 - at] > -0.05, `${side} down: ${lowered}`);
  }
});

test('The mouth moves to the same side as in a mirror', async () => {
  const look = await openCamera();
  assert.ok(look({ scores: { mouthLeft: 0.5 } }).mouthX < -0.6);
  assert.ok(look({ scores: { mouthRight: 0.5 } }).mouthX > 0.6);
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
