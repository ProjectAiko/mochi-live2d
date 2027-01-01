// What an AI may change about a character, how it is asked, and how its answer becomes settings. An answer is only text from
// somebody else: whatever it says ends up as a number within the limits of a slider, or nowhere.
import { SET_RANGES, aboutSets, setFields } from './ai-sets.js';
import { MOST_DRAWINGS } from './ai-units.js';
import { FACE, MOST_FACES, addFace, changeFace, cleanName, isSameFace } from './faces.js';
import { isSign } from './hands.js';
import { DICT } from './i18n.js';
import { picked } from './keyframes.js';
import { LAYER_LIMITS, compactLayer, isListed, offsetOf } from './layer-stage.js';
import { clamp, groupNames, limits } from './motion.js';
import { partLabel } from './part-labels.js';
import { followLayers } from './shape-follow.js';
import { rigControls } from './skeleton.js';
import { windPresets } from './wind.js';

const LAYER = {
  x: { range: LAYER_LIMITS.offset, step: 1, label: 'layer.offsetX' },
  y: { range: LAYER_LIMITS.offset, step: 1, label: 'layer.offsetY' },
  scale: { range: LAYER_LIMITS.scale, step: 0.01, label: 'layer.scale' },
  rotation: { range: LAYER_LIMITS.rotation, step: 0.1, label: 'layer.rotation' },
  opacity: { range: LAYER_LIMITS.opacity, step: 0.01, label: 'layer.opacity' },
  visible: { range: [0, 1], step: 1, label: 'layer.visible' },
};
const PHYSICS = ['gain', 'stiffness', 'damping', 'wind'];
const WIND = { strength: [0, 2], direction: [-1, 1], gust: [0, 1], turbulence: [0, 1] };
const WIND_STEP = { direction: 1 };
const SMALL_STEP = 0.01;
const MOST_NEW_FACES = 5;
const LONGEST_REPLY = 1200;
const LONGEST_TALK = 6;
// Far more than an answer needs. Everything else would only keep the page busy.
const LONGEST_ANSWER = 65536;
const MOST_TRIES = 40;

const LANGUAGES = { ja: 'Japanese', en: 'English', 'zh-TW': 'Traditional Chinese, as written in Taiwan', 'zh-CN': 'Simplified Chinese' };

const field = (properties) => ({
  type: 'object', additionalProperties: false, required: Object.keys(properties), properties,
});
const list = (items) => ({ type: 'array', items });
/** What an answer looks like. Codex wants every property to be required. */
export const ANSWER = field({
  reply: { type: 'string' },
  changes: list(field({ field: { type: 'string' }, value: { type: 'number' } })),
  faces: list(field({
    name: { type: 'string' },
    values: list(field({ control: { type: 'string', enum: FACE.map(([key]) => key) }, value: { type: 'number' } })),
  })),
  drawings: list(field({ layer: { type: 'string' }, wish: { type: 'string' } })),
});

const rounded = (value, step) => Number((Math.round(value / step) * step).toFixed(2));
const isLocked = (state, id) => offsetOf(state.layers, id).locked;
const windOf = (state) => state.wind ?? windPresets.calm;

/**
 * Every setting that an AI may change, by the name that it uses: how far it goes, what it is now, and how to get a state in which
 * it is something else.
 * @param {{ parts: object[] }} doc
 * @param {object} state
 */
export function fieldsOf(doc, state) {
  const layers = doc.parts.filter((part) => isListed(part) && !part.missing && !isLocked(state, part.id)).flatMap(({ id }) =>
    Object.entries(LAYER).map(([name, { range, step, label }]) => [`layer.${id}.${name}`, {
      range, step, part: id, label,
      now: Number(offsetOf(state.layers, id)[name]),
      put: (to, value) => ({
        ...to,
        layers: { ...to.layers, [id]: compactLayer({ ...to.layers[id], [name]: name === 'visible' ? value === 1 : value }) },
      }),
    }]));
  const physics = Object.keys(groupNames).filter((group) => state.groups[group]).flatMap((group) => PHYSICS.map((name, i) =>
    [`physics.${group}.${name}`, {
      range: limits[i], step: SMALL_STEP, group, label: 'phys.p' + i, now: state.groups[group][i],
      put: (to, value) => ({
        ...to, groups: { ...to.groups, [group]: to.groups[group].map((old, n) => (n === i ? value : old)) },
      }),
    }]));
  const rig = rigControls.map(([key, , min, max]) => [`rig.${key}`, {
    range: [min, max], step: SMALL_STEP, label: 'rig.' + key, now: state.rig[key],
    put: (to, value) => ({ ...to, rig: { ...to.rig, [key]: value } }),
  }]);
  const wind = Object.entries(WIND).map(([key, range]) => [`wind.${key}`, {
    range, step: WIND_STEP[key] ?? SMALL_STEP, label: 'wind.' + key, now: windOf(state)[key],
    put: (to, value) => ({ ...to, wind: { ...windOf(to), [key]: value } }),
  }]);
  return new Map([...layers, ...setFields(doc.parts, state.layers), ...rig, ...physics, ...wind]);
}

