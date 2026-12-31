import { NO_EXPRESSION } from './expressions.js';
import { createLiveLink } from './live-link.js';
import {
  LIVE_EVENT,
  characterDocument,
  documentId,
  isOutputUrl,
  pageAddress,
  readMessage,
  settingsDocument,
} from './live-protocol.js';
import { createLiveVoice } from './live-voice.js';
import { createObsClient } from './obs-client.js';
import { createObsOutput } from './obs-output.js';
import { createOutputWindow } from './output-window.js';
import { BUILTIN_CHARACTER_ID } from './storage.js';

// Milliseconds between two versions of the settings while a slider moves.
const EDIT_GAP = 150;
const REPEAT_TIME = 2000;
// The page has to unpack a new character before it can show it.
const UNPACK_TIME = 1000;
// OBS needs a few frames to take an old page off the screen.
const OPEN_TIME = 300;
// OBS tells that a source is gone before it really is, and a busy computer takes longer.
const REMOVE_TIME = 500;
// Looks at a page that will most likely stay empty.
const RESTART_CHECKS = 8;
const NOTHING = { error: null, notice: null, source: null, picture: null };

// Everything between the editor and its outputs. `read` gives the project of a
// custom character (or null), its settings and the tracks of the timeline.
export function createLiveSession({
  window,
  performer,
  read,
  isBlank,
  onChange,
  onCalibrate,
  createClient = createObsClient,
}) {
  const link = createLiveLink();
  // What becomes of the voice is told by `voice` of ./obs-output.js.
  const state = { obs: { ...NOTHING, state: 'off' }, window: false, voice: null };
  const options = {};
  const stale = { character: true, settings: true };
  let characterId = BUILTIN_CHARACTER_ID,
    editTimer = null,
    repeatTimer = null,
    watching = 0,
    // Whether the page in OBS was there when everything was sent. OBS does not
    // tell what becomes of a message.
    isTold = false,
    opening = Promise.resolve(),
    // The source that OBS opened last, whose page takes the longest.
    newest = null,
    needsRestart = false;

  const client = createClient({ onState: changeObs, onEvent: (type, data) => events[type]?.(data) });
  const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const obs = createObsOutput({ request: client.request, page: pageAddress(window), isBlank, wait });
  const voice = createLiveVoice({ obs, isThere: () => isTold, now: () => window.performance.now() });
  const popup = createOutputWindow({
    window,
    onChange(change) {
      state.window = change === 'open';
      if (state.window) attach(popup);
      else detach(popup);
      onChange();
    },
  });

  // Reading and naming the artwork takes a moment, so an edit leaves it alone.
  function refresh() {
    editTimer = null;
    if (stale.character) {
      const project = read.character();
      const text = project && characterDocument(project);
      characterId = text ? documentId(text) : BUILTIN_CHARACTER_ID;
      link.setDocument('character', text);
    }
    if (stale.settings) link.setDocument('settings', settingsDocument(characterId, read.settings()));
    stale.character = stale.settings = false;
  }

  async function sendEdits() {
    const isNew = stale.character;
    refresh();
    if (!isNew) return;
    // The picture in the panel is still that of the last character.
    await link.arrival();
    await wait(UNPACK_TIME);
    watch();
  }

  // An output may still show a face from an earlier connection.
  function attach(output) {
    window.clearTimeout(editTimer);
    refresh();
    link.add(output, [{ type: 'stop' }, ...performer.state]);
    repeatTimer ??= window.setInterval(() => {
      popup.check();
      link.repeat();
    }, REPEAT_TIME);
  }

  function detach(output) {
    link.remove(output);
    if (link.size) return;
    window.clearInterval(repeatTimer);
    repeatTimer = null;
  }

  function changeObs(next, error = null) {
    watching++;
    state.obs = { ...NOTHING, state: next, error };
    state.voice = null;
    // A lost connection mostly means that OBS has been closed.
    needsRestart = false;
    if (next === 'ready') {
      isTold = false;
      attach(obs);
      watch();
    } else detach(obs);
    onChange();
  }

  function report(notice, details) {
    state.obs = { ...NOTHING, state: state.obs.state, notice, ...details };
    onChange();
  }

  // The character is on screen whether OBS answers this or not.
  const findVoice = () => obs.voice().catch(() => null);

  // Follows the source that is on screen until it shows the character. Only then
  // is the page certain to be there, and it may have missed what was sent before.
  async function follow(isCurrent) {
    await opening;
    const names = await obs.find();
    const [showing, sound] = await Promise.all([obs.showing(names), findVoice()]);
    if (!isCurrent()) return;
    state.voice = sound;
    if (!names.length) return report('none');
    if (!showing.length) return report('elsewhere', { source: names[0] });
    const source = showing.includes(newest) ? newest : showing[0];
    report('checking', { source, picture: source === state.obs.source ? state.obs.picture : null });
    const onBlank = (isLate) => {
      isTold = false;
      if (isLate) report(needsRestart ? 'restart' : 'blank', { source });
    };
    const picture = await obs.picture(source, isCurrent, onBlank, needsRestart ? RESTART_CHECKS : undefined);
    if (!isCurrent()) return;
    needsRestart = false;
    if (!isTold) {
      link.add(obs, performer.state);
      voice.restart();
    }
    isTold = true;
    report('shown', { source, picture });
  }

  async function guard(act) {
    const turn = ++watching;
    try {
      await act(() => turn === watching);
    } catch (err) {
      // The state of the connection says more than a request that it cut off.
      if (turn === watching && state.obs.state === 'ready') report('failed', { detail: err.message });
    }
  }
  const watch = () => guard(follow);
  // For everything that makes OBS open the page anew. The old picture stays for
  // a moment, and nobody else may take it for the new one either.
  const load = (act) =>
    guard(async (isCurrent) => {
      report('checking');
      isTold = false;
      const opened = Promise.resolve(act?.()).then(() => wait(OPEN_TIME));
      opening = Promise.all([opening, opened.catch(() => {})]);
      await opened;
      await follow(isCurrent);
    });

  // Something else in OBS may have changed what viewers hear.
  async function checkVoice() {
    const sound = await findVoice();
    if (state.obs.state !== 'ready') return;
    state.voice = sound;
    onChange();
  }

  function setVoice(isOn) {
    // It takes OBS a moment, but nobody has to see the old choice again.
    state.voice = isOn ? 'on' : 'off';
    return load(() => obs.setVoice(isOn).finally(checkVoice));
  }

  async function addToScene() {
    needsRestart ||= await obs.needsRestart();
    await obs.addToScene();
  }

  const watchOutput = ({ inputName, inputSettings }) => {
    if (!isOutputUrl(inputSettings?.url)) return;
    newest = inputName;
    load();
  };
  const events = {
    CustomEvent({ [LIVE_EVENT]: raw }) {
      const message = readMessage(raw);
      if (message) perform(message);
    },
    // The sources of another collection come without an event of their own.
    CurrentSceneCollectionChanged: () => load(),
    InputCreated(input) {
      watchOutput(input);
      checkVoice();
    },
    InputSettingsChanged: watchOutput,
    InputRemoved({ inputName }) {
      if (inputName === state.obs.source) watch();
      else wait(REMOVE_TIME).then(checkVoice);
    },
    InputMuteStateChanged: checkVoice,
    // A source that shows up may have been closed by OBS until now.
    InputShowStateChanged: ({ inputName, videoShowing }) => {
      const isSearching = ['none', 'elsewhere', 'blank'].includes(state.obs.notice);
      if (inputName === state.obs.source || (videoShowing && isSearching)) watch();
    },
  };

  function setOptions(change) {
    Object.assign(options, change);
    link.setOptions(change);
    onChange();
  }

  // Runs a command in the preview and in every output. The outputs get the
  // result, so that a toggle does the same everywhere.
  const commands = {
    expression({ name, toggle, seconds }) {
      if (!performer.expression(name, { toggle, seconds })) return;
      const result = performer.expressionName ?? NO_EXPRESSION;
      link.command({ type: 'expression', name: result, ...(seconds && { seconds }) });
    },
    action({ name, loop }) {
      performer.tracks = read.tracks();
      if (performer.action(name, { loop })) link.command({ type: 'action', name, ...(loop && { loop }) });
    },
    params({ values, seconds }) {
      performer.params(values, seconds);
      link.command({ type: 'params', values, seconds });
    },
    stop() {
      performer.stop();
      link.command({ type: 'stop' });
    },
    view: ({ name }) => setOptions({ view: name }),
    calibrate: () => onCalibrate(),
  };
  function perform(message) {
    commands[message.type]?.(message);
    onChange();
  }

  return {
    state,
    options,
    get active() {
      return link.size > 0;
    },
    get isLow() {
      return link.size > 0 && !!options.low;
    },
    connect: client.connect,
    disconnect: client.disconnect,
    addToScene: () => load(addToScene),
    reload: () => load(obs.reload),
    /** Says lines in OBS as long as viewers hear them there. */
    voice: { say: voice.say, hush: voice.hush },
    setVoice,
    openWindow: popup.open,
    setOptions,
    perform,
    pose: link.pose,
    // The next pose comes from somewhere else.
    cut: () => link.command({ type: 'cut' }),
    // Call this after a change of the character or of its settings.
    changed(kind) {
      stale[kind] = true;
      if (kind === 'character') stale.settings = true;
      if (link.size) editTimer ??= window.setTimeout(sendEdits, EDIT_GAP);
    },
  };
}
