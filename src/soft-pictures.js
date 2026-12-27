// Draws pictures that usually need no mesh, as nothing on them bends, with one that the points of a part can change.
import { readPicture } from './arm-picture.js';
import { lines, withInk } from './ink-mesh.js';
import { createPainter, deform, grid } from './mesh.js';

// How far the lines of such a mesh are apart. Their number is limited, and the shaper makes them finer.
const STEP = 14;

export function createSoftPictures(makeCanvas) {
  const known = new WeakMap();
  const layOut = (picture, left, top, isChanging) => {
    const { width, height } = picture, xs = lines(left, left + width, STEP), ys = lines(top, top + height, STEP),
      paint = createPainter(makeCanvas);
    // Another picture may be on a canvas the next time.
    if (isChanging) return { mesh: grid({ xs, ys }), source: picture, left, top, paint };
    const own = readPicture({ x: left, y: top, width, height }, picture, makeCanvas);
    return { ...own, mesh: withInk(grid({ xs, ys }), own.ink, [own.left, own.top]), paint };
  };
  /**
   * @param {ReturnType<import('./shaper.js').createShaper>} shaper
   * @param {string} id the part whose points count
   * @param {CanvasImageSource} picture which begins at `left` and `top`
   * @param {(x: number, y: number) => [number, number]} project where the stage shows a place of it
   */
  return function draw(c, shaper, id, picture, [left, top], project, isChanging = false) {
    if (!known.has(picture)) known.set(picture, layOut(picture, left, top, isChanging));
    const own = known.get(picture);
    own.paint(c, shaper.shape(id, deform(own.mesh, project)), own.source, own.left, own.top);
  };
}
