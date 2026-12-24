import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { fallbackDetector, initialEdits, missingParts, projectFile, readProject, settingsFile } from '../src/edit-state.js';
import { isOptional, SIGNS } from '../src/hands.js';
import { LANGS } from '../src/i18n.js';
import { compactLayer, createLayerStage, moveLayerOrder, offsetOf, withoutOffset } from '../src/layer-stage.js';
import { documentId } from '../src/live-protocol.js';
import { readSettings } from '../src/motion.js';
import { partLabel, partLabelAliases } from '../src/part-labels.js';
import { layerMatrix, point } from '../src/skeleton.js';
import { textures } from './arm-stage.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const base = doc.parts.filter((part) => !part.mask).map((part) => part.id);
// What a file from before the hands had layers of their own knows.
const former = doc.parts.filter((part) => !isOptional(part.id));
const formerOrder = base.filter((id) => !isOptional(id));
const read = (settings) =>
  readSettings(doc, JSON.stringify({ format: 'mochi-project/1', id: doc.id, groups: doc.groups, layers: {}, ...settings }));

test('Aiko has a sleeve, a forearm and a hand on both sides, and both sides of every sign', () => {
  const signs = SIGNS.flatMap((sign) => [sign, sign + 'Back']),
    from = base.indexOf('back') + 1;
  // The outer side of a sleeve lies over the rest of its arm. A sign that is shown to align it covers the forearm like a hand.
  const arms = ['cuffR', 'foreR', ...signs, 'handR', 'armR', 'cuffL', 'foreL', 'handL', 'armL'];
  assert.deepEqual(base.slice(from, base.indexOf('thighR')), arms);
  for (const { id, hidden } of doc.parts.filter((part) => isOptional(part.id))) assert.equal(hidden, signs.includes(id), id);
  for (const id of ['armR', 'armL', 'body', 'palms', 'handX', 'foreground', '']) assert.equal(isOptional(id), false, id);
});

test('Every layer has a name of its own in each language, and an arm still goes by its older ones', () => {
  for (const { id: lang } of LANGS) {
    const names = doc.parts.flatMap(({ id }) => partLabelAliases(id, lang).map((name) => name.toLowerCase()));
    assert.equal(new Set(names).size, names.length, lang);
    for (const { id } of doc.parts) assert.notEqual(partLabel(id, lang), id, `${lang} ${id}`);
  }
  assert.deepEqual(partLabelAliases('armR', 'en'), ['Right Arm', 'Right Arm and Hand', 'Right Sleeve and Hand']);
  assert.deepEqual(partLabelAliases('armL', 'zh-TW'), ['左手臂', '左手臂與手', '左袖與手']);
  assert.deepEqual(partLabelAliases('handR', 'ja'), ['右手']);
});

test('An older order of the layers gets the new ones below their arms', () => {
  // Somebody has put the left arm in front of everything.
  const older = [...formerOrder.filter((id) => id !== 'armL'), 'armL'],
    { layerOrder } = read({ layerOrder: older });
  assert.deepEqual([...layerOrder].sort(), [...base].sort());
  assert.deepEqual(layerOrder.filter((id) => !isOptional(id)), older, 'the others stay as they were');
  assert.deepEqual(layerOrder.slice(-4), ['cuffL', 'foreL', 'handL', 'armL']);
  const right = layerOrder.indexOf('armR');
  assert.deepEqual(layerOrder.filter((id, i) => i < right && /R$/.test(id)), ['cuffR', 'foreR', 'handR']);
  // An order that has all of them stays as it is, and the usual one needs no entry.
  const own = [...base].reverse();
  assert.deepEqual(read({ layerOrder: own }).layerOrder, own);
  assert.equal(read({ layerOrder: base }).layerOrder, undefined);
});

test('An order of the layers that lacks any other one is refused', () => {
  const broken = [
    [], null, 'armR', formerOrder.slice(1), [...formerOrder.slice(1), 'handR'], [...formerOrder, 'handR', 'handR'],
    [...formerOrder, 'hand'], [...formerOrder.slice(1), formerOrder[1]], [...formerOrder.slice(1), 5],
  ];
  for (const layerOrder of broken) assert.throws(() => read({ layerOrder }), /error\.layer/, JSON.stringify(layerOrder));
});

