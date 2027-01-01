import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createCanvas, Image } from '@napi-rs/canvas';
import { controls, facial, picked } from '../src/keyframes.js';
import { POSES } from '../src/shape-keys.js';

const BARS = {
  views: 'view',
  clips: 'start',
  tabs: 'tab',
  workspaces: 'workspace',
  exprBar: 'expr',
  recordSources: 'source',
  warpModes: 'warp',
  pointTools: 'tool',
  liveExpressions: 'name',
  liveActions: 'name',
  liveViews: 'view',
  liveBackdrops: 'background',
};

// The calls of a class list that the editor makes.
function createClassList() {
  const names = new Set();
  return {
    contains: (name) => names.has(name),
    toggle: (name, isOn = !names.has(name)) => void (isOn ? names.add(name) : names.delete(name)),
  };
}

// Exercise the shipped bundle with native Canvas and just the DOM calls the editor needs.
// Without workers there is no model for the camera, see createTracking in fake-watcher.js.
export async function openEditor(globals = {}) {
  const html = readFileSync('dist/index.html', 'utf8');
  assert.doesNotMatch(
    html,
    /MODEL_DATA|VOICE_PROGRAM|LICENSES|\/\*PROGRAM\*\/|<script[^>]+src=|<link[^>]+href=/,
  );
  const elements = {},
    downloads = [],
    root = {};
  class Element {
    children = [];
    dataset = {};
    style = { setProperty() {} };
    attributes = {};
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
    removeAttribute(name) {
      delete this.attributes[name];
    }
    setPointerCapture() {}
    select() {}
    classList = createClassList();
    append(...items) {
      for (const item of items) item.parent = this;
      this.children.push(...items);
    }
    replaceChildren(...items) {
      this.children = [];
      this.append(...items);
    }
    remove() {
      this.parent.children = this.parent.children.filter((item) => item !== this);
    }
    focus() {
      if (document.activeElement === this) return;
      document.activeElement?.blur();
      document.activeElement = this;
    }
    blur() {
      if (document.activeElement !== this) return;
      document.activeElement = null;
      this.onblur?.({});
    }
    add(item) {
      this.value ??= item.value;
      this.append(item);
    }
    click() {
      downloads.push(this.href && Object.assign(this.href, { download: this.download }));
    }
  }
  for (const [, id] of html.matchAll(/id="([^"]+)"/g))
    elements[id] = new Element();
  // The buttons of a bar, with the choice that each of them stands for.
  for (const [id, key] of Object.entries(BARS)) {
    const bar = html.slice(html.indexOf(`id="${id}"`)).split(/<\/(?:div|nav)>/, 1)[0];
    for (const [button] of bar.matchAll(/<button[^>]*>/g)) {
      const [, value] = button.match(new RegExp(` data-${key}="([^"]+)"`)) ?? [], [, own] = button.match(/ id="([^"]+)"/) ?? [];
      if (value) elements[id].append(Object.assign(elements[own] ?? new Element(), { dataset: { [key]: value } }));
    }
  }
  for (const id of ['model', 'voiceProgram'])
    elements[id].textContent = html.match(new RegExp(`id="${id}">([^]+?)</script>`))[1];
  elements.enabled.checked = true;
  elements.screen = Object.assign(createCanvas(640, 640), {
    clientWidth: 640,
    clientHeight: 640,
  });
  elements.partsStage = createCanvas(1, 1);
  const document = {
    activeElement: null,
    documentElement: Object.assign(new Element(), listeners(root)),
    getElementById: (id) => elements[id],
    createElement: (tag) => {
      if (tag !== 'canvas') return new Element();
      const canvas = createCanvas(1, 1);
      canvas.toBlob = (fn) => fn(new Blob([canvas.toBuffer('image/png')]));
      return canvas;
    },
  };
  let tick, ready, fail;
  const started = new Promise((resolve, reject) => {
    ready = resolve;
    fail = reject;
  });
  const program = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  runInNewContext(program, {
    document,
    structuredClone,
    btoa,
    Blob,
    devicePixelRatio: 1,
    Image,
    console: { error: fail, warn() {}, info() {}, debug() {} },
    Option: class extends Element {
      constructor(name, value) {
        super();
        Object.assign(this, { textContent: name, value });
      }
    },
    ResizeObserver: class {
      observe() {}
    },
    requestAnimationFrame: (fn) => {
      tick = fn;
      ready();
    },
    URL: { createObjectURL: (b) => b },
    setTimeout: () => {},
    ...globals,
    // Every browser knows its languages. Where a test does not say them, it reads the page in Japanese.
    navigator: globals.navigator?.languages ? globals.navigator : { languages: ['ja'], ...globals.navigator },
  });
  await started;
  return { elements, downloads, root, document, tick: (time) => tick(time) };
}

// The parts of a browser that the live tab uses. What the page keeps between
// visits ends up in `saved`.
export function createWindow(page, saved = {}) {
  return {
    ...listeners(page),
    location: new URL('https://example.com/mochi/'),
    localStorage: {
      getItem: (key) => saved[key] ?? null,
      setItem: (key, text) => void (saved[key] = text),
      removeItem: (key) => void delete saved[key],
    },
    setTimeout, clearTimeout, setInterval, clearInterval,
  };
}
export const TextUrl = Object.assign(class extends URL {}, { createObjectURL: (blob) => blob });

/** The rows of the pose tab and of that for expressions by the names of their controls. The signs have buttons in a place of their own. */
export const poseRows = ({ poses, faceSliders }) => {
  const rows = [poses, faceSliders].map(({ children }) => [...children]);
  return Object.fromEntries(controls.filter(([name]) => !picked.includes(name)).map(([name]) => [name, rows[+facial.includes(name)].shift()]));
};
/** Where these sliders are. */
export const sliderValues = (elements) =>
  Object.fromEntries(Object.entries(poseRows(elements)).map(([name, row]) => [name, +row.children[1].value]));

/** How far the timeline is, in seconds. */
export const timelineAt = ({ keySeek }) => keySeek.value / 100;
/** The row in the list for the layer that is chosen. Those for both sides share one. */
export const layerRow = ({ partsList }) => partsList.children.find(({ className }) => /\bselected\b/.test(className));
/** Presses the lock or the eye in that row. */
export function pressLayer(elements, name) {
  layerRow(elements).children.find(({ className }) => className.startsWith('part-' + name)).onclick({ stopPropagation() {} });
}
export function switchPhysics({ enabled }) {
  enabled.checked = !enabled.checked;
  enabled.onchange();
}

/** Opens a tab with its button, and with it the workspace that it is in. */
export const openTab = ({ tabs }, name) => tabs.children.find(({ dataset }) => dataset.tab === name).onclick();

/** Chooses what a shape is for. */
export function whenever({ pointKeys, pointLow, pointHigh }, key) {
  const end = POSES[key];
  pointKeys.value = end?.control ?? key;
  pointKeys.onchange();
  if (end) (end.value < 0 ? pointLow : pointHigh).onclick();
}

// Collects event handlers, so that a test can call root.mouseleave() or similar.
export function listeners(events) {
  return {
    addEventListener(type, handler) {
      const earlier = events[type];
      events[type] = (event) => {
        earlier?.(event);
        handler(event);
      };
    },
  };
}
