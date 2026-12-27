import assert from 'node:assert/strict';
import test from 'node:test';
import { shotsOf, stageCamera } from '../src/camera.js';
import { neutral } from '../src/motion.js';
import { openEditor } from './open-editor.js';
import { doc } from './arm-stage.js';

const near = (actual, expected, far = 1.5) =>
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= far, `${actual} is not ${expected}`));

// The tab for shapes with one part, in the view that it comes with.
async function openShapes(part, view) {
  const editor = await openEditor(), { elements: e, tick, downloads } = editor, { screen } = e;
  let now = 0;
  const show = () => tick(now += 20);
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
  assert.deepEqual((await saved()).shapes, {});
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
  e.pointsHere.checked = true;
  e.pointsHere.onchange();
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
