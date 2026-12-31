import { runInNewContext } from 'node:vm';

// Enough of a browser to run the worker that looks for a body or for hands. Messages wait
// until a test delivers them, and `library` stands for what it loads from the
// network.
export function createWorkers(library) {
  const workers = [],
    pictures = [];
  class Worker {
    constructor([text]) {
      this.isStopped = false;
      this.queue = [];
      this.scope = {
        importLibrary: async (url) => ((this.imported = url), library),
        postMessage: (data) => this.queue.push(data),
      };
      // Scripts in a sandbox cannot import anything by themselves.
      runInNewContext(text.replace('import(', 'importLibrary('), this.scope);
      workers.push(this);
    }
    postMessage(data, moved = []) {
      this.moved = moved;
      this.scope.onmessage({ data });
    }
    terminate() {
      this.isStopped = true;
    }
  }
  const globals = {
    Worker,
    URL: { createObjectURL: (blob) => blob.parts },
    Blob: class { constructor(parts) { this.parts = parts; } },
    async createImageBitmap(video) {
      if (video.isBroken) throw new Error('no picture');
      const picture = { of: video, isClosed: false, close: () => (picture.isClosed = true) };
      pictures.push(picture);
      return picture;
    },
  };
  // Lets everything happen that waits for nothing but itself.
  async function settle() {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      for (const worker of workers)
        for (const data of worker.queue.splice(0)) worker.onmessage({ data });
    }
  }
  return { workers, pictures, globals, settle };
}

// The part of MediaPipe that is used. `seen.body` is what stands in front of the
// camera, as points, `seen.hands` are the hands there as handSeen makes them, and
// `seen.error` goes wrong. It takes as long to load as `seen.loading` does. The
// model of the hands has a `handsOffline` of its own.
export function createPoseLibrary(seen) {
  const landmarker = {
    detectForVideo(picture, now) {
      if (seen.error) throw new Error(seen.error);
      seen.looks = [...(seen.looks ?? []), now];
      return { landmarks: seen.body ? [seen.body] : [] };
    },
  };
  const recognizer = {
    recognizeForVideo(picture, now) {
      if (seen.handError) throw new Error(seen.handError);
      seen.handLooks = [...(seen.handLooks ?? []), now];
      const hands = seen.hands ?? [];
      return {
        landmarks: hands.map(({ points }) => points),
        worldLandmarks: hands.map(({ world }) => world),
        gestures: hands.map(({ name, score }) => [{ categoryName: name, score }]),
        handednesses: hands.map(({ side }) => [{ categoryName: side, score: 0.9 }]),
      };
    },
  };
  return {
    GestureRecognizer: {
      async createFromOptions(files, options) {
        await seen.loading;
        if (seen.handsOffline) throw new Error('no hands');
        seen.handOptions = { ...options, files };
        return recognizer;
      },
    },
    FilesetResolver: { forVisionTasks: async (path) => ({ path }) },
    PoseLandmarker: {
      async createFromOptions(files, options) {
        await seen.loading;
        if (seen.isOffline) throw new Error('offline');
        seen.options = { ...options, files };
        return landmarker;
      },
    },
  };
}
