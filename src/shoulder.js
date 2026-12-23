import { createArmpit } from './armpit.js';
import { createPainter, grid } from './mesh.js';
import { clamp, mix, ramp } from './motion.js';
import { layerMatrix, point, rad } from './skeleton.js';

// The torso was cut off along the arms, so an arm that only turned would tear away from it. As in Live2D, the skin around the
// joint is glued to the torso on one side and to the sleeve on the other, and bends in between.

// Directions from the joint in degrees: 0 points to the neck, 90 down, 180 away from the body and 270 up. Below the arm, skin
// passes from the torso to the arm between the first two. Over the shoulder it passes back between the last two, up to the strap.
const UNDER_ARM = [-20, 45];
const OVER_SHOULDER = [124, 304];
// The muscle of a raised arm swells by this many pixels. Without it, the outline would have a sharp bend.
const SWELL = 6;
// So many pixels below the joint, the arm begins to move in one piece, and does so completely.
const SLEEVE = [28, 70];
// Further away from the joint than this, the direction alone decides how much a place moves, or a wide sleeve would fold over.
const FAR = 115;
// Closer to the joint than this, the skin turns half as far as the arm, or it would tear where all directions meet.
const CLOSE = 16;
// Skin that is glued to the torso is held at most this many pixels above the joint, as the torso moves with the neck further up.
const COLLAR = 40;
// The skin around the joint of an arm that hangs down is closer to it than this. If anything further away stays behind when the
// arm turns, it is the hand of an arm that waves, for example, or that is stretched out. Such an arm turns in one piece.
const SHOULDER = [120, 160];
// To find that out, an arm is looked at every few pixels, wherever its alpha is at least this high. A small share of these places
// may be anywhere, as there is often some dirt around a part that was cut out of a picture.
const SAMPLE = 6;
const VISIBLE = 16;
const DIRT = 0.01;
// The two pieces of an arm overlap by so many rows, or their edges would show when the picture is made smaller or larger.
const OVERLAP = 12;
// The sine of the angle at which a raised arm begins to uncover the armpit, and of the one at which it has done so.
const UNCOVERED = [0.03, 0.08];
// The size of the cells of a mesh, and how many of them it may have along a side.
const STEP = 5;
const MOST_CELLS = 48;
const PAD = 2;

// Goes from 0 to 1 at an even pace, with a soft start and a soft end.
const SOFT = 0.35;
function glide(t) {
  if (t > 1 - SOFT) return 1 - glide(1 - t);
  return t < SOFT ? (t * t) / (2 * SOFT * (1 - SOFT)) : (t - SOFT / 2) / (1 - SOFT);
}

// How a place on the stage follows an arm: the share of the turn that it takes part in, and the share by which its distance from
// the joint grows when the arm is raised. side is the direction in which that happens, -1 or 1.
function bendAt([jx, jy], side, [x, y]) {
  const inwards = (jx - x) * side,
    down = y - jy,
    away = Math.max(1, Math.hypot(inwards, down)),
    near = Math.min(1, away / CLOSE),
    angle = Math.atan2(down, inwards) / rad,
    way = angle < OVER_SHOULDER[1] - 360 ? angle + 360 : angle,
    over = ramp(way, ...OVER_SHOULDER),
    skin = 1 - glide(ramp(down / Math.max(1, away / FAR), ...SLEEVE)),
    held = over > 0 ? glide(over) : 1 - glide(ramp(way, ...UNDER_ARM));
  return {
    share: mix(0.5, 1 - held * skin, near),
    swell: (SWELL * near * skin * Math.sin(Math.PI * over) ** 2) / away,
  };
}

// The first and the last column of a row that has something in it.
function inkOf({ data, width }, row) {
  const isClear = (i) => !data[(row * width + i) * 4 + 3];
  let first = 0,
    last = width;
  while (first < width && isClear(first)) first++;
  if (first === width) return null;
  while (isClear(last - 1)) last--;
  return [first, last];
}

