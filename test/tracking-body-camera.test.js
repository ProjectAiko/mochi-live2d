import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createBodyCamera } from '../src/tracking-body-camera.js';
import { bodySeen } from './fake-body.js';
import { createPoseLibrary, createWorkers } from './fake-watcher.js';

const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
// The picture of a camera, 640 by 360 dots of one color.
const makeVideo = (width = 640, height = 360) => {
  const video = createCanvas(width, height);
  video.getContext('2d').fillStyle = '#3366cc';
  video.getContext('2d').fillRect(0, 0, width, height);
  return Object.assign(video, { videoWidth: width, videoHeight: height });
};
const ASPECT = 360 / 640;
const standing = (body = {}) => bodySeen({ aspect: ASPECT, ...body });

// A camera with somebody in front of it. `run` shows so many pictures, and
// returns what they had to tell.
function openBody(first = standing()) {
  const seen = { body: first },
    browser = createWorkers(createPoseLibrary(seen)),
    body = createBodyCamera(createCanvas, browser.globals),
    video = makeVideo();
  let now = 0;
  const ask = (gap = 100) => body.watch(video, (now += gap), { bodyGain: 1 });
  async function run(pictures, points = seen.body) {
    seen.body = points;
    const news = [];
    for (let i = 0; i < pictures; i++) {
      news.push(ask());
      await browser.settle();
    }
    return news.filter(Boolean);
  }
  // Pictures come in, and nothing comes back.
  function stall(seconds) {
    const news = Array.from({ length: seconds * 10 }, () => ask());
    return news.filter(Boolean);
  }
  return { body, seen, run, ask, stall, video, ...browser };
}

test('Raised arms of somebody in front of the camera raise those of the character', async () => {
  const { body, run, settle } = openBody();
  assert.deepEqual([body.state, body.pose], ['off', null]);
  body.start();
  assert.equal(body.state, 'loading');
  await settle();
  await run(1);
  assert.deepEqual([body.state, body.points], ['loading', null], 'the first answer is late, so it is about the past');
  await run(1);
  assert.equal(body.state, 'ready');
  assert.equal(body.pose, null, 'nobody knows yet how somebody sits');
  await run(14);
  near(body.pose.armR, 0, 1e-6);
  await run(1, standing({ arms: { Left: { upper: 90 } } }));
  near(body.pose.armR, 45, 0.5);
  near(body.pose.armL, 0, 0.5);
  await run(5, standing({ arms: { Left: { upper: 90, fore: 180 } } }));
  near(body.pose.elbowR, 100, 0.5);
  near(body.pose.elbowL, 0, 0.5);
  await run(10, standing({ lean: 5 }));
  near(body.leaning, 5, 0.1);
});

test('A hand counts as soon as it comes into the picture, although the model takes its time', async () => {
  const handsBelow = standing({ unseen: ['Left wrist', 'Right wrist'] }),
    { body, run, settle } = openBody(handsBelow);
  body.start();
  await settle();
  await run(16);
  near(body.pose.elbowR, 0, 1e-6);
  // Every picture changes the scores of the model by a tenth only.
  let visibility = 0.1;
  const waving = () => {
    visibility += (1 - visibility) * 0.1;
    const points = standing({ arms: { Left: { upper: 35, fore: 175 } }, unseen: ['Right wrist'] });
    points[15] = { ...points[15], visibility };
    return points;
  };
  for (let i = 0; i < 4; i++) await run(1, waving());
  assert.ok(visibility < 0.5);
  assert.ok(body.pose.elbowR > 110, `the elbow is at ${body.pose.elbowR}`);
  near(body.pose.elbowL, 0, 1e-6);
  assert.ok(body.points[15].visibility > 0.8, 'and the picture shows that it is seen');
  await run(3, handsBelow);
  assert.ok(body.points[15].visibility < 0.3);
});

