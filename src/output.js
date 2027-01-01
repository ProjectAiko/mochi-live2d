import { mixCamera, outputCamera, shotsOf } from './camera.js';
import { createAssetBuilder } from './character-assets.js';
import { modelFor } from './character-model.js';
import { initialEdits, ownEdits, readProject, withVisibility } from './edit-state.js';
import { idlePose } from './idle.js';
import { picked } from './keyframes.js';
import {
  BACKGROUNDS,
  LIVE_EVENT,
  LIVE_FORMAT,
  VIEWS,
  createAssembler,
  documentId,
  readMessage,
  speaks,
} from './live-protocol.js';
import { Dynamics, neutral, readSettings } from './motion.js';
import { createOutputStore } from './output-store.js';
import { createOutputVoice } from './output-voice.js';
import { Performer } from './performer.js';
import { createRenderer } from './render.js';
import { BUILTIN_CHARACTER_ID } from './storage.js';

// Without a pose for this long (ms) the character moves by itself.
const QUIET = 2000;
// Poses arrive unevenly. Following them with this delay (s) hides it.
const FOLLOW = 0.03;
const VIEW_TIME = 0.45;
const LOW_FRAME = 1 / 30;
// Timestamps of a 60 Hz display wander by a fraction of a millisecond.
const FRAME_SLACK = 0.003;
const LONGEST_STEP = 0.1;
// A face can be asked for this long (ms) before the settings that bring it.
const EARLY = 10000;
// The longest time (ms) that the page stays empty. A slow connection may need
// most of it to load the page again.
const LONGEST_GAP = 20000;

const smooth = (x) => x * x * (3 - 2 * x);

function readSavedOptions(text) {
  try {
    const { type, ...options } = readMessage({ ...JSON.parse(text), type: 'options' });
    return options;
  } catch {
    return {};
  }
}