function samplesOf({ data, width, height }) {
  const samples = [];
  for (let y = 0; y < height; y += SAMPLE)
    for (let x = 0; x < width; x += SAMPLE) if (data[(y * width + x) * 4 + 3] >= VISIBLE) samples.push([x, y]);
  return samples;
}

function readPicture(part, texture, makeCanvas) {
  const sheet = makeCanvas(part.width + 2 * PAD, part.height + 2 * PAD),
    ctx = sheet.getContext('2d');
  ctx.drawImage(texture, PAD, PAD);
  const source = ctx.getImageData(0, 0, sheet.width, sheet.height),
    ink = Array.from({ length: source.height }, (_, row) => inkOf(source, row));
  return { left: part.x - PAD, top: part.y - PAD, source, ink, samples: samplesOf(source) };
}

function lines(from, to) {
  const count = clamp(Math.ceil((to - from) / STEP), 1, MOST_CELLS);
  return Array.from({ length: count + 1 }, (_, i) => from + (i * (to - from)) / count);
}

// Cuts an arm in two pieces, which both have the rows of the overlap. The bending one lies on top and fades out there, before the
// last row, which painters leave out. The other one is as strong as it takes for both to look like the picture, even if they can
// be seen through.
function cut({ width, height, data }, seam, opacity) {
  const end = Math.min(seam + OVERLAP, height),
    upper = data.slice(0, end * width * 4),
    lower = data.slice(seam * width * 4, end * width * 4);
  for (let i = 3; i < lower.length; i += 4) {
    const row = Math.floor(i / 4 / width) + 0.5,
      kept = Math.max(0, 1 - (row / (OVERLAP - 1)) ** 2),
      covered = (kept * opacity * lower[i]) / 255;
    upper[upper.length - lower.length + i] *= kept;
    if (covered < 1) lower[i] *= (1 - kept) / (1 - covered);
  }
  return { upper: { width, height: end, data: upper }, lower: { width, height: end - seam, data: lower } };
}

// How far away from the joint anything is that stays behind when the arm turns, apart from dirt. A place counts in full if it
// misses a quarter of the turn or more, and less if it misses less. Without anything to see, there is no shoulder either.
function reachOf(places, [jx, jy]) {
  const reach = ({ place: [x, y], share }) => Math.hypot(x - jx, y - jy) * Math.min(1, 4 * (1 - share)),
    reaches = Float64Array.from(places, reach);
  return reaches.sort().at(-1 - Math.floor(DIRT * reaches.length)) ?? Infinity;
}

// Prepares an arm for the place where the settings of its layer put it. Any part of the picture may be at the joint there.
function layOut({ left, top, source, ink, samples }, placed, [jx, jy], side, opacity) {
  const bendOf = (x, y) => {
    const place = point(placed, x, y);
    return { place, ...bendAt([jx, jy], side, place) };
  };
  const rows = ink.map((row, v) => (row ?? []).map((u) => bendOf(left + u, top + v))),
    held = 1 - ramp(reachOf(samples.map(([u, v]) => bendOf(left + u, top + v)), [jx, jy]), ...SHOULDER);
  let seam = held ? rows.length : 0;
  while (seam > 0 && rows[seam - 1].every(({ share }) => share === 1)) seam--;
  if (!seam) return { seam };
  const { upper, lower } = cut(source, seam, opacity),
    columns = ink.slice(0, upper.height).flatMap((row) => row ?? []),
    xs = lines(left + Math.min(...columns) - 1, left + Math.max(...columns) + 1),
    mesh = grid({ xs, ys: [...lines(top + 1, top + seam), top + upper.height] }),
    // Where the stiff part lies below the seam, the empty corners of its cells have to be stiff as well.
    end = ink.slice(seam).some(Boolean) ? top + seam : Infinity;
  const skin = mesh.uv.map(([u, v]) => {
    const { place, share, swell } = bendOf(u, v),
      [x, y] = place,
      bends = v < end ? held : 0,
      // the nearest place of the torso that holds on to the arm
      glued = [side < 0 ? Math.max(x, jx) : Math.min(x, jx), Math.max(y, jy - COLLAR)];
    return { place, glued, share: 1 - (1 - share) * bends, swell: swell * bends };
  });
  return { seam, upper, lower, mesh, skin };
}

