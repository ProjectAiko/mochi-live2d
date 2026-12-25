import test from 'node:test';
import assert from 'node:assert/strict';
import { createMicrophone } from '../src/microphone.js';
import { vowelOf } from '../src/vowels.js';
import { createMicrophones } from './fake-microphone.js';
import { hum, PEOPLE, speak } from './fake-voice.js';
import { measure } from './measure.js';

const FRAME = 1 / 60;

// Opens a microphone that hears a sound, and tells the mouth for every picture until the end of it.
async function listen(sound, { rate = 48000, frame = FRAME, sensitivity } = {}) {
  const { browser, contexts } = createMicrophones(sound, { rate }),
    microphone = createMicrophone(browser),
    mouths = [];
  await microphone.open();
  for (let time = 0; time <= sound.length / rate; time += frame) {
    contexts[0].currentTime = time;
    mouths.push({ time, ...microphone.listen(sensitivity) });
  }
  return mouths;
}
const during = (mouths, from, to) => mouths.filter(({ time }) => time >= from && time < to);
const shareOf = (mouths, vowel) => mouths.filter((mouth) => vowelOf(mouth) === vowel).length / mouths.length;

test('The mouth follows the vowels that somebody says, and closes between them', async () => {
  for (const person of [PEOPLE[1], PEOPLE[3]]) {
    const shapes = [...'aiueo'].flatMap((vowel) => [['rest', 0.4], [vowel, 0.5]]),
      mouths = await listen(speak([...shapes, ['rest', 0.4]], person));
    [...'aiueo'].forEach((vowel, n) => {
      const start = n * 0.9 + 0.4;
      assert.ok(shareOf(during(mouths, start + 0.12, start + 0.45), vowel) > 0.8, `${vowel} of a voice with ${person.pitch} Hz`);
      assert.ok(during(mouths, start - 0.2, start).every(({ open }) => open === 0), `before ${vowel}`);
    });
  }
});

test('A microphone may have any number of samples, and the page any number of pictures', async () => {
  const shapes = [['rest', 0.3], ['a', 0.4], ['rest', 0.3], ['i', 0.4]];
  for (const [rate, frame] of [[16000, 1 / 60], [44100, 1 / 144], [48000, 1 / 24], [96000, 1 / 10]]) {
    const mouths = await listen(speak(shapes, { rate }), { rate, frame });
    assert.ok(shareOf(during(mouths, 0.45, 0.68), 'a') > 0.8, `a at ${rate} Hz`);
    assert.ok(shareOf(during(mouths, 1.15, 1.38), 'i') > 0.8, `i at ${rate} Hz`);
  }
});

test('Silence and the noise of a room keep the mouth closed', async () => {
  for (const noise of [0, 0.001, 0.01]) {
    const mouths = await listen(speak([['rest', 3]], { noise }));
    assert.ok(mouths.every(({ open }) => open === 0), `noise: ${noise}`);
  }
});

test('A cable that hums does not open the mouth, and a voice next to it does', async () => {
  for (const pitch of [100, 220]) {
    const words = speak([['rest', 2], ['a', 0.6], ['rest', 0.4]]),
      noise = hum(3, { pitch, over: pitch === 100 ? 20 : 1 }),
      mouths = await listen(words.map((value, n) => value + noise[n]));
    assert.ok(during(mouths, 0.1, 1.95).every(({ open }) => open < 0.05), `${pitch} Hz alone`);
    assert.ok(shareOf(during(mouths, 2.15, 2.55), 'a') > 0.8, `a voice next to ${pitch} Hz`);
    assert.ok(during(mouths, 2.8, 3).every(({ open }) => open < 0.05), `${pitch} Hz after the voice`);
  }
});

test('The meter shows every sound, also one that does not move the mouth', async () => {
  const quiet = await listen(speak([['rest', 1]], { noise: 0.0001 })),
    fan = await listen(speak([['rest', 1]], { noise: 0.03 })),
    word = await listen(speak([['rest', 0.6], ['a', 0.4], ['rest', 1]]));
  assert.equal(quiet.at(-1).loud, 0);
  assert.ok(fan.at(-1).loud > 0.3 && fan.at(-1).open === 0, `${fan.at(-1).loud}`);
  assert.ok(during(word, 0.8, 1).every(({ loud }) => loud > 0.6 && loud <= 1));
  assert.ok(word.at(-1).loud < 0.1);
});

test('A sample that is no number is only a short silence', async () => {
  const sound = speak([['rest', 0.6], ['a', 0.6]]);
  sound[30000] = NaN;
  const mouths = await listen(sound);
  assert.ok(mouths.every(({ open, round, mouthW }) => Number.isFinite(open + round + mouthW)));
  assert.equal(vowelOf(mouths.at(-1)), 'a');
});

test('A page that was busy for a while goes on with what is said now', async () => {
  const sound = speak([['rest', 0.6], ['a', 1.4], ['i', 1]]),
    { browser, contexts } = createMicrophones(sound),
    microphone = createMicrophone(browser);
  await microphone.open();
  for (const time of [0.2, 0.4, 0.6, 0.8]) {
    contexts[0].currentTime = time;
    microphone.listen();
  }
  contexts[0].currentTime = 2.8;
  assert.equal(vowelOf(microphone.listen()), 'i');
  // Nobody wants to wait until it has heard everything that was said in the meantime.
  contexts[0].currentTime = 300;
  const { ms } = measure(() => microphone.listen());
  assert.ok(ms < 300, `it took ${ms} ms`);
});

test('It takes little time to listen', async () => {
  const sound = speak([['a', 1], ['i', 1], ['u', 1]]),
    { browser, contexts } = createMicrophones(sound),
    microphone = createMicrophone(browser);
  await microphone.open();
  const { ms } = measure(() => {
    for (let time = 0; time < 3; time += FRAME) {
      contexts[0].currentTime = time;
      microphone.listen();
    }
  });
  assert.ok(ms < 300, `three seconds took ${ms} ms`);
});

