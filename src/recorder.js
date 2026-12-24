import { duration, tracks, untracked, upperBody } from './keyframes.js';
import { Take, toTracks } from './take.js';

const $ = (id) => document.getElementById(id);
// Seconds to get into position.
const COUNTDOWN = 3;

const BY_MOUSE = ['yaw', 'pitch', 'roll', 'gaze', 'gazeY', 'breath'];
const BY_CAMERA = tracks.map(([name]) => name);
const BY_FACE = BY_CAMERA.filter((name) => !upperBody.includes(name));

/**
 * What a source moves. The other tracks play along and keep their keys.
 * @param {'camera' | 'mouse'} source
 * @param {{ hasBody?: boolean, hands?: string[] }} take
 *   whether the camera has seen a body, and what stays as it was chosen by hand
 * @returns {string[]} the names of the tracks
 */
export function movedBy(source, { hasBody = false, hands = [] } = {}) {
  if (source === 'camera' && hasBody) return BY_CAMERA;
  return [...(source === 'mouse' ? BY_MOUSE : BY_FACE), ...hands];
}

// Records what the camera or the mouse does and puts it on the timeline.
// `prepare` makes room for a take and returns the way back, which gets the names
// of the tracks that the source has moved. `seesBody` tells whether the camera
// shows somebody down to the shoulders.
export function createRecorder({ tr, read, save, prepare, seesBody, turnOn, isReady, onChange, report }) {
  const button = $('recordStart'),
    sources = [...$('recordSources').children];
  let phase = 'off',
    source = 'camera',
    goBack = null,
    take = null,
    hasBody = false,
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
    hasBody = false;
    seconds = 0;
    enter('waiting');
    turnOn(source);
  }

  // What does not play along. A hand stays as it was chosen, unless the timeline has keys for it.
  const listMoved = () => movedBy(source, { hasBody, hands: untracked.filter((name) => !read()?.[name]?.length) });

  // Returns whether there is a new take on the timeline.
  function finish(isKept) {
    const poses = isKept && phase === 'recording' ? take.poses : null;
    take = null;
    if (phase !== 'off') enter('off');
    if (poses) save(toTracks(poses, listMoved(), read()));
    return !!poses;
  }

  function stop(isKept = true) {
    if (phase === 'off') return;
    const moved = listMoved(),
      isNew = finish(isKept);
    goBack(moved);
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
    // Until the camera has seen a body, that of the timeline plays along. From
    // then on the take has it, also when it is out of view again.
    get hasBody() {
      return hasBody;
    },
    get moved() {
      return listMoved();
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
      hasBody ||= seesBody();
      if (phase === 'recording') seconds = Math.min(duration, seconds + dt);
      else if (phase === 'counting') {
        left -= dt;
        if (left > 0) return showCount();
        take = new Take();
        // Whatever was in view before does not count.
        hasBody = seesBody();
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
