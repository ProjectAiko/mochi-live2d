// What is stored of a character when an AI has drawn some of its layers again. The pictures from before stay with it, so that
// every layer can have its own one back, however often it was drawn.

const pick = ({ x, y, width, height, url }) => ({ x, y, width, height, url });
const without = (entries, ids) => Object.fromEntries(Object.entries(entries ?? {}).filter(([id]) => !ids.includes(id)));

/**
 * The change of a stored character, for `update` of the character store.
 * @param {{ partOverrides?: object, earlier?: object }} record
 * @param {Record<string, { x: number, y: number, width: number, height: number, url: string }>} pictures by layer
 */
export function withPictures(record, pictures) {
  const before = Object.keys(pictures).filter((id) => !Object.hasOwn(record.earlier ?? {}, id))
    // A copy of the built-in character has no pictures of its own for her layers.
    .map((id) => [id, record.partOverrides?.[id] ?? null]);
  return {
    partOverrides: Object.fromEntries(Object.entries(pictures).map(([id, picture]) => [id, pick(picture)])),
    earlier: { ...record.earlier, ...Object.fromEntries(before) },
  };
}

/** The change that gives some layers the picture back that they had at first. */
export function withEarlier(record, ids) {
  const known = ids.filter((id) => Object.hasOwn(record.earlier ?? {}, id)), back = known.filter((id) => record.earlier[id]);
  return {
    partOverrides: Object.fromEntries(back.map((id) => [id, record.earlier[id]])),
    removed: known.filter((id) => !back.includes(id)),
    earlier: without(record.earlier, known),
  };
}

/** What is left of the earlier pictures after a file has brought others for some layers. */
export const earlierWithout = (record, ids) => without(record?.earlier, ids);