test('Closing gives the microphone back at once, even while it is still being opened', async () => {
  const { browser, contexts, streams } = createMicrophones(),
    microphone = createMicrophone(browser);
  const opening = microphone.open();
  assert.equal(microphone.state, 'opening');
  microphone.close();
  assert.equal(await opening, false);
  assert.equal(microphone.state, 'closed');
  assert.ok(streams[0].isStopped);

  assert.equal(await microphone.open(), true);
  assert.equal(microphone.state, 'open');
  microphone.close();
  assert.ok(streams[1].isStopped && contexts.at(-1).isClosed);
  assert.equal(microphone.listen(), null);
});

test('Closing while the sound begins gives the microphone back as well', async () => {
  const { browser, streams, contexts } = createMicrophones(undefined, { state: 'suspended' });
  let begin;
  browser.AudioContext.prototype.resume = () => new Promise((resolve) => (begin = resolve));
  const microphone = createMicrophone(browser),
    opening = microphone.open();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(microphone.state, 'opening');
  microphone.close();
  begin();
  assert.equal(await opening, false);
  assert.equal(microphone.state, 'closed');
  assert.ok(streams[0].isStopped && contexts[0].isClosed);
});

test('An old request that fails does not close a newer one', async () => {
  const { browser } = createMicrophones(),
    { mediaDevices } = browser.navigator,
    ask = mediaDevices.getUserMedia;
  let fail;
  mediaDevices.getUserMedia = () => new Promise((_, reject) => (fail = reject));
  const microphone = createMicrophone(browser),
    old = microphone.open();
  microphone.close();
  mediaDevices.getUserMedia = ask;
  assert.equal(await microphone.open(), true);
  fail(new Error('Permission denied'));
  assert.equal(await old, false);
  assert.equal(microphone.state, 'open');
});

test('A second request does not ask for the microphone again', async () => {
  const { browser, asked } = createMicrophones(),
    microphone = createMicrophone(browser),
    answers = await Promise.all([microphone.open(), microphone.open()]);
  assert.deepEqual(answers, [true, false]);
  assert.equal(await microphone.open(), false);
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].audio, { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
});

test('A browser that says no, or has no microphone, leaves nothing open', async () => {
  const no = createMicrophones(undefined, { refuse: Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }) }),
    refused = createMicrophone(no.browser);
  await assert.rejects(refused.open(), /Permission denied/);
  assert.equal(refused.state, 'closed');
  await assert.rejects(createMicrophone({ navigator: {} }).open(), /no-microphone/);
  const { browser } = createMicrophones();
  await assert.rejects(createMicrophone({ navigator: browser.navigator }).open(), /no-sound/);
});

test('A sound that cannot be read gives the microphone back', async () => {
  const { browser, streams, contexts } = createMicrophones();
  browser.AudioContext.prototype.createMediaStreamSource = () => {
    throw new Error('different rates');
  };
  const microphone = createMicrophone(browser);
  await assert.rejects(microphone.open(), /different rates/);
  assert.ok(streams[0].isStopped && contexts[0].isClosed);
});

test('A microphone that is unplugged is closed, and the page gets to know it', async () => {
  const { browser, contexts, streams } = createMicrophones();
  let lost = 0;
  const microphone = createMicrophone(browser, { onLost: () => lost++ });
  await microphone.open();
  streams[0].end();
  assert.equal(microphone.state, 'closed');
  assert.ok(contexts[0].isClosed);
  assert.equal(lost, 1);

  await microphone.open();
  streams[0].end();
  assert.equal(microphone.state, 'open', 'an old one has nothing to say any more');
  assert.equal(lost, 1);
});

test('The mouth is closed while the browser takes the sound away, and goes on afterwards', async () => {
  const { browser, contexts } = createMicrophones(speak([['rest', 0.6], ['a', 3]])),
    microphone = createMicrophone(browser);
  await microphone.open();
  const [context] = contexts,
    hearUntil = (time) => {
      context.currentTime = time;
      return microphone.listen();
    };
  assert.ok([0.3, 0.6, 0.9].map(hearUntil).at(-1).open > 0.5);
  let asked = 0;
  context.resume = () => new Promise(() => asked++);
  for (const time of [1.2, 1.8]) {
    context.state = 'interrupted';
    asked = 0;
    for (let n = 0; n < 50; n++) assert.equal(microphone.listen().open, 0);
    assert.equal(asked, 1);
    context.state = 'running';
    assert.ok([time, time + 0.3].map(hearUntil).at(-1).open > 0.5);
  }
});

test('A browser that does not give the sound back at the first request is asked again', async () => {
  const { browser, contexts } = createMicrophones(),
    microphone = createMicrophone(browser);
  await microphone.open();
  for (const answer of [() => Promise.resolve(), () => Promise.reject(new Error('not yet'))]) {
    let asked = 0;
    contexts[0].state = 'interrupted';
    contexts[0].resume = () => {
      asked++;
      return answer();
    };
    for (let n = 0; n < 3; n++) {
      microphone.listen();
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(asked, 3);
  }
});

test('A browser that never begins with the sound does not keep the microphone', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { browser, streams } = createMicrophones(undefined, { state: 'suspended' });
  browser.AudioContext.prototype.resume = () => new Promise(() => {});
  const microphone = createMicrophone(browser),
    failed = assert.rejects(microphone.open(), /no-start/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(microphone.state, 'opening');
  t.mock.timers.tick(30000);
  await failed;
  assert.equal(microphone.state, 'closed');
  assert.ok(streams[0].isStopped);
});
