// Smileys are only there for the eyes. A voice leaves them out, but they tell what whoever writes them feels. Next to the names
// of expressions, some of them stand for a movement: `bow`, `nod` and `tilt`, and `flushed` is a red face that may be shy or
// surprised.

const PICTURES = {
  happy: '🥹😀😃😄😁😊☺😇🥰😍🤩😘😋🥳🤗🎉🎊🙌👏💕💖💗💓💞💘💝❤♥♡🧡💛💚💙💜😻✌',
  smile: '🙂😌👋',
  laugh: '😂🤣😆😹💀☠',
  wink: '😉😜😝😛🤪😏🤫',
  shy: '🙈🫣',
  flushed: '😳',
  surprised: '😲😮😯😱🤯😨😧😦🙀',
  sad: '🥲😢😭😿😞😔😟🙁☹😥😓💔😩😫😣😖😰🥺',
  angry: '😠😡🤬💢👿😾',
  tsun: '😤🙄😒😑',
  sleepy: '😴😪🥱💤🛌',
  genki: '💪🔥✊👊🚀📣',
  bow: '🙇🙏',
  nod: '👍👌🆗',
  tilt: '🤔🧐',
};
const FEELING_OF = new Map(Object.entries(PICTURES).flatMap(([name, signs]) => [...signs].map((sign) => [sign, name])));
const PICTURE =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}♪♫♬♩♡☆★✧✦\u200d\ufe0e\ufe0f\u20e3]+/gu;