test('A model that starts again has other scores than the one before', async () => {
  const { body, run, settle } = openBody();
  for (const unseen of [[], ['Left wrist']]) {
    body.start();
    await settle();
    await run(2, standing({ unseen }));
    near(body.points[15].visibility, unseen.length ? 0.1 : 1, 1e-6, `${unseen}`);
    body.stop();
  }
});

test('A calibration takes how somebody sits now, and a new camera finds it out by itself', async () => {
  const { body, run, settle } = openBody();
  body.start();
  await settle();
  await run(15);
  const leaning = standing({ lean: 6 });
  await run(15, leaning);
  near(body.pose.lean, 6, 0.1);
  body.calibrate();
  await run(1);
  near(body.pose.lean, 0, 0.1);
  body.restart();
  assert.deepEqual([body.pose, body.leaning], [null, 0]);
  assert.equal(body.state, 'ready', 'nobody has looked for the shoulders yet');
  await run(15, standing());
  near(body.pose.lean, 0, 0.1);
});

test('Turning it off lets go of the arms at once', async () => {
  const { body, run, workers, settle } = openBody(standing({ arms: { Left: { upper: 90 } } }));
  body.start();
  await settle();
  await run(16);
  assert.ok(body.pose.armR > 40);
  body.stop();
  assert.deepEqual([body.state, body.pose, body.leaning, workers[0].isStopped], ['off', null, 0, true]);
  assert.deepEqual(await run(40), []);
});

test('A model that breaks lets go of the arms, and says so once', async () => {
  const { body, seen, run, settle } = openBody(standing({ arms: { Left: { upper: 90 } } }));
  body.start();
  await settle();
  await run(16);
  seen.error = 'context lost';
  assert.deepEqual(await run(5), ['failed']);
  assert.deepEqual([body.state, body.reason, body.pose], ['failed', 'context lost', null]);
  seen.error = null;
  body.start();
  await settle();
  assert.equal(body.reason, '');
  await run(15);
  assert.equal(body.state, 'ready');
});

test('A failure from before is not told again while the next try is on its way', async () => {
  const { body, seen, run, settle } = openBody();
  seen.isOffline = true;
  body.start();
  await settle();
  assert.equal(body.state, 'failed');
  // The camera was closed in the meantime, so nobody has asked what is new.
  seen.isOffline = false;
  body.start();
  assert.deepEqual(await run(15), []);
  assert.equal(body.state, 'ready');
});

test('A model that never gets ready counts as one that has failed', async () => {
  for (const isLoaded of [false, true]) {
    const { body, seen, ask, stall, settle } = openBody();
    if (!isLoaded) seen.loading = new Promise(() => {});
    body.start();
    await settle();
    // The time that the tab was hidden does not count.
    ask();
    ask(600_000);
    assert.deepEqual(stall(100), [], 'a slow line needs its time');
    assert.equal(body.state, 'loading');
    assert.deepEqual(stall(30), ['failed']);
    assert.deepEqual([body.state, body.reason], ['failed', 'timeout']);
  }
});

test('A model that stops answering keeps neither the arms up nor a face enlarged', async () => {
  const { body, run, stall, video, settle } = openBody(standing({ size: 0.1, arms: { Left: { upper: 90 } } }));
  body.start();
  await settle();
  await run(16);
  assert.ok(body.enlarge(video));
  stall(3.5);
  assert.ok(body.pose.armR > 40, 'a slow computer needs its time');
  stall(5);
  assert.deepEqual([body.pose, body.state], [null, 'hidden']);
  assert.equal(body.enlarge(video), null, 'the head may be anywhere now');
});

test('A computer that needs seconds for every picture still moves the arms', async () => {
  const { body, seen, stall, settle } = openBody();
  body.start();
  await settle();
  const answers = async (count) => {
    for (let i = 0; i < count; i++) {
      stall(3);
      await settle();
    }
  };
  await answers(4);
  near(body.pose.armR, 0, 0.5);
  seen.body = standing({ arms: { Left: { upper: 90 } } });
  await answers(2);
  near(body.pose.armR, 45, 0.5);
  assert.equal(body.state, 'ready');
});

