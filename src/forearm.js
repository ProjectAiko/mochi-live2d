import { onlyA, toCanvas } from './arm-picture.js';
import { sleeveOf } from './arm-layers.js';
import { cutAt } from './elbow.js';
import { drawPicture } from './layer-picture.js';
import { createPainter } from './mesh.js';
import { between, compose, layerMatrix, point } from './skeleton.js';
import { hangSleeve, layOutSleeve } from './sleeve.js';

// Whatever an arm has below its elbow: the sleeve with its inner side, the forearm in it, and the hand.

// Only the first two of them are cloth.
const CLOTH = ['arm', 'cuff'];

// How much can be seen of the round end that an arm has in its sleeve, which hides that it is cut there as well. Nothing would do
// so if the sleeve is hidden, or if it lies on the arm and somebody can see through it. In front of the body, an arm that is not
// cut would lie on the sleeve of its upper arm.
function endShown({ visible = true, opacity = 1 } = {}, front) {
  if (!visible || opacity <= 0) return 1;
  return opacity < 1 ? 1 - front : 0;
}

// Draws something so that only a share of it can be seen.
function drawShare(c, share, draw) {
  c.save();
  c.globalAlpha *= share;
  draw(c);
  c.restore();
}

// Keeps what came of an object, as nobody changes one.
function perObject(work) {
  const known = new WeakMap();
  return (object) => {
    if (!known.has(object)) known.set(object, work(object));
    return known.get(object);
  };
}

/**
 * Draws a picture that is moved by nothing but the settings of its layer and a bone, unless its part has points that change its
 * shape. `isChanging` tells whether there may be something else on the picture the next time.
 */
export function stamp(c, picture, bone, part, patch, { left = part.x, top = part.y, soft, isChanging } = {}) {
  if (soft?.isSoft(part.id)) {
    const placed = compose(bone, layerMatrix(part, patch));
    return soft.draw(c, part.id, picture, [left, top], (x, y) => point(placed, x, y), isChanging);
  }
  c.save();
  c.transform(...bone);
  drawPicture(c, picture, part, patch, left, top);
  c.restore();
}

/**
 * @param {{ side: number, limbs: ReturnType<import('./arm-layers.js').readLimbs>, makeCanvas: Function }} arm
 * @param {(state: object) => { reaches: [number, number][], draw: (c: CanvasRenderingContext2D) => void }} layHand
 */
export function createForearm({ side, limbs, makeCanvas }, layHand) {
  const names = Object.keys(limbs).filter((name) => name !== 'hand'),
    painters = Object.fromEntries(CLOTH.map((name) => [name, createPainter(makeCanvas)])),
    sleeve = perObject((joints) => sleeveOf(limbs, joints, side));

  // What is left of a picture below an elbow that bends in one direction.
  function cutPiece(name, joints, { foreAt, insideAt }) {
    const { placed } = joints,
      hangs = CLOTH.includes(name) ? sleeve(joints) : null,
      [a, b, c, d, e, f] = between(placed[name], placed.arm),
      shareAt = name === 'arm' ? foreAt : (x, y) => insideAt(a * x + c * y + e, b * x + d * y + f),
      piece = onlyA(limbs[name].picture, shareAt);
    return {
      ...piece,
      sheet: toCanvas(piece.source, makeCanvas),
      skin: hangs && layOutSleeve(piece, placed[name], hangs.frame, hangs.leanAt),
    };
  }
  const createPieces = (way) => perObject((joints) => {
    const cut = cutAt(joints.elbow, way);
    return Object.fromEntries(names.map((name) => [name, cutPiece(name, joints, cut)]));
  });
  const pieces = { 1: createPieces(1), [-1]: createPieces(-1) },
    uncut = perObject((joints) => Object.fromEntries(
      names.filter((name) => name !== 'arm').map((name) => [name, cutPiece(name, joints, { insideAt: () => 1 })])));

  // Prepares one of the pieces that there are of a layer.
  function layPiece(name, { left, top, source, sheet, skin }, { joints, fore, hang, layers, soft }) {
    const { id, part } = limbs[name];
    if (!hang || !skin) {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([s, t]) => [left + s * sheet.width, top + t * sheet.height]);
      return {
        reaches: corners.map((corner) => point(fore, ...point(joints.placed[name], ...corner))),
        draw: (c) => stamp(c, sheet, fore, part, layers[id], { left, top, soft }),
      };
    }
    const { frame, half } = sleeve(joints),
      bent = hangSleeve(skin, hang, frame, half, fore),
      mesh = soft?.shape(id, bent) ?? bent;
    return { mesh, reaches: mesh.vertices, draw: (c) => painters[name](c, mesh, source, left, top) };
  }

  function layLimb(name, state) {
    const { joints, way, front, layers } = state,
      end = name === 'arm' ? 0 : endShown(layers[limbs.arm.id], front),
      opacity = layers[limbs[name].id]?.opacity ?? 1,
      layAs = (known) => layPiece(name, known(joints)[name], state);
    if (!end) return layAs(pieces[way]);
    const whole = layAs(uncut);
    if (end === 1) return whole;
    // The end fades out on the way, and the rest stays as dense as it is.
    const cut = layAs(pieces[way]);
    return {
      reaches: whole.reaches,
      draw(c) {
        drawShare(c, end, whole.draw);
        drawShare(c, (1 - end) / (1 - end * opacity), cut.draw);
      },
    };
  }

  return {
    /** How the sleeve lies around the forearm, or nothing if it cannot hang. */
    sleeve,
    /**
     * Prepares all of it in a pose.
     * @param {object} state the `joints`, the `way` in which the elbow bends, how far the forearm is in `front` of the body, its
     *   bone `fore`, how the sleeve hangs, `layers`, and `soft`, which draws parts with points
     * @returns by the names of the layers the places that each one `reaches`, how to `draw` it, and its `mesh` if it has one
     */
    lay: (state) => Object.fromEntries(
      Object.keys(limbs).map((name) => [name, name === 'hand' ? layHand(state) : layLimb(name, state)])),
  };
}
