import { EXPRESSIONS, NO_EXPRESSION } from './expressions.js';
import { findFace } from './faces.js';
import { MOVES } from './gestures.js';
import { DICT } from './i18n.js';

// A mark such as [happy] in a text says how it is acted. The names on the buttons of every language count, and these as well:
// what chat programs are used to write, and what people call the same thing.
const ALSO = {
  smile: 'relaxed relax calm gentle kind friendly 笑顔 にこにこ 笑容 溫柔 温柔',
  happy: 'joy joyful fun glad delighted cheerful love 喜び うれしい 楽しい 高興 高兴 快樂 快乐 喜悅 喜悦',
  closed: 'eyesclosed closedeyes 目を閉じる 閉上眼睛 闭上眼睛',
  wink: 'winking smirk playful teasing ウインク 調皮 调皮',
  shy: 'embarrassed embarrassment blush blushing 照れる 恥ずかしい 臉紅 脸红 不好意思',
  surprised: 'surprise shocked shock fear scared びっくり 驚く 吃驚 吃惊',
  genki: 'excited energetic motivated cheering 活力 有精神 加油',
  laugh: 'laughing laughter lol 笑 笑い 笑う 大笑い',
  angry: 'anger mad annoyed furious 怒る 憤怒 愤怒',
  sad: 'sadness sorrow crying cry 悲しい 悲しみ 難過 难过 傷心 伤心 悲傷 悲伤',
  tsun: 'pout pouting tsundere disgust ツンデレ 嘟嘴',
  sleepy: 'tired exhausted sleep bored 眠そう 疲れた 想睡 睏 困 累',
  [NO_EXPRESSION]: 'neutral normal default plain 普通 通常 真顔 無表情 无表情 平常 一般',
  nod: 'nodding うなずき 頷く',
  shake: 'headshake shaking 首振り',
  tilt: 'headtilt tilting 首かしげ',
  bow: 'bowing お辞儀 敬禮 敬礼',
  hop: 'jump jumping hopping ジャンプ 跳 跳躍 跳跃',
};

// A mark ends at its first bracket, so a name goes without its own.
const BRACKETS = /[[\]［］【】]/g;
const plain = (name) => name.replace(BRACKETS, '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');

/** What asks for something in a text, by the name that is on its button. */
export const markFor = (name) => `[${name.replace(BRACKETS, '').trim()}]`;

// Every known name with what it means.
function namesOf(ids, kind, meaning) {
  const written = (id) => [id, ...Object.values(DICT).map((text) => text[`${kind}.${id}`] ?? id), ...ALSO[id].split(' ')];
  return ids.flatMap((id) => written(id).map((name) => [plain(name), meaning(id)]));
}
const KNOWN = new Map([
  ...namesOf(MOVES, 'act', (act) => ({ act })),
  ...namesOf([...Object.keys(EXPRESSIONS), NO_EXPRESSION], 'expr', (face) => ({ face })),
]);

/**
 * Tells what the marks in a text mean.
 *
 * @param {() => { id: string, name: string, values: object }[]} [own] reads the faces that the character has itself
 * @returns {(name: string) => { face: string } | { act: string } | null} a face to put on, which is `none` to take the last one
 *   away, a movement, or null if the brackets are a part of the text
 */
export function createTagReader(own = () => []) {
  return function readTag(name) {
    const wanted = plain(name),
      face = wanted && own().find((item) => plain(item.name) === wanted);
    return face ? { face: face.id } : (KNOWN.get(wanted) ?? null);
  };
}
