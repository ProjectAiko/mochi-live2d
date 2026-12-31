import test from 'node:test';
import assert from 'node:assert/strict';
import { groupVoices, shortName, usualVoice } from '../src/voice-list.js';

const voice = (lang, name, isOnline = false) => ({ id: name, name, lang, isOnline });
const JAPANESE = [
  { id: 'chibi:mio', name: 'Mio', lang: 'ja-JP', isOnline: false, isMade: true },
  { id: 'chibi:yamato', name: 'Yamato', lang: 'ja-JP', isOnline: false, isMade: true },
];
const ODD = ['Eddy', 'Flo', 'Grandma', 'Reed', 'Sandy'];
// What these browsers list, or a part of it.
const MAC = [
  ...JAPANESE,
  ...['Albert', 'Bad News', 'Zarvox', 'Fred', 'Samantha'].map((name) => voice('en-US', name)),
  ...[['zh-TW', '中文（台灣）'], ['zh-CN', '中文（中國大陸）'], ['ja-JP', '日文（日本）']].flatMap(([lang, label]) =>
    ODD.map((name) => voice(lang, `${name} (${label})`))),
  voice('zh-TW', '美佳'), voice('zh-CN', '婷婷'), voice('ja-JP', 'Kyoko'), voice('it-IT', 'Alice'), voice('yue-HK', '善怡'),
];
const EDGE = [
  ...JAPANESE,
  voice('zh-TW', 'Microsoft HsiaoChen Online (Natural) - Chinese (Taiwan)', true),
  voice('zh-TW', 'Microsoft Hanhan - Chinese (Traditional, Taiwan)'),
  voice('ja-JP', 'Microsoft Nanami Online (Natural) - Japanese (Japan)', true),
  voice('en-US', 'Microsoft Zira - English (United States)'),
];

test('The usual voice speaks the language of the system and stays on this computer', () => {
  const usual = (voices, ...languages) => usualVoice(voices, languages).name;
  assert.equal(usual(MAC, 'zh-TW'), '美佳');
  assert.equal(usual(MAC, 'zh-Hant-TW', 'ja-TW'), '美佳');
  assert.equal(usual(MAC, 'zh-CN'), '婷婷');
  assert.equal(usual(MAC, 'en'), 'Samantha');
  assert.equal(usual(MAC, 'ja'), 'Mio', 'its sound comes with the length of every phone');
  assert.equal(usual(MAC, 'it-IT'), 'Alice', 'also one that the page does not speak itself');
  assert.equal(usual(EDGE, 'zh-TW'), 'Microsoft Hanhan - Chinese (Traditional, Taiwan)');
});

test('Without a voice for the first language of the system the next one counts, and in the end English', () => {
  const usual = (voices, ...languages) => usualVoice(voices, languages).name;
  assert.equal(usual(MAC, 'de-DE', 'it-IT', 'en-US'), 'Alice');
  assert.equal(usual(MAC, 'de-DE'), 'Samantha');
  assert.equal(usual(EDGE, 'fr-FR'), 'Microsoft Zira - English (United States)');
  assert.equal(usual([...JAPANESE, voice('fr-FR', 'Thomas'), voice('en-GB', 'Daniel')], 'de'), 'Daniel');
  assert.equal(usual(MAC), 'Samantha', 'nobody knows the language');
});

test('Without such a voice another one has to do', () => {
  assert.equal(usualVoice(JAPANESE, ['zh-TW']).id, 'chibi:mio');
  const online = voice('zh-TW', 'Google 國語（臺灣）', true);
  assert.equal(usualVoice([...JAPANESE, online], ['zh-TW']).name, 'Mio', 'a text only leaves this computer if somebody wants that');
  assert.equal(usualVoice([...JAPANESE, online, voice('zh-CN', '婷婷')], ['zh-TW']).name, '婷婷');
  assert.equal(usualVoice([...JAPANESE, voice('en-GB', 'Daniel'), voice('fr-FR', 'Thomas')], ['en']).name, 'Daniel');
  assert.equal(usualVoice([], ['en']), undefined);
});

test('The voices are listed by language, first the one of the page', () => {
  const groups = groupVoices(MAC, 'zh-TW');
  assert.deepEqual(groups.map(({ lang, isMade }) => (isMade ? 'made' : lang)), ['zh-TW', 'made', 'zh-CN', 'ja-JP', 'en-US', 'it-IT', 'yue-HK']);
  assert.deepEqual(groups[0].voices.map(({ name }) => name).slice(0, 2), ['美佳', 'Eddy (中文（台灣）)']);
  assert.deepEqual(groups[1].voices.map(({ name }) => name), ['Mio', 'Yamato']);
  assert.equal(groups[4].voices[0].name, 'Samantha');
  assert.equal(groups.flatMap(({ voices }) => voices).length, MAC.length, 'none of them gets lost');
  assert.equal(groupVoices(MAC, 'ja')[0].isMade, true);
});

test('The usual country of a language comes before the others', () => {
  const voices = ['en-AU', 'en-GB', 'en-US', 'zh-HK', 'zh-CN'].map((lang) => voice(lang, lang));
  assert.deepEqual(groupVoices(voices, 'ja').map(({ lang }) => lang), ['zh-CN', 'zh-HK', 'en-US', 'en-AU', 'en-GB']);
});

test('Voices that send the text away come after the others', () => {
  assert.deepEqual(groupVoices(EDGE, 'zh-TW')[0].voices.map(({ isOnline }) => isOnline), [false, true]);
});

test('Names are short enough for a menu', () => {
  assert.equal(shortName('Microsoft HsiaoChen Online (Natural) - Chinese (Taiwan)'), 'Microsoft HsiaoChen');
  assert.equal(shortName('Microsoft Hanhan - Chinese (Traditional, Taiwan)'), 'Microsoft Hanhan');
  assert.equal(shortName('Google 國語（臺灣）'), 'Google 國語');
  assert.equal(shortName('Eddy (中文（台灣）)'), 'Eddy');
  assert.equal(shortName('Google US English'), 'Google US English');
  assert.equal(shortName('美佳'), '美佳');
  assert.equal(shortName('(…)'), '(…)', 'there is always something to read');
});

test('Languages are told apart however a browser writes them', () => {
  const [group] = groupVoices([voice('en-US', 'A'), voice('cmn-Hant-TW', 'B'), voice('???', 'C')], 'zh-TW');
  assert.equal(group.voices[0].name, 'B');
  assert.equal(usualVoice([voice('zh', 'plain'), voice('zh-TW', 'here')], ['zh-CN']).name, 'plain');
});
