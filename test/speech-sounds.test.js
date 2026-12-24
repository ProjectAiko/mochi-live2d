import test from 'node:test';
import assert from 'node:assert/strict';
import { createMouthTrack } from '../src/mouth-track.js';
import { soundsOf } from '../src/speech-sounds.js';

const shapes = (text, lang) => soundsOf(text, lang).map(({ shape }) => shape).join(' ');
const secondsOf = (sounds) => sounds.reduce((sum, { seconds }) => sum + seconds, 0);

test('Kana show their vowels, and lips that meet are closed', () => {
  assert.equal(shapes('あいうえお', 'ja-JP'), 'a i u e o');
  assert.equal(shapes('カキクケコ', 'ja-JP'), 'c a c i c u c e c o');
  assert.equal(shapes('まばぱ', 'ja-JP'), 'm a m a m a');
  assert.equal(shapes('ふわ', 'ja-JP'), 'f u u a');
  assert.equal(shapes('こんにちは', 'ja-JP'), 'c o n c i c i c a');
});

test('Small kana belong to the one before them', () => {
  assert.equal(shapes('きゃ', 'ja-JP'), 'c a');
  assert.equal(shapes('ファン', 'ja-JP'), 'f a n');
  assert.equal(shapes('ちょっと', 'ja-JP'), 'c o n c o');
  // Without anything before it a small one stands for itself.
  assert.equal(shapes('ぁ', 'ja-JP'), 'a');
});

test('A long vowel stays the same, however it is written', () => {
  assert.equal(shapes('すごーい', 'ja-JP'), 'c u c o o i');
  assert.equal(shapes('とうきょう', 'ja-JP'), 'c o o c o o');
  assert.equal(shapes('せんせい', 'ja-JP'), 'c e n c e e');
  assert.equal(shapes('あおい', 'ja-JP'), 'a o i');
  assert.equal(shapes('ー', 'ja-JP'), '');
  const [short, long] = ['好', '好～'].map((text) => secondsOf(soundsOf(text, 'zh-TW')));
  assert.ok(long > short);
});

test('A Chinese syllable is made of its first sound, its vowels and its last sound', () => {
  assert.equal(shapes('媽', 'zh-TW'), 'm a');
  assert.equal(shapes('好', 'zh-TW'), 'c a o');
  assert.equal(shapes('我', 'zh-TW'), 'u o');
  assert.equal(shapes('天', 'zh-TW'), 'c i e n');
  assert.equal(shapes('對', 'zh-TW'), 'c u e i');
  assert.equal(shapes('有', 'zh-TW'), 'i o u');
  assert.equal(shapes('飛', 'zh-CN'), 'f e i');
  assert.equal(shapes('月', 'zh-CN'), 'u e');
  assert.equal(shapes('中', 'zh-CN'), 'c o n');
  assert.equal(shapes('女', 'zh-CN'), 'c u');
  // The same letters are different vowels after some of the first sounds.
  assert.equal(shapes('關', 'zh-TW'), 'c u a n');
  assert.equal(shapes('全', 'zh-TW'), 'c u e n');
  assert.equal(shapes('遠', 'zh-TW'), 'u e n');
  assert.equal(shapes('準', 'zh-TW'), 'c u e n');
  assert.equal(shapes('雲', 'zh-TW'), 'u n');
  assert.equal(shapes('二', 'zh-TW'), 'e');
  assert.equal(shapes('想', 'zh-TW'), 'c i a n');
});

test('English words have a vowel for each of their syllables', () => {
  assert.equal(shapes('hello', 'en-US'), 'e c o');
  assert.equal(shapes('mama', 'en-US'), 'm a m a');
  assert.equal(shapes('see you', 'en-US'), 'c i i u');
  assert.equal(shapes('time', 'en-US'), 'c a i m');
  assert.equal(shapes('my happy day', 'en-US'), 'm a i a m i c e i');
  assert.equal(shapes('good', 'en-US'), 'c u c');
  assert.equal(shapes('hmm', 'en-US'), 'm');
  // Letters without any vowel are spelled out.
  assert.equal(shapes('OBS', 'en-US').split(' ').length > 2, true);
});

