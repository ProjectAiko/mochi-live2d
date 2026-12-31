// Lets somebody put points on a part, connect them, and drag them to change its shape.
import { closeUp } from './camera.js';
import { isSign } from './hands.js';
import { upperBody } from './keyframes.js';
import { clamp } from './motion.js';
import { boxOf, pointsFor, shapedParts } from './part-points.js';
import { ALWAYS, POSES, SLIDERS, weigher } from './shape-keys.js';
import { onPicture, onStage, stretched, unstretched } from './shaper.js';
import {
  addPoint, dragPoint, EMPTY, GROUPS, movesAt, MOST_POINTS, netOf, placePoint, removePoint, resetKey, spreadAnew,
  toggleLink,
} from './shape-points.js';
import { TURN_IDS } from './warp.js';

// How close to a point the pointer has to be, in pixels of the screen.
const GRIP = 13;
// The keys that move the selected point.
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TURN = 'turn';
const isBody = ({ control }) => upperBody.includes(control) || control === 'breath';
// Most sliders of the body are in degrees, and the others go to 1.
const amountOf = ({ max }, value) => (max > 2 ? `${Math.round(value)}°` : `${Math.round(value * 100)}%`);
const TEAL = '#0f766e';
const isSignKey = (name) => /^sign[RL]$/.test(name);
// How much of the stage a part takes up when somebody chooses it, and how close they can get.
const FILL = 0.6;
const [CLOSE_VIEW, CLOSEST_VIEW] = [4, 8];

// Where the stage has what is painted. The mesh of an eye or a mouth is larger if a character lacks some of the layers,
// because it goes on to where the template has them.
function placesOf(meshes, { x, y, width, height }) {
  const isPainted = ([u, v]) => u >= x && u <= x + width && v >= y && v <= y + height,
    painted = meshes.flatMap(({ uv, before }) => before.filter((_, i) => isPainted(uv[i])));
  return painted.length ? painted : meshes.flatMap(({ before }) => before);
}
function drawLines(c, at, pairs, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (const [i, j] of pairs) {
    c.moveTo(...at[i]);
    c.lineTo(...at[j]);
  }
  c.stroke();
}
function drawNet(c, at, { triangles, rim }, links, selected, pixel) {
  const lines = triangles.length ? triangles.flatMap(([i, j, k]) => [[i, j], [j, k], [k, i]]) : rim;
  c.save();
  drawLines(c, at, lines, '#ffffff80', 2.2 * pixel);
  drawLines(c, at, lines, TEAL + 'c0', pixel);
  drawLines(c, at, links, '#d97706', 2.2 * pixel);
  c.lineWidth = 1.6 * pixel;
  c.strokeStyle = '#fff';
  for (const [i, place] of at.entries()) {
    c.beginPath();
    c.arc(...place, (i === selected ? 6.5 : 4.4) * pixel, 0, Math.PI * 2);
    c.fillStyle = i === selected ? '#e11d48' : TEAL;
    c.fill();
    c.stroke();
  }
  c.restore();
}

/**
 * @param {object} host
 * @param {(id: string) => HTMLElement} host.$
 * @param {(key: string, values?: object) => string} host.tr
 * @param {(id: string) => string} host.labelOf the name of a part
 * @param {() => { shapes: object, layers: object }} host.getState
 * @param {(shapes: object) => void} host.setShapes
 * @param {() => void} host.commit keeps what has changed
 * @param {() => object[]} host.getParts
 * @param {(id: string) => CanvasImageSource} host.pictureOf
 * @param {() => string | null} host.directionNow the direction that the head turns to, if it is one of the nine
 * @param {() => string} host.faceDirection turns the head to the closest one of them
 * @param {() => object} host.getPose
 * @param {() => object} host.getShown what the stage shows, which can be something else while the character speaks or acts
 * @param {(pose: object) => void} host.takePose makes the character do that and nothing else, but the head stays in its direction
 * @param {(id: string) => object | null} host.poseOf the pose without which nobody can see a part, if it needs one
 * @param {() => void} host.pause
 * @param {(id: string) => void} host.showPart makes sure that the stage shows a part
 * @param {(text?: string) => void} host.say shows a message, or what the stage usually says
 * @param {() => void} host.redraw
 * @param {(width: number, height: number) => HTMLCanvasElement} host.makeCanvas
 */
