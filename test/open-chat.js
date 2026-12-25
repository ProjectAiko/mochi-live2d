import { createNetwork, json, message } from './chat-stream.js';
import { openSpeech } from './open-speech.js';
import { until } from './until.js';

/** A key that is none. */
export const KEY = 'sk-ant-secret-0123456789';
// What a conversation needs of a browser.
const PARTS = {
  AbortController, FormData, Headers, ReadableStream, Request, Response, TextDecoder, TextEncoder, URLSearchParams,
};

const able = { effort: { supported: true }, thinking: { supported: true, types: { adaptive: { supported: true } } } };
/** The models of Claude. */
export const claudes = () =>
  json({
    data: [['claude-opus-5-6', 'Claude Opus 5.6'], ['claude-haiku-5-5', 'Claude Haiku 5.5']].map(([id, name]) => ({
      type: 'model', id, display_name: name, created_at: '2026-01-01T00:00:00Z', capabilities: able,
    })),
    has_more: false,
  });
/** The models of another service. */
export const list = (...ids) => json({ data: ids.map((id) => ({ id })) });
const isList = ({ url }) => new URL(url).pathname.endsWith('/models');

/** Somebody enters or chooses something. */
export const choose = (field, value) => {
  field.value = value;
  field.onchange();
};

/** The editor with an AI that a test answers for. `reply` gets each question. */
export async function openChat({ reply = () => message(['好。']), models = claudes, globals = {}, ...more } = {}) {
  const network = createNetwork((request) => (isList(request) ? models(request) : reply(request))),
    page = await openSpeech({ globals: { ...PARTS, fetch: network.fetch, ...globals }, ...more }),
    { e } = page;
  return {
    ...page,
    requests: network.requests,
    questions: () => network.requests.filter((request) => !isList(request)),
    log: () => e.chatLines.children.map(({ children: [name, said] }) => `${name.textContent}：${said.textContent}`),
    // Somebody turns the chat on, enters a key and waits until all of this is found to be right.
    async begin(key = KEY) {
      e.sayChat.onclick();
      if (key) choose(e.chatKey, key);
      await until(() => /可以聊天了/.test(e.chatMessage.textContent));
    },
    // Asks something and waits for the end of the answer.
    async ask(text) {
      page.type(text);
      await until(() => page.e.sayMessage.textContent !== '正在想怎麼回答…');
      await new Promise((resolve) => setTimeout(resolve, 5));
    },
  };
}
