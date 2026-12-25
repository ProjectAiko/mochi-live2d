import { markFor } from './speech-tags.js';

const LONGEST_NAME = 100;
const MOST_FACES = 30;

// The names that an AI understands best. Nobody talks with closed eyes, so that face is missing.
const FACES = [
  'smile', 'happy', 'laugh', 'energetic', 'shy', 'surprised', 'sad', 'angry', 'pout', 'sleepy', 'wink', 'neutral',
];
const MOVES = { nod: 'yes', shake: 'no', tilt: 'wondering', bow: 'thanks, sorry', hop: 'great joy' };

const EXAMPLES = {
  ja: '[happy] こんにちは！[tilt] 今日は何を話そうか？',
  'zh-TW': '[happy] 你來了！[tilt] 今天想聊什麼？',
  zh: '[happy] 你来了！[tilt] 今天想聊什么？',
  en: '[happy] Hi there! [tilt] What shall we talk about?',
};
const exampleFor = (lang) => EXAMPLES[lang] ?? EXAMPLES[lang.split('-')[0]] ?? EXAMPLES.en;

const LANGUAGES = {
  'zh-TW': 'Traditional Chinese, as people in Taiwan speak it',
  'zh-CN': 'Simplified Chinese',
  'zh-HK': 'Cantonese, written the way people in Hong Kong speak it',
};
const ANY_LANGUAGE = 'the language that the other person uses';

function languageOf(lang) {
  try {
    return LANGUAGES[lang] ?? new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(lang) ?? ANY_LANGUAGE;
  } catch {
    return ANY_LANGUAGE;
  }
}

/**
 * What an AI has to know to talk as a character: who that is, and that a voice, a face and a body act out what it writes.
 *
 * @param {{ name: string, persona: string, lang: string, own?: { name: string }[], today?: Date }} character `lang` is the
 *   language of its voice, and `own` are the faces that it has itself
 */
export function promptFor({ name: written, persona, lang, own = [], today = new Date() }) {
  // A name can come from a file of somebody else, and it is one line at most.
  const name = written.replace(/\s+/g, ' ').trim().slice(0, LONGEST_NAME),
    faces = [...FACES, ...own.slice(0, MOST_FACES).map((face) => face.name)].map(markFor).join(' '),
    moves = Object.entries(MOVES).map(([move, meaning]) => `${markFor(move)} (${meaning})`).join(' '),
    about = persona.trim() || `${name} is cheerful, kind and a little playful.`;
  return `You are ${name}, a character on the screen of the person you talk to. Talk with them the way ${name} would.

<character>
${about}
</character>

A voice reads out what you write, while your face and body act it.
- Write only what ${name} says aloud. No Markdown, lists, emoji or links, and no descriptions of what you do.
- Talk like in a real conversation: one to three short sentences. Say more only when they ask for it, such as for a story.
- Always answer in ${languageOf(lang)}. The voice cannot read anything else.
- Put a face in front of a sentence when the mood changes. It stays until the next one: ${faces}
- Sometimes put a movement in front of a sentence, at most one in each reply: ${moves}
- Use square brackets for nothing else.

Example: ${exampleFor(lang)}

Today is ${today.toLocaleDateString('en-US', { dateStyle: 'full' })}.`;
}
