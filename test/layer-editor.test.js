import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  EditHistory,
  readProject,
  initialEdits,
  projectFile,
  settingsFile,
} from '../src/edit-state.js';
import {
  compactLayer,
  createLayerStage,
  dragOffset,
  inverseTransformPoint,
  moveLayerOrder,
  offsetOf,
  placement,
  resolveLayerOrder,
  transformPoint,
  withoutOffset,
} from '../src/layer-stage.js';
import { readSettings } from '../src/motion.js';
import { exportPsdBuffer } from '../src/psd.js';
import { readPsd } from 'ag-psd';

test('Snap works in source pixels, Alt bypasses it and Shift locks the minor axis', () => {
  const doc = { w: 1750, h: 2336 };
  const part = { x: 419, y: 189, width: 896, height: 926 };
  const move = (dx, dy, modifiers = {}) =>
    dragOffset({ x: 0, y: 0 }, dx, dy, modifiers, true, part, doc);
  assert.deepEqual(move(6, 0), { x: 8, y: 0 });
  assert.deepEqual(move(6, 0, { altKey: true }), { x: 6, y: 0 });
  assert.deepEqual(move(-8, 3, { shiftKey: true }), { x: -8, y: 0 });
  assert.deepEqual(move(2, 175, { shiftKey: true }), { x: 0, y: 150 });
});

test('Picking ignores transparent and hidden foreground pixels', () => {
  const parts = ['back', 'bangs'].map((id) => ({
    id,
    x: 0,
    y: 0,
    width: 20,
    height: 20,
  }));
  const textures = { back: createCanvas(20, 20), bangs: createCanvas(20, 20) };
  textures.back.getContext('2d').fillRect(0, 0, 20, 20);
  textures.bangs.getContext('2d').fillRect(0, 0, 10, 20);
  const stage = createLayerStage({ parts }, textures, createCanvas);
  assert.equal(stage.pick({}, 'back', 4, 4), 'bangs');
  assert.equal(stage.pick({}, 'back', 15, 4), 'back');
  assert.equal(stage.pick({ bangs: { visible: false } }, 'back', 4, 4), 'back');
  assert.equal(stage.pick({}, 'back', 25, 4), undefined);
});

test('Undo groups slider gestures, discards abandoned branches and caps history', () => {
  const h = new EditHistory({ x: 0 });
  const gesture = {};
  for (let x = 1; x <= 10; x++) h.record({ x }, gesture);
  assert.deepEqual(h.move(-1), { x: 0 });
  h.record({ x: 14 });
  assert.equal(h.canRedo, false);
  for (let x = 15; x <= 150; x++) h.record({ x });
  assert.equal(h.entries.length, 101);
});

test('Backup preserves edited meshes and base positions independently of the offsets', () => {
  const doc = {
    id: 'demo',
    groups: {},
    w: 30,
    h: 30,
    parts: [
      {
        id: 'back',
        x: 10,
        y: 5,
        width: 10,
        height: 10,
        url: createCanvas(10, 10).toDataURL(),
      },
    ],
  };
  const state = initialEdits(doc);
  state.layers.back = { x: -8, y: 0, visible: true };
  state.warps.head.center[4] = [7, -5];
  const backup = JSON.stringify(projectFile(doc, 'Test', state));
  const copy = readProject(doc, backup);
  assert.deepEqual(copy.state, state);
  assert.equal(copy.updates[0].x, 10);
  copy.state.warps.head.center[4][0] = 42;
  assert.deepEqual(state.warps.head.center[4], [7, -5]);
});

test('Backup loader rejects unsafe layer references, duplicates and invalid settings', () => {
  const doc = {
    id: 'demo',
    groups: {},
    w: 30,
    h: 30,
    parts: ['a', 'b'].map((id) => ({
      id,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      url: createCanvas(10, 10).toDataURL(),
    })),
  };
  const data = projectFile(doc, 'Test', initialEdits(doc));
  const load = () => readProject(doc, JSON.stringify(data));
  assert.equal(load().updates.length, 2);
  data.parts[1].id = 'a';
  assert.throws(load);
  data.parts[1].id = 'b';
  data.settings.layers.a = { x: 151, y: 0, visible: true };
  assert.throws(load);
  delete data.settings.layers.a;
  data.parts[0].url = 'https://example.invalid/test.png';
  assert.throws(load);
});

