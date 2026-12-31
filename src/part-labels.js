// The same base names identify paired PSD layers and grouped entries in the editor.
const names = {
  tail: {
    ja: 'しっぽ・翼',
    en: 'Tail or Wings',
    'zh-CN': '尾巴或翅膀',
    'zh-TW': '尾巴或翅膀',
  },
  back: { ja: '後ろ髪', en: 'Back Hair', 'zh-CN': '后发', 'zh-TW': '後髮' },
  cuff: {
    ja: '袖の内側',
    en: 'Sleeve Inside',
    'zh-CN': '袖子内侧',
    'zh-TW': '袖子內側',
  },
  fore: { ja: '前腕', en: 'Forearm', 'zh-CN': '前臂', 'zh-TW': '前臂' },
  hand: { ja: '手', en: 'Hand', 'zh-CN': '手', 'zh-TW': '手' },
  palm: { ja: '手のひら', en: 'Open Palm', 'zh-CN': '手掌', 'zh-TW': '手掌' },
  palmBack: {
    ja: '手の甲',
    en: 'Back of the Hand',
    'zh-CN': '手背',
    'zh-TW': '手背',
  },
  fist: { ja: '握りこぶし', en: 'Fist', 'zh-CN': '握拳', 'zh-TW': '握拳' },
  fistBack: {
    ja: '握りこぶし（甲）',
    en: 'Fist (Back)',
    'zh-CN': '握拳（手背）',
    'zh-TW': '握拳（手背）',
  },
  point: {
    ja: '指さし',
    en: 'Pointing Finger',
    'zh-CN': '食指',
    'zh-TW': '食指',
  },
  pointBack: {
    ja: '指さし（甲）',
    en: 'Pointing Finger (Back)',
    'zh-CN': '食指（手背）',
    'zh-TW': '食指（手背）',
  },
  peace: { ja: 'ピース', en: 'Peace Sign', 'zh-CN': '比耶', 'zh-TW': '比 YA' },
  peaceBack: {
    ja: 'ピース（甲）',
    en: 'Peace Sign (Back)',
    'zh-CN': '比耶（手背）',
    'zh-TW': '比 YA（手背）',
  },
  thumb: {
    ja: 'サムズアップ',
    en: 'Thumbs Up',
    'zh-CN': '点赞',
    'zh-TW': '比讚',
  },
  thumbBack: {
    ja: 'サムズアップ（甲）',
    en: 'Thumbs Up (Back)',
    'zh-CN': '点赞（手背）',
    'zh-TW': '比讚（手背）',
  },
  ok: {
    ja: 'OKサイン',
    en: 'OK Sign',
    'zh-CN': 'OK 手势',
    'zh-TW': 'OK 手勢',
  },
  okBack: {
    ja: 'OKサイン（甲）',
    en: 'OK Sign (Back)',
    'zh-CN': 'OK 手势（手背）',
    'zh-TW': 'OK 手勢（手背）',
  },
  three: {
    ja: '3本指',
    en: 'Three Fingers',
    'zh-CN': '比三',
    'zh-TW': '比三',
  },
  threeBack: {
    ja: '3本指（甲）',
    en: 'Three Fingers (Back)',
    'zh-CN': '比三（手背）',
    'zh-TW': '比三（手背）',
  },
  four: {
    ja: '4本指',
    en: 'Four Fingers',
    'zh-CN': '比四',
    'zh-TW': '比四',
  },
  fourBack: {
    ja: '4本指（甲）',
    en: 'Four Fingers (Back)',
    'zh-CN': '比四（手背）',
    'zh-TW': '比四（手背）',
  },
  foxSign: {
    ja: 'きつねサイン',
    en: 'Fox Sign',
    'zh-CN': '狐狸手势',
    'zh-TW': '狐狸手勢',
  },
  foxSignBack: {
    ja: 'きつねサイン（甲）',
    en: 'Fox Sign (Back)',
    'zh-CN': '狐狸手势（手背）',
    'zh-TW': '狐狸手勢（手背）',
  },
  fingerHeart: {
    ja: '指ハート',
    en: 'Finger Heart',
    'zh-CN': '手指爱心',
    'zh-TW': '手指愛心',
  },
  fingerHeartBack: {
    ja: '指ハート（甲）',
    en: 'Finger Heart (Back)',
    'zh-CN': '手指爱心（手背）',
    'zh-TW': '手指愛心（手背）',
  },
  catPaw: {
    ja: '猫の手',
    en: 'Cat Paw',
    'zh-CN': '猫爪',
    'zh-TW': '貓爪',
  },
  catPawBack: {
    ja: '猫の手（甲）',
    en: 'Cat Paw (Back)',
    'zh-CN': '猫爪（手背）',
    'zh-TW': '貓爪（手背）',
  },
  arm: { ja: '腕', en: 'Arm', 'zh-CN': '手臂', 'zh-TW': '手臂' },
  thigh: { ja: '太もも', en: 'Thigh', 'zh-CN': '大腿', 'zh-TW': '大腿' },
  calf: { ja: 'すね', en: 'Lower Leg', 'zh-CN': '小腿', 'zh-TW': '小腿' },
  shoe: { ja: '靴', en: 'Shoe', 'zh-CN': '鞋子', 'zh-TW': '鞋子' },
  skirt: {
    ja: '下半身の衣装',
    en: 'Lower Garment',
    'zh-CN': '下身服装',
    'zh-TW': '下身服裝',
  },
  neck: {
    ja: '首の補正',
    en: 'Neck Patch',
    'zh-CN': '颈部补片',
    'zh-TW': '頸部補片',
  },
  body: { ja: '上半身', en: 'Upper Body', 'zh-CN': '上身', 'zh-TW': '上身' },
  belt: {
    ja: '衣装の飾り',
    en: 'Outfit Accessory',
    'zh-CN': '服装配件',
    'zh-TW': '服裝配件',
  },
  mid: {
    ja: '胸元の髪',
    en: 'Front Lock',
    'zh-CN': '胸前发束',
    'zh-TW': '胸前髮束',
  },
  ear: {
    ja: '獣耳・角',
    en: 'Animal Ear or Horn',
    'zh-CN': '兽耳或角',
    'zh-TW': '獸耳或角',
  },
  face: {
    ja: '顔のベース',
    en: 'Face Base',
    'zh-CN': '脸部底色',
    'zh-TW': '臉部底色',
  },
  blush: { ja: '頬の赤み', en: 'Blush', 'zh-CN': '腮红', 'zh-TW': '腮紅' },
  shadow: {
    ja: '前髪の影',
    en: 'Bangs Shadow',
    'zh-CN': '刘海投影',
    'zh-TW': '瀏海投影',
  },
  nose: { ja: '鼻', en: 'Nose', 'zh-CN': '鼻子', 'zh-TW': '鼻子' },
  white: { ja: '白目', en: 'Eye White', 'zh-CN': '眼白', 'zh-TW': '眼白' },
  iris: { ja: '虹彩', en: 'Iris', 'zh-CN': '虹膜', 'zh-TW': '虹膜' },
  glint: {
    ja: '瞳のハイライト',
    en: 'Eye Highlight',
    'zh-CN': '眼睛高光',
    'zh-TW': '眼神光',
  },
  lower: {
    ja: '下まつげ',
    en: 'Lower Lashes',
    'zh-CN': '下睫毛',
    'zh-TW': '下睫毛',
  },
  upper: {
    ja: '上まつげ',
    en: 'Upper Lashes',
    'zh-CN': '上睫毛',
    'zh-TW': '上睫毛',
  },
  shut: { ja: '閉じた目', en: 'Closed Eye', 'zh-CN': '闭眼', 'zh-TW': '閉眼' },
  brow: { ja: '眉', en: 'Eyebrow', 'zh-CN': '眉毛', 'zh-TW': '眉毛' },
  cavity: {
    ja: '口内',
    en: 'Mouth Interior',
    'zh-CN': '口腔',
    'zh-TW': '口腔',
  },
  tongue: { ja: '舌', en: 'Tongue', 'zh-CN': '舌头', 'zh-TW': '舌頭' },
  teeth: { ja: '歯', en: 'Teeth', 'zh-CN': '牙齿', 'zh-TW': '牙齒' },
  lip: { ja: '口の輪郭', en: 'Lip Outline', 'zh-CN': '嘴框', 'zh-TW': '嘴框' },
  round: { ja: '丸い口', en: 'Round Mouth', 'zh-CN': '圆嘴', 'zh-TW': '圓嘴' },
  smile: {
    ja: '閉じた口',
    en: 'Closed Mouth',
    'zh-CN': '闭嘴',
    'zh-TW': '閉嘴',
  },
  side: { ja: '横髪', en: 'Side Lock', 'zh-CN': '鬓发', 'zh-TW': '鬢髮' },
  bangs: { ja: '前髪', en: 'Bangs', 'zh-CN': '刘海', 'zh-TW': '瀏海' },
  flower: {
    ja: '頭の飾り',
    en: 'Head Accessory',
    'zh-CN': '头部配件',
    'zh-TW': '頭部配件',
  },
};

