import { keepPivot } from './ai-art.js';
import { planChanges } from './ai-adjust.js';
import { createRenderer } from './render.js';

const pictureOf = ({ x, y, width, height, url }) => ({ x, y, width, height, url });

/** The layers of a character once some of them have another picture: they turn around the same places as before. */
export function layersWith(layers, before, pictures) {
  const moved = before.filter(({ id }) => pictures[id] && layers[id]).map((part) => [part.id, keepPivot(layers[part.id], part, pictures[part.id])]);
  return { ...layers, ...Object.fromEntries(moved) };
}

/** What a character becomes with some answers of an AI, one after the other. */
export const stateWith = (model, state, answers) => answers.reduce((now, answer) => planChanges(model, now, answer).state, state);

/**
 * What the character would be like with what an AI has proposed. None of it is in the character yet.
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 */
export function createTrial(makeCanvas) {
  // A renderer prepares every picture, so it stays as long as they do.
  const made = new WeakMap();
  function artFor(pictures, model, textures) {
    const known = made.get(pictures);
    if (known?.of === model) return known;
    const parts = model.parts.map((part) => (pictures[part.id] ? { ...part, ...pictureOf(pictures[part.id]) } : part)),
      drawn = Object.fromEntries(Object.entries(pictures).map(([id, { canvas }]) => [id, canvas])),
      next = { model: { ...model, parts }, textures: { ...textures, ...drawn } },
      art = { ...next, of: model, render: createRenderer(next.model, next.textures, makeCanvas) };
    made.set(pictures, art);
    return art;
  }

  /**
   * @param {{ answers: object[], face?: object | null, pictures?: object | null } | null} proposal
   * @param {{ model: object, textures: object, state: object, render: Function }} now
   * @returns {{ model: object, textures: object, state: object, render: Function, face: object | null } | null}
   */
  return function tryOut(proposal, now) {
    if (!proposal) return null;
    const { answers, face = null, pictures } = proposal, { model, textures, render } = pictures ? artFor(pictures, now.model, now.textures) : now,
      state = pictures ? { ...now.state, layers: layersWith(now.state.layers, now.model.parts, pictures) } : now.state;
    return { model, textures, render, face, state: stateWith(model, state, answers) };
  };
}
