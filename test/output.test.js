import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, Image } from '@napi-rs/canvas';
import { initialEdits, projectFile, settingsFile } from '../src/edit-state.js';
import { characterDocument, documentId, settingsDocument, splitDocument } from '../src/live-protocol.js';
import { createOutput } from '../src/output.js';

globalThis.Image = Image;
const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const textures = Object.fromEntries(
  await Promise.all(
    doc.parts.map(async (p) => {
      const image = new Image();
      image.src = p.url;
      await image.decode();
      return [p.id, image];
    }),
  ),
);
// Points of the bust: the head, and the dress that `paintedCharacter` has.
const HEAD = [0.5, 0.25],
  DRESS = [0.5, 0.5];

// Runs an output on a clock of its own. `live` keeps sending a pose, as the editor does.
function open({ size = 160, ...options } = {}) {
  const canvas = createCanvas(size, size);
  const output = createOutput({ doc, textures, makeCanvas: createCanvas, canvas, ...options });
  let now = 1000;
  const run = (seconds, { live, step = 1 / 20 } = {}) => {
    let drawn = 0;
    for (let i = 0; i < Math.round(seconds / step); i++) {
      now += step * 1000;
      if (live) output.receive({ type: 'pose', pose: live }, now);
      if (output.frame(now)) drawn++;
    }
    return drawn;
  };
  const pixel = (x, y) => [...canvas.getContext('2d').getImageData(x * size, y * size, 1, 1).data];
  const tell = (message) => output.receive(message, now);
  const send = (text) => Promise.all(splitDocument(text, 100000).map(tell));
  return { output, run, pixel, tell, send, canvas };
}

// A character whose dress is one flat colour, and with no other artwork.
function paintedCharacter(colour) {
  const parts = doc.parts.map((p) => {
    const tile = createCanvas(p.width, p.height);
    const has = p.id === 'body';
    if (has) {
      const c = tile.getContext('2d');
      c.fillStyle = colour;
      c.fillRect(0, 0, p.width, p.height);
    }
    return { ...p, url: tile.toDataURL('image/png'), ...(!has && { missing: true }) };
  });
  return characterDocument(projectFile({ ...doc, parts }, 'Flat', initialEdits(doc)));
}
const settings = (character, edits = {}) =>
  settingsDocument(character, settingsFile(doc, { ...initialEdits(doc), ...edits }));

test('Shows the character on a transparent page and keeps it breathing without an editor', () => {
  const { output, run, pixel, canvas } = open();
  run(0.5);
  for (const [x, y] of [[0.02, 0.02], [0.98, 0.02]]) assert.deepEqual(pixel(x, y), [0, 0, 0, 0]);
  assert.equal(pixel(...HEAD)[3], 255);
  // The bust reaches the lower edge of the picture.
  assert.equal(pixel(0.5, 0.99)[3], 255);
  const before = canvas.toBuffer('image/png');
  run(1);
  assert.notDeepEqual(canvas.toBuffer('image/png'), before);
  assert.equal(output.live, false);
});

test('Follows the editor, and moves by itself again when the editor goes quiet', () => {
  const { output, run } = open();
  run(0.2);
  run(0.6, { live: { yaw: 24, open: 0.5, bodyX: -0.4 } });
  assert.equal(output.live, true);
  assert.ok(Math.abs(output.pose.yaw - 24) < 0.1 && Math.abs(output.pose.open - 0.5) < 0.01);
  run(1.5);
  assert.ok(Math.abs(output.pose.yaw - 24) < 0.1, 'a short gap holds the pose');
  run(1.2);
  assert.equal(output.live, false);
  assert.ok(Math.abs(output.pose.yaw) < 6 && output.pose.bodyX === 0);
});

test('A page with a voice moves the mouth along, below the faces, and another one ignores what it gets', () => {
  const heard = [];
  const voice = {
    receive: ({ data }) => heard.push(data),
    stop: () => heard.push('stop'),
    cover: (dt, pose) => ({ ...pose, open: 0.7, round: dt }),
  };
  const part = { type: 'voice', id: 'a', index: 0, count: 1, data: 'hello' };
  const speaking = open({ size: 40, voice }),
    silent = open({ size: 40 });
  for (const { output, run } of [speaking, silent]) {
    output.receive(part);
    output.receive({ type: 'hush' });
    run(0.6, { live: { yaw: 10, open: 0.2 } });
  }
  assert.deepEqual(heard, ['hello', 'stop']);
  const { open: mouth, round, yaw } = speaking.output.pose;
  assert.ok(mouth === 0.7 && Math.abs(yaw - 10) < 0.1);
  assert.ok(Math.abs(round - 0.05) < 1e-9, 'it knows how much time has passed');
  assert.ok(Math.abs(silent.output.pose.open - 0.2) < 0.01);
  // A face that somebody has chosen covers the voice, as it does in the editor.
  speaking.output.receive({ type: 'expression', name: 'surprised' });
  speaking.run(0.6);
  assert.notEqual(speaking.output.pose.open, 0.7);
});

