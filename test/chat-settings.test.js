import test from 'node:test';
import assert from 'node:assert/strict';
import { createChatSettings } from '../src/chat-settings.js';

const KEY = 'mochi-chat-v1',
  KEYS = 'mochi-chat-keys-v1';

function createStorage(saved = {}) {
  return {
    saved,
    getItem: (key) => saved[key] ?? null,
    setItem: (key, text) => void (saved[key] = text),
    removeItem: (key) => void delete saved[key],
  };
}
const open = (saved) => {
  const storage = createStorage(saved);
  return { settings: createChatSettings(storage), saved: storage.saved };
};

test('Nobody talks to an AI until somebody turns it on', () => {
  const { settings, saved } = open();
  assert.deepEqual(settings.now, {
    isOn: false, service: 'claude', models: {}, address: 'http://localhost:11434/v1', keeps: false,
  });
  assert.equal(settings.keyOf('claude'), '');
  assert.deepEqual(saved, {});
});

test('The choices are there again after a reload, and a key only if somebody asks for that', () => {
  const { settings, saved } = open();
  settings.change({ service: 'openai', models: { openai: 'gpt' } });
  settings.setKey('openai', 'sk-secret');
  assert.ok(!JSON.stringify(saved).includes('sk-secret'));
  assert.equal(settings.keyOf('openai'), 'sk-secret');
  assert.equal(open({ ...saved }).settings.keyOf('openai'), '');
  settings.change({ keeps: true });
  const { settings: again } = open({ ...saved });
  assert.deepEqual([again.now.service, again.now.models, again.keyOf('openai')], ['openai', { openai: 'gpt' }, 'sk-secret']);
});

test('A key is forgotten on the disk at once when it should not be kept any more', () => {
  const { settings, saved } = open();
  settings.change({ keeps: true });
  settings.setKey('claude', 'sk-secret');
  assert.match(saved[KEYS], /sk-secret/);
  settings.change({ keeps: false });
  assert.ok(!(KEYS in saved));
  assert.equal(settings.keyOf('claude'), 'sk-secret', 'it still works until the page is closed');
  settings.change({ keeps: true });
  settings.setKey('claude', '');
  assert.ok(!(KEYS in saved), 'and so is one that was deleted');
});

test('Not keeping keys counts in every window, also in one that was open before', () => {
  const { settings: first, saved } = open();
  first.change({ keeps: true });
  const { settings: second } = (() => ({ settings: createChatSettings({ getItem: (key) => saved[key] ?? null, setItem: (key, text) => void (saved[key] = text), removeItem: (key) => void delete saved[key] }) }))();
  assert.equal(second.now.keeps, true);
  first.change({ keeps: false });
  second.setKey('claude', 'sk-secret');
  assert.ok(!(KEYS in saved));
  assert.equal(second.now.keeps, false);
  second.change({ service: 'openai' });
  assert.equal(JSON.parse(saved[KEY]).keeps, false);
  second.change({ keeps: true });
  assert.match(saved[KEYS], /sk-secret/);
});

test('Each service has its own key', () => {
  const { settings } = open();
  settings.setKey('claude', 'one');
  settings.setKey('gemini', 'two');
  assert.deepEqual(['claude', 'openai', 'gemini', 'own'].map(settings.keyOf), ['one', '', 'two', '']);
});

test('The key of an address does not go to another site', () => {
  const { settings } = open();
  settings.change({ address: 'https://one.example/v1' });
  settings.setKey('own', 'secret');
  settings.change({ address: 'https://one.example/api/v1' });
  assert.equal(settings.keyOf('own'), 'secret');
  settings.change({ address: 'https://two.example/v1' });
  assert.equal(settings.keyOf('own'), '');
});

test('What another window has done to the keys stays done', () => {
  const storage = createStorage(),
    first = createChatSettings(storage);
  first.change({ service: 'claude', keeps: true });
  first.setKey('claude', 'one');
  const second = createChatSettings(storage),
    kept = () => JSON.parse(storage.saved[KEYS] ?? '{}');
  second.setKey('gemini', 'two');
  first.setKey('openai', 'three');
  assert.deepEqual(Object.values(kept()).sort(), ['one', 'three', 'two']);
  // Somebody takes them off the disk there, and this window only knows that they are still in its fields.
  second.change({ keeps: false });
  first.change({ models: { claude: 'claude-haiku-5-5' } });
  assert.deepEqual(kept(), {});
  assert.equal(first.keyOf('claude'), 'one');
});

test('A key from another window does not go to an address that it is not for', () => {
  const storage = createStorage(),
    first = createChatSettings(storage);
  first.change({ service: 'own', address: 'https://one.example/v1', keeps: true });
  createChatSettings(storage).change({ address: 'https://two.example/v1' });
  first.setKey('own', 'for one');
  const next = createChatSettings(storage);
  assert.deepEqual([next.now.address, next.keyOf('own')], ['https://two.example/v1', '']);
});

test('Damaged or strange settings are replaced by the usual ones', () => {
  const saved = {
    [KEY]: JSON.stringify({
      isOn: 'yes', service: 'evil', models: { claude: 5, openai: 'gpt', evil: 'x' }, address: 'javascript:alert(1)', keeps: true,
    }),
    [KEYS]: JSON.stringify({ claude: 'with a space', openai: 7, gemini: 'fine', evil: 'x' }),
  };
  const { settings } = open(saved);
  assert.deepEqual(settings.now, {
    isOn: false, service: 'claude', models: { openai: 'gpt' }, address: 'http://localhost:11434/v1', keeps: true,
  });
  assert.deepEqual(['claude', 'openai', 'gemini'].map(settings.keyOf), ['', '', 'fine']);
  for (const text of ['{', 'null', '[]', '7']) assert.equal(open({ [KEY]: text, [KEYS]: text }).settings.now.service, 'claude');
});

test('Keys that another window has left behind are not used, and do not stay on the disk', () => {
  const storage = createStorage(),
    first = createChatSettings(storage);
  first.change({ keeps: true });
  createChatSettings(storage).change({ keeps: false });
  first.setKey('claude', 'secret');
  assert.equal(createChatSettings(storage).keyOf('claude'), '');
  assert.ok(!JSON.stringify(storage.saved).includes('secret'));
});

test('A browser without a storage still lets somebody talk', () => {
  const broken = () => {
    throw new Error('blocked');
  };
  const settings = createChatSettings({ getItem: broken, setItem: broken, removeItem: broken });
  settings.change({ keeps: true, service: 'gemini' });
  settings.setKey('gemini', 'secret');
  assert.deepEqual([settings.now.service, settings.keyOf('gemini')], ['gemini', 'secret']);
});