test('An older backup without the new layers can be read, and one that lacks any other layer cannot', () => {
  const backup = JSON.parse(JSON.stringify(projectFile(doc, 'Older', initialEdits(doc)))),
    load = (parts) => readProject(doc, JSON.stringify({ ...backup, parts }));
  const older = load(backup.parts.filter((part) => !isOptional(part.id)));
  assert.deepEqual(older.updates.map((part) => part.id), former.map((part) => part.id));
  assert.equal(load(backup.parts).updates.length, doc.parts.length);
  assert.throws(() => load(backup.parts.slice(1)), /edit\.invalid/);
  assert.throws(() => load([...backup.parts, backup.parts[0]]), /edit\.invalid|error\.layer/);
  assert.throws(() => load([...backup.parts.slice(1), backup.parts[1]]), /error\.layer/);
  assert.throws(() => load([...backup.parts.slice(1), { ...backup.parts[0], id: 'other' }]), /error\.layer/);
});

test('A backup of Aiko with pictures that have been replaced since then is still one of Aiko', () => {
  const originals = ['armR', 'body', 'face'].map((id) => ({ id, url: 'new ' + id })),
    replaced = { armR: [documentId('first armR'), documentId('second armR')], body: [documentId('old body')] },
    detect = (urls) => {
      const parts = Object.entries(urls).map(([id, url]) => ({ id, url }));
      return fallbackDetector(originals, parts, replaced);
    };
  for (const armR of ['first armR', 'second armR', 'new armR']) {
    const isFallback = detect({ armR, body: 'old body', face: 'new face' });
    assert.equal(isFallback('face', 'new face'), false, armR);
    assert.equal(isFallback('armR', armR), false, armR);
  }
  // Somebody else's character may have been saved with the pictures of Aiko in all of its gaps, whichever they were then.
  const isFallback = detect({ armR: 'first armR', body: 'old body', face: 'my face' });
  assert.equal(isFallback('armR', 'first armR'), true);
  assert.equal(isFallback('body', 'old body'), true);
  assert.equal(isFallback('face', 'my face'), false);
  assert.equal(isFallback('body', 'first armR'), false, 'a picture only counts in its own place');
});

test('The rest of an arm goes along with it in settings from before it had several layers', () => {
  const armR = compactLayer({ x: 40, y: -12, scale: 1.2, rotation: 10, opacity: 0.6, locked: true }),
    { layers } = read({ layers: { armR, armL: { x: 0, y: 0, visible: false } } }),
    partOf = (id) => doc.parts.find((part) => part.id === id),
    moved = layerMatrix(partOf('armR'), armR);
  for (const id of ['cuffR', 'foreR', 'handR']) {
    const part = partOf(id),
      { scale, rotation, opacity, locked, visible } = offsetOf(layers, id);
    assert.deepEqual([scale, rotation, opacity, locked, visible], [1.2, 10, 0.6, true, true], id);
    // All of it moves as one picture. The offsets are whole pixels.
    for (const [x, y] of [[part.x, part.y], [part.x + part.width, part.y + part.height]]) {
      const [own, wanted] = [layerMatrix(part, layers[id]), moved].map((matrix) => point(matrix, x, y));
      assert.ok(Math.hypot(own[0] - wanted[0], own[1] - wanted[1]) < 1, `${id} ${own} ${wanted}`);
    }
  }
  for (const id of ['cuffL', 'foreL', 'handL']) assert.equal(offsetOf(layers, id).visible, false, id);
  assert.equal(layers.palm, undefined, 'a sign goes wherever the hand is');
  // Its elbow is a place of the arm alone.
  assert.equal(read({ layers: { armR: { ...armR, elbow: [600, 800] } } }).layers.handR.elbow, undefined);
});

test('A layer that somebody has moved in the present version leaves the others alone', () => {
  const state = initialEdits(doc);
  state.layers.armR = compactLayer({ x: 40 });
  const file = settingsFile(doc, state);
  assert.deepEqual(Object.keys(readSettings(doc, JSON.stringify(file)).layers), ['armR']);
  assert.deepEqual(Object.keys(readProject(doc, projectFile(doc, 'Mine', state)).state.layers), ['armR']);
  // An older file cannot have settings of the new layers. If one does, somebody has written it by hand.
  const handR = { x: 1, y: 2, visible: true };
  assert.deepEqual(read({ layers: { armR: state.layers.armR, handR } }).layers.handR, handR);
});

test('A character without hands of its own is complete', () => {
  const { missing, expected, required } = missingParts(doc, former.map((part) => part.id));
  assert.equal(missing.length, doc.parts.length - former.length);
  assert.deepEqual([expected, required], [[], []]);
  const some = missingParts(doc, ['armR', 'handR']);
  assert.equal(some.expected.length, former.length - 1);
  assert.ok(some.missing.includes('handL') && !some.expected.includes('handL'));
});

