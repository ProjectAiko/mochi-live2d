import test from 'node:test';
import assert from 'node:assert/strict';
import { createShortcuts } from '../src/shortcuts.js';

const KEPT = 'mochi-keys-v1';
const item = (id, label = id) => ({ id, label, press: { type: id } });
const smile = item('expression.smile', 'Smile'),
  crying = item('expression.my-cry1', '哭哭'),
  wave = item('action.sway', 'Sway'),
  stop = item('stop', 'Clear');

// A storage that can refuse to work, as in a private window.
function createStorage(saved = {}) {
  return {
    saved,
    isBroken: false,
    getItem: (key) => saved[key] ?? null,
    setItem(key, text) {
      if (this.isBroken) throw new Error('quota');
      saved[key] = text;
    },
  };
}

function open({ items = [smile, crying, wave, stop], storage = createStorage() } = {}) {
  const ran = [],
    reports = [],
    lab = { items, isBlocked: false };
  const shortcuts = createShortcuts({
    storage,
    items: () => lab.items,
    run: (chosen) => ran.push(chosen.id),
    isBlocked: () => lab.isBlocked,
    onChange: () => {},
    report: (key, values) => reports.push([key, values]),
  });
  const press = (code, more) => {
    const event = { code, key: code.at(-1).toLowerCase(), isStopped: false, isHandled: false, ...more };
    event.preventDefault = () => (event.isHandled = true);
    event.stopImmediatePropagation = () => (event.isStopped = true);
    shortcuts.onKey(event);
    return event;
  };
  const learn = (id, code, more) => {
    shortcuts.listen(id);
    return press(code, more);
  };
  const labelOf = (id) => shortcuts.labels.get(id) ?? '';
  return Object.assign(lab, { shortcuts, press, learn, labelOf, ran, reports, storage });
}

test('A key runs what it has been given to, once per press', () => {
  const { press, learn, labelOf, ran, shortcuts } = open();
  assert.equal(press('Digit1').isHandled, false, 'no key means anything at first');
  const event = learn(smile.id, 'Digit1');
  assert.ok(event.isHandled && event.isStopped, 'the page must not act on the key that is learned');
  assert.deepEqual(ran, []);
  assert.equal(shortcuts.listening, null);
  assert.equal(labelOf(smile.id), '1');
  assert.equal(press('Digit1').isHandled, true);
  press('Digit1', { repeat: true });
  assert.deepEqual(ran, [smile.id]);
  // The number pad has keys of its own.
  assert.equal(press('Numpad1').isHandled, false);
  learn(stop.id, 'Numpad1');
  press('Numpad1');
  assert.equal(labelOf(stop.id), 'Num 1');
  assert.deepEqual(ran, [smile.id, stop.id]);
});

test('Shortcuts of the browser, text fields and covered pages keep their keys', () => {
  const lab = open();
  lab.learn(wave.id, 'KeyR');
  for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }])
    assert.equal(lab.press('KeyR', more).isHandled, false, JSON.stringify(more));
  lab.isBlocked = true;
  assert.equal(lab.press('KeyR').isHandled, false);
  lab.isBlocked = false;
  lab.press('KeyR');
  assert.deepEqual(lab.ran, [wave.id]);
});

test('Only letters and digits can be learned, and Escape gives up', () => {
  const { press, learn, labelOf, shortcuts, reports } = open();
  shortcuts.listen(smile.id);
  for (const [code, more] of [['Space', { key: ' ' }], ['ArrowUp', { key: 'ArrowUp' }], ['F5', { key: 'F5' }], ['KeyA', { shiftKey: true }]]) {
    assert.equal(press(code, more).isHandled, true);
    assert.equal(shortcuts.listening, smile.id, code);
    assert.equal(reports.pop()[0], 'keys.only');
  }
  press('Escape', { key: 'Escape' });
  assert.deepEqual([shortcuts.listening, labelOf(smile.id)], [null, '']);
  // The focus leaves with this one, and so does the question.
  shortcuts.listen(smile.id);
  assert.equal(press('Tab', { key: 'Tab' }).isHandled, false);
  assert.equal(shortcuts.listening, null);
  for (const key of ['Backspace', 'Delete']) {
    learn(smile.id, 'KeyA');
    assert.equal(labelOf(smile.id), 'A');
    learn(smile.id, key, { key });
    assert.deepEqual([shortcuts.listening, labelOf(smile.id)], [null, '']);
  }
});

