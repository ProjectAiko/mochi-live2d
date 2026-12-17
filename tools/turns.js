import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writeFile, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { PreviewMotion } from '../src/preview-motion.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import {
  turns,
  tourAngles,
  tourDuration,
  sweepYaw,
  sweepDuration,
} from '../src/turns.js';
const doc = JSON.parse(await readFile('dist/mochi.model.json', 'utf8'));
const textures = Object.fromEntries(
  await Promise.all(doc.parts.map(async (p) => [p.id, await loadImage(p.url)])),
);
if (doc.chin) textures.chin = await loadImage(doc.chin);
const render = createRenderer(doc, textures, createCanvas);
const still = new Dynamics().positions();
const w = 410,
  h = 480,
  board = createCanvas(w * 3, h * 3),
  c = board.getContext('2d');
for (const [id, key] of turns.entries()) {
  const x = (id % 3) * w,
    y = Math.floor(id / 3) * h;
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.fillStyle = id === 4 ? '#fbe9eb' : id % 2 ? '#fff8f3' : '#f4f0f9';
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, 6);
  c.scale(0.64, 0.64);
  c.translate(-874, 0);
  render(c, { ...neutral, yaw: key.yaw, pitch: key.pitch }, still);
  c.restore();
  c.fillStyle = '#6f5268';
  c.font = 'bold 14px Arial';
  c.fillText(
    (key.yaw > 0 ? '+' : '') +
      key.yaw +
      '° / ' +
      (key.pitch > 0 ? '+' : '') +
      key.pitch +
      '°',
    x + 14,
    y + 24,
  );
}
await writeFile('dist/Mochi-9.png', board.toBuffer('image/png'));
// Use the same fixed camera in each column: re-centring on the seam
// would hide the relative travel of the crown, eyes and ear tips.
function crownStudy() {
  const width = 472;
  const sheet = createCanvas(3 * width, 822);
  const g = sheet.getContext('2d');
  g.fillStyle = '#fffaf8';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = 'bold 20px Arial';
  g.textAlign = 'center';
  for (const [i, yaw] of [-30, 0, 30].entries()) {
    const left = i * width;
    g.fillStyle = '#844061';
    g.fillText((yaw > 0 ? '+' : '') + yaw + '°', left + width / 2, 29);
    for (const [top, height, scale, origin] of [
      [44, 222, 2.15, 159],
      [270, 548, 0.89, 20],
    ]) {
      g.save();
      g.beginPath();
      g.rect(left + 2, top, width - 4, height);
      g.clip();
      g.fillStyle = i === 1 ? '#fff1ee' : '#f2eef8';
      g.fillRect(left, top, width, height);
      g.translate(left + width / 2, top);
      g.scale(scale, scale);
      g.translate(-867, -origin);
      render(g, { ...neutral, yaw }, still);
      g.restore();
    }
  }
  return sheet.toBuffer('image/png');
}
await writeFile('dist/Mochi-crown.png', crownStudy());
if (process.argv.includes('--still')) process.exit(0);
async function movie(path, duration, angles, scale = 1) {
  const timeline = new PreviewMotion(),
    clip = { duration, sample: (t) => ({ ...neutral, ...angles(t) }) },
    fps = 24;
  const frame = createCanvas(640, 752),
    g = frame.getContext('2d');
  const video = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '640x752',
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-an',
      '-vcodec',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '16',
      '-movflags',
      '+faststart',
      path,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const finished = once(video, 'close');
  for (let i = 0; i < duration * fps; i++) {
    const pose = clip.sample(i / fps);
    const motion = timeline.at(clip, doc.groups, i / fps);
    g.fillStyle = '#f4f0f9';
    g.fillRect(0, 0, 640, 752);
    g.save();
    g.translate(320, 6);
    g.scale(scale, scale);
    g.translate(-874, 0);
    render(g, pose, motion);
    g.restore();
    if (!video.stdin.write(Buffer.from(g.getImageData(0, 0, 640, 752).data)))
      await once(video.stdin, 'drain');
  }
  video.stdin.end();
  const [code] = await finished;
  if (code !== 0) throw Error('ffmpeg failed ' + code);
}
const sweep = (t) => ({ yaw: sweepYaw(t) });
await movie('dist/Mochi-sweep.mp4', sweepDuration, sweep);
await movie('dist/Mochi-hair.mp4', sweepDuration, sweep, 0.64);
await movie('dist/Mochi-8.mp4', tourDuration, tourAngles);
