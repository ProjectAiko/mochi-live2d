import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const guide = readFileSync('prompts/layer-separation.md', 'utf8');
const { layers } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));
const isFile = (name) => name.endsWith('.png');
// The rows of the tables that name files, and the layers that they become.
const rows = guide
  .split('\n')
  .filter((line) => line.startsWith('|') && line.includes('.png`'))
  .map((line) => [...line.matchAll(/`([^`]+)`/g)].map(([, name]) => name));
const files = [...new Set(rows.flat().filter(isFile))];

test('The prompts name a file for every layer of the editor, and tell what becomes of any other file', () => {
  // A star stands for both sides.
  const idsOf = (id) => (id.endsWith('*') ? ['R', 'L'].map((side) => id.slice(0, -1) + side) : [id]);
  for (const [name, layer] of layers)
    for (const id of idsOf(layer))
      assert.ok(rows.some((row) => row.includes(name + '.png') && row.includes(id)), `${name} · ${id}`);
  const others = files.filter((file) => !layers.some(([name]) => name + '.png' === file));
  assert.deepEqual(others, ['Hair_Ahoge.png']);
  assert.match(guide, /^`Hair_Ahoge` has no matching layer and is skipped\./m);
});

test('Every file of the prompts has a prompt that saves it', () => {
  for (const file of files) {
    const name = /^Hand_(?!LR)/.test(file) ? '[file from the table]' : file;
    assert.ok(guide.includes(`Output one RGBA PNG named ${name}.`), file);
  }
});
