import { controls, sampleTracks, duration, hasKeys } from './keyframes.js';
import { createTimelineEditor } from './timeline-editor.js';
import { MOVED, createRecorder } from './recorder.js';
import { windPresets } from './wind.js';
import { partLabel } from './part-labels.js';
import { createEditStore, EditHistory, initialEdits, missingParts, settingsFile, projectFile, readProject, withVisibility } from './edit-state.js';
import { compactLayer, createLayerStage, dragOffset, moveLayerOrder, offsetOf, resolveLayerOrder } from './layer-stage.js';
import { liftPose } from './chin.js';
import { PreviewMotion } from './preview-motion.js';
import { sweepDuration, sweepYaw } from './turns.js';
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
import { stageCamera } from './camera.js';
import { createAssetBuilder } from './character-assets.js';
import { startOutput } from './output.js';
import { createLivePanel } from './live-panel.js';
import { Performer } from './performer.js';
import { createTicker } from './ticker.js';
import { exportPsdBuffer, importPsdLayers } from './psd.js';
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
// Faces that the calibration takes, with the model and without a network.
const CALIBRATION = { ready: 10, fallback: 12 };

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

function range(container, label, min, max, step, onChange) {
  const row = document.createElement('label'),
    labelEl = document.createElement('span'),
    input = document.createElement('input'),
    out = document.createElement(container === 'offsets' ? 'input' : 'output');
  if (container === 'offsets') {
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
    if (container === 'offsets') out.value = input.value;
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
    if (container === 'offsets') out.title = text;
  };
  set.disabled = (flag) => {
    input.disabled = !!flag;
    if (container === 'offsets') out.disabled = !!flag;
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
  let render = createRenderer(doc, textures, makeCanvas);
  const layerStage = createLayerStage(doc, textures, makeCanvas);
  const edits = createEditStore(doc);
  const dyn = new Dynamics();
  const timeline = new PreviewMotion();
  const still = dyn.positions();
  const ownFaces = () => state.expressions ?? [];
  // Live expressions and actions lie over the pose without changing it.
  const performer = new Performer({ own: ownFaces });
  const idler = createIdler();
  let overlaid = null;
  // The face that was put on the sliders.
  let handFace = null;
  const stagePose = () => overlaid ?? pose;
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
    activeTab = 'pose',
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
  const resolveLang = () => {
    if (uiPrefs.lang && uiPrefs.lang !== 'auto' && DICT[uiPrefs.lang]) return uiPrefs.lang;
    const list = typeof navigator !== 'undefined'
      ? (navigator.languages?.length ? navigator.languages : [navigator.language])
      : [];
    for (const raw of list) {
      const tag = String(raw || '').toLowerCase();
      if (!tag) continue;
      if (tag.startsWith('ja')) return 'ja';
      if (tag.startsWith('zh')) {
        if (tag.includes('hant')) return 'zh-TW';
        return /hans|cn|sg/.test(tag) ? 'zh-CN' : 'zh-TW';
      }
      if (tag.startsWith('en')) return 'en';
    }
    return 'ja';
  };
  const tr = (key, values) => {
    const message = DICT[resolveLang()]?.[key] ?? DICT.ja[key] ?? key;
    return values ? message.replace(/\{(\w+)\}/g, (_, name) => values[name]) : message;
  };
  const explain = (err) => Object.hasOwn(DICT.ja, err.message) ? tr(err.message) : err.message;
  const labelFor = (id) => partLabel(id, resolveLang());

  function download(blob, name) {
    if (!blob) {
      $('status').textContent = tr('status.noFile');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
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
    tr, read: () => state.keyframes,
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
    turnOn: (source) => (source === 'camera' ? startCamera() : changeMode(source)),
    isReady: (source) => mode === source && (source !== 'camera' || isCalibrated()),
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
  // A source that is on already stays on after the take, with the face it had.
  function prepareTake(source) {
    const isOn = mode === source,
      before = { ...pose };
    const rewind = () => (isOn ? showTimeline : seekCustom)(0);
    rewind();
    return () => {
      if (isOn && source === 'mouse') pose = { ...before, ...movedByMouse() };
      rewind();
    };
  }
  // Follow keyframes that changed outside the timeline without changing the
  // mode. Undoing a layer move must not stop the camera or the alignment view.
  function syncTimeline(seconds = t) {
    if (preview !== custom && preview !== standIn) return;
    if (auditioning) return seekCustom(seconds);
    // Play would run an empty clip from the other tabs.
    const clip = activeTab === 'animation' || hasKeys(state.keyframes) ? custom : standIn;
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

  const sliders = controls.map(([key, min, max]) => [
    key,
    range('poses', tr('ctrl.' + key), min, max, max > 2 ? 1 : 0.01, (v, gesture) => {
      changeMode('manual');
      if (key === 'wind' && state.wind) {
        setWind({ ...state.wind, strength: v }, gesture);
        return;
      }
      pose[key] = v;
      if (key === 'wind') manualWind = v;
      if (key === 'round' && v > 0 && pose.open < 0.1) pose.open = 0.6;
      syncPose();
    }),
  ]);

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
    if (activeTab === 'animation') {
      $('keyReturn').hidden = preview === custom;
      $('keyEditor').hidden = preview !== custom;
      if (preview === custom) editor.sync(t, pose);
    }
    for (const [key, set] of sliders)
      set(key === 'wind' && state.wind ? state.wind.strength : pose[key]);
    if (mode === 'manual') faces.follow();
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
    for (const p of [...resolveLayerOrder(doc, order)].reverse()) {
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
  const groupedParts = buildGroupedParts();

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
      groupedParts.length +
      tr('status.parts');
  }

  const movedByMouse = () => Object.fromEntries(MOVED.mouse.map((key) => [key, pose[key]]));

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
    setAuditioning(false);
    if (aligning) setAlignment(false);
    if (isFresh) startByHand();
    else if (value !== 'manual') handFace = null;
    // An overlay would hide what is chosen by hand.
    const isUncovered = !OVERLAID.includes(value) && performer.covers;
    // The pose comes from somewhere else now. Nobody should see it jump there,
    // and what moves from the overlay into the pose must not count twice.
    if (isFresh || isUncovered || (TRACKING.includes(value) && value !== mode)) {
      performer.cut();
      live?.cut();
    }
    if (isUncovered) live?.perform({ type: 'stop' });
    if (value !== 'camera' && (camOpening || camStream)) stopCamera();
    if (value === 'play') timelinePose = true;
    if (value !== 'play' && value !== 'paused') {
      if (timelinePose) {
        dyn.reset();
        motion = still;
      }
      timelinePose = false;
      // The mouse leaves the face alone, so half a blink would stay for good.
      if (value === 'mouse' && ['idle', 'play'].includes(mode)) pose = { ...neutral, ...movedByMouse() };
      pose.wind = value === 'idle' ? 0 : manualWind;
    }
    if (value === 'idle') idler.cut();
    mode = value;
    if (TRACKING.includes(value)) recorder.choose(value);
    updateModeStatus();
    syncModeBar();
    syncIdle();
    showFace();
    if (isFresh) syncPose();
    invalidate();
  }

  function jump(seconds, play) {
    t = seconds;
    looped = false;
    pose = preview.sample(t);
    // Coalesce rapid seek events. The next draw or export samples the last one.
    timelinePose = true;
    changeMode(play ? 'play' : 'paused');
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
      invalidate();
    };
  for (const btn of $('tabs').children)
    btn.onclick = () => {
      recorder.stop();
      activeTab = btn.dataset.tab;
      setAuditioning(false);
      setAlignment(activeTab === 'layer');
      for (const b of $('tabs').children) {
        b.classList.toggle('on', b === btn);
        $(b.dataset.tab).hidden = b !== btn;
      }
      // The tracking goes on until something on the timeline is used. A take can
      // start right away then, with the calibration that is already there.
      if (activeTab === 'animation')
        (TRACKING.includes(mode) ? showTimeline : seekCustom)(preview === custom ? t : 0);
      else syncTimeline();
      if (activeTab === 'warp' && view !== 2 && view !== 3)
        $('views').children[2].onclick();
      invalidate();
    };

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
  if ($('toggleLeft')) {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const narrow = window.matchMedia('(max-width: 900px)');
      const syncPanel = () => {
        const lp = $('leftPanel');
        lp.classList.remove('mobile-open');
        $('toggleLeft').classList.toggle('on', !narrow.matches && !lp.classList.contains('collapsed'));
      };
      narrow.addEventListener?.('change', syncPanel);
      syncPanel();
    }
    $('toggleLeft').onclick = () => {
      const lp = $('leftPanel');
      if (!lp) return;
      const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 900px)').matches;
      const open = narrow
        ? lp.classList.toggle('mobile-open')
        : !lp.classList.toggle('collapsed');
      $('toggleLeft').classList.toggle('on', open);
      invalidate();
    };
  }
  if ($('toggleRight')) {
    $('toggleRight').onclick = () => {
      const rp = $('rightPanel');
      if (!rp) return;
      const collapsed = rp.classList.toggle('collapsed');
      $('toggleRight').classList.toggle('on', !collapsed);
      invalidate();
    };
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
        if ($('settingsModal') && !$('settingsModal').hidden) setSettingsOpen(false);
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

  class OneEuroFilter {
    constructor(minCutoff = 1.5, beta = 0.1, dCutoff = 1.0) {
      this.minCutoff = minCutoff;
      this.beta = beta;
      this.dCutoff = dCutoff;
      this.reset();
    }
    reset() {
      this.x = null;
      this.dx = 0;
      this.t = null;
    }
    alpha(cutoff, dt) {
      const tau = 1 / (2 * Math.PI * cutoff);
      return 1 / (1 + tau / dt);
    }
    filter(v, tSec) {
      if (this.x === null || this.t === null) {
        this.x = v;
        this.dx = 0;
        this.t = tSec;
        return v;
      }
      const dt = Math.max(1 / 240, Math.min(0.15, tSec - this.t));
      this.t = tSec;
      const ad = this.alpha(this.dCutoff, dt);
      const rawDx = (v - this.x) / dt;
      this.dx = ad * rawDx + (1 - ad) * this.dx;
      const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
      const a = this.alpha(cutoff, dt);
      this.x = a * v + (1 - a) * this.x;
      return this.x;
    }
  }
  const camFilters = {
    yaw: new OneEuroFilter(1.3, 0.07),
    pitch: new OneEuroFilter(1.3, 0.07),
    roll: new OneEuroFilter(1.2, 0.06),
    bodyX: new OneEuroFilter(1.1, 0.08),
    bodyY: new OneEuroFilter(1.1, 0.08),
    bodyZ: new OneEuroFilter(0.9, 0.06),
    gaze: new OneEuroFilter(1.8, 0.14),
    gazeY: new OneEuroFilter(1.8, 0.14),
    blink: new OneEuroFilter(2.8, 0.28),
    wink: new OneEuroFilter(2.8, 0.28),
    winkL: new OneEuroFilter(2.8, 0.28),
    eyeWide: new OneEuroFilter(2.2, 0.18),
    open: new OneEuroFilter(2.2, 0.22),
    round: new OneEuroFilter(1.8, 0.15),
    mouthForm: new OneEuroFilter(1.6, 0.14),
    mouthW: new OneEuroFilter(1.6, 0.14),
    mouthX: new OneEuroFilter(1.8, 0.15),
    cheekPuff: new OneEuroFilter(1.6, 0.14),
    brow: new OneEuroFilter(1.5, 0.12),
    browR: new OneEuroFilter(1.6, 0.14),
    browL: new OneEuroFilter(1.6, 0.14),
    blush: new OneEuroFilter(0.7, 0.03),
  };
  let camStream = null;
  let camOpening = null;
  let camLastSample = 0;
  let camLastFaceSeen = 0;
  let camIdleActive = false;
  let mpLandmarker = null;
  let mpState = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
  const camWork = makeCanvas(80, 60);
  const camCtx = camWork.getContext('2d', { willReadFrequently: true });
  let camCalib = {
    count: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    posX: 0,
    posY: 0,
    posZ: 0,
    browDistL: 0,
    browDistR: 0,
    irisX: 0.5,
    irisY: 0,
    bsGazeX: 0,
    bsGazeY: 0,
    mar: 0.04,
    mouthRatio: 0.36,
    lipCurve: 0,
    x: 40,
    y: 30,
    eyeLDark: 0.25,
    eyeRDark: 0.25,
    pupilX: 0,
    pupilY: 0,
    mouthDark: 0.2,
    mouthOffX: 0,
    frownDark: 0.1,
  };
  let camMouthOpen = false;
  const camTarget = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    bodyX: 0,
    bodyY: 0,
    bodyZ: 0,
    gaze: 0,
    gazeY: 0,
    blink: 0,
    wink: 0,
    winkL: 0,
    eyeWide: 0,
    open: 0,
    round: 0,
    mouthForm: 0,
    mouthW: 0,
    mouthX: 0,
    cheekPuff: 0,
    brow: 0,
    browR: 0,
    browL: 0,
    blush: 0,
    happyEye: 0,
  };

  // MediaPipe FaceLandmarker contour indices for clean overlay drawing.
  const MP_FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const MP_EYE_L = [33, 160, 158, 133, 153, 144];
  const MP_EYE_R = [362, 385, 387, 263, 373, 380];
  const MP_BROW_L = [70, 63, 105, 66, 107];
  const MP_BROW_R = [336, 296, 334, 293, 300];
  const MP_LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
  const MP_INNER_LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
  // Degrees off the camera at which the far eye begins to follow the near one, and at which it does nothing else.
  const FAR_EYE_FADES = 15;
  const FAR_EYE_GONE = 25;

  const camOpts = {
    privacy: true,
    mic: false,
    zoom: true,
    move: true,
    expr: true,
    blush: true,
    idle: true,
    smooth: true,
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
  function saveCamOpts() {
    try {
      localStorage.setItem('mochi-cam-opts-v1', JSON.stringify(camOpts));
    } catch {}
  }

  function applyCamIdle(now) {
    if (!camLastFaceSeen) camLastFaceSeen = now;
    if (!camOpts.idle || now - camLastFaceSeen < 1500) {
      if ($('camLabel')) $('camLabel').textContent = tr('cam.searching');
      return;
    }
    camIdleActive = true;
    if ($('camLabel')) $('camLabel').textContent = tr('cam.lostIdle');
    const p = idlePose(now * 0.001, state.idle, state.keyframes);
    for (const k of Object.keys(camTarget)) {
      camTarget[k] = p[k] ?? 0;
    }
  }

  function isCalibrated() {
    return camCalib.count >= CALIBRATION[mpState];
  }
  function resetCamCalibration() {
    camMouthOpen = false;
    camIdleActive = false;
    camLastFaceSeen = performance.now();
    for (const f of Object.values(camFilters)) f.reset();
    camCalib = {
      count: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      posX: 0,
      posY: 0,
      posZ: 0,
      browDistL: 0,
      browDistR: 0,
      irisX: 0,
      irisY: 0,
      bsGazeX: 0,
      bsGazeY: 0,
      mar: 0,
      mouthRatio: 0,
      lipCurve: 0,
      x: 0,
      y: 0,
      eyeLDark: 0,
      eyeRDark: 0,
      pupilX: 0,
      pupilY: 0,
      mouthDark: 0,
      mouthOffX: 0,
      frownDark: 0,
    };
    if ($('camLabel')) $('camLabel').textContent = tr('cam.calibing');
  }

  async function loadMediaPipe() {
    if (mpState === 'ready' || mpState === 'loading') return;
    mpState = 'loading';
    if ($('camLabel')) $('camLabel').textContent = tr('cam.loading');
    try {
      const vision = await Promise.race([
        import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 7000)),
      ]);
      const fileset = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
      );
      mpLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      mpState = 'ready';
      resetCamCalibration();
    } catch {
      mpState = 'fallback';
      if ($('camLabel')) $('camLabel').textContent = tr('cam.offline');
    }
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
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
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
      resetCamCalibration();
      if ($('camBox')) $('camBox').hidden = false;
      changeMode('camera');
      loadMediaPipe();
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

  function drawTag(octx, text, x, y, color) {
    octx.font = 'bold 10px -apple-system, sans-serif';
    const w = octx.measureText(text).width + 6;
    const tx = clamp(x, 2, octx.canvas.width - w - 2);
    const ty = clamp(y, 12, octx.canvas.height - 2);
    octx.fillStyle = 'rgba(15, 11, 22, 0.78)';
    octx.fillRect(tx, ty - 11, w, 13);
    octx.fillStyle = color;
    octx.fillText(text, tx + 3, ty - 1);
  }

  function drawPoly(octx, pts, color, lw = 1.6, close = true) {
    if (!pts.length) return;
    octx.beginPath();
    octx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) octx.lineTo(pts[i][0], pts[i][1]);
    if (close) octx.closePath();
    octx.strokeStyle = color;
    octx.lineWidth = lw;
    octx.stroke();
  }

  function analyzeFallbackFrame(video) {
    const W = 80, H = 60;
    camCtx.save();
    camCtx.translate(W, 0);
    camCtx.scale(-1, 1);
    camCtx.drawImage(video, 0, 0, W, H);
    camCtx.restore();
    const { data } = camCtx.getImageData(0, 0, W, H);
    const mask = new Uint8Array(W * H);
    for (let y = 4; y < H - 4; y++) {
      for (let x = 6; x < W - 6; x++) {
        const idx = y * W + x;
        const i = idx * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const Y = 0.299 * r + 0.587 * g + 0.114 * b;
        const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        if (Y > 52 && Cb >= 76 && Cb <= 128 && Cr >= 132 && Cr <= 176) mask[idx] = 1;
      }
    }
    // Keep only the largest central connected skin region to reject background.
    const seen = new Uint8Array(W * H);
    let best = null;
    const queue = new Int32Array(W * H);
    for (let y = 6; y < H - 6; y++) {
      for (let x = 8; x < W - 8; x++) {
        const start = y * W + x;
        if (!mask[start] || seen[start]) continue;
        let head = 0, tail = 0;
        queue[tail++] = start;
        seen[start] = 1;
        let count = 0, sx = 0, sy = 0;
        let minX = W, maxX = 0, minY = H, maxY = 0;
        while (head < tail) {
          const cur = queue[head++];
          const cx0 = cur % W, cy0 = (cur / W) | 0;
          count++; sx += cx0; sy += cy0;
          if (cx0 < minX) minX = cx0; if (cx0 > maxX) maxX = cx0;
          if (cy0 < minY) minY = cy0; if (cy0 > maxY) maxY = cy0;
          for (const d of [-1, 1, -W, W]) {
            const nb = cur + d;
            if (nb >= 0 && nb < W * H && mask[nb] && !seen[nb]) {
              seen[nb] = 1;
              queue[tail++] = nb;
            }
          }
        }
        if (count < 35) continue;
        const bx = sx / count, by = sy / count;
        const centerBonus = Math.exp(-(((bx - W / 2) / 26) ** 2 + ((by - H / 2) / 22) ** 2));
        const score = count * (0.4 + 0.6 * centerBonus);
        if (!best || score > best.score)
          best = { score, cx: bx, cy: by, minX, maxX, minY, maxY };
      }
    }
    if (!best) return null;
    const bw = clamp(best.maxX - best.minX, 14, 52);
    const bh = clamp(best.maxY - best.minY, 16, 48);
    const cx = best.cx, cy = best.cy;
    // Estimate average skin brightness inside the face box for adaptive thresholding.
    let skinLumSum = 0, skinLumN = 0;
    for (let y = best.minY; y <= best.maxY; y++) {
      for (let x = best.minX; x <= best.maxX; x++) {
        const idx = y * W + x;
        if (!mask[idx]) continue;
        const i = idx * 4;
        skinLumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        skinLumN++;
      }
    }
    const faceLum = skinLumN ? skinLumSum / skinLumN : 145;
    // Locate eyes & mouth inside the face box using adaptive contrast vs skin brightness.
    const findFeature = (x0, x1, y0, y1, darkRatio) => {
      let wSum = 0, sx = 0, sy = 0, darkN = 0, total = 0;
      let minDX = W, maxDX = 0, minDY = H, maxDY = 0;
      const thresh = faceLum * darkRatio;
      const ax = Math.max(2, Math.floor(x0)), bx = Math.min(W - 2, Math.ceil(x1));
      const ay = Math.max(2, Math.floor(y0)), by = Math.min(H - 2, Math.ceil(y1));
      for (let y = ay; y <= by; y++) {
        for (let x = ax; x <= bx; x++) {
          const i = (y * W + x) * 4;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          total++;
          const diff = faceLum - lum;
          if (lum < thresh) {
            darkN++;
            if (x < minDX) minDX = x; if (x > maxDX) maxDX = x;
            if (y < minDY) minDY = y; if (y > maxDY) maxDY = y;
          }
          if (diff > 12) { wSum += diff; sx += x * diff; sy += y * diff; }
        }
      }
      return {
        x: wSum ? sx / wSum : (x0 + x1) * 0.5,
        y: wSum ? sy / wSum : (y0 + y1) * 0.5,
        dark: total ? darkN / total : 0.15,
        contrast: total ? wSum / (total * Math.max(40, faceLum)) : 0,
        aspect: maxDX > minDX ? (maxDY - minDY + 1) / (maxDX - minDX + 1) : 0.3,
      };
    };
    const eyeL = findFeature(cx - bw * 0.36, cx - bw * 0.06, cy - bh * 0.26, cy + bh * 0.02, 0.78);
    const eyeR = findFeature(cx + bw * 0.06, cx + bw * 0.36, cy - bh * 0.26, cy + bh * 0.02, 0.78);
    const frown = findFeature(cx - bw * 0.15, cx + bw * 0.15, cy - bh * 0.32, cy - bh * 0.10, 0.80);
    const mouth = findFeature(cx - bw * 0.22, cx + bw * 0.22, cy + bh * 0.14, cy + bh * 0.42, 0.74);
    const roll = clamp(Math.atan2(eyeR.y - eyeL.y, Math.max(4, eyeR.x - eyeL.x)) * (180 / Math.PI) * 0.75, -12, 12);
    const pOffLX = (eyeL.x - (cx - bw * 0.21)) / Math.max(3, bw * 0.15);
    const pOffRX = (eyeR.x - (cx + bw * 0.21)) / Math.max(3, bw * 0.15);
    const pOffLY = (eyeL.y - (cy - bh * 0.12)) / Math.max(3, bh * 0.14);
    const pOffRY = (eyeR.y - (cy - bh * 0.12)) / Math.max(3, bh * 0.14);
    return {
      cx, cy, bw, bh, eyeL, eyeR, mouth, roll,
      eyeLDark: eyeL.contrast,
      eyeRDark: eyeR.contrast,
      pupilX: (pOffLX + pOffRX) * 0.5,
      pupilY: (pOffLY + pOffRY) * 0.5,
      frownDark: frown.dark + frown.contrast * 0.7,
      mouthDark: mouth.dark + mouth.contrast * 0.6,
      mouthAspect: mouth.aspect,
    };
  }

  function drawMeterBars(octx, shutL, shutR, openVal, angryVal) {
    const H = octx.canvas.height;
    const drawBar = (x, label, val, color) => {
      octx.fillStyle = 'rgba(15, 11, 22, 0.74)';
      octx.fillRect(x, H - 18, 74, 14);
      octx.fillStyle = color;
      octx.font = 'bold 9px -apple-system, sans-serif';
      octx.fillText(label, x + 3, H - 8);
      octx.fillStyle = 'rgba(255,255,255,0.18)';
      octx.fillRect(x + 25, H - 13, 45, 5);
      octx.fillStyle = color;
      octx.fillRect(x + 25, H - 13, 45 * clamp(val, 0, 1), 5);
    };
    drawBar(4, tr('cam.meterEyeL'), shutL, '#f4b860');
    drawBar(82, tr('cam.meterEyeR'), shutR, '#fbbf24');
    drawBar(160, tr('cam.meterMouth'), openVal, '#ff6b9d');
    drawBar(238, tr('cam.meterAngry'), angryVal, '#f97316');
  }

  function updateCameraTracking(now) {
    const video = $('camVideo');
    if (!camStream || !video || video.readyState < 2) return;
    if (now - camLastSample < 33) return;
    camLastSample = now;
    const ov = $('camOverlay');
    const octx = ov?.getContext('2d');
    if (octx) octx.clearRect(0, 0, ov.width, ov.height);

    // Engine A: MediaPipe 468-point FaceLandmarker (high accuracy)
    if (mpState === 'ready' && mpLandmarker) {
      let result;
      try {
        result = mpLandmarker.detectForVideo(video, now);
      } catch {
        mpState = 'fallback';
      }
      const lm = result?.faceLandmarks?.[0];
      if (!lm) {
        applyCamIdle(now);
        return;
      }
      camLastFaceSeen = now;
      if (camIdleActive) {
        camIdleActive = false;
        if (camCalib.count >= CALIBRATION.ready && $('camLabel')) $('camLabel').textContent = tr('cam.aiReady');
      }
      const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
      const faceH = Math.max(0.05, dist(10, 152));
      const mat = result.facialTransformationMatrixes?.[0]?.data;
      let rawYaw = 0, rawPitch = 0, rawRoll = 0;
      let rawPosX = 0, rawPosY = 0, rawPosZ = 0;
      if (mat && mat.length >= 16) {
        rawYaw = Math.atan2(mat[8], mat[10]) * (180 / Math.PI);
        rawPitch = Math.asin(clamp(mat[9], -1, 1)) * (180 / Math.PI);
        rawRoll = Math.atan2(-mat[1], mat[5]) * (180 / Math.PI);
        rawPosX = mat[12];
        rawPosY = mat[13];
        rawPosZ = mat[14];
      } else {
        const nose = lm[1], leftC = lm[234], rightC = lm[454];
        rawYaw = (((nose.x - leftC.x) / Math.max(0.05, rightC.x - leftC.x) - 0.5) * 75);
        rawPitch = ((0.5 - nose.y) * 55);
        rawRoll = Math.atan2(lm[263].y - lm[33].y, lm[263].x - lm[33].x) * (180 / Math.PI);
        rawPosX = (nose.x - 0.5) * 40;
        rawPosY = (0.5 - nose.y) * 30;
        rawPosZ = (faceH - 0.35) * 60;
      }
      const bs = Object.fromEntries(
        (result.faceBlendshapes?.[0]?.categories || []).map((c) => [c.categoryName, c.score]),
      );
      // MediaPipe raw-image coordinates: 33/133 = image-left (user's right eye -> screen right -> Mochi eyeL/winkL);
      // 362/263 = image-right (user's left eye -> screen left -> Mochi eyeR/wink).
      // Blendshapes go by the user as well, so eyeBlinkLeft and browDownLeft belong to 362/263.
      const earImgL = dist(159, 145) / Math.max(0.01, dist(33, 133));
      const earImgR = dist(386, 374) / Math.max(0.01, dist(362, 263));
      const geoShutScreenR = clamp((0.23 - earImgL) / 0.11, 0, 1);
      const geoShutScreenL = clamp((0.23 - earImgR) / 0.11, 0, 1);
      const browDistImgL = dist(107, 133) / faceH;
      const browDistImgR = dist(336, 362) / faceH;
      let irisX = 0.5, irisY = 0;
      if (lm[468] && lm[473]) {
        const wR = Math.max(0.005, lm[133].x - lm[33].x);
        const wL = Math.max(0.005, lm[263].x - lm[362].x);
        const rxR = (lm[468].x - lm[33].x) / wR;
        const rxL = (lm[473].x - lm[362].x) / wL;
        // Measure vertical iris offset against fixed eye-corner midlines (avoids upper-eyelid inversion).
        const midYR = (lm[33].y + lm[133].y) * 0.5;
        const midYL = (lm[362].y + lm[263].y) * 0.5;
        const ryR = (midYR - lm[468].y) / wR;
        const ryL = (midYL - lm[473].y) / wL;
        irisX = (rxR + rxL) * 0.5;
        irisY = (ryR + ryL) * 0.5;
      }
      // MediaPipe blendshapes use subject's anatomical Left/Right:
      // looking toward subject's right (= mirrored screen right = +gaze) raises eyeLookOutRight + eyeLookInLeft.
      const lookL = ((bs.eyeLookOutLeft || 0) + (bs.eyeLookInRight || 0)) * 0.5;
      const lookR = ((bs.eyeLookOutRight || 0) + (bs.eyeLookInLeft || 0)) * 0.5;
      const rawBsGazeX = lookR - lookL;
      const lookUp = ((bs.eyeLookUpLeft || 0) + (bs.eyeLookUpRight || 0)) * 0.5;
      const lookDown = ((bs.eyeLookDownLeft || 0) + (bs.eyeLookDownRight || 0)) * 0.5;
      const rawBsGazeY = lookUp - lookDown;
      const mouthW = Math.max(0.01, dist(61, 291));
      const faceW = Math.max(0.05, dist(234, 454));
      const mouthRatio = mouthW / faceW;
      const mar = dist(13, 14) / mouthW;
      const lipMidY = (lm[0].y + lm[17].y) * 0.5;
      const cornerY = (lm[61].y + lm[291].y) * 0.5;
      const lipCurve = (lipMidY - cornerY) / mouthW;

      if (camCalib.count < CALIBRATION.ready) {
        camCalib.count++;
        camCalib.yaw += (rawYaw - camCalib.yaw) / camCalib.count;
        camCalib.pitch += (rawPitch - camCalib.pitch) / camCalib.count;
        camCalib.roll += (rawRoll - camCalib.roll) / camCalib.count;
        camCalib.posX += (rawPosX - camCalib.posX) / camCalib.count;
        camCalib.posY += (rawPosY - camCalib.posY) / camCalib.count;
        camCalib.posZ += (rawPosZ - camCalib.posZ) / camCalib.count;
        camCalib.browDistL += (browDistImgL - camCalib.browDistL) / camCalib.count;
        camCalib.browDistR += (browDistImgR - camCalib.browDistR) / camCalib.count;
        camCalib.irisX += (irisX - camCalib.irisX) / camCalib.count;
        camCalib.irisY += (irisY - camCalib.irisY) / camCalib.count;
        camCalib.bsGazeX += (rawBsGazeX - camCalib.bsGazeX) / camCalib.count;
        camCalib.bsGazeY += (rawBsGazeY - camCalib.bsGazeY) / camCalib.count;
        camCalib.mar += (mar - camCalib.mar) / camCalib.count;
        camCalib.mouthRatio += (mouthRatio - camCalib.mouthRatio) / camCalib.count;
        camCalib.lipCurve += (lipCurve - camCalib.lipCurve) / camCalib.count;
        if (camCalib.count === CALIBRATION.ready && $('camLabel'))
          $('camLabel').textContent = tr('cam.aiReady');
      } else {
        const hg = camOpts.headGain;
        const bg = camOpts.bodyGain;
        camTarget.yaw = clamp(-(rawYaw - camCalib.yaw) * 1.15 * hg, -30, 30);
        camTarget.pitch = clamp((rawPitch - camCalib.pitch) * 1.25 * hg, -30, 30);
        camTarget.roll = clamp(-(rawRoll - camCalib.roll) * 0.7 * hg, -12, 12);
        // Body X / Y / Z translation & zoom from 4x4 matrix (individually toggleable in camera settings).
        camTarget.bodyX = camOpts.move ? clamp(-(rawPosX - camCalib.posX) / 14 * bg, -1, 1) : 0;
        camTarget.bodyY = camOpts.move ? clamp((rawPosY - camCalib.posY) / 10 * bg, -1, 1) : 0;
        camTarget.bodyZ = camOpts.zoom ? clamp((rawPosZ - camCalib.posZ) / 18 * bg, -1, 1) : 0;
        // Independent left & right eye tracking (with user-tunable blink sensitivity).
        const bSens = clamp(camOpts.blinkSens ?? 1, 0.5, 1.8);
        const bThresh = 0.12 / bSens;
        const seenScreenL = clamp((Math.max(bs.eyeBlinkLeft || 0, geoShutScreenL) - bThresh) * 1.45 * bSens, 0, 1);
        const seenScreenR = clamp((Math.max(bs.eyeBlinkRight || 0, geoShutScreenR) - bThresh) * 1.45 * bSens, 0, 1);
        // On a turned head the far eye reads as open even while both look down, which would be a wink.
        const near = rawYaw > 0 ? seenScreenR : seenScreenL;
        const linked = clamp((Math.abs(rawYaw) - FAR_EYE_FADES) / (FAR_EYE_GONE - FAR_EYE_FADES), 0, 1);
        const shutScreenL = seenScreenL + (near - seenScreenL) * linked;
        const shutScreenR = seenScreenR + (near - seenScreenR) * linked;
        const bothBlink = Math.min(shutScreenL, shutScreenR);
        camTarget.blink = bothBlink;
        camTarget.wink = shutScreenL - bothBlink;
        camTarget.winkL = shutScreenR - bothBlink;
        // Calibrated eyeball gaze (aligned signs between blendshapes and iris landmarks; freeze during full blink).
        if (bothBlink < 0.55) {
          const bsGazeX = clamp((rawBsGazeX - camCalib.bsGazeX) * 2.4, -1, 1);
          const irisGazeX = clamp((camCalib.irisX - irisX) * 8.5, -1, 1);
          camTarget.gaze = clamp(bsGazeX * 0.65 + irisGazeX * 0.55, -1, 1);
          const bsGazeY = clamp((rawBsGazeY - camCalib.bsGazeY) * 2.6, -1, 1);
          const irisGazeY = clamp((irisY - camCalib.irisY) * 11.0, -1, 1);
          camTarget.gazeY = clamp(bsGazeY * 0.65 + irisGazeY * 0.55, -1, 1);
        }
        // Surprised wide-eye & cheek-puff detection.
        const wideAmt = ((bs.eyeWideLeft || 0) + (bs.eyeWideRight || 0)) * 0.5;
        camTarget.eyeWide = camOpts.expr ? clamp((wideAmt - 0.22) * 1.9, 0, 1) : 0;
        camTarget.cheekPuff = camOpts.expr ? clamp(((bs.cheekPuff || 0) - 0.16) * 2.2, 0, 1) : 0;
        const smileAmt = ((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0)) * 0.5;
        const frownAmt = ((bs.mouthFrownLeft || 0) + (bs.mouthFrownRight || 0)) * 0.5;
        const stretchAmt = ((bs.mouthStretchLeft || 0) + (bs.mouthStretchRight || 0)) * 0.5;
        const puckerAmt = (bs.mouthPucker || 0) * 0.9 + (bs.mouthFunnel || 0) * 0.65;
        camTarget.happyEye = smileAmt > 0.38 && Math.max(shutScreenL, shutScreenR) > 0.42 ? 1 : 0;
        // Continuous mouth shape tracking (works both closed and open: smile/frown, wide/narrow, left/right shift).
        const geoCurve = clamp((lipCurve - camCalib.lipCurve) * 4.5, -1, 1);
        camTarget.mouthForm = clamp((smileAmt * 1.45 - frownAmt * 1.85) + geoCurve * 0.45, -1, 1);
        const geoWidth = Math.abs(camTarget.yaw) < 18
          ? clamp((mouthRatio - camCalib.mouthRatio) / 0.08, -1, 1)
          : 0;
        camTarget.mouthW = clamp((smileAmt * 0.95 + stretchAmt * 1.15 - puckerAmt * 1.25) + geoWidth * 0.5, -1, 1);
        // Positive mouthX is screen right, which is the user's right in the mirror.
        camTarget.mouthX = clamp(((bs.mouthRight || 0) - (bs.mouthLeft || 0)) * 1.8, -1, 1);
        // Calibrated mouth open with hysteresis & user-tunable mouth sensitivity.
        const mSens = clamp(camOpts.mouthSens ?? 1, 0.5, 1.8);
        const bsOpen = clamp(((bs.jawOpen || 0) - 0.11 / mSens) * 1.65 * mSens, 0, 1);
        const geoOpen = clamp((mar - camCalib.mar - 0.075 / mSens) / (0.30 / mSens), 0, 1);
        const rawOpen = Math.max(bsOpen, geoOpen);
        if (camMouthOpen ? rawOpen < 0.07 : rawOpen < 0.14) {
          camMouthOpen = false;
          camTarget.open = 0;
          camTarget.round = 0;
        } else {
          camMouthOpen = true;
          camTarget.open = rawOpen;
          const bsRound = clamp(((bs.mouthPucker || 0) * 0.85 + (bs.mouthFunnel || 0) - 0.52) * 2.2, 0, 1);
          const geoRound = Math.abs(camTarget.yaw) < 16
            ? clamp((camCalib.mouthRatio * 0.80 - mouthRatio) / 0.09, 0, 1)
            : 0;
          camTarget.round = rawOpen > 0.24 ? Math.max(bsRound, geoRound) : 0;
        }
        // Independent left & right brow detection (supports angry furrow + single-brow raise).
        const sneer = ((bs.noseSneerLeft || 0) + (bs.noseSneerRight || 0)) * 0.5;
        const browInner = bs.browInnerUp || 0;
        // Mirror-matched: image-right (user's Left blendshapes, browDistR) -> screen left (Mochi browR);
        // image-left (user's Right blendshapes, browDistL) -> screen right (Mochi browL).
        const geoDownScreenL = clamp((camCalib.browDistR - browDistImgR) / Math.max(0.015, camCalib.browDistR * 0.18), 0, 1);
        const geoDownScreenR = clamp((camCalib.browDistL - browDistImgL) / Math.max(0.015, camCalib.browDistL * 0.18), 0, 1);
        const geoUpScreenL = clamp((browDistImgR - camCalib.browDistR) / Math.max(0.015, camCalib.browDistR * 0.16), 0, 1);
        const geoUpScreenR = clamp((browDistImgL - camCalib.browDistL) / Math.max(0.015, camCalib.browDistL * 0.16), 0, 1);
        const angryScreenL = Math.max((bs.browDownLeft || 0) * 1.85 + sneer * 0.4 + frownAmt * 0.3, geoDownScreenL);
        const angryScreenR = Math.max((bs.browDownRight || 0) * 1.85 + sneer * 0.4 + frownAmt * 0.3, geoDownScreenR);
        const upScreenL = Math.max(browInner * 0.9, (bs.browOuterUpLeft || 0) * 1.25, geoUpScreenL * 0.85);
        const upScreenR = Math.max(browInner * 0.9, (bs.browOuterUpRight || 0) * 1.25, geoUpScreenR * 0.85);
        const moodScreenL = clamp(upScreenL - angryScreenL, -1, 1);
        const moodScreenR = clamp(upScreenR - angryScreenR, -1, 1);
        camTarget.brow = (moodScreenL + moodScreenR) * 0.5;
        camTarget.browR = clamp((moodScreenL - camTarget.brow) * 1.45, -1, 1);
        camTarget.browL = clamp((moodScreenR - camTarget.brow) * 1.45, -1, 1);
        // Auto-blush on warm smile, puffed cheeks, or shy downward glance.
        const shyLook = camTarget.pitch < -7 && Math.abs(camTarget.gaze) > 0.35 ? 0.55 : 0;
        camTarget.blush = camOpts.blush
          ? clamp(Math.max(0, smileAmt - 0.32) * 1.15 + camTarget.cheekPuff * 0.65 + shyLook, 0, 0.85)
          : 0;
      }
      if (octx) {
        const W = ov.width, H = ov.height;
        const pt = (idx) => [(1 - lm[idx].x) * W, lm[idx].y * H];
        const facePts = MP_FACE_OVAL.map(pt);
        const eyeLPts = MP_EYE_L.map(pt);
        const eyeRPts = MP_EYE_R.map(pt);
        const browLPts = MP_BROW_L.map(pt);
        const browRPts = MP_BROW_R.map(pt);
        const lipPts = MP_LIPS.map(pt);
        const innerLipPts = MP_INNER_LIPS.map(pt);
        const fx0 = Math.min(...facePts.map((p) => p[0]));
        const fy0 = Math.min(...facePts.map((p) => p[1]));
        const fx1 = Math.max(...facePts.map((p) => p[0]));
        const fy1 = Math.max(...facePts.map((p) => p[1]));
        octx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
        octx.lineWidth = 1.2;
        octx.strokeRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
        drawPoly(octx, facePts, '#2dd4bf', 1.4, true);
        const faceTag = camTarget.cheekPuff > 0.35 ? tr('cam.tagPuff') : camTarget.eyeWide > 0.4 ? tr('cam.tagWide') : tr('cam.tagFace');
        drawTag(octx, faceTag, fx0, fy0 - 2, '#2dd4bf');
        const browColor = camTarget.brow < -0.35 ? '#f97316' : '#a78bfa';
        drawPoly(octx, browLPts, browColor, 1.8, false);
        drawPoly(octx, browRPts, browColor, 1.8, false);
        drawPoly(octx, eyeLPts, '#fbbf24', 1.8, true);
        drawPoly(octx, eyeRPts, '#f4b860', 1.8, true);
        for (const irisIdx of [468, 473]) {
          if (lm[irisIdx]) {
            const [ix, iy] = pt(irisIdx);
            octx.strokeStyle = '#38bdf8';
            octx.lineWidth = 1.6;
            octx.beginPath();
            octx.moveTo(ix, iy);
            octx.lineTo(ix + camTarget.gaze * 11, iy - camTarget.gazeY * 8);
            octx.stroke();
            octx.fillStyle = '#f4b860';
            octx.beginPath();
            octx.arc(ix, iy, 2.6, 0, Math.PI * 2);
            octx.fill();
          }
        }
        drawTag(octx, tr('cam.tagEyeL'), eyeRPts[0][0] - 24, eyeRPts[1][1] - 5, '#f4b860');
        drawTag(octx, tr('cam.tagEyeR'), eyeLPts[0][0] + 2, eyeLPts[1][1] - 5, '#fbbf24');
        drawPoly(octx, lipPts, '#ff6b9d', 1.8, true);
        drawPoly(octx, innerLipPts, 'rgba(255, 230, 240, 0.85)', 1.2, true);
        const mState = camTarget.open > 0.14
          ? (camTarget.round > 0.45 ? tr('cam.tagMouthO') : camTarget.mouthW > 0.35 ? tr('cam.tagMouthW') : tr('cam.tagMouthOpen'))
          : (camTarget.cheekPuff > 0.35 ? tr('cam.tagMouthPuff') : camTarget.mouthForm > 0.3 ? tr('cam.tagMouthSmile') : camTarget.mouthForm < -0.3 ? tr('cam.tagMouthFrown') : camTarget.mouthW < -0.3 ? tr('cam.tagMouthPout') : tr('cam.tagMouthClosed'));
        drawTag(octx, mState, Math.max(...lipPts.map((p) => p[0])) + 3, lipPts[0][1] + 4, '#ff6b9d');
        drawMeterBars(octx, camTarget.blink + camTarget.wink, camTarget.blink + camTarget.winkL, camTarget.open, Math.max(0, -camTarget.brow));
      }
      return;
    }

    // Engine B: Offline fallback with independent left/right eye + angry brow markers
    const res = analyzeFallbackFrame(video);
    if (!res) {
      applyCamIdle(now);
      return;
    }
    camLastFaceSeen = now;
    if (camIdleActive) {
      camIdleActive = false;
      if (camCalib.count >= CALIBRATION.fallback && $('camLabel')) $('camLabel').textContent = tr('cam.offline');
    }
    if (camCalib.count < CALIBRATION.fallback) {
      camCalib.count++;
      camCalib.x += (res.cx - camCalib.x) / camCalib.count;
      camCalib.y += (res.cy - camCalib.y) / camCalib.count;
      camCalib.eyeLDark += (res.eyeLDark - camCalib.eyeLDark) / camCalib.count;
      camCalib.eyeRDark += (res.eyeRDark - camCalib.eyeRDark) / camCalib.count;
      camCalib.pupilX += (res.pupilX - camCalib.pupilX) / camCalib.count;
      camCalib.pupilY += (res.pupilY - camCalib.pupilY) / camCalib.count;
      camCalib.frownDark += (res.frownDark - camCalib.frownDark) / camCalib.count;
      camCalib.mouthDark += (res.mouthDark - camCalib.mouthDark) / camCalib.count;
      if (camCalib.count === CALIBRATION.fallback && $('camLabel'))
        $('camLabel').textContent = tr('cam.offline');
    } else {
      const dx = (res.cx - camCalib.x) / 13;
      const dy = (camCalib.y - res.cy) / 10;
      camTarget.yaw = clamp(dx * 28, -30, 30);
      camTarget.pitch = clamp(dy * 26, -30, 30);
      camTarget.roll = clamp(res.roll, -12, 12);
      camTarget.gaze = clamp((res.pupilX - camCalib.pupilX) * 2.2, -1, 1);
      camTarget.gazeY = clamp(-(res.pupilY - camCalib.pupilY) * 2.2, -1, 1);
      // Independent left & right eye drop relative to each eye's open baseline.
      const bSens = clamp(camOpts.blinkSens ?? 1, 0.5, 1.8);
      const mSens = clamp(camOpts.mouthSens ?? 1, 0.5, 1.8);
      const dropL = (camCalib.eyeLDark - res.eyeLDark) / Math.max(0.05, camCalib.eyeLDark);
      const dropR = (camCalib.eyeRDark - res.eyeRDark) / Math.max(0.05, camCalib.eyeRDark);
      const shutL = clamp((dropL - 0.14 / bSens) * 3.2 * bSens, 0, 1);
      const shutR = clamp((dropR - 0.14 / bSens) * 3.2 * bSens, 0, 1);
      const bothBlink = Math.min(shutL, shutR);
      camTarget.blink = bothBlink;
      camTarget.wink = shutL - bothBlink;
      camTarget.winkL = shutR - bothBlink;
      camTarget.happyEye = 0;
      // Opening mouth exposes darker cavity -> mouth darkness rises relative to closed baseline.
      const mouthRise = res.mouthDark - camCalib.mouthDark;
      const rawOpen = clamp((mouthRise - 0.075 / mSens) * 4.8 * mSens, 0, 1);
      if (camMouthOpen ? rawOpen < 0.08 : rawOpen < 0.16) {
        camMouthOpen = false;
        camTarget.open = 0;
        camTarget.round = 0;
      } else {
        camMouthOpen = true;
        camTarget.open = rawOpen;
        camTarget.round = rawOpen > 0.32 && res.mouthAspect > 0.78 ? 1 : 0;
      }
      // Furrowing brows darkens the glabella area between eyes.
      const frownRise = res.frownDark - camCalib.frownDark;
      camTarget.brow = -clamp((frownRise - 0.04) * 4.5, 0, 1);
    }
    if (octx) {
      const sx = ov.width / 80, sy = ov.height / 60;
      const fx = (res.cx - res.bw * 0.5) * sx, fy = (res.cy - res.bh * 0.5) * sy;
      const fw = res.bw * sx, fh = res.bh * sy;
      octx.strokeStyle = '#2dd4bf';
      octx.lineWidth = 1.8;
      octx.strokeRect(fx, fy, fw, fh);
      drawTag(octx, tr('cam.tagFace'), fx, fy - 2, '#2dd4bf');
      const shutL = camTarget.blink + camTarget.wink;
      const shutR = camTarget.blink + camTarget.winkL;
      for (const [eye, shutVal, lbl, col] of [
        [res.eyeL, shutL, tr('cam.tagEyeL'), '#f4b860'],
        [res.eyeR, shutR, tr('cam.tagEyeR'), '#fbbf24'],
      ]) {
        const ex = eye.x * sx, ey = eye.y * sy;
        const ew = Math.max(18, fw * 0.24), eh = Math.max(5, fh * 0.14 * (1 - shutVal * 0.78));
        octx.strokeStyle = col;
        octx.lineWidth = 1.6;
        octx.strokeRect(ex - ew / 2, ey - eh / 2, ew, eh);
        octx.fillStyle = col;
        octx.beginPath();
        octx.arc(ex, ey, 2.5, 0, Math.PI * 2);
        octx.fill();
        drawTag(octx, lbl, ex - ew / 2, ey - eh / 2 - 2, col);
      }
      const mx = res.mouth.x * sx, my = res.mouth.y * sy;
      const mw = Math.max(24, fw * 0.34), mh = Math.max(10, fh * (0.12 + camTarget.open * 0.2));
      octx.strokeStyle = '#ff6b9d';
      octx.lineWidth = 1.8;
      octx.strokeRect(mx - mw / 2, my - mh / 2, mw, mh);
      drawTag(octx, tr('cam.tagMouth'), mx + mw / 2 + 3, my + 4, '#ff6b9d');
      drawMeterBars(octx, shutL, shutR, camTarget.open, Math.max(0, -camTarget.brow));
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
  if ($('camCalib')) $('camCalib').onclick = resetCamCalibration;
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
    ['camOptZoom', 'zoom', () => { camTarget.bodyZ = 0; pose.bodyZ = 0; camFilters.bodyZ.reset(); }],
    ['camOptMove', 'move', () => { camTarget.bodyX = 0; camTarget.bodyY = 0; pose.bodyX = 0; pose.bodyY = 0; camFilters.bodyX.reset(); camFilters.bodyY.reset(); }],
    ['camOptExpr', 'expr', () => { camTarget.cheekPuff = 0; camTarget.eyeWide = 0; pose.cheekPuff = 0; pose.eyeWide = 0; }],
    ['camOptBlush', 'blush', () => { camTarget.blush = 0; pose.blush = 0; }],
    ['camOptIdle', 'idle', null],
    ['camOptSmooth', 'smooth', () => { for (const f of Object.values(camFilters)) f.reset(); }],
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
    ['camMicSens', 'camMicSensOut', 'micSens'],
  ]) {
    const el = $(elId), out = $(outId);
    if (!el) continue;
    el.value = camOpts[key];
    if (out) out.textContent = Number(camOpts[key]).toFixed(2);
    el.oninput = () => {
      camOpts[key] = Number(el.value);
      if (out) out.textContent = camOpts[key].toFixed(2);
      saveCamOpts();
    };
  }

  let micStream = null;
  let micOpening = null;
  let micAudioCtx = null;
  let micAnalyser = null;
  let micTimeBuf = null;
  let micFreqBuf = null;
  let micActive = false;
  let micNoiseFloor = 0.014;
  let micOpen = 0;
  let micRound = 0;
  let micWidth = 0;

  function syncMicUI() {
    const btn = $('micToggle');
    if (btn) {
      btn.classList.toggle('on', micActive);
      btn.textContent = '🎙️';
      btn.title = micActive ? tr('cam.micOn') : tr('cam.micOff');
      if (!micActive && btn.style) btn.style.setProperty('--mic-lvl', '0%');
    }
    if ($('camOptMic')) $('camOptMic').checked = micActive;
  }

  function stopMic() {
    micOpening = null;
    micActive = false;
    micOpen = 0;
    micRound = 0;
    micWidth = 0;
    if (micStream) {
      for (const track of micStream.getTracks()) track.stop();
      micStream = null;
    }
    if (micAudioCtx) {
      micAudioCtx.close().catch(() => {});
      micAudioCtx = null;
    }
    micAnalyser = null;
    micTimeBuf = null;
    micFreqBuf = null;
    syncMicUI();
  }

  async function startMic() {
    if (micOpening || micActive) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      $('status').textContent = tr('status.noMic');
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      $('status').textContent = tr('status.noAudio');
      return;
    }
    const request = {};
    micOpening = request;
    try {
      $('status').textContent = tr('status.openingMic');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (micOpening !== request) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      // Own resources before any setup that can throw or yield to a close.
      micStream = stream;
      const ctx = new AudioCtx();
      micAudioCtx = ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      if (micOpening !== request) return;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.45;
      src.connect(analyser);
      micAnalyser = analyser;
      micTimeBuf = new Uint8Array(analyser.fftSize);
      micFreqBuf = new Uint8Array(analyser.frequencyBinCount);
      micNoiseFloor = 0.014;
      micOpen = 0;
      micRound = 0;
      micWidth = 0;
      micActive = true;
      syncMicUI();
      $('status').textContent = tr('status.micOn');
    } catch (err) {
      if (micOpening !== request) return;
      stopMic();
      $('status').textContent = tr('status.micErr') + (err?.message || tr('status.permDenied'));
    } finally {
      if (micOpening === request) micOpening = null;
    }
  }

  function updateMicLipSync(dt) {
    if (!micActive || !micAnalyser || !micTimeBuf || !micFreqBuf) return;
    micAnalyser.getByteTimeDomainData(micTimeBuf);
    let sumSq = 0;
    for (let i = 0; i < micTimeBuf.length; i++) {
      const s = (micTimeBuf[i] - 128) / 128;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / micTimeBuf.length);
    // Adaptive ambient noise floor so fan/AC hum stays closed.
    if (rms < micNoiseFloor) {
      micNoiseFloor = micNoiseFloor * 0.92 + rms * 0.08;
    } else if (rms < micNoiseFloor * 2.2) {
      micNoiseFloor = micNoiseFloor * 0.996 + rms * 0.004;
    }
    const floor = Math.max(0.012, micNoiseFloor * 1.45);
    const sens = clamp(camOpts.micSens ?? 1, 0.4, 2.2);
    const norm = clamp(((rms - floor) / 0.14) * sens, 0, 1);
    const targetOpen = norm > 0.04 ? Math.pow(norm, 0.78) : 0;
    const envRate = targetOpen > micOpen ? 28 : 13;
    micOpen += (targetOpen - micOpen) * Math.min(1, dt * envRate);
    if (micOpen < 0.015) micOpen = 0;

    // Estimate vowel shape (rounded O/U vs wide A/E/I) from low-mid vs upper-mid formant energy.
    let targetRound = 0;
    let targetWidth = 0;
    if (micOpen > 0.12 && micAudioCtx) {
      micAnalyser.getByteFrequencyData(micFreqBuf);
      const binHz = micAudioCtx.sampleRate / micAnalyser.fftSize;
      const bandAvg = (loHz, hiHz) => {
        const a = Math.max(1, Math.floor(loHz / binHz));
        const b = Math.min(micFreqBuf.length - 1, Math.ceil(hiHz / binHz));
        let sum = 0;
        for (let i = a; i <= b; i++) sum += micFreqBuf[i];
        return sum / Math.max(1, b - a + 1);
      };
      const lowMid = bandAvg(220, 880);
      const hiMid = bandAvg(1150, 3400);
      const ratio = lowMid / Math.max(1, lowMid + hiMid);
      targetRound = clamp((ratio - 0.56) * 3.8, 0, 1) * clamp((micOpen - 0.12) * 3, 0, 1);
      targetWidth = clamp((0.52 - ratio) * 2.2, -0.35, 0.45) * micOpen;
    }
    const shapeLerp = Math.min(1, dt * 16);
    micRound += (targetRound - micRound) * shapeLerp;
    micWidth += (targetWidth - micWidth) * shapeLerp;
    if ($('micToggle')?.style) {
      $('micToggle').style.setProperty('--mic-lvl', Math.round(micOpen * 100) + '%');
    }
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
    if (enable) startMic();
    else stopMic();
  };
  if ($('micToggle')) {
    $('micToggle').onclick = () => toggleCamMic(!micActive && !micOpening);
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
    isCalibrated() && !camIdleActive ? faceOf(performer.goal(pose), { isTracked: true }) : {};
  // What lies over the sliders is part of the face, so it moves onto them.
  function faceByHand() {
    const shown = performer.goal(pose);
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
    openTab('pose');
    return { values, hint: isTracked ? 'face.toCamera' : 'face.toSliders' };
  }
  // A browser that blocks storage throws as soon as somebody touches it, so
  // nobody does before it is needed.
  const storage = {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, text) => localStorage.setItem(key, text),
  };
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
  }

  // The outputs stay in step even when this window is covered. Nobody sees the
  // preview then, so it is left out.
  const ticker = createTicker(() => {
    const now = performance.now();
    if (now - framedAt > FRAMES_MISSING) advance(now);
  });
  const live =
    typeof window !== 'undefined' && window.location
      ? createLivePanel({
          $, tr, window, storage, makeCanvas, performer, keys,
          editor: {
            read: {
              character: () =>
                isBuiltInCharacter(activeCharId) ? null : projectFile(doc, 'character', initialEdits(doc)),
              settings: () => settingsFile(doc, state),
              tracks: () => state.keyframes,
              faces: ownFaces,
            },
            lang: resolveLang,
            isBuiltIn: () => isBuiltInCharacter(activeCharId),
            calibrate: resetCamCalibration,
            download,
            onExpression: showFace,
            setActive: (isActive) => ticker.run(isActive ? COVERED_GAP : 0),
          },
        })
      : null;
  // Shows a tab wherever the user is.
  function openTab(name) {
    setFilesPageOpen(false);
    if ($('rightPanel').classList.contains('collapsed')) $('toggleRight').onclick();
    [...$('tabs').children].find(({ dataset }) => dataset.tab === name).onclick();
  }
  if ($('liveBtn')) $('liveBtn').onclick = () => openTab('live');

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
    return doc.groups[group.value].map((v, i) =>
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
    state.groups[group.value] = [...doc.groups[group.value]];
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
  $('visible').onchange = (e) => patch('visible', e.target.checked);
  if ($('layerLocked')) {
    $('layerLocked').onchange = (e) => patch('locked', e.target.checked);
  }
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
      if (!state.layerOrder) return;
      delete state.layerOrder;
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
        row.onclick = () => {
          if (!selR && !selL) {
            part.value = pR.id;
            syncLayer();
          }
        };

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
            part.value = sp.id;
            syncLayer();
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
        row.onclick = () => {
          part.value = p.id;
          syncLayer();
        };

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
    $('baseXY').textContent = 'X ' + p.x + '   Y ' + p.y;
    $('resultXY').textContent = 'X ' + (p.x + l.x) + '   Y ' + (p.y + l.y);
    invalidate();
  }

  function syncLayer() {
    const p = doc.parts.find((p) => p.id === part.value),
      l = currentLayer();
    syncPosition();
    $('visible').checked = l.visible && !p.missing;
    $('visible').disabled = !!p.missing;
    if ($('layerLocked')) $('layerLocked').checked = l.locked;
    if ($('resetLayerOrder')) $('resetLayerOrder').disabled = !state.layerOrder;
    $('source').textContent =
      p.source +
      '.png' +
      (p.edited ? tr('layer.edited') : '') +
      (p.mask ? tr('layer.mask') + p.mask : '');
    renderPartsList();
  }
  part.onchange = syncLayer;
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
  function syncWarpButtons() {
    const keys = state.warps[warpTarget.value];
    for (const id of TURN_IDS)
      $(id + 'Warp').classList.toggle('edited', isGridNonZero(keys?.[id]));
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
      if (view !== 2 && view !== 3) $('views').children[2].onclick();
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
  }

  function commitEdit(gesture) {
    if (history.record(state, gesture)) {
      $('layerOriginal').checked = false;
      persistEdits();
    }
  }

  function syncEdits() {
    previousJaw = jawSettings(jawEnabled() ? state.rig : defaults);
    syncLayer();
    syncRig();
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
  }

  function moveHistory(direction) {
    if (layerDrag || warpDrag || recorder.isBusy) return;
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

  const isCovered = () => !$('filesPage').hidden || !$('settingsModal').hidden;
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
      (cx - lastCamera.tx) / lastCamera.scale + doc.w / 2,
      (cy - lastCamera.ty) / lastCamera.scale + lastCamera.originY,
    ];
  }
  function modelToHead(mx, my) {
    const [a, b, ch, d, e, f] = lastHead;
    const det = a * d - b * ch || 1;
    const dx = mx - e,
      dy = my - f;
    return [(d * dx - ch * dy) / det, (-b * dx + a * dy) / det];
  }
  function pickWarpHandle(mx, my) {
    if (activeTab !== 'warp' || !$('showWarp').checked || !lastCamera)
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
      const [hx, hy] = point(lastHead, ...info.points[i].pos);
      const dist = Math.hypot(mx - hx, my - hy);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    }
    return best;
  }
  screen.onpointerdown = (e) => {
    if (warpDrag || layerDrag || e.button !== 0) return;
    if (recorder.isRunning) {
      // On a touch screen the finger takes the place of the mouse.
      if (mode !== 'mouse' || e.pointerType !== 'touch') recorder.stop();
      return;
    }
    if (aligning) {
      if ($('layerOriginal').checked) return;
      const m = screenToModel(e.clientX, e.clientY);
      if (!m) return;
      const id = layerStage.pick(state.layers, part.value, ...m, state.layerOrder);
      if (!id) return;
      part.value = id;
      syncLayer();
      $('partsList').querySelector?.('.selected')?.scrollIntoView({ block: 'nearest' });
      screen.focus?.({ preventScroll: true });
      screen.setPointerCapture?.(e.pointerId);
      layerDrag = {
        id, pointerId: e.pointerId, start: m,
        old: state.layers[id], offset: currentLayer(id),
      };
      if (screen.style) screen.style.cursor = 'grabbing';
      return;
    }
    if (activeTab !== 'warp' || !$('showWarp').checked) return;
    const m = screenToModel(e.clientX, e.clientY);
    if (!m) return;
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
    if (aligning) return;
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
        ...readSettings(doc, await file.text(), () => { limited = true; }),
      };
      restoreTimeline();
      commitEdit();
      previousJaw = jawSettings(defaults);
      syncRig();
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

  function showFilesFeedback(message, isError = false) {
    $('status').textContent = message;
    const el = $('filesFeedback');
    if (!el) return;
    el.textContent = message;
    el.hidden = !message;
    el.classList?.toggle?.('error', !!isError);
  }

  function renderCharacterThumbnail(targetRender, settings = initialEdits(doc)) {
    try {
      const w = 220,
        h = 260;
      const thumbCanvas = makeCanvas(w, h);
      const tctx = thumbCanvas.getContext('2d');
      if (!tctx) return '';
      const scale = Math.min(w / 920, h / 1100);
      tctx.save();
      tctx.translate(w / 2, 10);
      tctx.scale(scale, scale);
      tctx.translate(-doc.w / 2, -20);
      targetRender(
        tctx,
        { ...neutral },
        still,
        settings.layers,
        settings.rig,
        {},
        settings.warps,
        settings.layerOrder,
      );
      tctx.restore();
      return thumbCanvas.toDataURL('image/png');
    } catch {
      return '';
    }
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
    const { parts: nextParts, textures: nextTextures } = await buildCharacterAssets(
      targetCustom ? targetCustom.partOverrides ?? {} : null,
    );
    if (sequence !== switchSequence) return;
    if (layerDrag) endLayerDrag(true);
    warpDrag = null;
    // Missing art is a property of the stored character, even when browser
    // settings are unavailable or predate the transparent placeholders.
    const missing = nextParts.filter((p) => p.missing).map((p) => p.id);
    const loaded = edits.load(resolvedId);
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
    render = createRenderer(doc, textures, makeCanvas);
    live?.changed('character');
    syncActiveCharLabels();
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
        const built = await buildCharacterAssets(targetCustom ? targetCustom.partOverrides ?? {} : null);
        exportDoc = { ...doc, parts: built.parts };
        exportTex = built.textures;
        const saved = edits.load(charId);
        exportLayers = saved.layers;
        exportOrder = saved.layerOrder;
      }
      const buf = exportPsdBuffer(exportDoc, exportTex, exportLayers, makeCanvas, resolveLang(), exportOrder);
      const safeName = fileName.replace(/[\\/:*?"<>|]+/g, '_') || 'Mochi';
      download(
        new Blob([buf], { type: 'image/vnd.adobe.photoshop' }),
        `${safeName}.psd`,
      );
      showFilesFeedback(
        tr('files.exported') + ' · ' + safeName + '.psd',
      );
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
        renameBtn.onclick = async () => {
          const nextName =
            typeof window !== 'undefined' && window.prompt
              ? window.prompt(tr('files.prompt'), item.name)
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
            !window.confirm(tr('files.confirm', { name: item.name }))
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
    const project = projectFile(doc, name, state);
    download(new Blob([JSON.stringify(project)], { type: 'application/json' }),
      name.replace(/[\\/:*?"<>|]+/g, '_') + '.mochi.json');
  };
  $('restoreProject').onclick = () => $('projectFile').click();
  $('projectFile').onchange = async (e) => {
    await handleImport(e.target.files?.[0], null, true);
    e.target.value = '';
  };

  async function handleImport(file, targetCharId = null, restore = false) {
    if (!file) return;
    const retry = $('retryImport');
    retry.hidden = true;
    retry.onclick = null;
    let saving = false;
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
      const payload = restore
        ? readProject(baseDoc, await file.text())
        : importPsdLayers(await file.arrayBuffer(), baseDoc, makeCanvas);
      const { updates, unmatched, mismatch } = payload;
      const reportImport = (key, name, stored) => [
        tr(key, { name }),
        tr('files.layers', { n: updates.length }),
        unmatched.length && tr('files.skipped', { n: unmatched.length }),
        tr(stored ? 'files.saved' : 'files.temporary'),
        mismatch && tr('files.canvasShape', { ...mismatch, w: doc.w, h: doc.h }),
      ].filter(Boolean).join(' · ');
      if (!updates.length) {
        showFilesFeedback(
          tr('files.unmatched'),
          true,
        );
        return;
      }
      const partOverrides = {};
      for (const u of updates) {
        partOverrides[u.id] = {
          x: u.x,
          y: u.y,
          width: u.width,
          height: u.height,
          url: u.url,
        };
      }

      if (targetCharId) {
        const existing = await charStore.get(targetCharId);
        const mergedOverrides = {
          ...(existing?.partOverrides || {}),
          ...partOverrides,
        };
        const built = await buildCharacterAssets(mergedOverrides);
        const thumbRender = createRenderer(
          { ...doc, parts: built.parts },
          built.textures,
          makeCanvas,
        );
        const thumbnail = renderCharacterThumbnail(thumbRender);
        saving = true;
        const updated = await charStore.update(targetCharId, {
          partOverrides: mergedOverrides,
          sourceFile: file.name,
          updatedCount: Object.keys(mergedOverrides).length,
          thumbnail,
        });
        saving = false;
        // The PSD now contains the adjusted coordinates. Keep unrelated
        // offsets and all rig settings, but don't apply imported offsets twice.
        // A part supplied for the first time may have been hidden by the import.
        const loadedState = edits.load(targetCharId);
        const added = Object.keys(partOverrides).filter(
          (id) => !existing?.partOverrides?.[id] && loadedState.layers[id]?.visible === false,
        );
        const updatedState = withVisibility(loadedState, added, true);
        for (const id of Object.keys(partOverrides)) {
          const patch = updatedState.layers[id];
          if (patch) updatedState.layers[id] = { ...patch, x: 0, y: 0 };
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
        const { missing, required } = missingParts(doc, Object.keys(partOverrides));
        const hideMissing = missing.length > 0;
        const built = await buildCharacterAssets(partOverrides);
        const thumbRender = createRenderer(
          { ...doc, parts: built.parts },
          built.textures,
          makeCanvas,
        );
        const newState = hideMissing
          ? withVisibility(payload.state ?? initialEdits(doc), missing, false)
          : payload.state;
        const thumbnail = renderCharacterThumbnail(thumbRender, newState);
        saving = true;
        const saved = await charStore.save({
          name: charName,
          sourceFile: file.name,
          updatedCount: updates.length,
          thumbnail,
          partOverrides,
          hideMissing,
        });
        saving = false;
        // Fresh PSDs have no user edits yet. Only restored backups need
        // a separate settings write in addition to the character record.
        const savedEdits = !payload.state || edits.save(saved.id, newState, persistentStorage);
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
            hideMissing && tr('files.missingParts', { n: missing.length }),
            hideMissing && requiredNames.length && tr('files.requiredParts', { names: requiredNames.join(', ') }),
          ].filter(Boolean).join(' · '),
          !stored,
        );
      }
    } catch (err) {
      if (saving) {
        retry.onclick = () => handleImport(file, targetCharId, restore);
        retry.hidden = false;
      }
      showFilesFeedback((restore ? tr('edit.restore') : tr('files.importFail')) + ' ・ ' + explain(err), true);
    }
  }

  function sampleTimelineMotion() {
    if (timelinePose) {
      motion = $('enabled').checked
        ? timeline.at(preview, state.groups, t, state.wind, looped)
        : still;
    }
  }

  function exportPngSnapshot(fileName) {
    sampleTimelineMotion();
    const canvas = makeCanvas(doc.w, doc.h);
    const context = canvas.getContext('2d');
    if (aligning) {
      const original = $('layerOriginal').checked;
      layerStage.draw(context, original ? {} : state.layers, original ? null : part.value, 1, false, original ? null : state.layerOrder);
    } else {
      render(context, stagePose(), motion, state.layers, state.rig, {}, state.warps, state.layerOrder);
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
    const { scale, tx, ty, originY } = stageCamera(view, w, h, aligning ? neutral : stagePose(), top);
    lastCamera = { ratio, scale, tx, ty, originY };
    c.clearRect(0, 0, w, h);
    c.save();
    c.translate(tx, ty);
    c.scale(scale, scale);
    c.translate(-doc.w / 2, -originY);
    if (aligning) {
      const original = $('layerOriginal').checked;
      layerStage.draw(c, original ? {} : state.layers, original ? null : part.value,
        ratio / scale, $('layerGuides').checked, original ? null : state.layerOrder);
      c.restore();
      return;
    }
    const result = render(
      c,
      stagePose(),
      motion,
      state.layers,
      state.rig,
      {
        bones: $('bones').checked,
        pixelRatio: ratio,
        physicsGroup: activeTab === 'physics' && $('physicsBones').checked ? group.value : null,
        contacts: activeTab === 'physics' && $('physicsContacts').checked,
        mesh:
          $('mesh').checked &&
          ($('surface').value === 'all' || $('surface').value),
        warp:
          activeTab === 'warp' && $('showWarp').checked
            ? {
                id: warpTarget.value,
                hover: warpHover,
                active: warpDrag ? warpDrag.idx : -1,
              }
            : null,
      },
      state.warps,
      state.layerOrder,
    );
    lastHead = result.matrices.head;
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
    if (mode === 'idle') {
      pose = idler.step(pose, dt, idleTime, state.idle, state.keyframes);
    } else if (mode === 'play') {
      t += dt;
      if (t >= preview.duration) {
        t %= preview.duration;
        looped = true;
      }
      pose = preview.sample(t);
    } else if (mode === 'mouse') {
      if (recorder.isBusy) pose = { ...custom.sample(t), wind: manualWind, ...movedByMouse() };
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
      const tSec = now * 0.001;
      const fast = Math.min(1, realDt * 18);
      const step = (k) =>
        camOpts.smooth
          ? camFilters[k].filter(camTarget[k], tSec)
          : (pose[k] ?? 0) + (camTarget[k] - (pose[k] ?? 0)) * fast;
      for (const k of Object.keys(camFilters)) pose[k] = step(k);
      pose.happyEye = camTarget.happyEye;
      pose.breath = camIdleActive
        ? idlePose(tSec, state.idle, state.keyframes).breath
        : (Math.sin(now * 0.002) + 1) * 0.5;
    }
    if (micActive) speak(realDt);
    return micActive || !['manual', 'paused'].includes(mode);
  }

  function speak(realDt) {
    updateMicLipSync(realDt);
    if (mode === 'camera') {
      if (micOpen > pose.open) pose.open = micOpen;
      if (micOpen > 0.12 && micOpen >= (camTarget.open ?? 0) * 0.85) {
        pose.round = clamp(Math.max(pose.round, micRound), 0, 1);
        pose.mouthW = clamp((pose.mouthW ?? 0) + micWidth * 0.55, -1, 1);
      }
    } else if (mode === 'play') {
      pose.open = clamp(Math.max(pose.open, micOpen), 0, 1);
      if (micOpen > 0.12) pose.round = clamp(Math.max(pose.round, micRound), 0, 1);
    } else {
      pose.open = micOpen;
      pose.round = micRound;
      pose.mouthW = micWidth;
    }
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
          ? dyn.step(stagePose(), state.groups, physicsDt, true, state.wind)
          : still;
      }
      invalidate();
    }
    if (overlaid) invalidate();
    if (!dirty) return;
    sampleTimelineMotion();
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
    const realDt = Math.min(elapsed, 0.1);
    recorder.advance(realDt);
    if (recorder.isBusy) t = recorder.seconds;
    const hasMoved = movePose(now, realDt);
    const base = needsBlinks() ? withBlinks() : pose;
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
    live?.translate();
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
  requestAnimationFrame(frame);
}

main().catch((err) => {
  $('status').textContent = DICT.ja['status.loadFail'] + (DICT.ja[err.message] ?? err.message);
  console.error(err);
});