test('Obeys expressions, actions and views sent by any program', () => {
  const { output, run, pixel } = open();
  run(0.1);
  output.receive({ type: 'expression', name: 'laugh' });
  run(0.6);
  assert.equal(output.pose.happyEye, 1);
  assert.equal(output.pose.blink, 1);
  output.receive({ type: 'stop' });
  output.receive({ type: 'action', name: 'sway' });
  run(1);
  assert.ok(output.pose.yaw > 15, 'yaw ' + output.pose.yaw);
  output.receive({ type: 'stop' });

  output.receive({ type: 'view', name: 'full' });
  run(0.1);
  run(0.6);
  // Only the full figure leaves the sides of the head and the ground free.
  assert.equal(pixel(0.5, 0.995)[3], 0);
  output.receive({ type: 'view', name: 'nowhere' });
  output.receive('nonsense');
  output.receive(null);
  run(0.1);
  assert.equal(output.options.view, 'full');
});

// Faces that belong to the character of the settings.
const crying = { id: 'my-cry1', name: '哭哭', values: { brow: 0.9, blink: 0.3 } };

test('Shows the faces of the character, also when the command arrives before them', async () => {
  const { output, run, tell, send } = open({ size: 40 });
  const ask = (name) => tell({ type: 'expression', name });
  const brow = () => (run(0.6, { step: 0.1 }), Math.round(output.pose.brow * 10) / 10);
  await send(settings('aiko', { expressions: [crying] }));
  ask('哭哭');
  assert.equal(brow(), 0.9);
  // A face that has just been made. The editor sends edits a little later.
  ask('my-new1');
  assert.equal(brow(), 0.9, 'the last face stays until then');
  await send(settings('aiko', { expressions: [crying, { ...crying, id: 'my-new1', values: { brow: -0.6 } }] }));
  assert.equal(brow(), -0.6);

  // Whatever is asked for in the meantime counts more.
  for (const message of [{ type: 'expression', name: 'none' }, { type: 'stop' }]) {
    ask('my-new2');
    tell(message);
    await send(settings('aiko', { expressions: [{ ...crying, id: 'my-new2' }] }));
    assert.equal(brow(), 0, message.type);
  }
  // A name with a mistake must not come true much later.
  ask('my-new3');
  run(20, { step: 10 });
  await send(settings('aiko', { expressions: [{ ...crying, id: 'my-new3' }] }));
  assert.equal(brow(), 0);
});

test('A pose from somewhere else is reached without a jump, and a face can move into it', () => {
  const step = 1 / 60;
  for (const isLate of [false, true]) {
    const { output, run, tell } = open({ size: 8, awaitsEditor: true });
    run(0.3, { live: { yaw: -20 }, step });
    tell({ type: 'expression', name: 'angry' });
    run(0.5, { live: { yaw: -20 }, step });
    const seen = [output.pose];
    tell({ type: 'cut' });
    tell({ type: 'stop' });
    // The next pose may be a picture later than the commands.
    if (isLate) run(step, { step });
    for (let i = 0; i < 30; i++) {
      run(step, { live: { yaw: 14, brow: -1 }, step });
      seen.push(output.pose);
    }
    assert.ok(seen.every(({ brow }) => Math.abs(brow + 1) < 0.03), 'brows ' + seen.map(({ brow }) => brow));
    const yaws = seen.map(({ yaw }) => yaw);
    assert.ok(yaws.slice(1).every((yaw, i) => yaw >= yaws[i] - 0.5 && yaw - yaws[i] < 4), 'yaw ' + yaws);
    assert.deepEqual([yaws[0], yaws.at(-1)], [-16, 14]);
  }
});