test('Layer scale, rotation, and custom pivot transform and hit-test accurately', () => {
  const part = { id: 'card', x: 100, y: 100, width: 40, height: 20 };
  const layers = {
    card: compactLayer({
      x: 10,
      y: -5,
      visible: true,
      scale: 2,
      rotation: 90,
      pivotX: 0,
      pivotY: 0,
    }),
  };
  const p = placement(part, layers);
  assert.equal(p.pivotX, 110);
  assert.equal(p.pivotY, 95);
  // Model (120, 95) is +10px in X from pivot (110, 95): scaled by 2 -> (20, 0), rotated +90 deg -> (0, 20)
  const [mx, my] = transformPoint(p, p.x + 10, p.y + 0);
  assert.ok(Math.abs(mx - 110) < 1e-6);
  assert.ok(Math.abs(my - 115) < 1e-6);
  const [ux, uy] = inverseTransformPoint(p, mx, my);
  assert.ok(Math.abs(ux - (p.x + 10)) < 1e-6);
  assert.ok(Math.abs(uy - p.y) < 1e-6);

  const doc = { w: 300, h: 300, parts: [part] };
  const tex = createCanvas(40, 20);
  tex.getContext('2d').fillStyle = '#d94673';
  tex.getContext('2d').fillRect(0, 0, 40, 20);
  const stage = createLayerStage(doc, { card: tex }, createCanvas);
  // Point inside rotated + scaled box
  const [hitX, hitY] = transformPoint(p, p.x + 15, p.y + 5);
  assert.equal(stage.pick(layers, null, hitX, hitY), 'card');
  // Unrotated original right edge (145, 105) is now empty after 90-degree rotation
  assert.equal(stage.pick(layers, null, 145, 105), undefined);
});

test('Locked and zero-opacity layers are skipped by pick, and opacity modulates draw', () => {
  const parts = ['back', 'front'].map((id) => ({
    id,
    x: 0,
    y: 0,
    width: 20,
    height: 20,
  }));
  const solid = (color) => {
    const c = createCanvas(20, 20);
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, 20, 20);
    return c;
  };
  const stage = createLayerStage(
    { w: 20, h: 20, parts },
    { back: solid('#0000ff'), front: solid('#ff0000') },
    createCanvas,
  );
  assert.equal(stage.pick({}, null, 10, 10), 'front');
  // Locked foreground layer yields to layer behind it
  assert.equal(stage.pick({ front: { x: 0, y: 0, visible: true, locked: true } }, null, 10, 10), 'back');
  // Zero-opacity foreground layer also yields to layer behind it
  assert.equal(stage.pick({ front: { x: 0, y: 0, visible: true, opacity: 0 } }, null, 10, 10), 'back');

  // Half-opacity front layer blends cleanly in draw
  const out = createCanvas(20, 20);
  stage.draw(out.getContext('2d'), { back: { x: 0, y: 0, visible: false }, front: { x: 0, y: 0, visible: true, opacity: 0.5 } });
  const alpha = out.getContext('2d').getImageData(10, 10, 1, 1).data[3];
  assert.ok(alpha > 110 && alpha < 145, `expected ~50% alpha, got ${alpha}`);
});

