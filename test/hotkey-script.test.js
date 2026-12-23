import test from 'node:test';
import assert from 'node:assert/strict';
import { hotkeyScript, hotkeys } from '../src/hotkey-script.js';
import { ACTIONS, EXPRESSION_NAMES, VIEWS, outputUrl, readMessage } from '../src/live-protocol.js';

const label = (key) => 'label of ' + key;

test('Every hotkey sends a message that the output page understands', () => {
  const items = hotkeys(label);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  const sent = items.map(({ press }) => readMessage(press));
  assert.ok(sent.every(Boolean));
  const names = (type) => sent.filter((m) => m.type === type).map((m) => m.name);
  assert.deepEqual(names('expression'), EXPRESSION_NAMES);
  assert.deepEqual(names('action'), ACTIONS);
  assert.deepEqual(names('view'), VIEWS);
  assert.equal(names('stop').length, 1);
  for (const { id, hold } of items) {
    assert.match(id, /^[a-z]+(\.[a-z]+)?$/);
    assert.equal(!!hold, id.startsWith('expression.'), 'only a face can be held');
    if (hold) assert.equal(readMessage(hold).toggle, false);
  }
});

test('The faces of a character get hotkeys that survive a new name', () => {
  const own = [{ id: 'my-a1b2', name: '"哭哭" \\ 😀', values: {} }];
  const ids = (faces) => hotkeys(label, faces).map(({ id }) => id);
  assert.deepEqual(ids(own).filter((id) => !ids().includes(id)), ['expression.my-a1b2']);
  const { press, hold, ...item } = hotkeys(label, own).find(({ id }) => id === 'expression.my-a1b2');
  assert.equal(item.label, own[0].name);
  assert.deepEqual(readMessage(press), { type: 'expression', name: 'my-a1b2', toggle: true, seconds: undefined });
  assert.equal(readMessage(hold).name, 'my-a1b2');
  const script = hotkeyScript(label, own);
  assert.ok(script.includes('label = "\\"哭哭\\" \\\\ 😀"'), script.match(/.*my-a1b2.*/)?.[0]);
});

test('The script quotes its texts and keeps its names in every language', () => {
  const script = hotkeyScript((key) => (key === 'expr.smile' ? 'a "b" \\ 微笑' : label(key)));
  assert.match(script, /id = "expression\.smile"/);
  assert.match(script, /label = "a \\"b\\" \\\\ 微笑"/);
  assert.match(script, /press = "\{\\"type\\":\\"expression\\",\\"name\\":\\"smile\\",\\"toggle\\":true\}"/);
  // OBS only finds these functions by their names.
  for (const name of ['description', 'properties', 'update', 'load', 'save'])
    assert.match(script, new RegExp('^function script_' + name + '\\(', 'm'));
  assert.ok(script.includes('"mochi." .. item.id'));
  // Lua puts a percent sign where other patterns have a backslash.
  const [, pattern] = script.match(/url:find\("(.+?)"\)/);
  const isOutput = new RegExp(pattern.replaceAll('%', '\\'));
  assert.match(outputUrl('https://example.com/mochi/', 'face'), isOutput);
  assert.doesNotMatch('https://example.com/other/?output', isOutput);
  // Line breaks inside a text would end a string of Lua.
  assert.throws(() => hotkeyScript(() => 'two\nlines'), /line/);
});