test('Nobody gets lost while the tab is hidden', async () => {
  const { body, ask, run, stall, settle } = openBody(standing({ arms: { Left: { upper: 90 } } }));
  body.start();
  await settle();
  await run(16);
  assert.equal(ask(60_000), null);
  assert.deepEqual(stall(1), []);
  assert.equal(body.state, 'ready');
  assert.ok(body.pose.armR > 40);
  await settle();
  await run(3, standing());
  near(body.pose.armR, 0, 0.5, 'and what happened since then counts at once');
});

test('A picture from before a restart does not count any more', async () => {
  const { body, ask, run, settle } = openBody();
  body.start();
  await settle();
  await run(15);
  ask();
  body.restart();
  await settle();
  assert.equal(body.points, null);
  await run(1);
  assert.ok(body.points);
});

test('Somebody without shoulders is told once, after a while', async () => {
  const { body, run, settle } = openBody(null);
  body.start();
  await settle();
  assert.deepEqual(await run(25), []);
  assert.deepEqual(await run(60), ['hidden']);
  body.restart();
  assert.deepEqual(await run(40), ['hidden'], 'and again for the next camera');
  body.restart();
  await run(20, standing());
  assert.deepEqual(await run(80, null), [], 'somebody who leaves knows why');
});

test('Whoever was missing before may be there when the camera starts again', async () => {
  const { body, run, ask, stall, settle } = openBody(null);
  body.start();
  await settle();
  await run(20);
  assert.equal(body.state, 'hidden');
  body.restart();
  assert.equal(ask(60_000), null, 'the minute without a camera does not count');
  assert.deepEqual([body.state, ...stall(3.5)], ['ready'], 'and no picture has shown yet that nobody is there');
});

test('On a slow computer a calibration waits for a picture of somebody who is ready', async () => {
  const { body, seen, stall, settle } = openBody();
  body.start();
  await settle();
  const answer = async (shown, seconds = 3) => {
    seen.body = standing(shown);
    stall(seconds);
    await settle();
  };
  for (let i = 0; i < 4; i++) await answer({});
  // The hand goes to the button, and back.
  await answer({ lean: 8 });
  near(body.pose.lean, 8, 0.1);
  seen.body = standing({ lean: 8 });
  stall(1.5);
  body.calibrate();
  await settle();
  near(body.pose.lean, 8, 0.1, 'this picture is from before the click');
  await answer({ lean: 2 });
  near(body.pose.lean, 0, 0.1);
  await answer({});
  near(body.pose.lean, -2, 0.1);
});

test('While the model loads nobody is missing', async () => {
  const { body } = openBody(null),
    video = makeVideo();
  body.start();
  const news = Array.from({ length: 80 }, (_, i) => body.watch(video, i * 100, { bodyGain: 1 }));
  assert.deepEqual(news.filter(Boolean), []);
});

test('A face far away is enlarged, and what is found there belongs to the whole picture', async () => {
  const { body, run, video, settle } = openBody(standing({ size: 0.4 }));
  assert.equal(body.enlarge(video), null);
  body.start();
  await settle();
  await run(2);
  assert.equal(body.enlarge(video), null, 'somebody at a desk is large enough');
  await run(1, standing({ size: 0.1, x: 0.03 }));
  const { picture, toWhole } = body.enlarge(video);
  assert.deepEqual([picture.width, picture.height], [320, 320]);
  const { data } = picture.getContext('2d').getImageData(0, 160, 320, 1);
  assert.deepEqual([...data.slice(-4)], [0x33, 0x66, 0xcc, 255]);
  assert.equal(data[3], 0, 'beyond the edge of the picture there is nothing');
  const { points } = toWhole({ points: [{ x: 0.5, y: 0.5, z: 0 }] });
  near(points[0].x, 0.03, 0.002);
  // One picture without a body changes nothing.
  await run(15, standing({ size: 0.1 }));
  await run(1, null);
  assert.ok(body.enlarge(video));
  await run(20, null);
  assert.equal(body.enlarge(video), null, 'nobody is there any more');
});
