import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { createAssembler } from '../src/live-protocol.js';
import { createOutput } from '../src/output.js';

/** What a source in that OBS looks like. */
export const picture = createCanvas(8, 8);
picture.getContext('2d').fillRect(2, 2, 4, 4);

/**
 * The page in OBS, which gets what the editor sends. It waits for a character that never comes, so it moves without having to
 * draw. Returns what viewers would see at that moment.
 */
export function createPage(received, voice) {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8')),
    textures = Object.fromEntries(doc.parts.map(({ id }) => [id, createCanvas(1, 1)])),
    page = createOutput({ doc, textures, makeCanvas: createCanvas, canvas: createCanvas(8, 8), voice, awaitsEditor: true });
  let read = 0;
  return (now) => {
    for (; read < received.length; read++) if (received[read].type !== 'part') page.receive(received[read], now);
    page.frame(now);
    return page.pose;
  };
}

/**
 * The part of OBS that the editor talks to. `sources` has the addresses of the browser sources, and all of them are on air unless
 * a test changes `isOnAir`. A test can also change `version`, and `recorders`, which are the sources that record the speakers.
 */
export function createObs(sources = {}) {
  const received = [];
  const answers = {
    GetVersion: () => ({ obsVersion: obs.version, platform: 'windows' }),
    GetInputList({ inputKind }) {
      const inputs = Object.keys(sources).map((inputName) => ({ inputName, unversionedInputKind: 'browser_source' })),
        others = obs.recorders.map((inputName) => ({ inputName, unversionedInputKind: 'wasapi_output_capture' }));
      return { inputs: inputKind ? inputs : [...inputs, ...others] };
    },
    GetInputMute: () => ({ inputMuted: false }),
    GetInputSettings: ({ inputName }) => ({ inputSettings: { url: sources[inputName] } }),
    SetInputSettings({ inputName, inputSettings }) {
      sources[inputName] = inputSettings.url;
    },
    GetSourceActive: () => ({ videoShowing: true, videoActive: obs.isOnAir }),
    GetSourceScreenshot: () => ({ imageData: picture.toDataURL('image/png') }),
    GetCurrentProgramScene: () => ({ sceneName: 'Main' }),
    GetVideoSettings: () => ({ baseWidth: 1920, baseHeight: 1080 }),
    CreateInput({ inputName, inputSettings }) {
      sources[inputName] = inputSettings.url;
      return { sceneItemId: 1 };
    },
    CallVendorRequest: ({ requestData }) => void received.push(requestData.event_data),
  };
  class WebSocket {
    constructor(url) {
      obs.url = url;
      queueMicrotask(() => this.say(0, {}));
    }
    say(op, d) {
      this.onmessage({ data: JSON.stringify({ op, d }) });
    }
    send(text) {
      const { op, d } = JSON.parse(text);
      queueMicrotask(() => {
        if (op === 1) return this.say(2, {});
        const responseData = answers[d.requestType]?.(d.requestData ?? {});
        this.say(7, { requestId: d.requestId, requestStatus: { result: true }, responseData });
      });
    }
    close() {}
  }
  const obs = {
    WebSocket,
    received,
    sources,
    isOnAir: true,
    version: '32.0.0',
    recorders: [],
    of: (type) => received.filter((message) => message.type === type),
    documents() {
      const assemble = createAssembler();
      return obs.of('part').map(assemble).filter(Boolean).map((text) => JSON.parse(text));
    },
  };
  return obs;
}