// A face between brackets, together with its arms. A letter of the word next to it is none.
const FACE = /(?:[ヽヾ\\٩╰┗└Σ<]|\b[mov])?\(([^()]{1,14})\)(?:[ﾉノ/۶╯┛┘︵┻━]+(?!\p{L})|[mov>](?![A-Za-z])|z{2,})?/giu;
// What eyes and mouths are made of in a face such as (^_^), which has two real letters at most.
const FACIAL = /[\^_´`ωДд∀▽∇≧≦ﾟ゜°￣•◕◡‿﹏╥]|>.*</gu;
const UNIT = /^(?:°[CF]|[℃℉%‰\p{Sc}])$/u;
// Some people write a word instead.
const REMARKS = {
  laugh: /^(?:笑+|爆笑|大笑|草|lol|w+)$/i,
  smile: /^(?:苦笑|汗)$/,
  wink: /^偷笑$/,
  sad: /^(?:泣|涙|淚|泪|哭)$/,
  angry: /^怒$/,
  shy: /^(?:照れ?|害羞|羞)$/,
  surprised: /^[驚惊]$/,
};
// The first one that fits counts.
const FACES = Object.entries({
  bow: /^[m<]\([_. -]+\)[m>]$/,
  sleepy: /z{2}|˘.?ω?.?˘/i,
  angry: /[╬#凸╯┻]|`[^´ω]{1,3}´/,
  genki: /`.?ω.?´/,
  shy: /\/{2}|[〃⁄]|\/ω\\|[ノﾉ]ω[ノﾉ]/,
  sad: /T.?T|;.*;|[╥ಥ]|Q.?Q|´(?!ω`)[^`∀▽∇艸]*`/,
  laugh: /艸/,
  smile: /\^.{0,2}\^[;']|;.{0,2}\^/,
  wink: /\^_?[-~](?!\^)|(?:^|[^^])[-~]_?\^|[・^]ω?<|[>ゝ]ω?[・^]/,
  happy: /[∀▽∇◡‿ᗜ≧◕]|\^.{0,3}\^|>[ωw]<|´ω`/,
  surprised: /[°゜ﾟ゚Oo0].?[Дд□ロo_.口].?[°゜ﾟ゚Oo0]|Σ/,
  tilt: /\?/,
  tsun: /[-=¬￣ー][_.へ]?[-=¬￣ー]/,
});

// What stands in front of a match may tell that it is something else. Not every browser has patterns that look behind, so these
// are for the text in front, which ends there.
const TOUCHED = /[A-Za-z0-9.:;=<>^]$/;
// QQ is a chat program as well, TT a car or a key, and XD draws pages. A clause that is over does not end like this.
const NAMED = new RegExp(
  '(?:[我你妳您他她家們们誰谁]的|(?:^|[^參参增更])加(?:入|[我你妳您他她])?|(?:^|[^沒没無无有好不能])用|(?:^|[^不])在\\s+|' +
    '透[過过]|(?:^|[^沒没不未有])通[過过]|登[入錄录陸陆]|打[開开]|下[載载]|安[裝装]|[和跟或與与及「『《〈“]|騰訊|腾讯)\\s*$|' +
    '\\b(?:my|your|his|our|their|the|an?|with|via|press|hit|use|using|adobe|audi|tencent)\\s+$',
  'iu',
);
const ONLINE =
  /(?:聊|下[個个]|(?:^|[^被挨])打|(?:^|[^早晚路身馬马世以臉脸手頭头])上)\s*$|\b(?:on|at|get|download|install|open)\s+$/iu;
// 233 is laughter behind something funny. Anywhere else it is a number, and so it is behind what somebody has paid or won.
const COUNTED = /(?:[花買买用賺赚付給给收賣卖跑得考拿打刷]了|[^哈笑死了啊啦吧呢嘛哦喔呀的!\s])\s*$/;
const NOT_LAUGHING = new RegExp(`^\\s*$|${COUNTED.source}`);

// Faces without brackets are made of signs, or of letters that would be read one by one. No word goes on behind one.
const alone = (source, end = '(?![\\p{L}\\p{N}])') => new RegExp(`(?:${source})${end}`, 'gu');
const word = (source, end = '(?![A-Za-z0-9])') => alone(`\\b(?:${source})`, end);
const NOT_A_PROGRAM =
  '(?=$|[\\s\\p{P}\\p{S}])(?!\\s*(?:[:：=嗎吗群號号帳账]|音[樂乐]|空[間间]|[郵邮]箱|[A-Z][a-z]|music|mail))';
const LAUGHTER_ENDS = '(?=\\s*(?:$|[哈笑!?~。….,)」』](?!\\s*\\d)))';
const BARE = [
  ['angry', alone('>:-?\\(')],
  ['shy', alone('>/{2,}<')],
  ['sad', alone(":'-?\\(|[:：=]-?\\(|;_?;|T[_.]T")],
  ['sad', word('QQ', NOT_A_PROGRAM), NAMED, ONLINE],
  ['sad', word('TT', NOT_A_PROGRAM), NAMED],
  ['sad', word('Q[Aaωw_]Q|TAT|orz|OTZ')],
  ['wink', alone(';-?[)D]|[:;]-?P')],
  ['happy', alone('[:=]-?D|<3+')],
  ['smile', alone('[:：=]-?[)\\]]|\\^[_o]?\\^;')],
  ['happy', alone('\\^[_oω.-]?\\^')],
  ['surprised', alone('[:=]-?[Oo]|[Oo0]_[Oo0]')],
  ['tsun', alone('-[_.]+-')],
  ['laugh', word('[Xx]D+'), NAMED],
  ['laugh', word('w{2,}|h{3,}', '(?![A-Za-z0-9]|\\.\\w)')],
  ['laugh', word('23{3,}', LAUGHTER_ENDS), COUNTED],
  ['laugh', word('233', LAUGHTER_ENDS), NOT_LAUGHING],
  ['sleepy', word('z{3,}|Z{3,}')],
];
// A single w is one of the keys to move with, unless somebody speaks Japanese.
const KANA = /[ぁ-ゖァ-ヺ]/;
const LAUGH = /w(?=$|[\s\p{P}])/gu;
const NOT_JAPANESE = /(?:^|[^ぁ-ゖァ-ヺー!?\p{Script=Han}])$/u;
// No sign says more than this about what is behind it.
const NEAR = 16;

// Turns wide letters and signs into the usual ones. The text keeps its length. A letter behind a wide colon is no face, but the
// answer to something.
const narrow = (text) => text.replace(/[！-９；＜＞-～]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0xfee0));
const nameOf = (names, text) => Object.keys(names).find((name) => names[name].test(text));

function isFace(inside) {
  if (UNIT.test(inside)) return false;
  const rest = inside.replace(FACIAL, '');
  return (
    !/[\p{L}\p{N}]/u.test(inside) ||
    !!nameOf(REMARKS, inside) ||
    (rest !== inside && !/\d|\p{L}.*\p{L}.*\p{L}/u.test(rest))
  );
}
const feelingOfFace = (face, inside) => nameOf(REMARKS, inside) ?? FACES.find(([, sign]) => sign.test(face))?.[0];

// Finds every smiley. Each step hides what it has found from the next ones.
function smileysIn(text) {
  const found = [];
  let rest = narrow(text);
  const take = (pattern, read, ...others) => {
    rest = rest.replace(pattern, (all, ...details) => {
      const at = details.findLast((detail) => typeof detail === 'number'),
        before = rest.slice(Math.max(0, at - NEAR), at),
        feelings = others.some((other) => other.test(before)) ? null : read(all, details[0]);
      if (!feelings) return all;
      found.push({ at, length: all.length, feelings });
      return ' '.repeat(all.length);
    });
  };
  take(FACE, (face, inside) => (isFace(inside) ? [feelingOfFace(face, inside)] : null));
  take(PICTURE, (signs) => [...signs].map((sign) => FEELING_OF.get(sign)));
  for (const [name, pattern, ...others] of BARE) take(pattern, () => [name], TOUCHED, ...others);
  if (KANA.test(rest)) take(LAUGH, () => ['laugh'], NOT_JAPANESE);
  return found.sort((a, b) => a.at - b.at);
}

/** The text without the faces and pictures in it. */
export function withoutSmileys(text) {
  let kept = '',
    from = 0;
  for (const { at, length } of smileysIn(text)) {
    kept += text.slice(from, at);
    from = at + length;
  }
  return kept + text.slice(from);
}

/** What the faces and pictures in a text show, in their order. */
export const feelingsOf = (text) => smileysIn(text).flatMap(({ feelings }) => feelings.filter(Boolean));