test('Digits are spoken in the language of the voice', () => {
  assert.equal(shapes('8', 'zh-TW'), shapes('八', 'zh-TW'));
  assert.equal(shapes('8', 'ja-JP'), shapes('はち', 'ja-JP'));
  assert.equal(shapes('8', 'en-US'), shapes('eight', 'en-US'));
  assert.equal(shapes('８', 'zh-TW'), shapes('八', 'zh-TW'));
});

test('Other languages say what is written', () => {
  assert.equal(shapes('mañana', 'es-ES'), 'm a c a c a');
  assert.equal(shapes('Straße', 'de-DE'), 'c a c e');
  assert.equal(shapes('5', 'es-ES').length > 0, true);
});

test('Kanji take as long as two kana, whatever they are read like', () => {
  const [kanji, kana] = ['天気', 'てんき'].map((text) => secondsOf(soundsOf(text, 'ja-JP')));
  assert.ok(kanji > kana && kanji < 2 * kana, kanji + ' ' + kana);
  assert.equal(shapes('人々', 'ja-JP'), 'c e n c e n');
});

test('A mouth rests at the marks between sentences, and longer at the end of one', () => {
  const rest = (text, lang) => soundsOf(text, lang).filter(({ shape }) => shape === 'rest').map(({ seconds }) => seconds);
  const [comma, stop] = rest('好，好。', 'zh-TW');
  assert.ok(comma > 0.1 && stop > comma);
  assert.equal(rest('好、好！？', 'ja-JP').length, 2, 'marks that follow each other are one rest');
  // Nobody stops between two English words.
  assert.deepEqual(rest('good morning', 'en-US'), []);
  assert.equal(rest('Well, yes...', 'en-US').length, 2);
});

test('Every sound knows where it is in the text', () => {
  const text = '哈囉 Mochi！😀好';
  const sounds = soundsOf(text, 'zh-TW');
  for (const { at, shape, seconds } of sounds) {
    assert.ok(Number.isInteger(at) && at >= 0 && at < text.length);
    assert.match(shape, /^([aiueonmfc]|rest)$/);
    assert.ok(seconds > 0 && seconds < 1);
  }
  assert.deepEqual(sounds.map(({ at }) => at), sounds.map(({ at }) => at).toSorted((a, b) => a - b));
  // A smiley takes two places of a string and no time.
  assert.equal(sounds.at(-1).at, text.indexOf('好'));
  assert.equal(sounds.filter(({ at }) => text.startsWith('😀', at)).length, 0);
});

test('Other scripts still move the mouth, once for each letter that can be a syllable', () => {
  assert.equal(soundsOf('안녕하세요', 'ko-KR').filter(({ shape }) => 'aiueo'.includes(shape)).length, 5);
  assert.ok(soundsOf('привет', 'ru-RU').length >= 2);
});

test('A text without anything to say has no sounds', () => {
  for (const text of ['', '   ', '😀', '\n']) assert.deepEqual(soundsOf(text, 'zh-TW').filter(({ shape }) => shape !== 'rest'), []);
});

test('No character spoils the mouth, however rare it is', () => {
  // One line for each block of characters, and each of them with a small kana behind it.
  for (const lang of ['zh-TW', 'ja-JP', 'en-US', 'ko-KR'])
    for (let first = 0; first < 0x10000; first += 0x40) {
      if (first >= 0xd800 && first < 0xe000) continue;
      const characters = Array.from({ length: 0x40 }, (_, i) => String.fromCharCode(first + i)),
        sounds = soundsOf(characters.join('') + characters.join('ャ'), lang);
      const wrong = sounds.find(({ shape, seconds }) => !/^(?:[aiueonmfc]|rest)$/.test(shape) || !(seconds > 0 && seconds < 9));
      assert.equal(wrong, undefined, `${lang} ${first.toString(16)}`);
      const track = createMouthTrack(sounds),
        mouth = track.at(track.seconds / 2);
      assert.ok(Object.values(mouth).every(Number.isFinite), first.toString(16));
    }
  assert.equal(shapes('ヷヸヹヺ', 'ja-JP'), 'f a f i f e f o');
});
