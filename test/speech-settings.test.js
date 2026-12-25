import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechSettings } from '../src/speech-settings.js';

const usual = { voice: '', rate: 1, pitch: 1, volume: 0.8, opening: 1, sways: true, acts: true };

function createStorage(text = null) {
  const storage = { text, getItem: () => storage.text, setItem: (key, value) => (storage.text = value) };
  return storage;
}

test('What somebody has chosen is there again on the next visit', () => {
  const storage = createStorage(),
    settings = createSpeechSettings(storage),
    chosen = { voice: 'chibi:mio', rate: 1.25, sways: false, acts: false };
  assert.deepEqual({ ...settings.now }, usual);
  settings.change(chosen);
  assert.deepEqual({ ...createSpeechSettings(storage).now }, { ...usual, ...chosen });
});

test('Values that make no sense do not count', () => {
  const wrong = '{"rate":"fast","pitch":null,"volume":9,"opening":-1,"sways":1,"acts":"no","voice":5}';
  for (const text of ['{', 'null', '[]', '7', wrong])
    assert.deepEqual({ ...createSpeechSettings(createStorage(text)).now }, usual, text);
  const { now } = createSpeechSettings(createStorage(JSON.stringify({ rate: 2, voice: 'x'.repeat(400), more: 1 })));
  assert.deepEqual({ ...now }, { ...usual, rate: 2 });
});

test('A browser that blocks storage only forgets them', () => {
  const block = () => {
      throw new Error('blocked');
    },
    settings = createSpeechSettings({ getItem: block, setItem: block });
  settings.change({ volume: 0.3 });
  assert.equal(settings.now.volume, 0.3);
});
