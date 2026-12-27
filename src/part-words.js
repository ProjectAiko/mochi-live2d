// Words of three languages in the names of layers, and the part of a character that each one means.

// Older versions of Safari cannot look behind, so a word begins with whatever stands in front of it.
const either = (english, others) => new RegExp(`(?:^|[^a-z])(?:${english})(?![a-z])${others ? `|${others}` : ''}`);

const EYE = '(?:eyes?|目|眼睛?)',
  HAIR = '(?:hair|髪|髮|发|毛束)',
  SHUT = '(?:closed?|shut|blink(?:ing)?|とじ|閉じ?た?|闭|閉)';

// The first rule that fits decides, so "eyebrow" comes before "eye" and the sock (靴下) before the shoe (靴).
// A rule that is weak gives way to the groups that a layer lies in: a ribbon may be in the hair or on the chest.
const RULES = [
  ['flower', either('eye ?wear|glasses|goggles|monocle|eye ?patch|(?:head|ear) ?phones?|head ?set',
    '耳机|耳機|ヘッドホン|ヘッドフォン|イヤホン|眼鏡|眼镜|メガネ|めがね|眼帯|眼罩')],
  [null, either(
    'back ?ground|bg|backdrop|sketch|rough|draft|guide|watermark|signature|objects?|props?|weapons?|e+f+e?cts?|' +
    '(?:smart ?|cell ?)?phones?',
    '背景|下描き|ラフ|草稿|线稿|線稿|水印|武器|道具|エフェクト|特效|手机|手機|スマホ'
  )],
  ['ear', either('ear ?(?:wear|rings?)|piercings?', 'イヤリング|ピアス|耳飾|耳饰|耳環|耳环|耳坠|耳墜')],
  ['brow', either('(?:eye ?)?brows?', '眉|まゆ|マユ')],
  ['back', either('(?:back|rear) (?:\\w+ )?hair')],
  ['shadow', either(
    '(?:(?:front|side) hair|bangs?|fringe)(?: \\w+){0,2} shadows?|hair shadows?|shadow (?:of )?(?:hair|bangs?)',
    `(?:前髪|髪|瀏海|刘海|頭髮|头发)の?(?:落ち)?(?:影|阴影|陰影|投影)`
  )],

  ['flower', either('hair ?(?:ribbons?|bows?|pins?|clips?|ornaments?|accessor(?:y|ies)|bands?|ties?|flowers?)',
    `${HAIR}[^ ]*(?:飾|饰|留|リボン|带|帶|卡|夹|夾)|${HAIR}.* (?:ribbons?|bows?|リボン|飾り)|ヘアピン|ヘアゴム|シュシュ`)],
  ['flower', either(
    'head ?(?:wear|dress|bands?|piece|accessor(?:y|ies))|hats?|caps?|crown|tiara|hood|helmet|beret|halo|veil',
    '帽|カチューシャ|王冠|頭飾|头饰|フード|ヘッドドレス|ティアラ|ヘルメット'
  )],
  ['bangs', either('ahoge|cowlick', 'アホ毛|あほ毛|呆毛')],
  ['side', either('side ?(?:hair|locks?|bangs?|burns?)|hair ?sides?', '横髪|サイド髪|もみあげ|鬓|鬢|侧发|側髮|側髪|触覚')],
  ['mid', either('mid(?:dle)? ?hair|hair ?mid(?:dle)?', '中髪|胸前髮|胸前发')],
  ['back', either('(?:back|rear)hair|hair ?(?:back|rear|b)|(?:pony|twin|pig) ?tails?|braids?|(?:hair )?buns?',
    '後ろ?髪|うしろ髪|后发|后髪|後髮|後ろ毛|ポニーテール|ポニテ|ツインテ|サイドアップ|おさげ|三つ編み|お団子|马尾|馬尾|辫|辮')],
  ['bangs', either('front ?hair|hair ?(?:front|bangs?|fringe|f)|bangs?|fringe', '前髪|前发|前髮|刘海|瀏海')],

  ['nose', either('nose|nostrils?', '鼻')],
  ['blush', either('blush|cheeks?', '頬|ほっぺ|チーク|腮红|腮紅|红晕|紅暈|脸红|臉紅|照れ')],

  ['tongue', either('tongue', '舌|ベロ')],
  ['teeth', either('teeth|tooth|fangs?|molars?', '歯|牙')],
  ['cavity', either(
    '(?:inner|inside) mouth|mouth (?:inner|inside|interior|cavity|opened|open|a|aa)|open mouth',
    '口内|口中|口腔|口の中|嘴内|開き口|開いた口|口開|张嘴|張嘴|张口|張口'
  )],
  ['round', either('mouth (?:pout|round|o|u)|pout', '丸い口|圆嘴|圓嘴|嘟嘴|すぼめ')],
  ['smile', either(`mouth ${SHUT}|${SHUT} mouth`, '閉じ?た?口|口閉|闭嘴|閉嘴')],
  ['lip', either('(?:upper |lower )?lips?|(?:upper|lower) mouth(?: \\w+)?|mouth lines?', '唇|嘴框')],
  ['smile', either('mouths?', '口(?!袋)|嘴'), 'unsure'],

  ['lower', either(
    '(?:lower|bottom|under) (?:eye ?)?(?:lash(?:es)?|lids?)|(?:eye ?)?(?:lash(?:es)?|lids?) (?:lower|bottom|under)',
    '下まつ|下睫|下まぶた|下瞼|下眼'
  )],
  ['shut', either(`eyes? (?:\\w+ )?${SHUT}|${SHUT} eyes?|eye ?lids? ${SHUT}|sleep`, `${SHUT}[ 目眼瞳]|目閉|とじ目|つぶ`)],
  ['white', either('scleras?|eye ?whites?|whites?(?: of)?(?: the)? eyes?|eye ?bg|eyes? base', '白目|眼白|白眼|しろめ')],
  ['glint', either(
    'eyes? (?:\\w+ )?(?:(?:high ?)?lights?|shines?|sparkles?|gleams?|glints?)|catch ?lights?',
    `${EYE}.*(?:ハイライト|高光|光)|^ ?ハイライト|眼神光`
  )],
  ['iris', either('iris(?:es)?|irides|pupils?|eye ?balls?', '目玉|瞳|虹彩|虹膜|黒目|黑眼|眼球|眼珠')],
  ['upper', either('(?:upper )?(?:eye ?)?(?:lash(?:es)?|lids?)|eye ?lines?', 'まつ毛|まつげ|マツゲ|睫|二重|まぶた|瞼|アイライン|双眼皮|雙眼皮|眼皮|眼线|眼線')],
  ['upper', either('eyes? (?:\\w+ )?open(?:ed)?|open eyes?', '開き目|開いた目|睁眼|睜眼|目開')],
  // The knot of a ribbon (結び目) is written with an eye.
  ['upper', either('eyes?', '(?:^|[^び])目|眼'), 'unsure'],

  ['hand', either(
    'wrists?|hands?|fingers?|thumbs?|palms?|fists?|gloves?|(?:index|middle|ring|third|little|' +
    'pinky) (?:finger )?(?:line|base|nail)',
    '手首|手袋|手套|手指|手掌|手のひら|指|拳'
  )],
  ['arm', either('(?:upper ?|fore ?|lower ?)?arms?|hand ?wear|sleeves?|shoulders?|elbows?|cuffs?', '腕|袖|肩|臂|胳膊|肘')],
  ['hand', /手/],
  ['calf', either('cal(?:f|ves)|shins?|lower legs?|knees?|socks?', 'すね|ふくらはぎ|靴下|ソックス|小腿|膝|袜|襪')],
  ['shoe', either('shoes?|boots?|foot ?wear|foot|feet|heels?|sandals?|ankles?|toes?', '足首|靴|くつ|ブーツ|鞋|つま先')],
  ['thigh', either('thighs?|(?:upper )?legs?|leg ?wear|stockings?|tights', '太もも|ふともも|太腿|大腿|脚|足|腿|タイツ|ストッキング')],
  ['belt', either('belts?|sash|waist ?accessor(?:y|ies)', 'ベルト|腰飾|腰带|腰帶|腰饰|帯')],
  ['skirt', either('skirts?|bottom ?wear|pants|trousers|shorts|hips?|pelvis|waist|lower body', 'スカート|ズボン|パンツ|裙|裤|褲|下半身|腰')],
  ['neck', either('(?:chin|neck|jaw) shadow|neck', '首(?![輪飾])|颈|頸|脖')],
  ['tail', either('tails?|wings?|capes?|cloaks?|mantle', 'しっぽ|尻尾|尾|翼|羽|翅|マント|ケープ|披风|披風|斗篷')],
  ['body', either('ribbons?|bows?|ties?|straps?|buttons?|laces?|frills?|flowers?', 'リボン|飾り|フリル|ボタン|蝴蝶结|蝴蝶結|花'), 'weak'],
  ['body', either(
    '(?:upper )?body|torso|trunk|chest|busts?|breasts?|belly|top ?wear|under ?wear|robe|shawl|stole|neck ?wear|' +
    'neck ?ties?|necklaces?|chokers?|scarf|collars?|shirts?|blouse|dress|jackets?|coats?|vest|sweater|cardigan|uniform|cloth(?:es|ing)?|' +
    'outfit|apron|armor',
    '胴|体|體|胸|服|上半身|上着|シャツ|ネクタイ|マフラー|セーター|コート|ジャケット|襟|えり|首輪|首飾|ネックレス|衣|领|領|围巾|圍巾|躯|軀|鎧'
  )],
  ['body', either('back'), 'weak'],
  ['ear', either('(?:animal |cat |fox )?ears?|horns?', '耳|ケモミミ|けもみみ|角(?!度)')],
  ['face', either('face|head|jaw|chin', '顔|臉|脸|輪郭|轮廓|頭(?![髮髪])|头(?!发)')],
  [null, either('hair', '髪|髮|发|毛'), 'hair'],
];

