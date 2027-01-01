import { isOptional } from './hands.js';
import { readJoints } from './joints.js';
import { readSettings } from './motion.js';
import { compactLayer } from './layer-stage.js';
import { wasBuiltIn } from './replaced-art.js';
import { defaults } from './skeleton.js';
import { BUILTIN_CHARACTER_ID, readVersion } from './storage.js';
import { emptyWarps } from './warp.js';

export function initialEdits(doc) {
  return {
    layers: {},
    groups: structuredClone(doc.groups),
    rig: { ...defaults },
    warps: emptyWarps(),
    shapes: {},
  };
}

/** The built-in character comes with points of its own, which somebody can change like any others. */
export const ownEdits = (doc) => ({ ...initialEdits(doc), shapes: structuredClone(doc.shapes ?? {}) });

// `hands` tells that the settings of an arm are not meant for its hand, which has a layer of its own now. `shaped` tells that
// they are from a time when the built-in character had its points, so whichever are missing were taken away on purpose.
export function settingsFile(doc, state) {
  return { format: 'mochi-project/1', id: doc.id, hands: true, shaped: true, ...state };
}

// Keep the small editable settings separate from the immutable Aiko artwork
// and the large PSD textures. Never serialize image data into undo history.
export function createEditStore(doc) {
  const memory = new Map();
  const key = (id) => 'mochi-edits-v1:' + doc.id + ':' + id;

  /** `model` tells how the springs of the character are set unless somebody has changed them. */
  function load(id, model = doc) {
    let raw = memory.get(id);
    if (!raw) {
      try {
        raw = globalThis.localStorage?.getItem(key(id));
      } catch {}
    }
    const isOwn = id === BUILTIN_CHARACTER_ID;
    if (!raw) return isOwn ? { ...initialEdits(model), shapes: ownEdits(doc).shapes } : initialEdits(model);
    const settings = { ...initialEdits(model), ...readSettings(doc, raw) };
    if (!isOwn || JSON.parse(raw).shaped) return settings;
    return { ...settings, shapes: { ...ownEdits(doc).shapes, ...settings.shapes } };
  }

  function save(id, state, persistent = true) {
    const raw = JSON.stringify(settingsFile(doc, state));
    memory.set(id, raw);
    if (!persistent) return false;
    try {
      globalThis.localStorage.setItem(key(id), raw);
      return true;
    } catch {
      return false;
    }
  }

  function remove(id) {
    memory.delete(id);
    try {
      globalThis.localStorage?.removeItem(key(id));
    } catch {}
  }
  return { load, save, remove };
}

// Movement needs these parts. Without one the face or body has a hole, or the
// eyes or mouth vanish during a blink or a vowel.
const REQUIRED_PART = /^(face|neck|body|smile|round|cavity|(white|iris|upper|shut)[RL])$/;

export function missingParts(doc, importedIds) {
  const imported = new Set(importedIds);
  const missing = doc.parts.map((p) => p.id).filter((id) => !imported.has(id));
  return {
    missing,
    // Nobody has to hear about the layers that a character can do without.
    expected: missing.filter((id) => !isOptional(id)),
    required: missing.filter((id) => REQUIRED_PART.test(id)),
  };
}

export function withVisibility(state, ids, visible) {
  const layers = { ...state.layers };
  for (const id of ids) layers[id] = compactLayer({ ...layers[id], visible });
  return { ...state, layers };
}

export class EditHistory {
  constructor(state) {
    this.entries = [JSON.stringify(state)];
    this.index = 0;
  }
  get canUndo() {
    return this.index > 0;
  }
  get canRedo() {
    return this.index < this.entries.length - 1;
  }

  /** What was recorded last, as a copy. */
  get current() {
    return JSON.parse(this.entries[this.index]);
  }

  record(state, gesture) {
    const snapshot = JSON.stringify(state);
    if (snapshot === this.entries[this.index]) return false;
    if (gesture && gesture === this.gesture) {
      this.entries[this.index] = snapshot;
      return true;
    }
    this.gesture = gesture;
    this.entries.splice(this.index + 1);
    this.entries.push(snapshot);
    if (this.entries.length > 101) this.entries.shift();
    this.index = this.entries.length - 1;
    return true;
  }

  move(direction) {
    const snapshot = this.entries[this.index + direction];
    if (!snapshot) return null;
    this.gesture = null;
    this.index += direction;
    return JSON.parse(snapshot);
  }
}

// Store unshifted layer rectangles alongside (never baked into) the offsets. `isAiko` tells that the character is the built-in
// one with some new pictures, so that the others stay hers.
export function projectFile(doc, name, state, isAiko = false, version = 1) {
  return {
    format: 'mochi-character/1',
    name,
    version,
    ...(isAiko && { isAiko }),
    settings: settingsFile(doc, state),
    ...(doc.joints && { joints: doc.joints }),
    parts: doc.parts.map(({ id, x, y, width, height, url, missing }) => ({
      id,
      x,
      y,
      width,
      height,
      url,
      ...(missing && { missing }),
    })),
  };
}

// Older mixed projects baked absent parts into the backup as exact copies
// of Aiko's PNGs. Do not strip a complete backup of Aiko herself, which may
// have pictures that were replaced later.
export function fallbackDetector(originals, parts, replaced) {
  const byId = new Map(originals.map((p) => [p.id, p.url]));
  const isAiko = (id, url) => url === byId.get(id) || (!!url && wasBuiltIn(id, url, replaced));
  const mixed = parts.some((p) => !p.missing && !isAiko(p.id, p.url));
  return (id, url) => mixed && isAiko(id, url);
}

export function readProject(doc, raw) {
  const project = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (
    project?.format !== 'mochi-character/1' ||
    !Array.isArray(project.parts) ||
    typeof project.name !== 'string' ||
    !project.name.trim()
  )
    throw Error('edit.invalid');
  const ids = new Set(doc.parts.map((p) => p.id));
  for (const { id, x, y, width, height, url } of project.parts) {
    if (
      !ids.delete(id) ||
      ![x, y, width, height].every(Number.isInteger) ||
      x < 0 ||
      y < 0 ||
      width <= 0 ||
      height <= 0 ||
      x + width > doc.w ||
      y + height > doc.h ||
      typeof url !== 'string' ||
      !url.startsWith('data:image/png;base64,iVBORw0KGgo')
    )
      throw Error('error.layer');
  }
  // A backup may be older than the optional layers.
  if (![...ids].every(isOptional)) throw Error('edit.invalid');
  const isAiko = project.isAiko === true, own = new Map(doc.parts.map(({ id, url }) => [id, url]));
  const isFallback = isAiko ? (id, url) => own.get(id) === url || (!!url && wasBuiltIn(id, url)) : fallbackDetector(doc.parts, project.parts);
  const updates = project.parts.filter((p) => !p.missing && !isFallback(p.id, p.url));
  return {
    name: project.name.trim(),
    version: readVersion(project.version),
    updates,
    isAiko,
    unmatched: [],
    joints: readJoints(project.joints),
    state: {
      ...initialEdits(doc),
      ...readSettings(doc, project.settings),
    },
  };
}
