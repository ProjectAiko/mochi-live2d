import { runInNewContext } from 'node:vm';
import { createCamera, seenOf } from './fake-camera.js';

// Enough of a browser to run the worker that looks for a face, a body or hands. Messages wait
// until a test delivers them, and `library` stands for what it loads from the
// network. A worker that waits too long is told so by one of its `timers`.
export function createWorkers(library) {
  const workers = [],
    pictures = [];
  class Worker {
    constructor({ parts: [text] }) {
      this.isStopped = false;
      this.queue = [];
      this.timers = [];
      this.scope = {
        importLibrary: async (url) => ((this.imported = url), library),
        postMessage: (data) => this.queue.push(data),
        setTimeout: (act, ms) => this.timers.push({ act, ms }),
      };
      // Scripts in a sandbox cannot import anything by themselves.
      runInNewContext(text.replace('import(', 'importLibrary('), this.scope);
      workers.push(this);
    }
    postMessage(data, moved = []) {
      this.task ??= data.task;
      this.moved = moved;
      this.scope.onmessage({ data });
    }
    terminate() {
      this.isStopped = true;
    }
  }
  const globals = {
    Worker,
    URL: Object.assign(class extends URL {}, { createObjectURL: (blob) => blob }),
    Blob: class extends Blob { constructor(parts, options) { super(parts, options); this.parts = parts; } },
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

// The part of MediaPipe that is used. `seen.face` is who looks into the camera, as
// seenOf takes it, `seen.body` is what stands there, as points, `seen.hands` are the
// hands as handSeen makes them, and `seen.error` goes wrong. It takes as long to load
// as `seen.loading` does. The models of the face and of the hands have a `faceError`,
// a `faceLoading` and a `handsOffline` of their own.
export function createPoseLibrary(seen) {
  const faceLandmarker = {
    detectForVideo(picture) {
      if (seen.faceError) throw new Error(seen.faceError);
      seen.picture = picture.of;
      seen.faceLooks = (seen.faceLooks ?? 0) + 1;
      if (!seen.face) return { faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] };
      const { points, scores, matrix } = seenOf(seen.face);
      return {
        faceLandmarks: [points],
        faceBlendshapes: [
          { categories: Object.entries(scores).map(([categoryName, score]) => ({ categoryName, score })) },
        ],
        facialTransformationMatrixes: matrix ? [{ data: matrix }] : [],
      };
    },
  };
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
    FaceLandmarker: {
      async createFromOptions(files, options) {
        await seen.faceLoading;
        seen.faceOptions = { ...options, files };
        return faceLandmarker;
      },
    },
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

/** A camera for the editor that shows `seen.face`, and the workers that look at its pictures. They answer with `settle`. */
export function createTracking(seen, cameras) {
  const browser = createWorkers(createPoseLibrary(seen));
  return { ...browser, globals: { ...createCamera(cameras), ...browser.globals } };
}
