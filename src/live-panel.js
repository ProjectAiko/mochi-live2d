import { createFaceBar } from './face-bar.js';
import { hotkeyScript } from './hotkey-script.js';
import { createKeyList } from './key-list.js';
import { hasKeys } from './keyframes.js';
import { BACKGROUNDS, VIEWS, outputUrl, pageAddress, pageRequest } from './live-protocol.js';
import { createLiveSession } from './live-session.js';

const PREFS_KEY = 'mochi-live-v1';
const DEFAULTS = { address: '127.0.0.1:4455', view: 'bust', low: false, background: 'green' };
const LONGEST_ADDRESS = 200;
const COPIED_TIME = 1600;
const GUIDE = 'https://github.com/ProjectAiko/mochi-live2d/blob/main/docs/';
const GUIDE_FOLDERS = { ja: '', en: 'en/', 'zh-TW': 'zh-TW/', 'zh-CN': 'zh-CN/' };
// What another program sends with a CallVendorRequest.
const [, EXAMPLE] = pageRequest({ type: 'expression', name: 'smile' });

// The password is never stored here. The browser offers to keep it.
function readPrefs(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage.getItem(PREFS_KEY));
  } catch {
    // Damaged or blocked storage only costs the last choices.
  }
  const pick = (key, isValid) => (saved && isValid(saved[key]) ? saved[key] : DEFAULTS[key]);
  return {
    address: pick('address', (v) => typeof v === 'string' && v.length <= LONGEST_ADDRESS),
    view: pick('view', (v) => VIEWS.includes(v)),
    low: pick('low', (v) => typeof v === 'boolean'),
    background: pick('background', (v) => Object.hasOwn(BACKGROUNDS, v)),
  };
}

const isBlank = (makeCanvas) => async (url) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = makeCanvas(image.width, image.height),
    context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return data.every((value, i) => i % 4 < 3 || value === 0);
};

