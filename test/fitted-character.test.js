import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createAnatomy } from '../src/anatomy.js';
import { shotsOf, stageCamera, outputCamera } from '../src/camera.js';
import { measureCharacter, modelFor } from '../src/character-model.js';
import { initialEdits, withVisibility } from '../src/edit-state.js';
import { createFrame } from '../src/frame.js';
import { constrainLocks } from '../src/hair-contact.js';
import { blendTurn } from '../src/turns.js';
import { defaults } from '../src/skeleton.js';
import { refitGroups } from '../src/physics-fit.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { aiko, doc, resized } from './other-character.js';

const SIZE = 0.6, LEFT = 500, TOP = 300, WIDTH = 1050, HEIGHT = 1402;
const other = resized(SIZE, LEFT, TOP), still = new Dynamics().positions();
const model = modelFor(doc, other.parts, doc.parts, other.joints);
const drawAiko = createRenderer(doc, aiko.textures, createCanvas),
  drawOther = createRenderer(model, other.textures, createCanvas);

function picture(draw, place, pose, { motion = still, debug } = {}) {
  const canvas = createCanvas(WIDTH, HEIGHT), c = canvas.getContext('2d');
  place(c);
  draw(c, { ...neutral, ...pose }, motion, {}, undefined, debug);
  return c.getImageData(0, 0, WIDTH, HEIGHT).data;
}
const both = (pose, options) => [
  picture(drawAiko, (c) => c.scale(SIZE, SIZE), pose, options),
  picture(drawOther, (c) => c.translate(-LEFT, -TOP), pose, options),
];
// How many of the places that show something look different.
function difference([a, b]) {
  let shown = 0, different = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] < 9 && b[i + 3] < 9) continue;
    shown++;
    if ([0, 1, 2].some((n) => Math.abs((a[i + n] * a[i + 3] - b[i + n] * b[i + 3]) / 255) > 60)) different++;
  }
  return different / shown;
}

test('A character of another size in another place moves as the template does', () => {
  for (const [pose, most] of [
    [{}, 0.001], [{ yaw: 30 }, 0.02], [{ yaw: -20, pitch: -20 }, 0.01], [{ pitch: 25 }, 0.01], [{ roll: 15, blink: 1 }, 0.01],
    [{ open: 1, breath: 1 }, 0.01], [{ armR: 60, armL: 20 }, 0.04], [{ elbowR: 90, elbowL: 40 }, 0.07],
  ]) {
    const share = difference(both(pose));
    assert.ok(share < most, `${JSON.stringify(pose)}: ${(share * 100).toFixed(2)}% of it looks different`);
  }
});

test('Its hair, its skirt and its tail swing as far, for its size', () => {
  const swing = [0, 14, 30, 44], motion = { ...still, back: swing, sideL: swing, tail: swing, skirt: swing, belt: swing };
  assert.ok(difference(both({}, { motion })) < 0.03);
  assert.ok(difference([both({})[1], both({}, { motion })[1]]) > 0.1, 'nothing has moved');
});

test('Without a frame of its own, such a character would come apart', () => {
  const draw = createRenderer({ ...doc, parts: other.parts }, other.textures, createCanvas);
  const pose = { yaw: 30, roll: 15 }, wrong = picture(draw, (c) => c.translate(-LEFT, -TOP), pose);
  const share = difference([both(pose)[0], wrong]);
  assert.ok(share > 0.1, share);
});