// How an arm is turned against the chest.
function turnOf(arm, chest, side) {
  const lean = Math.atan2(chest[1], chest[0]),
    turn = Math.atan2(arm[1], arm[0]) - lean;
  // The arms get a little narrower when the body turns.
  return { lean, turn, width: Math.hypot(arm[0], arm[1]), raised: Math.max(0, Math.sin(-side * turn)) };
}

function bendPiece({ mesh, skin }, joint, arm, { lean, turn, width, raised }, onTorso) {
  const [u, v] = point(arm, ...joint);
  // Where a place would be if all of the arm took part in the turn as much as it does.
  const turned = ([x, y], share, grown = 1) => {
    const cos = Math.cos(lean + share * turn),
      sin = Math.sin(lean + share * turn),
      across = (x - joint[0]) * grown * (1 + share * (width - 1)),
      down = (y - joint[1]) * grown;
    return [u + cos * across - sin * down, v + sin * across + cos * down];
  };
  const vertices = skin.map(({ place, glued, share, swell }) => {
    if (share === 1) return point(arm, ...place);
    const own = turned(place, share, 1 + swell * raised),
      still = turned(glued, 0),
      torso = onTorso(...glued);
    // Whatever is not part of the arm goes to where the torso really is.
    return [0, 1].map((n) => own[n] + (1 - share) * (torso[n] - still[n]));
  });
  return { ...mesh, vertices };
}

/**
 * Creates the painters of both arms. Each of them draws its arm and returns the mesh around the shoulder, if there is one.
 * @param {object} doc
 * @param {Record<string, CanvasImageSource>} textures
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} torso the picture of the torso
 */
export function createArms({ parts, pivots, armpits }, textures, makeCanvas, torso) {
  const partOf = (id) => parts.find((part) => part.id === id);
  const create = (id, side) => {
    const part = partOf(id),
      joint = pivots[id],
      picture = readPicture(part, textures[id], makeCanvas),
      armpit = createArmpit(armpits[id], side, partOf('body'), torso, makeCanvas),
      paint = createPainter(makeCanvas);
    const stiff = makeCanvas(part.width, part.height);
    const cutStiff = ({ seam, lower }) => {
      const g = stiff.getContext('2d'),
        strip = g.createImageData(lower.width, lower.height);
      strip.data.set(lower.data);
      g.clearRect(0, 0, part.width, part.height);
      g.drawImage(textures[id], 0, 0);
      g.clearRect(0, 0, part.width, seam - PAD);
      g.putImageData(strip, -PAD, seam - PAD);
    };
    let last = {};
    const layOutOnce = (placed, opacity) => {
      const settings = `${opacity} ${placed}`;
      if (last.settings === settings) return last;
      last = { settings, ...layOut(picture, placed, joint, side, opacity) };
      if (last.seam) cutStiff(last);
      return last;
    };
    // onTorso and onBody tell where a place of the torso is, without and with the settings of its layer. drawStiff draws a
    // picture in place of the arm, moved by nothing but its bone.
    return (c, { bones, layers, onTorso, onBody, drawStiff }) => {
      const patch = layers[id],
        opacity = patch?.opacity ?? 1;
      if (patch?.visible === false || opacity <= 0) return null;
      const piece = layOutOnce(layerMatrix(part, patch), opacity);
      if (!piece.seam) {
        drawStiff(textures[id]);
        return null;
      }
      const turn = turnOf(bones[id], bones.chest, side),
        mesh = bendPiece(piece, joint, bones[id], turn, onTorso);
      armpit?.(c, layers.body, opacity * ramp(turn.raised, ...UNCOVERED), onBody);
      drawStiff(stiff);
      c.save();
      c.globalAlpha *= opacity;
      paint(c, mesh, piece.upper, picture.left, picture.top);
      c.restore();
      return mesh;
    };
  };
  return { armR: create('armR', -1), armL: create('armL', 1) };
}