// The live tab and the light in the toolbar. `editor` is what the tab needs to
// know about the rest of the page.
export function createLivePanel({ $, tr, window, storage, makeCanvas, performer, keys, editor }) {
  const prefs = readPrefs(storage);
  let shownFace, shownAction, shownView, wasActive = false;

  const session = createLiveSession({
    window,
    performer,
    read: editor.read,
    isBlank: isBlank(makeCanvas),
    onChange: sync,
    onCalibrate: editor.calibrate,
  });
  const faces = createFaceBar({
    bar: $('liveExpressions'), key: 'name',
    press: (name) => session.perform({ type: 'expression', name, toggle: true }),
  });
  const syncKeyList = createKeyList({ box: $('keyList'), keys, tr });

  function save(change) {
    Object.assign(prefs, change);
    try {
      storage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // The choice still counts until the page is closed.
    }
  }

  function message({ state, error, notice, source, detail }) {
    if (error) return tr('live.error.' + error);
    if (state === 'asking') return tr('live.notice.asking');
    if (state !== 'ready' || !notice) return '';
    const isFile = window.location.protocol === 'file:';
    const key = notice === 'blank' && isFile ? 'blankFile' : notice;
    return tr('live.notice.' + key, { source, detail });
  }

  function syncObs() {
    const { obs } = session.state;
    const isOpen = obs.state === 'ready' || obs.state === 'retrying';
    for (const id of ['obsState', 'liveBtn']) $(id).setAttribute('data-state', obs.state);
    if (session.active) $('liveBtn').setAttribute('data-state', 'ready');
    $('obsStateText').textContent = tr('live.state.' + obs.state);
    $('obsForm').hidden = $('obsWhere').hidden = isOpen;
    $('obsReady').hidden = !isOpen;
    $('obsConnect').disabled = obs.state === 'connecting';
    $('obsAdd').disabled = $('obsReload').disabled = obs.state !== 'ready' || obs.notice === 'checking';
    $('obsMessage').textContent = message(obs);
    $('obsView').hidden = !$('obsMessage').textContent;
    $('obsView').classList.toggle('is-error', !!obs.error || ['blank', 'restart', 'failed'].includes(obs.notice));
    $('obsPicture').hidden = !obs.picture;
    if (obs.picture) $('obsPicture').src = obs.picture;
  }

  // The line below the choice tells where viewers hear the voice that is chosen at the moment.
  function syncVoice() {
    const { voice, obs } = session.state;
    $('obsVoice').hidden = !voice;
    if (!voice) return;
    const { name, isMade } = editor.voice();
    $('obsSpeaks').checked = voice !== 'off';
    $('obsSpeaks').disabled = obs.notice === 'checking';
    $('obsVoiceAbout').textContent = tr('live.voice.' + (isMade ? voice : 'system'), { name });
  }

  function syncChoices() {
    const { view, low, background } = session.options;
    const mark = (id, key, value) => {
      for (const button of $(id).children) button.classList.toggle('on', button.dataset[key] === value);
    };
    mark('liveViews', 'view', view);
    mark('liveBackdrops', 'background', background);
    $('liveLow').checked = !!low;
    $('liveUrl').value = outputUrl(pageAddress(window));
    $('liveGuide').href = GUIDE + GUIDE_FOLDERS[editor.lang()] + 'OBS.md';
    $('liveAiko').hidden = !editor.isBuiltIn();
    if (view === shownView) return;
    shownView = view;
    editor.onView();
  }

  function syncReactions(isForced) {
    const { expressionName, actionName } = performer;
    if (!isForced && expressionName === shownFace && actionName === shownAction) return;
    shownFace = expressionName;
    shownAction = actionName;
    faces.show(shownFace);
    for (const button of $('liveActions').children) button.classList.toggle('on', button.dataset.name === shownAction);
    editor.onExpression();
  }

  function syncFaces() {
    faces.sync(editor.read.faces(), keys.labels);
    syncKeyList();
  }

  function syncTracks() {
    const button = [...$('liveActions').children].find(({ dataset }) => dataset.name === 'timeline');
    if (button) button.disabled = !hasKeys(editor.read.tracks());
  }

  function sync() {
    syncObs();
    syncVoice();
    syncChoices();
    syncTracks();
    syncReactions(true);
    if (wasActive === session.active) return;
    wasActive = session.active;
    editor.setActive(wasActive);
  }

  function choose(change) {
    save(change);
    session.setOptions(change);
  }

  async function copy(text, button, field) {
    try {
      await window.navigator.clipboard.writeText(text);
    } catch {
      // Without permission the text is at least selected for a copy by hand.
      field?.select?.();
      return;
    }
    const label = button.textContent;
    button.textContent = tr('live.copied');
    window.setTimeout(() => (button.textContent = label), COPIED_TIME);
  }

  function bind() {
    $('obsAddress').value = prefs.address;
    $('obsForm').onsubmit = (event) => {
      event.preventDefault();
      const address = $('obsAddress').value.trim() || DEFAULTS.address;
      save({ address });
      session.connect(address, $('obsPassword').value);
    };
    $('obsLeave').onclick = () => session.disconnect();
    $('obsAdd').onclick = () => session.addToScene();
    $('obsReload').onclick = () => session.reload();
    $('obsSpeaks').onchange = () => session.setVoice($('obsSpeaks').checked);

    for (const button of $('liveActions').children)
      button.onclick = () => session.perform({ type: 'action', name: button.dataset.name });
    $('liveClear').onclick = () => session.perform({ type: 'stop' });

    for (const button of $('liveViews').children)
      button.onclick = () => choose({ view: button.dataset.view });
    for (const button of $('liveBackdrops').children)
      button.onclick = () => choose({ background: button.dataset.background });
    $('liveLow').onchange = () => choose({ low: $('liveLow').checked });

    $('liveWindow').onclick = () => {
      $('liveBlocked').hidden = session.openWindow();
    };
    $('liveKeys').onclick = () =>
      editor.download(new Blob([hotkeyScript(tr, editor.read.faces())], { type: 'text/x-lua' }), 'mochi-hotkeys.lua');
    $('liveUrlCopy').onclick = () => copy($('liveUrl').value, $('liveUrlCopy'), $('liveUrl'));
    $('liveExample').textContent = JSON.stringify(EXAMPLE, null, 2);
    $('liveExampleCopy').onclick = () => copy($('liveExample').textContent, $('liveExampleCopy'));
  }

  bind();
  const { address, ...choices } = prefs;
  session.setOptions(choices);

  return {
    get isActive() {
      return session.active;
    },
    /** What the outputs show of the character. */
    get view() {
      return session.options.view;
    },
    get isLow() {
      return session.isLow;
    },
    perform: session.perform,
    /** Where viewers hear the voice of the character. */
    voice: session.voice,
    syncVoice,
    pose: session.pose,
    cut: session.cut,
    setPhysics: (physics) => session.setOptions({ physics }),
    changed(kind) {
      session.changed(kind);
      syncTracks();
      if (kind === 'character') syncChoices();
    },
    // Expressions and actions also end by themselves.
    follow: () => syncReactions(false),
    syncFaces,
    translate() {
      sync();
      syncFaces();
    },
  };
}