test('A hand changes its sign at once, and never shows the signs in between', () => {
  const { output, run } = open({ size: 8 }),
    step = 1 / 60,
    signsIn = (live) => {
      const seen = [];
      for (let i = 0; i < 40; i++) {
        run(step, { live, step });
        seen.push(output.pose.signR);
      }
      return seen;
    };
  // The arm goes on from where it moved by itself. Its hand follows when it is halfway.
  run(0.1);
  const first = signsIn({ elbowR: 100, signR: 1 });
  assert.deepEqual([first[0], ...new Set(first)], [0, 0, 1]);
  assert.deepEqual([...new Set(signsIn({ elbowR: 100, signR: 5 }))], [5]);
  output.receive({ type: 'params', values: { signR: 3.4 }, seconds: 9 });
  assert.deepEqual([...new Set(signsIn({ elbowR: 100, signR: 5 }))], [5, 3]);
});

test('Moves by itself in the way that was chosen for the character', async () => {
  const { output, run, send } = open({ size: 40 });
  const lids = () => {
    let sum = 0;
    for (let i = 0; i < 25; i++) {
      run(0.2, { step: 0.2 });
      sum += output.pose.blink;
    }
    return sum / 25;
  };
  assert.ok(lids() < 0.2);
  const before = output.pose;
  await send(settings('aiko', { idle: 'sleepy' }));
  run(1 / 60, { step: 1 / 60 });
  assert.ok(Math.abs(output.pose.blink - before.blink) < 0.2, 'no jump');
  assert.ok(lids() > 0.3);
  await send(settings('aiko', { idle: 'timeline', keyframes: { yaw: [[0, 28]] } }));
  run(1, { step: 0.1 });
  assert.equal(output.pose.yaw, 28);
});

test('An address that names a view keeps it for its source', () => {
  const { output, run } = open({ view: 'face', size: 40 });
  output.receive({ type: 'options', view: 'full', low: true });
  output.receive({ type: 'view', name: 'bust' });
  run(0.1);
  assert.equal(output.options.view, 'face');
  assert.equal(output.options.low, true);
  assert.equal(open({ view: 'nowhere', size: 40 }).output.options.view, 'bust');
});

test('A custom character appears once its artwork and its settings are both there', async () => {
  const { run, pixel, send } = open();
  const art = paintedCharacter('#12ab34');
  run(0.1);
  await send(settings(documentId(art)));
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 255, 'Aiko stays until the artwork is there');
  await send(art);
  run(0.1);
  assert.deepEqual(pixel(...DRESS), [0x12, 0xab, 0x34, 255]);
  assert.equal(pixel(...HEAD)[3], 0, 'no face is borrowed from Aiko');

  await send(settings('aiko'));
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 255);
});

test('Going back to a character before the next one is ready keeps it', async () => {
  const { memory, store } = createMemory();
  const { output, run, pixel, send } = open({ store });
  await output.restored;
  const [first, second] = ['#12ab34', '#3412ab'].map(paintedCharacter);
  await send(first);
  await send(settings(documentId(first)));
  await Promise.all([second, settings(documentId(second)), first, settings(documentId(first))].map(send));
  run(0.1);
  assert.deepEqual(pixel(...DRESS), [0x12, 0xab, 0x34, 255]);
  assert.equal(memory.get('character'), first);
  await send(settings(documentId(first), { layers: { body: { x: 0, y: 0, visible: false } } }));
  run(0.1);
  assert.equal(pixel(...DRESS)[3], 0, 'it still follows the edits');
});

test('Edits in the editor reach the output', async () => {
  const { run, pixel, send, output } = open();
  const hidden = Object.fromEntries(doc.parts.map((p) => [p.id, { x: 0, y: 0, visible: false }]));
  await send(settings('aiko', { layers: hidden, keyframes: { yaw: [[0, 28], [100, 28]] } }));
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 0);
  output.receive({ type: 'action', name: 'timeline' });
  run(0.6);
  assert.ok(output.pose.yaw > 25);
});

test('The points of a part change its shape in the output', async () => {
  const { run, pixel, send } = open(), only = 'flower',
    layers = Object.fromEntries(doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: id === only }])),
    steps = Array.from({ length: 40 }, (_, i) => i / 40),
    inked = () => steps.filter((x) => steps.some((y) => pixel(x, y)[3] > 0));
  await send(settings('aiko', { layers }));
  run(0.1);
  const before = inked();
  await send(settings('aiko', { layers, shapes: { [only]: { points: [[875, 300]], links: [], keys: { always: [[-200, 0]] } } } }));
  run(0.1);
  const after = inked();
  assert.ok(before.length && after.length);
  assert.ok(after.at(-1) < before.at(-1) - 0.1, `${after.at(-1)} is not to the left of ${before.at(-1)}`);
});

