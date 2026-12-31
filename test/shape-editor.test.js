import assert from 'node:assert/strict';
import test from 'node:test';
import { shotsOf, stageCamera } from '../src/camera.js';
import { neutral } from '../src/motion.js';
import { createWindow, openEditor, poseRows, TextUrl, whenever } from './open-editor.js';
import { doc } from './arm-stage.js';

const near = (actual, expected, far = 1.5) =>
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= far, `${actual} is not ${expected}`));

// The tab for shapes with one part, in the view that it comes with.
async function openShapes(part, view, isLive = false) {
  let now = 0;
  const globals = isLive ? { window: createWindow({}), URL: TextUrl, performance: { now: () => now } } : {};
  const { elements: e, tick, downloads } = await openEditor(globals), { screen } = e;
  const show = (ms = 20) => tick(now += ms);
  screen.getBoundingClientRect = () => ({ left: 0, top: 0 });
  e.showWarp.checked = true;
  e.pointReach.value = '0';
  e.pointDensity.value = 'medium';
  e.rest.onclick();
  e.tabs.children.find(({ dataset }) => dataset.tab === 'warp').onclick();
  e.pointTarget.value = part;
  e.pointTarget.onchange();
  show();
  // It is easier to tell where something is in a view that is not a close one.
  const closest = +e.pointZoom.value;
  e.views.children[view].onclick();
  show();
  const { scale, tx, ty, originX, originY } = stageCamera(view, 640, 640, neutral, 12, shotsOf(doc)),
    at = ([x, y]) => ({ pointerId: 1, button: 0, clientX: tx + (x - originX) * scale, clientY: ty + (y - originY) * scale });
  const saved = async () => {
    e.save.onclick();
    const file = downloads.pop();
    return { file, shapes: JSON.parse(await file.text()).shapes };
  };
  const drag = (from, to) => {
    screen.onpointerdown(at(from));
    show();
    screen.onpointermove(at(to));
    show();
    screen.onpointerup(at(to));
    show();
  };
  const choose = (tool) => e.pointTools.children.find(({ dataset }) => dataset.tool === tool).onclick();
  return { e, at, closest, saved, drag, choose, show, click: (place) => drag(place, place) };
}
const CORNERS = [[800, 960], [950, 960], [800, 1080], [950, 1080]];

test('Points are added with a click, and change the shape of a part when somebody drags them', async () => {
  const { e, saved, drag, choose, show, click } = await openShapes('skirt', 0), { screen } = e;
  choose('add');
  for (const place of CORNERS) click(place);
  const { shapes: { skirt: { points, keys } } } = await saved();
  points.forEach((point, i) => near(point, CORNERS[i]));
  assert.deepEqual(keys, {});

  choose('move');
  show();
  const before = screen.toBuffer('image/png');
  drag(CORNERS[3], [990, 1090]);
  const { file, shapes: { skirt } } = await saved();
  near(skirt.keys.always[3], [40, 10], 3);
  assert.deepEqual(skirt.keys.always.slice(0, 3), [[0, 0], [0, 0], [0, 0]]);
  assert.ok(!before.equals(screen.toBuffer('image/png')));

  e.editUndo.onclick();
  assert.deepEqual((await saved()).shapes.skirt.keys, {});
  await e.file.onchange({ target: { files: [file] } });
  assert.deepEqual((await saved()).shapes.skirt, skirt);
});

test('Lines, single points and the whole set go again', async () => {
  const { e, saved, choose, click } = await openShapes('skirt', 0);
  choose('add');
  for (const place of CORNERS) click(place);
  choose('link');
  click(CORNERS[0]);
  click(CORNERS[3]);
  assert.deepEqual((await saved()).shapes.skirt.links, [[0, 3]]);
  click(CORNERS[1]);
  click(CORNERS[2]);
  assert.deepEqual((await saved()).shapes.skirt.links, [[0, 3]], 'It would cross the other one');

  choose('move');
  click(CORNERS[1]);
  assert.equal(e.pointRemove.disabled, false);
  e.screen.onkeydown({ key: 'Delete', preventDefault() {} });
  const { skirt } = (await saved()).shapes;
  assert.deepEqual([skirt.points.length, skirt.links], [3, [[0, 2]]]);
  e.pointsClear.onclick();
  // The sleeves of Aiko keep the points that she comes with.
  assert.equal((await saved()).shapes.skirt, undefined);
});

