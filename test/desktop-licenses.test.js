import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { describe, librariesIn } from '../desktop/licenses.js';

const link = (pkg, ...kinds) => ({ pkg, dep_kinds: kinds.map((kind) => ({ kind })) });
const library = (id, more = {}) => ({ id, name: id, version: '1.0.0', license: 'MIT', repository: null, targets: [{ kind: ['lib'] }], ...more });

test('Only what ends up in the program counts, not what helps to make it', () => {
  const packages = [library('program'), library('used'), library('deep'), library('builder'), library('checker'), library('macro', { targets: [{ kind: ['proc-macro'] }] }), library('of-macro')],
    deps = { program: [link('used', null), link('builder', 'build'), link('checker', 'dev'), link('macro', null)], used: [link('deep', 'build', null)], macro: [link('of-macro', null)] },
    nodes = packages.map(({ id }) => ({ id, deps: deps[id] ?? [] }));
  assert.deepEqual(librariesIn({ packages, resolve: { root: 'program', nodes } }).map(({ name }) => name), ['deep', 'used']);
});

test('Each license is there once with everybody it is for, and none can be missing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'mochi-licenses-'));
  const put = (name, files, more) => {
    mkdirSync(join(folder, name));
    for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, name, file), text);
    return library(name, { manifest_path: join(folder, name, 'Cargo.toml'), ...more });
  };
  try {
    const one = put('one', { 'LICENSE-MIT': 'Same words\n', 'NOTICE.md': 'Only one' }), two = put('two', { 'license.txt': 'Same words' });
    const text = describe([one, two]);
    assert.equal(text.split('Same words').length, 2);
    assert.match(text, /For one, two:\n\nSame words/);
    assert.match(text, /For one:\n\nOnly one/);
    assert.match(text, /two 1\.0\.0 — MIT — https:\/\/crates\.io\/crates\/two\/1\.0\.0/);
    assert.throws(() => describe([one, put('bare', { 'README.md': 'MIT, honestly' })]), /bare 1\.0\.0 \(MIT\) comes without/);
    // These two share a text, but only for as long as they share a license.
    const parser = put('cssparser', { LICENSE: 'Mozilla' }, { license: 'MPL-2.0' });
    assert.match(describe([parser, put('selectors', {}, { license: 'MPL-2.0' })]), /For cssparser, selectors:\n\nMozilla/);
    rmSync(join(folder, 'selectors'), { recursive: true });
    assert.throws(() => describe([parser, put('selectors', {})]), /selectors/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
