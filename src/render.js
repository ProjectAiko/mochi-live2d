import { drawPhysics, earCurve } from './physics-guides.js';
import { traceNeck, reveal, sampleSkin, shadeThroat } from './chin.js';
import { createJaw } from './jaw.js';
import { shadeFace, shadeJaw } from './complexion.js';
import { constrainLocks } from './hair-contact.js';
import { longHair } from './long-hair.js';
import { createSurfaces } from './surfaces.js';
import { createLayerBatch } from './layer-batch.js';
import { around, drawPicture } from './layer-picture.js';
import { hairSurface, featureSurface } from './head-shape.js';
import { createAnatomy } from './anatomy.js';
import { localFace, blendTurn, blendVertices, faceKeyforms } from './turns.js';
import { createArms } from './arms.js';
import { isSign } from './hands.js';
import { ARMS, compose, defaults, layerMatrix, point } from './skeleton.js';
import { cover, grid, deform, follow, createPainter, beginWebGLFrame } from './mesh.js';
import { mouth, clamp } from './motion.js';
import { createWarpEvaluator } from './warp.js';
import { createShaper } from './shaper.js';
import { measureTemples } from './temples.js';
import { createSoftPictures } from './soft-pictures.js';
import { guides } from './guides.js';
const rad = Math.PI / 180;
const IDENTITY = [1, 0, 0, 1, 0, 0];
// Where the skin of the neck goes over into the torso, below the old V cut.
const COLLAR = { from: 528, to: 561 };
// How much of its height the picture of the upper lashes keeps on a closed eye, and which of its rows lies where the lids meet.
const CLOSED = { height: 0.45, at: 0.45 };
// How much higher eyes get when they are wide open, and how much smaller their irises.
const WIDE = { eye: 0.14, iris: 0.12 };
// The neck lies under that much of the torso up there if both were painted for each other.
const SHARED = 0.5;
// Let one continuous skin surface own the neck. Crossfade into the torso below the V cut, keeping the shoulders and collar
// intact. Clothes that were painted to lie on a neck stay whole.
function blendCollar({ body: at, neck }, { body, neck: skin }, frame) {
  const data = body.data.slice(), rowAt = (y) => (frame ? frame.from(0, y)[1] : y),
    place = frame ? frame.to : (x, y) => [x, y], rows = clamp(Math.ceil(rowAt(COLLAR.to + 1)) - at.y, 0, body.height);
  const alphaOfNeck = (x, y) =>
    (x < 0 || y < 0 || x >= skin.width || y >= skin.height ? 0 : skin.data[(y * skin.width + x) * 4 + 3]);
  let all = 0, under = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < body.width; x++) {
      const i = (y * body.width + x) * 4 + 3;
      if (!data[i]) continue;
      all++;
      if (alphaOfNeck(Math.round(x + at.x - neck.x), Math.round(y + at.y - neck.y)) > 200) under++;
      const [u, v] = place(x + at.x, at.y + y), end = COLLAR.to - 19 * clamp((Math.abs(u - 875) - 25) / 13, 0, 1),
        t = clamp((v - COLLAR.from) / (end - COLLAR.from), 0, 1);
      data[i] *= t * t * (3 - 2 * t);
    }
  }
  return under < all * SHARED ? body : { width: body.width, height: body.height, data };
}
const SPANS = {
  tail: { rows: [1170, 2070], share: 0.095 }, skirt: { rows: [925, 1260], share: 0.155 }, belt: { rows: [946, 1046], share: 0.6 },
};
// Compositing is shared by the desktop browser and the headless render tests.
export function createRenderer(doc, textures, makeCanvas) {
  const index = Object.fromEntries(doc.parts.map((p) => [p.id, p])),
    A = doc.pivots, anatomy = createAnatomy(doc), { unit, bodyUnit, frame } = anatomy,
    // The rows on which the lids meet
    lids = { R: doc.joints?.eyes.R.lids ?? 426, L: doc.joints?.eyes.L.lids ?? 426 };
  // Whatever is inside of a mask is put together here. There are characters with large eyes.
  const masks = doc.parts.filter(({ id }) => doc.parts.some(({ mask }) => mask === id)),
    margin = Math.max(48, ...masks.map(({ height }) => Math.ceil(height * WIDE.eye))),
    sizeOf = (side, least) => Math.max(least, ...masks.map((part) => part[side] + 2 * margin)),
    scratch = makeCanvas(sizeOf('width', 220), sizeOf('height', 180)),
    m = scratch.getContext('2d');
  const buffers = new Map(), drawSoft = createSoftPictures(makeCanvas);
  const surface = createSurfaces(index, textures, makeCanvas, frame?.head);
  function draw(c, id, layers, alpha = 1) {
    const part = index[id],
      patch = layers[id];
    if (!part || patch?.visible === false || alpha <= 0) return;
    const opacity = patch?.opacity ?? 1;
    if (opacity <= 0) return;
    c.save();
    c.globalAlpha *= alpha * opacity;
    drawPicture(c, textures[id], part, patch);
    c.restore();
  }
  // The mask gets lower or higher with the lids. What is inside moves, and can get smaller around a point.
  function clipped(c, mask, inside, layers, { move = [0, 0], lid = 1, lidAt = 0, size = 1, center } = {}) {
    if (layers[mask]?.visible === false) return;
    const part = index[mask],
      x = part.x + (layers[mask]?.x || 0) - margin,
      y = part.y + (layers[mask]?.y || 0) - margin;
    m.clearRect(0, 0, scratch.width, scratch.height);
    m.save();
    m.translate(-x, -y);
    m.save();
    if (size !== 1) around(m, center, 0, size, size);
    m.translate(...move);
    for (const id of inside) draw(m, id, layers);
    m.restore();
    m.restore();
    m.save();
    m.globalCompositeOperation = 'destination-in';
    m.drawImage(
      textures[mask],
      margin,
      margin + (lidAt - part.y - (layers[mask]?.y || 0)) * (1 - lid),
      part.width,
      part.height * lid,
    );
    m.restore();
    c.drawImage(scratch, x, y);
  }
  // Sample a cubic through the joints in one common coordinate system for connected locks. Tells how far a row moves, and by how
  // much it gets wider on both sides.
  function swayOf(id, bent, root, end, size) {
    const pad = Math.ceil(100 * Math.max(1, size)), curve = bent.map((shift) => shift * size);
    const rowAt = (y) => {
      const v = clamp((y - root) / (end - root), 0, 1),
        u = 1 - v;
      const dx =
        3 * u * u * v * curve[1] +
        3 * u * v * v * curve[2] +
        v * v * v * curve[3];
      // Fabric fans out below the waistband. Reserve room for both edges
      // even when a strong gust has already moved the entire row sideways.
      const flare = id === 'skirt'
        ? Math.min(pad - Math.abs(dx), 16 * size * v * v * Math.tanh(Math.abs(dx) / (20 * size)))
        : 0;
      return { dx, flare };
    };
    return { pad, rowAt };
  }
  function flow(c, id, bent, layers, root, end, size = bodyUnit) {
    const q = index[id],
      patch = layers[id];
    if (patch?.visible === false) return;
    const opacity = patch?.opacity ?? 1;
    if (opacity <= 0) return;
    const { pad, rowAt } = swayOf(id, bent, root, end, size);
    if (!buffers.has(id))
      buffers.set(id, makeCanvas(q.width + pad * 2, q.height));
    const tile = buffers.get(id),
      g = tile.getContext('2d');
    g.clearRect(0, 0, tile.width, tile.height);
    for (let y = 0; y < q.height; y += 2) {
      const { dx, flare } = rowAt(q.y + y);
      const height = Math.min(2, q.height - y);
      g.drawImage(
        textures[id],
        0,
        y,
        q.width,
        height,
        pad + dx - flare,
        y,
        q.width + 2 * flare,
        height,
      );
    }
    c.save();
    c.globalAlpha *= opacity;
    drawPicture(c, tile, q, patch, q.x - pad);
    c.restore();
  }
  // The same for a part with a mesh, whose bone is `matrix`. Without `bent`, the part does not bend.
  function drawShaped(c, shaper, id, layers, matrix, bent, [root, end] = [], size = bodyUnit) {
    const part = index[id], patch = layers[id], opacity = patch?.opacity ?? 1;
    if (!part || patch?.visible === false || opacity <= 0) return;
    const placed = compose(matrix, layerMatrix(part, patch)),
      rowAt = bent?.some(Boolean) ? swayOf(id, bent, root, end, size).rowAt : null;
    c.save();
    c.globalAlpha *= opacity;
    drawSoft(c, shaper, id, textures[id], [part.x, part.y], (x, y) => {
      if (!rowAt) return point(placed, x, y);
      const { dx, flare } = rowAt(y);
      return point(placed, x + dx + flare * ((2 * (x - part.x)) / part.width - 1), y);
    });
    c.restore();
  }
  // Between which rows something bends. The cloth and the tail of another character begin somewhere else, but in the same way.
  const spanOf = (id) => {
    const { rows, share } = SPANS[id], { y, height } = index[id];
    return frame ? [y + share * height, y + height] : rows;
  };
  const specs = Object.fromEntries(Object.entries(doc.meshes).map(([key, spec]) => [key, cover(spec, index[key])])),
    topology = Object.fromEntries(Object.entries(specs).map(([key, spec]) => [key, grid(spec)]));
  const onTemplate = (uv) => (frame ? uv.map(anatomy.toHead) : uv), forms = faceKeyforms(onTemplate(topology.face.uv));
  const painters = Object.fromEntries(
    Object.keys(topology).map((key) => [key, createPainter(makeCanvas)]),
  );
  const skin = sampleSkin(index.face, textures.face, makeCanvas, anatomy.fromHead);
  // The underside of the jaw was painted for the template. Any other face has its own style.
  const drawJaw = frame ? null : createJaw(makeCanvas, index.face, textures.face, skin);
  const temples = frame && measureTemples(index, textures, makeCanvas, frame.head);
  const skinSources = {};
  for (const key of ['neck', 'body']) {
    const { width, height } = index[key],
      sheet = makeCanvas(width, height),
      ctx = sheet.getContext('2d');
    ctx.drawImage(textures[key], 0, 0);
    skinSources[key] = ctx.getImageData(0, 0, width, height);
  }
  const blendedBody = blendCollar(index, skinSources, frame?.body);
  const arms = createArms(doc, textures, makeCanvas, skinSources.body);
  // An arm has two bones that meet at its elbow, and a third one if its hand is a layer. Where they are depends on its pictures.
  const skeletonOf = (layers) => doc.skeleton.flatMap((bone) => {
    if (!arms[bone.id]) return [bone];
    const { elbow, wrist, hand } = arms[bone.id].jointsOf(layers),
      named = (name) => bone.id.replace('arm', name),
      fore = { id: named('fore'), start: elbow, tip: wrist ?? hand };
    return [{ ...bone, tip: elbow }, fore, ...(wrist ? [{ id: named('hand'), start: wrist, tip: hand }] : [])];
  });
  const faceLayers = [index.face, index.blush];
  let faceSheet, fc;
  // A face that somebody has moved needs a larger grid. It stays the same one, as others keep what they know about it.
  let faceGrid = null;
  function largerFace(...ends) {
    if (!faceGrid?.ends.every((end, i) => end === ends[i])) faceGrid = { ends, mesh: grid(specs.face, ends) };
    return faceGrid.mesh;
  }
  function paintFace(layers, p, rig) {
    const spec = specs.face;
    let x = spec.xs[0],
      y = spec.ys[0],
      right = spec.xs.at(-1),
      bottom = spec.ys.at(-1);
    for (const part of faceLayers) {
      const patch = layers[part.id];
      if (!patch || patch.visible === false) continue;
      const px = part.x + patch.x,
        py = part.y + patch.y;
      x = Math.min(x, Math.floor(px) - 2);
      y = Math.min(y, Math.floor(py) - 2);
      right = Math.max(right, Math.ceil(px + part.width) + 2);
      bottom = Math.max(bottom, Math.ceil(py + part.height) + 2);
    }
    if (
      !faceSheet ||
      faceSheet.width !== right - x ||
      faceSheet.height !== bottom - y
    ) {
      faceSheet = makeCanvas(right - x, bottom - y);
      fc = faceSheet.getContext('2d', { willReadFrequently: true });
    }
    fc.clearRect(0, 0, right - x, bottom - y);
    fc.save();
    fc.translate(-x, -y);
    const part = (id, a = 1) => draw(fc, id, layers, a);
    part('face');
    fc.save();
    if (frame) fc.transform(...frame.head.pen);
    shadeFace(fc, p, rig, layers.nose, frame && skin, unit);
    fc.restore();
    part('blush');
    const blushBoost = clamp((p.blush ?? 0) + (p.cheekPuff ?? 0) * 0.35, 0, 1);
    if (blushBoost > 0) part('blush', blushBoost);
    fc.restore();

    return {
      source: faceSheet,
      x,
      y,
      base:
        x === spec.xs[0] &&
        y === spec.ys[0] &&
        right === spec.xs.at(-1) &&
        bottom === spec.ys.at(-1)
          ? topology.face
          : largerFace(x, y, right, bottom),
    };
  }

  // Without a picture of a closed eye, the upper lashes come down and turn over.
  function closeWithLashes(c, side, layers, alpha) {
    const lashes = index['upper' + side];
    if (!lashes) return;
    c.save();
    c.translate(0, lids[side] - lashes.y - lashes.height * CLOSED.at);
    around(c, [lashes.x + lashes.width / 2, lashes.y + lashes.height * CLOSED.at], 0, 1, -CLOSED.height);
    draw(c, 'upper' + side, layers, alpha);
    c.restore();
  }
  function drawFeatures(c, p, rig, layers, meshes, head, warpOf, isolated, shaper) {
    const project = (id, anchor, parts, compose) => {
      const solo = isolated?.find((name) => parts.includes(name));
      if (isolated && !solo) return;
      const base = featureSurface(id, anatomy.toHead(anchor), p, rig);
      const mapped = warpOf
        ? (x, y) => {
            const [u, v] = base(x, y);
            const [dx, dy] = warpOf(id, x, y);
            return [u + dx, v + dy];
          }
        : base;
      // Inspect the painted layer even when its mask or expression is inactive.
      if (solo && compose) {
        parts = [solo];
        compose = (ctx) => draw(ctx, solo, layers);
      }
      surface(c, meshes, id, head, anatomy.onHead(mapped), parts, layers, compose, undefined, shaper);
    };
    project('nose', A.nose, ['nose']);
    for (const side of ['R', 'L']) {
      const parts = [
        'brow',
        'white',
        'iris',
        'glint',
        'lower',
        'upper',
        'shut',
      ].map((key) => key + side);
      project('eye' + side, A[side], parts, (ctx) => {
        const part = (id, alpha = 1) => draw(ctx, id + side, layers, alpha);
        const shut = clamp(
          p.blink + (side === 'R' ? (p.wink ?? 0) : (p.winkL ?? 0)),
          0,
          1,
        );
        const d = side === 'R' ? -1 : 1;
        const sideOffset = side === 'R' ? (p.browR ?? 0) : (p.browL ?? 0);
        const browMood = clamp((p.brow ?? 0) + sideOffset, -1, 1);
        const wide = clamp(p.eyeWide ?? 0, 0, 1);
        if ((browMood !== 0 || wide > 0) && index['brow' + side]) {
          const bp = index['brow' + side];
          const bx = bp.x + bp.width * 0.5;
          const by = bp.y + bp.height * 0.5;
          ctx.save();
          // browMood < 0 = angry (\ / lowered & furrowed inward); browMood > 0 = raised / cocked brow.
          const dxBrow = browMood < 0 ? -d * (-browMood) * 3.5 : 0;
          const dyBrow =
            (browMood < 0 ? -browMood * 6.5 : -browMood * 2 - Math.max(0, sideOffset) * 5.5) -
            wide * 5.5;
          const rotBrow =
            d * (browMood < 0 ? browMood * 0.34 : browMood * 0.26 - Math.max(0, sideOffset) * 0.14);
          ctx.translate(dxBrow * unit, dyBrow * unit);
          around(ctx, [bx, by], rotBrow);
          part('brow');
          ctx.restore();
        } else {
          part('brow');
        }
        if (shut < 0.88) {
          const lid = 1 - shut;
          const lidOpen = lid + wide * WIDE.eye * lid;
          ctx.save();
          ctx.globalAlpha *= clamp((0.88 - shut) / 0.18, 0, 1);
          ctx.save();
          around(ctx, [A[side][0], lids[side]], 0, 1, lidOpen);
          part('white');
          ctx.restore();
          const gx = clamp(p.gaze ?? 0, -1, 1);
          const gy = clamp(p.gazeY ?? 0, -1, 1);
          clipped(ctx, 'white' + side, ['iris' + side, 'glint' + side], layers, {
            move: [
              (gx * 16 + Math.sin(p.yaw * rad) * 3 * (1 - clamp(Math.abs(gx) * 2.5, 0, 1))) * unit,
              (-gy * 11 - Math.sin(p.pitch * rad) * 2 * (1 - clamp(Math.abs(gy) * 2.5, 0, 1))) * unit,
            ],
            lid: lidOpen,
            lidAt: lids[side],
            size: 1 - wide * WIDE.iris,
            center: A[side],
          });
          around(ctx, [A[side][0], lids[side]], 0, 1, lidOpen);
          part('lower');
          part('upper', clamp(lid * 3, 0, 1));
          ctx.restore();
        }
        const shutAlpha = clamp((shut - 0.57) / 0.31, 0, 1);
        if (shutAlpha > 0) {
          if ((p.happyEye ?? 0) >= 0.5 && index['upper' + side]) {
            const up = index['upper' + side];
            const ux = up.x + up.width * 0.5;
            const uy = up.y + up.height * 0.5;
            ctx.save();
            ctx.translate(0, 11 * unit);
            around(ctx, [ux, uy], 0, 1.02, 0.82);
            part('upper', shutAlpha);
            ctx.restore();
          } else if (index['shut' + side]?.missing) {
            closeWithLashes(ctx, side, layers, shutAlpha);
          } else {
            part('shut', shutAlpha);
          }
        }
      });
    }
    project(
      'mouth',
      A.mouth,
      ['smile', 'round', 'cavity', 'tongue', 'teeth', 'lip'],
      (ctx) => {
        const part = (id, alpha = 1) => draw(ctx, id, layers, alpha);
        const [closed, opened, round] = mouth(p);
        const mForm = clamp(p.mouthForm ?? 0, -1, 1);
        const mW = clamp(p.mouthW ?? 0, -1, 1);
        const mX = clamp(p.mouthX ?? 0, -1, 1);
        const puff = clamp(p.cheekPuff ?? 0, 0, 1);
        const angryAmt = clamp((-(p.brow ?? 0) - 0.25) / 0.55, 0, 1);
        // Combine explicit mouthForm with angry brow frown & cheek puff.
        const form = clamp(mForm - angryAmt * 0.95 - puff * 0.35, -1, 1);
        const sxClosed = clamp(1 + mW * 0.28 + Math.max(0, form) * 0.16 - puff * 0.32, 0.55, 1.38);
        const syClosed = form >= 0 ? 1 + form * 0.45 : 1 + form * 1.85;
        const sxOpen = clamp(1 + mW * 0.34, 0.65, 1.38);
        const syOpen = clamp(0.14 + 0.90 * p.open, 0.14, 1.12);
        ctx.save();
        if (mX !== 0) {
          ctx.translate(mX * 7 * unit, 0);
          around(ctx, A.mouth, mX * 0.08);
        }
        if (closed > 0) {
          ctx.save();
          around(ctx, A.mouth, 0, sxClosed, Math.abs(syClosed) < 0.14 ? 0.14 : syClosed);
          part('smile', closed * (1 - puff * 0.55));
          ctx.restore();
          if (puff > 0.15) {
            ctx.save();
            around(ctx, A.mouth, 0, 0.72, 0.62);
            part('round', closed * puff * 0.65);
            ctx.restore();
          }
        }
        if (round > 0) {
          // A round mouth that is drawn in is an "u", which is small all around.
          const inward = Math.min(0, mW),
            wide = 1 + (mW < 0 ? inward * 0.42 : mW * 0.18),
            high = clamp(0.82 + p.open * 0.35, 0.78, 1.2) * (1 + inward * 0.32);
          ctx.save();
          around(ctx, A.mouth, 0, wide, high);
          part('round', round);
          ctx.restore();
        }
        if (opened > 0) {
          ctx.save();
          ctx.globalAlpha = opened;
          around(ctx, A.mouth, 0, sxOpen, syOpen);
          part('cavity');
          clipped(ctx, 'cavity', ['tongue', 'teeth'], layers);
          part('lip');
          ctx.restore();
        }
        ctx.restore();
      },
    );
  }
  function render(
    target,
    p,
    motion,
    layers = {},
    rig = defaults,
    debug = {},
    warps = null,
    layerOrder = null,
    shapes = null,
  ) {
    // Finish writing the atlas before reading it back for the final composite.
    const batch = beginWebGLFrame(makeCanvas) ? createLayerBatch(target) : null;
    const c = batch ?? target;
    p = { ...p, jawLift: rig.jawLift ?? 1 };
    const posed = anatomy.pose(p, motion, rig), { matrices } = posed,
      meshes = {},
      armPoses = {};
    for (const [i, side] of ['R', 'L'].entries()) {
      const id = 'arm' + side,
        [bend, wrist, sign] = ['elbow', 'wrist', 'sign'].map((name) => p[name + side] ?? 0),
        cloth = { swing: motion.sleeves?.[i] ?? 0, sleeve: rig.sleeve ?? 1 };
      armPoses[id] = arms[id].pose(matrices, { bend, wrist, sign }, layers, cloth);
      for (const name of ['arm', 'fore', 'hand']) matrices[name + side] = armPoses[id][name];
    }
    const rank = Array.isArray(layerOrder) && layerOrder.length ? new Map(layerOrder.map((id, idx) => [id, idx])) : null,
      rankOf = (id) => rank?.get(id) ?? 999;
    // Visibility is persisted in settings and shared by preview and PNG export.
    const visible = doc.parts.filter((part) => layers[part.id]?.visible !== false);
    // A paired eye selection still needs one unmasked texture per eye.
    const paired = visible.length === 2 && visible[0].id.endsWith('R') &&
      visible[1].id === visible[0].id.slice(0, -1) + 'L';
    const isolated = visible.length === 1 || paired ? visible.map((p) => p.id) : null;
    const turn = blendTurn(p.yaw, p.pitch);
    const yaw = Math.sin(p.yaw * rad);
    const warpOf = createWarpEvaluator(warps, p.yaw, p.pitch), shaper = createShaper(shapes, p, debug.shape);
    // What follows the face from outside of its mesh. The places are those of the template.
    const faceWarpOf = shaper.isSoft('face')
      ? (id, x, y) => [warpOf?.(id, x, y), shaper.at(id, anatomy.fromHead([x, y]))?.map((by) => by / unit)]
        .reduce(([dx, dy], move) => (move ? [dx + move[0], dy + move[1]] : [dx, dy]), [0, 0])
      : warpOf;
    const strands = (state) => {
      const cap = hairSurface(p, rig, turn, state, temples);
      // An ear of a human is a part of the face.
      const ears = (x, y) => localFace(x, y, p, rig.depth);
      return { ...cap, ...longHair(p, rig, turn, state, cap), earR: ears, earL: ears };
    };
    let hair = strands(motion);
    const contacts = debug.contacts ? [] : null;
    if (contacts || motion.sideL.some(Boolean) || motion.sideR.some(Boolean)) {
      const zero = [0, 0, 0, 0];
      const rest = strands({ ...motion, sideL: zero, sideR: zero });
      hair = constrainLocks(hair, rest, posed.model, p, rig, turn, motion, contacts, { index, layers, warpOf, anatomy, posed });
    }
    const backUV = (place) => anatomy.fromHead(hair.backUV(anatomy.toHead(place)));
    const hairPart = (target, id) => {
      // A manually adjusted shadow is relative to the fringe.
      let offsets = layers;
      if (id === 'shadow' && layers.bangs) {
        offsets = {
          shadow: {
            ...(layers.shadow || {}),
            x: (layers.bangs.x || 0) + (layers.shadow?.x || 0),
            y: (layers.bangs.y || 0) + (layers.shadow?.y || 0),
          },
        };
      }
      const base = hair[id];
      const mapped = warpOf
        ? (x, y) => {
            const [u, v] = base(x, y);
            const [dx, dy] = warpOf(id, x, y);
            return [u + dx, v + dy];
          }
        : base;
      surface(target, meshes, id, matrices.head, anatomy.onHead(mapped), [id], offsets,
        undefined, id === 'back' && hair.backUV ? backUV : undefined, shaper);
    };
    const bone = (id, fn) => {
      c.save();
      c.transform(...matrices[id]);
      fn();
      c.restore();
    };
    const part = (id) => (shaper.isSoft(id) ? drawShaped(c, shaper, id, layers, IDENTITY) : draw(c, id, layers));
    const cloth = (id) => (shaper.isSoft(id)
      ? drawShaped(c, shaper, id, layers, IDENTITY, motion[id], spanOf(id))
      : flow(c, id, motion[id], layers, ...spanOf(id)));
    const bendTorso = (key, patch, isSeen = true) => {
      const placed = layerMatrix(index[key], patch);
      return shaper.shape(key, deform(topology[key], (x, y) =>
        posed.skin(point(placed, x, y), turn, key === 'body' ? motion : null)), isSeen);
    };
    const body = bendTorso('body', layers.body);
    const [onTorso, onBody] = [bendTorso('body', undefined, false), body].map(({ vertices }) => follow(specs.body, vertices));
    const inFront = {};
    const soft = { ...shaper, draw: (g, ...picture) => drawSoft(g, shaper, ...picture) };
    const drawArm = (id) => {
      const { mesh, sleeve, drawFront } =
        arms[id].draw(c, armPoses[id], { chest: matrices.chest, layers, rankOf, onTorso, onBody, soft });
      if (mesh) meshes[id] = mesh;
      if (sleeve) meshes[id.replace('arm', 'sleeve')] = sleeve;
      inFront[id] = drawFront;
    };
    // The bone rotates around the crown. Only the free tip bends further.
    const ear = (id) => {
      const curve = earCurve(motion, id);
      if (shaper.isSoft(id)) return drawShaped(c, shaper, id, layers, matrices[id], curve, [A[id][1], index[id].y], unit);
      if (!curve[3]) return part(id);
      flow(c, id, curve, layers, A[id][1], index[id].y, unit);
    };
    const jawShade =
      layers.face?.visible === false
        ? 0
        : rig.shade * Math.min(1, Math.hypot(p.yaw * rig.depth, p.pitch) / 30);
    const amount = layers.face?.visible === false ? 0 : reveal(p);
    let inset, neckMask;
    const castJaw = jawShade || amount * rig.jawShadow
      ? (ctx) => {
          const [chinX, chinY] = anatomy.fromHead([874, 522]);
          const [x, y] = anatomy.toHead([chinX + (layers.face?.x || 0), chinY + (layers.face?.y || 0)]);
          let chin = localFace(x, y, p, rig.depth), { head } = matrices;
          if (faceWarpOf) {
            const [dx, dy] = faceWarpOf('face', x, y);
            chin[0] += dx;
            chin[1] += dy;
          }
          if (!inset?.length) return;
          ctx.beginPath();
          ctx.moveTo(...inset[0]);
          for (let i = 1; i < inset.length; i++) ctx.lineTo(...inset[i]);
          ctx.closePath();
          ctx.clip();
          if (frame) {
            head = compose(head, [unit, 0, 0, unit, ...anatomy.fromHead(chin)]);
            chin = [0, 0];
          }
          shadeThroat(ctx, head, chin, p, rig, skin);
          shadeJaw(ctx, head, chin, p.yaw / 30, p.pitch / 30, jawShade, amount * rig.jawShadow);
        }
      : null;
    const drawSkin = (key) => {
      const patch = layers[key];
      if (patch?.visible === false) return;
      const opacity = patch?.opacity ?? 1;
      if (opacity <= 0) return;
      const mesh = key === 'body' ? body : bendTorso(key, patch);
      c.save();
      c.globalAlpha *= opacity;
      painters[key](
        c,
        mesh,
        key === 'body' && layers.neck?.visible !== false
          ? blendedBody
          : skinSources[key],
        index[key].x,
        index[key].y,
        key === 'neck' ? castJaw : null,
        key === 'neck' && layers.face?.visible !== false ? (tile) => {
          neckMask = tile;
          inset = traceNeck(tile, !frame);
        } : null,
      );
      c.restore();
      meshes[key] = mesh;
    };
    const drawFaceGroup = () => {
      const face = paintFace(layers, p, rig);
      const uv = onTemplate(face.base.uv);
      const local = blendVertices(uv, face.base === topology.face ? forms : faceKeyforms(uv), p, rig.depth);
      const puff = clamp(p.cheekPuff ?? 0, 0, 1);
      meshes.face = shaper.shape('face', {
        ...face.base,
        vertices: local.map(([x, y], i) => {
          let px = x, py = y;
          const [ux, uy] = uv[i];
          if (puff > 0) {
            const wy = Math.exp(-(((uy - 472) / 36) ** 2));
            const side = ux - 874;
            const wx = Math.exp(-(((Math.abs(side) - 86) / 42) ** 2));
            px += Math.sign(side) * puff * 11 * wx * wy;
            py += puff * 2.5 * wx * wy;
          }
          if (warpOf) {
            const [dx, dy] = warpOf('face', ux, uy);
            px += dx;
            py += dy;
          }
          return point(matrices.head, ...anatomy.fromHead([px, py]));
        }),
      });

      const castShadow =
        layers.bangs?.visible === false ||
        layers.shadow?.visible === false ||
        layers.face?.visible === false
          ? null
          : (ctx) => hairPart(ctx, 'shadow');
      painters.face(c, meshes.face, face.source, face.x, face.y, castShadow,
        drawJaw && amount && (rig.jawLift || rig.jawFade) && (layers.face?.opacity ?? 1) > 0
          ? (tile) => {
              const jaw = drawJaw(c, matrices.head, p, rig, amount, tile, layers.face, faceWarpOf, neckMask);
              if (jaw) meshes.jaw = jaw;
            }
          : null);
      if (isolated?.includes('shadow')) hairPart(c, 'shadow');
      drawFeatures(c, p, rig, layers, meshes, matrices.head, warpOf, isolated, shaper);
    };
    const stages = [
      { id: 'tail', fn: () => cloth('tail') },
      { id: 'back', fn: () => hairPart(c, 'back') },
      ...['armR', 'armL'].map((id) => ({ id, fn: () => drawArm(id) })),
      ...['thigh', 'calf', 'shoe'].flatMap((k) =>
        ['R', 'L'].map((s) => ({ id: k + s, fn: () => part(k + s) })),
      ),
      { id: 'skirt', fn: () => cloth('skirt') },
      { id: 'neck', fn: () => drawSkin('neck') },
      { id: 'body', fn: () => drawSkin('body') },
      {
        id: 'belt',
        fn: () => {
          const shift = [yaw * 3 * bodyUnit, -p.breath * 3 * bodyUnit];
          if (shaper.isSoft('belt')) {
            const bone = compose(p.lean ? matrices.waist : IDENTITY, [1, 0, 0, 1, ...shift]);
            return drawShaped(c, shaper, 'belt', layers, bone, motion.belt, spanOf('belt'));
          }
          c.save();
          if (p.lean) c.transform(...matrices.waist);
          c.translate(...shift);
          // Keep the blossom and gold ring fixed, bending only the fringe.
          if (motion.belt?.some(Boolean)) flow(c, 'belt', motion.belt, layers, ...spanOf('belt'));
          else part('belt');
          c.restore();
        },
      },
      ...['R', 'L'].map((s) => ({ id: 'mid' + s, fn: () => hairPart(c, 'mid' + s) })),
      ...['earR', 'earL'].map((id) => ({ id, fn: () => {
        if (anatomy.isFixedEar(id)) return hairPart(c, id);
        return shaper.isSoft(id) ? ear(id) : bone(id, () => ear(id));
      } })),
      { id: 'face', fn: drawFaceGroup },
      ...['sideR', 'sideL', 'bangs', 'flower'].map((name) => ({
        id: name,
        fn: () => hairPart(c, name),
      })),
      // A sign belongs to the hands, but somebody may want to see it alone.
      ...(isolated ?? []).filter(isSign).map((id) => ({ id, fn: () => part(id) })),
      // Nothing is above a forearm that is in front of the body.
      ...['armR', 'armL'].map((id) => ({ id: id + ' in front', fn: () => inFront[id]?.(c) })),
    ];
    if (rank) stages.sort((a, b) => rankOf(a.id) - rankOf(b.id));
    for (const stage of stages) stage.fn();
    batch?.flush();
    if (debug.mesh || debug.bones || debug.warp)
      guides(target, skeletonOf(layers), matrices, meshes, debug, warps, p, anatomy);
    if (contacts || debug.physicsGroup)
      drawPhysics(target, { contacts, group: debug.physicsGroup, pixelRatio: debug.pixelRatio, index, layers,
        matrices, p, rig, turn, motion, hair, warpOf, pivots: A, anatomy, posed, spanOf,
        sleeves: ARMS.map((id) => ({ id, points: armPoses[id].sleeveLine?.() })) });
    return { matrices, meshes, shown: shaper.shown, movesOf: shaper.movesOf };
  }
  /** Where the joints of an arm are as long as it rests: they belong to its pictures, and go wherever its layers are put. */
  render.jointsOf = (id, layers) => arms[id].jointsOf(layers);
  /** The signs that the hand of an arm can make, by their numbers. */
  render.signsOf = (id, layers) => arms[id].signsOf(layers);
  return render;
}
