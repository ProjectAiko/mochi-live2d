import test from 'node:test';
import assert from 'node:assert/strict';
import { createStagePlayer } from '../src/stage-player.js';

const made = { samples: new Float32Array(10), rate: 8000 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

// The player of the page and the stage, which only write down what they are asked for.
function open(answer) {
  const asked = [];
  const player = {
    wake: () => asked.push('wake'),
    async play(sound, { volume, wait, onEnd }) {
      asked.push(['play', volume, wait]);
      return { seconds: () => 1.5, stop: () => asked.push('stop'), end: onEnd };
    },
  };
  const stage = {
    async say(sound, how) {
      asked.push(['say', sound === made, how]);
      return answer;
    },
    hush: () => asked.push('hush'),
  };
  return { player, stage, asked };
}

test('What OBS says is played here without a sound, which keeps the time', async () => {
  const { player, stage, asked } = open({ wait: 0.2 }),
    onEnd = () => asked.push('end');
  const playing = await createStagePlayer(player, stage).play(made, { volume: 0.6, opening: 1.2, onEnd });
  assert.deepEqual(asked, [['say', true, { volume: 0.6, opening: 1.2 }], ['play', 0, 0.2]]);
  assert.equal(playing.seconds(), 1.5);
  playing.stop();
  assert.deepEqual(asked.slice(2), ['stop', 'hush']);
});

test('What viewers would not hear in OBS is heard here', async () => {
  const { player, stage, asked } = open(null);
  const playing = await createStagePlayer(player, stage).play(made, { volume: 0.6, opening: 1.2 });
  playing.stop();
  assert.deepEqual(asked.slice(1), [['play', 0.6, undefined], 'stop']);
});

test('A line that is stopped before OBS has it ends there before the next one begins', async () => {
  const { player, stage, asked } = open({ wait: 0 }),
    answers = [],
    line = { volume: 0.6, opening: 1 };
  stage.say = (sound, { volume }) => {
    asked.push(['say', volume]);
    return new Promise((resolve) => answers.push(() => resolve({ wait: 0 })));
  };
  const voice = createStagePlayer(player, stage);
  // This is how a line stops that has been called off in the meantime.
  const first = voice.play(made, line).then((playing) => playing.stop()),
    second = voice.play(made, { ...line, volume: 0.3 });
  await settle();
  assert.deepEqual(asked, [['say', 0.6]], 'the second one waits');
  answers[0]();
  await first;
  await settle();
  assert.deepEqual(asked.slice(1), [['play', 0, 0], 'stop', 'hush', ['say', 0.3]]);
  answers[1]();
  await second;
});

test('A line that cannot be played does not hold up the next one', async () => {
  const { player, stage, asked } = open({ wait: 0 }),
    { play } = player,
    voice = createStagePlayer(player, stage);
  player.play = async () => {
    throw new Error('not-allowed');
  };
  await assert.rejects(voice.play(made, { volume: 0.6, opening: 1 }), /not-allowed/);
  assert.equal(asked.at(-1), 'hush', 'nobody would stop it in OBS otherwise');
  player.play = play;
  await voice.play(made, { volume: 0.6, opening: 1 });
  assert.deepEqual(asked.at(-1), ['play', 0, 0]);
});

test('A page without outputs plays everything itself', async () => {
  const { player, asked } = open(),
    alone = createStagePlayer(player);
  alone.wake();
  await alone.play(made, { volume: 0.6, opening: 1 });
  assert.deepEqual(asked, ['wake', ['play', 0.6, undefined]]);
});
