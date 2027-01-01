import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER } from '../src/ai-adjust.js';
import { createWebAi } from '../src/ai-web.js';
import { completion, createNetwork, json, message } from './chat-stream.js';
import { claudes, list } from './open-chat.js';

const KEYS = { claude: 'sk-ant-secret', openai: 'sk-secret', gemini: 'AIza-secret' };
const DRAWN = Buffer.from('a picture').toString('base64');
const ASKED = { number: 1, text: 'softer hair', schema: ANSWER, picture: 'QUJD' };
const ORDER = { number: 2, text: 'a green skirt', size: '1536x1024', pictures: ['QUJD', 'REVG'] };
const isList = ({ url }) => new URL(url).pathname.endsWith('/models');

function open(answer, { keys = KEYS, wait = setTimeout } = {}) {
  const network = createNetwork(answer), held = { ...keys },
    ai = createWebAi({
      settings: { keyOf: (id) => held[id] ?? '' },
      browser: { fetch: network.fetch, AbortController, setTimeout: wait, clearTimeout },
    });
  return { ai, held, requests: network.requests };
}
const modelsOf = ({ url }) => (url.includes('anthropic') ? claudes() : url.includes('openai.com') ? list('gpt-6.3-astra', 'gpt-image-2', 'chat-latest') : list('models/gemini-3-pro', 'gemini-flash-latest'));
const failing = (promise) => promise.then(() => null, (error) => error);

test('Every service tells with its key what it has, and without one nobody is asked', async () => {
  const { ai, requests } = open(modelsOf);
  const [claude, openai, gemini] = await ai.programs();
  assert.deepEqual([claude, openai, gemini].map(({ id, state, draws, usual }) => [id, state, draws, usual]),
    [['claude', 'ready', false, 'claude-opus-5-6'], ['openai', 'ready', true, 'gpt-6.3-astra'], ['gemini', 'ready', true, 'gemini-flash-latest']]);
  assert.deepEqual(openai.models.map(({ id }) => id), ['chat-latest', 'gpt-6.3-astra']);
  assert.equal(requests.length, 3);

  const none = open(modelsOf, { keys: {} });
  assert.deepEqual((await none.ai.programs()).map(({ state }) => state), ['no-key', 'no-key', 'no-key']);
  assert.equal(none.requests.length, 0);
});

test('A key that is not right is told from a service that cannot be reached', async () => {
  const { ai } = open(({ url }) => (url.includes('openai.com') ? json({ error: { message: 'no' } }, 401) : url.includes('google') ? Promise.reject(TypeError('failed')) : claudes()));
  const all = await ai.programs();
  assert.deepEqual(all.map(({ state }) => state), ['ready', 'bad-key', 'error']);
  assert.equal(all[2].problem.reason, 'offline');
});

test('A service that does not tell what it has is given up after a minute', async () => {
  const hanging = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const waits = [], network = { fetch: (url, { signal }) => hanging(signal) };
  const ai = createWebAi({
    settings: { keyOf: (id) => (id === 'openai' ? KEYS.openai : '') },
    browser: { fetch: network.fetch, AbortController, setTimeout: (act, time) => { waits.push(time); return setTimeout(act, 1); }, clearTimeout },
  });
  const openai = (await ai.programs()).find(({ id }) => id === 'openai');
  assert.deepEqual([openai.state, openai.problem.kind, openai.problem.detail, waits], ['error', 'too-long', '1', [60000]]);
});

test('It is known when a key is another one', async () => {
  const { ai, held } = open(modelsOf);
  assert.equal(ai.isStale, true);
  await ai.programs();
  assert.equal(ai.isStale, false);
  held.openai = 'sk-another';
  assert.equal(ai.isStale, true);
});

test('Claude gets the picture and the form of the answer', async () => {
  const { ai, requests } = open(() => message(['{"reply":', '"ok"}']));
  assert.equal(await ai.ask({ ...ASKED, program: 'claude', model: 'claude-opus-5-6' }), '{"reply":"ok"}');
  const [{ url, body }] = requests;
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.deepEqual(body, {
    model: 'claude-opus-5-6', max_tokens: 16000, stream: true, fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER } },
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } }, { type: 'text', text: 'softer hair' },
    ] }],
  });
});

test('The others get the same in the way of OpenAI', async () => {
  for (const [program, host] of [['openai', 'https://api.openai.com/v1'], ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai']]) {
    const { ai, requests } = open(() => completion(['{"reply":"ok"}']));
    assert.equal(await ai.ask({ ...ASKED, program, model: 'm' }), '{"reply":"ok"}');
    const [{ url, body, headers }] = requests;
    assert.equal(url, host + '/chat/completions');
    assert.equal(headers.authorization, 'Bearer ' + KEYS[program]);
    assert.deepEqual(body, {
      model: 'm', stream: true,
      response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: ANSWER } },
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }, { type: 'text', text: 'softer hair' }] }],
    });
  }
});

test('An answer that is not whole is none', async () => {
  const ask = (answer, program) => failing(open(() => answer).ai.ask({ ...ASKED, program, model: 'claude-opus-5-6' }));
  assert.equal((await ask(message(['{"re'], { end: 'max_tokens' }), 'claude')).message, 'ai.error.unreadable');
  assert.equal((await ask(message(['{"re'], { end: 'schema_enforcement_failed' }), 'claude')).message, 'ai.error.unreadable');
  assert.equal((await ask(message([], { end: 'refusal' }), 'claude')).reason, 'refused');
  assert.equal((await ask(completion(['No.'], { delta: (refusal) => ({ refusal }) }), 'openai')).reason, 'refused');
});

