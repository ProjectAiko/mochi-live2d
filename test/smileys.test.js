import test from 'node:test';
import assert from 'node:assert/strict';
import { feelingsOf, withoutSmileys } from '../src/smileys.js';

const FEELINGS = {
  happy: ['😊', '🎉', '❤️', '(^_^)', '（＾▽＾）', 'ヽ(^o^)ﾉ', '(≧▽≦)', '(*´∀`*)', '(・∀・)', ':D', '^^', '<3'],
  smile: ['🙂', ':)', ':-)', '：）', '(^_^;)', '(苦笑)', '（汗）'],
  laugh: ['😂', '🤣', '💀', '(笑)', '（爆笑）', '(*´艸`)', 'XD', 'xDDD', 'ww', 'wwww', 'ｗｗ', 'hhhh'],
  wink: ['😉', '😜', ';)', ':P', '(^_-)', '(・ω<)', '(ゝω・)'],
  flushed: ['😳'],
  shy: ['🙈', '>///<', '>//<', '(//▽//)', '(〃ω〃)', '(/ω＼)', '（照れ）', '(害羞)'],
  surprised: ['😲', '🤯', '(ﾟДﾟ)', 'Σ(°□°)', ':O', 'O_O', '(驚)'],
  sad: ['😢', '😞', '(T_T)', '(´・ω・`)', '(´;ω;`)', '；；', 'T_T', 'QQ', 'QAQ', 'TT', 'orz', ":'(", ':(', '(泣)', '(哭)'],
  angry: ['😠', '💢', '(`Д´)', '(╬ Ò﹏Ó)', '(╯°□°)╯', '>:(', '（怒）'],
  tsun: ['😤', '🙄', '(-_-)', '(¬_¬)', '-_-'],
  sleepy: ['😴', '🥱', '(-_-)zzz', '( ˘ω˘ )', 'zzz'],
  genki: ['💪', '🔥', '(`・ω・´)'],
  bow: ['🙇', '🙇‍♀️', 'm(_ _)m', 'm(__)m'],
  tilt: ['🤔', '(・・?)', '(?_?)'],
};

test('Pictures, faces made of letters and remarks all show a feeling', () => {
  for (const [feeling, smileys] of Object.entries(FEELINGS))
    for (const smiley of smileys) assert.equal(feelingsOf('今天下雨' + smiley)[0], feeling, smiley);
});

test('None of them is read out', () => {
  for (const smiley of Object.values(FEELINGS).flat())
    for (const text of ['今天下雨' + smiley, smiley + ' 今天下雨', `今天下雨${smiley}。`])
      assert.equal(withoutSmileys(text).replace(/[。 ]/g, ''), '今天下雨', text);
});

test('Several feelings come in the order in which they were written', () => {
  assert.deepEqual(feelingsOf('😂😭 嚇我一跳XD'), ['laugh', 'sad', 'laugh']);
  assert.deepEqual(feelingsOf('今天下雨。'), []);
});

test('A picture of a thing says nothing about whoever speaks, and is not read either', () => {
  for (const picture of ['🍰', '🚗', '🐱', '📷', '🇯🇵', '1️⃣', '♪']) {
    assert.deepEqual(feelingsOf('買了' + picture), [], picture);
    assert.equal(withoutSmileys('買了' + picture).replace('1', ''), '買了', picture);
  }
});

test('What only looks like a smiley stays', () => {
  for (const text of [
    '麻糬QQ的很好吃', 'QQ糖', '加入QQ群', 'TT賽', 'XDA', 'www.example.com', 'WWW', '10:30', '注意:(重要)事項', 'ZZ Top', '2:0',
    'pizza', 'buzzz words', '（金）', '(2)', '(A/B)', '(Q&A)', '(x > y)', '(°C)', '時間:下午', 'Hmm', 'grrr', 'win',
    '123345', 'たwo', 'O型', 'x < 3', 'a^2 + b^2', '答案：D', '血型：O', 'SCOTT.', 'ohhh', 'jazzz', 'awww',
  ]) {
    assert.equal(withoutSmileys(text), text);
    assert.deepEqual(feelingsOf(text), [], text);
  }
});

