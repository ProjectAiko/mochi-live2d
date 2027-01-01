import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANSWER, fieldsOf, planChanges, questionFor, readAnswer } from '../src/ai-adjust.js';
import { initialEdits } from '../src/edit-state.js';
import { readSettings } from '../src/motion.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const answer = (changes, faces = []) => ({ reply: 'Done.', changes, faces });
const change = (field, value) => ({ field, value });

test('An answer changes only the settings that it names, and leaves the character as it was', () => {
  const state = initialEdits(doc), before = structuredClone(state);
  const plan = planChanges(doc, state, answer([change('layer.bangs.x', 12), change('rig.depth', 1.1), change('physics.bangs.gain', 1.5), change('wind.strength', 0.5)]));
  assert.deepEqual(state, before);
  assert.equal(plan.state.layers.bangs.x, 12);
  assert.equal(plan.state.rig.depth, 1.1);
  assert.equal(plan.state.groups.bangs[0], 1.5);
  assert.equal(plan.changes.length, 4);
  assert.deepEqual(plan.state.groups.back, before.groups.back);
  assert.equal(plan.state.wind.strength, 0.5);
  assert.deepEqual(plan.changes.find(({ field }) => field === 'layer.bangs.x').now, 0);
});

test('Whatever an AI writes stays within the limits of the sliders', () => {
  const state = initialEdits(doc), names = [...fieldsOf(doc, state).keys()];
  for (const value of [1e9, -1e9]) {
    const plan = planChanges(doc, state, answer(names.map((name) => change(name, value)),
      [{ name: 'Far', values: [{ control: 'yaw', value }, { control: 'signR', value: value / 1e9 * 2.4 }] }]));
    assert.ok(plan.changes.length > 300, String(plan.changes.length));
    for (const { range: [min, max], to } of plan.changes) assert.ok(to >= min && to <= max);
    // A file with the same settings can be read.
    const read = readSettings(doc, { format: 'mochi-project/1', id: doc.id, hands: true, shaped: true, ...plan.state });
    assert.deepEqual(read.layers, plan.state.layers);
    assert.equal(read.expressions.length, 1);
  }
});

test('A locked layer, an unknown name and a part that is missing stay alone', () => {
  const state = { ...initialEdits(doc), layers: { face: { x: 0, y: 0, visible: true, locked: true } } },
    parts = doc.parts.map((part) => (part.id === 'tail' ? { ...part, missing: true } : part));
  const plan = planChanges({ ...doc, parts }, state,
    answer([change('layer.face.x', 5), change('layer.tail.x', 5), change('layer.__proto__.x', 5), change('constructor', 1)]));
  assert.equal(plan.state, state);
  assert.deepEqual(plan.refused, ['layer.face.x', 'layer.tail.x', 'layer.__proto__.x', 'constructor']);
});

test('A new face has a name and something in it, and there is no end of them', () => {
  const state = initialEdits(doc), face = (name, values) => ({ name, values });
  const { faces, state: next } = planChanges(doc, state, answer([], [
    face('Smirk', [{ control: 'mouthForm', value: 0.456 }, { control: 'wind', value: 2 }, { control: 'blink', value: 0 }]),
    face('  ', [{ control: 'blush', value: 1 }]), face('Nothing', []),
  ]));
  assert.deepEqual(faces, [{ name: 'Smirk', values: { mouthForm: 0.46 }, isNew: true }]);
  assert.equal(next.expressions[0].name, 'Smirk');
  const full = { ...state, expressions: Array.from({ length: 50 }, (_, i) => ({ id: 'my-' + i, name: 'F' + i, values: { blush: 1 } })) };
  assert.equal(planChanges(doc, full, answer([], [face('More', [{ control: 'blush', value: 1 }])])).state, full);
});

test('A face of the character changes under its own name, and stays the same one for whatever is bound to it', () => {
  const smirk = { id: 'my-1', name: 'Smirk', values: { mouthForm: 0.5, blink: 0.2 } }, state = { ...initialEdits(doc), expressions: [smirk] },
    again = (values) => planChanges(doc, state, answer([], [{ name: 'Smirk', values: Object.entries(values).map(([control, value]) => ({ control, value })) }]));
  const { faces, state: next } = again({ mouthForm: 0.8, blink: 0.2 });
  assert.deepEqual(faces, [{ name: 'Smirk', values: { mouthForm: 0.8, blink: 0.2 }, isNew: false }]);
  assert.deepEqual(next.expressions, [{ ...smirk, values: { mouthForm: 0.8, blink: 0.2 } }]);
  assert.equal(again(smirk.values).state, state, 'nothing is different');
  const text = questionFor({ doc, state, wish: 'more', lang: 'en' });
  assert.match(text, /"Smirk": mouthForm 0\.5, blink 0\.2/);
  assert.doesNotMatch(questionFor({ doc, state: initialEdits(doc), wish: 'more', lang: 'en' }), /has of its own/);
  // A full list still has room for what is there already.
  const full = { ...state, expressions: [smirk, ...Array.from({ length: 49 }, (_, i) => ({ id: 'my-f' + i, name: 'F' + i, values: { blush: 1 } }))] };
  const both = planChanges(doc, full, answer([], [{ name: 'More', values: [{ control: 'blush', value: 1 }] }, { name: 'Smirk', values: [{ control: 'blush', value: 1 }] }]));
  assert.deepEqual(both.faces.map(({ name }) => name), ['Smirk']);
});

