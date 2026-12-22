import { packPose, splitDocument } from './live-protocol.js';

// Milliseconds between two poses. Display timestamps wander, hence the slack.
const POSE_GAP = 1000 / 60;
const LOW_GAP = 1000 / 30;
const GAP_SLACK = 3;
// An output moves by itself after two seconds of silence. A pose that does not
// change only has to prevent that.
const REST_GAP = 500;
// An output with this many unanswered messages is behind. More poses would only
// arrive late.
const MOST_WAITING = 4;

// The artwork goes first, because the settings name the artwork they belong to.
const KINDS = ['character', 'settings'];

// Delivers to one output, which is anything with send(message). The answer may
// be a promise for the arrival.
function connect(output, documents, isCurrent) {
  const sent = {};
  let waiting = 0,
    busy = false,
    running;

  async function post(message) {
    waiting++;
    try {
      await output.send(message);
    } finally {
      waiting--;
    }
  }

  const next = () => {
    const kind = KINDS.find((name) => documents[name] && documents[name] !== sent[name]);
    return kind && { kind, document: documents[kind] };
  };

  // Newer settings wait for the end of an upload, so that edits cannot hold up
  // the artwork. Newer artwork replaces the upload.
  async function upload({ kind, document }) {
    for (const part of document.parts) {
      if (!isCurrent() || documents[kind] !== document) return;
      await post(part);
    }
    sent[kind] = document;
  }

  async function work() {
    busy = true;
    try {
      for (let job = next(); job && isCurrent(); job = next()) await upload(job);
    } catch {
      // The connection is gone. The rest follows with the next repeat.
    }
    busy = false;
  }

  return {
    // The promise is for the arrival of everything there is to send.
    deliver() {
      if (!busy) running = work();
      return running;
    },
    // Whatever gets lost here is soon outdated anyway.
    tell: (message) => void post(message).catch(() => {}),
    get isBehind() {
      return waiting >= MOST_WAITING;
    },
  };
}

// Keeps every output in step with the editor.
export function createLiveLink() {
  const links = new Map();
  const documents = { character: null, settings: null };
  const texts = { character: null, settings: null };
  let options = {},
    poseAt = -Infinity,
    lastPose = '';

  function tellOptions(output, link, { background, ...rest } = options) {
    link.tell({ type: 'options', ...rest, ...(background && !output.transparent && { background }) });
  }

  return {
    get size() {
      return links.size;
    },
    // Also starts over with an output whose page was loaded again. The commands
    // are those that it has missed.
    add(output, commands = []) {
      const link = connect(output, documents, () => links.get(output) === link);
      links.set(output, link);
      tellOptions(output, link);
      commands.forEach(link.tell);
      link.deliver();
    },
    remove: (output) => links.delete(output),
    setOptions(change) {
      options = { ...options, ...change };
      links.forEach((link, output) => tellOptions(output, link, change));
    },
    // Null stands for the built-in artwork, which every output has already.
    setDocument(kind, text) {
      if (texts[kind] === text) return;
      texts[kind] = text;
      documents[kind] = text === null ? null : { parts: splitDocument(text) };
      links.forEach((link) => link.deliver());
    },
    arrival: () => Promise.all([...links.values()].map((link) => link.deliver())),
    // A page that OBS loaded in the meantime knows nothing about the options.
    // It remembers its view, though, and a hotkey may have changed that since.
    repeat() {
      const { view, ...rest } = options;
      links.forEach((link, output) => {
        tellOptions(output, link, rest);
        link.deliver();
      });
    },
    command: (message) => links.forEach((link) => link.tell(message)),
    pose(pose, now) {
      if (!links.size || now - poseAt < (options.low ? LOW_GAP : POSE_GAP) - GAP_SLACK) return;
      const packed = packPose(pose),
        text = JSON.stringify(packed);
      if (text === lastPose && now - poseAt < REST_GAP) return;
      poseAt = now;
      lastPose = text;
      for (const link of links.values()) if (!link.isBehind) link.tell({ type: 'pose', pose: packed });
    },
  };
}
