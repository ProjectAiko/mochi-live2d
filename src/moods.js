import { FEELINGS, MOVEMENTS, STATES } from './mood-cues.js';
import { patternFor } from './patterns.js';
import { feelingsOf, withoutSmileys } from './smileys.js';

const KANA = /[ぁ-ゖァ-ヺｦ-ﾝ]/;
const HAN = /\p{Script=Han}/u;
const LATIN = /[a-z]{2}/i;

// A word that is enough, one that needs another hint, and what the tone of a line adds to either.
const STRONG = 1;
const WEAK = 0.6;
const TONE = 0.3;
const ENOUGH = 0.85;
const SMILEY = 1.2;
// There are tears of joy, a huff may be anger as well, and a surprise makes red cheeks too. A word counts more than these.
const VAGUE = { sad: 0.88, tsun: 0.88, flushed: 0.88 };
const MEANING = { flushed: 'shy' };
// The part in front of a "but" counts less.
const EARLIER = 0.7;
// The first one wins if two are as strong.
const ORDER = ['laugh', 'angry', 'happy', 'surprised', 'sad', 'shy', 'sleepy', 'tsun', 'wink', 'genki', 'smile'];
const ANSWERS = ['nod', 'bow', 'tilt'];
// A line that somebody hears is far shorter. How one ends says the most.
const LONGEST = 500;

const TONES = [
  { sign: /!/, feelings: ['happy', 'genki', 'laugh', 'surprised', 'angry'] },
  { sign: /\.{2,}\s*$/, feelings: ['sad', 'sleepy', 'shy'] },
];
const LOUD_QUESTION = /!\?|\?!/;

// What stands around a word and turns it round or only names it, or tells that it is the state of somebody else, or none yet.
const AROUND = {
  ja: {
    but: patternFor('けれども|けれど|けど|でも|しかし|(?<=[いただ])のに|ですが', 'u'),
    denied: {
      behind:
        /^(?!しかな)(?:[くいかっんてではもたりしるに]|わけ|じゃ|こと|なん[かて])*(?:な(?:い(?!と)|く(?!ちゃ)|かった|さそ)|ません)|^[^、。!?]{0,3}(?:という|状態|ぼたん|もーど|まーく|すたんぷ|えもーと|げーじ|あいこん)/u,
    },
    theirs: {
      before:
        /(?:彼|彼女|あの(?:人|子)|隣の人|主人公|お?母さん|お?父さん|先生|友達|弟|妹|兄|姉|先輩|後輩|上司|同僚|お客さん|店員さん|猫|犬|誰か|相手|敵|他の(?:人|子)[^、。!?]{0,3})(?:は|が|も|って|、)[^、。!?]{0,10}$/u,
      behind: /^[らば]|^[^、。!?]{0,5}(?:たら|れば|場合|時は|ときは)|^し?[いんっ]?[てで]い?た|^そう(?!です)|^がって|^みたい/u,
    },
    asks: /(?:\?!*|か。?)\s*$/u,
  },
  zh: {
    but: /但是|但|可是|不[過过]|[結结]果|然而/u,
    denied: {
      before: /(?:不|[沒没]|[別别]|[無无]|未|非)(?:[是有會会要太很夠够再用覺觉得感到這这那麼么怎需想能法受]|[讓让令使][你妳您他她]?){0,3}$/u,
      behind: /^[^,。!?]{0,3}(?:字|表情|[貼贴][圖图]|按[鈕钮]|模式|[狀状][態态]|[圖图]示)/u,
    },
    theirs: {
      before:
        /(?:(?:^|[^其])[他她它牠]|老師|老师|[媽妈]{1,2}|爸爸|哥哥|弟弟|姐姐|姊姊|妹妹|[表堂][哥弟姐姊妹]|爺爺|爷爷|奶奶|阿姨|叔叔|主角|角色|對方|对方|有人|朋友|同事|[鄰邻]居|老[闆板]|客人|店[員员]|[隊队]友|小孩|孩子|敵人|敌人|[貓猫]咪?|小狗)們?们?[^,。!?]{0,5}$|(?:要是|如果|假如|若是|[萬万]一|差)[^,。!?]{0,8}$/u,
      behind: /^[^,。!?]{0,4}的[話话時时]/u,
    },
    asks: /(?:\?!*|[嗎吗]\??)\s*$/u,
  },
  en: {
    but: /\b(?:but|however|though|although)\b/u,
    denied: {
      before: /(?:\bnot|n't(?! (?:it|this|that|he|she|they)\b)|\bnever|\bno|\bnobody|\bwithout|\bnothing|\bstop)(?:\s+[a-z']+){0,3}\s+$/u,
    },
    theirs: {
      before:
        /\b(?:he|she|they|his|her|their|people|somebody|someone|the (?!song)[a-z]+|my (?:mom|mum|dad|parent|friend|neighbou?r|roommate|teacher|coworker|boss|sister|brother|kid|son|daughter|wife|husband|cat|dog)s?)(?:'s|'re)?(?:\s+[a-z']+){0,3}\s+$|\b(?:if|unless)(?:\s+[a-z']+){1,4}\s+$/u,
    },
    asks: /\?!*\s*$/u,
  },
};