test('An eye grows as one, and its eyebrow stays', () => {
  const state = initialEdits(doc), { layers } = planChanges(doc, state, answer([change('set.eyeR.scale', 1.2), change('set.eyeR.y', -4)])).state;
  const centre = (id, to) => {
    const part = doc.parts.find((item) => item.id === id), { x = 0, y = 0 } = to[id] ?? {};
    return [part.x + part.width / 2 + x, part.y + part.height / 2 + y];
  };
  for (const id of ['whiteR', 'irisR', 'upperR', 'lowerR']) assert.equal(layers[id].scale, 1.2);
  const gap = (to) => centre('irisR', to)[1] - centre('upperR', to)[1];
  assert.ok(Math.abs(gap(layers) - 1.2 * gap({})) <= 1, `${gap(layers)} ${gap({})}`);
  assert.equal(layers.browR, undefined);
  assert.equal(layers.irisL, undefined);
  const locked = { ...state, layers: { irisR: { x: 0, y: 0, visible: true, locked: true } } };
  assert.deepEqual(planChanges(doc, locked, answer([change('set.eyeR.scale', 1.2)])).refused, ['set.eyeR.scale']);
});

test('Points that somebody has put on the face go where the face goes', () => {
  const shape = { points: [[880, 400], [900, 420], [860, 420]], links: [], keys: {} }, state = { ...initialEdits(doc), shapes: { face: shape } };
  const { shapes } = planChanges(doc, state, answer([change('layer.face.x', 20)])).state;
  assert.deepEqual(shapes.face.points[0], [900, 400]);
  assert.deepEqual(state.shapes.face, shape);
});

test('An answer is found among other words, and everything else is refused', () => {
  const right = { reply: 'Ok\u0007 \u202Eabc', changes: [change('a', 1), change('b', 'x'), null], faces: [null], drawings: [{ layer: 'skirt', wish: 'red', more: 1 }, { layer: 'tail' }, null] };
  assert.deepEqual(readAnswer('Sure {this}:\n```json\n' + JSON.stringify(right) + '\n``` }'), { reply: 'Ok abc', changes: [change('a', 1)], faces: [], drawings: [{ layer: 'skirt', wish: 'red' }] });
  assert.deepEqual(readAnswer('{"reply":"x","changes":[],"drawings":{}}'), { reply: 'x', changes: [], faces: [], drawings: [] });
  for (const text of ['', 'I cannot do that.', '{"reply":1,"changes":[]}', '{"reply":"x"', '[]'])
    assert.throws(() => readAnswer(text), /ai\.error\.unreadable/);
});

test('An answer full of braces does not keep the page busy, and braces within its words are words', () => {
  const begin = performance.now();
  for (const text of ['{'.repeat(60000), '{"a":'.repeat(12000), '{}'.repeat(30000), '{'.repeat(1e6)])
    assert.throws(() => readAnswer(text), /ai\.error\.unreadable/);
  assert.ok(performance.now() - begin < 1000);
  assert.equal(readAnswer('{"reply":"a } \\" { b","changes":[],"faces":[]} }').reply, 'a } " { b');
});

test('A face with something else in it than values does no harm', () => {
  const state = initialEdits(doc), values = [null, 1, 'x', {}, { control: 'blush' }, { control: 'blush', value: 1 }];
  assert.deepEqual(planChanges(doc, state, answer([], [{ name: 'Odd', values }])).faces, [{ name: 'Odd', values: { blush: 1 }, isNew: true }]);
});

test('The question has every setting with its value, and the schema is one that Codex takes', () => {
  const state = { ...initialEdits(doc), layers: { bangs: { x: 7, y: 0, visible: true }, face: { x: 0, y: 0, visible: true, locked: true } } };
  const talk = [
    { wish: 'more', reply: 'yes', drawn: [{ layer: 'skirt', wish: 'plaid' }], outcome: 'taken' },
    { wish: 'less', reply: 'ok', drawn: [], outcome: 'pending' }, { wish: 'none', reply: 'no', drawn: [], outcome: 'gone' },
  ];
  const text = questionFor({ doc, state, wish: 'softer hair', lang: 'zh-TW', talk, hasPicture: true });
  assert.match(text, /^bangs: .+\[now x 7\]$/m);
  assert.match(text, /^face: .+LOCKED/m);
  assert.match(text, /Traditional Chinese/);
  assert.match(text, /User: more\nYou: yes\n\(Drawn again: skirt, "plaid"\)\n\(The user took this/);
  assert.match(text, /User: less\nYou: ok\n\(The user sees this on the character/);
  assert.match(text, /User: none\nYou: no\n\(The user did not take/);
  assert.match(text, /softer hair$/);
  assert.doesNotMatch(text, /undefined|NaN|\[object/);
  (function check(schema) {
    if (schema.type === 'array') return check(schema.items);
    if (schema.type !== 'object') return;
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required, Object.keys(schema.properties));
    Object.values(schema.properties).forEach(check);
  })(ANSWER);
});

test('Only what was said last goes along, and whether somebody can draw', () => {
  const state = initialEdits(doc), talk = Array.from({ length: 20 }, (_, i) => ({ wish: 'wish' + i, reply: 'r', drawn: [], outcome: null })),
    ask = (more) => questionFor({ doc, state, wish: 'x', lang: 'en', ...more });
  assert.deepEqual(ask({ talk }).match(/wish\d+/g), ['wish14', 'wish15', 'wish16', 'wish17', 'wish18', 'wish19']);
  assert.match(ask({ canDraw: true }), /"drawings" holds the layers/);
  assert.match(ask({ canDraw: false }), /"drawings" stays empty/);
  assert.match(ask({ about: ['irisR', 'irisL'] }), /pointed at this layer.+: irisR and irisL\n/);
});