test('A layer moves past the ones that a character does not have in one step', () => {
  const withGaps = { ...doc, parts: doc.parts.map((part) => (isOptional(part.id) ? { ...part, missing: true } : part)) },
    listed = (order) => order.filter((id) => !isOptional(id)),
    up = moveLayerOrder(withGaps, undefined, 'back', 1);
  assert.deepEqual(listed(up).slice(0, 4), ['tail', 'armR', 'back', 'armL']);
  assert.equal(moveLayerOrder(withGaps, up, 'back', -1), undefined, 'and back again');
  // Aiko has them all.
  assert.deepEqual(moveLayerOrder(doc, undefined, 'back', 1).slice(0, 3), ['tail', 'cuffR', 'back']);
});

// A canvas with a hand, and an arm that has no wrist.
const small = {
  id: 'demo', groups: {}, w: 300, h: 400,
  parts: ['handR', 'armR'].map((id) => ({
    id, x: 20, y: 30, width: 100, height: 200, url: createCanvas(100, 200).toDataURL(),
  })),
};

test('A wrist is saved with its hand and goes along with the offset, and a broken one is refused', () => {
  const load = (wrist, id = 'handR') =>
    readSettings(small, JSON.stringify({
      format: 'mochi-project/1', id: 'demo', groups: {}, hands: true, layers: { [id]: { x: 0, y: 0, visible: true, wrist } },
    })).layers[id];
  assert.deepEqual(load([70, 130]).wrist, [70, 130]);
  assert.deepEqual(load([70, 130], 'armR'), { x: 0, y: 0, visible: true }, 'only hands have one');
  for (const wrist of [null, 5, [70], [70, 130, 1], ['70', 130], [-1, 130], [70, 401]])
    assert.throws(() => load(wrist), /error\.layer/, JSON.stringify(wrist));
  const layers = { handR: compactLayer({ wrist: [70.4, 129.6] }) };
  assert.deepEqual(offsetOf(layers, 'handR').wrist, [70, 130]);
  assert.equal(offsetOf({}, 'handR').wrist, null);
  assert.deepEqual(compactLayer({ ...offsetOf(layers, 'handR'), scale: 1.5 }).wrist, [70, 130]);
  assert.deepEqual(withoutOffset(compactLayer({ x: 12, y: -8, wrist: [70, 130] }), small).wrist, [82, 122]);
  assert.deepEqual(withoutOffset(compactLayer({ x: 150, y: 0, wrist: [280, 130] }), small).wrist, [300, 130]);
});

test('A sign takes the place of its hand while somebody aligns it', () => {
  const { x, y, width, height } = doc.parts.find((part) => part.id === 'handR'),
    stage = createLayerStage(doc, textures, createCanvas),
    c = createCanvas(width, height).getContext('2d');
  c.translate(-x, -y);
  // The sleeve would cover a part of it.
  const layers = { armR: { visible: false }, cuffR: { visible: false } };
  const shown = (selected) => {
    c.clearRect(x, y, width, height);
    stage.draw(c, layers, selected);
    return [...c.getImageData(0, 0, width, height).data];
  };
  const inkOf = (data) => data.filter((value, i) => i % 4 === 3 && value > 200).length,
    // Node takes minutes to say how two pictures differ.
    changed = (data) => data.filter((value, i) => value !== open[i]).length,
    [open, fist] = [shown('handR'), shown('fist')];
  assert.ok(changed(fist) > 5000);
  assert.ok(inkOf(fist) < 0.8 * inkOf(open), 'the open hand is still there');
  assert.equal(changed(shown('back')), 0);
  // The end of the longest finger is beyond the fist.
  const tip = [x + 40, y + 170],
    knuckles = [454, 1160];
  assert.equal(stage.pick(layers, 'handR', ...knuckles), 'handR');
  assert.equal(stage.pick(layers, 'fist', ...knuckles), 'fist');
  assert.notEqual(stage.pick(layers, 'fist', ...tip), 'handR');
  assert.equal(stage.pick(layers, 'fist', 1300, 1180), 'handL', 'the other hand stays');
  // A sign that cannot be seen takes no place.
  for (const unseen of [{ visible: false }, { opacity: 0 }]) {
    layers.fist = unseen;
    assert.equal(changed(shown('fist')), 0, JSON.stringify(unseen));
  }
});