/** Where the object ends that begins at a place of a text, or -1. */
function endOf(text, from) {
  let depth = 0, isQuoted = false;
  for (let i = from; i < text.length; i++) {
    const letter = text[i];
    if (isQuoted && letter === '\\') i++;
    else if (letter === '"') isQuoted = !isQuoted;
    else if (!isQuoted && letter === '{') depth++;
    else if (!isQuoted && letter === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** The first object in a text that is an answer. Some programs write around it. */
function findAnswer(text) {
  const isAnswer = (value) => typeof value?.reply === 'string' && Array.isArray(value.changes);
  let at = -1;
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    at = text.indexOf('{', at + 1);
    if (at < 0) return null;
    try {
      const value = JSON.parse(text.slice(at, endOf(text, at)));
      if (isAnswer(value)) return value;
    } catch {
      // Something else has begun here.
    }
  }
  return null;
}

/**
 * @param {string} text what a program has written
 * @returns {{ reply: string, changes: { field: string, value: number }[], faces: { name: string, values: object[] }[],
 *   drawings: { layer: string, wish: string }[] }}
 */
export function readAnswer(text) {
  const found = text.length <= LONGEST_ANSWER ? findAnswer(text) : null;
  if (!found) throw Error('ai.error.unreadable');
  const isChange = (item) => typeof item?.field === 'string' && Number.isFinite(item.value),
    isFace = (item) => typeof item?.name === 'string' && Array.isArray(item.values),
    isDrawing = (item) => typeof item?.layer === 'string' && typeof item.wish === 'string',
    listOf = (items) => (Array.isArray(items) ? items : []);
  return {
    reply: found.reply.replace(/[\p{Cc}\p{Bidi_C}\s]+/gu, ' ').trim().slice(0, LONGEST_REPLY),
    changes: found.changes.filter(isChange).map(({ field: name, value }) => ({ field: name, value })),
    faces: listOf(found.faces).filter(isFace).slice(0, MOST_NEW_FACES),
    drawings: listOf(found.drawings).filter(isDrawing).map(({ layer, wish }) => ({ layer, wish })),
  };
}

function readFace({ name, values }) {
  const clean = cleanName(name), known = new Map(FACE.map(([key, ...range]) => [key, range]));
  const read = values.filter((item) => known.has(item?.control) && Number.isFinite(item.value)).map(({ control, value }) =>
    [control, rounded(clamp(value, ...known.get(control)), picked.includes(control) ? 1 : SMALL_STEP)]);
  const moved = Object.fromEntries(read.filter(([, value]) => value !== 0));
  return clean && Object.keys(moved).length ? { name: clean, values: moved } : null;
}

/** The faces of an answer. One that the character has already is the same one with other values. */
function planFaces(own, painted) {
  const read = painted.map(readFace).filter(Boolean), byName = new Map(read.map((face) => [face.name, face])),
    known = new Map(own.map((face) => [face.name, face])),
    all = [...byName.values()].map((face) => ({ ...face, isNew: !known.has(face.name) })),
    fresh = all.filter(({ isNew }) => isNew).slice(0, MOST_FACES - own.length);
  return all.filter((face) => (face.isNew ? fresh.includes(face) : !isSameFace(known.get(face.name).values, face.values)));
}
const putFace = (own, { name, values, isNew }) =>
  (isNew ? addFace(own, name, values) : changeFace(own, own.find((face) => face.name === name).id, values));

/**
 * What a character would be like with an answer. The same answer can be taken again after somebody has changed something else.
 * @returns {{ state: object, changes: object[], faces: { name: string, values: object, isNew: boolean }[], refused: string[] }} `state` is the
 *   same object if nothing changes, and `refused` are the names that stand for nothing here
 */
export function planChanges(doc, state, { changes: wanted, faces: painted }) {
  const fields = fieldsOf(doc, state),
    last = new Map(wanted.filter(({ field: name }) => fields.has(name)).map(({ field: name, value }) => {
      const { range, step } = fields.get(name);
      return [name, rounded(clamp(value, ...range), step)];
    })),
    changes = [...last].map(([name, to]) => ({ field: name, ...fields.get(name), to })).filter(({ now, to }) => now !== to),
    own = state.expressions ?? [], faces = planFaces(own, painted);
  const refused = [...new Set(wanted.map(({ field: name }) => name).filter((name) => !fields.has(name)))];
  if (!changes.length && !faces.length) return { state, changes, faces, refused };
  const moved = changes.reduce((to, { put, to: value }) => put(to, value), state);
  return {
    changes, faces, refused,
    state: {
      ...moved,
      shapes: followLayers(state.shapes, doc.parts, state.layers, moved.layers),
      ...(faces.length && { expressions: faces.reduce(putFace, own) }),
    },
  };
}

const range = ([min, max]) => `${min} to ${max}`;
const english = (key) => DICT.en[key];

function layerLines(doc, state) {
  const shown = doc.parts.filter((part) => isListed(part) && !part.missing);
  const line = (part) => {
    const { visible, locked, x, y, scale, rotation, opacity } = offsetOf(state.layers, part.id),
      now = [x && `x ${x}`, y && `y ${y}`, scale !== 1 && `scale ${scale}`, rotation && `rotation ${rotation}`,
        opacity !== 1 && `opacity ${opacity}`, !visible && 'visible 0', locked && 'LOCKED: leave it alone'].filter(Boolean);
    return `${part.id}: ${partLabel(part.id, 'en')}, at ${part.x},${part.y}, size ${part.width}x${part.height}` +
      (now.length ? ` [now ${now.join(', ')}]` : '');
  };
  const signs = shown.filter(({ id }) => isSign(id)).map(({ id }) => id);
  return [...shown.filter(({ id }) => !isSign(id)).map(line), signs.length && `Pictures of hand signs, as layers of their own: ${signs.join(', ')}`]
    .filter(Boolean).join('\n');
}

const faceLine = ({ name, values }) => `"${name}": ${Object.entries(values).map(([key, value]) => `${key} ${value}`).join(', ')}`;
const OUTCOMES = { taken: 'The user took this.', pending: 'The user sees this on the character and has not taken it yet.' };
const turnText = ({ wish, reply, drawn, outcome }) => [`User: ${wish}`, `You: ${reply}`,
  drawn.length && `(Drawn again: ${drawn.map(({ layer, wish: order }) => `${layer}, "${order}"`).join('; ')})`,
  `(${OUTCOMES[outcome] ?? 'The user did not take anything of this.'})`].filter(Boolean).join('\n');

const ABOUT_DRAWING = `- "drawings" holds the layers that a painter has to draw again, at most ${MOST_DRAWINGS}: "layer" is the name of a layer, and "wish" tells the painter in English what is to be different about its picture, with everything that the user has said about it: colours, patterns, shapes, details. Use it whenever the user wants another colour, pattern, hairstyle or piece of clothing, or anything else that no setting can do, and never for what a setting does, because every drawing takes a minute and uses up the plan of the user. A name without R or L at its end stands for the layer of both sides, like "iris" for irisR and irisL, when both get the same. The painter goes on from the layer as it is now, also with what was drawn before, so "a little darker" is enough there. In "reply" say what is being drawn, not that it is done.
- You cannot add a layer or make a motion. Say so in "reply" where the wish needs that, and say what would be possible instead.`;
const noDrawing = (how) => `- "drawings" stays empty. You cannot draw, recolour or reshape a picture, or make a motion. Where the wish needs that, change nothing and say so in "reply". Pictures can be drawn again once ${how}.`;

/**
 * What an AI is asked.
 * @param {{ doc: object, state: object, wish: string, lang: string, about?: string[], hasPicture?: boolean, canDraw?: boolean,
 *   howToDraw?: string,
 *   talk?: { wish: string, reply: string, drawn: { layer: string, wish: string }[], outcome: string | null }[] }} about `talk` is
 *   what was said before, so that somebody can say "a little more", and `about` are the layers that the user has pointed at
 */
export function questionFor({ doc, state, wish, lang, about = [], talk = [], hasPicture = false, canDraw = false, howToDraw = 'an AI that draws is there' }) {
  const rig = rigControls.map(([key, , min, max]) => `rig.${key}: ${english('rig.' + key)}, ${range([min, max])} [now ${state.rig[key]}]`),
    physics = Object.keys(groupNames).filter((group) => state.groups[group]).map((group) =>
      `physics.${group}: ${english('group.' + group)} [now ${PHYSICS.map((name, i) => `${name} ${state.groups[group][i]}`).join(', ')}]`),
    wind = Object.entries(WIND).map(([key, limit]) => `wind.${key}: ${range(limit)}`),
    before = talk.slice(-LONGEST_TALK).map(turnText), ownFaces = state.expressions ?? [];
  return `You help with a 2D anime character that moves like Live2D. The user talks with you about what they want, and you answer with the settings that do it${canDraw ? ' and the layers that have to be drawn again' : ''}. The user sees your changes on the character before they take them.

Rules:
- "reply" is for the user: one to three short sentences in ${LANGUAGES[lang] ?? LANGUAGES.en} about what you are changing, or the answer to a question. Do not use the names of settings or layers there.
- "changes" holds only what has to change, each with its new value, not the difference. Prefer small, careful steps. Leave everything else out.
- "faces" holds facial expressions, and only when the user asks for a new one or wants one of the character's own changed. Otherwise it is empty. Leave out controls that are 0.
- A layer with R at the end of its name belongs to the character's own right side, which is on the LEFT of the picture, and L is the other one. When the user does not name a side, change both in the same way. The eyes and the mouth consist of several layers that only fit together: change those with set.eyeR, set.eyeL and set.mouth, never one by one.
${canDraw ? ABOUT_DRAWING : noDrawing(howToDraw)}

The canvas is ${doc.w} x ${doc.h} pixels, x to the right and y down.${hasPicture ? ' The attached picture shows the whole canvas as it is now, smaller.' : ''}

Layers, from the back to the front. Every one has the fields layer.<name>.x and .y (moves it, ${range(LAYER.x.range)} pixels), .scale (${range(LAYER.scale.range)}, around its middle), .rotation (degrees, clockwise), .opacity (0 to 1) and .visible (0 or 1):
${layerLines(doc, state)}

Sets of layers that move and grow as one, around their common middle. Each has .x and .y (${range(SET_RANGES.x)} pixels from where it is now) and .scale (${range(SET_RANGES.scale)}, where 1 is as large as now):
${aboutSets(fieldsOf(doc, state)).join('\n')}

How the face and body are put together:
${rig.join('\n')}

How parts swing. Each has the fields ${PHYSICS.map((name, i) => `.${name} (${range(limits[i])})`).join(', ')}. More gain swings further, more stiffness swings back faster, more damping bounces less, and wind is how much the wind moves it:
${physics.join('\n')}

The wind${state.wind ? ` [now ${Object.entries(state.wind).map(([key, value]) => `${key} ${value}`).join(', ')}]` : ', which belongs to the motion until something here is set'}. Direction is -1 to the left, 1 to the right, 0 back and forth:
${wind.join('\n')}

Controls of a facial expression, each 0 at rest:
${FACE.map(([key, min, max]) => `${key} (${english('ctrl.' + key) ?? key}, ${range([min, max])})`).join(', ')}
${ownFaces.length ? `\nFacial expressions that the character has of its own. To change one, give it again in "faces" with exactly the same name and all of its values, also those that stay:\n${ownFaces.map(faceLine).join('\n')}\n` : ''}${before.length ? `\nWhat was said before:\n${before.join('\n')}\n` : ''}${about.length ? `\nThe user has pointed at this layer, so the wish is about it unless it says something else: ${about.join(' and ')}\n` : ''}
The wish of the user:
${wish}`;
}
