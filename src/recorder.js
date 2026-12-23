import { duration, tracks } from './keyframes.js';
import { Take, toTracks } from './take.js';

const $ = (id) => document.getElementById(id);
// Seconds to get into position.
const COUNTDOWN = 3;

// What each source moves. The other tracks play along and keep their keys.
export const MOVED = {
  camera: tracks.map(([name]) => name),
  mouse: ['yaw', 'pitch', 'roll', 'gaze', 'gazeY', 'breath'],
};

// Records what the camera or the mouse does and puts it on the timeline.
// `prepare` makes room for a take and returns the way back.
export function createRecorder({ tr, read, save, prepare, turnOn, isReady, onChange, report }) {
  const button = $('recordStart'),
    sources = [...$('recordSources').children];
  let phase = 'off',
    source = 'camera',
    goBack = null,
    take = null,
    seconds = 0,
    left = 0;

  function show() {
    const isBusy = phase !== 'off',
      isRunning = phase === 'recording';
    button.classList.toggle('on', isBusy);
    $('recordLabel').textContent = tr(isRunning ? 'rec.stop' : isBusy ? 'rec.cancel' : 'rec.start');
    for (const item of sources) {
      item.classList.toggle('on', item.dataset.source === source);
      item.disabled = isBusy;
    }
    $('keyBoard').inert = isBusy;
    $('stage').classList.toggle('is-recording', isRunning);
    $('recordCount').hidden = !isBusy || isRunning;
    $('recordHint').textContent = tr(
      phase === 'waiting' ? 'rec.waiting' : source === 'camera' ? 'rec.counting' : 'rec.toStage',
    );
    showCount();
  }

  function showCount() {
    $('recordNumber').textContent = phase === 'counting' ? String(Math.ceil(left)) : '';
  }

  function enter(next) {
    phase = next;
    show();
    onChange();
  }

  function start() {
    goBack = prepare(source);
    seconds = 0;
    enter('waiting');
    turnOn(source);
  }

  // Returns whether there is a new take on the timeline.
  function finish(isKept) {
    const poses = isKept && phase === 'recording' ? take.poses : null;
    take = null;
    if (phase !== 'off') enter('off');
    if (poses) save(toTracks(poses, MOVED[source], read()));
    return !!poses;
  }

  function stop(isKept = true) {
    if (phase === 'off') return;
    const isNew = finish(isKept);
    goBack();
    if (isNew) report('rec.done');
  }

  function choose(next) {
    if (phase !== 'off') return;
    source = next;
    show();
  }

  button.onclick = () => (phase === 'off' ? start() : stop());
  for (const item of sources) item.onclick = () => choose(item.dataset.source);

  return {
    get isBusy() {
      return phase !== 'off';
    },
    get isRunning() {
      return phase === 'recording';
    },
    get seconds() {
      return seconds;
    },
    get status() {
      return tr('rec.' + phase);
    },
    choose,
    stop,
    cancel: () => stop(false),
    // Something else takes over the pose. What was recorded up to now counts.
    leave(mode) {
      if (mode !== source) finish(true);
    },
    // Goes before the pose moves, because the other tracks play along with it.
    advance(dt) {
      if (phase === 'recording') seconds = Math.min(duration, seconds + dt);
      else if (phase === 'counting') {
        left -= dt;
        if (left > 0) return showCount();
        take = new Take();
        enter('recording');
      } else if (phase === 'waiting' && isReady(source)) {
        left = COUNTDOWN;
        enter('counting');
      }
    },
    add(pose) {
      if (phase !== 'recording') return;
      take.add(seconds * 100, pose);
      if (seconds === duration) stop();
    },
    // The space bar presses the button from anywhere, and Escape drops the take.
    onKey(event) {
      const isStop = event.key === ' ' && event.target !== button;
      if (phase === 'off' || (!isStop && event.key !== 'Escape')) return;
      event.preventDefault();
      event.stopPropagation();
      stop(isStop);
    },
    translate: show,
  };
}