// Hair lies on these, but is none of them, whatever the group around it is called.
const UNDER_HAIR = new Set(['face', 'neck', 'body']);

const LEFT = either('l|left', '左'), RIGHT = either('r|right', '右'), BOTH = either('lr|rl|l\\/r|r\\/l|both', '左右|両');

/** One way to write every name: small letters, with a space between its words. */
function plain(name) {
  return String(name ?? '').normalize('NFKC')
    .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    .replace(/(^|[^a-z])(eye|brow|ear|hand|arm|leg)([lr])(?![a-z])/g, '$1$2 $3')
    .replace(/[\s_\-.:|*·・()[\]【】「」]+/g, ' ').replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g, '$1$2 ').trim();
}
function sideOf(text) {
  if (BOTH.test(text)) return null;
  const isLeft = LEFT.test(text), isRight = RIGHT.test(text);
  return isLeft === isRight ? null : isLeft ? 'L' : 'R';
}
// The marks for the sides would tear words apart, such as "upper L lash".
const withoutSide = (text) => text
  .replace(/[左右]/g, ' ').replace(/(^|[^a-z])(?:l\/r|lr|l|r|left|right)(?![a-z])/g, '$1 ')
  .replace(/ +/g, ' ').trim();
const ruleFor = (text) => RULES.find(([, pattern]) => pattern.test(text));

