import { point } from './skeleton.js';

/** Fills up whatever is on a canvas until nothing of it can be seen through. */
export function makeSolid(c) {
  c.save();
  c.resetTransform();
  for (let i = 0; i < 10; i++) c.drawImage(c.canvas, 0, 0);
  c.restore();
}

/**
 * Puts together what is drawn as one picture, for example because it can be seen through and would look denser wherever its
 * pieces overlap. It is as sharp as the canvas and ends where that does, as the settings of a layer can make an arm huge.
 * @returns a function that draws the pieces. The places tell how far they reach. It returns another one, which shows all of it as
 *   often as somebody likes, on the canvas or within another blend, or nothing if none of it is on the canvas. A canvas may not
 *   draw it before a frame is complete, so it can only be used once in a frame.
 */
export function createBlend(makeCanvas) {
  let sheet = null;
  return (c, places, draw) => {
    const { a, b, c: skew, d, e, f } = c.getTransform(),
      seen = places.map((place) => point([a, b, skew, d, e, f], ...place)),
      [[left, width], [top, height]] = [c.canvas.width, c.canvas.height].map((size, n) => {
        const all = seen.map((place) => place[n]),
          first = Math.floor(Math.max(0, Math.min(...all)));
        return [first, Math.ceil(Math.min(size, Math.max(...all))) - first];
      });
    if (!(width > 0 && height > 0)) return null;
    if (!sheet || sheet.width < width || sheet.height < height)
      sheet = makeCanvas(Math.max(width, sheet?.width ?? 0), Math.max(height, sheet?.height ?? 0));
    const g = sheet.getContext('2d');
    g.clearRect(0, 0, sheet.width, sheet.height);
    g.save();
    g.setTransform(a, b, skew, d, e - left, f - top);
    draw(g);
    g.restore();
    return (target, opacity) => {
      // Another blend only has a part of the canvas.
      const at = target.getTransform();
      target.save();
      target.resetTransform();
      target.globalAlpha *= opacity;
      target.drawImage(sheet, left + Math.round(at.e - e), top + Math.round(at.f - f));
      target.restore();
    };
  };
}