test('Layer stacking order preserves clipping masks, updates picking and PSD export, and resets cleanly', () => {
  const doc = {
    id: 'demo',
    w: 20,
    h: 20,
    groups: {},
    parts: [
      { id: 'back', x: 0, y: 0, width: 20, height: 20 },
      { id: 'face', x: 0, y: 0, width: 20, height: 20 },
      { id: 'cheek', x: 0, y: 0, width: 20, height: 20, mask: 'face' },
      { id: 'front', x: 0, y: 0, width: 20, height: 20 },
    ],
  };
  const solid = (color) => {
    const c = createCanvas(20, 20);
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, 20, 20);
    return c;
  };
  const textures = {
    back: solid('#111111'),
    face: solid('#222222'),
    cheek: solid('#ff6699'),
    front: solid('#333333'),
  };
  // Move 'back' forward twice so it sits above 'front'
  let order = moveLayerOrder(doc, null, 'back', 1);
  assert.deepEqual(order, ['face', 'back', 'front']);
  order = moveLayerOrder(doc, order, 'back', 1);
  assert.deepEqual(order, ['face', 'front', 'back']);
  // Resolved order keeps clipping mask 'cheek' immediately after 'face'
  assert.deepEqual(
    resolveLayerOrder(doc, order).map((p) => p.id),
    ['face', 'cheek', 'front', 'back'],
  );
  // Picking respects custom layerOrder
  const stage = createLayerStage(doc, textures, createCanvas);
  assert.equal(stage.pick({}, null, 10, 10), 'front');
  assert.equal(stage.pick({}, null, 10, 10, order), 'back');

  // PSD export reflects custom stacking order and per-layer opacity
  const psdBuf = exportPsdBuffer(
    doc,
    textures,
    { back: compactLayer({ x: 0, y: 0, visible: true, opacity: 0.5 }) },
    createCanvas,
    'en',
    order,
  );
  const parsed = readPsd(psdBuf);
  assert.equal(parsed.children.length, 4);
  assert.ok(parsed.children[0].name.includes('face'));
  assert.ok(parsed.children[1].name.includes('cheek'));
  assert.ok(parsed.children[2].name.includes('front'));
  assert.ok(parsed.children[3].name.includes('back'));
  const backLayer = parsed.children[parsed.children.length - 1];
  assert.ok(Math.abs(backLayer.opacity - 0.5) < 0.02);

  // Moving 'back' back down twice returns undefined (default order)
  order = moveLayerOrder(doc, order, 'back', -1);
  order = moveLayerOrder(doc, order, 'back', -1);
  assert.equal(order, undefined);
});

test('Settings, project backup, and undo/redo preserve new layer properties and stay backward compatible', () => {
  const doc = {
    id: 'demo',
    groups: {},
    w: 40,
    h: 40,
    parts: ['a', 'b', 'c'].map((id) => ({
      id,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      url: createCanvas(10, 10).toDataURL(),
    })),
  };
  // Compact omits default optional properties for strict backward compatibility
  assert.deepEqual(
    compactLayer({ x: 5, y: -3, visible: true, scale: 1, rotation: 0, pivotX: 0.5, pivotY: 0.5, opacity: 1, locked: false }),
    { x: 5, y: -3, visible: true },
  );
  // Legacy JSON without new fields still validates cleanly
  const legacy = readSettings(doc, JSON.stringify({
    format: 'mochi-project/1',
    id: 'demo',
    groups: {},
    layers: { a: { x: 4, y: -2, visible: true } },
  }));
  assert.deepEqual(legacy.layers.a, { x: 4, y: -2, visible: true });
  assert.equal(legacy.layerOrder, undefined);

  // Full new properties + layerOrder round-trip through settingsFile, projectFile, and EditHistory
  const state = initialEdits(doc);
  const history = new EditHistory(state);
  state.layers.a = compactLayer({
    x: 4,
    y: -2,
    visible: true,
    scale: 1.25,
    rotation: -35,
    pivotX: 0.2,
    pivotY: 0.8,
    opacity: 0.75,
    locked: true,
  });
  state.layerOrder = ['b', 'c', 'a'];
  history.record(state);

  const roundTripped = readSettings(doc, JSON.stringify(settingsFile(doc, state)));
  assert.deepEqual(roundTripped.layers.a, state.layers.a);
  assert.deepEqual(roundTripped.layerOrder, ['b', 'c', 'a']);

  const backup = projectFile(doc, 'Aiko', state);
  const restored = readProject(doc, JSON.stringify(backup));
  assert.deepEqual(restored.state.layers.a, state.layers.a);
  assert.deepEqual(restored.state.layerOrder, ['b', 'c', 'a']);

  // Undo / redo restores and reapplies new properties + layerOrder
  const undone = history.move(-1);
  assert.equal(undone.layers.a, undefined);
  assert.equal(undone.layerOrder, undefined);
  const redone = history.move(1);
  assert.deepEqual(redone.layers.a, state.layers.a);
  assert.deepEqual(redone.layerOrder, ['b', 'c', 'a']);

  // Invalid values are rejected
  assert.throws(() => readSettings(doc, JSON.stringify({
    format: 'mochi-project/1', id: 'demo', groups: {},
    layers: { a: { x: 0, y: 0, visible: true, scale: 5 } },
  })));
  assert.throws(() => readSettings(doc, JSON.stringify({
    format: 'mochi-project/1', id: 'demo', groups: {},
    layers: {}, layerOrder: ['a', 'a', 'b'],
  })));
});

