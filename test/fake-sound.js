// Enough of Web Audio to play something. A test moves the time and decides when a sound is over.
export function createSound({ state = 'running', latency = 0 } = {}) {
  const contexts = [];
  class AudioContext {
    constructor() {
      Object.assign(this, {
        state, currentTime: 0, outputLatency: latency, destination: 'speakers', sources: [], hums: [], resumed: 0, suspended: 0,
      });
      contexts.push(this);
    }
    async resume() {
      this.resumed++;
      if (this.isBlocked) await new Promise(() => {});
      this.state = 'running';
    }
    async suspend() {
      this.suspended++;
      this.state = 'suspended';
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { channels, length, sampleRate, data, copyToChannel: (samples) => data.set(samples) };
    }
    createGain() {
      const gain = { gain: { value: 1 }, connect: (to) => (gain.to = to), disconnect: () => (gain.to = null) };
      return gain;
    }
    createConstantSource() {
      const hum = { offset: { value: 1 }, connect: (to) => (hum.to = to), start: () => (hum.isOn = true) };
      this.hums.push(hum);
      return hum;
    }
    createBufferSource() {
      const source = {
        connect: (to) => (source.to = to),
        start: (at) => (source.startedAt = at),
        stop: () => (source.isStopped = true),
        end: () => source.onended?.({}),
      };
      this.sources.push(source);
      return source;
    }
  }
  return { AudioContext, contexts };
}
