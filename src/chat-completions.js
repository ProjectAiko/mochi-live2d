import { ChatError, reasonOf } from './chat-problem.js';

// Between these, some models write down what they think before they answer.
const THOUGHT = '<think>';
const THOUGHT_END = '</think>';

const ENDS = { length: 'cut', content_filter: 'refused' };
const LONGEST_DETAIL = 300;

const contentOf = ({ text, picture }) =>
  picture
    ? [{ type: 'image_url', image_url: { url: 'data:image/png;base64,' + picture } }, { type: 'text', text }]
    : text;
const formOf = (schema) => ({ response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } });

// The data of each event in a stream.
async function* eventsOf(body) {
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let rest = '';
  try {
    for (let isOver = false; !isOver; ) {
      const { done, value } = await reader.read();
      isOver = done;
      rest += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  } finally {
    // Whoever does not want the rest should not have to pay for it.
    reader.cancel().catch(() => {});
  }
}

// Passes on the answer, without a thought in front of it. A thought only shows that somebody is there.
function createAnswer(onText) {
  let isAnswer = false,
    start = '';
  return (more) => {
    if (isAnswer) return onText(more);
    start += more;
    const text = start.trimStart(),
      isThought = text.startsWith(THOUGHT),
      end = isThought ? text.indexOf(THOUGHT_END) : -1,
      isOpen = isThought ? end < 0 : THOUGHT.startsWith(text);
    if (isOpen) return onText('');
    // Blank lines follow a thought, and they may only come later.
    start = isThought ? text.slice(end + THOUGHT_END.length).trimStart() : text;
    if (!start) return onText('');
    isAnswer = true;
    onText(start);
  };
}

/** What a service means that talks about its problems like OpenAI does, or like Google. Its words never have the key in them. */
export function problemOf(status, body, key) {
  const { error = {} } = (Array.isArray(body) ? body[0] : body) ?? {},
    { message = typeof error === 'string' ? error : '', code } = error ?? {},
    said = String(message);
  if (code === 'insufficient_quota') return new ChatError('no-credit');
  if (status === 400 && /api key/i.test(said)) return new ChatError('bad-key');
  const reason = reasonOf(status);
  if (reason !== 'other') return new ChatError(reason);
  return new ChatError(reason, (key ? said.replaceAll(key, '…') : said).slice(0, LONGEST_DETAIL) || String(status));
}

/**
 * An AI service that talks like OpenAI does. Many do, and so do the programs that run a model on one's own computer.
 *
 * @param {{
 *   address: string, key?: string, fetch: typeof globalThis.fetch, isChat?: (id: string) => boolean,
 * }} service `isChat` tells which of its models can hold a conversation
 */
export function createCompletions({ address, key = '', fetch, isChat = () => true }) {
  const read = (text) => {
    try {
      return JSON.parse(text);
    } catch {
      throw new ChatError('no-service');
    }
  };

  // What breaks on the way is a problem of the connection, unless the user has stopped it.
  async function connected(signal, act) {
    try {
      return await act();
    } catch (error) {
      if (error instanceof ChatError || signal?.aborted) throw error;
      throw new ChatError('offline');
    }
  }

  async function request(path, { body, signal } = {}) {
    const response = await fetch(address + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(key && { authorization: `Bearer ${key}` }) },
      body: body && JSON.stringify(body),
      signal,
      // The key is for this address alone.
      redirect: 'error',
      credentials: 'omit',
    });
    // Every service can list its models.
    if (!body && [404, 405].includes(response.status)) throw new ChatError('no-service');
    if (!response.ok) throw problemOf(response.status, await response.json().catch(() => null), key);
    return response;
  }

  // A browser cannot read every refusal. OpenAI hides what is wrong with a key, but not from whoever asks for the models.
  async function askFor(body, signal) {
    try {
      return await request('/chat/completions', { body, signal });
    } catch (error) {
      if (error instanceof ChatError || signal?.aborted) throw error;
      await request('/models', { signal });
      throw new ChatError('no-answer');
    }
  }

  async function listen(response, onText) {
    const answer = createAnswer(onText);
    let end = 'done',
      isRefusal = false;
    for await (const event of eventsOf(response.body)) {
      if (event === '[DONE]') break;
      const data = read(event),
        choice = data?.choices?.[0];
      if (data?.error) throw problemOf(0, data, key);
      answer(choice?.delta?.content || '');
      isRefusal ||= !!choice?.delta?.refusal;
      end = ENDS[choice?.finish_reason] ?? end;
    }
    return isRefusal ? 'refused' : end;
  }

  return {
    /** @returns {Promise<{ id: string, name: string }[]>} the newest one first, if the service tells */
    models: ({ signal } = {}) =>
      connected(signal, async () => {
        const { data } = read(await (await request('/models', { signal })).text()) ?? {};
        if (!Array.isArray(data)) throw new ChatError('no-service');
        return data
          .filter(({ id }) => typeof id === 'string')
          .map(({ id, created = 0 }) => ({ id: id.replace(/^models\//, ''), created }))
          .filter(({ id }) => isChat(id))
          .sort((a, b) => b.created - a.created)
          .map(({ id }) => ({ id, name: id }));
      }),
    /**
     * @param {{
     *   model: string, system?: string, messages: { role: 'user' | 'assistant', text: string, picture?: string | null }[],
     *   schema?: object, signal?: AbortSignal, onText: (text: string) => void,
     * }} question `picture` is a PNG file in Base64, and `schema` the form that the answer has to have. `onText` gets the next
     *   piece, or an empty one as long as the AI only thinks
     * @returns {Promise<'done' | 'cut' | 'refused' | 'broken'>} whether the reply is complete
     */
    reply: ({ model, system, messages, schema, signal, onText }) =>
      connected(signal, async () => {
        const said = messages.map((message) => ({ role: message.role, content: contentOf(message) })),
          before = system ? [{ role: 'system', content: system }] : [],
          body = { model, stream: true, messages: [...before, ...said], ...(schema && formOf(schema)) };
        return listen(await askFor(body, signal), onText);
      }),
  };
}
