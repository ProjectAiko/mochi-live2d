import { LIMBS } from './hands.js';
import { compactLayer } from './layer-stage.js';
import { layerMatrix, point } from './skeleton.js';

/**
 * An arm had one layer before the hands got their own. In settings from then, whatever somebody has done to it goes for the rest
 * of the arm as well.
 * @param {{ parts: { id: string, x: number, y: number, width: number, height: number }[] }} doc
 * @param {Record<string, object>} layers the settings in the file
 */
export function withWholeArms({ parts }, layers) {
  const partOf = (id) => parts.find((part) => part.id === id);
  const follow = (side) => {
    const patch = layers['arm' + side],
      ids = LIMBS.map((limb) => limb + side);
    if (!patch || ids.some((id) => layers[id] || !partOf(id))) return [];
    const { elbow, pivotX, pivotY, ...settings } = patch,
      moved = layerMatrix(partOf('arm' + side), patch);
    return ids.map((id) => {
      const { x, y, width, height } = partOf(id),
        middle = [x + width / 2, y + height / 2],
        [dx, dy] = point(moved, ...middle).map((value, n) => value - middle[n]);
      return [id, compactLayer({ ...settings, x: dx, y: dy })];
    });
  };
  return { ...layers, ...Object.fromEntries(['R', 'L'].flatMap(follow)) };
}
