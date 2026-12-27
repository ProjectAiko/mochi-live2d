// How the places of a character move. The template moves as it was measured, and any other character as the same places of the
// template do, see frame.js.
import { compose, point, pointBefore, poseBones, skinTorso } from './skeleton.js';

const asIs = (places) => places;

const templateAnatomy = (doc) => ({
  frame: null, unit: 1, bodyUnit: 1,
  toHead: asIs, fromHead: asIs, onHead: asIs, toBody: asIs, fromBody: asIs, isFixedEar: () => false,
  pose(p, motion, rig) {
    const matrices = poseBones(doc, p, motion, rig);
    return {
      matrices, model: matrices, isShown: asIs, toTemplate: asIs,
      skin: ([x, y], turn, swing) => skinTorso(matrices, x, y, p, rig, turn, swing),
    };
  },
});

// Below the waist, a long dress stays where the legs are when the body leans, over so many rows of the template.
const HEM = 130;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function fittedAnatomy({ template, frame, joints, pivots, skeleton }) {
  const { head, body } = frame, startOf = Object.fromEntries(skeleton.map(({ id, start }) => [id, body.to(...start)]));
  // The bones of this character on the body of the template
  const model = {
    ...template, headUnit: head.scale / body.scale,
    pivots: { ...template.pivots, armR: body.to(...pivots.armR), armL: body.to(...pivots.armL) },
    skeleton: template.skeleton.map((bone) => ({ ...bone, start: startOf[bone.id] })),
  };
  const waist = startOf.waist[1];
  return {
    frame, unit: head.scale, bodyUnit: body.scale,
    toHead: ([x, y]) => head.to(x, y), fromHead: ([x, y]) => head.from(x, y),
    toBody: ([x, y]) => body.to(x, y), fromBody: ([x, y]) => body.from(x, y),
    /** The ear of a human is a part of the face. The one of an animal turns by itself. */
    isFixedEar: (id) => !!joints.ears[id.at(-1)]?.isHuman,
    /** Lets a place of the head move as the same one of the template does in the frame of its head. */
    onHead: (move) => (x, y) => head.from(...move(...head.to(x, y))),
    pose(p, motion, rig) {
      const bones = poseBones(model, p, motion, rig), usual = poseBones(template, p, motion, rig),
        matrices = Object.fromEntries(Object.entries(bones).map(([id, bone]) =>
          [id, compose(compose(body.matrix, bone), body.inverse)]));
      return {
        matrices,
        /** The bones of the template in the same pose, for whatever is told by it alone. */
        model: usual,
        /** Where a place is shown that was told by the bones of the template. */
        isShown: (place) => point(matrices.head, ...head.from(...pointBefore(usual.head, ...place))),
        /** The other way round. */
        toTemplate: (place) => point(usual.head, ...head.to(...pointBefore(matrices.head, ...place))),
        skin([x, y], turn, swing) {
          const [u, v] = body.to(x, y), [a, b] = skinTorso(bones, u, v, p, rig, turn, swing), stays = smooth((v - waist) / HEM);
          return body.from(a + (u - a) * stays, b + (v - b) * stays);
        },
      };
    },
  };
}

/** @param {object} doc the model, which has a frame if its character has other proportions than the template */
export const createAnatomy = (doc) => (doc.frame ? fittedAnatomy(doc) : templateAnatomy(doc));