// Names used up to v0.7.1 and up to v0.4.1, kept so that older PSD files still import.
const lastNames = {
  arm: {
    ja: '腕と手',
    en: 'Arm and Hand',
    'zh-CN': '手臂与手',
    'zh-TW': '手臂與手',
  },
};
const firstNames = {
  tail: { ja: 'しっぽ', en: 'Tail', 'zh-CN': '尾巴', 'zh-TW': '尾巴' },
  arm: {
    ja: '袖と手',
    en: 'Sleeve and Hand',
    'zh-CN': '袖子与手',
    'zh-TW': '袖與手',
  },
  skirt: { ja: 'スカート', en: 'Skirt', 'zh-CN': '裙摆', 'zh-TW': '裙襬' },
  belt: {
    ja: '腰飾り',
    en: 'Waist Accessory',
    'zh-CN': '腰饰',
    'zh-TW': '腰飾',
  },
  ear: { ja: '獣耳', en: 'Animal Ear', 'zh-CN': '兽耳', 'zh-TW': '獸耳' },
  flower: {
    ja: '髪飾り',
    en: 'Hair Accessory',
    'zh-CN': '发饰',
    'zh-TW': '髮飾',
  },
};

function labelFrom(table, id, lang) {
  const key = id.replace(/[RL]$/, '');
  const labels = table[key];
  if (!labels) return null;
  const name = labels[lang] ?? labels.ja;
  if (key === id) return name;
  const right = id.endsWith('R');
  if (lang === 'en') return (right ? 'Right ' : 'Left ') + name;
  return (right ? '右' : '左') + name;
}

export function partLabel(id, lang = 'ja') {
  return labelFrom(names, id, lang) ?? id;
}

// Every name a PSD layer may use for this part in the given language.
export function partLabelAliases(id, lang) {
  const previous = [lastNames, firstNames].map((table) => labelFrom(table, id, lang));
  return [partLabel(id, lang), ...previous.filter(Boolean)];
}

export function psdLayerName(id, lang) {
  return id + ' · ' + partLabel(id, lang);
}
