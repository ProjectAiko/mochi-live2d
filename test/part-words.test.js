import test from 'node:test';
import assert from 'node:assert/strict';
import { readName } from '../src/part-words.js';

const partOf = (name, ...groups) => readName(name, groups)?.part ?? null;
const check = (table) => {
  for (const [part, names] of Object.entries(table))
    for (const name of names) assert.equal(partOf(name), part === 'none' ? null : part, name);
};

test('Japanese names of layers are understood', () => {
  check({
    bangs: ['前髪', '前髪 影なし', 'アホ毛'], back: ['後ろ髪', '後髪2', '左サイドアップ', 'ポニーテール', '三つ編み'],
    side: ['右横髪', 'もみあげ_L'], flower: ['髪リボン右上', 'ヘアピン', 'カチューシャ', '帽子', 'メガネ'], ear: ['右耳', 'ケモミミ', '角'],
    brow: ['左まゆ', '眉毛'], upper: ['左まつげ', '左まつげ 目尻', '左二重', '上まぶた', '開き目'], lower: ['左下まつげ', '下まぶた'],
    white: ['右白目'], iris: ['左目玉', '瞳', '黒目'], glint: ['右ハイライト1'], shut: ['閉じ目', '目閉じ'],
    lip: ['上唇', '下唇'], cavity: ['口中', '口の中'], tongue: ['舌'], teeth: ['上の歯'], smile: ['閉じ口', '口'],
    nose: ['鼻'], blush: ['頬', 'チーク'], face: ['輪郭', '顔'], shadow: ['前髪の影'], neck: ['首', '首影'],
    body: ['胴体', '制服 リボン 右', 'ネクタイ', '首輪', 'セーター'], arm: ['右上腕A', '前腕', '二の腕', '袖', '肩'],
    hand: ['手', '手首', '人差し指'], skirt: ['スカート', 'ズボン', '腰'], belt: ['ベルト', '腰飾り'],
    thigh: ['太もも', '左脚'], calf: ['ふくらはぎ', '靴下'], shoe: ['靴', '足首'], tail: ['しっぽ', '翼'],
  });
});

test('English names are understood however their words are joined', () => {
  check({
    bangs: ['front hair', 'Hair_Front', 'hairFront', 'Bangs', 'hairf'], back: ['back hair', 'Back Side Hair R1', 'Back Side Hair Shadow', 'Hair-Back', 'Twintail_L'],
    side: ['Side_Hair_Group_L', 'sidelock r'], flower: ['headwear', 'Hair Ribbon', 'eyewear', 'hat'], ear: ['ears', 'Ear_L', 'horn'],
    brow: ['eyebrow', 'Eyebrow_L', 'browr'], upper: ['eyelash', 'Upper_Eyelashes_L', 'Upper_Eyelid_R', 'eyes_open'],
    lower: ['Lower_Eyelashes_L', 'eyelash lower'], white: ['eyewhite', 'Sclera_L', 'eye white'],
    iris: ['irides', 'Iris_L', 'pupil_l'], glint: ['Eye_Highlight_L', 'eye_shine_l', 'Eye R Light'], shut: ['eye_close', 'face_variant_eyes_closed'],
    smile: ['mouth', 'mouth_close', 'face_variant_mouth_closed'], cavity: ['mouth_open', 'Inner_Mouth'], lip: ['Upper_Lip_Outline'],
    tongue: ['Tongue_In'], teeth: ['Upper_Teeth'], nose: ['Nose_Highlight'], blush: ['Cheek_Highlight_L', 'blush'],
    face: ['face', 'Face_Base'], shadow: ['Hair_Shadow', 'Front Hair L1 Shadow', 'Side Hair R Shadow', 'bangs shadow'], neck: ['neck', 'Chin_Shadow'],
    body: ['Heart Robe', 'topwear', 'torso', 'neckwear', 'necktie', 'Upper_Body'], arm: ['handwear', 'handwear-l', 'Forearm_L', 'upperArmR', 'sleeve'],
    hand: ['Hand_L', 'hand_l', 'fingers', 'Thumb_L'], skirt: ['bottomwear', 'skirt', 'pants'], belt: ['belt'],
    thigh: ['legwear', 'Leg_L', 'thigh'], calf: ['lower leg', 'socks'], shoe: ['footwear', 'boots', 'foot'], tail: ['tail', 'wings'],
  });
});