export function createPointEditor(host) {
  const { $, tr, getState, redraw } = host, target = $('pointTarget');
  let tool = 'move', selected = -1, drag = null, last = null;
  // Without a `zoom`, it is found out for the part when it is drawn.
  let zoom = null, spot = null, middle = null, isMoving = false, zoomBefore = null;
  // What a change of the shape is for: one end of a slider, `TURN` for the direction that the head has now, or always.
  let when = ALWAYS;
  const sliderNow = () => SLIDERS.find(({ control }) => control === POSES[when]?.control);
  // The pose that the character has taken so that somebody can see the chosen part.
  let held = null;

  const shapeOf = () => getState().shapes[target.value] ?? EMPTY;
  const keyNow = () => (when === TURN ? host.directionNow() : when);
  // Halfway to a pose only half of a change would be seen.
  const isThere = () => (POSES[when] ? weigher(host.getPose())(when, target.value) === 1 : !!keyNow()) &&
    Object.entries(host.poseOf(target.value) ?? {}).every(([name, value]) => !isSignKey(name) || host.getPose()[name] === value);
  // Speech and actions cover the pose for as long as they take.
  const isSeen = () => weigher(host.getShown())(keyNow(), target.value) === 1;
  function goThere() {
    held = host.poseOf(target.value);
    if (!POSES[when]) host.faceDirection();
    if (POSES[when] || held) host.takePose({ ...held, ...POSES[when]?.pose });
    isMoving = true;
  }
  function chooseWhen(next) {
    release();
    const before = when;
    when = next;
    if (POSES[before] && !POSES[when]) {
      host.takePose({ ...held });
      isMoving = true;
    }
    if (when === ALWAYS) host.say();
    else if (!isThere()) goThere();
    sync();
    redraw();
  }
  // Goes anywhere between the ends of the slider, where the shape is somewhere in between as well. The view stays where it is
  // for as long as somebody drags, or the change of the shape would be hard to see.
  function slide(value, isDone = true) {
    release();
    const { control, low, high } = sliderNow(), end = value < 0 ? low : value > 0 ? high : POSES[when];
    when = end.key;
    host.takePose({ ...held, ...end.pose, [control]: value });
    isMoving = isDone;
    host.say();
    sync();
    redraw();
  }
  function change(shape) {
    const { [target.value]: _, ...others } = getState().shapes;
    host.setShapes(shape.points.length ? { ...others, [target.value]: shape } : others);
    redraw();
  }
  function finish(shape) {
    drag = null;
    change(shape);
    host.commit();
    sync();
  }

  function sync() {
    const { points, keys } = shapeOf();
    if (selected >= points.length) selected = -1;
    for (const button of $('pointTools').children) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    $('pointKeys').value = POSES[when]?.control ?? when;
    syncUsed(keys);
    syncSlider();
    $('pointCount').textContent = tr('shape.count', { n: points.length });
    $('pointRemove').disabled = selected < 0;
    $('pointsClear').disabled = !points.length;
    $('pointsReset').disabled = !keys[keyNow() ?? ''];
    $('pointReachValue').textContent = `${$('pointReach').value} px`;
  }
  // The ends of the slider, and which of them have a shape.
  function syncSlider() {
    const slider = sliderNow(), { points, keys } = shapeOf();
    $('pointSlider').hidden = !slider;
    if (slider) {
      const { control, min, max, low, high } = slider, value = host.getPose()[control] ?? 0;
      Object.assign($('pointAmount'), { min, max, step: max > 2 ? 1 : 0.01 });
      $('pointAmount').value = String(value);
      $('pointAmountValue').textContent = amountOf(slider, value);
      $('pointLow').hidden = !low;
      for (const [id, end] of [['pointLow', low], ['pointHigh', high]]) {
        if (!end) continue;
        $(id).textContent = tr(id === 'pointLow' ? 'shape.low' : 'shape.high', { n: amountOf(slider, end.value) });
        $(id).setAttribute('aria-pressed', String(value === end.value));
        $(id).classList.toggle('edited', !!keys[end.key]);
      }
      $('pointMiddle').setAttribute('aria-pressed', String(value === 0));
    }
    const isBetween = tool === 'move' && slider && !isThere();
    $('pointHint').textContent =
      tr(!points.length && tool !== 'add' ? 'shape.hint.empty' : isBetween ? 'shape.hint.between' : `shape.hint.${tool}`);
  }
  const nameOf = (key) => {
    const end = POSES[key], slider = end && SLIDERS.find(({ control }) => control === end.control);
    return end ? `${tr('ctrl.' + end.control)} ${amountOf(slider, end.value)}` : tr('shape.when.' + key);
  };
  // Whatever has a shape already is one click away.
  function syncUsed(keys) {
    const used = [ALWAYS, TURN, ...Object.keys(POSES)].filter((key) => (key === TURN ? TURN_IDS.some((id) => keys[id]) : keys[key]));
    $('pointUsed').hidden = !used.length;
    $('pointUsed').replaceChildren(...used.map((key) => {
      const button = document.createElement('button');
      Object.assign(button, { type: 'button', textContent: nameOf(key), onclick: () => chooseWhen(key) });
      button.dataset.when = key;
      button.setAttribute('aria-pressed', String(key === when));
      return button;
    }));
  }
  function syncKeys() {
    const groupOf = (name, sliders) => {
      const group = document.createElement('optgroup');
      group.label = tr(name);
      group.append(...sliders.map(({ control }) => new Option(tr('ctrl.' + control), control)));
      return group;
    };
    $('pointKeys').replaceChildren(new Option(tr('shape.when.always'), ALWAYS), new Option(tr('shape.when.turn'), TURN),
      groupOf('shape.when.body', SLIDERS.filter(isBody)), groupOf('shape.when.face', SLIDERS.filter((slider) => !isBody(slider))));
  }

  function syncTargets() {
    const before = target.value, ids = shapedParts(host.getParts());
    target.replaceChildren(...ids.map((id) => new Option(host.labelOf(id), id)));
    target.value = ids.includes(before) ? before : ids[0] ?? '';
    selected = -1;
    zoom = spot = zoomBefore = null;
    syncKeys();
    sync();
  }

  function setZoom(value) {
    zoom = clamp(value, 1, CLOSEST_VIEW);
    $('pointZoom').value = String(zoom);
    $('pointZoomValue').textContent = `${zoom.toFixed(1)}×`;
  }
  // What makes a sign visible, and is over as soon as somebody chooses another part.
  function takeHold() {
    const next = host.poseOf(target.value);
    if (!next && !held) return;
    held = next;
    host.takePose({ ...held, ...POSES[when]?.pose });
    isMoving = true;
  }
  function lookAtPart() {
    host.showPart(target.value);
    zoom = spot = zoomBefore = null;
    takeHold();
  }

  function layersOf(id) {
    const { layers } = getState();
    return host.getParts().filter((part) => !part.missing && (GROUPS[id]?.includes(part.id) || part.id === id)).map((part) => ({
      picture: host.pictureOf(part.id), width: part.width, height: part.height,
      // Whatever has several layers is put together where their settings tell. So is the face, with the blush.
      x: part.x + (GROUPS[id] || id === 'face' ? layers[part.id]?.x ?? 0 : 0),
      y: part.y + (GROUPS[id] || id === 'face' ? layers[part.id]?.y ?? 0 : 0),
    }));
  }

  // A hand that turns over is another picture, which somebody can choose as well.
  function whyHidden() {
    const hasSigns = host.getParts().some(({ id, missing }) => isSign(id) && !missing);
    return tr(hasSigns && /^hand[RL]$|Back$/.test(target.value) ? 'shape.turned' : 'shape.hidden');
  }

  // A raised arm is somewhere else than its picture. The view goes there, too.
  function follow() {
    isMoving = false;
    // This is while the stage is drawn, and another picture can only be asked for after that.
    Promise.resolve().then(redraw);
    // Both hands can make the same sign, and one of them is enough.
    const meshes = last.shown[target.value] ?? [],
      places = placesOf(isSign(target.value) ? meshes.slice(0, 1) : meshes, boxOf(layersOf(target.value)));
    if (!places.length) {
      // A raised hand shows its palm, which is another picture.
      zoomBefore ??= zoom;
      setZoom(1);
      return host.say(whyHidden());
    }
    if (zoomBefore) setZoom(zoomBefore);
    zoomBefore = null;
    const ends = [0, 1].map((n) => places.reduce(([low, high], place) =>
      [Math.min(low, place[n]), Math.max(high, place[n])], [Infinity, -Infinity]));
    spot = ends.map(([low, high]) => (low + high) / 2);
  }

  // Where the stage shows the points.
  function handles() {
    const meshes = last?.shown[target.value];
    if (!meshes?.length) return [];
    // The part may have got another point since it was drawn.
    const moves = last.movesOf(target.value) ?? [];
    return onStage(meshes, shapeOf().points).map((home, i) => {
      const { at, stretch } = home ?? { at: [NaN, NaN], stretch: [1, 0, 0, 1] },
        [dx, dy] = stretched(stretch, moves[i] ?? [0, 0]);
      return [at[0] + dx, at[1] + dy];
    });
  }
  function pick([x, y], pixel) {
    return handles().reduce((best, [u, v], i) => {
      const far = Math.hypot(u - x, v - y);
      return far < best.far ? { i, far } : best;
    }, { i: -1, far: GRIP * pixel }).i;
  }

  const tools = {
    add(index, place) {
      let at = index;
      if (at < 0) {
        const before = shapeOf(), spot = onPicture(last.shown[target.value], place),
          after = spot ? addPoint(before, spot) : before;
        if (after === before) return before.points.length >= MOST_POINTS && host.say(tr('shape.full', { n: MOST_POINTS }));
        change(after);
        at = after.points.length - 1;
      }
      selected = at;
      drag = { kind: 'place', index: at, from: shapeOf() };
    },
    link(index) {
      if (index < 0 || selected < 0 || index === selected) return void (selected = index === selected ? -1 : index);
      const before = shapeOf(), after = toggleLink(before, selected, index);
      selected = -1;
      if (after === before) return host.say(tr('shape.blocked'));
      finish(after);
    },
    move(index, place) {
      selected = index;
      if (index < 0) return;
      const shape = shapeOf(), key = keyNow(), { stretch } = onStage(last.shown[target.value], shape.points)[index];
      drag = { kind: 'move', index, key, start: place, from: movesAt(shape, key), stretch };
    },
  };

  function choose(next) {
    release();
    tool = next;
    selected = -1;
    sync();
    redraw();
  }
  function remove() {
    if (selected < 0) return;
    const shape = removePoint(shapeOf(), selected);
    selected = -1;
    finish(shape);
  }
  function release() {
    if (!drag) return;
    drag = null;
    host.commit();
    sync();
  }

  function select(by) {
    const { points } = shapeOf();
    if (!points.length) return;
    selected = (Math.max(selected, by > 0 ? -1 : 0) + by + points.length) % points.length;
    host.say(tr('shape.selected', { i: selected + 1, n: points.length }));
    sync();
    redraw();
  }
  function nudge([dx, dy]) {
    const shape = shapeOf(), home = last?.shown[target.value] && onStage(last.shown[target.value], shape.points)[selected];
    if (!home) return;
    // The character has to get there first, as with the pointer.
    if (tool !== 'add' && !isThere()) return goThere();
    if (tool !== 'add' && !isSeen()) return host.say(tr('shape.busy'));
    host.pause();
    const [x, y] = shape.points[selected];
    if (tool === 'add') return finish(placePoint(shape, selected, [x + dx, y + dy]));
    const key = keyNow(), by = unstretched(home.stretch, [dx, dy]);
    finish(dragPoint(shape, key, selected, movesAt(shape, key), by, Number($('pointReach').value)));
  }

  for (const button of $('pointTools').children) button.onclick = () => choose(button.dataset.tool);
  target.onchange = () => {
    drag = null;
    selected = -1;
    lookAtPart();
    sync();
    redraw();
  };
  $('pointKeys').onchange = () => {
    const { value } = $('pointKeys');
    chooseWhen(SLIDERS.find(({ control }) => control === value)?.high.key ?? value);
  };
  $('pointAmount').oninput = () => slide(Number($('pointAmount').value), false);
  $('pointAmount').onchange = () => slide(Number($('pointAmount').value));
  $('pointLow').onclick = () => slide(sliderNow().min);
  $('pointMiddle').onclick = () => slide(0);
  $('pointHigh').onclick = () => slide(sliderNow().max);
  $('pointReach').oninput = sync;
  $('pointZoom').oninput = () => {
    setZoom(Number($('pointZoom').value));
    redraw();
  };
  $('pointRemove').onclick = remove;
  $('pointsAuto').onclick = () => {
    const layers = layersOf(target.value);
    if (!layers.length) return;
    selected = -1;
    tool = 'move';
    finish(spreadAnew(shapeOf(), pointsFor(layers, $('pointDensity').value, host.makeCanvas)));
  };
  $('pointsReset').onclick = () => {
    if (!isThere()) goThere();
    finish(resetKey(shapeOf(), keyNow()));
  };
  $('pointsClear').onclick = () => {
    selected = -1;
    finish(EMPTY);
  };

  return {
    sync, syncTargets, syncSlider,
    showPart: lookAtPart,
    /** Shows all that a view of the stage has. */
    showView: () => setZoom(1),
    /** The camera of the stage, closer to the part. */
    camera(camera, w, h) {
      if (!spot) {
        const layers = layersOf(target.value);
        if (!layers.length) return camera;
        const { x, y, width, height } = boxOf(layers);
        spot = [x + width / 2, y + height / 2];
        if (zoom === null) setZoom(Math.min(CLOSE_VIEW, FILL * w / width / camera.scale, FILL * h / height / camera.scale));
      }
      const close = closeUp(camera, spot, zoom, w, h);
      middle = [(w / 2 - close.tx) / close.scale + close.originX, (h / 2 - close.ty) / close.scale + close.originY];
      return close;
    },
    /** Goes closer or further away with the wheel. What is below the pointer stays there. */
    zoomAt(place, by) {
      if (drag || !middle) return;
      const before = zoom;
      setZoom(zoom * Math.exp(by));
      spot = middle.map((value, n) => place[n] + (value - place[n]) * before / zoom);
      redraw();
    },
    get target() {
      return target.value;
    },
    /** Whether the character stays in a pose, so that somebody can make a shape for it. */
    get isPosing() {
      return !!(POSES[when] || held);
    },
    get isDragging() {
      return !!drag;
    },
    /** The directions at which the shape of this part is different. */
    get directions() {
      return Object.keys(shapeOf().keys);
    },
    /**
     * @param {[number, number]} place where on the stage the pointer is
     * @param {number} pixel how large a pixel of the screen is there
     * @returns whether something is being dragged now
     */
    press(place, pixel) {
      if (!last?.shown[target.value]) {
        if (host.poseOf(target.value) && !isThere()) goThere();
        else host.say(whyHidden());
        return false;
      }
      const index = pick(place, pixel);
      // The character has to get there first. What is on the screen would not be there any longer.
      if (tool === 'move' && index >= 0 && !isThere()) {
        goThere();
        sync();
        return false;
      }
      if (tool === 'move' && index >= 0 && !isSeen()) return host.say(tr('shape.busy')), false;
      host.pause();
      host.say();
      tools[tool](index, place);
      sync();
      redraw();
      return !!drag;
    },
    move(place) {
      if (!drag) return;
      const { kind, index, key, start, from, stretch } = drag;
      if (kind === 'place') {
        const spot = onPicture(last.shown[target.value], place);
        return spot && change(placePoint(from, index, spot));
      }
      const by = unstretched(stretch, [place[0] - start[0], place[1] - start[1]]);
      change(dragPoint(shapeOf(), key, index, from, by, Number($('pointReach').value)));
    },
    /** Whether the pointer is over something that it can take. */
    isOver: (place, pixel) => !!last?.shown[target.value] && (tool === 'add' || pick(place, pixel) >= 0),
    release,
    /** Lets go of everything, as the character is another one now. */
    cancel() {
      drag = last = null;
      selected = -1;
    },
    /** @returns whether a key on the stage does something here */
    pressKey({ key, shiftKey }) {
      if (['Delete', 'Backspace'].includes(key)) remove();
      else if (key === 'PageDown' || key === 'PageUp') drag || select(key === 'PageDown' ? 1 : -1);
      else if (ARROWS[key]) drag || nudge(ARROWS[key].map((value) => value * (shiftKey ? 10 : 1)));
      else return false;
      return true;
    },
    /**
     * Shows the points over the character.
     * @param {{ shown: object, movesOf: Function }} result what the renderer returned
     */
    draw(c, result, pixel) {
      last = result;
      if (isMoving) follow();
      const { points, links } = shapeOf(), at = handles();
      if (!at.length) return;
      drawNet(c, at, netOf({ points, links }), links, selected, pixel);
    },
  };
}
