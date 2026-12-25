import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaude } from '../src/chat-claude.js';
import { createNetwork, json, message, streamOf } from './chat-stream.js';

const ASKED = { model: 'claude-opus-5-6', system: 'Be Aiko.', messages: [{ role: 'user', text: '你好' }] };

async function ask(answer, more = {}) {
  const network = createNetwork(answer),
    texts = [],
    service = createClaude({ key: 'secret', fetch: network.fetch }),
    end = await service.reply({ ...ASKED, onText: (text) => texts.push(text), ...more });
  return { ...network, texts, end };
}
const reasonFor = (answer, more) =>
  ask(answer, more).then(() => null, ({ reason, detail }) => (detail ? [reason, detail] : reason));

// An answer that the service itself says not to try again.
function problem(status, type, details) {
  const response = json({ type: 'error', error: { type, message: 'Something about ' + type, details }, request_id: 'req_1' }, status);
  response.headers.set('x-should-retry', 'false');
  return () => response;
}

test('A reply of Claude arrives piece by piece, without what it thinks', async () => {
  for (const size of [1, 3, 64, 100000]) {
    const { texts, end } = await ask(() => message(['你好', '！我是', ' Aiko 🦊'], { size }));
    assert.deepEqual([texts.join(''), end], ['你好！我是 Aiko 🦊', 'done'], 'in pieces of ' + size);
  }
});

test('Claude gets the conversation and little time to think, and another model may take over', async () => {
  const messages = [{ role: 'user', text: '一' }, { role: 'assistant', text: '二' }, { role: 'user', text: '三' }],
    { requests } = await ask(() => message(['好']), { messages });
  assert.equal(requests.length, 1);
  const [{ url, method, headers, body, options }] = requests;
  assert.deepEqual([url, method], ['https://api.anthropic.com/v1/messages', 'POST']);
  assert.deepEqual(body, {
    model: 'claude-opus-5-6', max_tokens: 4000, stream: true, system: 'Be Aiko.', output_config: { effort: 'low' },
    cache_control: { type: 'ephemeral' }, fallbacks: 'default',
    messages: [{ role: 'user', content: '一' }, { role: 'assistant', content: '二' }, { role: 'user', content: '三' }],
  });
  assert.equal(headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.deepEqual([options.redirect, options.credentials], ['error', 'omit']);
});

test('The key is only where it belongs', async () => {
  const { requests: [{ url, headers, body }] } = await ask(() => message(['好'])),
    holding = Object.entries(headers).filter(([, value]) => value.includes('secret')).map(([name]) => name);
  assert.equal(holding.length, 1);
  assert.match(holding[0], /^(authorization|x-api-key)$/);
  assert.ok(!(url + JSON.stringify(body)).includes('secret'));
});

test('Only models that let another one take over are asked to', async () => {
  for (const [model, isAsked] of [
    ['claude-sonnet-5-6', true], ['claude-fable-5-2', true], ['claude-opus-5', true],
    ['claude-haiku-5-5', false], ['claude-sonnet-5', false], ['claude-opus-4-8', false], ['claude-opus-9', false],
  ]) {
    const { requests: [{ headers, body }] } = await ask(() => message(['好'], { model }), { model });
    assert.deepEqual([!!headers['anthropic-beta'], 'fallbacks' in body], [isAsked, isAsked], model);
  }
});

test('A reply goes on when another model takes over', async () => {
  const lines = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`,
    text = (index, words) => [
      lines('content_block_start', { index, content_block: { type: 'text', text: '' } }),
      lines('content_block_delta', { index, delta: { type: 'text_delta', text: words } }),
      lines('content_block_stop', { index }),
    ],
    usage = { input_tokens: 5, output_tokens: 1 },
    start = { id: 'msg_1', type: 'message', role: 'assistant', model: 'a', content: [], stop_reason: null, stop_sequence: null, usage };
  const stream = [
    lines('message_start', { message: start }), ...text(0, '我覺得'),
    lines('content_block_start', { index: 1, content_block: { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } } }),
    lines('content_block_stop', { index: 1 }), ...text(2, '很好。'),
    lines('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } }),
    lines('message_stop'),
  ].join('');
  const answer = () => new Response(streamOf(stream, 20), { headers: { 'content-type': 'text/event-stream' } }),
    { texts, end } = await ask(answer);
  assert.deepEqual([texts.join(''), end], ['我覺得很好。', 'done']);
});

test('The end of a reply tells whether all of it is there', async () => {
  assert.equal((await ask(() => message(['好'], { end: 'max_tokens' }))).end, 'cut');
  assert.equal((await ask(() => message([], { end: 'refusal' }))).end, 'refused');
});

test('Every problem has a reason that the page can explain', async () => {
  assert.equal(await reasonFor(problem(401, 'authentication_error')), 'bad-key');
  assert.equal(await reasonFor(problem(402, 'billing_error')), 'no-credit');
  assert.equal(await reasonFor(problem(404, 'not_found_error')), 'no-model');
  assert.equal(await reasonFor(problem(429, 'rate_limit_error')), 'too-often');
  assert.equal(await reasonFor(problem(429, 'rate_limit_error', { error_code: 'enforced_spend_limit_reached' })), 'no-credit');
  assert.equal(await reasonFor(problem(529, 'overloaded_error')), 'busy');
  assert.deepEqual(await reasonFor(problem(400, 'invalid_request_error')), ['other', 'Something about invalid_request_error']);
});

test('An error in the middle of a reply has a reason as well', async () => {
  const stream = 'event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n',
    answer = () => new Response(streamOf(stream), { headers: { 'content-type': 'text/event-stream' } });
  assert.equal(await reasonFor(answer), 'busy');
});

test('A service that cannot be reached is no broken reply', async () => {
  const control = new AbortController();
  assert.equal(await reasonFor(() => Promise.reject(new TypeError('Failed to fetch')), { signal: control.signal }), 'offline');
});

test('Whoever stops a reply gets no reason for it', async () => {
  const control = new AbortController(),
    endless = () => new Response(new ReadableStream({ start: () => setTimeout(() => control.abort(), 5) }));
  assert.equal(await reasonFor(endless, { signal: control.signal }), undefined);
});

test('Only models that can think as long as they need are listed', async () => {
  const model = (id, effort, adaptive) => ({
    type: 'model', id, display_name: 'Name of ' + id,
    capabilities: { effort: { supported: effort }, thinking: { supported: true, types: { adaptive: { supported: adaptive } } } },
  });
  const bare = { type: 'model', id: 'bare', display_name: 'x' },
    data = [model('new', true, true), model('old', false, false), model('odd', true, false), bare],
    network = createNetwork(() => json({ data, has_more: false, first_id: 'new', last_id: 'bare' })),
    models = await createClaude({ key: 'secret', fetch: network.fetch }).models();
  assert.deepEqual(models, [{ id: 'new', name: 'Name of new' }]);
  assert.match(network.requests[0].url, /^https:\/\/api\.anthropic\.com\/v1\/models\?limit=\d+$/);
});
