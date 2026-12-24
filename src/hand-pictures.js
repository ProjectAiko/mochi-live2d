import { towards } from './arm-line.js';
import { handShown, mirrorOf } from './hand-pose.js';
import { isSign, sideOfSign, SIGNS } from './hands.js';
import { drawPicture } from './layer-picture.js';
import { compose, layerMatrix, narrowedAlong, point } from './skeleton.js';

const canSee = (patch) => patch?.visible !== false && (patch?.opacity ?? 1) > 0;

/**
 * Shows each hand of a character as one of several pictures. The signs are painted at the place of one hand, and the other one
 * shows them mirrored.
 * @param {{ parts: object[], w: number }} doc
 * @param {Record<string, CanvasImageSource>} textures
 * @param {Record<'R' | 'L', ReturnType<import('./arm-layers.js').readLimbs>>} limbs
 * @param {Record<'R' | 'L', ReturnType<import('./arm-layers.js').createJoints>>} jointsOf
 */
export function createHands({ parts, w }, textures, limbs, jointsOf) {
  const signs = new Map(parts.filter((part) => isSign(part.id) && !part.missing).map((part) =>
    [part.id, { part, texture: textures[part.id], letter: sideOfSign(part, w) }]));
  // Without the hand that it is painted for, nobody knows how a sign belongs to an arm.
  const canShow = (layers) => (id) => signs.has(id) && !!limbs[signs.get(id).letter].hand && canSee(layers[id]);

  return {
    /** The signs that a hand can make, by their numbers. One side of them is enough. */
    signsOf: (letter, layers) => SIGNS.flatMap((name, i) =>
      (limbs[letter].hand && [name, name + 'Back'].some(canShow(layers)) ? [i + 1] : [])),
    /** Which picture a hand shows, see handShown. */
    shownBy: (sign, turned, up, layers) => handShown(sign, turned, up, canShow(layers)),
    /**
     * Prepares a hand in a pose.
     * @param {'R' | 'L'} letter
     * @returns the places that it `reaches`, and how to `draw` it
     */
    lay(letter, { joints, hand: bone, shown, layers }) {
      const own = limbs[letter].hand,
        sign = signs.get(shown.id),
        { part, texture } = sign ?? own,
        patch = layers[part.id],
        narrow = narrowedAlong(bone, joints.wrist, towards(joints.at, joints.wrist), shown.wide),
        steps = sign ? [narrow, joints.placed.hand] : [narrow];
      if (sign && sign.letter !== letter) steps.push(mirrorOf(jointsOf[sign.letter](layers).hand, joints.hand));
      const matrix = steps.reduce(compose),
        placed = layerMatrix(part, patch);
      return {
        reaches: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([s, t]) =>
          point(matrix, ...point(placed, part.x + s * part.width, part.y + t * part.height))),
        draw(c) {
          c.save();
          if (sign) c.globalAlpha *= patch?.opacity ?? 1;
          c.transform(...matrix);
          drawPicture(c, texture, part, patch);
          c.restore();
        },
      };
    },
  };
}