// Draws the character for OBS or a separate window. It has its own springs and
// its own idle motion, so it never freezes when the editor is busy or closed.
export function createOutput({ doc, textures, makeCanvas, canvas, store, view, voice, awaitsEditor = false }) {
  const context = canvas.getContext('2d');
  const buildAssets = createAssetBuilder(doc.parts, textures, makeCanvas);
  const performer = new Performer({ own: () => settings.expressions });
  const dynamics = new Dynamics();
  const still = dynamics.positions();
  const assemble = createAssembler();
  // An address that names a view belongs to one source of a scene and keeps it.
  const pinned = VIEWS.includes(view);
  const options = {
    view: pinned ? view : 'bust',
    low: false,
    physics: true,
    background: 'none',
  };
  const builtIn = { id: BUILTIN_CHARACTER_ID, parts: doc.parts, textures };
  let artwork = builtIn,
    loading = 0,
    building = null,
    // The text of the artwork in the memory.
    kept = null,
    // Viewers must not see the built-in character in the place of another one.
    isWaiting = !!store || awaitsEditor,
    isLeaving = false,
    emptySince = null,
    configured = false,
    wanted = null,
    settings = ownEdits(doc),
    shown = BUILTIN_CHARACTER_ID,
    render = createRenderer(doc, textures, makeCanvas),
    shots = shotsOf(doc);
  let last = null,
    pose = { ...neutral },
    target = null,
    targetAt = -Infinity,
    followed = null,
    isCut = false,
    early = null,
    live = false,
    camera = null,
    cameraFrom = null,
    cameraTime = VIEW_TIME;

  // The settings may arrive before the artwork they belong to. The character on
  // screen stays until both are there.
  function show() {
    const next = [builtIn, artwork].find(({ id }) => id === wanted?.character);
    if (!next) return;
    isWaiting = false;
    const missing = next.parts.filter((p) => p.missing).map((p) => p.id);
    const { idle } = settings;
    settings = missing.length ? withVisibility(wanted.settings, missing, false) : wanted.settings;
    performer.tracks = settings.keyframes;
    if (!live && (settings.idle !== idle || idle === 'timeline')) performer.cut();
    if (shown === next.id) return;
    shown = next.id;
    const model = modelFor(doc, next.parts, doc.parts, next.joints);
    render = createRenderer(model, next.textures, makeCanvas);
    shots = shotsOf(model);
    dynamics.reset();
  }

  async function receiveCharacter(text, project) {
    const turn = ++loading,
      id = documentId(text);
    if (id !== artwork.id) {
      const { updates, joints, isAiko } = readProject(doc, project);
      building = buildAssets(Object.fromEntries(updates.map((p) => [p.id, p])), isAiko);
      const assets = await building;
      if (turn !== loading) return;
      artwork = { id, text, joints, ...assets };
    }
    show();
  }

  function receiveSettings(text, { character, settings: raw }) {
    const edits = { ...initialEdits(doc), ...readSettings(doc, raw) };
    wanted = { character, text, settings: edits };
    show();
  }

  // Everything is checked by the readers of saved files. A document that fails
  // leaves the picture as it is.
  async function receiveDocument(text) {
    const raw = JSON.parse(text);
    if (raw?.format === LIVE_FORMAT) receiveSettings(text, raw);
    else await receiveCharacter(text, raw);
  }

  // Only a character that is on screen is complete. Its artwork is large, so it
  // is written once.
  function remember() {
    if (!store || wanted?.character !== shown) return;
    const texts = { settings: wanted.text };
    if (artwork.text && artwork.id === shown && artwork.text !== kept)
      texts.character = kept = artwork.text;
    store.save(texts).catch(() => (kept = null));
  }

  async function adopt(text) {
    try {
      await receiveDocument(text);
      remember();
    } catch (err) {
      console.warn('Mochi: ignored a document. ' + err.message);
    }
  }

  // An editor that is already connected knows better than the memory.
  async function restore() {
    const { options: last, character, settings: edits } = await store.load().catch(() => ({}));
    kept = character;
    if (last && !configured) configure(readSavedOptions(last));
    if (edits && !wanted) await receiveDocument(edits).catch(() => {});
    // Without a need for artwork the character is on screen by now.
    if (character && isWaiting && !loading) await receiveDocument(character).catch(() => {});
    // The artwork may also be on its way from the editor.
    await building?.catch(() => {});
    isWaiting = false;
  }

  function setView(name) {
    if (pinned || name === options.view) return;
    options.view = name;
    cameraFrom = camera;
    cameraTime = camera && !isWaiting ? 0 : VIEW_TIME;
  }

  function configure({ view: name, ...rest }) {
    Object.assign(options, rest);
    if (name) setView(name);
  }

  // The editor repeats its options, so only a change is worth a write.
  function change(next) {
    const before = JSON.stringify(options);
    configured = true;
    configure(next);
    const text = JSON.stringify(options);
    if (text !== before) store?.save({ options: text }).catch(() => {});
  }

  const handlers = {
    pose(message, now) {
      target = message.pose;
      targetAt = now;
      if (isCut) startOver();
    },
    // The next pose comes from somewhere else.
    cut() {
      isCut = true;
    },
    part(message) {
      const text = assemble(message);
      return text === null ? undefined : adopt(text);
    },
    voice: (part) => voice?.receive(part),
    hush: () => voice?.stop(),
    options: ({ type, ...next }) => change(next),
    view: ({ name }) => change({ view: name }),
    expression({ name, ...how }, now) {
      early = performer.expression(name, how) ? null : { name, how, until: now + EARLY };
    },
    action: ({ name, ...how }) => performer.action(name, how),
    params: ({ values, seconds }) => performer.params(values, seconds),
    stop() {
      early = null;
      performer.stop();
    },
    // The page is about to be loaded again. Without a picture of the old page
    // the editor knows the new one when it sees it.
    clear() {
      isLeaving = true;
      emptySince = null;
    },
  };

  // The last part of a document returns a promise, which ends when it is in use.
  function receive(raw, now = performance.now()) {
    const message = readMessage(raw);
    return message ? handlers[message.type]?.(message, now) : undefined;
  }

  // The performer leads from the picture on screen to a pose that has nothing to
  // do with the last one. Following it as well would do so twice.
  function startOver() {
    isCut = false;
    followed = { ...target };
    performer.cut();
  }

  function basePose(now, dt) {
    const fresh = now - targetAt < QUIET;
    if (fresh !== live) {
      live = fresh;
      startOver();
    }
    if (!live) return idlePose(now / 1000, settings.idle, settings.keyframes);
    const follow = 1 - Math.exp(-dt / FOLLOW);
    for (const key of Object.keys(neutral)) followed[key] += (target[key] - followed[key]) * follow;
    for (const key of ['happyEye', ...picked]) followed[key] = target[key];
    return followed;
  }

  function catchUp(now) {
    if (early && (now > early.until || performer.expression(early.name, early.how))) early = null;
  }

  function moveCamera(dt) {
    camera = outputCamera(options.view, canvas.width, canvas.height, pose, shots);
    if (cameraTime >= VIEW_TIME) return;
    cameraTime += dt;
    camera = mixCamera(cameraFrom, camera, smooth(Math.min(1, cameraTime / VIEW_TIME)));
  }

  function isEmpty(now) {
    if (!isWaiting && !isLeaving) return false;
    emptySince ??= now;
    return now - emptySince < LONGEST_GAP;
  }

  function draw(motion) {
    context.save();
    context.translate(camera.x, camera.y);
    context.scale(camera.scale, camera.scale);
    context.translate(-doc.w / 2, 0);
    render(context, pose, motion, settings.layers, settings.rig, {}, settings.warps, settings.layerOrder, settings.shapes);
    context.restore();
  }

  // Returns whether it drew, for the frame limit and for tests.
  function frame(now) {
    const elapsed = last === null ? 0 : (now - last) / 1000;
    if (options.low && last !== null && elapsed < LOW_FRAME - FRAME_SLACK) return false;
    last = now;
    const dt = Math.min(elapsed, LONGEST_STEP);
    catchUp(now);
    const base = basePose(now, dt);
    pose = performer.step(dt, voice?.cover(dt, base) ?? base);
    const motion = options.physics
      ? dynamics.step(pose, settings.groups, elapsed, true, settings.wind)
      : still;
    moveCamera(dt);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (isEmpty(now)) return false;
    draw(motion);
    return true;
  }

  return {
    receive,
    frame,
    options,
    restored: store ? restore() : Promise.resolve(),
    get pose() {
      return pose;
    },
    get live() {
      return live;
    },
  };
}

