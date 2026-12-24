import { rad } from './skeleton.js';

/** Turns and scales whatever is drawn from now on about one place. */
export function around(c, [x, y], angle, sx = 1, sy = 1) {
  c.translate(x, y);
  c.rotate(angle);
  c.scale(sx, sy);
  c.translate(-x, -y);
}

/**
 * Draws a picture as the settings of its layer tell, which move it before any bone does. layerMatrix does the same for a place.
 * @param {CanvasRenderingContext2D} c
 * @param {CanvasImageSource} picture
 * @param {{ x: number, y: number, width: number, height: number }} part
 * @param {{ x?: number, y?: number, scale?: number, rotation?: number, pivotX?: number, pivotY?: number }} [patch]
 * @param {number} [left] where the picture begins, if that is not where the part does
 * @param {number} [top]
 */
export function drawPicture(c, picture, part, patch, left = part.x, top = part.y) {
  const [dx, dy] = [patch?.x || 0, patch?.y || 0],
    scale = patch?.scale ?? 1,
    rotation = patch?.rotation ?? 0;
  if (scale !== 1 || rotation !== 0) {
    const pivotX = part.x + dx + part.width * (patch?.pivotX ?? 0.5),
      pivotY = part.y + dy + part.height * (patch?.pivotY ?? 0.5);
    around(c, [pivotX, pivotY], rotation * rad, scale, scale);
  }
  c.drawImage(picture, left + dx, top + dy);
}
