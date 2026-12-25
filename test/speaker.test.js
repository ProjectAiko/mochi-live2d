import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeaker } from '../src/speaker.js';
import { neutral } from '../src/motion.js';

const WIDE = { open: 0.8, round: 0, mouthW: 0.3 };
const FRAME = 1 / 60;

// A voice that says nothing. A test tells it what happens to each line.
function openSpeaker({ refuses, read } = {}) {
  const lines = [],
    fails = [],
    changes = [];
  const speaker = createSpeaker({
    say(text, events) {
      const line = { text, ...events, isStopped: false, shape: WIDE };
      lines.push(line);
      if (refuses) events.onFail(refuses);
      return { mouth: () => line.shape, stop: () => (line.isStopped = true) };
    },
    read,
    onChange: () => changes.push([speaker.state, speaker.text]),
    onFail: (reason) => fails.push(reason),
  });
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += FRAME) speaker.step(FRAME);
  };
  return { speaker, lines, fails, changes, run };
}

test('A text is said line by line, each after the one before it', () => {
  const { speaker, lines, changes } = openSpeaker();
  assert.equal(speaker.say('你好！今天天氣很好。'), true);
  assert.deepEqual(lines.map(({ text }) => text), ['你好！']);
  lines[0].onStart();
  lines[0].onEnd();
  lines[1].onStart();
  assert.deepEqual(lines.map(({ text }) => text), ['你好！', '今天天氣很好。']);
  lines[1].onEnd();
  assert.deepEqual(changes, [
    ['preparing', '你好！'], ['speaking', '你好！'],
    ['preparing', '今天天氣很好。'], ['speaking', '今天天氣很好。'], ['quiet', ''],
  ]);
});

test('A text that comes while another one is said waits for its turn', () => {
  const { speaker, lines } = openSpeaker();
  speaker.say('一。');
  speaker.say('二。');
  assert.equal(lines.length, 1);
  lines[0].onEnd();
  assert.deepEqual(lines.map(({ text }) => text), ['一。', '二。']);
});

test('The mouth goes over to the voice when that is heard, and back to the pose afterwards', () => {
  const { speaker, lines, run } = openSpeaker();
  const pose = { ...neutral, yaw: 5, open: 0.1, mouthW: -0.4 };
  assert.equal(speaker.cover(pose), pose, 'nothing changes while nobody speaks');
  speaker.say('啊。');
  run(0.1);
  assert.equal(speaker.cover(pose), pose, 'a voice that is not heard yet moves nothing');
  lines[0].onStart();
  speaker.step(FRAME);
  const { open } = speaker.cover(pose);
  assert.ok(open > 0.1 && open < 0.6, 'it opens on the way');
  run(0.3);
  const spoken = speaker.cover(pose);
  for (const [key, value] of Object.entries(WIDE)) assert.ok(Math.abs(spoken[key] - value) < 1e-3, key);
  assert.equal(spoken.yaw, 5);
  assert.equal(pose.open, 0.1, 'the pose itself stays as it is');
  lines[0].onEnd();
  run(0.3);
  assert.equal(speaker.cover(pose), pose);
});

test('Stopping is heard at once and forgets the lines that wait', () => {
  const { speaker, lines, run } = openSpeaker();
  speaker.say('一。二。');
  lines[0].onStart();
  run(0.2);
  speaker.stop();
  assert.deepEqual([lines[0].isStopped, speaker.state, speaker.text], [true, 'quiet', '']);
  lines[0].onEnd();
  lines[0].onFail('late');
  assert.equal(lines.length, 1);
  run(0.3);
  assert.equal(speaker.cover(neutral), neutral);
  speaker.stop();
  speaker.say('三。');
  assert.equal(lines[1].text, '三。');
});

test('A line that a voice cannot read is left out, and the next ones are said', () => {
  const { speaker, lines, fails } = openSpeaker();
  speaker.say('안녕！你好。');
  lines[0].onFail('unreadable');
  assert.deepEqual([fails, lines[1].text], [['unreadable'], '你好。']);
});

test('A voice that does not work at all ends everything, even if it says so at once', () => {
  const { speaker, lines, fails } = openSpeaker({ refuses: 'no-voice' });
  speaker.say('一。二。');
  assert.deepEqual([fails, lines.length, speaker.state], [['no-voice'], 1, 'quiet']);
  const late = openSpeaker();
  late.speaker.say('一。二。');
  late.lines[0].onFail('not-allowed');
  assert.deepEqual([late.fails, late.lines.length, late.speaker.state], [['not-allowed'], 1, 'quiet']);
});

test('Only what can be said is said', () => {
  const { speaker, lines } = openSpeaker();
  assert.equal(speaker.say('😀'), false);
  assert.equal(speaker.say('  '), false);
  assert.equal(speaker.state, 'quiet');
  speaker.say('😀 你好。');
  assert.equal(lines.length, 1);
});

test('A text of many sentences is said to its end, and so is the next one', () => {
  const { speaker, lines } = openSpeaker();
  const sentences = Array.from({ length: 300 }, (_, i) => `這是第${i + 1}句。`);
  speaker.say(sentences.join(''));
  speaker.say('說完了。');
  while (speaker.state !== 'quiet') lines.at(-1).onEnd();
  assert.deepEqual(lines.map(({ text }) => text), [...sentences, '說完了。']);
});

test('A very long text does not keep the page busy', () => {
  const { speaker } = openSpeaker();
  const begin = performance.now();
  speaker.say('好。'.repeat(1e6));
  assert.ok(performance.now() - begin < 500);
});

test('A slow voice gets shorter lines', () => {
  const { speaker, lines } = openSpeaker();
  speaker.say('好'.repeat(50), 0.5);
  assert.equal(lines[0].text.length, 25);
});

// Each letter is a line, and a dot is one without words.
const spell = (text) =>
  [...text].map((letter) => ({ text: letter, spoken: letter === '.' ? '' : letter, face: 'smile', act: null }));

test('The line that is heard is known with everything that belongs to it', () => {
  const { speaker, lines } = openSpeaker({ read: spell });
  assert.equal(speaker.line, null);
  speaker.say('ab');
  assert.equal(speaker.line, null, 'nobody hears it yet');
  lines[0].onStart();
  assert.deepEqual(speaker.line, { text: 'a', spoken: 'a', face: 'smile', act: null });
  assert.equal(speaker.line, speaker.line, 'it stays the same object');
  lines[0].onEnd();
  assert.equal(speaker.line, null);
});

test('A line without words takes a moment and needs no voice', () => {
  const { speaker, lines, changes, run } = openSpeaker({ read: spell });
  assert.equal(speaker.say('.a'), true);
  assert.deepEqual([speaker.state, speaker.line.text, lines.length], ['speaking', '.', 0]);
  run(0.8);
  assert.equal(speaker.cover(neutral).open, 0, 'the mouth stays closed');
  assert.equal(lines.length, 0);
  run(0.4);
  assert.deepEqual([speaker.state, lines[0].text], ['preparing', 'a']);
  speaker.stop();
  speaker.say('.');
  speaker.stop();
  run(2);
  assert.deepEqual([speaker.state, lines.length, changes.at(-1)], ['quiet', 1, ['quiet', '']]);
});
