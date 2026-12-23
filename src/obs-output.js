import { isOutputUrl, outputUrl, pageRequest } from './live-protocol.js';

const KIND = 'browser_source';
const NAME = 'Mochi Live2D';
const MAC = 'macos';
// Enlarging this in the scene looks the same as drawing a page for 4K, and
// costs far less.
const LARGEST = 1440;
// Raised arms need room at both sides. This width, by the height, is enough and
// costs no more than a square.
const WIDEST = 16 / 9;
// OBS adds up flags for the edges. This one alone means bottom centre.
const BOTTOM = 8;
const SCREENSHOT_HEIGHT = 168;
const PICTURE = 'data:image/png;base64,';
// Milliseconds that a page gets to take its picture away.
const CLEAR_TIME = 200;
// Milliseconds between looks at a page that has no picture yet, at first and
// after this many of them.
const CHECK_TIME = 1000;
const CHECKS = 15;
const SLOW_CHECK_TIME = 5000;
const NOT_FOUND = 600;
const NAME_TAKEN = 601;
const MOST_NAMES = 50;

// The browser sources that show the output page. `request` belongs to a
// connected client, `page` is the address of the editor.
export function createObsOutput({ request, page, isBlank, wait }) {
  const browserSources = async () => (await request('GetInputList', { inputKind: KIND })).inputs;

  async function findSources() {
    const sources = await Promise.all(
      (await browserSources()).map(async ({ inputName }) => {
        const { inputSettings } = await request('GetInputSettings', { inputName });
        return { inputName, ...inputSettings };
      }),
    );
    return sources.filter(({ url, is_local_file: isLocal }) => !isLocal && isOutputUrl(url));
  }

  // In studio mode the scene on air stays as it is until the next transition.
  async function editedScene() {
    const { studioModeEnabled } = await request('GetStudioModeEnabled');
    const scene = await request(studioModeEnabled ? 'GetCurrentPreviewScene' : 'GetCurrentProgramScene');
    return scene.sceneName ?? scene.currentPreviewSceneName ?? scene.currentProgramSceneName;
  }

  const isIn = (sceneName, sourceName) =>
    request('GetSceneItemId', { sceneName, sourceName }).then(
      () => true,
      (err) => {
        if (err.code !== NOT_FOUND) throw err;
        return false;
      },
    );

  // Scenes and all kinds of sources share their names.
  async function create(sceneName, inputSettings) {
    for (let n = 1; ; n++) {
      const inputName = n === 1 ? NAME : NAME + ' ' + n;
      try {
        const data = { sceneName, inputName, inputKind: KIND, inputSettings };
        return { inputName, ...(await request('CreateInput', data)) };
      } catch (err) {
        if (err.code !== NAME_TAKEN || n === MOST_NAMES) throw err;
      }
    }
  }

  async function showThisPage({ inputName, url }) {
    const wanted = outputUrl(page, new URL(url).searchParams.get('view'));
    if (url !== wanted) await request('SetInputSettings', { inputName, inputSettings: { url: wanted } });
  }

  async function place(sceneName, sceneItemId, { baseWidth, baseHeight }, scale) {
    await request('SetSceneItemTransform', {
      sceneName,
      sceneItemId,
      sceneItemTransform: {
        alignment: BOTTOM,
        positionX: baseWidth / 2,
        positionY: baseHeight,
        ...(scale && { scaleX: scale, scaleY: scale }),
      },
    });
  }

  async function addToScene() {
    const sceneName = await editedScene();
    const sources = await findSources();
    for (const source of sources)
      if (await isIn(sceneName, source.inputName)) {
        await showThisPage(source);
        return source.inputName;
      }

    const video = await request('GetVideoSettings');
    const [known] = sources;
    if (known) {
      await showThisPage(known);
      const { sceneItemId } = await request('CreateSceneItem', { sceneName, sourceName: known.inputName });
      await place(sceneName, sceneItemId, video);
      return known.inputName;
    }
    const side = Math.min(video.baseWidth, video.baseHeight),
      height = Math.min(side, LARGEST),
      scale = side / height;
    const { inputName, sceneItemId } = await create(sceneName, {
      url: outputUrl(page),
      width: Math.round(Math.min(video.baseWidth / scale, height * WIDEST)),
      height,
      css: '',
    });
    await place(sceneName, sceneItemId, video, scale);
    return inputName;
  }

  async function screenshot(sourceName) {
    try {
      const { imageData } = await request('GetSourceScreenshot', {
        sourceName,
        imageFormat: 'png',
        imageHeight: SCREENSHOT_HEIGHT,
      });
      // The picture ends up in the page, so it must not be an address.
      return !imageData.startsWith(PICTURE) || (await isBlank(imageData)) ? null : imageData;
    } catch (err) {
      // A source without a picture has no size either, which OBS calls an error.
      if (err.message === 'closed') throw err;
      return null;
    }
  }

  return {
    // The page has a transparent background, so it needs no colour behind it.
    transparent: true,
    send: (message) => request(...pageRequest(message)),
    find: async () => (await findSources()).map(({ inputName }) => inputName),
    // Those that a viewer or the streamer can see right now.
    async showing(names) {
      const states = await Promise.all(names.map((sourceName) => request('GetSourceActive', { sourceName })));
      return names.filter((_, i) => states[i].videoShowing);
    },
    // OBS starts its browser together with the first browser source. On a Mac
    // that has to happen in the main thread. A request runs in another one, and
    // every page then stays empty until OBS is started again.
    async needsRestart() {
      const { platform } = await request('GetVersion');
      return platform === MAC && !(await browserSources()).length;
    },
    // Returns the name of the source that is now in the scene.
    addToScene,
    // The refresh button of OBS keeps the last picture, even if the page is gone,
    // so the page empties it first. A changed setting would open the page anew as
    // well, but on a Mac OBS 30 then loses the source for good now and then.
    async reload() {
      const sources = await findSources();
      await request(...pageRequest({ type: 'clear' }));
      await wait(CLEAR_TIME);
      const refresh = ({ inputName }) =>
        request('PressInputPropertiesButton', { inputName, propertyName: 'refreshnocache' });
      await Promise.all(sources.map(refresh));
    },
    // A page that OBS cannot open stays fully transparent, and nothing else
    // tells. That is late after some checks, but a slow connection may still
    // bring the page. Returns null when nobody wants the picture any more.
    async picture(sourceName, isWanted = () => true, onBlank = () => {}, checks = CHECKS) {
      for (let looks = 1; isWanted(); looks++) {
        const image = await screenshot(sourceName);
        if (image) return image;
        if (isWanted()) onBlank(looks === checks);
        await wait(looks < checks ? CHECK_TIME : SLOW_CHECK_TIME);
      }
      return null;
    },
  };
}