test('A shape for a pose is made in that pose, and the character goes back to it first', async () => {
  const { e, saved, drag, show } = await openShapes('skirt', 0), { lean } = poseRows(e), leaning = () => +lean.children[1].value;
  e.pointsAuto.onclick();
  show();
  whenever(e, 'leanRight');
  show();
  assert.equal(leaning(), 10);
  drag([875, 1020], [905, 1020]);
  const { keys } = (await saved()).shapes.skirt;
  assert.deepEqual(Object.keys(keys), ['leanRight']);
  assert.ok(e.pointHigh.classList.contains('edited'));
  assert.ok(!e.pointLow.classList.contains('edited'));

  lean.children[1].value = 4;
  lean.children[1].oninput();
  show();
  e.screen.onkeydown({ key: 'PageDown', preventDefault() {} });
  e.screen.onkeydown({ key: 'ArrowUp', preventDefault() {} });
  assert.equal(leaning(), 10);
  assert.deepEqual((await saved()).shapes.skirt.keys, keys, 'This key only leans the body');
  whenever(e, 'turn');
  assert.equal(leaning(), 0, 'The pose is over');
  whenever(e, 'leanRight');
  whenever(e, 'always');
  assert.equal(leaning(), 0);
});

test('A slider shows the shape between its two ends, which are where somebody changes it', async () => {
  const { e, saved, show } = await openShapes('foreR', 1), { elbowR } = poseRows(e), bend = () => +elbowR.children[1].value,
    press = (key) => e.screen.onkeydown({ key, shiftKey: true, preventDefault() {} }),
    slide = (value) => {
      e.pointAmount.value = String(value);
      e.pointAmount.oninput();
      show();
    };
  e.pointsAuto.onclick();
  show();
  assert.equal(e.pointSlider.hidden, true);
  whenever(e, 'elbowR-');
  show();
  assert.deepEqual([e.pointSlider.hidden, bend(), e.pointAmount.min, e.pointAmount.max], [false, -140, -140, 130]);
  press('PageDown');
  press('ArrowRight');
  slide(65);
  assert.equal(bend(), 65);
  assert.match(e.pointHint.textContent, /左端か右端/);
  press('PageDown');
  press('ArrowRight');
  assert.equal(bend(), 130, 'It goes to the closer end first');
  press('ArrowRight');
  assert.deepEqual(Object.keys((await saved()).shapes.foreR.keys), ['elbowR-', 'elbowR+']);
  assert.ok(e.pointLow.classList.contains('edited') && e.pointHigh.classList.contains('edited'));
  e.pointMiddle.onclick();
  assert.equal(bend(), 0);

  // The slider of the pose tab moves the one next to the points as well.
  elbowR.children[1].value = 20;
  elbowR.children[1].oninput();
  assert.equal(+e.pointAmount.value, 20);

  const [low, high] = e.pointUsed.children;
  assert.match(low.textContent, /-140°/);
  low.onclick();
  assert.equal(bend(), -140);
  assert.equal(e.pointUsed.children.length, 2);
  assert.match(high.textContent, /130°/);
  whenever(e, 'breath+');
  assert.equal(e.pointLow.hidden, true, 'There is nothing below the start of this one');
});

test('Nobody changes the shape of a direction while a face covers it', async () => {
  const { e, saved, drag, show } = await openShapes('skirt', 0, true);
  e.pointsAuto.onclick();
  show();
  whenever(e, 'turn');
  show();
  e.liveExpressions.children.find(({ dataset }) => dataset.name === 'surprised').onclick();
  for (let i = 0; i < 4; i++) show(250);
  drag([875, 1020], [905, 1020]);
  assert.deepEqual((await saved()).shapes.skirt.keys, {});
  assert.match(e.status.textContent, /終わって|等/);
});

