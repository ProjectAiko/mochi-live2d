import { controls, facial, sampleTracks, duration, hasKeys, picked, untracked } from './keyframes.js';
import { isSign, poseOfSign, readSign, sideOfSign } from './hands.js';
import { createSignPicker } from './sign-picker.js';
import { createTimelineEditor } from './timeline-editor.js';
import { createRecorder, movedBy } from './recorder.js';
import { windPresets } from './wind.js';
import { partLabel } from './part-labels.js';
import { createEditStore, EditHistory, initialEdits, missingParts, settingsFile, projectFile, readProject, withVisibility } from './edit-state.js';
import { bonesAt, drawBones, gripOf, jointOf, placeIn } from './joint-handle.js';
import {
  compactLayer, createLayerStage, dragOffset, isListed, moveLayerOrder, offsetOf, resolveLayerOrder, withoutOffset,
} from './layer-stage.js';
import { liftPose } from './chin.js';
import { PreviewMotion } from './preview-motion.js';
import { sweepDuration, sweepYaw } from './turns.js';
import { createBodyCamera } from './tracking-body-camera.js';
import { createFaceCamera } from './tracking-face-camera.js';
import { createHandCamera } from './tracking-hand-camera.js';
import { createCalibration } from './tracking-calibration.js';
import { createMicrophone } from './microphone.js';
import { CLOSED } from './mouth-shapes.js';
import { measureFace } from './tracking-measure.js';
import { createOfflineTracker } from './tracking-offline.js';
import { drawBody, drawFace, drawHands, drawOffline } from './tracking-overlay.js';
import { createPoseTracker } from './tracking-pose.js';
import { forgetProfile, hasProfile, readProfile, saveProfile } from './tracking-profile.js';
import { createSmoother, smoothed } from './tracking-smooth.js';
import { DICT, ACCENTS } from './i18n.js';
import { faceOf, findFace, poseWith } from './faces.js';
import { createFacePanel } from './face-panel.js';
import { hotkeys } from './hotkey-script.js';
import { IDLE_STYLES, blinkAt, createIdler, idlePose } from './idle.js';
import { createShortcuts } from './shortcuts.js';
import { turns, tourAngles, tourDuration } from './turns.js';
import {
  Dynamics,
  groupNames,
  limits,
  neutral,
  performancePose,
  readSettings,
  clamp,
} from './motion.js';
import { defaults, point, rigControls } from './skeleton.js';
import { createRenderer } from './render.js';
import { shotsOf, stageCamera } from './camera.js';
import { measureCharacter, modelFor, storedParts } from './character-model.js';
import { refitGroups } from './physics-fit.js';
import { createAssetBuilder } from './character-assets.js';
import { startOutput } from './output.js';
import { createLivePanel } from './live-panel.js';
import { Performer } from './performer.js';
import { readPersona } from './persona.js';
import { createAiPanel } from './ai-panel.js';
import { earlierWithout, withEarlier, withPictures } from './ai-records.js';
import { createTrial, layersWith } from './ai-trial.js';
import { createChatPanel } from './chat-panel.js';
import { createChatSettings } from './chat-settings.js';
import { createSayRow } from './say-row.js';
import { createWorkspaces } from './workspaces.js';
import { createSpeechPanel } from './speech-panel.js';
import { createTicker } from './ticker.js';
import { createPartPicker } from './part-picker.js';
import { createPointEditor } from './point-editor.js';
import { followLayers } from './shape-follow.js';
import { followPictures, GROUPS } from './shape-points.js';
import { exportPsdBuffer } from './psd.js';
import { overridesOf, planUpdate, readCharacter, recordFor } from './psd-import.js';
import {
  BUILTIN_CHARACTER_ID,
  BUILTIN_CHARACTER_NAME,
  ACTIVE_CHAR_KEY,
  isBuiltInCharacter,
  createCharacterStore,
  estimateCharacterBytes,
} from './storage.js';
import {
  WARP_DEFS,
  TURN_IDS,
  activeTurnId,
  nearestTurnId,
  emptyWarps,
  isGridNonZero,
  deformerHandles,
  mirrorKey,
  limitWarp,
  synthCorners,
} from './warp.js';

// Milliseconds between two pictures of the preview in low load, and between two
// ticks while the window is covered. Frames this late are missing.
const LOW_PREVIEW_GAP = 100;
const COVERED_GAP = 33;
const FRAMES_MISSING = 100;
// In these modes the pose comes from the streamer.
const TRACKING = ['camera', 'mouse'];
// While something moves the pose, a face goes on top of it. Otherwise it goes on
// the sliders.
const OVERLAID = ['idle', ...TRACKING];
// Milliseconds between two pictures of the camera that are looked at, and the
// longest time in seconds that may count between them. A camera that has just
// started has no picture before.
const CAMERA_GAP = 33;
const LONGEST_GAP = 0.2;
// Seconds that somebody has to read what came of a calibration.
const HINT_TIME = 5;
// Behind the character when an AI looks at it: neither white nor black, so that hair of any colour stands out.
const PAPER = '#b9c0c9';

const $ = (id) => document.getElementById(id);
// Sliders, checkboxes and menus keep the focus after use but have no undo of
// their own. Only fields that hold text may keep the shortcut to themselves.
const holdsText = (el) =>
  !!el &&
  (el.isContentEditable ||
    el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !['range', 'checkbox'].includes(el.type)));
const makeCanvas = (width, height) =>
  Object.assign(document.createElement('canvas'), { width, height });

// The sliders in these places have a field next to them for the exact value.
const EXACT = ['offsets', 'joint'];

function range(container, label, min, max, step, onChange) {
  const isExact = EXACT.includes(container);
  const row = document.createElement('label'),
    labelEl = document.createElement('span'),
    input = document.createElement('input'),
    out = document.createElement(isExact ? 'input' : 'output');
  if (isExact) {
    Object.assign(out, { type: 'number', min, max, step, title: label });
    out.onchange = () => {
      const n = Number(out.value);
      if (out.value === '' || !Number.isFinite(n)) return set(input.value);
      set(clamp(Math.round(n), min, max));
      onChange(+input.value);
    };
    out.onkeydown = (e) => {
      if (e.key === 'Enter') out.blur();
    };
  }
  labelEl.textContent = label;
  row.className = 'control';
  row.append(labelEl, input, out);
  $(container).append(row);
  Object.assign(input, { type: 'range', min, max, step });
  function set(value) {
    input.value = value;
    if (isExact) out.value = input.value;
    else out.textContent = Number(input.value).toFixed(step === 1 ? 0 : 2);
  }
  let gesture;
  input.onpointerdown = () => { gesture = {}; };
  input.onchange = input.onpointercancel = () => { gesture = null; };
  input.oninput = () => {
    set(input.value);
    onChange(Number(input.value), gesture);
  };
  set.label = (text) => {
    labelEl.textContent = text;
    if (isExact) out.title = text;
  };
  set.disabled = (flag) => {
    input.disabled = !!flag;
    if (isExact) out.disabled = !!flag;
  };
  set.limits = (first, last) => {
    [min, max] = [first, last];
    for (const field of isExact ? [input, out] : [input]) Object.assign(field, { min, max });
  };
  return set;
}


const EYE_OPEN_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_CLOSED_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M1 1l22 22"/></svg>';
const LOCK_CLOSED_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const LOCK_OPEN_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>';

