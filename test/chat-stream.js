// The answers of an AI service, as a browser gets them.
const encoder = new TextEncoder();

/** A stream in pieces of so many bytes, which cut letters and lines wherever they like. */
export function streamOf(text, size = 7) {
  const bytes = encoder.encode(text);
  return new ReadableStream({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
      controller.close();
    },
  });
}

const STREAM = { headers: { 'content-type': 'text/event-stream' } };

/** What services that talk like OpenAI answer. */
export function completion(texts, { end = 'stop', size, delta = (content) => ({ content }) } = {}) {
  const event = (choice) => `data: ${JSON.stringify({ choices: [{ index: 0, finish_reason: null, ...choice }] })}\n\n`,
    lines = [event({ delta: { role: 'assistant', content: '' } }), ...texts.map((text) => event({ delta: delta(text) }))];
  return new Response(streamOf([...lines, event({ delta: {}, finish_reason: end }), 'data: [DONE]\n\n'].join(''), size), STREAM);
}

/** An answer that goes on for as long as a test wants. */
export function openCompletion() {
  let controller;
  const body = new ReadableStream({ start: (made) => (controller = made) });
  return {
    response: new Response(body, STREAM),
    write: (content) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)),
  };
}

/** What Claude answers. */
export function message(texts, { end = 'end_turn', size, model = 'claude-opus-5-6' } = {}) {
  const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`,
    usage = { input_tokens: 20, output_tokens: 1 },
    start = { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage },
    thought = { type: 'thinking', thinking: '', signature: '' };
  const lines = [
    event('message_start', { message: start }),
    event('content_block_start', { index: 0, content_block: thought }),
    event('ping'),
    event('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'c2ln' } }),
    event('content_block_stop', { index: 0 }),
    ...(texts.length ? [event('content_block_start', { index: 1, content_block: { type: 'text', text: '' } })] : []),
    ...texts.map((text) => event('content_block_delta', { index: 1, delta: { type: 'text_delta', text } })),
    ...(texts.length ? [event('content_block_stop', { index: 1 })] : []),
    event('message_delta', { delta: { stop_reason: end, stop_sequence: null }, usage: { output_tokens: 9 } }),
    event('message_stop'),
  ];
  return new Response(streamOf(lines.join(''), size), STREAM);
}

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A network that remembers what was asked. `answer` gets the address and the body of each request. */
export function createNetwork(answer) {
  const requests = [];
  return {
    requests,
    async fetch(url, options = {}) {
      const request = {
        url: String(url), method: options.method ?? 'GET', headers: Object.fromEntries(new Headers(options.headers)),
        body: options.body && JSON.parse(options.body), options,
      };
      requests.push(request);
      options.signal?.throwIfAborted();
      return answer(request);
    },
  };
}