test('Damaged documents leave the picture as it is', async () => {
  const { run, pixel, send, output } = open();
  await send(settings('aiko', { keyframes: { yaw: [[0, 28], [100, 28]] } }));
  const wild = JSON.parse(settings('aiko'));
  wild.settings.groups.tail = [99, 1, 1, 1];
  for (const text of [
    '{',
    'null',
    '[]',
    '{"format":"mochi-live/1"}',
    '{"format":"mochi-live/1","character":"aiko","settings":{"format":"other"}}',
    JSON.stringify({ format: 'mochi-character/1', name: 'x', parts: [] }),
    JSON.stringify(wild),
    settings('aiko', { shapes: { bangs: { points: [[0]] } } }),
  ])
    await send(text);
  output.receive({ type: 'action', name: 'timeline' });
  run(0.6);
  assert.ok(output.pose.yaw > 25, 'the settings from before are still in use');
  assert.equal(pixel(...HEAD)[3], 255);
});

// The storage of the browser in OBS. `delay` stands for the time it takes.
function createMemory(documents = {}, delay = Promise.resolve()) {
  const memory = new Map(Object.entries(documents)),
    writes = [];
  const store = {
    load: () => delay.then(() => Object.fromEntries(memory)),
    async save(texts) {
      writes.push(Object.keys(texts).sort().join());
      for (const [key, text] of Object.entries(texts)) memory.set(key, text);
    },
  };
  return { memory, writes, store };
}

test('OBS remembers the last character after a restart', async () => {
  const { memory, store } = createMemory();
  const first = open({ store });
  const art = paintedCharacter('#aa5500');
  await first.send(art);
  await first.send(settings(documentId(art)));
  first.output.receive({ type: 'options', low: true, physics: false });
  first.output.receive({ type: 'view', name: 'face' });
  assert.deepEqual([...memory.keys()].sort(), ['character', 'options', 'settings']);

  const second = open({ store });
  await second.output.restored;
  second.run(0.1);
  assert.deepEqual(second.output.options, { view: 'face', low: true, physics: false, background: 'none' });
  second.output.receive({ type: 'view', name: 'bust' });
  second.run(0.6);
  assert.deepEqual(second.pixel(...DRESS), [0xaa, 0x55, 0, 255]);

  // Rubbish in the browser storage must not keep the page from starting.
  memory.set('settings', '{"format":"mochi-live/1","character":7}');
  memory.set('options', '[');
  const third = open({ store });
  await third.output.restored;
  third.run(0.1);
  assert.equal(third.pixel(...HEAD)[3], 255);
});

// Draws after every step of the page, and tells which characters were on screen.
async function watch({ run, pixel, output }) {
  const seen = new Set();
  const look = () => {
    run(0.05);
    if (pixel(...HEAD)[3]) seen.add('Aiko');
    else if (pixel(...DRESS)[3]) seen.add(pixel(...DRESS).slice(0, 3).join());
  };
  let isDone = false;
  output.restored.then(() => (isDone = true));
  while (!isDone) {
    look();
    await new Promise(setImmediate);
  }
  look();
  return [...seen];
}
const remembered = (art) => ({ character: art, settings: settings(documentId(art)) });

test('OBS never shows Aiko in the place of the remembered character', async () => {
  const [brown, blue] = ['#aa5500', '#0055aa'].map(paintedCharacter);
  assert.deepEqual(await watch(open(createMemory(remembered(brown)))), ['170,85,0']);
  assert.deepEqual(await watch(open(createMemory())), ['Aiko'], 'there is nothing to wait for');

  // The editor may be faster than the memory, with the same character or another.
  for (const [art, colour] of [[brown, '170,85,0'], [blue, '0,85,170']]) {
    const page = open(createMemory(remembered(brown)));
    page.send(art);
    page.send(settings(documentId(art)));
    assert.deepEqual(await watch(page), [colour]);
  }
});

test('The memory never holds the settings of one character and the artwork of another', async () => {
  const [brown, blue] = ['#aa5500', '#0055aa'].map(paintedCharacter);
  const { memory, writes, store } = createMemory();
  const { save } = store;
  // What OBS would find if it closed after this write.
  const pairs = [];
  store.save = async (texts) => {
    await save(texts);
    pairs.push([JSON.parse(memory.get('settings')).character, documentId(memory.get('character'))]);
  };
  const { output, send } = open({ store });
  await output.restored;
  await send(brown);
  await send(settings(documentId(brown)));
  // The settings are there while the artwork is still being unpacked.
  await Promise.all([blue, settings(documentId(blue))].map(send));
  assert.equal(memory.get('character'), blue);
  await send(brown);
  assert.equal(memory.get('character'), blue, 'the settings are still those of the last one');
  await send(settings(documentId(brown)));
  assert.equal(memory.get('character'), brown);
  assert.ok(pairs.length >= 3);
  for (const [named, there] of pairs) assert.equal(named, there);

  // Every connection sends the artwork again, which is large.
  writes.length = 0;
  await send(brown);
  await send(settings(documentId(brown), { wind: 40 }));
  const next = open({ store });
  await next.output.restored;
  await next.send(brown);
  await next.send(settings(documentId(brown)));
  assert.deepEqual([...new Set(writes)], ['settings']);
});