test('Chinese names are understood in both scripts', () => {
  check({
    bangs: ['刘海', '瀏海', '前发'], back: ['后发', '後髮', '双马尾'], side: ['鬓发', '側髮'], flower: ['发饰', '髮飾', '眼镜', '头饰'],
    ear: ['耳朵', '兽耳'], brow: ['眉毛'], upper: ['上睫毛', '双眼皮'], lower: ['下睫毛'], white: ['眼白'], iris: ['眼珠', '虹膜'],
    glint: ['眼睛高光', '眼神光'], shut: ['闭眼', '閉眼'], smile: ['嘴', '闭嘴'], cavity: ['口腔', '张嘴'], teeth: ['牙齿'],
    blush: ['腮红'], face: ['脸', '臉部'], neck: ['脖子', '颈部'], body: ['身体', '上衣', '领带'], arm: ['左大臂', '小臂', '手臂', '袖子'],
    hand: ['左手', '手指'], skirt: ['裙子', '裤子'], belt: ['腰带'], thigh: ['大腿', '左腿'], calf: ['小腿', '袜子'], shoe: ['鞋子'], tail: ['尾巴', '翅膀'],
  });
});

test('A name that says little is read together with its groups', () => {
  assert.equal(partOf('white', 'Head', 'Eye_L'), 'white');
  assert.equal(partOf('highlight', 'Eyes'), 'glint');
  assert.equal(partOf('open', 'mouth'), 'cavity');
  assert.equal(partOf('ribbon', '後ろ髪'), 'flower');
  assert.equal(partOf('ribbon', '体'), 'body');
  assert.equal(partOf('右はね髪', '*後ろ髪'), 'back');
  assert.equal(partOf('Layer 12', '*前髪'), 'bangs');
  assert.deepEqual(readName('制服 リボン 右', ['*後ろ髪']), { part: 'body', side: 'R', by: 'name', isSure: true });
  // What a layer is called counts more than where it lies.
  assert.equal(partOf('前髪', '顔'), 'bangs');
  assert.equal(partOf('nose', 'mouth'), 'nose');
});

test('Names that mean nothing, and pictures that are no part of a character, find no part', () => {
  for (const name of ['', 'Layer 1', 'レイヤー 3', '图层 5', '12', 'asdf']) assert.equal(readName(name), null, name);
  for (const name of ['background', '背景', 'bg', 'objects', 'effect', 'sketch', '下描き']) assert.equal(readName(name).part, null, name);
});

test('The side is found at either end of a name, and in its groups', () => {
  const sideOf = (name, ...groups) => readName(name, groups)?.side ?? null;
  for (const name of ['左まゆ', '眉毛（左）', 'brow_l', 'Left Brow', 'browL', 'eyebrow-l', 'browl', 'brow L 2']) assert.equal(sideOf(name), 'L', name);
  for (const name of ['右まゆ', 'brow (R)', 'right brow', 'BrowR_1', 'browr']) assert.equal(sideOf(name), 'R', name);
  for (const name of ['眉', 'brows', '左右の眉', 'brow_LR', 'Eyebrow_L/R']) assert.equal(sideOf(name), null, name);
  assert.equal(sideOf('袖', '右腕A'), 'R');
  assert.equal(sideOf('左袖', '右腕A'), 'L');
});

test('Words inside of other words are left alone', () => {
  // "Ear" is in "tear" and "wear", "tie" in "properties", and 首 in the word for a wrist.
  assert.equal(readName('tears'), null);
  assert.equal(partOf('手首'), 'hand');
  assert.equal(partOf('underwear'), 'body');
  assert.equal(partOf('eyebrow'), 'brow');
  assert.equal(partOf('靴下'), 'calf');
  assert.equal(partOf('制服 リボン 結び目'), 'body');
  assert.equal(partOf('右目'), 'upper');
});

test('The Chinese word for hair begins with the word for head, but means hair', () => {
  for (const [name, groups] of [['头发'], ['頭髮'], ['图层 1', ['头发']], ['Layer 1', ['Hair']], ['hair', ['head']], ['头发', ['头部']]])
    assert.deepEqual([readName(name, groups)?.part, readName(name, groups)?.kind], [null, 'hair'], `${groups} ${name}`);
  assert.equal(readName('头').part, 'face');
});

test('What is behind in a group of hair is the hair at the back', () => {
  assert.equal(readName('back', ['hair']).part, 'back');
  assert.equal(readName('back 2', ['Hair', 'Head']).part, 'back');
  assert.equal(readName('back armor', ['hair']).part, 'body');
});

test('Things that somebody wears or holds are no ears and hands', () => {
  for (const name of ['耳机', '耳機', 'headphones', 'Head Phones', 'Headset', 'ヘッドホン']) assert.equal(readName(name).part, 'flower', name);
  for (const name of ['手机', '手機', 'phone', 'スマホ']) assert.equal(readName(name).part, null, name);
});
