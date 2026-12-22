import { fallbackDetector } from './edit-state.js';

async function decodeImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Combines the built-in parts with the artwork of a custom character. Parts
// without artwork become transparent tiles, so no control, backup or export can
// bring the built-in artwork into a custom character.
export function createAssetBuilder(builtInParts, builtInTextures, makeCanvas) {
  async function replace(parts, textures, overrides) {
    const byId = new Map(parts.map((p) => [p.id, p]));
    const isFallback = fallbackDetector(builtInParts,
      Object.entries(overrides).map(([id, data]) => ({ id, url: data?.url })));
    await Promise.all(
      Object.entries(overrides).map(async ([id, data]) => {
        const target = byId.get(id);
        if (!target || !data?.url || isFallback(id, data.url)) return;
        const { x, y, width, height, url } = data;
        Object.assign(target, { x, y, width, height, url });
        const image = await decodeImage(url);
        if (image.width !== width || image.height !== height) throw Error('edit.invalid');
        textures[id] = image;
      }),
    );
  }

  return async function buildAssets(overrides) {
    const parts = builtInParts.map((p) => ({ ...p }));
    if (!overrides || typeof overrides !== 'object') return { parts, textures: { ...builtInTextures } };
    const textures = {};
    await replace(parts, textures, overrides);
    for (const p of parts) {
      if (textures[p.id]) continue;
      const blank = makeCanvas(p.width, p.height);
      p.missing = true;
      p.url = blank.toDataURL('image/png');
      textures[p.id] = blank;
    }
    return { parts, textures };
  };
}