async function main() {
  const doc = JSON.parse($('model').textContent);
  const textures = {};
  await Promise.all(
    doc.parts.map(async (p) => {
      const image = new Image();
      image.src = p.url;
      await image.decode();
      textures[p.id] = image;
    }),
  );
  if (document.documentElement?.classList?.contains?.('is-output'))
    return startOutput({ doc, textures, makeCanvas, canvas: $('output') });
  const builtInParts = doc.parts.map((p) => ({ ...p }));
  const builtInTextures = { ...textures };
  const buildCharacterAssets = createAssetBuilder(builtInParts, builtInTextures, makeCanvas);
  const charStore = createCharacterStore();
  let activeCharId = BUILTIN_CHARACTER_ID;
  let customChars = [];
  let persistentStorage = false;
  let aikoThumb = '';
  let pendingUpdateCharId = null;

  const screen = $('screen'),
    c = screen.getContext('2d');
  // The model with the bones of the character that is on the stage
  let model = doc,
    shots = shotsOf(model),
    render = createRenderer(model, textures, makeCanvas);
  const layerStage = createLayerStage(doc, textures, makeCanvas);
  const edits = createEditStore(doc);
  const dyn = new Dynamics();
  const timeline = new PreviewMotion();
  const still = dyn.positions();
  const ownFaces = () => state.expressions ?? [];
  // Live expressions and actions lie over the pose without changing it.
  const performer = new Performer({ own: ownFaces });
  // The pose comes from somewhere else now, and nobody should see it jump there.
  function cut() {
    performer.cut();
    live?.cut();
  }
  const idler = createIdler();
  let overlaid = null;
  // The face that was put on the sliders.
  let handFace = null;
  const stagePose = () => overlaid ?? pose;
  // What an AI has proposed shows on the stage only. No output and no file has it before the user takes it.
  const tryOut = createTrial(makeCanvas);
  let trial = null;
  const shownState = () => trial?.state ?? state;
  const shownPose = () => (trial?.face ? poseWith(stagePose(), trial.face) : stagePose());
  let timelinePose = false;
  let looped = false;
  let manualWind = 0;
  let pose = { ...neutral },
    state = initialEdits(doc),
    motion = dyn.positions();
  let history = new EditHistory(state);
  let aligning = false, layerDrag = null, saved = null;
  let switchSequence = 0;
  let mode = 'idle',
    t = 0,
    view = 1,
    dirty = true,
    last = null,
    framedAt = 0,
    shownAt = -Infinity,
    skipped = 0,
    speed = 1,
    idleTime = null,
    warpHover = -1,
    warpDrag = null,
    lastCamera = null,
    lastHead = [1, 0, 0, 1, 0, 0],
    bgMode = 'theme',
    mouseX = 0,
    mouseY = 0,
    mouseIn = false,
    fpsFrames = 0,
    fpsTimer = 0;

  // A browser that blocks storage throws as soon as somebody touches it, so
  // nobody does before it is needed.
  const storage = {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, text) => localStorage.setItem(key, text),
    removeItem: (key) => localStorage.removeItem(key),
  };
  const browser = typeof window === 'undefined' ? globalThis : window,
    workspaces = createWorkspaces({ $, storage, browser, open: showTab });
  const uiPrefs = { theme: 'auto', accent: 'sakura', lang: 'auto' };
  try {
    const savedUi = JSON.parse(localStorage.getItem('mochi-ui-prefs-v1') || 'null');
    if (savedUi && typeof savedUi === 'object') {
      if (['auto', 'dark', 'light'].includes(savedUi.theme)) uiPrefs.theme = savedUi.theme;
      if (savedUi.accent && ACCENTS[savedUi.accent]) uiPrefs.accent = savedUi.accent;
      if (savedUi.lang === 'auto' || (savedUi.lang && Object.hasOwn(DICT, savedUi.lang))) uiPrefs.lang = savedUi.lang;
    }
  } catch {}
  const saveUiPrefs = () => {
    try {
      localStorage.setItem('mochi-ui-prefs-v1', JSON.stringify(uiPrefs));
    } catch {}
  };
  const resolveTheme = () => {
    if (uiPrefs.theme === 'dark' || uiPrefs.theme === 'light') return uiPrefs.theme;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)')?.matches
      ? 'light'
      : 'dark';
  };
  const systemLanguages = () => {
    const { languages, language } = typeof navigator !== 'undefined' ? navigator : {};
    return (languages?.length ? [...languages] : [language]).filter(Boolean);
  };
  const chosenLang = () => (uiPrefs.lang !== 'auto' && DICT[uiPrefs.lang] ? uiPrefs.lang : null);
  const resolveLang = () => {
    const chosen = chosenLang();
    if (chosen) return chosen;
    for (const raw of systemLanguages()) {
      const tag = String(raw).toLowerCase();
      if (tag.startsWith('ja')) return 'ja';
      if (tag.startsWith('zh')) {
        if (tag.includes('hant')) return 'zh-TW';
        return /hans|cn|sg/.test(tag) ? 'zh-CN' : 'zh-TW';
      }
      if (tag.startsWith('en')) return 'en';
    }
    return 'en';
  };
  // What the user wants to hear: the language that they have chosen for the page, and those of the system.
  const heardLanguages = () => [chosenLang(), ...systemLanguages()].filter(Boolean);
  const tr = (key, values) => {
    const message = DICT[resolveLang()]?.[key] ?? DICT.ja[key] ?? key;
    return values ? message.replace(/\{(\w+)\}/g, (_, name) => values[name]) : message;
  };
  const explain = (err) => Object.hasOwn(DICT.ja, err.message) ? tr(err.message) : err.message;
  const labelFor = (id) => partLabel(id, resolveLang());
  const picker = createPartPicker({ $, tr, lang: resolveLang, makeCanvas });
  const nameOfSign = (sign) => {
    const { name, isBack } = readSign(sign);
    return name ? labelFor(name + (isBack ? 'Back' : '')) : tr('sign.auto');
  };

  // Returns whether the file is on its way. The desktop program asks where it goes, and the user may think better of it.
  async function download(blob, name) {
    if (!blob) {
      $('status').textContent = tr('status.noFile');
      return false;
    }
    const desktop = globalThis.window?.mochiDesktop;
    if (desktop) {
      try {
        return await desktop.save(blob, name);
      } catch (err) {
        $('status').textContent = tr('status.saveFail') + (err?.message ?? err);
        return false;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return true;
  }

  const previews = {
    demo: { key: 'preview.demo', duration: 24, sample: performancePose },
    tour: {
      key: 'preview.tour',
      duration: tourDuration,
      sample: (seconds) => ({ ...neutral, ...tourAngles(seconds) }),
    },
    nod: {
      key: 'preview.nod',
      duration: 10,
      sample: (t) => ({ ...neutral, ...liftPose(t) }),
    },
    sweep: {
      key: 'preview.sweep',
      duration: sweepDuration,
      sample: (seconds) => ({ ...neutral, yaw: sweepYaw(seconds) }),
    },
  };
  const custom = {
    key: 'kf.title', duration, open: true,
    sample: seconds => sampleTracks(state.keyframes, seconds, neutral),
  };
  // Plays the demo in place of a timeline without keys. It is a clip of its own,
  // so that a demo picked by hand stays when the keys come back.
  const standIn = { ...previews.demo };
  let preview = previews.demo;
  let auditioning = false;
  function setAuditioning(value) {
    if (auditioning === value) return;
    auditioning = value;
    syncHistory();
  }
  function seekCustom(seconds) {
    // Choosing a track seeks to the moment already shown. Keep the hair as the
    // loop left it then.
    const sameMoment =
      preview === custom && Math.round(seconds * 100) === Math.round(t * 100);
    const keepLoop = looped && sameMoment;
    preview = custom;
    jump(seconds, false);
    looped = keepLoop;
  }
  function saveKeyframes(points) {
    state.keyframes = points;
    commitEdit();
    refreshPhysics();
    syncIdle();
  }
  function report(key, err) {
    $('status').textContent = tr(key) + (err ? explain(err) : '');
  }
  function say(key, values) {
    $('status').textContent = tr(key, values);
  }
  const editor = createTimelineEditor({
    tr, nameOfSign,
    read: () => state.keyframes,
    save: saveKeyframes,
    seek: seekCustom,
    audition(key, value, seconds) {
      if (!auditioning) {
        // Seek only once. Seeking on every input would reset the springs and
        // hold the hair still for the whole drag.
        seekCustom(seconds);
        changeMode('manual');
        dyn.last = { ...pose };
        setAuditioning(true);
      }
      pose[key] = value;
      syncPose();
    },
    undo: moveHistory,
    download,
    report,
  });
  $('keyReturn').onclick = () => seekCustom(0);
  const recorder = createRecorder({
    tr, read: () => state.keyframes,
    save(points) {
      saveKeyframes(points);
      syncTimeline();
    },
    prepare: prepareTake,
    seesBody: () => !!bodyCam.pose,
    // Not before the model has found them.
    seesArms: () => camOpts.arms && bodyCam.pose?.armR !== undefined,
    turnOn: (source) => (source === 'camera' ? startCamera() : changeMode(source)),
    isReady: (source) =>
      mode === source && (source !== 'camera' || (isCalibrated() && ![bodyCam, handCam].some(({ state }) => state === 'loading'))),
    onChange: updateModeStatus,
    report,
  });
  // Shows the timeline without its pose, while the tracking goes on.
  function showTimeline(seconds) {
    preview = custom;
    looped = false;
    t = seconds;
    syncPose();
  }
  // Whether the hands are as somebody has chosen them, and not as the timeline or the idle motion holds them.
  const hasChosenHands = () => !timelinePose && mode !== 'idle';
  // What has been chosen while the camera is on. The camera moves the rest of the hands.
  let ownHands = {};
  const chosenHands = () =>
    mode === 'camera' ? ownHands : valuesOf(untracked, hasChosenHands() ? pose : neutral);
  // The hands from before a take. They do not change until its end.
  let takeHands = {};
  // A source that is on already stays on after the take, with the face it had.
  function prepareTake(source) {
    const isOn = mode === source,
      before = { ...pose };
    takeHands = chosenHands();
    // What plays along comes and goes with the take.
    const rewind = () => {
      (isOn ? showTimeline : seekCustom)(0);
      cut();
    };
    rewind();
    return (moved) => {
      if (isOn) pose = { ...before, ...valuesOf(moved) };
      rewind();
    };
  }
  const isAnimating = () => workspaces.name === 'animate';
  // Follow keyframes that changed outside the timeline without changing the
  // mode. Undoing a layer move must not stop the camera or the alignment view.
  function syncTimeline(seconds = t) {
    if (preview !== custom && preview !== standIn) return;
    if (auditioning) return seekCustom(seconds);
    // Play would run an empty clip from the other workspaces.
    const clip = isAnimating() || hasKeys(state.keyframes) ? custom : standIn;
    if (clip !== preview) seconds = 0;
    preview = clip;
    if (seconds !== t) looped = false;
    t = seconds;
    if (timelinePose) pose = preview.sample(t);
    updateModeStatus();
    syncPose();
  }
  function restoreTimeline() {
    recorder.cancel();
    editor.reset();
    // The keys of another file or character must not cut into a demo that has
    // started and is still on screen.
    if (preview === standIn && timelinePose && t) preview = previews.demo;
    syncTimeline(0);
  }
  const invalidate = () => {
    dirty = true;
  };

  // Everything else about a hand can go on following the camera or the mouse.
  function moveHand(key, value) {
    if (!TRACKING.includes(mode)) changeMode('manual');
    if (mode === 'camera') ownHands = { ...ownHands, [key]: value };
    pose[key] = value;
    // An overlay would hide what is chosen by hand.
    if (performer.goal(pose)[key] !== value) live?.perform({ type: 'stop' });
    syncPose();
  }
  function moveSlider(key, v, gesture) {
    if (untracked.includes(key)) return moveHand(key, v);
    changeMode('manual');
    if (key === 'wind' && state.wind) return setWind({ ...state.wind, strength: v }, gesture);
    pose[key] = v;
    if (key === 'wind') manualWind = v;
    if (key === 'round' && v > 0 && pose.open < 0.1) pose.open = 0.6;
    syncPose();
  }
  const sliders = controls.map(([key, min, max]) => [
    key,
    picked.includes(key)
      ? createSignPicker($('signs'), { nameOf: nameOfSign, pick: (sign) => moveHand(key, sign) })
      : range(facial.includes(key) ? 'faceSliders' : 'poses', tr('ctrl.' + key), min, max, max > 2 ? 1 : 0.01, (v, gesture) => moveSlider(key, v, gesture)),
  ]);
  // A character may have pictures for all signs, for some or for none.
  function syncSigns() {
    let most = 0;
    for (const [key, set] of sliders.filter(([key]) => picked.includes(key))) {
      const signs = render.signsOf(key.replace('sign', 'arm'), state.layers);
      set.offer(signs);
      most = Math.max(most, signs.length);
    }
    $('signHint').textContent = tr(most ? 'hand.hint' : 'hand.none');
  }

  function syncXYUI() {
    const handle = $('xyHandle');
    if (handle?.style) {
      const px = clamp((pose.yaw / 30 + 1) * 50, 4, 96);
      const py = clamp((1 - pose.pitch / 30) * 50, 4, 96);
      handle.style.left = px + '%';
      handle.style.top = py + '%';
    }
    if ($('xyReadoutX')) $('xyReadoutX').textContent = Math.round(pose.yaw) + '°';
    if ($('xyReadoutY')) $('xyReadoutY').textContent = Math.round(pose.pitch) + '°';
  }

  function syncTopQuickToggles() {
    if ($('btnMesh'))
      $('btnMesh').classList.toggle('on-blue', !!$('mesh').checked);
    if ($('btnDeformer'))
      $('btnDeformer').classList.toggle('on-gold', !!$('bones').checked);
    if ($('btnPhysics'))
      $('btnPhysics').classList.toggle('on', !!$('enabled').checked);
  }

  function syncModeBar() {
    if ($('modeIdle')) $('modeIdle').classList.toggle('on', mode === 'idle');
    if ($('modeAuto')) $('modeAuto').classList.toggle('on', mode === 'play');
    if ($('modeMouse')) $('modeMouse').classList.toggle('on', mode === 'mouse');
    if ($('modeCamera'))
      $('modeCamera').classList.toggle('on', mode === 'camera');
    if ($('modeManual'))
      $('modeManual').classList.toggle(
        'on',
        mode === 'manual' || mode === 'paused',
      );
  }

  function syncPose() {
    if (isAnimating()) {
      $('keyReturn').hidden = preview === custom;
      for (const id of ['keyMoves', 'keyScroll', 'keyEditor']) $(id).hidden = preview !== custom;
      if (preview === custom) editor.sync(t, pose);
    }
    for (const [key, set] of sliders)
      set(key === 'wind' && state.wind ? state.wind.strength : pose[key]);
    if (mode === 'manual') faces.follow();
    if (workspaces.tab === 'warp') pointEditor.syncSlider();
    syncXYUI();
    const duration = preview.duration;
    $('seek').max = duration;
    $('seek').value = t;
    for (const id of ['tour', 'sweep', 'nod'])
      $(id).textContent =
        preview === previews[id] ? tr('rig.backDemo') : '▶ ' + tr(previews[id].key);
    for (const key of turns) {
      const on = pose.yaw === key.yaw && pose.pitch === key.pitch;
      $(key.id + 'Turn').classList.toggle('on', on);
      $(key.id + 'Warp').classList.toggle('on', on);
    }
    syncWarpButtons();

    $('time').textContent = t.toFixed(2) + ' / ' + duration + 's' + (speed === 1 ? '' : ' · ' + speed + '×');
    for (const button of $('clips').children)
      button.classList.toggle(
        'on',
        mode === 'play' &&
          preview.key === previews.demo.key &&
          +button.dataset.start === Math.floor((t % preview.duration) / 4) * 4,
      );
  }

  const partById = new Map(doc.parts.map((p) => [p.id, p]));
  function buildGroupedParts(order) {
    const list = [];
    const pairedSeen = new Set();
    for (const p of resolveLayerOrder(doc, order).filter(isListed).reverse()) {
      if (pairedSeen.has(p.id)) continue;
      const m = p.id.match(/^(.+)(L|R)$/);
      const pR = m ? partById.get(m[1] + 'R') : null;
      const pL = m ? partById.get(m[1] + 'L') : null;
      if (pR && pL) {
        pairedSeen.add(pR.id);
        pairedSeen.add(pL.id);
        list.push({ type: 'pair', base: m[1], R: pR, L: pL });
      } else {
        list.push({ type: 'single', part: p });
      }
    }
    return list;
  }

  function updateModeStatus() {
    $('play').textContent = mode === 'play' && !aligning ? tr('dock.pause') : tr('dock.play');
    $('keyPlay').textContent = $('play').textContent;
    if (aligning) {
      $('status').textContent = tr('edit.align') + ' · ' + getActiveCharName();
      return;
    }
    if (recorder.isBusy) {
      $('status').textContent = recorder.status;
      return;
    }
    $('status').textContent =
      {
        idle: tr('status.idle', { style: tr('idle.' + idleStyle()) }),
        play: tr(preview.key),
        paused: tr('status.paused'),
        manual: tr('status.manual'),
        mouse: tr('status.mouse'),
        camera: tr('status.camera'),
      }[mode] +
      ' · ' +
      buildGroupedParts().length +
      tr('status.parts');
  }

  const valuesOf = (keys, from = pose) => Object.fromEntries(keys.map((key) => [key, from[key]]));

  // An empty timeline has nothing to play.
  const idleStyle = () =>
    state.idle === 'timeline' && !hasKeys(state.keyframes) ? 'natural' : (state.idle ?? 'natural');
  function syncIdle() {
    $('idleStyle').value = idleStyle();
    $('idleStyle').hidden = mode !== 'idle';
    const [timelineStyle] = [...$('idleStyle').children].slice(-1);
    timelineStyle.disabled = !hasKeys(state.keyframes);
  }

  // Idle motion leaves the head turned and the eyes half shut. What is made by
  // hand starts from a calm face, or from the one that is on.
  function startByHand() {
    const face = findFace(performer.expressionName, ownFaces());
    pose = poseWith(neutral, face?.values);
    handFace = face?.id ?? null;
  }

  function changeMode(value, { isFresh = value === 'manual' && mode === 'idle' } = {}) {
    recorder.leave(value);
    const wasCamera = mode === 'camera';
    setAuditioning(false);
    if (aligning) setAlignment(false);
    if (isFresh) startByHand();
    else if (value !== 'manual') handFace = null;
    // An overlay would hide what is chosen by hand.
    const isUncovered = !OVERLAID.includes(value) && performer.covers;
    // What moves from the overlay into the pose must not count twice. Only some modes show the face that belongs to a line.
    if (isFresh || isUncovered || speech.isActing || (TRACKING.includes(value) && value !== mode)) cut();
    if (isUncovered) live?.perform({ type: 'stop' });
    if (value !== 'camera' && (camOpening || camStream)) stopCamera();
    // A hand that the camera has moved was not chosen by anybody.
    if (value === 'camera') ownHands = chosenHands();
    if (value === 'camera' || wasCamera) pose = { ...pose, ...ownHands };
    if (value === 'play') timelinePose = true;
    if (value !== 'play' && value !== 'paused') {
      // The mouse only moves the head, so half a blink or a raised arm would stay for good. A sign may have been chosen.
      if (value === 'mouse' && ['idle', 'play', 'camera'].includes(mode))
        pose = { ...neutral, ...valuesOf([...movedBy(value), ...(mode === 'camera' ? untracked : [])]) };
      if (timelinePose) {
        dyn.reset();
        motion = still;
      }
      timelinePose = false;
      pose.wind = value === 'idle' ? 0 : manualWind;
    }
    if (value === 'idle') idler.cut();
    mode = value;
    if (TRACKING.includes(value)) recorder.choose(value);
    updateModeStatus();
    syncModeBar();
    syncIdle();
    showFace();
    if (isFresh || wasCamera) syncPose();
    invalidate();
  }

  function jump(seconds, play) {
    t = seconds;
    looped = false;
    // Coalesce rapid seek events. The next draw or export samples the last one.
    timelinePose = true;
    changeMode(play ? 'play' : 'paused');
    // A microphone that ends with the mode closes the mouth.
    pose = preview.sample(t);
    syncPose();
  }

  $('play').onclick = () => changeMode(mode === 'play' && !aligning ? 'paused' : 'play');
  $('keyPlay').onclick = $('play').onclick;
  $('seek').oninput = (e) => jump(+e.target.value, false);
  $('rest').onclick = () => {
    preview = previews.demo;
    timelinePose = false;
    manualWind = 0;
    t = 0;
    pose = { ...neutral };
    ownHands = {};
    dyn.reset();
    motion = dyn.positions();
    changeMode('paused');
    syncPose();
  };

  for (const btn of $('clips').children)
    btn.onclick = () => {
      preview = previews.demo;
      jump(+btn.dataset.start, true);
    };
  for (const btn of $('views').children)
    btn.onclick = () => {
      view = +btn.dataset.view;
      for (const b of $('views').children) b.classList.toggle('on', b === btn);
      pointEditor.showView();
      invalidate();
    };
  // Looking at the timeline holds a character still that has moved by itself. It goes on when somebody leaves, unless they
  // have chosen something else meanwhile.
  let wasIdle = false;
  function leaveTimeline() {
    if (wasIdle && (mode === 'paused' || auditioning)) changeMode('idle');
    wasIdle = false;
  }
  // Moving to another workspace only changes the view: the tracking and the outputs go on.
  function showTab(name) {
    recorder.stop();
    const wasAnimating = isAnimating();
    workspaces.show(name);
    if (wasAnimating && !isAnimating()) leaveTimeline();
    if (!wasAnimating && isAnimating()) wasIdle = mode === 'idle';
    setFilesPageOpen(false);
    const wasTrying = auditioning;
    setAuditioning(false);
    // Lining up layers takes the camera away, unless somebody watches what it does. Nobody has asked for that yet.
    setAlignment(name === 'layer' && (live?.isActive || !(camStream || camOpening)));
    // The tracking goes on until something on the timeline is used. A take can
    // start right away then, with the calibration that is already there. On the
    // air the character does not stop either just because somebody looks at it.
    const goesOn = TRACKING.includes(mode) || (live?.isActive && ['idle', 'manual'].includes(mode));
    if (!isAnimating()) syncTimeline();
    else if (!wasAnimating) (goesOn ? showTimeline : seekCustom)(preview === custom ? t : 0);
    else if (wasTrying) seekCustom(t);
    if (name === 'ai') ai.open();
    syncTrial();
    if (name === 'warp') {
      if (warpMode === 'points') pointEditor.showPart();
      else if (view !== 2 && view !== 3) $('views').children[2].onclick();
    }
    invalidate();
  }

  function setStageBg(next) {
    bgMode = next;
    const st = $('stage');
    st.classList.toggle('check', next === 'checker');
    st.classList.toggle('bg-checker', next === 'checker');
    st.classList.toggle('bg-white', next === 'white');
    st.classList.toggle('bg-green', next === 'green');
    if ($('bgTheme')) $('bgTheme').classList.toggle('on', next === 'theme');
    if ($('grid')) {
      $('grid').classList.toggle('on', next === 'checker');
      $('grid').setAttribute?.('aria-pressed', String(next === 'checker'));
    }
    if ($('bgGreen')) $('bgGreen').classList.toggle('on', next === 'green');
    if ($('bgWhite')) $('bgWhite').classList.toggle('on', next === 'white');
  }
  $('grid').onclick = () =>
    setStageBg(bgMode === 'checker' ? 'theme' : 'checker');
  if ($('bgTheme')) $('bgTheme').onclick = () => setStageBg('theme');
  if ($('bgGreen')) $('bgGreen').onclick = () => setStageBg('green');
  if ($('bgWhite')) $('bgWhite').onclick = () => setStageBg('white');

  function applyAppearance() {
    const activeTheme = resolveTheme();
    const root = document.documentElement;
    root?.setAttribute?.('data-theme', activeTheme);
    const palette = (ACCENTS[uiPrefs.accent] || ACCENTS.sakura)[activeTheme];
    if (root?.style && palette) {
      root.style.setProperty('--mochi-accent', palette.accent);
      root.style.setProperty('--mochi-accent-hover', palette.hover);
      root.style.setProperty('--mochi-accent-soft', palette.soft);
    }
    if ($('themeCards')?.children) {
      for (const btn of $('themeCards').children)
        btn.classList.toggle('on', btn.dataset?.themeOpt === uiPrefs.theme);
    }
    if ($('accentGrid')?.children) {
      for (const btn of $('accentGrid').children)
        btn.classList.toggle('on', btn.dataset?.accent === uiPrefs.accent);
    }
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
      if (uiPrefs.theme === 'auto') applyAppearance();
    });
  }
  function setSettingsOpen(open) {
    if ($('settingsModal')) $('settingsModal').hidden = !open;
    if ($('settingsBtn')) $('settingsBtn').classList.toggle('on', open);
  }
  if ($('settingsBtn')) $('settingsBtn').onclick = () => setSettingsOpen(true);
  if ($('settingsClose')) $('settingsClose').onclick = () => setSettingsOpen(false);
  if ($('settingsDone')) $('settingsDone').onclick = () => setSettingsOpen(false);
  if ($('settingsModal')) {
    $('settingsModal').onclick = (e) => {
      if (e.target === $('settingsModal')) setSettingsOpen(false);
    };
  }
  if ($('themeCards')?.children) {
    for (const btn of $('themeCards').children) {
      btn.onclick = () => {
        const opt = btn.dataset?.themeOpt;
        if (!['auto', 'dark', 'light'].includes(opt)) return;
        uiPrefs.theme = opt;
        applyAppearance();
        saveUiPrefs();
      };
    }
  }
  if ($('accentGrid')?.children) {
    for (const btn of $('accentGrid').children) {
      btn.onclick = () => {
        const acc = btn.dataset?.accent;
        if (!ACCENTS[acc]) return;
        uiPrefs.accent = acc;
        applyAppearance();
        saveUiPrefs();
      };
    }
  }
  function setZen(on) {
    document.body?.classList?.toggle?.('zen', on);
    if ($('exitZen')) $('exitZen').hidden = !on;
    invalidate();
  }
  if ($('zenBtn')) $('zenBtn').onclick = () => setZen(true);
  if ($('exitZen')) $('exitZen').onclick = () => setZen(false);
  if (typeof window !== 'undefined') {
    window.addEventListener?.('keydown', (e) => {
      if (e.key === 'Escape') {
        if (picker.isOpen()) picker.cancel();
        else if ($('settingsModal') && !$('settingsModal').hidden) setSettingsOpen(false);
        else if ($('filesPage') && !$('filesPage').hidden) setFilesPageOpen(false);
        else if (document.body?.classList?.contains?.('zen')) setZen(false);
      }
    });
    window.addEventListener?.('pointermove', (e) => {
      const st = $('stage');
      if (!st?.getBoundingClientRect) return;
      const r = st.getBoundingClientRect();
      if (!r.width || !r.height) return;
      mouseIn = true;
      mouseX = clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      mouseY = clamp((e.clientY - (r.top + r.height / 2)) / (r.height / 2), -1, 1);
    });
    // The window itself never receives this event.
    document.documentElement?.addEventListener?.('mouseleave', () => {
      mouseIn = false;
    });
  }

  if ($('btnMesh')) {
    $('btnMesh').onclick = () => {
      $('mesh').checked = !$('mesh').checked;
      syncTopQuickToggles();
      invalidate();
    };
  }
  if ($('btnDeformer')) {
    $('btnDeformer').onclick = () => {
      $('bones').checked = !$('bones').checked;
      syncTopQuickToggles();
      invalidate();
    };
  }
  if ($('btnPhysics')) {
    $('btnPhysics').onclick = () => {
      $('enabled').checked = !$('enabled').checked;
      $('enabled').onchange();
    };
  }

  const smoother = createSmoother();
  let camStream = null;
  let camOpening = null;
  let camLastSample = 0;
  let camLastFaceSeen = 0;
  let camIdleActive = false;
  // When the face model has seen the last picture, and how to mark the face in it.
  let camFaceAt = null;
  let camFaceMark = null;
  let mpState = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
  const calibration = createCalibration(readProfile(storage));
  const offline = createOfflineTracker(makeCanvas);
  const bodyCam = createBodyCamera(makeCanvas);
  const handCam = createHandCamera();
  const faceCam = createFaceCamera({
    onSeen: followModel,
    onChange(next) {
      if (next === 'ready') changeTracker('ready');
      if (next === 'failed') changeTracker('fallback');
    },
  });
  let trackPose = createPoseTracker();
  const calmPose = Object.fromEntries([...smoothed, 'happyEye', ...picked].map((key) => [key, 0]));
  let camTarget = { ...calmPose };
  // Seconds that the line in the picture stays.
  let camHintLeft = 0;

  const camOpts = {
    privacy: true,
    mic: false,
    zoom: true,
    move: true,
    expr: true,
    blush: true,
    wink: true,
    idle: true,
    body: false,
    arms: false,
    hands: false,
    smooth: 1,
    headGain: 1,
    bodyGain: 1,
    blinkSens: 1,
    mouthSens: 1,
    micSens: 1,
  };
  try {
    const saved = JSON.parse(localStorage.getItem('mochi-cam-opts-v1') || 'null');
    if (saved && typeof saved === 'object') Object.assign(camOpts, saved);
  } catch {}
  // This was a checkbox before.
  camOpts.smooth = Number(camOpts.smooth);
  function saveCamOpts() {
    try {
      localStorage.setItem('mochi-cam-opts-v1', JSON.stringify(camOpts));
    } catch {}
  }

  function applyCamIdle(now) {
    if (!camLastFaceSeen) camLastFaceSeen = now;
    if (!camOpts.idle || now - camLastFaceSeen < 1500) return;
    camIdleActive = true;
    const p = idlePose(now * 0.001, state.idle, state.keyframes);
    // Nobody has chosen the hands of the idle motion.
    camTarget = Object.fromEntries(Object.keys(calmPose).map((key) => [key, untracked.includes(key) ? 0 : p[key] ?? 0]));
  }

  // While the model loads, the offline tracker only stands in for it.
  function isCalibrated() {
    return mpState === 'ready' ? !!calibration.normal : mpState === 'fallback' && offline.isReady;
  }
  function camStatus(isSeen) {
    if (mpState === 'loading') return 'cam.loading';
    if (!isSeen) return camIdleActive ? 'cam.lostIdle' : 'cam.searching';
    if (!isCalibrated()) return 'cam.calibing';
    return mpState === 'ready' ? 'cam.aiReady' : 'cam.offline';
  }
  function showCamStatus(isSeen) {
    const text = tr(camStatus(isSeen));
    if ($('camLabel').textContent !== text) $('camLabel').textContent = text;
  }

  // A line over the picture, for somebody who looks into the camera. It stays
  // during a calibration, and then as long as it takes to read it.
  function showCamHint(key) {
    const hint = $('camHint');
    hint.textContent = key ? tr(key) : '';
    // The language may change while the line is there.
    if (key) hint.setAttribute('data-i18n', key);
    else hint.removeAttribute('data-i18n');
    camHintLeft = key ? HINT_TIME : 0;
  }
  function updateCamHint(seconds) {
    if (camHintLeft <= 0) return;
    $('camHint').style.setProperty('--done', calibration.progress);
    if (!calibration.isAsking) camHintLeft -= seconds;
    if (camHintLeft <= 0) showCamHint(null);
  }

  // Everything that is known about somebody in front of the camera starts anew.
  function restartTracking() {
    calibration.restart();
    offline.restart();
    bodyCam.restart();
    handCam.restart();
    faceCam.restart();
    camFaceAt = camFaceMark = null;
    trackPose = createPoseTracker();
    camIdleActive = false;
    camLastFaceSeen = performance.now();
    smoother.reset();
  }
  // The normal face, on request. What the offline tracker knows about it is only
  // good for this light and this place. A model that still loads takes it later.
  function calibrate() {
    if (!camStream) return;
    if (mpState === 'fallback') {
      offline.restart();
      bodyCam.restart();
      return showCamHint('cam.calibForNow');
    }
    calibration.ask();
    showCamHint('cam.calibAsk');
  }
  // The other tracker takes over, and also what somebody has asked for.
  function changeTracker(next) {
    const isAsked = calibration.isAsking;
    mpState = next;
    restartTracking();
    if (isAsked) calibrate();
  }
  function finishCalibration(news) {
    if (news === 'missed') return showCamHint('cam.calibMissed');
    bodyCam.calibrate();
    showCamHint(saveProfile(storage, calibration.normal) ? 'cam.calibDone' : 'cam.calibUnsaved');
    syncProfile();
  }
  function syncProfile() {
    $('camForget').hidden = !hasProfile(storage);
  }

  function loadFaceModel() {
    if (mpState === 'ready' || mpState === 'loading') return;
    mpState = 'loading';
    faceCam.start();
  }

  function stopCamera() {
    camOpening = null;
    stopMic();
    if (camStream) {
      for (const track of camStream.getTracks()) track.stop();
      camStream = null;
    }
    const video = $('camVideo');
    if (video) video.srcObject = null;
    if ($('camBox')) $('camBox').hidden = true;
    const ov = $('camOverlay');
    if (ov) ov.getContext('2d')?.clearRect(0, 0, ov.width, ov.height);
  }

  // Raised arms need a wide picture, and a face that is further away a sharp one.
  // A small picture is enough for the face alone, and quicker.
  function cameraShape() {
    const [width, height] = camOpts.body ? [1280, 720] : [320, 240];
    return { width: { ideal: width }, height: { ideal: height }, facingMode: 'user' };
  }

  async function startCamera() {
    if (camOpening || camStream) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      changeMode('manual');
      $('status').textContent = tr('status.noCam');
      return;
    }
    const request = {};
    camOpening = request;
    try {
      $('status').textContent = tr('status.openingCam');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: cameraShape(),
        audio: false,
      });
      if (camOpening !== request) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      camStream = stream;
      const video = $('camVideo');
      if (video) {
        video.srcObject = stream;
        await video.play();
        if (camOpening !== request) return;
      }
      restartTracking();
      showCamHint(null);
      camTarget = { ...calmPose };
      if ($('camBox')) $('camBox').hidden = false;
      changeMode('camera');
      loadFaceModel();
      if (camOpts.body) bodyCam.start();
      if (followsHands()) handCam.start();
      if (camOpts.mic) startMic();
    } catch (err) {
      if (camOpening !== request) return;
      stopCamera();
      changeMode('manual');
      $('status').textContent = tr('status.camErr') + (err?.message || tr('status.permDenied'));
    } finally {
      if (camOpening === request) camOpening = null;
    }
  }

  const shapeOf = ({ videoWidth, videoHeight }) => videoHeight / videoWidth || 0.75;

  // These two follow a face with and without the model. The model answers whenever it is done with a picture that was
  // taken at `now`. How to mark a face in the picture is null without one.
  function followModel(seen, now) {
    if (!camStream) return;
    // An answer that took too long comes after a later picture has already counted as one without a face.
    const before = camFaceAt ?? now - CAMERA_GAP,
      seconds = Math.min(LONGEST_GAP, Math.max(0, now - before) / 1000),
      shape = shapeOf($('camVideo'));
    camFaceAt = Math.max(before, now);
    camFaceMark = null;
    if (!seen) {
      if (calibration.miss(seconds)) finishCalibration('missed');
      return;
    }
    const face = measureFace(seen, shape),
      news = calibration.see(face, seconds);
    if (news) finishCalibration(news);
    const options = { ...camOpts, leaning: bodyCam.leaning };
    if (calibration.normal) camTarget = { ...calmPose, ...trackPose(face, calibration.normal, options, seconds) };
    const target = camTarget;
    camFaceMark = (ctx) => drawFace(ctx, seen.points, target, tr, shape);
  }
  function followOffline(video) {
    const seen = offline.look(video);
    if (!seen) return null;
    camTarget = { ...calmPose, ...offline.step(seen, camOpts) };
    return (ctx) => drawOffline(ctx, seen, camTarget, tr, shapeOf(video));
  }

  // How the forearms of the character are painted, so that they can point where those of a person do.
  const paintedArms = () =>
    Object.fromEntries(['armR', 'armL'].map((id) => [id, render.jointsOf(id, state.layers).painted]));

  function updateCameraTracking(now) {
    const video = $('camVideo');
    if (!camStream || !video || video.readyState < 2 || now - camLastSample < CAMERA_GAP) return;
    const seconds = Math.min(LONGEST_GAP, (now - camLastSample) / 1000);
    camLastSample = now;
    const news = camOpts.body && bodyCam.watch(video, now, { ...camOpts, painted: paintedArms() });
    if (followsHands()) handCam.watch(video, now, bodyCam.points);
    if (news && !calibration.isAsking) showCamHint('cam.body.' + news);
    faceCam.watch(video, now, bodyCam.enlarge);
    const mark = mpState === 'ready' ? camFaceMark : followOffline(video);
    if (mark) {
      camLastFaceSeen = now;
      camIdleActive = false;
    } else {
      applyCamIdle(now);
    }
    showCamStatus(!!mark);
    showBody();
    updateCamHint(seconds);
    const ctx = $('camOverlay')?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (bodyCam.points) drawBody(ctx, bodyCam.points, shapeOf(video), camOpts.arms);
    if (followsHands()) drawHands(ctx, handCam.points, shapeOf(video));
    mark?.(ctx);
  }

  function showBody() {
    const { state, reason } = bodyCam,
      lines = [tr('cam.body.' + state), ...(state === 'failed' ? [tr('cam.body.retry', { reason })] : [])],
      text = lines.join('\n');
    if ($('camBodyNote').textContent !== text) $('camBodyNote').textContent = text;
    $('camLegendBody').hidden = state === 'off';
    showHands();
  }
  function showHands() {
    const text = tr('cam.hands.' + handCam.state, { reason: handCam.reason });
    if ($('camHandsNote').textContent !== text) $('camHandsNote').textContent = text;
  }
  // The hands need the arms, and those need the body.
  const followsHands = () => camOpts.body && camOpts.arms && camOpts.hands;
  function changeHands() {
    $('camOptHands').disabled = !camOpts.body || !camOpts.arms;
    if (!followsHands()) handCam.stop();
    else if (camStream) handCam.start();
    showHands();
  }
  // Follows the body as well, or only the face again.
  async function changeBody(isWanted) {
    camOpts.body = isWanted;
    $('camOptArms').disabled = !isWanted;
    saveCamOpts();
    if (!isWanted) bodyCam.stop();
    else if (camStream) bodyCam.start();
    changeHands();
    showBody();
    const [track] = camStream?.getVideoTracks() ?? [];
    try {
      await track?.applyConstraints(cameraShape());
    } catch {
      // The picture stays as it is, and that is good enough.
    }
  }

  if ($('modeIdle')) $('modeIdle').onclick = () => changeMode('idle');
  if ($('modeAuto')) {
    $('modeAuto').onclick = () => {
      preview = previews.demo;
      changeMode('play');
    };
  }
  if ($('modeMouse')) $('modeMouse').onclick = () => changeMode('mouse');
  if ($('modeCamera')) $('modeCamera').onclick = () => startCamera();
  if ($('modeManual')) $('modeManual').onclick = () => {
    changeMode('manual');
    syncPose();
  };
  $('camCalib').onclick = calibrate;
  $('camForget').onclick = () => {
    if (!forgetProfile(storage)) return say('error.storage');
    calibration.forget();
    syncProfile();
    showCamHint('cam.forgotten');
    // The button is gone, and the focus should not go with it.
    $('camCalib').focus();
  };
  syncProfile();
  $('camOptBody').checked = !!camOpts.body;
  $('camOptBody').onchange = () => changeBody($('camOptBody').checked);
  // The same model finds the arms.
  $('camOptArms').checked = !!camOpts.arms;
  $('camOptArms').disabled = !camOpts.body;
  $('camOptArms').onchange = () => {
    camOpts.arms = $('camOptArms').checked;
    saveCamOpts();
    changeHands();
  };
  $('camOptHands').checked = !!camOpts.hands;
  $('camOptHands').onchange = () => {
    camOpts.hands = $('camOptHands').checked;
    saveCamOpts();
    changeHands();
  };
  changeHands();
  showBody();
  // Whoever has just ticked the box above looks at it, and not into the camera.
  $('camVideo').onresize = () => {
    if (!camStream) return;
    calibration.resize();
    offline.restart();
    bodyCam.restart();
    handCam.restart();
    faceCam.restart();
  };
  if ($('camClose')) $('camClose').onclick = () => changeMode('manual');
  function syncCamPrivacy() {
    const on = !!camOpts.privacy;
    if ($('camView')) $('camView').classList.toggle('privacy', on);
    if ($('camPrivacy')) {
      $('camPrivacy').classList.toggle('on', on);
      $('camPrivacy').textContent = on ? '🛡' : '👁';
      $('camPrivacy').title = on ? tr('cam.privacyOn') : tr('cam.privacyOff');
    }
    if ($('camOptPrivacy')) $('camOptPrivacy').checked = on;
  }
  syncCamPrivacy();
  if ($('camPrivacy')) {
    $('camPrivacy').onclick = () => {
      camOpts.privacy = !camOpts.privacy;
      syncCamPrivacy();
      saveCamOpts();
    };
  }
  if ($('camOptPrivacy')) {
    $('camOptPrivacy').onchange = () => {
      camOpts.privacy = $('camOptPrivacy').checked;
      syncCamPrivacy();
      saveCamOpts();
    };
  }
  if ($('camSettingsBtn') && $('camSettings')) {
    $('camSettingsBtn').onclick = () => {
      const next = !$('camSettings').hidden;
      $('camSettings').hidden = next;
      $('camSettingsBtn').classList.toggle('on', !next);
    };
  }
  const camCheckMap = [
    ['camOptZoom', 'zoom', () => { camTarget.bodyZ = 0; pose.bodyZ = 0; smoother.reset(['bodyZ']); }],
    ['camOptMove', 'move', () => { camTarget.bodyX = 0; camTarget.bodyY = 0; pose.bodyX = 0; pose.bodyY = 0; smoother.reset(['bodyX', 'bodyY']); }],
    ['camOptExpr', 'expr', () => { camTarget.cheekPuff = 0; camTarget.eyeWide = 0; pose.cheekPuff = 0; pose.eyeWide = 0; }],
    ['camOptBlush', 'blush', () => { camTarget.blush = 0; pose.blush = 0; }],
    ['camOptWink', 'wink', null],
    ['camOptIdle', 'idle', null],
  ];
  for (const [elId, key, onOff] of camCheckMap) {
    const el = $(elId);
    if (!el) continue;
    el.checked = !!camOpts[key];
    el.onchange = () => {
      camOpts[key] = el.checked;
      if (!el.checked && onOff) onOff();
      saveCamOpts();
      invalidate();
    };
  }
  for (const [elId, outId, key] of [
    ['camHeadGain', 'camHeadGainOut', 'headGain'],
    ['camBodyGain', 'camBodyGainOut', 'bodyGain'],
    ['camBlinkSens', 'camBlinkSensOut', 'blinkSens'],
    ['camMouthSens', 'camMouthSensOut', 'mouthSens'],
    ['camSmooth', 'camSmoothOut', 'smooth'],
    ['camMicSens', 'camMicSensOut', 'micSens'],
  ]) {
    const el = $(elId), out = $(outId);
    if (!el) continue;
    el.value = camOpts[key];
    // The slider takes nothing beyond its ends, whatever was saved.
    camOpts[key] = Number(el.value);
    if (out) out.textContent = camOpts[key].toFixed(2);
    el.oninput = () => {
      camOpts[key] = Number(el.value);
      if (out) out.textContent = camOpts[key].toFixed(2);
      saveCamOpts();
    };
  }

  const sounds = typeof window === 'undefined' ? globalThis : window,
    microphone = createMicrophone({
      navigator: globalThis.navigator,
      AudioContext: sounds.AudioContext ?? sounds.webkitAudioContext,
    }, { onLost: loseMic });

  function syncMicUI() {
    const isOn = microphone.state === 'open',
      btn = $('micToggle');
    if (btn) {
      btn.classList.toggle('on', isOn);
      btn.textContent = '🎤';
      btn.title = tr(isOn ? 'cam.micOn' : 'cam.micOff');
      if (!isOn) btn.style?.setProperty('--mic-lvl', '0%');
    }
    if ($('camOptMic')) $('camOptMic').checked = isOn;
  }

  // Nobody else would close the mouth in the middle of a word.
  function shutMouth() {
    Object.assign(pose, CLOSED);
    syncPose();
    invalidate();
  }

  function stopMic() {
    if (microphone.state === 'open') shutMouth();
    microphone.close();
    syncMicUI();
  }

  function loseMic() {
    shutMouth();
    syncMicUI();
    $('status').textContent = tr('status.micLost');
  }

  async function startMic() {
    if (microphone.state !== 'closed') return;
    $('status').textContent = tr('status.openingMic');
    try {
      if (!(await microphone.open())) return;
      $('status').textContent = tr('status.micOn');
    } catch (err) {
      const reasons = { 'no-microphone': 'status.noMic', 'no-sound': 'status.noAudio', 'no-start': 'status.micStuck' },
        known = reasons[err?.message];
      $('status').textContent = known ? tr(known) : tr('status.micErr') + (err?.message || tr('status.permDenied'));
    }
    syncMicUI();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener?.('pagehide', () => {
      stopCamera();
      if (mode === 'camera') changeMode('manual');
    });
  }
  syncMicUI();
  const toggleCamMic = (enable) => {
    camOpts.mic = enable;
    saveCamOpts();
    if (enable) return startMic();
    stopMic();
    $('status').textContent = tr('status.micOff');
  };
  if ($('micToggle')) {
    $('micToggle').onclick = () => toggleCamMic(microphone.state === 'closed');
  }
  if ($('camOptMic')) {
    $('camOptMic').onchange = () => toggleCamMic($('camOptMic').checked);
  }

  const xyPad = $('xyPad');
  if (xyPad?.addEventListener) {
    let xyDrag = false;
    const applyXY = (clientX, clientY) => {
      const r = xyPad.getBoundingClientRect();
      if (!r.width || !r.height) return;
      let nx = ((clientX - r.left) / r.width) * 2 - 1;
      let ny = -(((clientY - r.top) / r.height) * 2 - 1);
      nx = clamp(nx, -1, 1);
      ny = clamp(ny, -1, 1);
      if (Math.hypot(nx, ny) < 0.06) {
        nx = 0;
        ny = 0;
      }
      changeMode('manual');
      pose.yaw = Math.round(nx * 30);
      pose.pitch = Math.round(ny * 30);
      syncPose();
    };
    xyPad.addEventListener('pointerdown', (e) => {
      xyDrag = true;
      xyPad.setPointerCapture?.(e.pointerId);
      $('xyHandle')?.classList?.add?.('dragging');
      applyXY(e.clientX, e.clientY);
    });
    xyPad.addEventListener('pointermove', (e) => {
      if (xyDrag) applyXY(e.clientX, e.clientY);
    });
    const endXY = (e) => {
      xyDrag = false;
      $('xyHandle')?.classList?.remove?.('dragging');
      if (e?.pointerId != null) xyPad.releasePointerCapture?.(e.pointerId);
    };
    xyPad.addEventListener('pointerup', endXY);
    xyPad.addEventListener('pointercancel', endXY);
    xyPad.addEventListener('dblclick', () => {
      changeMode('manual');
      pose.yaw = 0;
      pose.pitch = 0;
      syncPose();
    });
  }

  // Over a moving pose, the lit button is the one that takes its face away again.
  function showFace() {
    faces.show(OVERLAID.includes(mode) ? performer.expressionName : handFace);
  }
  function pressFace(name, { isByHand = false } = {}) {
    // A face must not switch the camera off.
    if (live && !isByHand && OVERLAID.includes(mode))
      return live.perform({ type: 'expression', name, toggle: true });
    const { id, values } = findFace(name, ownFaces());
    changeMode('manual');
    pose = poseWith(pose, values);
    handFace = id;
    showFace();
    syncPose();
  }
  // With nobody in front of the camera the character moves by itself, and that
  // is nobody's face.
  const trackedFace = () =>
    isCalibrated() && !camIdleActive ? faceOf(performer.goal({ ...pose, ...chosenHands() }), { isTracked: true }) : {};
  // What lies over the sliders is part of the face, so it moves onto them.
  function faceByHand() {
    const shown = performer.goal(mode === 'camera' ? { ...pose, ...ownHands } : pose);
    changeMode('manual');
    pose = { ...shown, wind: pose.wind };
    syncPose();
    return faceOf(pose);
  }
  // What a new face is made of. Where the pose is neither tracked nor made by
  // hand, the sliders come first.
  function takeFace() {
    if (recorder.isBusy) return null;
    const isTracked = mode === 'camera';
    let values = {};
    if (isTracked) values = trackedFace();
    else if (OVERLAID.includes(mode)) changeMode('manual', { isFresh: true });
    else values = faceByHand();
    openTab('face');
    return { values, hint: isTracked ? 'face.toCamera' : 'face.toSliders' };
  }
  const keys = createShortcuts({
    storage,
    items: () => hotkeys(tr, ownFaces()),
    run: ({ press }) => live?.perform(press),
    isBlocked: (e) => isCovered() || holdsText(e.target),
    onChange: syncFaces,
    report: say,
  });
  const faces = createFacePanel({
    $, tr, keys,
    editor: {
      faces: ownFaces,
      save(next) {
        state.expressions = next;
        commitEdit();
        live?.syncFaces();
        speech.syncFaces();
      },
      press: pressFace,
      take: takeFace,
      // Only by hand the new face is the one that shows.
      hold(id) {
        if (mode === 'manual') handFace = id;
        showFace();
      },
      onSliders: (id) => (mode === 'manual' && id === handFace ? faceOf(pose) : null),
      report: say,
    },
  });
  function syncFaces() {
    faces.sync();
    live?.syncFaces();
    speech.syncFaces();
  }

  // The outputs stay in step even when this window is covered. Nobody sees the
  // preview then, so it is left out. The desktop program has a clock for that.
  const makeTicker = globalThis.window?.mochiDesktop?.createTicker ?? createTicker;
  const ticker = makeTicker(() => {
    const now = performance.now();
    if (now - framedAt > FRAMES_MISSING) advance(now);
  });
  let sayRow = null,
    speech = null;
  const live =
    typeof window !== 'undefined' && window.location
      ? createLivePanel({
          $, tr, window, storage, makeCanvas, performer, keys,
          editor: {
            read: {
              character: () =>
                isBuiltInCharacter(activeCharId) ? null : projectFile(model, 'character', initialEdits(doc), isAiko()),
              // What an AI is told about the character is nothing for viewers.
              settings: () => settingsFile(doc, { ...state, persona: undefined }),
              tracks: () => state.keyframes,
              faces: ownFaces,
            },
            lang: resolveLang,
            isBuiltIn: isAiko,
            calibrate,
            download,
            onExpression: showFace,
            voice: () => speech.voice,
            setActive: (isActive) => ticker.run(isActive ? COVERED_GAP : 0),
          },
        })
      : null;
  // Shows a tab wherever the user is.
  function openTab(name) {
    workspaces.openPanel();
    showTab(name);
  }
  const syncSayRow = () => sayRow?.sync();
  speech = createSpeechPanel({
    $, tr, storage, browser,
    slider: range,
    stage: live?.voice ?? null,
    editor: { lang: resolveLang, languages: heardLanguages, faces: ownFaces },
    onChange() {
      syncSayRow();
      live?.syncVoice();
    },
  });
  // Whoever has entered a key uses it for both, the talk with the character and the one about it.
  const chatSettings = createChatSettings(storage);
  const chat = createChatPanel({
    $, tr, settings: chatSettings, browser, speech,
    editor: {
      openTab,
      faces: ownFaces,
      character: () => ({ id: activeCharId, name: getActiveCharName(), persona: state.persona ?? '' }),
      describe(persona) {
        state.persona = readPersona(persona);
        commitEdit('persona');
      },
    },
    onChange: syncSayRow,
  });
  sayRow = createSayRow({ $, tr, speech, chat, openTab });
  const isHeld = () => !!(layerDrag || warpDrag || pointEditor.isDragging || recorder.isBusy);
  const ai = createAiPanel({
    $, tr, storage, settings: chatSettings, browser, makeCanvas,
    desktop: globalThis.window?.mochiDesktop?.ai,
    onKey: () => chat.syncKeys(),
    editor: {
      lang: resolveLang,
      labelFor,
      character: () => activeCharId,
      look: lookAt,
      portrait,
      isHeld,
      take(next) {
        if (isHeld()) return false;
        state = next;
        recordState();
        syncEdits();
        return true;
      },
      hasEarlier,
      savePictures: (pictures, onCopy) => changePictures((record) => withPictures(record, pictures), onCopy),
      restorePictures: (ids) => changePictures((record) => withEarlier(record, ids)),
    },
    onChange: syncTrial,
  });
  /** The character, with what an AI has proposed if there is something. */
  function lookAt(proposal = null) {
    const now = { model, state, textures, render };
    return { ...now, ...tryOut(proposal, now) };
  }
  /** Whether the pictures from before an AI has drawn some layers are still there. */
  function hasEarlier(ids) {
    const { earlier } = customChars.find(({ id }) => id === activeCharId) ?? {};
    return ids.some((id) => Object.hasOwn(earlier ?? {}, id));
  }
  function syncTrial() {
    trial = workspaces.tab === 'ai' ? tryOut(ai.proposal, { model, state, textures, render }) : null;
    invalidate();
  }

  for (const style of IDLE_STYLES) $('idleStyle').add(new Option(tr('idle.' + style), style));
  $('idleStyle').onchange = () => {
    state.idle = $('idleStyle').value;
    idler.cut();
    commitEdit();
    updateModeStatus();
  };

  const group = $('group'),
    part = $('part');
  for (const key of Object.keys(groupNames))
    group.add(new Option(tr('group.' + key), key));
  for (const p of [...doc.parts].reverse())
    part.add(new Option(labelFor(p.id) + ' · ' + p.id, p.id));

  // Presets scale the model's defaults, never the last preset applied.
  const profiles = {
    default: [1, 1, 1, 1],
    soft: [1.15, 0.68, 1.15, 1.2],
    bouncy: [1.18, 1.18, 0.65, 1],
    firm: [0.7, 1.65, 1.35, 0.7],
  };
  function profileValues(name) {
    return model.groups[group.value].map((v, i) =>
      clamp(Math.round(v * profiles[name][i] * 100) / 100, ...limits[i]));
  }
  function syncPreset() {
    $('physicsPreset').value = Object.keys(profiles).find((name) =>
      profileValues(name).every((v, i) => v === state.groups[group.value][i])) ?? 'custom';
  }
  $('physicsPreset').onchange = () => {
    state.groups[group.value] = profileValues($('physicsPreset').value);
    commitEdit();
    syncGroup();
    refreshPhysics();
  };
  $('physicsBones').onchange = $('physicsContacts').onchange = invalidate;
  $('physicsSpeed').onchange = () => {
    speed = Number($('physicsSpeed').value);
    syncPose();
  };

  const params = limits.map((bounds, i) =>
    range('params', tr('phys.p' + i), ...bounds, 0.01, (v, gesture) => {
      state.groups[group.value][i] = v;
      syncPreset();
      commitEdit(gesture);
      refreshPhysics();
    }),
  );
  function refreshPhysics() {
    timeline.reset();
    invalidate();
  }
  const windKeys = ['strength', 'gust', 'turbulence'];
  const windSliders = windKeys.map((key) =>
    range('windControls', tr('wind.' + key), 0, key === 'strength' ? 2 : 1, 0.01,
      (v, gesture) => setWind({ ...state.wind, [key]: v }, gesture)),
  );
  function syncWind() {
    const config = state.wind;
    const preset = config && Object.keys(windPresets).find((name) =>
      Object.keys(windPresets[name]).every((key) => windPresets[name][key] === config[key]),
    );
    $('windPreset').value = config ? preset || 'custom' : 'auto';
    $('windDirection').disabled = !config;
    $('windDirection').value = String(config?.direction ?? 0);
    windSliders.forEach((set, i) => {
      set(config?.[windKeys[i]] ?? 0);
      set.disabled(!config);
    });
  }
  function setWind(config, gesture) {
    if (config) state.wind = { ...config };
    else delete state.wind;
    commitEdit(gesture);
    syncWind();
    syncPose();
    refreshPhysics();
    if (mode === 'paused' && !timelinePose && !aligning) changeMode('manual');
  }
  $('windPreset').onchange = () => {
    const name = $('windPreset').value;
    setWind(name === 'custom'
      ? { ...windPresets.calm, strength: 1 }
      : windPresets[name]);
  };
  $('windDirection').onchange = () =>
    setWind({ ...state.wind, direction: Number($('windDirection').value) });

  function syncGroup() {
    syncPreset();
    invalidate();
    syncWind();
    syncPose();
    params.forEach((set, i) => set(state.groups[group.value][i]));
  }
  group.onchange = syncGroup;
  $('enabled').onchange = () => {
    dyn.reset();
    motion = dyn.positions();
    live?.setPhysics($('enabled').checked);
    syncTopQuickToggles();
    refreshPhysics();
  };
  $('resetGroup').onclick = () => {
    state.groups[group.value] = [...model.groups[group.value]];
    commitEdit();
    syncGroup();
    refreshPhysics();
  };

  const currentLayer = (id = part.value) => offsetOf(state.layers, id);
  function patch(key, v, id = part.value, gesture) {
    state.layers[id] = compactLayer({ ...currentLayer(id), [key]: v });
    commitEdit(gesture);
    syncLayer();
  }
  const offsetX = range('offsets', tr('layer.offsetX'), -150, 150, 1, (x, gesture) =>
    patch('x', x, part.value, gesture),
  );
  const offsetY = range('offsets', tr('layer.offsetY'), -150, 150, 1, (y, gesture) =>
    patch('y', y, part.value, gesture),
  );
  const layerScale = range('offsets', tr('layer.scale'), 25, 250, 1, (v, gesture) =>
    patch('scale', v / 100, part.value, gesture),
  );
  const layerRotation = range('offsets', tr('layer.rotation'), -180, 180, 1, (v, gesture) =>
    patch('rotation', v, part.value, gesture),
  );
  const layerPivotX = range('offsets', tr('layer.pivotX'), 0, 100, 1, (v, gesture) =>
    patch('pivotX', v / 100, part.value, gesture),
  );
  const layerPivotY = range('offsets', tr('layer.pivotY'), 0, 100, 1, (v, gesture) =>
    patch('pivotY', v / 100, part.value, gesture),
  );
  const layerOpacity = range('offsets', tr('layer.opacity'), 0, 100, 1, (v, gesture) =>
    patch('opacity', v / 100, part.value, gesture),
  );
  // The bones that meet at the joint of a layer, if it has one.
  function bonesOf(id) {
    const found = partById.get(id).missing ? null : jointOf(id);
    return found && bonesAt(render.jointsOf(found.arm, state.layers), found.joint);
  }
  // Where that joint is in its picture. The program looks for it there until somebody chooses a place.
  const jointIn = (id) => placeIn(partById.get(id), state.layers[id], bonesOf(id)[1]);
  const jointSliders = [0, 1].map((n) =>
    range('joint', '', 0, 1, 1, (value, gesture) => {
      const place = jointIn(part.value).map((old, i) => (i === n ? value : old));
      patch(jointOf(part.value).joint, place, part.value, gesture);
    }),
  );
  $('findJoint').onclick = () => patch(jointOf(part.value).joint, null);
  $('visible').onchange = (e) => patch('visible', e.target.checked);
  if ($('layerLocked')) {
    $('layerLocked').onchange = (e) => patch('locked', e.target.checked);
  }
  // The layers of an imported character may lie in an order of their own.
  const ownLayerOrder = () => customChars.find((item) => item.id === activeCharId)?.layerOrder,
    hasOwnOrder = (settings, own) => JSON.stringify(settings.layerOrder) === JSON.stringify(own);
  function reorderPart(delta) {
    const next = moveLayerOrder(doc, state.layerOrder, part.value, delta);
    if (next) state.layerOrder = next;
    else delete state.layerOrder;
    commitEdit();
    syncLayer();
  }
  if ($('layerUp')) $('layerUp').onclick = () => reorderPart(1);
  if ($('layerDown')) $('layerDown').onclick = () => reorderPart(-1);
  if ($('resetLayerOrder')) {
    $('resetLayerOrder').onclick = () => {
      const own = ownLayerOrder();
      if (hasOwnOrder(state, own)) return;
      if (own) state.layerOrder = [...own];
      else delete state.layerOrder;
      commitEdit();
      syncLayer();
    };
  }
  if ($('centerPivot')) {
    $('centerPivot').onclick = () => {
      if (currentLayer().locked) return;
      state.layers[part.value] = compactLayer({
        ...currentLayer(),
        pivotX: 0.5,
        pivotY: 0.5,
      });
      commitEdit();
      syncLayer();
    };
  }

  function renderPartsList() {
    const list = $('partsList');
    if (!list || !list.replaceChildren) return;
    const query = ($('partSearch')?.value || '').trim().toLowerCase();
    const orderedGroups = buildGroupedParts(state.layerOrder);
    let visCount = 0;
    const frag = [];
    for (const item of orderedGroups) {
      if (item.type === 'pair') {
        const pR = item.R,
          pL = item.L;
        const lR = currentLayer(pR.id),
          lL = currentLayer(pL.id);
        const visR = lR.visible && !pR.missing,
          visL = lL.visible && !pL.missing;
        const anyVis = visR || visL;
        const bothVis = visR && visL;
        const anyLocked = lR.locked || lL.locked;
        if (anyVis) visCount++;
        if (
          query &&
          !labelFor(item.base).toLowerCase().includes(query) &&
          !labelFor(pR.id).toLowerCase().includes(query) &&
          !labelFor(pL.id).toLowerCase().includes(query) &&
          !pR.id.toLowerCase().includes(query) &&
          !pL.id.toLowerCase().includes(query)
        )
          continue;
        const selR = part.value === pR.id;
        const selL = part.value === pL.id;
        const row = document.createElement('div');
        row.className =
          'part-row is-pair' +
          (selR || selL ? ' selected' : '') +
          (anyVis ? '' : ' dim') +
          (anyLocked ? ' locked' : '');
        row.onclick = () => choosePart(selL ? pL.id : pR.id, [pR.id, pL.id]);

        const thumbs = document.createElement('div');
        thumbs.className = 'part-thumbs';
        for (const [side, sp, shown, isSel] of [
          ['R', pR, visR, selR],
          ['L', pL, visL, selL],
        ]) {
          const thumb = document.createElement('div');
          thumb.className =
            'part-thumb pair-thumb' +
            (isSel ? ' active' : '') +
            (shown ? '' : ' dim');
          thumb.title = labelFor(sp.id);
          thumb.onclick = (e) => {
            e.stopPropagation();
            choosePart(sp.id);
          };
          const img = document.createElement('img');
          img.src = sp.url;
          img.alt = labelFor(sp.id);
          const badge = document.createElement('span');
          badge.className = 'thumb-side mono';
          badge.textContent = side;
          thumb.append(img, badge);
          thumbs.append(thumb);
        }

        const meta = document.createElement('div');
        meta.className = 'part-meta';
        const name = document.createElement('div');
        name.className = 'part-name';
        name.textContent = labelFor(item.base);
        const sub = document.createElement('div');
        sub.className = 'part-sub mono';
        const hasOff = lR.x || lR.y || lL.x || lL.y;
        sub.textContent = hasOff
          ? `R(${lR.x},${lR.y}) L(${lL.x},${lL.y})`
          : `${item.base}R / L`;
        const gone = [pR, pL].filter((p) => p.missing);
        if (gone.length) {
          sub.textContent = tr('left.missing') + ' · ' +
            (gone.length === 2 ? `${item.base}R / L` : gone[0].id);
          if (gone.length === 2) row.className += ' missing';
        }
        meta.append(name, sub);

        const lockBtn = document.createElement('button');
        lockBtn.className = 'part-lock' + (anyLocked ? ' on' : '');
        lockBtn.title = anyLocked ? tr('layer.unlockTitle') : tr('layer.lockTitle');
        lockBtn.innerHTML = anyLocked ? LOCK_CLOSED_SVG : LOCK_OPEN_SVG;
        lockBtn.onclick = (e) => {
          e.stopPropagation();
          const nextLock = !anyLocked;
          state.layers[pR.id] = compactLayer({ ...lR, locked: nextLock });
          state.layers[pL.id] = compactLayer({ ...lL, locked: nextLock });
          commitEdit();
          syncLayer();
        };

        const eye = document.createElement('button');
        eye.className = 'part-eye' + (anyVis && !bothVis ? ' partial' : '');
        eye.title = anyVis ? tr('left.hidePart') : tr('left.showPart');
        eye.innerHTML = anyVis ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
        eye.onclick = (e) => {
          e.stopPropagation();
          const nextVis = !anyVis;
          state.layers[pR.id] = compactLayer({ ...lR, visible: nextVis });
          state.layers[pL.id] = compactLayer({ ...lL, visible: nextVis });
          commitEdit();
          if (part.value === pR.id || part.value === pL.id)
            $('visible').checked = nextVis;
          renderPartsList();
          invalidate();
        };
        eye.disabled = gone.length === 2;

        row.append(thumbs, meta, lockBtn, eye);
        frag.push(row);
      } else {
        const p = item.part;
        const l = currentLayer(p.id);
        const shown = l.visible && !p.missing;
        if (shown) visCount++;
        if (
          query &&
          !labelFor(p.id).toLowerCase().includes(query) &&
          !p.id.toLowerCase().includes(query)
        )
          continue;
        const row = document.createElement('div');
        row.className =
          'part-row' +
          (part.value === p.id ? ' selected' : '') +
          (shown ? '' : ' dim') +
          (l.locked ? ' locked' : '');
        row.onclick = () => choosePart(p.id);

        const thumb = document.createElement('div');
        thumb.className = 'part-thumb';
        const img = document.createElement('img');
        img.src = p.url;
        img.alt = labelFor(p.id);
        thumb.append(img);

        const meta = document.createElement('div');
        meta.className = 'part-meta';
        const name = document.createElement('div');
        name.className = 'part-name';
        name.textContent = labelFor(p.id);
        const sub = document.createElement('div');
        sub.className = 'part-sub mono';
        const tags = [];
        if (l.x || l.y) tags.push(`${l.x},${l.y}px`);
        if (l.scale !== 1) tags.push(`${Math.round(l.scale * 100)}%`);
        if (l.rotation) tags.push(`${Math.round(l.rotation)}°`);
        if (l.opacity < 1) tags.push(`α${Math.round(l.opacity * 100)}%`);
        sub.textContent = p.missing
          ? `${tr('left.missing')} · ${p.id}`
          : tags.length ? `${p.id} · ${tags.join(' ')}` : p.id;
        if (p.missing) row.className += ' missing';
        meta.append(name, sub);

        const lockBtn = document.createElement('button');
        lockBtn.className = 'part-lock' + (l.locked ? ' on' : '');
        lockBtn.title = l.locked ? tr('layer.unlockTitle') : tr('layer.lockTitle');
        lockBtn.innerHTML = l.locked ? LOCK_CLOSED_SVG : LOCK_OPEN_SVG;
        lockBtn.onclick = (e) => {
          e.stopPropagation();
          patch('locked', !l.locked, p.id);
        };

        const eye = document.createElement('button');
        eye.className = 'part-eye';
        eye.title = shown ? tr('left.hidePart') : tr('left.showPart');
        eye.innerHTML = shown ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
        eye.onclick = (e) => {
          e.stopPropagation();
          patch('visible', !l.visible, p.id);
          if (part.value === p.id) $('visible').checked = !l.visible;
        };
        eye.disabled = !!p.missing;

        row.append(thumb, meta, lockBtn, eye);
        frag.push(row);
      }
    }
    list.replaceChildren(...frag);
    if ($('partsCount'))
      $('partsCount').textContent = `${visCount} / ${orderedGroups.length}`;
  }

  if ($('partSearch')) $('partSearch').oninput = renderPartsList;
  if ($('soloPart')) {
    $('soloPart').onclick = () => {
      const match = buildGroupedParts(state.layerOrder).find(
        (g) => g.type === 'pair' && (g.R.id === part.value || g.L.id === part.value),
      );
      const keep = match ? new Set([match.R.id, match.L.id]) : new Set([part.value]);
      for (const p of doc.parts)
        state.layers[p.id] = compactLayer({
          ...currentLayer(p.id),
          visible: keep.has(p.id) && !p.missing,
        });
      commitEdit();
      syncLayer();
    };
  }
  if ($('showAllParts')) {
    $('showAllParts').onclick = () => {
      for (const p of doc.parts) {
        if (state.layers[p.id] && !p.missing) {
          state.layers[p.id] = compactLayer({ ...currentLayer(p.id), visible: true });
        }
      }
      commitEdit();
      syncLayer();
    };
  }

  function syncJoint(p, l) {
    const hasJoint = !!bonesOf(p.id);
    $('jointTools').hidden = !hasJoint;
    if (!hasJoint) return;
    const { joint, arm, labels, find, hint } = jointOf(p.id),
      place = jointIn(p.id),
      isWhole = joint === 'elbow' && render.jointsOf(arm, state.layers).isWhole;
    jointSliders.forEach((set, n) => {
      const first = [p.x, p.y][n];
      set.label(tr(labels[n]));
      set.limits(first, first + [p.width, p.height][n]);
      set(place[n]);
      set.disabled(l.locked);
    });
    $('findJoint').textContent = tr(find);
    $('findJoint').disabled = l.locked || !l[joint];
    $('jointHint').textContent = tr(isWhole ? 'layer.wholeArm' : hint);
  }

  function syncPosition() {
    const p = partById.get(part.value), l = currentLayer();
    offsetX(l.x);
    offsetY(l.y);
    layerScale(Math.round(l.scale * 100));
    layerRotation(Math.round(l.rotation));
    layerPivotX(Math.round(l.pivotX * 100));
    layerPivotY(Math.round(l.pivotY * 100));
    layerOpacity(Math.round(l.opacity * 100));
    for (const ctrl of [offsetX, offsetY, layerScale, layerRotation, layerPivotX, layerPivotY, layerOpacity]) {
      ctrl.disabled(l.locked);
    }
    if ($('centerPivot')) $('centerPivot').disabled = l.locked;
    syncJoint(p, l);
    $('baseXY').textContent = 'X ' + p.x + '   Y ' + p.y;
    $('resultXY').textContent = 'X ' + (p.x + l.x) + '   Y ' + (p.y + l.y);
    invalidate();
  }

  // Leaves out the layers that a character does without. Safari shows options that are hidden, so they are disabled as well.
  function offerParts() {
    for (const option of part.options ?? part.children)
      option.hidden = option.disabled = !isListed(partById.get(option.value));
    if (!isListed(partById.get(part.value))) part.value = doc.parts.findLast(isListed).id;
  }
  function syncLayer() {
    offerParts();
    const p = doc.parts.find((p) => p.id === part.value),
      l = currentLayer();
    syncPosition();
    $('visible').checked = l.visible && !p.missing;
    $('visible').disabled = !!p.missing;
    if ($('layerLocked')) $('layerLocked').checked = l.locked;
    if ($('resetLayerOrder')) $('resetLayerOrder').disabled = hasOwnOrder(state, ownLayerOrder());
    $('source').textContent =
      p.source +
      '.png' +
      (p.edited ? tr('layer.edited') : '') +
      (p.mask ? tr('layer.mask') + p.mask : '');
    renderPartsList();
    syncSigns();
  }
  part.onchange = () => {
    syncLayer();
    syncLayerArt();
  };
  // Somebody has chosen a layer in the list. While they talk with an AI, the next wish is about it.
  function choosePart(id, ids = [id]) {
    part.value = id;
    syncLayer();
    syncLayerArt();
    if (workspaces.tab === 'ai') ai.pick(ids);
  }
  function syncLayerArt() {
    $('layerArt').hidden = !!partById.get(part.value).missing;
    $('layerRestore').hidden = !hasEarlier([part.value]);
  }
  $('layerDraw').onclick = () => {
    openTab('ai');
    ai.pick([part.value]);
  };
  $('layerRestore').onclick = async () => {
    const { isRestored, problem } = await ai.restore([part.value]);
    if (problem) say('ai.error.saving', { detail: problem.cause.cause?.message ?? '' });
    else say(isRestored ? 'ai.restored' : 'ai.busy');
  };
  $('resetLayer').onclick = () => {
    delete state.layers[part.value];
    commitEdit();
    syncLayer();
    invalidate();
  };

  const jawKeys = ['jawLift', 'jawShadow', 'jawFade'];
  const jawEnabled = () => jawKeys.some(key => state.rig[key] > 0);
  const jawSettings = rig => Object.fromEntries(jawKeys.map(key => [key, rig[key]]));
  let previousJaw = jawSettings(defaults);
  $('jawCompare').onclick = () => {
    if (jawEnabled()) {
      previousJaw = jawSettings(state.rig);
      for (const key of jawKeys) state.rig[key] = 0;
    } else {
      Object.assign(state.rig, previousJaw);
    }
    commitEdit();
    syncRig();
    invalidate();
  };
  const rigSliders = rigControls.map(([key, , lo, hi]) => [
    key,
    range(jawKeys.includes(key) || key === 'crownCover' ? 'jawControls' : 'binding', tr('rig.' + key), lo, hi, hi > 2 ? 1 : 0.01, (value, gesture) => {
      state.rig[key] = value;
      commitEdit(gesture);
      if (jawKeys.includes(key)) syncRig();
      invalidate();
    }),
  ]);
  function syncRig() {
    $('jawCompare').textContent = jawEnabled() ? tr('rig.jawOff') : tr('rig.jawOn');
    for (const [key, set] of rigSliders) set(state.rig[key]);
  }
  $('resetRig').onclick = () => {
    state.rig = { ...defaults };
    commitEdit();
    syncRig();
    invalidate();
  };
  $('bones').onchange = () => {
    syncTopQuickToggles();
    invalidate();
  };
  $('mesh').onchange = () => {
    syncTopQuickToggles();
    invalidate();
  };
  $('surface').onchange = () => {
    $('mesh').checked = true;
    syncTopQuickToggles();
    invalidate();
  };
  for (const key of turns) {
    $(key.id + 'Turn').onclick = () => {
      $('rest').onclick();
      pose.yaw = key.yaw;
      pose.pitch = key.pitch;
      if (view !== 3) $('views').children[2].onclick();
      syncPose();
    };
  }
  for (const id of ['tour', 'sweep', 'nod'])
    $(id).onclick = () => {
      preview = preview === previews[id] ? previews.demo : previews[id];
      if (preview !== previews.demo && view !== 3)
        $('views').children[2].onclick();
      jump(0, true);
    };

  const warpTarget = $('warpTarget');
  for (const def of WARP_DEFS) warpTarget.add(new Option(tr('warp.' + def.id), def.id));
  let warpMode = 'points', pointPointer = null;
  // The rows of the stage that the view of the face shows are above this part of the character.
  const BELOW_FACE = /^(body|belt|arm|cuff|fore|hand|skirt|tail|thigh|calf|shoe|back|mid)/;
  const LEGS = /^(skirt|tail|thigh|calf|shoe)/;
  const pointEditor = createPointEditor({
    $, tr, makeCanvas,
    getState: () => state,
    setShapes: (shapes) => { state.shapes = shapes; },
    getParts: () => doc.parts,
    pictureOf: (id) => textures[id],
    labelOf: (id) => (GROUPS[id] ? tr('shape.' + id) : labelFor(id)),
    commit: () => {
      commitEdit();
      syncWarpButtons();
    },
    directionNow: () => activeTurnId(pose.yaw, pose.pitch),
    faceDirection: () => currentWarpKey(),
    getPose: () => pose,
    poseOf: (id) => (isSign(id) ? poseOfSign(id, sideOfSign(partById.get(id), doc.w)) : null),
    getShown: () => stagePose(),
    takePose(next) {
      const { yaw, pitch } = pose, isTurned = activeTurnId(yaw, pitch);
      $('rest').onclick();
      Object.assign(pose, isTurned ? { yaw, pitch } : {}, next);
      syncPose();
    },
    pause: () => mode === 'paused' || changeMode('paused'),
    showPart(id) {
      const widest = LEGS.test(id) ? 0 : BELOW_FACE.test(id) || isSign(id) ? 1 : 2;
      if (view > widest || widest === 2 && view < 2) $('views').children[widest].onclick();
      syncWarpButtons();
    },
    say: (text) => (text ? $('status').textContent = text : updateModeStatus()),
    redraw: () => invalidate(),
  });
  const showsPoints = () => workspaces.tab === 'warp' && warpMode === 'points' && !aligning;
  for (const button of $('warpModes').children)
    button.onclick = () => {
      pointEditor.release();
      warpMode = button.dataset.warp;
      for (const other of $('warpModes').children) other.setAttribute('aria-pressed', String(other === button));
      $('pointCard').hidden = warpMode !== 'points';
      $('gridCard').hidden = warpMode !== 'grid';
      if (warpMode === 'points') pointEditor.showPart();
      else if (view !== 2 && view !== 3) $('views').children[2].onclick();
      syncWarpButtons();
      invalidate();
    };
  function syncWarpButtons() {
    const keys = state.warps[warpTarget.value], shaped = pointEditor.directions;
    for (const id of TURN_IDS)
      $(id + 'Warp').classList.toggle('edited', warpMode === 'points' ? shaped.includes(id) : isGridNonZero(keys?.[id]));
  }
  warpTarget.onchange = () => {
    syncWarpButtons();
    invalidate();
  };
  $('showWarp').onchange = invalidate;
  for (const key of turns) {
    $(key.id + 'Warp').onclick = () => {
      $('rest').onclick();
      pose.yaw = key.yaw;
      pose.pitch = key.pitch;
      if (warpMode === 'grid' && view !== 2 && view !== 3) $('views').children[2].onclick();
      pointEditor.sync();
      syncPose();
      invalidate();
    };
  }
  function currentWarpKey() {
    const exact = activeTurnId(pose.yaw, pose.pitch);
    if (exact) return exact;
    const near = nearestTurnId(pose.yaw, pose.pitch);
    const key = turns.find((k) => k.id === near);
    $('rest').onclick();
    pose.yaw = key.yaw;
    pose.pitch = key.pitch;
    syncPose();
    return near;
  }
  $('warpMirror').onclick = () => {
    const keyId = currentWarpKey();
    const target = mirrorKey(state.warps, warpTarget.value, keyId);
    commitEdit();
    syncWarpButtons();
    $('status').textContent = tr('status.mirrored') + tr('dir.' + target);
    invalidate();
  };
  $('warpCorners').onclick = () => {
    const limited = synthCorners(state.warps, warpTarget.value);
    commitEdit();
    syncWarpButtons();
    $('status').textContent = limited
      ? tr('status.cornersLimited')
      : tr('status.cornersDone');
    invalidate();
  };
  $('warpResetKey').onclick = () => {
    const keyId = currentWarpKey();
    state.warps[warpTarget.value][keyId] = Array.from({ length: 9 }, () => [
      0,
      0,
    ]);
    commitEdit();
    syncWarpButtons();
    invalidate();
  };
  $('warpResetAll').onclick = () => {
    state.warps[warpTarget.value] = Object.fromEntries(
      TURN_IDS.map((id) => [id, Array.from({ length: 9 }, () => [0, 0])]),
    );
    commitEdit();
    syncWarpButtons();
    invalidate();
  };
  function syncHistory() {
    $('keyUndo').disabled = !history.canUndo && !auditioning;
    $('keyRedo').disabled = !history.canRedo;
    $('keyStatus').textContent = saved === null ? '' : tr(saved ? 'edit.saved' : 'edit.session');
    $('editUndo').disabled = !history.canUndo;
    $('editRedo').disabled = !history.canRedo;
    $('editStatus').textContent = saved === null ? '' : tr(saved ? 'edit.saved' : 'edit.session');
    $('editStatus').classList.toggle('temporary', saved === false);
  }

  function persistEdits() {
    saved = edits.save(activeCharId, state, persistentStorage || isBuiltInCharacter(activeCharId));
    live?.changed('settings');
    syncHistory();
    syncAi();
  }
  function syncAi() {
    syncLayerArt();
    ai.follow(workspaces.tab === 'ai');
    syncTrial();
  }

  function commitEdit(gesture) {
    if (['face', ...Object.keys(GROUPS)].some((id) => state.shapes[id]))
      state.shapes = followLayers(state.shapes, doc.parts, history.current.layers, state.layers);
    recordState(gesture);
  }
  // Settings that come as a whole have their points where they belong.
  function recordState(gesture) {
    if (history.record(state, gesture)) {
      $('layerOriginal').checked = false;
      persistEdits();
    }
  }

  function syncEdits() {
    previousJaw = jawSettings(jawEnabled() ? state.rig : defaults);
    syncLayer();
    syncRig();
    pointEditor.sync();
    syncWarpButtons();
    syncGroup();
    syncHistory();
    syncCharacter();
    dyn.reset();
    motion = still;
    refreshPhysics();
  }

  // The faces and the idle motion can be others now.
  function syncCharacter() {
    syncFaces();
    syncIdle();
    idler.cut();
    updateModeStatus();
    chat.syncCharacter();
    syncAi();
  }

  function moveHistory(direction) {
    if (layerDrag || warpDrag || pointEditor.isDragging || recorder.isBusy) return;
    // A value being tried out is the latest change, so undo drops it first.
    if (auditioning && direction < 0) return seekCustom(t);
    const next = history.move(direction);
    if (!next) return;
    state = next;
    syncTimeline();
    $('layerOriginal').checked = false;
    persistEdits();
    syncEdits();
  }

  function setAlignment(enabled) {
    pointEditor.release();
    // On air the camera still moves the outputs.
    if (enabled && !live?.isActive && (camStream || camOpening)) changeMode('manual');
    if (layerDrag) endLayerDrag(true);
    aligning = enabled;
    $('layerOriginal').checked = false;
    $('alignmentOptions').hidden = !enabled;
    $('alignMode').classList.toggle('on', enabled);
    $('previewMode').classList.toggle('on', !enabled);
    if (screen.style) screen.style.cursor = enabled ? 'crosshair' : '';
    updateModeStatus();
    $('fpsBadge').hidden = enabled;
    invalidate();
  }

  function endLayerDrag(cancel) {
    if (cancel) {
      if (layerDrag.old) state.layers[layerDrag.id] = layerDrag.old;
      else delete state.layers[layerDrag.id];
    } else commitEdit();
    layerDrag = null;
    syncLayer();
    if (screen.style) screen.style.cursor = aligning ? 'crosshair' : '';
  }

  $('editUndo').onclick = () => moveHistory(-1);
  $('editRedo').onclick = () => moveHistory(1);
  $('alignMode').onclick = () => setAlignment(true);
  $('previewMode').onclick = () => setAlignment(false);
  $('layerGuides').onchange = invalidate;
  $('layerOriginal').onchange = invalidate;

  const isCovered = () => !$('filesPage').hidden || !$('settingsModal').hidden || picker.isOpen();
  if (typeof window !== 'undefined') {
    const isTyping = (e) => e.key !== 'Escape' && holdsText(e.target);
    // These come before the buttons and panels that know the same keys. The first
    // one may be waiting for a key, whichever it is.
    window.addEventListener?.('keydown', keys.onKey, true);
    window.addEventListener?.('keydown', (e) => isCovered() || isTyping(e) || recorder.onKey(e), true);
    window.addEventListener?.('keydown', (e) => {
      if (holdsText(e.target) || isCovered()) return;
      if (e.key === 'Escape' && layerDrag) endLayerDrag(true);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        moveHistory(e.shiftKey ? 1 : -1);
      }
    });
  }
  screen.onkeydown = (e) => {
    if (showsPoints() && $('showWarp').checked && pointEditor.pressKey(e)) return e.preventDefault();
    const cur = currentLayer();
    if (!aligning || layerDrag || $('layerOriginal').checked || !cur.visible || cur.locked) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!direction) return;
    e.preventDefault();
    const distance = e.shiftKey ? 10 : 1;
    const [dx, dy] = direction;
    state.layers[part.value] = compactLayer(dragOffset(cur, dx * distance, dy * distance, {}, false));
    commitEdit();
    syncLayer();
  };

  function screenToModel(clientX, clientY) {
    if (!lastCamera || !screen.getBoundingClientRect) return null;
    const rect = screen.getBoundingClientRect();
    const cx = (clientX - rect.left) * lastCamera.ratio;
    const cy = (clientY - rect.top) * lastCamera.ratio;
    return [
      (cx - lastCamera.tx) / lastCamera.scale + lastCamera.originX,
      (cy - lastCamera.ty) / lastCamera.scale + lastCamera.originY,
    ];
  }
  // Where the template has what is at a place of the stage
  function modelToHead(mx, my) {
    const [a, b, ch, d, e, f] = lastHead;
    const det = a * d - b * ch || 1;
    const dx = mx - e,
      dy = my - f;
    const place = [(d * dx - ch * dy) / det, (-b * dx + a * dy) / det];
    return model.frame?.head.to(...place) ?? place;
  }
  const headToModel = (place) => point(lastHead, ...(model.frame?.head.from(...place) ?? place));
  function pickWarpHandle(mx, my) {
    if (workspaces.tab !== 'warp' || warpMode !== 'grid' || !$('showWarp').checked || !lastCamera)
      return -1;
    const info = deformerHandles(
      state.warps,
      warpTarget.value,
      pose.yaw,
      pose.pitch,
    );
    if (!info) return -1;
    const hit = (14 * lastCamera.ratio) / lastCamera.scale;
    let best = -1,
      bestD = hit;
    for (let i = 0; i < info.points.length; i++) {
      const [hx, hy] = headToModel(info.points[i].pos);
      const dist = Math.hypot(mx - hx, my - hy);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    }
    return best;
  }
  // The bones of the selected layer, if the alignment view shows them.
  const shownBones = () => (!$('layerOriginal').checked && currentLayer().visible ? bonesOf(part.value) : null);
  function gripJoint(place) {
    const bones = currentLayer().locked ? null : shownBones();
    return bones && gripOf(bones, place, lastCamera.ratio / lastCamera.scale);
  }
  function dragJoint([x, y]) {
    const { id, grip } = layerDrag,
      place = placeIn(partById.get(id), state.layers[id], [x + grip[0], y + grip[1]]);
    if (`${place}` === `${jointIn(id)}`) return;
    state.layers[id] = compactLayer({ ...currentLayer(id), [jointOf(id).joint]: place });
    syncPosition();
  }
  screen.onwheel = (e) => {
    const place = showsPoints() && screenToModel(e.clientX, e.clientY);
    if (!place) return;
    e.preventDefault();
    pointEditor.zoomAt(place, -e.deltaY / 400);
  };
  screen.onpointerdown = (e) => {
    if (warpDrag || layerDrag || pointEditor.isDragging || e.button !== 0) return;
    if (recorder.isRunning) {
      // On a touch screen the finger takes the place of the mouse.
      if (mode !== 'mouse' || e.pointerType !== 'touch') recorder.stop();
      return;
    }
    if (aligning) {
      if ($('layerOriginal').checked) return;
      const m = screenToModel(e.clientX, e.clientY);
      if (!m) return;
      const grip = gripJoint(m),
        id = grip ? part.value : layerStage.pick(state.layers, part.value, ...m, state.layerOrder);
      if (!id) return;
      part.value = id;
      syncLayer();
      $('partsList').querySelector?.('.selected')?.scrollIntoView({ block: 'nearest' });
      screen.focus?.({ preventScroll: true });
      screen.setPointerCapture?.(e.pointerId);
      layerDrag = {
        id, pointerId: e.pointerId, start: m, grip,
        old: state.layers[id], offset: currentLayer(id),
      };
      if (screen.style) screen.style.cursor = 'grabbing';
      return;
    }
    if (workspaces.tab !== 'warp' || !$('showWarp').checked) return;
    const m = screenToModel(e.clientX, e.clientY);
    if (!m) return;
    if (showsPoints()) {
      screen.focus?.({ preventScroll: true });
      if (!pointEditor.press(m, lastCamera.ratio / lastCamera.scale)) return;
      pointPointer = e.pointerId;
      screen.setPointerCapture?.(e.pointerId);
      return;
    }
    const idx = pickWarpHandle(m[0], m[1]);
    if (idx < 0) return;
    const keyId = currentWarpKey();
    if (mode !== 'paused') changeMode('paused');
    const [hx, hy] = modelToHead(m[0], m[1]);
    const cur = state.warps[warpTarget.value][keyId][idx];
    warpDrag = {
      pointerId: e.pointerId,
      id: warpTarget.value,
      keyId,
      idx,
      startHead: [hx, hy],
      startDelta: [cur[0], cur[1]],
    };
    screen.setPointerCapture?.(e.pointerId);
    invalidate();
  };
  screen.onpointermove = (e) => {
    const m = screenToModel(e.clientX, e.clientY);
    if (!m) return;
    if (layerDrag) {
      if (e.pointerId !== layerDrag.pointerId) return;
      if (layerDrag.grip) return dragJoint(m);
      const { id, start, offset } = layerDrag;
      const next = dragOffset(offset, m[0] - start[0], m[1] - start[1], e,
        $('layerSnap').checked, partById.get(id), doc);
      const current = currentLayer(id);
      if (next.x !== current.x || next.y !== current.y) {
        if (!layerDrag.old && !next.x && !next.y) delete state.layers[id];
        else state.layers[id] = compactLayer(next);
        syncPosition();
      }
      return;
    }
    if (aligning) {
      if (screen.style) screen.style.cursor = gripJoint(m) ? 'grab' : 'crosshair';
      return;
    }
    if (warpDrag) {
      if (e.pointerId !== warpDrag.pointerId) return;
      const [hx, hy] = modelToHead(m[0], m[1]);
      const nx = limitWarp(
        warpDrag.startDelta[0] + (hx - warpDrag.startHead[0]),
      );
      const ny = limitWarp(
        warpDrag.startDelta[1] + (hy - warpDrag.startHead[1]),
      );
      state.warps[warpDrag.id][warpDrag.keyId][warpDrag.idx] = [
        Math.round(nx * 10) / 10,
        Math.round(ny * 10) / 10,
      ];
      syncWarpButtons();
      invalidate();
      return;
    }
    if (pointEditor.isDragging) return void (e.pointerId === pointPointer && pointEditor.move(m));
    if (showsPoints()) {
      const isOver = $('showWarp').checked && pointEditor.isOver(m, lastCamera.ratio / lastCamera.scale);
      if (screen.style) screen.style.cursor = isOver ? 'pointer' : '';
      return;
    }
    const h = pickWarpHandle(m[0], m[1]);
    if (h !== warpHover) {
      warpHover = h;
      if (screen.style) screen.style.cursor = h >= 0 ? 'grab' : '';
      invalidate();
    }
  };
  screen.onpointerup = screen.onpointercancel = screen.onlostpointercapture = (e) => {
    if (layerDrag && e.pointerId === layerDrag.pointerId) {
      endLayerDrag(e.type === 'pointercancel' || e.type === 'lostpointercapture');
      return;
    }
    if (pointEditor.isDragging) return void (e.pointerId === pointPointer && pointEditor.release());
    if (!warpDrag || e.pointerId !== warpDrag.pointerId) return;
    warpDrag = null;
    commitEdit();
    invalidate();
  };

  syncRig();
  $('save').onclick = () =>
    download(
      new Blob(
        [
          JSON.stringify(
            settingsFile(doc, state),
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
      'Mochi.settings.json',
    );
  $('load').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      let limited = false;
      state = {
        rig: { ...defaults },
        warps: emptyWarps(),
        shapes: {},
        ...readSettings(doc, await file.text(), () => { limited = true; }),
      };
      pointEditor.cancel();
      restoreTimeline();
      recordState();
      previousJaw = jawSettings(defaults);
      syncRig();
      pointEditor.sync();
      syncWarpButtons();
      dyn.reset();
      syncGroup();
      syncLayer();
      syncCharacter();
      refreshPhysics();
      $('status').textContent = limited
        ? tr('status.loadedLimited')
        : tr('status.loaded');
    } catch (err) {
      $('status').textContent = tr('status.loadFail') + explain(err);
    }
    e.target.value = '';
  };
  function getActiveCharName() {
    if (isBuiltInCharacter(activeCharId)) return BUILTIN_CHARACTER_NAME;
    return (
      customChars.find((item) => item.id === activeCharId)?.name ||
      BUILTIN_CHARACTER_NAME
    );
  }

  // Aiko herself, or a copy of her with some new pictures
  function isAiko() {
    return isBuiltInCharacter(activeCharId) || !!customChars.find(({ id }) => id === activeCharId)?.isAiko;
  }
  const assetsOf = (custom) => buildCharacterAssets(custom ? custom.partOverrides ?? {} : null, custom?.isAiko);

  function showFilesFeedback(message, isError = false) {
    $('status').textContent = message;
    const el = $('filesFeedback');
    if (!el) return;
    el.textContent = message;
    el.hidden = !message;
    el.classList?.toggle?.('error', !!isError);
  }

  function renderCharacterThumbnail(targetRender, settings = initialEdits(doc), shot = shotsOf(doc).thumbnail) {
    try {
      const w = 220,
        h = 260;
      const thumbCanvas = makeCanvas(w, h);
      const tctx = thumbCanvas.getContext('2d');
      if (!tctx) return '';
      const scale = Math.min(w / shot.width, h / shot.height);
      tctx.save();
      tctx.translate(w / 2, 10);
      tctx.scale(scale, scale);
      tctx.translate(-shot.middle, -shot.top);
      targetRender(
        tctx,
        { ...neutral },
        still,
        settings.layers,
        settings.rig,
        {},
        settings.warps,
        settings.layerOrder,
        settings.shapes,
      );
      tctx.restore();
      return thumbCanvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  function thumbnailOf({ parts, textures: pictures }, joints, settings) {
    const own = modelFor(doc, parts, builtInParts, joints);
    return renderCharacterThumbnail(createRenderer(own, pictures, makeCanvas), settings, shotsOf(own).thumbnail);
  }

  function syncActiveCharLabels() {
    const name = getActiveCharName();
    if ($('activeCharPill')) $('activeCharPill').textContent = name;
    if ($('exportActiveName')) $('exportActiveName').textContent = name;
  }

  async function applyCharacter(charId) {
    const sequence = ++switchSequence;
    const targetCustom = isBuiltInCharacter(charId)
      ? null
      : customChars.find((item) => item.id === charId) || null;
    const resolvedId = targetCustom ? targetCustom.id : BUILTIN_CHARACTER_ID;
    const { parts: nextParts, textures: nextTextures } = await assetsOf(targetCustom);
    if (sequence !== switchSequence) return;
    if (layerDrag) endLayerDrag(true);
    warpDrag = null;
    pointEditor.cancel();
    // Missing art is a property of the stored character, even when browser
    // settings are unavailable or predate the transparent placeholders.
    const missing = nextParts.filter((p) => p.missing).map((p) => p.id);
    const fitted = modelFor(doc, nextParts, builtInParts, targetCustom?.joints), loaded = edits.load(resolvedId, fitted);
    const nextState = missing.length ? withVisibility(loaded, missing, false) : loaded;
    for (const np of nextParts) {
      const live = partById.get(np.id);
      if (!live) continue;
      live.x = np.x;
      live.y = np.y;
      live.width = np.width;
      live.height = np.height;
      live.url = np.url;
      live.missing = np.missing;
    }
    for (const key of Object.keys(textures)) delete textures[key];
    Object.assign(textures, nextTextures);
    state = nextState;
    restoreTimeline();
    $('layerOriginal').checked = false;
    saved = null;
    history = new EditHistory(state);
    activeCharId = resolvedId;
    try {
      if (persistentStorage) localStorage.setItem(ACTIVE_CHAR_KEY, activeCharId);
    } catch {}
    model = { ...fitted, parts: doc.parts };
    shots = shotsOf(model);
    render = createRenderer(model, textures, makeCanvas);
    ai.renew();
    live?.changed('character');
    syncActiveCharLabels();
    pointEditor.syncTargets();
    syncEdits();
    renderCharacterGrid();
    invalidate();
  }

  async function exportCharacterPsd(charId = activeCharId) {
    try {
      let exportDoc = doc;
      let exportTex = textures;
      let exportLayers = state.layers;
      let exportOrder = state.layerOrder;
      let fileName = getActiveCharName();
      if (charId !== activeCharId) {
        const targetCustom = isBuiltInCharacter(charId)
          ? null
          : customChars.find((item) => item.id === charId);
        fileName = targetCustom ? targetCustom.name : BUILTIN_CHARACTER_NAME;
        const built = await assetsOf(targetCustom);
        exportDoc = { ...doc, parts: built.parts };
        exportTex = built.textures;
        const saved = edits.load(charId);
        exportLayers = saved.layers;
        exportOrder = saved.layerOrder;
      }
      const buf = exportPsdBuffer(exportDoc, exportTex, exportLayers, makeCanvas, resolveLang(), exportOrder);
      const safeName = fileName.replace(/[\\/:*?"<>|]+/g, '_') || 'Mochi';
      const isSaved = await download(
        new Blob([buf], { type: 'image/vnd.adobe.photoshop' }),
        `${safeName}.psd`,
      );
      if (isSaved) showFilesFeedback(tr('files.exported') + ' · ' + safeName + '.psd');
    } catch (err) {
      showFilesFeedback(tr('files.exportFail') + ' · ' + explain(err), true);
    }
  }

  function refreshStorageSummary() {
    const summary = $('storageSummary');
    if (!summary) return;
    if (!persistentStorage) {
      $('filesSubtitle').textContent = tr('files.temporary');
      $('importHint').hidden = true;
      summary.textContent = tr('files.session');
      return;
    }
    const bytes = customChars.reduce(
      (sum, item) => sum + (item.sizeBytes ?? estimateCharacterBytes(item)), 0,
    );
    const mb = (bytes / (1024 * 1024)).toFixed(2);
    summary.textContent = tr('files.count', { n: customChars.length }) + ' · ' + mb + ' MB';
  }

  function renderCharacterGrid() {
    refreshStorageSummary();
    const grid = $('charGrid');
    if (!grid || !grid.replaceChildren) return;
    const allChars = [
      {
        id: BUILTIN_CHARACTER_ID,
        name: BUILTIN_CHARACTER_NAME,
        builtIn: true,
        thumbnail: aikoThumb,
      },
      ...customChars,
    ];
    if ($('charCountBadge')) $('charCountBadge').textContent = String(allChars.length);
    const cards = [];
    for (const item of allChars) {
      const isBuiltIn = !!item.builtIn || isBuiltInCharacter(item.id);
      const isActive = activeCharId === item.id;
      const card = document.createElement('div');
      card.className = 'char-card' + (isActive ? ' active' : '');

      const thumb = document.createElement('div');
      thumb.className = 'char-thumb';
      if (item.thumbnail) {
        const img = document.createElement('img');
        img.src = item.thumbnail;
        img.alt = item.name;
        thumb.append(img);
      }
      const badges = document.createElement('div');
      badges.className = 'char-badges';
      const typeBadge = document.createElement('span');
      typeBadge.className = 'char-badge' + (isBuiltIn ? ' builtin' : '');
      typeBadge.textContent = isBuiltIn
        ? tr('files.builtinBadge')
        : tr('files.customBadge');
      badges.append(typeBadge);
      if (isActive) {
        const actBadge = document.createElement('span');
        actBadge.className = 'char-badge active';
        actBadge.textContent = tr('files.activeBadge');
        badges.append(actBadge);
      }
      thumb.append(badges);

      const body = document.createElement('div');
      body.className = 'char-body';
      const title = document.createElement('div');
      title.className = 'char-name';
      title.textContent = item.name;
      const meta = document.createElement('div');
      meta.className = 'char-meta';
      if (isBuiltIn) {
        meta.textContent = tr('files.readonlyNote');
      } else {
        const kb = Math.max(1, Math.round((item.sizeBytes || 0) / 1024));
        const src = item.sourceFile ? `${item.sourceFile} · ` : '';
        meta.textContent = src + tr('files.layers', { n: item.updatedCount || Object.keys(item.partOverrides || {}).length }) + ' · ' + kb + ' KB';
      }

      const actions = document.createElement('div');
      actions.className = 'char-actions';
      const useBtn = document.createElement('button');
      useBtn.className = isActive ? 'on' : 'primary';
      useBtn.textContent = isActive ? tr('files.inUse') : tr('files.useChar');
      useBtn.disabled = isActive;
      useBtn.onclick = async () => {
        try {
          await applyCharacter(item.id);
          if (item.id === activeCharId) showFilesFeedback(tr('files.switched', { name: item.name }));
        } catch (err) {
          showFilesFeedback(explain(err), true);
        }
      };
      actions.append(useBtn);

      const expBtn = document.createElement('button');
      expBtn.textContent = tr('files.exportCharPsd');
      expBtn.onclick = () => exportCharacterPsd(item.id);
      actions.append(expBtn);

      if (!isBuiltIn) {
        const renameBtn = document.createElement('button');
        renameBtn.textContent = tr('files.rename');
        // A browser answers at once. The desktop program asks in the page, which takes a while.
        renameBtn.onclick = async () => {
          const nextName =
            typeof window !== 'undefined' && window.prompt
              ? await window.prompt(tr('files.prompt'), item.name)
              : null;
          if (!nextName || !nextName.trim()) return;
          try {
            await charStore.update(item.id, { name: nextName.trim() });
            customChars = await charStore.list();
            syncActiveCharLabels();
            renderCharacterGrid();
            showFilesFeedback(tr('files.renamed', { name: nextName.trim() }));
          } catch (err) {
            showFilesFeedback(explain(err), true);
          }
        };
        actions.append(renameBtn);

        const updateBtn = document.createElement('button');
        updateBtn.textContent = tr('files.updatePsd');
        updateBtn.onclick = () => {
          pendingUpdateCharId = item.id;
          $('updateCharPsdFile')?.click();
        };
        actions.append(updateBtn);

        const delBtn = document.createElement('button');
        delBtn.className = 'danger';
        delBtn.textContent = tr('files.delete');
        delBtn.onclick = async () => {
          if (
            typeof window !== 'undefined' &&
            window.confirm &&
            !(await window.confirm(tr('files.confirm', { name: item.name })))
          ) {
            return;
          }
          try {
            await charStore.remove(item.id);
            edits.remove(item.id);
            customChars = await charStore.list();
            if (activeCharId === item.id) {
              await applyCharacter(BUILTIN_CHARACTER_ID);
            } else {
              renderCharacterGrid();
            }
            showFilesFeedback(tr('files.deleted', { name: item.name }));
          } catch (err) {
            showFilesFeedback(explain(err), true);
          }
        };
        actions.append(delBtn);
      }

      body.append(title, meta, actions);
      card.append(thumb, body);
      cards.push(card);
    }
    grid.replaceChildren(...cards);
  }

  function setFilesPageOpen(open) {
    if (!open) updateModeStatus();
    if ($('studioView')) $('studioView').hidden = open;
    if ($('filesPage')) $('filesPage').hidden = !open;
    if ($('filesBtn')) $('filesBtn').classList.toggle('on', open);
    if (open) {
      renderCharacterGrid();
    } else {
      invalidate();
    }
  }
  if ($('filesBtn')) {
    $('filesBtn').onclick = () => {
      const isOpen = $('filesPage') && !$('filesPage').hidden;
      setFilesPageOpen(!isOpen);
    };
  }
  if ($('filesBackBtn')) $('filesBackBtn').onclick = () => setFilesPageOpen(false);

  $('backupProject').onclick = () => {
    const name = getActiveCharName();
    const project = projectFile(model, name, state, isAiko() && !isBuiltInCharacter(activeCharId));
    download(new Blob([JSON.stringify(project)], { type: 'application/json' }),
      name.replace(/[\\/:*?"<>|]+/g, '_') + '.mochi.json');
  };
  $('restoreProject').onclick = () => $('projectFile').click();
  $('projectFile').onchange = async (e) => {
    await handleImport(e.target.files?.[0], null, true);
    e.target.value = '';
  };

  let isImporting = false;
  async function handleImport(file, ...how) {
    if (!file || isImporting) return;
    isImporting = true;
    try {
      await importFile(file, ...how);
    } finally {
      isImporting = false;
    }
  }
  async function importFile(file, targetCharId = null, restore = false, settled = undefined) {
    const retry = $('retryImport');
    retry.hidden = true;
    retry.onclick = null;
    let saving = false, payload = null;
    if (/\.xcf$/i.test(file.name)) {
      showFilesFeedback(
        tr('files.xcf'),
        true,
      );
      return;
    }
    if (targetCharId && isBuiltInCharacter(targetCharId)) {
      showFilesFeedback(tr('error.readonly'), true);
      return;
    }
    try {
      const baseDoc = { ...doc, parts: builtInParts };
      const existing = targetCharId ? await charStore.get(targetCharId) : null;
      payload = restore
        ? readProject(baseDoc, await file.text())
        : await readCharacter(file, { doc: baseDoc, makeCanvas, picker, record: existing?.layerParts, settled });
      if (!payload) return;
      const { updates, unmatched, mismatch } = payload;
      const reportImport = (key, name, stored) => [
        tr(key, { name }),
        tr('files.layers', { n: updates.length }),
        unmatched.length && tr('files.skipped', { n: unmatched.length }),
        tr(stored ? 'files.saved' : 'files.temporary'),
        mismatch && tr('files.canvasShape', { ...mismatch, w: doc.w, h: doc.h }),
      ].filter(Boolean).join(' · ');
      if (!updates.length && !payload.isAiko) {
        showFilesFeedback(
          tr('files.unmatched'),
          true,
        );
        return;
      }
      const partOverrides = overridesOf(updates);

      if (targetCharId) {
        const plan = planUpdate(existing, payload);
        const built = await buildCharacterAssets(plan.partOverrides, existing.isAiko);
        // A character that has its own joints keeps having some.
        const joints = measureCharacter(built, payload.isKnown && !existing.joints, makeCanvas);
        const thumbnail = thumbnailOf(built, joints, { ...initialEdits(doc), layerOrder: plan.layerOrder });
        saving = true;
        const updated = await charStore.update(targetCharId, {
          partOverrides: plan.changed,
          removed: plan.removed,
          earlier: earlierWithout(existing, [...Object.keys(plan.changed), ...plan.removed]),
          borrowed: plan.borrowed,
          layerParts: plan.layerParts,
          layerOrder: plan.layerOrder,
          joints,
          sourceFile: file.name,
          updatedCount: Object.keys(plan.partOverrides).length,
          thumbnail,
        });
        saving = false;
        // The PSD now contains the adjusted coordinates. Keep unrelated
        // offsets and all rig settings, but don't apply imported offsets twice.
        // A part supplied for the first time may have been hidden by the import.
        const before = modelFor(doc, storedParts(builtInParts, existing.partOverrides, existing.isAiko), builtInParts, existing.joints),
          after = modelFor(doc, built.parts, builtInParts, joints), stored = edits.load(targetCharId, before);
        const loadedState = { ...stored, groups: refitGroups(stored.groups, before.groups, after.groups) };
        const added = Object.keys(plan.changed).filter(
          (id) => !existing.isAiko && !existing?.partOverrides?.[id] && loadedState.layers[id]?.visible === false,
        );
        const updatedState = withVisibility(loadedState, added, true);
        // An order that somebody has made stays.
        if (hasOwnOrder(updatedState, existing?.layerOrder)) updatedState.layerOrder = plan.layerOrder;
        updatedState.shapes = followPictures(updatedState.shapes, Object.keys(plan.changed), before.parts, after.parts,
          updatedState.layers);
        for (const id of Object.keys(plan.changed)) {
          const patch = updatedState.layers[id];
          if (patch) updatedState.layers[id] = withoutOffset(patch, doc);
        }
        const savedEdits = edits.save(targetCharId, updatedState, persistentStorage);
        customChars = await charStore.list();
        if (activeCharId === targetCharId) {
          await applyCharacter(targetCharId);
        } else {
          renderCharacterGrid();
        }
        showFilesFeedback(
          reportImport('files.updated', updated.name, savedEdits), !savedEdits,
        );
      } else {
        const inputName = ($('newCharName')?.value || '').trim();
        const fallbackName = file.name.replace(/\.psd$/i, '').trim() || tr('files.new');
        const charName = payload.name || inputName || fallbackName;
        const { missing, expected, required } = missingParts(doc, payload.isAiko ? doc.parts.map(({ id }) => id) : Object.keys(partOverrides));
        const hideMissing = missing.length > 0;
        const built = await buildCharacterAssets(partOverrides, payload.isAiko);
        // A backup knows the joints of its character. An older one was made for those of the template.
        const joints = restore ? payload.joints : measureCharacter(built, payload.isKnown, makeCanvas),
          { groups } = modelFor(doc, built.parts, builtInParts, joints), initial = { ...initialEdits(doc), groups };
        const ordered = payload.state ?? (payload.layerOrder && { ...initial, layerOrder: payload.layerOrder });
        const newState = hideMissing ? withVisibility(ordered ?? initial, missing, false) : ordered;
        const thumbnail = thumbnailOf(built, joints, newState);
        saving = true;
        const saved = await charStore.save({
          name: charName,
          sourceFile: file.name,
          updatedCount: updates.length,
          thumbnail,
          partOverrides,
          isAiko: payload.isAiko,
          // She has her own pictures wherever those of the copy are taken away.
          earlier: payload.isAiko ? Object.fromEntries(Object.keys(partOverrides).map((id) => [id, null])) : null,
          hideMissing,
          borrowed: payload.borrowed,
          layerParts: recordFor(payload),
          joints,
          layerOrder: payload.state ? null : payload.layerOrder,
        });
        saving = false;
        // Fresh PSDs have no user edits yet. Only restored backups and layers in an order of their own need
        // a separate settings write in addition to the character record.
        const savedEdits = !ordered || edits.save(saved.id, newState, persistentStorage);
        if (!restore && $('newCharName')) $('newCharName').value = '';
        customChars = await charStore.list();
        await applyCharacter(saved.id);
        if (restore) {
          showFilesFeedback(tr('edit.restored') + ' · ' + saved.name +
            (savedEdits ? '' : ' · ' + tr('edit.session')), !savedEdits);
          return;
        }
        const requiredNames = [...new Set(required.map(
          (id) => partLabel(id.replace(/[RL]$/, ''), resolveLang()),
        ))];
        const stored = persistentStorage && savedEdits;
        showFilesFeedback(
          [
            reportImport('files.imported', saved.name, stored),
            expected.length && tr('files.missingParts', { n: expected.length }),
            requiredNames.length && tr('files.requiredParts', { names: requiredNames.join(', ') }),
          ].filter(Boolean).join(' · '),
          !stored,
        );
      }
    } catch (err) {
      if (saving) {
        retry.onclick = () => handleImport(file, targetCharId, restore, payload?.found);
        retry.hidden = false;
      }
      showFilesFeedback((restore ? tr('edit.restore') : tr('files.importFail')) + ' ・ ' + explain(err), true);
    }
  }

  // The whole character at rest, as a PNG file in Base64. Programs that look at a picture do not all know what is behind a
  // transparent one, so it can have paper there.
  function portrait(height, { isPaper = false, proposal = null } = {}) {
    const shown = lookAt(proposal), { layers, rig, warps, layerOrder, shapes } = shown.state;
    const scale = height / doc.h, canvas = makeCanvas(Math.round(doc.w * scale), height), context = canvas.getContext('2d');
    if (isPaper) {
      context.fillStyle = PAPER;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.scale(scale, scale);
    shown.render(context, { ...neutral }, still, layers, rig, {}, warps, layerOrder, shapes);
    return canvas.toDataURL('image/png').split(',')[1];
  }

  /**
   * Gives the character on the stage other pictures. The one that is built in stays as it is, so there is a copy of her then.
   * @param {(record: object) => object} changeOf see ai-records.js
   * @param {(id: string) => void} onCopy is called before the copy takes her place
   * @returns {Promise<{ name: string, isCopy: boolean, isStored: boolean } | null>} nothing if somebody has chosen another character meanwhile
   */
  async function changePictures(changeOf, onCopy = () => {}) {
    if (isImporting) return null;
    isImporting = true;
    try {
      const id = activeCharId, isCopy = isBuiltInCharacter(id), record = isCopy ? { isAiko: true } : await charStore.get(id),
        patch = changeOf(record), removed = patch.removed ?? [],
        all = Object.fromEntries(Object.entries({ ...record.partOverrides, ...patch.partOverrides }).filter(([part]) => !removed.includes(part))),
        built = await buildCharacterAssets(all, record.isAiko),
        now = { ...state, layers: layersWith(state.layers, model.parts, Object.fromEntries(built.parts.map((part) => [part.id, part]))) },
        thumbnail = thumbnailOf(built, record.joints, now);
      if (id !== activeCharId) return null;
      const saved = isCopy
        ? await charStore.save({ ...record, ...patch, name: tr('ai.copyName', { name: getActiveCharName() }), thumbnail })
        : await charStore.update(id, { ...patch, thumbnail });
      const isStored = edits.save(saved.id, now, persistentStorage) && persistentStorage;
      customChars = await charStore.list();
      if (id !== activeCharId) return null;
      if (isCopy) onCopy(saved.id);
      await applyCharacter(saved.id);
      return activeCharId === saved.id ? { name: saved.name, isCopy, isStored } : null;
    } catch (err) {
      throw Error(explain(err));
    } finally {
      isImporting = false;
    }
  }

  function sampleTimelineMotion({ groups, wind } = state) {
    if (timelinePose) {
      motion = $('enabled').checked
        ? timeline.at(preview, groups, t, wind, looped)
        : still;
    }
  }

  function exportPngSnapshot(fileName) {
    sampleTimelineMotion();
    const canvas = makeCanvas(doc.w, doc.h);
    const context = canvas.getContext('2d');
    if (aligning) {
      const original = $('layerOriginal').checked;
      layerStage.draw(context, original ? {} : state.layers, original ? null : part.value,
        0, false, original ? null : state.layerOrder);
    } else {
      // The springs follow what an AI has proposed, and a file has nothing of that.
      render(context, stagePose(), trial ? still : motion, state.layers, state.rig, {}, state.warps, state.layerOrder, state.shapes);
    }
    canvas.toBlob((blob) => download(blob, fileName));
  }
  $('png').onclick = () => exportPngSnapshot('Mochi.png');
  if ($('exportPngPage')) {
    $('exportPngPage').onclick = () => {
      const safe = getActiveCharName().replace(/[\\/:*?"<>|]+/g, '_') || 'Mochi';
      exportPngSnapshot(`${safe}.png`);
    };
  }
  if ($('exportPsd')) {
    $('exportPsd').onclick = () => exportCharacterPsd(activeCharId);
  }
  if ($('importPsd') && $('psdFile')) {
    $('importPsd').onclick = () => $('psdFile').click();
    $('psdFile').onchange = async (e) => {
      const file = e.target.files?.[0];
      await handleImport(file, null);
      e.target.value = '';
    };
  }
  if ($('updateCharPsdFile')) {
    $('updateCharPsdFile').onchange = async (e) => {
      const file = e.target.files?.[0];
      const targetId = pendingUpdateCharId;
      pendingUpdateCharId = null;
      if (file && targetId) await handleImport(file, targetId);
      e.target.value = '';
    };
  }
  const dropZone = $('psdDropZone');
  if (dropZone?.addEventListener) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList?.add?.('dragover');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList?.remove?.('dragover');
    });
    dropZone.addEventListener('drop', async (e) => {
      e.preventDefault();
      dropZone.classList?.remove?.('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) await handleImport(file, null);
    });
  }
  aikoThumb = renderCharacterThumbnail(render);
  persistentStorage = await charStore.isPersistent();
  try {
    customChars = await charStore.list();
    let savedActive = BUILTIN_CHARACTER_ID;
    try {
      savedActive = localStorage.getItem(ACTIVE_CHAR_KEY) || BUILTIN_CHARACTER_ID;
    } catch {}
    if (
      savedActive &&
      !isBuiltInCharacter(savedActive) &&
      customChars.some((item) => item.id === savedActive)
    ) {
      await applyCharacter(savedActive);
    } else {
      state = edits.load(BUILTIN_CHARACTER_ID);
      history = new EditHistory(state);
      syncActiveCharLabels();
      renderCharacterGrid();
    }
  } catch (err) {
    showFilesFeedback(tr('files.loadFail') + ' · ' + explain(err), true);
  }

  function draw() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(screen.clientWidth * ratio),
      h = Math.round(screen.clientHeight * ratio);
    if (!w || !h) return;
    if (screen.width !== w || screen.height !== h) {
      screen.width = w;
      screen.height = h;
    }
    const top = screen.clientWidth < 640 ? 50 * ratio : 12 * ratio;
    const camera = stageCamera(view, w, h, aligning ? neutral : shownPose(), top, shots);
    lastCamera = { ratio, ...(showsPoints() ? pointEditor.camera(camera, w, h) : camera) };
    const { scale, tx, ty, originX, originY } = lastCamera;
    c.clearRect(0, 0, w, h);
    c.save();
    c.translate(tx, ty);
    c.scale(scale, scale);
    c.translate(-originX, -originY);
    if (aligning) {
      const original = $('layerOriginal').checked;
      layerStage.draw(c, original ? {} : state.layers, original ? null : part.value,
        ratio / scale, $('layerGuides').checked, original ? null : state.layerOrder);
      const bones = shownBones();
      if (bones) drawBones(c, bones, ratio / scale, currentLayer().locked);
      c.restore();
      return;
    }
    const look = shownState(),
      // The buttons for these are only there.
      isEditing = workspaces.name === 'edit';
    const result = (trial?.render ?? render)(
      c,
      shownPose(),
      motion,
      look.layers,
      look.rig,
      {
        bones: isEditing && $('bones').checked,
        pixelRatio: ratio,
        physicsGroup: workspaces.tab === 'physics' && $('physicsBones').checked ? group.value : null,
        contacts: workspaces.tab === 'physics' && $('physicsContacts').checked,
        mesh:
          isEditing && $('mesh').checked &&
          ($('surface').value === 'all' || $('surface').value),
        shape: showsPoints() && $('showWarp').checked ? pointEditor.target : null,
        warp:
          workspaces.tab === 'warp' && warpMode === 'grid' && $('showWarp').checked
            ? {
                id: warpTarget.value,
                hover: warpHover,
                active: warpDrag ? warpDrag.idx : -1,
              }
            : null,
      },
      look.warps,
      look.layerOrder,
      look.shapes,
    );
    lastHead = result.matrices.head;
    if (showsPoints() && $('showWarp').checked) pointEditor.draw(c, result, ratio / scale);
    c.restore();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    framedAt = now;
    const hasMoved = advance(now);
    if (!aligning) return showPose(now, hasMoved);
    if (dirty) draw();
    dirty = false;
  }

  function countFrame(elapsed) {
    // Measure actual intervals, independent of animation clamping and speed.
    if (elapsed > 0) {
      fpsFrames++;
      fpsTimer += elapsed;
    }
    if (fpsTimer < 0.5) return;
    if ($('fpsBadge'))
      $('fpsBadge').textContent = Math.round(fpsFrames / fpsTimer) + ' FPS';
    fpsFrames = 0;
    fpsTimer = 0;
  }

  // Moves the pose by the mode that is on. Returns whether anything moved it.
  function movePose(now, realDt) {
    const dt = realDt * speed;
    if (recorder.isBusy && TRACKING.includes(mode))
      pose = { ...custom.sample(t), wind: manualWind, ...valuesOf(recorder.moved, { ...pose, ...takeHands }) };
    if (mode === 'idle') {
      pose = idler.step(pose, dt, idleTime, state.idle, state.keyframes, speech.isBusy || chat.isBusy);
    } else if (mode === 'play') {
      t += dt;
      if (t >= preview.duration) {
        t %= preview.duration;
        looped = true;
      }
      pose = preview.sample(t);
    } else if (mode === 'mouse') {
      const mx = mouseIn ? mouseX : 0;
      const my = mouseIn ? mouseY : 0;
      const lerp = Math.min(1, dt * 8);
      pose.yaw += (mx * 26 - pose.yaw) * lerp;
      pose.pitch += (-my * 22 - pose.pitch) * lerp;
      pose.roll += (mx * 8 - pose.roll) * lerp;
      pose.gaze += (mx - pose.gaze) * Math.min(1, dt * 12);
      pose.gazeY += (-my - (pose.gazeY ?? 0)) * Math.min(1, dt * 12);
      pose.breath = (Math.sin(idleTime * 2) + 1) * 0.5;
    } else if (mode === 'camera') {
      updateCameraTracking(now);
      const tSec = now * 0.001,
        target = { ...camTarget, ...bodyCam.pose, ...(followsHands() && handCam.follow(bodyCam.pose, paintedArms())) };
      // Arms that nobody watches hang down, unless they play along with a take.
      const own = recorder.isBusy ? recorder.moved : smoothed;
      for (const key of smoothed) {
        // `cut` is enough to get from there to what the camera sees.
        if (!own.includes(key)) smoother.reset([key]);
        else pose[key] = smoother.follow(key, target[key], tSec, camOpts.smooth);
      }
      const held = recorder.isBusy ? takeHands : ownHands;
      for (const key of untracked) {
        if (recorder.isBusy && !own.includes(key)) continue;
        pose[key] = held[key] || (picked.includes(key) ? target : pose)[key];
      }
      pose.happyEye = camTarget.happyEye;
      pose.breath = camIdleActive
        ? idlePose(tSec, state.idle, state.keyframes).breath
        : (Math.sin(now * 0.002) + 1) * 0.5;
    }
    const isListening = microphone.state === 'open';
    if (isListening) followVoice();
    return isListening || !['manual', 'paused'].includes(mode);
  }

  // The microphone moves the mouth. A camera or a timeline gets it back as soon as nobody speaks.
  function followVoice() {
    const { voice, loud, ...mouth } = microphone.listen(camOpts.micSens),
      isHeld = mode === 'paused' && showsPoints() && pointEditor.isPosing,
      share = isHeld ? 0 : ['camera', 'play'].includes(mode) ? voice : 1;
    for (const [key, value] of Object.entries(mouth)) pose[key] = (pose[key] ?? 0) * (1 - share) + value * share;
    $('micToggle')?.style?.setProperty('--mic-lvl', Math.round(loud * 100) + '%');
    invalidate();
  }

  // The preview is only for the streamer. In low load it follows now and then,
  // and what it leaves out is made up for by the next picture.
  function showPose(now, hasMoved) {
    if (live?.isLow && now - shownAt < LOW_PREVIEW_GAP) return;
    shownAt = now;
    const passed = skipped;
    skipped = 0;
    countFrame(passed);
    if (hasMoved) syncPose();
    if (mode !== 'paused') {
      if (!timelinePose) {
        // A suspended tab must reset springs even during slow playback.
        const physicsDt = passed > 0.25 ? passed : passed * speed;
        motion = $('enabled').checked
          ? dyn.step(shownPose(), shownState().groups, physicsDt, true, shownState().wind)
          : still;
      }
      invalidate();
    }
    if (overlaid) invalidate();
    if (!dirty) return;
    sampleTimelineMotion(shownState());
    draw();
    dirty = false;
  }

  // Moves the pose on and tells the outputs, with or without a picture of it
  // here. Returns whether the sliders have to follow.
  function advance(now) {
    const elapsed = last === null ? 0 : Math.max(0, now - last) / 1000;
    idleTime = idleTime === null ? now * 0.001 : idleTime + elapsed * speed;
    last = last === null ? now : Math.max(last, now);
    if (aligning && !live?.isActive) return false;
    if (!aligning) skipped += elapsed;
    const realDt = Math.min(elapsed, 0.1),
      { hasBody, hasArms } = recorder;
    recorder.advance(realDt);
    if (recorder.isBusy) {
      t = recorder.seconds;
      // The arms of the timeline and those of the camera take turns.
      if (recorder.hasBody !== hasBody || recorder.hasArms !== hasArms) cut();
    }
    const hasMoved = movePose(now, realDt);
    const isTaken = !!(performer.expressionName ?? performer.actionName),
      base = speech.step(realDt, needsBlinks() ? withBlinks() : pose, { mode, isTaken });
    const covered = performer.step(realDt, base);
    const shown = performer.active ? covered : base;
    // One more picture without the overlay follows its last one.
    if (overlaid && shown === pose) invalidate();
    overlaid = shown === pose ? null : shown;
    recorder.add(stagePose());
    live?.follow();
    // The outputs run the overlays themselves.
    live?.pose(base, now);
    return hasMoved;
  }

  // The mouse has no eyelids. Blinks lie over its pose, so that the slider for
  // them stays still, and those of a timeline count more.
  const needsBlinks = () => mode === 'mouse' && !(recorder.isBusy && state.keyframes?.blink?.length);
  const withBlinks = () => ({
    ...pose,
    blink: Math.max(pose.blink, blinkAt(recorder.isRunning ? recorder.seconds : idleTime)),
  });

  function applyLanguage() {
    document.documentElement?.setAttribute?.('lang', resolveLang());
    if (document.querySelectorAll) {
      for (const el of document.querySelectorAll('[data-i18n]'))
        el.textContent = tr(el.getAttribute('data-i18n'));
      for (const el of document.querySelectorAll('[data-i18n-title]'))
        el.title = tr(el.getAttribute('data-i18n-title'));
      for (const el of document.querySelectorAll('[data-i18n-aria]'))
        el.setAttribute('aria-label', tr(el.getAttribute('data-i18n-aria')));
      for (const el of document.querySelectorAll('[data-i18n-placeholder]'))
        el.placeholder = tr(el.getAttribute('data-i18n-placeholder'));
    }
    editor.refresh();
    recorder.translate();
    for (const [key, set] of sliders) set.label(tr('ctrl.' + key));
    params.forEach((set, i) => set.label(tr('phys.p' + i)));
    windSliders.forEach((set, i) => set.label(tr('wind.' + windKeys[i])));
    offsetX.label(tr('layer.offsetX'));
    offsetY.label(tr('layer.offsetY'));
    layerScale.label(tr('layer.scale'));
    layerRotation.label(tr('layer.rotation'));
    layerPivotX.label(tr('layer.pivotX'));
    layerPivotY.label(tr('layer.pivotY'));
    layerOpacity.label(tr('layer.opacity'));
    for (const [key, set] of rigSliders) set.label(tr('rig.' + key));
    for (const opt of part.options ?? part.children)
      opt.textContent = labelFor(opt.value) + ' · ' + opt.value;
    if (group.options) {
      for (const opt of group.options) opt.textContent = tr('group.' + opt.value);
    }
    if (warpTarget.options) {
      for (const opt of warpTarget.options) opt.textContent = tr('warp.' + opt.value);
    }
    pointEditor.syncTargets();
    for (const opt of $('idleStyle').children) opt.textContent = tr('idle.' + opt.value);
    if ($('langSelect')) $('langSelect').value = uiPrefs.lang;
    syncCamPrivacy();
    syncMicUI();
    syncRig();
    syncLayer();
    syncHistory();
    syncPose();
    updateModeStatus();
    renderCharacterGrid();
    faces.sync();
    speech.translate();
    chat.translate();
    live?.translate();
    ai.translate();
  }
  if ($('langSelect')) {
    $('langSelect').onchange = () => {
      const next = $('langSelect').value;
      if (next !== 'auto' && !Object.hasOwn(DICT, next)) return;
      uiPrefs.lang = next;
      $('filesFeedback').textContent = '';
      applyLanguage();
      saveUiPrefs();
    };
  }

  if (typeof window !== 'undefined') {
    window.addEventListener?.('languagechange', () => {
      if (uiPrefs.lang === 'auto') applyLanguage();
    });
  }
  applyAppearance();
  changeMode('idle');
  syncTopQuickToggles();
  syncGroup();
  applyLanguage();
  new ResizeObserver(invalidate).observe(screen);
  workspaces.resume();
  requestAnimationFrame(frame);
}

main().catch((err) => {
  $('status').textContent = DICT.ja['status.loadFail'] + (DICT.ja[err.message] ?? err.message);
  console.error(err);
});