function fitCanvas(canvas, low) {
  const ratio = low ? 1 : Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(innerWidth * ratio),
    height = Math.round(innerHeight * ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return width > 0 && height > 0;
}

// Asks the editor that opened this window for the character until poses arrive.
function callOpener(output) {
  const { opener } = window;
  if (!opener) return;
  const isFile = location.protocol === 'file:';
  window.addEventListener('message', ({ source, origin, data }) => {
    if (source === opener && (isFile || origin === location.origin)) output.receive(data);
  });
  // The first call tells the editor that this page has just loaded and has nothing.
  let fresh = true;
  const call = () => {
    if (output.live) return;
    opener.postMessage({ type: 'mochi-output', fresh }, isFile ? '*' : location.origin);
    fresh = false;
  };
  call();
  setInterval(call, 1000);
}

export function startOutput({ doc, textures, makeCanvas, canvas }) {
  // A name of its own helps to pick this window in a capture program.
  document.title = 'Mochi Live2D Output';
  // Only OBS needs a memory. A window is always told by its editor.
  const store = window.obsstudio ? createOutputStore() : null;
  const view = new URLSearchParams(location.search).get('view');
  const voice = speaks(location.href) ? createOutputVoice(window) : null;
  const awaitsEditor = !!window.opener;
  const output = createOutput({ doc, textures, makeCanvas, canvas, store, view, voice, awaitsEditor });
  window.addEventListener(LIVE_EVENT, ({ detail }) => output.receive(detail));
  callOpener(output);
  let background = '';
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (background !== output.options.background) {
      background = output.options.background;
      document.body.style.background = BACKGROUNDS[background];
    }
    if (fitCanvas(canvas, output.options.low)) output.frame(now);
  };
  requestAnimationFrame(loop);
}