test('OpenAI draws on a transparent background', async () => {
  const { ai, requests } = open(() => json({ data: [{ b64_json: DRAWN }] }));
  assert.equal(await ai.draw({ ...ORDER, program: 'openai' }), DRAWN);
  const [{ url, method, headers, body, options }] = requests;
  assert.deepEqual([method, url], ['POST', 'https://api.openai.com/v1/images/edits']);
  assert.equal(headers.authorization, 'Bearer sk-secret');
  assert.deepEqual([options.redirect, options.credentials], ['error', 'omit']);
  assert.deepEqual(body, {
    model: 'gpt-image-2.6-sunburst', prompt: 'a green skirt', size: '1536x1024', background: 'transparent', output_format: 'png',
    images: [{ image_url: 'data:image/png;base64,QUJD' }, { image_url: 'data:image/png;base64,REVG' }],
  });
});

test('Gemini draws as well, and is told to keep nothing', async () => {
  const thought = { type: 'thought', content: [{ type: 'image', data: 'eA==' }] },
    { ai, requests } = open(() => json({ status: 'completed', steps: [thought, { type: 'model_output', content: [{ type: 'text', text: 'Here.' }, { type: 'image', data: DRAWN }] }] }));
  assert.equal(await ai.draw({ ...ORDER, program: 'gemini' }), DRAWN);
  const [{ url, headers, body }] = requests;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(headers['x-goog-api-key'], 'AIza-secret');
  assert.equal(body.store, false);
  assert.deepEqual(body.response_format, { type: 'image', background: 'transparent', mime_type: 'image/png', aspect_ratio: '3:2', image_size: '2K' });
  assert.deepEqual(body.input.map(({ type }) => type), ['image', 'image', 'text']);
});

test('A key is only in the header of its own service', async () => {
  const { ai, requests } = open((request) => (isList(request) ? modelsOf(request) : request.url.includes('images') ? json({ data: [{ b64_json: DRAWN }] }) : request.url.includes('interactions') ? json({ steps: [] }) : request.url.includes('anthropic') ? message(['{}']) : completion(['{}'])));
  await ai.programs();
  for (const program of Object.keys(KEYS)) await ai.ask({ ...ASKED, program, model: 'claude-opus-5-6' });
  for (const program of ['openai', 'gemini']) await failing(ai.draw({ ...ORDER, program }));
  assert.equal(requests.length, 8);
  const hosts = { claude: 'api.anthropic.com', openai: 'api.openai.com', gemini: 'generativelanguage.googleapis.com' };
  for (const { url, headers, body } of requests) for (const [id, key] of Object.entries(KEYS)) {
    assert.ok(!(url + JSON.stringify(body ?? '')).includes(key));
    assert.equal(JSON.stringify(headers).includes(key), new URL(url).host === hosts[id], `${id} ${url}`);
  }
});

test('Why there is no picture is told without the key', async () => {
  const draw = (answer, program = 'openai') => failing(open(() => answer).ai.draw({ ...ORDER, program }));
  const unverified = await draw(json({ error: { message: 'Verify your organization. Key sk-secret' } }, 403));
  assert.deepEqual([unverified.reason, unverified.detail], ['other', 'Verify your organization. Key …']);
  assert.equal((await draw(json({ error: { code: 'insufficient_quota' } }, 429))).reason, 'no-credit');
  assert.equal((await draw(json({ error: { message: 'API key not valid.' } }, 400), 'gemini')).reason, 'bad-key');
  const blocked = await draw(json({ status: 'failed', steps: [], errors: [{ message: 'Blocked AIza-secret' }] }), 'gemini');
  assert.deepEqual([blocked.kind, blocked.detail], ['no-picture', 'Blocked …']);
  for (const body of [{}, { data: [] }, { data: [{ b64_json: 5 }] }, { data: [{ b64_json: '"><script>' }] }, null]) assert.equal((await draw(json(body))).kind, 'no-picture');
  assert.equal((await draw(new Response('<html>'))).kind, 'no-picture');
  assert.equal((await draw(Promise.reject(TypeError('failed')))).reason, 'offline');
});

// A service that only ends when nobody wants to know any more.
const silent = ({ options: { signal } }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

test('What is stopped ends the request, and nothing goes on forever', async () => {
  const { ai, requests } = open(silent), drawing = failing(ai.draw({ ...ORDER, program: 'openai' }));
  await ai.stop(99);
  assert.equal(requests[0].options.signal.aborted, false);
  await ai.stop(ORDER.number);
  assert.equal((await drawing).name, 'AbortError');
  await ai.stop(ORDER.number);

  const late = open(silent, { wait: (act) => void setImmediate(act) });
  const { kind, detail } = await failing(late.ai.draw({ ...ORDER, program: 'gemini' }));
  assert.deepEqual([kind, detail], ['too-long', '10']);
  assert.equal((await failing(late.ai.ask({ ...ASKED, program: 'openai', model: 'm' }))).kind, 'too-long');
});
