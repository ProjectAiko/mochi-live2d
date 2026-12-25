import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompletions } from '../src/chat-completions.js';
import { completion, createNetwork, json, streamOf } from './chat-stream.js';

const ADDRESS = 'https://ai.example/v1';
const ASKED = { model: 'some-model', system: 'Be Aiko.', messages: [{ role: 'user', text: '你好' }] };

async function ask(answer, { key = 'secret', ...more } = {}) {
  const network = createNetwork(answer),
    texts = [],
    service = createCompletions({ address: ADDRESS, key, fetch: network.fetch }),
    end = await service.reply({ ...ASKED, onText: (text) => text && texts.push(text), ...more });
  return { ...network, texts, text: texts.join(''), end };
}
const reasonFor = (answer, options) =>
  ask(answer, options).then(() => null, ({ reason, detail }) => (detail ? [reason, detail] : reason));

test('A reply arrives piece by piece, however the network cuts it', async () => {
  for (const size of [1, 2, 3, 7, 50, 10000]) {
    const { texts, end } = await ask(() => completion(['你好', '！我是', ' Aiko 🦊'], { size }));
    assert.deepEqual([texts, end], [['你好', '！我是', ' Aiko 🦊'], 'done'], 'in pieces of ' + size);
  }
});

test('A request holds the conversation, the model and the key, and nothing else', async () => {
  const messages = [{ role: 'user', text: '一' }, { role: 'assistant', text: '二' }, { role: 'user', text: '三' }],
    { requests: [{ url, method, headers, body, options }] } = await ask(() => completion(['好']), { messages });
  assert.deepEqual([url, method], [ADDRESS + '/chat/completions', 'POST']);
  assert.deepEqual(headers, { authorization: 'Bearer secret', 'content-type': 'application/json' });
  assert.deepEqual(body, {
    model: 'some-model', stream: true,
    messages: [
      { role: 'system', content: 'Be Aiko.' }, { role: 'user', content: '一' }, { role: 'assistant', content: '二' },
      { role: 'user', content: '三' },
    ],
  });
  assert.equal(options.redirect, 'error', 'a key never follows to another site');
  assert.equal(options.credentials, 'omit');
});

test('A service without a key is asked without one', async () => {
  const { requests } = await ask(() => completion(['好']), { key: '' });
  assert.deepEqual(requests[0].headers, { 'content-type': 'application/json' });
});

test('What a model thinks before it answers is left out', async () => {
  const thoughts = ['<thi', 'nk>\n使用者說你好。', '我該說什麼</', 'think>\n', '\n你', '好！'];
  assert.equal((await ask(() => completion(thoughts))).text, '你好！');
  const apart = (text) => (text === '你好！' ? { content: text } : { reasoning_content: text, content: null });
  assert.equal((await ask(() => completion(['我該說什麼', '你好！'], { delta: apart }))).text, '你好！');
  assert.equal((await ask(() => completion(['<think>', '想不完']))).text, '');
});

test('An AI that thinks shows that it is there', async () => {
  const thoughts = (delta) => async (texts) => {
    const heard = [];
    await ask(() => completion(texts, { delta }), { onText: (text) => heard.push(text) });
    return heard;
  };
  const inside = await thoughts((content) => ({ content }))(['<think>', '嗯', '</think>', '好。']);
  assert.ok(inside.length >= 4);
  assert.equal(inside.join('|').replace(/^\|+/, ''), '好。|');
  const apart = await thoughts((text) => ({ reasoning_content: text, content: null }))(['嗯', '嗯', '嗯']);
  assert.ok(apart.length >= 3);
  assert.equal(apart.join(''), '');
});

test('A reply that only looks like a thought is said', async () => {
  assert.equal((await ask(() => completion(['<', '3 你']))).text, '<3 你');
  assert.equal((await ask(() => completion(['我', '<think>', '嗯</think>']))).text, '我<think>嗯</think>');
});

test('The end of a reply tells whether all of it is there', async () => {
  assert.equal((await ask(() => completion(['好'], { end: 'length' }))).end, 'cut');
  assert.equal((await ask(() => completion([], { end: 'content_filter' }))).end, 'refused');
  assert.equal((await ask(() => completion(['好'], { end: 'something new' }))).end, 'done');
});

test('Comments and other lines of a stream are no text', async () => {
  const stream = [': PROCESSING', '', 'event: chunk', 'data: {"choices":[]}', '', 'data: {"usage":{}}', '',
    'data: {"choices":[{"delta":{"content":"好"}}]}', '', 'data: [DONE]'].join('\r\n');
  for (const size of [1, 5, 1000]) assert.equal((await ask(() => new Response(streamOf(stream, size)))).text, '好');
});

