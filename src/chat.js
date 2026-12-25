import { ChatError, asProblem } from './chat-problem.js';
import { createSentences } from './chat-sentences.js';
import { lengthOf } from './speech-lines.js';

// So many letters of a conversation go to the AI. Whoever pays for them should not have to pay for hours.
const MOST_HISTORY = 12000;
// A reply takes about two minutes at most, in tenths of a second.
const LONGEST_REPLY = 1200;
// An AI that says nothing for so long (ms) does not answer any more. One on an old computer needs a while for its first word.
const LONGEST_SILENCE = 120000;

// Services expect the two to take turns, with the user as the first one.
function turnsOf(messages) {
  const turns = [];
  for (const { role, text } of messages) {
    const last = turns.at(-1);
    if (role === last?.role) turns.splice(-1, 1, { role, text: `${last.text}\n${text}` });
    else if (last || role === 'user') turns.push({ role, text });
  }
  return turns;
}

/**
 * A conversation with an AI. The user can interrupt it at any time.
 *
 * @param {{
 *   ask: (question: {
 *     messages: { role: 'user' | 'assistant', text: string }[], signal: AbortSignal, onText: (text: string) => void,
 *   }) => Promise<'done' | 'cut' | 'refused'>,
 *   onChange: () => void,
 *   browser?: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>,
 * }} means
 */
export function createChat({ ask, onChange, browser = globalThis }) {
  let messages = [],
    // The first message that the AI still gets.
    first = 0,
    // The reply that is on its way.
    turn = null;

  // Nobody waits for the reply any more. Only `text` of it is kept.
  function close(text) {
    const { control, timer } = turn;
    turn = null;
    browser.clearTimeout(timer);
    if (text) messages = [...messages, { role: 'assistant', text }];
    control.abort();
    onChange();
  }
  const stop = () => turn && close(turn.text);

  // Services read a beginning that they know already for less, so it goes in large pieces.
  function forget() {
    const lengthFrom = (start) => messages.slice(start).reduce((sum, { text }) => sum + text.length, 0);
    if (lengthFrom(first) <= MOST_HISTORY) return;
    while (first < messages.length - 1 && (lengthFrom(first) > MOST_HISTORY / 2 || messages[first].role !== 'user')) first++;
  }

  // Asks the AI, unless it takes too long.
  function answer(mine, onText) {
    return new Promise((resolve, reject) => {
      const wait = () => {
        browser.clearTimeout(mine.timer);
        mine.timer = browser.setTimeout(() => reject(new ChatError('silent')), LONGEST_SILENCE);
      };
      wait();
      const hear = (more) => {
        if (mine !== turn) return;
        wait();
        // An AI that only thinks says nothing, but it is there.
        if (more) onText(more);
      };
      ask({ messages: turnsOf(messages.slice(first)), signal: mine.control.signal, onText: hear }).then(resolve, reject);
    });
  }

  /**
   * Asks something, and interrupts the last reply for it.
   *
   * @param {string} text
   * @param {(sentences: string) => void} say gets the reply as far as whole sentences of it are there
   * @returns {Promise<ChatError | null>} why there is no complete reply, or null if nothing went wrong. A question without any
   *   answer is no part of the conversation
   */
  async function send(text, say) {
    stop();
    const mine = { control: new AbortController(), text: '', said: '', timer: null },
      sentences = createSentences((some) => {
        mine.said += some;
        say(some);
      });
    turn = mine;
    messages = [...messages, { role: 'user', text }];
    forget();
    onChange();

    let problem = null,
      end = 'cut';
    try {
      end = await answer(mine, (more) => {
        mine.text += more;
        sentences.add(more);
        if (lengthOf(mine.text) <= LONGEST_REPLY) return onChange();
        if (!mine.said) sentences.finish();
        close(mine.said);
      });
    } catch (error) {
      problem = asProblem(error);
    }
    if (mine !== turn) return null;

    // Half a sentence is better than none, but not behind others.
    if (!problem && (end !== 'cut' || !mine.said)) sentences.finish();
    if (!mine.said) {
      messages = messages.slice(0, -1);
      problem ??= new ChatError(end === 'refused' ? 'refused' : 'empty');
    }
    close(mine.said);
    return problem;
  }

  return {
    /** @returns {{ role: 'user' | 'assistant', text: string }[]} with as much of the last reply as there is */
    get messages() {
      return turn?.text ? [...messages, { role: 'assistant', text: turn.text }] : messages;
    },
    /** Whether a reply is on its way. */
    get isBusy() {
      return !!turn;
    },
    /** Whether nothing of it is there yet. */
    get isWaiting() {
      return !!turn && !turn.text;
    },
    send,
    /** What is there of a reply stays. */
    stop,
    clear() {
      stop();
      messages = [];
      first = 0;
      onChange();
    },
  };
}