/**
 * What the name of a layer says about it. `groups` are the groups around the layer, the outermost first.
 * `part` is null for hair of an unknown kind (`kind: 'hair'`) and for pictures that are no part of a character.
 * @returns {{ part: string | null, side: 'L' | 'R' | null, isSure: boolean, by: 'name' | 'group', kind?: 'hair' } | null}
 *   Null if neither the name nor the groups say anything.
 */
export function readName(name, groups = []) {
  const own = plain(name), around = groups.map(plain).reverse();
  const side = [own, ...around].map(sideOf).find(Boolean) ?? null;
  const answer = ([part, , mark], by) => ({
    part, side, by, isSure: !mark && by === 'name', ...(mark === 'hair' && { kind: 'hair' }),
  });
  const first = ruleFor(withoutSide(own));
  if (first && !first[2]) return answer(first, 'name');
  // The ribbon of a uniform says itself where it is.
  const clearer = first?.[2] === 'weak' && RULES.find(([part, pattern, mark]) => part && !mark && pattern.test(withoutSide(own)));
  if (clearer) return answer(clearer, 'name');
  const isHair = first?.[2] === 'hair';
  let hair = null;
  for (const group of around) {
    const together = ruleFor(withoutSide(`${group} ${own}`));
    if (!together || together === first || (isHair && UNDER_HAIR.has(together[0]))) continue;
    if (together[2] !== 'hair') return answer(together, first ? 'name' : 'group');
    hair ??= together;
  }
  return first ? answer(first, 'name') : hair && answer(hair, 'group');
}