test('Every problem has a reason that the page can explain', async () => {
  const error = (body, status) => () => json(body, status),
    openai = (code, status) => error({ error: { message: 'Something about ' + code, code } }, status);
  assert.equal(await reasonFor(openai('invalid_api_key', 401)), 'bad-key');
  // Google sends a list, and another status.
  assert.equal(await reasonFor(error([{ error: { code: 400, message: 'Please pass a valid API key' } }], 400)), 'bad-key');
  assert.equal(await reasonFor(openai('insufficient_quota', 429)), 'no-credit');
  assert.equal(await reasonFor(openai('rate_limit_exceeded', 429)), 'too-often');
  assert.equal(await reasonFor(openai('model_not_found', 404)), 'no-model');
  assert.equal(await reasonFor(error({}, 402)), 'no-credit');
  assert.equal(await reasonFor(error('<html>', 503)), 'busy');
  assert.deepEqual(await reasonFor(error({ error: 'too many tokens' }, 400)), ['other', 'too many tokens']);
  assert.deepEqual(await reasonFor(() => new Response('oops', { status: 418 })), ['other', '418']);
});

test('A service never repeats the key on the page', async () => {
  const answer = () => json({ error: { message: 'The key secret may not do this' } }, 403);
  assert.deepEqual(await reasonFor(answer), ['other', 'The key … may not do this']);
});

test('An error in the middle of a reply is one as well', async () => {
  const stream = 'data: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: {"error":{"message":"Overloaded","code":502}}\n\n';
  assert.deepEqual(await reasonFor(() => new Response(streamOf(stream))), ['other', 'Overloaded']);
  assert.equal(await reasonFor(() => new Response(streamOf('data: {"choices":[{"del\n\n'))), 'no-service');
});

test('A computer that cannot be reached is no broken reply', async () => {
  const fail = () => Promise.reject(new TypeError('Failed to fetch'));
  assert.equal(await reasonFor(fail), 'offline');
  const breaks = new ReadableStream({ start: (controller) => controller.error(new TypeError('network error')) });
  assert.equal(await reasonFor(() => new Response(breaks)), 'offline');
});

test('The list of models explains a refusal that no browser can read', async () => {
  const refusal = (list) => ({ url }) => (url.endsWith('/models') ? list() : Promise.reject(new TypeError('Failed to fetch')));
  assert.equal(await reasonFor(refusal(() => json({ error: { code: 'invalid_api_key' } }, 401))), 'bad-key');
  assert.equal(await reasonFor(refusal(() => json({ data: [{ id: 'some-model' }] }))), 'no-answer');
});

test('Whoever stops a reply gets no reason for it', async () => {
  const control = new AbortController();
  control.abort();
  assert.equal(await reasonFor(() => completion(['好']), { signal: control.signal }), undefined);
});

test('The models of a service are listed with the newest one first', async () => {
  const data = [{ id: 'old', created: 1 }, { id: 'models/new', created: 3 }, { id: 'middle', created: 2 }, { id: 7 }],
    network = createNetwork(() => json({ data })),
    service = createCompletions({ address: ADDRESS, key: 'secret', fetch: network.fetch });
  assert.deepEqual(await service.models(), [{ id: 'new', name: 'new' }, { id: 'middle', name: 'middle' }, { id: 'old', name: 'old' }]);
  assert.deepEqual([network.requests[0].url, network.requests[0].method], [ADDRESS + '/models', 'GET']);
});

test('Models that do not chat can be left out', async () => {
  const data = ['chat-1', 'text-embedding-3', 'chat-1-audio'].map((id) => ({ id })),
    service = createCompletions({
      address: ADDRESS, fetch: createNetwork(() => json({ data })).fetch, isChat: (id) => /^chat(?!.*audio)/.test(id),
    });
  assert.deepEqual(await service.models(), [{ id: 'chat-1', name: 'chat-1' }]);
});

test('An address without a service behind it tells so', async () => {
  const listFrom = (answer) => createCompletions({ address: ADDRESS, fetch: createNetwork(answer).fetch }).models();
  await assert.rejects(listFrom(() => new Response('<html>')), { reason: 'no-service' });
  await assert.rejects(listFrom(() => json({ hello: 'world' })), { reason: 'no-service' });
  for (const status of [404, 405]) await assert.rejects(listFrom(() => json({}, status)), { reason: 'no-service' });
});
