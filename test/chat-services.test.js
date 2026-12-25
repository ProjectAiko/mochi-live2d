import test from 'node:test';
import assert from 'node:assert/strict';
import { SERVICES, connect, readAddress } from '../src/chat-services.js';
import { completion, createNetwork, json, message } from './chat-stream.js';

const ASKED = { model: 'some-model', system: 'Be Aiko.', messages: [{ role: 'user', text: '你好' }], onText() {} };

async function urlOf(service, options = {}) {
  const network = createNetwork(() => (service === 'claude' ? message(['好']) : completion(['好'])));
  await connect(service, { key: 'secret', address: 'http://localhost:1234/v1', fetch: network.fetch, ...options }).reply(ASKED);
  return network.requests[0].url;
}

test('Each service is asked at its own address', async () => {
  assert.equal(await urlOf('claude'), 'https://api.anthropic.com/v1/messages');
  assert.equal(await urlOf('openai'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(await urlOf('gemini'), 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(await urlOf('own', { key: '' }), 'http://localhost:1234/v1/chat/completions');
});

test('Nothing is sent without a key, or with one that cannot be right', () => {
  const never = () => assert.fail('something was sent');
  for (const service of ['claude', 'openai', 'gemini'])
    assert.throws(() => connect(service, { key: '', fetch: never }), { reason: 'no-key' }, service);
  for (const key of ['我的金鑰', 'two words', 'a\nb', 'x'.repeat(2000)])
    assert.throws(() => connect('claude', { key, fetch: never }), { reason: 'bad-key' }, key.slice(0, 20));
});

test('A service of one\'s own needs an address, and a key only if somebody has entered one', () => {
  const never = () => assert.fail('something was sent');
  assert.throws(() => connect('own', { address: null, fetch: never }), { reason: 'bad-address' });
  assert.doesNotThrow(() => connect('own', { address: 'http://localhost:1234/v1', fetch: never }));
});

test('Every service that wants a key tells where to get one, and has a model to begin with', () => {
  for (const [id, { name, keyPage, model }] of Object.entries(SERVICES)) {
    if (id === 'own') continue;
    assert.ok(name && model.id && model.name, id);
    assert.match(keyPage, /^https:\/\/(platform\.claude\.com|platform\.openai\.com|aistudio\.google\.com)\//);
  }
  assert.equal(SERVICES.claude.model.id, 'claude-opus-5-6');
});

test('Models that draw, listen or read are not for a conversation', async () => {
  const listOf = async (service, ids) => {
    const network = createNetwork(() => json({ data: ids.map((id) => ({ id })) }));
    return (await connect(service, { key: 'secret', fetch: network.fetch }).models()).map(({ id }) => id);
  };
  assert.deepEqual(
    await listOf('openai', ['chat-latest', 'gpt-6-luna', 'o4-mini', 'gpt-image-2', 'gpt-5-codex', 'tts-1', 'whisper-1',
      'text-embedding-3-large', 'gpt-realtime', 'gpt-4o-audio-preview', 'omni-moderation-latest', 'dall-e-3', 'babbage-002']),
    ['chat-latest', 'gpt-6-luna', 'o4-mini'],
  );
  assert.deepEqual(
    await listOf('gemini', ['models/gemini-flash-latest', 'models/gemma-4-27b-it', 'models/gemini-embedding-001', 'models/veo-3',
      'models/gemini-3-flash-image', 'models/gemini-3-flash-preview-tts', 'models/gemini-live-3-flash', 'models/aqa']),
    ['gemini-flash-latest', 'gemma-4-27b-it'],
  );
});

test('An address is understood the way people type it', () => {
  for (const [typed, address] of [
    ['http://localhost:11434/v1', 'http://localhost:11434/v1'],
    [' localhost:11434 ', 'http://localhost:11434/v1'],
    ['http://127.0.0.1:1234/', 'http://127.0.0.1:1234/v1'],
    ['192.168.1.5:11434', 'http://192.168.1.5:11434/v1'],
    ['http://my-pc.local:1234/v1/', 'http://my-pc.local:1234/v1'],
    ['http://localhost:1234/v1/chat/completions', 'http://localhost:1234/v1'],
    ['http://localhost:1234/v1/models', 'http://localhost:1234/v1'],
    ['openrouter.ai/api/v1', 'https://openrouter.ai/api/v1'],
    ['https://openrouter.ai/api/v1?x=1#y', 'https://openrouter.ai/api/v1'],
  ])
    assert.equal(readAddress(typed), address, typed);
});

test('A key never travels through the internet in the clear', () => {
  assert.equal(readAddress('http://openrouter.ai/api/v1'), 'https://openrouter.ai/api/v1');
  assert.equal(readAddress('http://10.evil.example/v1'), 'https://10.evil.example/v1');
  assert.equal(readAddress('http://127.0.0.1.evil.example/v1'), 'https://127.0.0.1.evil.example/v1');
  assert.equal(readAddress('http://localhost.evil.example/v1'), 'https://localhost.evil.example/v1');
});

test('Other things are no address', () => {
  for (const typed of ['', '  ', 'http://', 'javascript:alert(1)', 'ftp://example.com', 'http://user:pass@localhost:1234/v1', 'a b'])
    assert.equal(readAddress(typed), null, typed);
  // A key would go to a computer with the name `https`.
  for (const typed of ['https:/ai.example/v1', 'https//ai.example/v1', 'http:ai.example', 'http://https://ai.example'])
    assert.equal(readAddress(typed), null, typed);
});