test('The view goes along when a pose takes a part somewhere else', async () => {
  const { e, at, saved, choose, show } = await openShapes('cuffR', 1), { screen } = e;
  choose('add');
  whenever(e, 'raiseR');
  show();
  await null;
  show();
  // In this view, the raised cuff is on the left, far above its place in the picture.
  const pointer = at([200, 470]);
  screen.onpointerdown(pointer);
  screen.onpointerup(pointer);
  const [[x, y]] = (await saved()).shapes.cuffR.points;
  assert.ok(x > 400 && x < 720 && y > 1050 && y < 1300, `${x} ${y}`);

  e.pointTarget.value = 'handR';
  e.pointTarget.onchange();
  show();
  whenever(e, 'always');
  show();
  const closer = +e.pointZoom.value;
  whenever(e, 'raiseR');
  show();
  assert.equal(+e.pointZoom.value, 1);
  assert.ok(closer > 2, `${closer}`);
  const { textContent } = e.status;
  assert.match(textContent, /手のひら/, 'It says which picture is there instead');
  whenever(e, 'always');
  show();
  assert.notEqual(e.status.textContent, textContent);
  assert.equal(+e.pointZoom.value, closer);
});

test('A drag that something interrupts leaves the other points alone', async () => {
  const { e, at, saved, drag, choose, show, click } = await openShapes('skirt', 0), { screen } = e;
  choose('add');
  for (const place of CORNERS) click(place);
  choose('move');
  drag(CORNERS[3], [980, 1080]);
  const { always } = (await saved()).shapes.skirt.keys;

  screen.onpointerdown(at(CORNERS[0]));
  show();
  screen.onpointermove({ ...at([700, 700]), pointerId: 2 });
  screen.onpointerup({ ...at([700, 700]), pointerId: 2 });
  screen.onpointermove(at([790, 960]));
  show();
  screen.onkeydown({ key: 'Delete', preventDefault() {} });
  screen.onpointermove(at([500, 960]));
  screen.onpointerup(at([500, 960]));
  const { points, keys } = (await saved()).shapes.skirt;
  assert.equal(points.length, 3);
  assert.deepEqual(keys.always, always.slice(1));
});

test('The keyboard chooses a point and moves it', async () => {
  const { e, saved, choose, click } = await openShapes('skirt', 0), press = (key, shiftKey = false) => {
    let isTaken = false;
    e.screen.onkeydown({ key, shiftKey, preventDefault: () => (isTaken = true) });
    return isTaken;
  };
  choose('add');
  for (const place of CORNERS) click(place);
  choose('move');
  press('PageDown');
  press('PageDown');
  assert.match(e.status.textContent, /2 \/ 4/);
  press('ArrowRight', true);
  assert.ok(press('ArrowUp'));
  assert.equal(press('a'), false);
  near((await saved()).shapes.skirt.keys.always[1], [10, -1], 0.5);
  choose('add');
  press('PageUp');
  press('ArrowLeft', true);
  const { points } = (await saved()).shapes.skirt;
  near(points[3], [940, 1080], 2);
});

test('A small part is shown closer, and the wheel keeps what is below the pointer', async () => {
  const { e, at, closest, saved, choose, show, click } = await openShapes('mouth', 2), { screen } = e;
  assert.ok(closest > 2 && closest < 6, `${closest}`);
  assert.equal(+e.pointZoom.value, 1);
  choose('add');
  click([860, 480]);
  const pointer = at([860, 480]);
  screen.onwheel({ ...pointer, deltaY: -400, preventDefault() {} });
  show();
  assert.ok(Math.abs(+e.pointZoom.value - Math.E) < 1e-9);
  screen.onpointerdown(pointer);
  screen.onpointerup(pointer);
  assert.equal((await saved()).shapes.mouth.points.length, 1, 'The point is still below the pointer');
  screen.onpointerdown({ ...pointer, clientX: pointer.clientX + 30 });
  screen.onpointerup(pointer);
  const { points } = (await saved()).shapes.mouth;
  assert.equal(points.length, 2);
  assert.ok(points[1][0] - points[0][0] < 16, 'It is much closer than before');
});

