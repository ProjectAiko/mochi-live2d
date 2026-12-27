import { LANGS } from './i18n.js';
import { partLabelAliases } from './part-labels.js';

/**
 * The layers that carry a name of the template: its ID, or what the part is called in one of the languages.
 * @returns {(name: string) => { ids: string[], by: 'id' | 'label' } | null} two IDs for a layer that holds both sides
 */
export function exactNames(doc) {
  const labels = new Map(), sources = new Map(), pairs = new Map(),
    ids = new Map(doc.parts.map(({ id }) => [id.toLowerCase(), id]));
  for (const { id, label, source } of doc.parts) {
    if (label) labels.set(label.toLowerCase(), [id]);
    for (const lang of LANGS) for (const alias of partLabelAliases(id, lang.id)) labels.set(alias.toLowerCase(), [id]);
    if (source) sources.set(source.toLowerCase(), [...(sources.get(source.toLowerCase()) ?? []), id]);
    const partner = id.endsWith('R') && ids.get((id.slice(0, -1) + 'L').toLowerCase());
    if (!partner) continue;
    for (const lang of LANGS)
      for (const alias of partLabelAliases(id.slice(0, -1), lang.id)) pairs.set(alias.toLowerCase(), [id, partner]);
  }
  return (raw) => {
    const name = String(raw ?? '').trim().toLowerCase(), [start, ...rest] = name.split(/[·:|]/), id = ids.get(start.trim());
    // Other people call a layer "face" as well. Only the template puts an ID in front of a name.
    if (id && rest.length) return { ids: [id], by: 'id' };
    const found = (id && [id]) ?? labels.get(name) ?? sources.get(name.replace(/\.png$/, '')) ?? pairs.get(name);
    return found ? { ids: found, by: 'label' } : null;
  };
}
