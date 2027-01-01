// The model that moves a character: the one of the template, with the bones and the springs that suit its pictures.
import { fitDoc } from './frame.js';
import { findJoints, isElsewhere } from './joints.js';
import { fitGroups } from './physics-fit.js';

/**
 * Finds the joints of a character that the template would not move well.
 * @param {{ parts: object[], textures: Record<string, CanvasImageSource> }} built see `createAssetBuilder`
 * @param {boolean} isNamed whether all its layers have the names of the template
 */
export function measureCharacter({ parts, textures }, isNamed, makeCanvas) {
  const pictures = parts.filter(({ missing }) => !missing).map(({ id, x, y, width, height }) => ({
    id, x, y, width, height,
    // Only some of them are looked at.
    get canvas() {
      const canvas = makeCanvas(width, height);
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(textures[id], 0, 0);
      return canvas;
    },
  }));
  const joints = findJoints(pictures);
  return joints && isElsewhere(joints, isNamed) ? joints : null;
}

/**
 * @param {object} doc the model of the template
 * @param {object[]} parts the pictures of the character
 * @param {object[]} usual those of the template
 * @param {ReturnType<typeof measureCharacter>} [joints]
 */
export function modelFor(doc, parts, usual, joints) {
  const model = fitDoc({ ...doc, parts }, joints);
  return joints ? { ...model, groups: fitGroups(doc, usual, model) } : model;
}

/** The parts that a stored character has, as `modelFor` needs them. A copy of the built-in one has all of hers. */
export const storedParts = (usual, overrides = {}, isAiko = false) =>
  usual.map((part) => (overrides[part.id] ? { ...part, ...overrides[part.id] } : { ...part, ...(!isAiko && { missing: true }) }));