test('The browser keeps its shortcuts while a key is asked for', () => {
  const lab = open();
  const { press, labelOf, shortcuts, reports } = lab;
  for (const [name, modifier] of [['Control', 'ctrlKey'], ['Meta', 'metaKey']]) {
    shortcuts.listen(smile.id);
    // Holding the key down means nothing yet.
    assert.equal(press(name + 'Left', { key: name, [modifier]: true }).isHandled, false);
    assert.deepEqual(reports, []);
    const event = press('KeyR', { [modifier]: true });
    assert.deepEqual([event.isHandled, event.isStopped, reports.pop()[0]], [false, false, 'keys.only']);
    assert.deepEqual([shortcuts.listening, labelOf(smile.id)], [smile.id, '']);
  }
  for (const key of ['Shift', 'Alt']) press(key + 'Left', { key, [key.toLowerCase() + 'Key']: true });
  assert.deepEqual([shortcuts.listening, reports], [smile.id, []]);
  // One of them can take away what the key is for.
  shortcuts.listen(crying.id);
  press('KeyZ', { ctrlKey: true });
  lab.items = [smile, wave, stop];
  assert.equal(press('KeyA').isHandled, false);
  assert.equal(shortcuts.listening, null);
  lab.items = [smile, crying, wave, stop];
  assert.equal(labelOf(crying.id), '');
});

test('The label is what is printed on the key, whatever the input method types', () => {
  const { learn, labelOf } = open();
  const labelFor = (code, key) => (learn(smile.id, code, { key }), labelOf(smile.id));
  assert.equal(labelFor('KeyQ', 'a'), 'A', 'a French keyboard');
  assert.equal(labelFor('Digit1', '&'), '1');
  assert.equal(labelFor('KeyA', 'ㄇ'), 'A');
  assert.equal(labelFor('KeyA', 'Process'), 'A');
  assert.equal(labelFor('Numpad4', 'ArrowLeft'), 'Num 4');
});

test('A key belongs to one thing at a time, and the user is told who loses it', () => {
  const { learn, press, labelOf, ran, reports } = open();
  learn(smile.id, 'Digit1');
  assert.deepEqual(reports, []);
  learn(wave.id, 'Digit1');
  assert.deepEqual(reports, [['keys.moved', { key: '1', from: 'Smile', to: 'Sway' }]]);
  assert.deepEqual([smile, wave].map(({ id }) => labelOf(id)), ['', '1']);
  press('Digit1');
  assert.deepEqual(ran, [wave.id]);
  learn(wave.id, 'Digit1');
  assert.equal(reports.length, 1, 'nothing was taken from anybody');
});

test('Each character can use the same key for a face of its own', () => {
  const lab = open();
  const other = item('expression.my-joy1', 'Joy');
  lab.learn(crying.id, 'Digit1');
  lab.items = [smile, other, wave, stop];
  assert.equal(lab.press('Digit1').isHandled, false, 'the face is not there');
  lab.learn(other.id, 'Digit1');
  lab.press('Digit1');
  lab.items = [smile, crying, wave, stop];
  lab.press('Digit1');
  assert.deepEqual(lab.ran, [other.id, crying.id]);
  assert.deepEqual(lab.reports, []);
  // Something common gets the key while the other character is there.
  lab.items = [smile, wave, stop];
  lab.learn(smile.id, 'Digit1');
  lab.items = [smile, crying, wave, stop];
  lab.press('Digit1');
  assert.equal(lab.ran.at(-1), crying.id, 'its own face comes first');
  assert.deepEqual([smile, crying].map(({ id }) => lab.labelOf(id)), ['', '1']);
});

test('The keys are there again the next time, and damage does no harm', () => {
  const { learn, storage } = open();
  learn(smile.id, 'KeyA');
  learn(crying.id, 'Numpad0');
  const next = open({ storage });
  next.press('KeyA');
  next.press('Numpad0');
  assert.deepEqual(next.ran, [smile.id, crying.id]);
  assert.equal(next.labelOf(crying.id), 'Num 0');

  const good = { code: 'KeyB', label: 'B' };
  for (const text of [
    '[', 'null', '7', '[]', '{"expression.smile":null}',
    JSON.stringify({ [smile.id]: { code: 'Escape', label: 'x' } }),
    JSON.stringify({ [smile.id]: { code: 'KeyA', label: 'x'.repeat(99) } }),
    JSON.stringify({ [smile.id]: { code: 'KeyA' } }),
  ]) {
    const { labelOf, press, ran } = open({ storage: createStorage({ [KEPT]: text }) });
    press('KeyA');
    assert.deepEqual([labelOf(smile.id), ran], ['', []], text);
  }
  const mixed = `{"__proto__":${JSON.stringify(good)},"stop":${JSON.stringify(good)},"x":1}`;
  const { press, ran } = open({ storage: createStorage({ [KEPT]: mixed }) });
  press('KeyB');
  assert.deepEqual(ran, ['stop']);
});

test('Without a storage the keys last until the page is closed', () => {
  const storage = createStorage();
  storage.isBroken = true;
  for (const lab of [open({ storage }), open({ storage: null })]) {
    lab.learn(smile.id, 'KeyA');
    lab.press('KeyA');
    assert.deepEqual(lab.ran, [smile.id]);
  }
});
