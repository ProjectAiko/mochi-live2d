import test from 'node:test';
import assert from 'node:assert/strict';
import { createSentences } from '../src/chat-sentences.js';

// What is handed on while a text arrives in these pieces, and what only when it is over.
function hear(...pieces) {
  const said = [],
    sentences = createSentences((text) => said.push(text));
  for (const piece of pieces) sentences.add(piece);
  const early = said.length;
  sentences.finish();
  return { early: said.slice(0, early), late: said.slice(early) };
}

test('A sentence is handed on as soon as the next one begins', () => {
  assert.deepEqual(hear('你', '好！', '今天', '天氣很好。'), { early: ['你好！'], late: ['今天天氣很好。'] });
  assert.deepEqual(hear('こんにちは。元気？'), { early: ['こんにちは。'], late: ['元気？'] });
  assert.deepEqual(hear('Hello there! How', ' are you?'), { early: ['Hello there!'], late: [' How are you?'] });
});

test('Several sentences that arrive together are handed on together', () => {
  assert.deepEqual(hear('一。二。三'), { early: ['一。二。'], late: ['三'] });
});

test('The marks and quotes behind a sentence stay with it, even if they come later', () => {
  assert.deepEqual(hear('「真的', '！', '？', '」', '她說。'), { early: ['「真的！？」'], late: ['她說。'] });
  assert.deepEqual(hear('嗯…', '…', '好。'), { early: ['嗯……'], late: ['好。'] });
});

test('A dot only ends a sentence in front of a space', () => {
  assert.deepEqual(hear('It is 3', '.', '5 km', '.', ' Good.'), { early: ['It is 3.5 km.'], late: [' Good.'] });
  assert.deepEqual(hear('Well...', ' yes.'), { early: ['Well...'], late: [' yes.'] });
});

test('A tag stays with the sentence behind it, wherever it is cut', () => {
  assert.deepEqual(hear('好！[ha', 'ppy]你好。', '[nod]嗯。'), { early: ['好！', '[happy]你好。'], late: ['[nod]嗯。'] });
});

test('A mark with the end of a sentence in its name is not cut', () => {
  assert.deepEqual(hear('Good. [yay!', '] We did', ' it. Next'), { early: ['Good.', ' [yay!] We did it.'], late: [' Next'] });
  assert.deepEqual(hear('好。【太棒了！', '】走', '吧。然後'), { early: ['好。', '【太棒了！】走吧。'], late: ['然後'] });
  // An open bracket that is no mark does not cut the sentence in front of it either.
  assert.deepEqual(hear('He said [well. I', ' do not know'), { early: [], late: ['He said [well. I do not know'] });
});

test('A mark on a line of its own waits for the next sentence', () => {
  for (const pieces of [['Great! [sad]\nBut I', ' go.'], ['Great!', ' [sad]', '\n', 'But I go.']])
    assert.deepEqual(hear(...pieces), { early: ['Great!'], late: [' [sad]\nBut I go.'] });
  assert.deepEqual(hear('好。[nod]\n[happy]\n走'), { early: ['好。'], late: ['[nod]\n[happy]\n走'] });
});

test('Each line is a sentence, and blank ones say nothing', () => {
  assert.deepEqual(hear('一\n', '\n', '二\n'), { early: ['一\n\n'], late: ['二\n'] });
  assert.deepEqual(hear('  ', '\n'), { early: [], late: [] });
});

test('Nothing gets lost and nothing is said twice, however a text is cut', () => {
  const text = '[happy]你好！今天是 3.5 度……真的？「冷！」她說。Mr. Smith said "Hi!" to me.\n[yay!]\n好。[nod] 走吧[…';
  for (let size = 1; size < 12; size++) {
    const { early, late } = hear(...text.match(new RegExp(`[^]{1,${size}}`, 'g')));
    assert.equal([...early, ...late].join(''), text, 'in pieces of ' + size);
  }
});
