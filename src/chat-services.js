import { createClaude } from './chat-claude.js';
import { createCompletions } from './chat-completions.js';
import { ChatError } from './chat-problem.js';

// OpenAI and Google list everything they have, such as models that draw or listen.
const isGpt = (id) =>
  /^(?:gpt-|chat|o\d)/.test(id) && !/audio|codex|embedding|image|instruct|moderation|realtime|search|transcribe|tts/.test(id);
const isGemini = (id) => /^gem(?:ini|ma)-/.test(id) && !/audio|computer|embedding|image|live|robotics|tts/.test(id);

/**
 * Where an AI can be, with the page that gives out its keys and the model that it begins with. `own` is a program on the user's
 * own computer, or any other service that talks like OpenAI does.
 */
export const SERVICES = {
  claude: {
    name: 'Claude',
    keyPage: 'https://platform.claude.com/settings/keys',
    model: { id: 'claude-opus-5-6', name: 'Claude Opus 5.6' },
    open: createClaude,
  },
  openai: {
    name: 'OpenAI',
    keyPage: 'https://platform.openai.com/api-keys',
    model: { id: 'chat-latest', name: 'chat-latest' },
    open: (how) => createCompletions({ ...how, address: 'https://api.openai.com/v1', isChat: isGpt }),
  },
  gemini: {
    name: 'Gemini',
    keyPage: 'https://aistudio.google.com/apikey',
    model: { id: 'gemini-flash-latest', name: 'gemini-flash-latest' },
    open: (how) =>
      createCompletions({ ...how, address: 'https://generativelanguage.googleapis.com/v1beta/openai', isChat: isGemini }),
  },
  own: { open: createCompletions },
};

/** What Ollama listens to. */
export const OLLAMA = 'http://localhost:11434/v1';

// A header holds nothing else, and no service has longer keys.
const KEY = /^[\x21-\x7e]{1,1000}$/;
export const isKey = (key) => KEY.test(key);

/**
 * @param {keyof typeof SERVICES} id
 * @param {{ key?: string, address?: string | null, fetch: typeof globalThis.fetch }} how `address` is that of one's own service
 * @returns {ReturnType<typeof createCompletions>}
 */
export function connect(id, { key = '', address, fetch }) {
  const { keyPage, open } = SERVICES[id];
  if (keyPage && !key) throw new ChatError('no-key');
  if (key && !isKey(key)) throw new ChatError('bad-key');
  if (!keyPage && !address) throw new ChatError('bad-address');
  return open({ key, address, fetch });
}

const NEARBY = [
  /^(?:.+\.)?localhost$|^[^.:]+$|\.local$|^\[::1\]$/,
  /^(?:127|10)(?:\.\d+){3}$|^192\.168(?:\.\d+){2}$|^172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}$/,
];
// People copy more of an address than its beginning.
const ENDING = /(?:\/chat\/completions|\/models)?\/*$/;

/**
 * The address of a service, as somebody has typed it. What is not at home is always asked in secret, because a key goes there.
 *
 * @param {string} typed
 * @returns {string | null} null if this is no address
 */
export function readAddress(typed) {
  const text = typed.trim(),
    [, scheme = '', rest] = /^(?:([a-z][a-z\d+.-]*):\/\/)?([^]*)$/i.exec(text);
  if (!rest || /\s/.test(rest) || !['', 'http', 'https'].includes(scheme.toLowerCase())) return null;
  let url;
  try {
    url = new URL(`${scheme || 'http'}://${rest}`);
  } catch {
    return null;
  }
  // With a mistake in the beginning, that would be the name of a computer.
  if (/^https?$/.test(url.hostname) || url.username || url.password) return null;
  const isNearby = NEARBY.some((pattern) => pattern.test(url.hostname));
  if (!isNearby) url.protocol = 'https:';
  return url.origin + (url.pathname.replace(ENDING, '') || '/v1');
}