test('The bones, the springs and the handles are shown where the character is', () => {
  const warp = { id: 'head', active: -1, hover: -1 }, warps = undefined;
  for (const debug of [{ bones: true }, { physicsGroup: 'back' }, { contacts: true }, { mesh: true }]) {
    const [plain] = [both({})[1]], shown = both({}, { debug })[1];
    let [left, right, top] = [WIDTH, 0, HEIGHT];
    for (let i = 0; i < plain.length; i += 4) {
      if (plain[i] === shown[i] && plain[i + 1] === shown[i + 1] && plain[i + 3] === shown[i + 3]) continue;
      const x = (i / 4) % WIDTH, y = Math.floor(i / 4 / WIDTH);
      [left, right, top] = [Math.min(left, x), Math.max(right, x), Math.min(top, y)];
    }
    assert.ok(right > left, `${Object.keys(debug)} shows nothing`);
    assert.ok(left > 380 * SIZE && right < 1360 * SIZE && top > 40 * SIZE, `${Object.keys(debug)}: ${[left, right, top]}`);
  }
  // The handles need the grids of a character, which are empty here.
  const canvas = createCanvas(WIDTH, HEIGHT), c = canvas.getContext('2d');
  c.translate(-LEFT, -TOP);
  drawOther(c, { ...neutral }, still, {}, undefined, { warp }, warps);
  const { head } = createFrame(other.joints), [x, y] = head.from(640, 150);
  assert.ok(c.getImageData(Math.round(x - LEFT), Math.round(y - TOP), 1, 1).data[3] > 0, 'no handle at the corner of the head');
});

test('A character that was drawn over the template keeps moving by the template alone', () => {
  assert.equal(measureCharacter({ parts: doc.parts, textures: aiko.textures }, false, createCanvas), null);
  assert.deepEqual(measureCharacter(other, true, createCanvas), other.joints);
  const nothing = other.parts.map((part) => ({ ...part, missing: true }));
  assert.equal(measureCharacter({ parts: nothing, textures: {} }, false, createCanvas), null);
  assert.equal(modelFor(doc, doc.parts, doc.parts, null).groups, doc.groups);
});

test('Lids close with the lashes that are there if nobody has painted a closed eye', () => {
  const layers = withVisibility(initialEdits(doc), ['shutR', 'shutL'], false).layers;
  const parts = other.parts.map((part) => (/^shut/.test(part.id) ? { ...part, missing: true } : part));
  const draw = createRenderer(modelFor(doc, parts, doc.parts, other.joints), other.textures, createCanvas);
  const eye = (pose) => {
    const canvas = createCanvas(WIDTH, HEIGHT), c = canvas.getContext('2d');
    c.translate(-LEFT, -TOP);
    draw(c, { ...neutral, ...pose }, still, layers);
    const { data } = c.getImageData(Math.round(785 * SIZE), Math.round(395 * SIZE), Math.round(50 * SIZE), Math.round(45 * SIZE));
    let dark = 0, red = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] < 300) dark++;
      if (data[i] > 150 && data[i + 1] < 70 && data[i + 2] < 80) red++;
    }
    return { dark, red };
  };
  const open = eye({}), closed = eye({ blink: 1 });
  assert.ok(open.red > 20 && closed.red < open.red / 4, `iris ${open.red} → ${closed.red}`);
  assert.ok(closed.dark > 10, `lashes ${closed.dark}`);
});

test('Shorter parts swing faster, and the end of a shorter cloth does not swing as far', () => {
  const halved = (ids) => {
    const parts = other.parts.map((part) => (ids.includes(part.id) ? { ...part, height: part.height / 2 } : part));
    return modelFor(doc, parts, doc.parts, other.joints).groups;
  };
  const same = halved([]), short = halved(['back', 'skirt']);
  for (const [group, values] of Object.entries(same))
    for (const [i, value] of values.entries()) assert.ok(Math.abs(value - doc.groups[group][i]) <= 0.03, `${group} ${values}`);
  assert.ok(short.back[1] > same.back[1] * 1.3 && short.back[0] === same.back[0]);
  assert.ok(short.skirt[1] > same.skirt[1] * 1.3 && short.skirt[0] < same.skirt[0] * 0.6);
  assert.deepEqual(short.tail, same.tail);
  assert.deepEqual(short.sleeves, doc.groups.sleeves);
});

