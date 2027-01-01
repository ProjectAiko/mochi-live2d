// The AI services that a browser asks with the user's own key. They are the ones that the character talks with, see chat-services.js,
// and so are the keys: each of them goes from this page to the service that it belongs to, and nowhere else.
import { PAINTERS, drawWith } from './ai-web-drawing.js';
import { ChatError, asProblem } from './chat-problem.js';
import { SERVICES, connect } from './chat-services.js';

const ALL = ['claude', 'openai', 'gemini'];
// Settings need more thought than a talk. Whoever does not have this one begins with the same model as there.
const THOROUGH = ['gpt-6.3-astra'];
const HOW_TO_DRAW = 'the user has entered an API key for OpenAI or Gemini, in the list above this conversation';
// A large picture takes a few minutes, and a list of models a moment.
const LONGEST_MINUTES = 10;
const LOOK_MINUTES = 1;
const MINUTE = 60000;

/**
 * @param {{
 *   settings: Pick<ReturnType<typeof import('./chat-settings.js').createChatSettings>, 'keyOf'>,
 *   browser: Pick<typeof globalThis, 'fetch' | 'setTimeout' | 'clearTimeout' | 'AbortController'>,
 * }} page
 */
export function createWebAi({ settings, browser }) {
  const running = new Map(), fetch = (...request) => browser.fetch(...request);
  let seen = null;

  const keys = () => JSON.stringify(ALL.map(settings.keyOf));
  const open = (id) => connect(id, { key: settings.keyOf(id), fetch });

  /** What a service can do with its key. Asking for its models also shows whether the key is right. */
  async function about(id) {
    const { name, model } = SERVICES[id],
      known = { id, name, sees: true, draws: Object.hasOwn(PAINTERS, id), drawsWith: PAINTERS[id]?.model ?? '', models: [], usual: '', plan: null };
    if (!settings.keyOf(id)) return { ...known, state: 'no-key' };
    try {
      const found = await within(LOOK_MINUTES, (signal) => open(id).models({ signal })), all = [model, ...found].filter((one, i, list) => list.findIndex((other) => other.id === one.id) === i);
      return {
        ...known, state: 'ready', models: all.map((one) => ({ id: one.id, label: one.name })),
        usual: THOROUGH.find((wanted) => found.some((one) => one.id === wanted)) ?? model.id,
      };
    } catch (error) {
      const problem = error.kind ? error : asProblem(error);
      return { ...known, state: problem.reason === 'bad-key' ? 'bad-key' : 'error', problem };
    }
  }

  /** Does something that does not go on forever. */
  async function within(minutes, act, controller = new browser.AbortController()) {
    let isLate = false;
    const clock = browser.setTimeout(() => {
      isLate = true;
      controller.abort();
    }, minutes * MINUTE);
    try {
      return await act(controller.signal);
    } catch (error) {
      throw isLate ? Object.assign(Error('too-long'), { kind: 'too-long', detail: String(minutes) }) : error;
    } finally {
      browser.clearTimeout(clock);
    }
  }
  /** Does something that can be stopped by its number. */
  async function run(number, act) {
    const controller = new browser.AbortController();
    running.set(number, controller);
    try {
      return await within(LONGEST_MINUTES, act, controller);
    } finally {
      running.delete(number);
    }
  }

  return {
    howToDraw: HOW_TO_DRAW,
    hasKeys: true,
    /** Whether a key is another one than when the services were asked about themselves. */
    get isStale() { return seen !== keys(); },
    programs() {
      seen = keys();
      return Promise.all(ALL.map(about));
    },
    ask: ({ number, program, model, text, schema, picture }) => run(number, async (signal) => {
      let said = '';
      const end = await open(program).reply({
        model, schema, signal, messages: [{ role: 'user', text, picture }], onText: (more) => { said += more; },
      });
      if (end === 'refused') throw new ChatError('refused');
      if (end !== 'done') throw Error('ai.error.unreadable');
      return said;
    }),
    draw: ({ number, program, text, size, pictures }) => run(number, (signal) =>
      drawWith({ service: program, key: settings.keyOf(program), fetch, signal, order: { text, size, pictures } })),
    async stop(number) { running.get(number)?.abort(); },
  };
}
