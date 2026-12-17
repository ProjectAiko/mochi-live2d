import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { PreviewMotion } from '../src/preview-motion.js';
import { DEMO_DURATION, performancePose, readSettings } from '../src/motion.js';
import { createRenderer } from '../src/render.js';

const doc = JSON.parse(await readFile('dist/mochi.model.json', 'utf8'));
const settings = process.argv[2]
  ? readSettings(doc, await readFile(process.argv[2], 'utf8'))
  : { groups: doc.groups, layers: {} };
const textures = Object.fromEntries(
  await Promise.all(
    doc.parts.map(async (p) => [
      p.id,
      await loadImage(Buffer.from(p.url.split(',')[1], 'base64')),
    ]),
  ),
);
if (doc.chin) textures.chin = await loadImage(doc.chin);
const render = createRenderer(doc, textures, createCanvas);
const body = createCanvas(doc.w, doc.h),
  c = body.getContext('2d');
const frame = createCanvas(1080, 800),
  g = frame.getContext('2d');
const timeline = new PreviewMotion(),
  clip = { duration: DEMO_DURATION, sample: performancePose },
  fps = 24;
const ffmpeg = spawn(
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
    '1080x800',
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
    'dist/Mochi.mp4',
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
);
const finished = once(ffmpeg, 'close');
ffmpeg.stdin.on('error', (e) => {
  throw e;
});
g.imageSmoothingQuality = 'high';
for (let i = 0; i < 16 * fps; i++) {
  const pose = performancePose(i / fps);
  const motion = timeline.at(clip, settings.groups, i / fps);
  c.clearRect(0, 0, doc.w, doc.h);
  render(c, pose, motion, settings.layers, settings.rig, {}, settings.warps);
  g.fillStyle = '#f1edf6';
  g.fillRect(0, 0, 1080, 800);
  g.drawImage(body, 275, 0, 1200, 2336, 0, 0, 411, 800);
  g.fillStyle = '#fff6f5';
  g.fillRect(411, 0, 669, 800);
  g.drawImage(body, 515, 0, 720, 861, 411, 0, 669, 800);
  if (i === 0) await writeFile('dist/Mochi.png', frame.toBuffer('image/png'));
  if (!ffmpeg.stdin.write(Buffer.from(g.getImageData(0, 0, 1080, 800).data)))
    await once(ffmpeg.stdin, 'drain');
}
ffmpeg.stdin.end();
const [code] = await finished;
if (code !== 0) throw Error('ffmpeg failed ' + code);
console.log('dist/Mochi.mp4 · 16s · 24 fps');
