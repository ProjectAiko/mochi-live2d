import { frameFor, orderFor, picturesFrom, sheetOf } from './ai-art.js';
import { unitOf } from './ai-units.js';
import { partLabel } from './part-labels.js';

// As in the trials: enough to see the style of the lines and the colours.
const PORTRAIT_HEIGHT = 1400;
const THUMB = 300;

const dataOf = (canvas) => canvas.toDataURL('image/png').split(',')[1];

async function decode(base64) {
  const image = new Image();
  image.src = 'data:image/png;base64,' + base64;
  await image.decode();
  return image;
}

/**
 * Has an AI draw layers of the character again.
 * @param {{ source: { draw: Function }, editor: { look: Function, portrait: Function }, makeCanvas: Function }} page
 */
export function createPainting({ source, editor, makeCanvas }) {
  function thumbOf({ width, height }, draws) {
    const scale = THUMB / Math.max(width, height), canvas = makeCanvas(Math.round(width * scale), Math.round(height * scale)),
      c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.scale(scale, scale);
    draws(c);
    return canvas.toDataURL('image/png');
  }

  /**
   * @param {{ number: number, program: string, ids: string[], wish: string, proposal: object | null }} order `program` is the one
   *   that draws, and `proposal` what the character has on trial, because the new pictures go on from there
   * @returns {Promise<{ pictures: object, thumbs: string[] }>} the pictures by layer, and small ones of before and after
   */
  return async function paint({ number, program, ids, wish, proposal }) {
    const { model, textures } = editor.look(proposal),
      // Copies, because a character that is opened meanwhile puts its own places into the same parts.
      parts = ids.map((id) => ({ ...model.parts.find((part) => part.id === id) })),
      frame = frameFor(parts), sheet = sheetOf(frame, parts, textures, makeCanvas),
      text = orderFor({ frame, wish, count: ids.length, name: partLabel(unitOf(ids), 'en') }),
      size = `${frame.width}x${frame.height}`, seen = [dataOf(sheet), editor.portrait(PORTRAIT_HEIGHT, { proposal })],
      drawn = await decode(await source.draw({ number, program, text, size, pictures: seen })),
      pictures = picturesFrom(drawn, frame, parts, model, makeCanvas), { box, scale, left, top } = frame;
    return {
      pictures,
      thumbs: [
        thumbOf(frame, (c) => c.drawImage(sheet, 0, 0)),
        thumbOf(frame, (c) => {
          for (const { x, y, width, height, canvas } of Object.values(pictures))
            c.drawImage(canvas, left + (x - box.x) * scale, top + (y - box.y) * scale, width * scale, height * scale);
        }),
      ],
    };
  };
}
