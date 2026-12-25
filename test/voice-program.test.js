import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The built page brings along the program that makes Japanese speech, as a text for a worker.
const html = readFileSync('dist/index.html', 'utf8');
const textOf = (id) => html.match(new RegExp(`id="${id}">([^]+?)</script>`))[1];
const program = textOf('voiceProgram');

// Runs it like a worker does, and collects what it tells the page.
async function run(fetch) {
  const sent = [],
    scope = { WebAssembly, TextDecoder, TextEncoder, Uint8Array, URL, crypto, fetch, postMessage: (message) => sent.push(message) };
  runInNewContext(program, scope);
  while (!sent.some(({ error, isReady }) => error || isReady)) await new Promise((resolve) => setImmediate(resolve));
  return sent;
}

test('It only downloads three files, each of a version that never changes', async () => {
  const asked = [];
  const sent = await run(async (address) => {
    asked.push(address);
    throw new Error('offline');
  });
  assert.equal(sent.at(-1).error, 'offline');
  const files = [...new Set(asked)];
  assert.equal(files.length, 3);
  for (const file of files) assert.match(file, /^https:\/\/huggingface\.co\/simulacra-inc\/[\w-]+\/resolve\/[0-9a-f]{40}\/[\w./-]+$/);
});

test('It refuses a file that is not the one that was checked', async () => {
  const sent = await run(async () => new Response(new Uint8Array(1000)));
  assert.match(sent.at(-1).error, /1000 bytes/);
});

test('It brings its programs along, and nothing else comes from the network', () => {
  const hosts = new Set([...program.matchAll(/https?:\/\/([\w.-]+)/g)].map(([, host]) => host));
  // The last one is only the name of a place in the storage of the browser.
  assert.deepEqual([...hosts].sort(), ['chibi-runtime.invalid', 'huggingface.co']);
  // This is how every WebAssembly program begins, as a text.
  assert.equal(program.match(/AGFzbQEAAAA/g).length, 2);
});

test('The page brings the licenses of everything in it along', () => {
  const licenses = textOf('licenses');
  for (const name of ['ag-psd', 'base64-js', 'pako', 'chibi-runtime', '@anthropic-ai/sdk', '@opentelemetry/api'])
    assert.match(licenses, new RegExp(`^${name} [\\d.]+ — `, 'm'));
  assert.match(licenses, /Apache License\s+Version 2\.0/);
  // pako is made from zlib, whose authors its own license does not name.
  assert.match(licenses, /Jean-loup Gailly and Mark Adler/);
  // The program for Claude has parts of two others in it.
  assert.match(licenses, /partial-json-parser/);
  assert.match(licenses, /neoqs/);
  // The network that hears vowels has learned from the recordings of others.
  for (const recordings of ['Common Voice', 'VocalSet', 'French vowels', 'Saarbruecken Voice Database'])
    assert.match(licenses, new RegExp(`^${recordings}.*, by `, 'm'));
});

test('The page names everything that its WebAssembly programs were built from', () => {
  const licenses = textOf('licenses'),
    parts = new Set();
  for (const [base64] of program.matchAll(/AGFzbQEAAAA[\w+/=]*/g)) {
    const text = Buffer.from(base64, 'base64').toString('latin1');
    // They tell where in the source something has gone wrong, such as in "hashbrown-0.16.1/src/raw/mod.rs".
    for (const [, name, version] of text.matchAll(/([a-z][\w-]*)-(\d+\.\d+\.\d+)\/src\//g)) parts.add(`${name} ${version}`);
  }
  assert.ok(parts.size >= 3, [...parts].join());
  for (const part of parts) assert.ok(licenses.includes(part), part);
});
