import { BaseAnthropic } from '@anthropic-ai/sdk/client';
import { APIConnectionError, APIError, APIUserAbortError } from '@anthropic-ai/sdk/error';
import { Messages } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { Models } from '@anthropic-ai/sdk/resources/models';
import { ChatError, reasonOf } from './chat-problem.js';

// Room for a thought and a short reply.
const MOST_TOKENS = 4000;
// An answer with a form is for the settings of a character, and needs more of both.
const MOST_FOR_A_FORM = 16000;
const MOST_MODELS = 100;
// These may decline harmless questions by mistake. Another model answers then, if it is allowed to.
const TAKEN_OVER = /^claude-(?:fable-5-[12]|opus-5(?:-[56])?|sonnet-5-[56])$/;
const TAKE_OVER = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

const ENDS = { max_tokens: 'cut', refusal: 'refused', schema_enforcement_failed: 'broken' };
const TYPES = { overloaded_error: 'busy', api_error: 'busy', billing_error: 'no-credit' };
const NO_CREDIT = 'enforced_spend_limit_reached';

function problemOf(error) {
  if (error instanceof APIUserAbortError || !(error instanceof APIError)) return error;
  if (error instanceof APIConnectionError) return new ChatError('offline');
  if (error.errorCode === NO_CREDIT) return new ChatError('no-credit');
  const reason = TYPES[error.type] ?? reasonOf(error.status);
  return new ChatError(reason, reason === 'other' ? (error.apiMessage ?? String(error.status)) : '');
}
const explained = (promise) => promise.catch((error) => Promise.reject(problemOf(error)));

const contentOf = ({ text, picture }) =>
  picture
    ? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: picture } }, { type: 'text', text }]
    : text;
// Nobody likes to wait for an answer in a conversation, and reading the same beginning again costs less.
const inTalk = { max_tokens: MOST_TOKENS, output_config: { effort: 'low' }, cache_control: { type: 'ephemeral' } };
const inForm = (schema) => ({
  max_tokens: MOST_FOR_A_FORM,
  output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
});

const canThink = ({ capabilities }) => capabilities?.effort?.supported && capabilities.thinking?.types?.adaptive?.supported;

/**
 * Claude, through the program that its makers offer for this. Only the parts that a conversation needs are in the page.
 *
 * @param {{ key: string, fetch: typeof globalThis.fetch }} service
 * @returns the same as `createCompletions`
 */
export function createClaude({ key, fetch }) {
  const client = new BaseAnthropic({
      apiKey: key,
      fetch,
      // The key belongs to the user of the page, who has entered it.
      dangerouslyAllowBrowser: true,
      fetchOptions: { redirect: 'error', credentials: 'omit' },
      logLevel: 'off',
    }),
    messages = new Messages(client),
    models = new Models(client);

  async function reply({ model, system, messages: said, schema, signal, onText }) {
    const question = {
      model,
      ...(system && { system }),
      messages: said.map((message) => ({ role: message.role, content: contentOf(message) })),
      ...(schema ? inForm(schema) : inTalk),
      ...(TAKEN_OVER.test(model) && TAKE_OVER),
    };
    const stream = messages.stream(question, { signal }).on('text', onText),
      { stop_reason: end } = await stream.finalMessage();
    return ENDS[end] ?? 'done';
  }

  async function list({ signal } = {}) {
    const { data } = await models.list({ limit: MOST_MODELS }, { signal });
    return data.filter(canThink).map(({ id, display_name: name }) => ({ id, name }));
  }
  return { models: (options) => explained(list(options)), reply: (question) => explained(reply(question)) };
}