test('A shape for one direction leaves the others alone', async () => {
  const { e, saved, drag, show } = await openShapes('bangs', 2);
  e.pointsAuto.onclick();
  show();
  const { points } = (await saved()).shapes.bangs;
  assert.ok(points.length > 20, `${points.length}`);
  whenever(e, 'turn');
  show();
  const [x, y] = points.reduce((best, place) => (Math.hypot(place[0] - 875, place[1] - 300) <
    Math.hypot(best[0] - 875, best[1] - 300) ? place : best));
  drag([x, y], [x + 20, y]);
  const { keys } = (await saved()).shapes.bangs;
  assert.deepEqual(Object.keys(keys), ['center']);
  assert.equal(keys.center.filter(([dx, dy]) => dx || dy).length, 1);
  assert.ok(e.centerWarp.classList.contains('edited'));
  assert.ok(!e.leftWarp.classList.contains('edited'));
  e.pointsReset.onclick();
  assert.deepEqual((await saved()).shapes.bangs.keys, {});
});

test('A sign of a hand is made as soon as somebody chooses it, and gets points of its own', async () => {
  const { e, at, saved, choose, show } = await openShapes('palm', 1), { screen } = e, { armR, elbowR } = poseRows(e),
    settle = async () => {
      show();
      await null;
      show();
    };
  assert.equal(+elbowR.children[1].value, 80);
  await settle();
  e.pointsAuto.onclick();
  show();
  const { points } = (await saved()).shapes.palm;
  assert.ok(points.length > 8, `${points.length}`);

  // The part stays visible while the head turns, and in a pose.
  whenever(e, 'turn');
  await settle();
  assert.equal(+elbowR.children[1].value, 80);
  whenever(e, 'raiseR');
  await settle();
  assert.equal(+armR.children[1].value, 90);
  choose('move');
  screen.onkeydown({ key: 'PageDown', preventDefault() {} });
  screen.onkeydown({ key: 'ArrowRight', shiftKey: true, preventDefault() {} });
  const { palm } = (await saved()).shapes;
  assert.deepEqual(Object.keys(palm.keys), ['raiseR']);

  // A raised hand does not show its back.
  e.pointTarget.value = 'palmBack';
  e.pointTarget.onchange();
  whenever(e, 'raiseR');
  await settle();
  assert.match(e.status.textContent, /手のひら/);
  whenever(e, 'always');
  e.pointTarget.value = 'palm';
  e.pointTarget.onchange();

  // Once somebody has lowered the arm, the character goes back first.
  whenever(e, 'always');
  e.rest.onclick();
  show();
  const pointer = at([875, 900]);
  screen.onpointerdown(pointer);
  screen.onpointerup(pointer);
  assert.equal(+elbowR.children[1].value, 80);
  assert.deepEqual((await saved()).shapes.palm, palm);

  e.pointTarget.value = 'skirt';
  e.pointTarget.onchange();
  assert.equal(+elbowR.children[1].value, 0, 'The skirt can be seen without it');
});

test('The points of a face go along when somebody moves its layer, and come back with undo', async () => {
  const { e, saved, show } = await openShapes('face', 2), key = (name, shiftKey = false) =>
    e.screen.onkeydown({ key: name, shiftKey, preventDefault() {} });
  e.pointsAuto.onclick();
  show();
  const { points } = (await saved()).shapes.face;
  e.tabs.children.find(({ dataset }) => dataset.tab === 'layer').onclick();
  e.part.value = 'face';
  e.part.onchange();
  key('ArrowRight', true);
  key('ArrowUp');
  const { file } = await saved(), { layers, shapes } = JSON.parse(await file.text());
  assert.deepEqual([layers.face.x, layers.face.y], [10, -1]);
  shapes.face.points.forEach((point, i) => near(point, [points[i][0] + 10, points[i][1] - 1], 0.01));

  e.resetLayer.onclick();
  shapes.face.points = (await saved()).shapes.face.points;
  shapes.face.points.forEach((point, i) => near(point, points[i], 0.01));
  e.editUndo.onclick();
  near((await saved()).shapes.face.points[0], [points[0][0] + 10, points[0][1] - 1], 0.01);

  // The points of a file are already where its layers are.
  const { points: placed } = JSON.parse(await file.text()).shapes.face;
  e.resetLayer.onclick();
  await e.file.onchange({ target: { files: [file] } });
  assert.deepEqual((await saved()).shapes.face.points, placed);
});