test('Another version of a character gets the springs that suit it, except for those that somebody has set', () => {
  const before = { back: [1, 2, 3, 4], tail: [1, 1, 1, 1] }, after = { back: [4, 3, 2, 1], tail: [2, 2, 2, 2] };
  const kept = refitGroups({ back: [1, 2, 3, 4], tail: [1, 1, 1, 5] }, before, after);
  assert.deepEqual(kept, { back: [4, 3, 2, 1], tail: [1, 1, 1, 5] });
});

test('A lock is stopped by the shoulders of a character, whatever the size of its head is', () => {
  const swing = [0, 0, 0, 0].map((_, i) => -14 * i), motion = { ...still, sideR: swing.map((n) => -n), sideL: swing };
  const correctionOf = (joints) => {
    const anatomy = createAnatomy(joints ? modelFor(doc, other.parts, doc.parts, joints) : doc), rig = defaults;
    const posed = anatomy.pose(neutral, motion, rig), hang = (n) => (x, y) => [x + (n * (y - 310)) / 5, y], traces = [];
    const lock = (n) => ({ sideR: hang(n), midR: hang(n), sideL: hang(-n), midL: hang(-n) });
    constrainLocks(lock(1), lock(0), posed.model, neutral, rig, blendTurn(0, 0), motion, traces, { anatomy, posed });
    return traces.map((trace) => trace.filter(({ key }) => key.startsWith('mid')).map(({ correction }) => correction));
  };
  const usual = correctionOf(null), same = correctionOf(other.joints);
  assert.ok(Math.max(...usual.flat().map(Math.abs)) > 20, 'nothing stops the locks');
  for (const [i, side] of usual.entries())
    for (const [j, value] of side.entries()) assert.ok(Math.abs(value - same[i][j]) < 6, `${j}: ${value} and ${same[i][j]}`);
  // A body that is half as wide leaves more room beside it.
  const { shoulders: { R, L } } = other.joints, middle = (R[0] + L[0]) / 2, narrow = ([x, y]) => [(x + middle) / 2, y];
  const slim = correctionOf({ ...other.joints, shoulders: { R: narrow(R), L: narrow(L) } });
  const sum = (sides) => sides.flat().reduce((total, value) => total + Math.abs(value), 0);
  assert.ok(sum(slim) < sum(same) * 0.95, `${sum(slim)} and ${sum(same)}`);
});

test('A shot is never empty, even if the joints of a character are far above its parts', () => {
  const low = { ...model, parts: model.parts.map((part) => ({ ...part, y: 2300 })) };
  for (const { width, height } of [...shotsOf(low).stage, shotsOf(low).thumbnail]) assert.ok(width > 0 && height > 0);
});

test('The cameras look at the head and the shoulders of a character wherever it stands', () => {
  const shots = shotsOf(model), { frame, joints } = model, W = 800, H = 900;
  for (const view of [1, 2, 3]) {
    const { scale, tx, ty, originX, originY } = stageCamera(view, W, H, neutral, 12, shots);
    const at = (x, y) => [tx + (x - originX) * scale, ty + (y - originY) * scale];
    const [x, y] = at(joints.middle, view === 3 ? joints.crown : joints.row);
    assert.ok(Math.abs(x - W / 2) < 1 && y > 0 && y < H * 0.75, `${view}: ${x}, ${y}`);
    if (view === 2) assert.ok(at(0, joints.chin)[1] > H * 0.55, 'the face is small');
  }
  for (const view of ['bust', 'face']) {
    const { scale, x, y } = outputCamera(view, 1080, 1080, neutral, shots);
    assert.ok(Math.abs(x + (joints.middle - doc.w / 2) * scale - 540) < 1, view);
    const top = Math.min(...other.parts.map((part) => part.y));
    assert.ok(y + scale * top >= 0, `${view} cuts off the ears`);
    assert.ok(y + scale * joints.chin < 1080 && scale > outputCamera(view, 1080, 1080, neutral).scale, view);
  }
  assert.deepEqual(outputCamera('full', 1080, 1080, neutral, shots), outputCamera('full', 1080, 1080, neutral));
  assert.ok(frame.head.scale > 0);
});
