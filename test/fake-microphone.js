/**
 * A browser with a microphone that plays a sound. A test says how much of it has come in so far.
 *
 * @param {Float32Array} sound
 * @param {{ rate?: number, state?: string, refuse?: Error }} options
 */
export function createMicrophones(sound = new Float32Array(0), { rate = 48000, state = 'running', refuse } = {}) {
  const contexts = [],
    streams = [],
    asked = [];

  class AudioContext {
    constructor() {
      Object.assign(this, { sampleRate: rate, currentTime: 0, state, isClosed: false });
      contexts.push(this);
    }
    async resume() {
      this.state = 'running';
    }
    async close() {
      this.isClosed = true;
    }
    createMediaStreamSource(stream) {
      return { connect: (node) => (node.source = stream) };
    }
    createAnalyser() {
      const context = this;
      return {
        fftSize: 2048,
        getFloatTimeDomainData(samples) {
          const end = Math.round(context.currentTime * rate);
          for (let n = 0; n < samples.length; n++) samples[n] = sound[end - samples.length + n] ?? 0;
        },
      };
    }
  }

  function openStream() {
    // Whoever unplugs a microphone calls `end`.
    const track = {
      isStopped: false,
      stop: () => (track.isStopped = true),
      end: () => {},
      addEventListener: (type, act) => type === 'ended' && (track.end = act),
    };
    streams.push(track);
    return { getTracks: () => [track] };
  }

  const navigator = {
    mediaDevices: {
      async getUserMedia(wish) {
        asked.push(wish);
        if (refuse) throw refuse;
        return openStream();
      },
    },
  };
  return { browser: { AudioContext, navigator }, contexts, streams, asked };
}