// A canvas with an arm and something that has no elbow.
const armDoc = {
  id: 'demo',
  groups: {},
  w: 300,
  h: 400,
  parts: ['armR', 'back'].map((id) => ({
    id, x: 20, y: 30, width: 100, height: 200, url: createCanvas(100, 200).toDataURL(),
  })),
};

test('The other settings of a layer leave the elbow alone that somebody has chosen for an arm', () => {
  const layers = { armR: compactLayer({ elbow: [70.4, 129.6] }) };
  assert.deepEqual(layers.armR, { x: 0, y: 0, visible: true, elbow: [70, 130] });
  const settings = offsetOf(layers, 'armR');
  assert.deepEqual(compactLayer({ ...settings, scale: 1.5 }).elbow, [70, 130]);
  assert.deepEqual(compactLayer(dragOffset(settings, 9, 0, {}, false)).elbow, [70, 130]);
  // The program looks for the elbow itself if nobody has chosen one.
  assert.equal(offsetOf({}, 'armR').elbow, null);
  assert.deepEqual(compactLayer({ ...settings, elbow: null }), { x: 0, y: 0, visible: true });
});

test('An elbow is saved with its arm, and a file with a broken one is refused', () => {
  const read = (elbow, id = 'armR') =>
    readSettings(armDoc, JSON.stringify({
      format: 'mochi-project/1', id: 'demo', groups: {}, layers: { [id]: { x: 0, y: 0, visible: true, elbow } },
    })).layers[id];
  assert.deepEqual(read([70, 130]).elbow, [70, 130]);
  for (const corner of [[0, 0], [300, 400]]) assert.deepEqual(read(corner).elbow, corner);
  assert.deepEqual(read(undefined), { x: 0, y: 0, visible: true });
  assert.deepEqual(read([70, 130], 'back'), { x: 0, y: 0, visible: true }, 'only arms have one');
  const broken = [null, 5, 'x', {}, [], [70], [70, 130, 1], ['70', 130], [null, 130], [-1, 130], [70, -1], [301, 130], [70, 401]];
  for (const elbow of broken) assert.throws(() => read(elbow), /error\.layer/, JSON.stringify(elbow));

  const state = initialEdits(armDoc),
    history = new EditHistory(state);
  state.layers.armR = compactLayer({ x: 4, elbow: [70, 130] });
  history.record(state);
  const { layers } = readProject(armDoc, JSON.stringify(projectFile(armDoc, 'Test', state))).state;
  assert.deepEqual(layers, { armR: { x: 4, y: 0, visible: true, elbow: [70, 130] } });
  assert.deepEqual(history.move(-1).layers, {});
  assert.deepEqual(history.move(1).layers, layers);
});

test('The elbow goes along when the offset of its layer becomes a part of the picture', () => {
  const settle = (patch) => withoutOffset(compactLayer(patch), armDoc);
  assert.deepEqual(settle({ x: 12, y: -8, scale: 1.2 }), { x: 0, y: 0, visible: true, scale: 1.2 });
  assert.deepEqual(settle({ x: 12, y: -8, elbow: [70, 130] }), { x: 0, y: 0, visible: true, elbow: [82, 122] });
  // It has to stay on the canvas, or the settings could not be read again.
  assert.deepEqual(settle({ x: 150, y: -150, elbow: [280, 100] }).elbow, [300, 0]);
  assert.deepEqual(settle({ x: -150, y: 150, elbow: [100, 390] }).elbow, [0, 400]);
});