const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);
const fold = (text) => text.replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));
// Capital letters in the middle of a sentence are a name, unless they wish something.
const NAME = /([a-z,] )(?!(?:Happy|Merry|Good|Thank)\b)[A-Z][a-z']+(?: [A-Z][a-z']+)+/g;
const plain = (text) =>
  text.normalize('NFKC').replace(/[’‘]/g, "'").replace(NAME, '$1 ').toLowerCase().replace(/[〜∼]/g, '~');
// A title or the words of somebody else say nothing about whoever reads them, unless there is nothing else.
const QUOTED = /[「『《〈“"][^「『《〈“”"」』》〉]{1,30}[」』》〉”"]/g;
function unquoted(text) {
  const rest = text.replace(QUOTED, ' ');
  return hasWords(rest) ? rest : text;
}

// Two languages share their characters, so a line without kana may be in either one if the voice is Japanese.
function languagesOf(text, voice) {
  const languages = [];
  if (KANA.test(text) || (HAN.test(text) && voice.startsWith('ja'))) languages.push('ja');
  if (HAN.test(text) && !KANA.test(text)) languages.push('zh');
  if (LATIN.test(text)) languages.push('en');
  return languages;
}

// Counts the words of a list that say how whoever speaks feels.
function count(clause, list, language) {
  const { denied, theirs, asks } = AROUND[language],
    isAsked = asks.test(clause);
  return [...clause.matchAll(list)].filter(({ 0: word, index }) => {
    const before = clause.slice(Math.max(0, index - 40), index),
      behind = clause.slice(index + word.length, index + word.length + 12),
      isIn = (around) => around.before?.test(before) || around.behind?.test(behind);
    return !isIn(denied) && !(STATES[language].test(word) && (isAsked || isIn(theirs)));
  }).length;
}

// How strongly a part of a line shows each feeling.
function weigh(clause, language) {
  const weights = Object.entries(FEELINGS[language]).map(([name, [strong, weak]]) => [
    name,
    Math.min(count(clause, strong, language), 2) * STRONG + Math.min(count(clause, weak, language), 2) * WEAK,
  ]);
  return Object.fromEntries(weights.filter(([, weight]) => weight));
}

const add = (sums, weights, share = 1) => {
  const names = new Set([...Object.keys(sums), ...Object.keys(weights)]);
  return Object.fromEntries([...names].map((name) => [name, (sums[name] ?? 0) + (weights[name] ?? 0) * share]));
};

// What comes last counts, and what was said in front of a "but" only if there is nothing else. Some sentences end with one.
function readWords(text, language) {
  const [last, ...earlier] = text.split(AROUND[language].but).filter(hasWords).reverse(),
    weights = weigh(last ?? '', language);
  if (Object.keys(weights).length) return weights;
  return earlier.reduce((sums, clause) => add(sums, weigh(clause, language), EARLIER), {});
}

function readSmileys(feelings) {
  const weights = [...new Set(feelings)].map((name) => [MEANING[name] ?? name, VAGUE[name] ?? SMILEY]);
  return Object.fromEntries(weights.filter(([name]) => ORDER.includes(name)));
}

function strongest(weights, text) {
  const stressed = TONES.filter(({ sign }) => sign.test(text)).flatMap(({ feelings }) => feelings),
    all = LOUD_QUESTION.test(text) ? add(weights, { surprised: WEAK }) : weights;
  const [name, weight] = ORDER.filter((feeling) => all[feeling])
    .map((feeling) => [feeling, all[feeling] + (stressed.includes(feeling) ? TONE : 0)])
    .reduce((best, next) => (next[1] > best[1] ? next : best), [null, 0]);
  if (weight >= ENOUGH) return name;
  // Something nice deserves a smile at least.
  return weights.happy >= WEAK ? 'smile' : null;
}

function movementOf(text, languages, feelings) {
  for (const language of languages) {
    const words = language === 'ja' ? fold(text) : text,
      found = Object.entries(MOVEMENTS[language]).find(([, pattern]) => pattern.test(words));
    if (found) return found[0];
  }
  return feelings.find((name) => ANSWERS.includes(name)) ?? null;
}

/**
 * Tells how a line is acted, going by its words and smileys. A line that is not clear gets nothing, because a wrong face is
 * worse than none.
 *
 * @param {string} line
 * @param {string} [voice] the language of the voice that says it
 * @returns {{ face: string | null, act: string | null }} the name of an expression, and `nod`, `shake`, `tilt` or `bow`
 */
export function moodOf(line, voice = '') {
  const heard = line.slice(-LONGEST),
    feelings = feelingsOf(heard),
    text = plain(withoutSmileys(heard)).trim(),
    words = unquoted(text).trim(),
    languages = languagesOf(text, voice);
  const weights = languages.reduce(
    (sums, language) => add(sums, readWords(language === 'ja' ? fold(words) : words, language)),
    readSmileys(feelings),
  );
  return { face: strongest(weights, text), act: movementOf(words, languages, feelings) };
}