// Keeps artwork from being unpacked until the returned function is called.
function holdArtwork(t) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  globalThis.Image = class extends Image {
    decode() {
      return gate.then(() => super.decode());
    }
  };
  t.after(() => (globalThis.Image = Image));
  return release;
}

test('Artwork from the editor is awaited even if there is nothing to remember', async (t) => {
  const art = paintedCharacter('#aa5500');
  const release = holdArtwork(t);
  const page = open(createMemory());
  page.send(art);
  page.send(settings(documentId(art)));
  await new Promise(setImmediate);
  page.run(0.1);
  assert.equal(page.pixel(...HEAD)[3], 0);
  release();
  assert.deepEqual(await watch(page), ['170,85,0']);
});

test('Going back to Aiko does not wait for the artwork of the last character', async (t) => {
  const memory = createMemory({ character: paintedCharacter('#aa5500'), settings: settings('aiko') });
  holdArtwork(t);
  const { run, pixel } = open(memory);
  await new Promise(setImmediate);
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 255);
});

test('Settings from the editor find the remembered artwork when theirs got lost', async () => {
  const art = paintedCharacter('#aa5500');
  const page = open(createMemory({ character: art }));
  // OBS opened the page while the artwork was on its way.
  splitDocument(art, 100000).slice(1).forEach((part) => page.output.receive(part));
  page.send(settings(documentId(art)));
  assert.deepEqual(await watch(page), ['170,85,0']);
});

test('The remembered view is there from the first picture', async () => {
  const pictures = [];
  for (const options of [createMemory({ options: '{"view":"face"}' }), { view: 'face' }]) {
    const { output, run, canvas } = open(options);
    run(0.05);
    await output.restored;
    run(0.05);
    pictures.push(canvas.toBuffer('image/png'));
  }
  assert.ok(pictures[0].equals(pictures[1]), 'the camera moves before the eyes of the viewers');
});

test('A page does not wait for the memory longer than necessary', async () => {
  const never = new Promise(() => {});
  const page = open(createMemory({}, never));
  page.run(19, { step: 0.5 });
  assert.equal(page.pixel(...HEAD)[3], 0);
  page.run(2);
  assert.equal(page.pixel(...HEAD)[3], 255, 'a broken storage must not keep the stream empty');

  const told = open(createMemory({}, never));
  await told.send(settings('aiko'));
  told.run(0.1);
  assert.equal(told.pixel(...HEAD)[3], 255);
});

test('A page that is about to be loaded again takes its picture away', async () => {
  const { output, run, pixel, send } = open();
  run(0.1);
  output.receive({ type: 'clear' });
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 0);
  await send(settings('aiko'));
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 0, 'an edit must not bring the old page back');
  // The editor calls a page late after 15 seconds. It must not see this one then.
  run(19, { step: 0.5 });
  assert.equal(pixel(...HEAD)[3], 0);
  run(2);
  assert.equal(pixel(...HEAD)[3], 255, 'the stream goes on if OBS did not load it');
  output.receive({ type: 'clear' });
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 0);
});

test('A window stays empty until its editor has told the character', async () => {
  const { output, run, pixel, send } = open({ awaitsEditor: true });
  run(0.2, { live: { yaw: 10 } });
  assert.equal(pixel(...HEAD)[3], 0);
  assert.equal(output.live, true);
  await send(settings('aiko'));
  run(0.1);
  assert.equal(pixel(...HEAD)[3], 255);
});

test('Low load draws every other frame of a 60 Hz display', () => {
  const { output, run } = open({ size: 40 });
  run(0.1);
  assert.equal(run(1, { step: 1 / 60 }), 60);
  output.receive({ type: 'options', low: true });
  const drawn = run(1, { step: 1 / 60 });
  assert.ok(drawn >= 29 && drawn <= 31, String(drawn));
  // A canvas that already runs at 30 must not drop to 15.
  assert.ok(run(1, { step: 1 / 30 }) >= 29);
});
