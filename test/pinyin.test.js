import test from 'node:test';
import assert from 'node:assert/strict';
import { syllableOf } from '../src/pinyin.js';

const read = (text) => [...text].map(syllableOf).join(' ');

test('Traditional and simplified characters are read alike', () => {
  assert.equal(read('今天天氣很好'), 'jin tian tian qi hen hao');
  assert.equal(read('今天天气很好'), 'jin tian tian qi hen hao');
  assert.equal(read('歡迎來到直播間'), 'huan ying lai dao zhi bo jian');
  assert.equal(read('欢迎来到直播间'), 'huan ying lai dao zhi bo jian');
});

test('Little words are read the way they are mostly spoken', () => {
  assert.equal(read('說著了嗎呢吧啊喔'), 'shuo zhe le ma ne ba a o');
  assert.equal(read('嗯哇之知值覆復婦'), 'en wa zhi zhi zhi fu fu fu');
});

test('The first and the last syllables are found as well', () => {
  assert.equal(read('阿啊吖做作坐座'), 'a a a zuo zuo zuo zuo');
});

test('Whatever is not Chinese has no syllable', () => {
  for (const character of ['a', 'あ', 'ア', 'ー', '1', '，', '！', ' ', '한', '😀', '']) assert.equal(syllableOf(character), '');
});