test('Letters that are the name of something are read like any other word', () => {
  for (const text of [
    '請加我的QQ。', '歡迎加我QQ', '請加QQ：12345', 'QQ: 12345', '用 QQ 聯絡我', '在 QQ 上聊', '透過 QQ 登入', '我的 QQ 是 12345',
    '登入 QQ 帳號', 'QQ 群', 'LINE 和 QQ 都可以', '騰訊QQ', 'QQ Music', 'QQ Bubble Tea', '你有 QQ 嗎？', '我不常上QQ。', '一直打遊戲、聊 QQ，', '下个QQ。',
    '去「QQ 珍珠奶茶」買飲料', "I'll go on QQ now.", 'Let me download QQ.', '我用 Adobe XD 做設計', 'Open the XD file.', 'Press TT, then go',
    'My Audi TT is red.',
  ]) {
    assert.equal(withoutSmileys(text), text);
    assert.deepEqual(feelingsOf(text), [], text);
  }
});

test('Behind a clause the same letters are a smiley', () => {
  for (const [text, rest] of Object.entries({
    '我也是QQ': '我也是', '真的 QQ': '真的 ', '我好沒用QQ': '我好沒用', '不能用QQ': '不能用', '不能參加QQ': '不能參加',
    '工作又增加QQ。': '工作又增加。', '考試沒通過QQ': '考試沒通過', '他不在 QQ 好想他': '他不在  好想他', '還在路上QQ': '還在路上',
    '又被打QQ': '又被打', 'I want to TT': 'I want to ', 'Hold on TT': 'Hold on ',
    'I miss you TT please come back': 'I miss you  please come back',
  }))
    assert.deepEqual([withoutSmileys(text), feelingsOf(text)], [rest, ['sad']]);
  const laughs = { '我也是XD': '我也是', 'Hold on XD': 'Hold on ', "I can't with her xD": "I can't with her " };
  for (const [text, rest] of Object.entries(laughs))
    assert.deepEqual([withoutSmileys(text), feelingsOf(text)], [rest, ['laugh']]);
});

test('A number is a laugh only behind something funny', () => {
  for (const [text, rest] of Object.entries({
    '笑死233': '笑死', '太好笑了 2333': '太好笑了 ', '哈哈哈23333！': '哈哈哈！', '真的假的啊233，不會吧': '真的假的啊，不會吧',
    '2333': '', '2333333。': '。',
  }))
    assert.deepEqual([withoutSmileys(text), feelingsOf(text)], [rest, ['laugh']]);
  for (const text of [
    'I have 233 apples', '房間號是233。', 'The score is 2333.', 'I paid 1233.', '233元', '一共 233 個', '我花了233。', '233。',
    '1, 2, 233', '1~233', '233, 234, 235', '哈哈233-5678', '太好了233.5', 'How many? 233.', '2333 apples', '2333元',
  ])
    assert.deepEqual([withoutSmileys(text), feelingsOf(text)], [text, []]);
});

test('The arms of a face go with it, but not a letter of the word next to it', () => {
  assert.equal(withoutSmileys('やったヽ(^o^)ﾉ'), 'やった');
  assert.equal(withoutSmileys('Hello(^_^)'), 'Hello');
  assert.equal(withoutSmileys('(^_^)ノート'), 'ノート');
  assert.equal(withoutSmileys('ありがとうm(_ _)m'), 'ありがとう');
  assert.equal(withoutSmileys('元気だよ(^-^)v'), '元気だよ');
  assert.equal(withoutSmileys('程式碼program(^_^)'), '程式碼program');
  assert.equal(withoutSmileys('Hello<(^_^)>'), 'Hello');
});

test('A single w is a laugh behind a Japanese word only', () => {
  assert.deepEqual([feelingsOf('マジかw'), withoutSmileys('マジかw')], [['laugh'], 'マジか']);
  for (const text of ['w', 'low', '方向 w', '前進請按w。', 'W杯']) assert.deepEqual([feelingsOf(text), withoutSmileys(text)], [[], text]);
});

test('A long text of odd signs does not hold up the page', () => {
  for (const text of [
    '('.repeat(1e4), 'w'.repeat(1e4), '^_'.repeat(5e3), ':'.repeat(1e4), '(^'.repeat(5e3), 'Q'.repeat(1e4), 'w'.repeat(1e4) + 'a',
    'z'.repeat(1e4) + 'a', '2' + '3'.repeat(1e4) + 'a', 'QQ' + ' '.repeat(1e4) + '群', '我的 QQ'.repeat(2e3), '笑233 '.repeat(2e3),
  ]) {
    const begin = performance.now();
    feelingsOf(text);
    withoutSmileys(text);
    assert.ok(performance.now() - begin < 200, `${text.slice(0, 6)} took ${performance.now() - begin}`);
  }
});
