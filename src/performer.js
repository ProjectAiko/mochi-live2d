import { clipFor } from './clips.js';
import { NO_EXPRESSION } from './expressions.js';
import { ARMS, MOUTH, withFace } from './face-cover.js';
import { findFace, isSameFace } from './faces.js';
import { picked, places, upperBody } from './keyframes.js';
import { clampPose } from './live-protocol.js';
import { createSettling } from './settling.js';

// The mouth belongs to speech until it has been quiet for this long.
const SPEECH_LEVEL = 0.06;
const SPEECH_HOLD = 0.4;
const SPEECH_FADE = 0.12;
// Hides the steps between values that arrive less often than frames.
const OUTSIDE_FOLLOW = 0.03;

const BODY = [...places.map(([key]) => key), ...upperBody];

// What has to be moved by something that decides about a control.
function decidersOf(key) {
  const own = ARMS.find(({ arm, hand }) => arm.includes(key) || hand.includes(key));
  return own ? [key, ...own.arm] : [key];
}

// Puts expressions, actions and outside values on top of a moving pose. Both
// the editor and the output page run one, so a command looks the same in each.
export class Performer {
  // `own` reads the faces of the character, which can change at any time.
  constructor({ own = () => [] } = {}) {
    this.own = own;
    this.tracks = undefined;
    this.time = 0;
    this.face = null;
    this.clip = null;
    this.outside = new Map();
    this.speech = 0;
    this.spokeAt = -Infinity;
    this.settling = createSettling();
  }
  get expressionName() {
    return this.face?.name ?? null;
  }
  get actionName() {
    return this.clip?.name ?? null;
  }
  // Whether something lies over the pose.
  get covers() {
    return !!this.face || !!this.clip || this.outside.size > 0;
  }
  // Also counts the moment in which a change settles.
  get active() {
    return this.covers || this.settling.isActive;
  }

  // The commands that bring another performer to the same state. What ends by
  // itself in a moment is left out.
  get state() {
    const { face, clip } = this,
      commands = [];
    if (face) {
      const seconds = face.until - this.time;
      commands.push({ type: 'expression', name: face.name, ...(seconds < Infinity && { seconds }) });
    }
    if (clip?.loop) commands.push({ type: 'action', name: clip.name, loop: true });
    return commands;
  }

  // The pose underneath is about to come from somewhere else.
  cut() {
    this.settling.cut();
  }
  expression(name, { toggle = false, seconds } = {}) {
    const found = name && name !== NO_EXPRESSION ? findFace(name, this.own()) : { id: null };
    if (!found) return false;
    const clear = !found.id || (toggle && found.id === this.expressionName);
    const until = seconds ? this.time + seconds : Infinity;
    this.face = clear ? null : { name: found.id, values: found.values, until };
    this.cut();
    return true;
  }
  action(name, { loop = false } = {}) {
    const clip = clipFor(name, this.tracks, loop);
    if (!clip) return false;
    this.clip = { ...clip, name, loop, start: this.time };
    this.cut();
    return true;
  }
  params(values, seconds = 1) {
    // Programs send these many times a second. Only the first one is a change.
    for (const [key, value] of Object.entries(values)) {
      const known = this.outside.get(key);
      if (!known) this.cut();
      this.outside.set(key, { value, shown: known?.shown ?? value, until: this.time + seconds });
    }
  }
  stop() {
    this.face = null;
    this.clip = null;
    this.outside.clear();
    this.cut();
  }

  step(dt, base) {
    this.time += dt;
    this.expire();
    return this.settling.step(dt, this.compose(base, dt));
  }

  // What `step` leads to, without the time that a change takes to settle.
  goal(base) {
    return this.compose(base, 0);
  }

  // The face on screen can be changed or deleted in the meantime.
  refresh() {
    const { name, values } = this.face,
      found = findFace(name, this.own());
    if (found?.id !== name) this.expression(null);
    else if (!isSameFace(found.values, values)) {
      this.face = { ...this.face, values: found.values };
      this.cut();
    }
  }

  expire() {
    if (this.face) this.refresh();
    if (this.face && this.time >= this.face.until) this.expression(null);
    const { clip } = this;
    if (clip && !clip.loop && this.time - clip.start >= clip.duration) {
      this.clip = null;
      this.cut();
    }
    for (const [key, { until }] of this.outside)
      if (this.time >= until) {
        this.outside.delete(key);
        this.cut();
      }
  }

  compose(base, dt) {
    if (base.open > SPEECH_LEVEL) this.spokeAt = this.time;
    const speaking = this.time - this.spokeAt < SPEECH_HOLD ? 1 : 0;
    this.speech += (speaking - this.speech) * (1 - Math.exp(-dt / SPEECH_FADE));
    if (!this.covers) return { ...base };

    let pose = { ...base };
    if (this.clip) {
      const { sample, duration, start, moves } = this.clip;
      Object.assign(pose, sample((this.time - start) % duration));
      // The body goes on doing what the streamer does, unless the timeline moves it.
      const isMoved = (key) => !!moves && decidersOf(key).some(moves);
      for (const key of BODY) if (!isMoved(key)) pose[key] = base[key];
    }
    if (this.face) pose = withFace(pose, this.face.values);
    if (this.face || this.clip)
      for (const key of MOUTH) pose[key] += (base[key] - pose[key]) * this.speech;
    const follow = 1 - Math.exp(-dt / OUTSIDE_FOLLOW);
    for (const [key, item] of this.outside) {
      item.shown = picked.includes(key) ? item.value : item.shown + (item.value - item.shown) * follow;
      pose[key] = item.shown;
    }
    return clampPose(pose);
  }
}
