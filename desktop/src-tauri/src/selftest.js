// Only for check.js: tries out in the page what the program adds, and reports what came of it. `mochiPart` names the part.
(() => {
  if (new URLSearchParams(location.search).has('mochi-output') || window.opener) return;
  const $ = (id) => document.getElementById(id);
  const send = (...more) => window.__TAURI_INTERNALS__.invoke(...more);
  const note = (text) => send('note', { text: `${Math.round(performance.now())} ${text}` });
  const invoke = (name, ...more) => { note(name); return send(name, ...more); };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const errors = [];
  window.addEventListener('error', ({ message }) => errors.push(message));
  window.addEventListener('unhandledrejection', ({ reason }) => errors.push(String(reason?.message ?? reason)));
  const { error: complain } = console;
  console.error = (...words) => { if (!/^INFO:/.test(words[0])) errors.push(words.join(' ')); complain(...words); };

  /** Waits until `look` finds something, and gives it. */
  async function until(look, what, longest = 15000) {
    note(`waits for ${what}`);
    for (const end = performance.now() + longest; performance.now() < end; await wait(50)) {
      const found = await look();
      if (found) return found;
    }
    throw Error(`waited in vain for ${what}`);
  }
  const speak = (language) => { $('langSelect').value = language; $('langSelect').onchange({ target: $('langSelect') }); };
  const question = () => document.querySelector('dialog.desktop-question');
  const own = () => [...$('charGrid').children].slice(1);
  const button = (words) => [...own()[0].querySelectorAll('button')].find(({ textContent }) => textContent === words);
  const picture = (name, ofOutput = false) => invoke('picture', { name, ofOutput });

  async function save(id, next = '') {
    $('status').textContent = '';
    await invoke('next_file', { next });
    $(id).click();
    await wait(1500);
    return $('status').textContent;
  }
  /** Gives the page a file as if the user had chosen it. */
  async function hand(id, name, type) {
    const held = new DataTransfer();
    held.items.add(new File([await invoke('read_file', { name })], name, { type }));
    $(id).files = held.files;
    $(id).dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** How many pictures a second the editor draws. */
  const drawn = (seconds) => new Promise((resolve) => {
    let count = 0;
    const from = performance.now(), next = () => (performance.now() - from < seconds * 1000 ? (count++, requestAnimationFrame(next)) : resolve(count / seconds));
    next();
  });

  /** Opens the window for the output, and notes the time of every pose that arrives there. */
  async function openOutput() {
    const { open } = window;
    let output = null;
    window.open = (...how) => (output = open.apply(window, how));
    $('liveBtn').click();
    $('liveWindow').click();
    await until(() => $('liveBtn').getAttribute('data-state') === 'ready', 'the output window');
    const poses = [];
    output.addEventListener('message', ({ data }) => data.type === 'pose' && poses.push(performance.now()));
    return { output, poses };
  }

  /** What only the buttons that the page draws can get wrong. */
  async function captions(own, isOnTop, place) {
    const root = document.documentElement, [minimize, maximize] = own();
    const shown = () => [...maximize.querySelectorAll('svg')].map((picture) => getComputedStyle(picture).display !== 'none');
    const look = () => ({ size: [innerWidth, innerHeight], isMaximized: root.classList.contains('is-maximized'), label: maximize.getAttribute('aria-label'), shown: shown() });
    const states = [look()];
    for (let time = 0; time < 2; time++) {
      maximize.click();
      await wait(1200);
      states.push(look());
    }
    const screenSize = [screen.availWidth, screen.availHeight];
    const words = {};
    for (const language of ['en', 'zh-TW', 'zh-CN', 'ja']) {
      speak(language);
      await wait(200);
      words[language] = own().map((button) => [button.getAttribute('aria-label'), button.title]);
    }
    const answer = window.confirm('?');
    const isOverQuestion = own().every(isOnTop);
    question().querySelector('button').click();
    await answer;
    const isBack = own()[0].parentElement.parentElement === document.body;
    const row = $('topBar');
    row.scrollLeft = row.scrollWidth;
    const ends = [place($('settingsBtn'))[2], place(minimize)[0]]; // the window has another width by now than at first
    row.scrollLeft = 0;
    const region = (part) => getComputedStyle(part).getPropertyValue('app-region');
    const regions = [row, $('toggleLeft'), $('zenBtn'), own()[0].parentElement].map(region);
    minimize.click();
    await wait(1200);
    const isMinimized = await invoke('is_minimized');
    await invoke('hide', { how: 'show' });
    return { states, screenSize, words, isOverQuestion, isBack, ends, regions, isMinimized, width: innerWidth };
  }

  const PARTS = {
    async page() {
      const kept = await new Promise((resolve) => {
        const asked = indexedDB.open('check');
        asked.onsuccess = () => resolve(true);
        asked.onerror = () => resolve(false);
      });
      const has = {
        address: location.href, page: window.mochiDesktop.page, isSecure: isSecureContext, hash: !!crypto.subtle, camera: !!navigator.mediaDevices?.getUserMedia, kept,
        webgl: !!document.createElement('canvas').getContext('webgl2'), voices: await until(() => speechSynthesis.getVoices().length, 'a voice'), languages: navigator.languages, first: document.documentElement.lang,
      };
      const frames = await drawn(2);
      const menus = {};
      for (const language of ['ja', 'en', 'zh-CN', 'zh-TW']) {
        speak(language);
        await wait(300);
        menus[language] = await invoke('menu_words');
      }
      await picture('picture-editor');

      $('filesBtn').click();
      const said = {};
      for (const id of ['save', 'backupProject', 'exportPngPage', 'exportPsd', 'liveKeys']) said[id] = await save(id);
      said.refused = await save('exportPsd', 'refuse');
      said.broken = await save('exportPsd', 'break');
      await invoke('next_file', { next: '' });

      await hand('psdFile', 'Mochi.psd', 'image/vnd.adobe.photoshop');
      await until(() => own().length || !$('partsPage').hidden, 'the character', 60000);
      if (!own().length) $('partsTake').click();
      await until(() => own().length, 'the character in the list', 60000);
      const name = () => own()[0]?.querySelector('.char-name').textContent;
      const names = [name()];
      button('更名').click();
      const input = (await until(question, 'the question for a name')).querySelector('input');
      const offered = input.value;
      await picture('picture-question');
      await wait(500);
      question().querySelector('button').click(); // no after all
      await wait(400);
      names.push(name());
      button('更名').click();
      (await until(question, 'the question for a name')).querySelector('input').value = '測試角色';
      question().querySelector('button.primary').click();
      await until(() => name() === '測試角色', 'the new name');
      names.push(name());
      const counts = [];
      button('刪除').click();
      await until(question, 'the question before it is deleted');
      await wait(800);
      counts.push(own().length); // nothing happens before the answer
      question().querySelector('button').click();
      await wait(800);
      counts.push(own().length);
      button('刪除').click();
      (await until(question, 'the question before it is deleted')).querySelector('button.primary').click();
      await until(() => !own().length, 'the end of the character');
      counts.push(own().length);
      $('filesBackBtn').click();

      $('liveGuide').click();
      $('chatKeyPage').href = 'https://example.com/keys';
      $('chatKeyPage').click();
      await wait(500);
      const [, shown] = await invoke('windows');
      return { has, frames, menus, said, offered, names, counts, shown, stays: location.href };
    },

    /** The top row as the title bar of the window. */
    async bar() {
      const place = (part) => { const { left, top, right, bottom } = part.getBoundingClientRect(); return [left, top, right, bottom]; };
      const press = (part, detail) => { for (const type of ['mousedown', 'mouseup']) part.dispatchEvent(new MouseEvent(type, { detail, bubbles: true, cancelable: true })); };
      const title = document.querySelector('.brand h1'), grip = document.querySelector('.window-grip'), isThere = () => getComputedStyle(grip).display !== 'none';
      // The Mac draws its buttons itself, and on Windows they are part of the page
      const isWindows = /^Win/.test(navigator.platform);
      const own = () => [...document.querySelectorAll('.window-buttons button')];
      const isOnTop = (part) => { const [left, top, right, bottom] = place(part); return part.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)); };
      const [buttons, first] = isWindows ? [own().map(place)] : await invoke('title_bar', { heights: [4, 24, 47, 60, 400] });
      document.querySelector('[data-workspace=edit]').click(); // which has the list of layers below the title
      await until(() => $('leftPanel').offsetWidth > 200 && !$('leftPanel').getAnimations().length, 'the list of layers');
      const found = { buttons, first, row: place($('topBar')), brand: place(title.parentElement), title: place(title), panel: place($('leftPanel')), isFull: document.documentElement.classList.contains('is-fullscreen') };
      const grips = [isThere()], reached = [];
      const reach = () => { if (isWindows) reached.push(own().every(isOnTop)); };
      reach();
      $('settingsBtn').click();
      grips.push(isThere());
      reach();
      const dialog = place(document.querySelector('.settings-dialog'))[1];
      $('settingsClose').click();
      $('zenBtn').click();
      grips.push(isThere());
      reach();
      const [left, top] = place($('exitZen'));
      const isFree = document.elementFromPoint(left + 20, top + 3) === $('exitZen');
      $('exitZen').click();
      grips.push(isThere());
      // On Windows the window would follow the mouse, as no button of it is down
      if (!isWindows) press(title, 1);
      await wait(300);
      const widths = [innerWidth];
      for (let time = 0; time < 2; time++) {
        press(title, 2);
        await wait(1200);
        widths.push(innerWidth);
      }
      press($('toggleLeft'), 2); // a button is no title bar
      await wait(1200);
      widths.push(innerWidth);
      // The language with the longest words, from the smallest window to one with room for everything
      speak('en');
      const row = $('topBar'), hidden = [], modes = [];
      for (const wide of [720, 860, 1000, 1100, 1200, 1270, 1290, 1440]) {
        await invoke('resize', { width: wide, height: 900 });
        await wait(300);
        row.scrollLeft = 0;
        const border = getComputedStyle(row), bar = place($('workspaces')), side = row.getBoundingClientRect();
        if (bar[0] < side.left + parseFloat(border.borderLeftWidth) || bar[2] > side.right - parseFloat(border.borderRightWidth)) modes.push(innerWidth);
        row.scrollLeft = row.scrollWidth;
        const end = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).borderRightWidth);
        if (place($('settingsBtn'))[2] > end) hidden.push(innerWidth);
        row.scrollLeft = 0;
      }
      const all = { ...found, grips, isFree, dialog, widths, hidden, modes };
      return isWindows ? { ...all, reached, ...(await captions(own, isOnTop, place)) } : all;
    },

    /** The keys that the page and the menu both know: each may count only once. */
    async keys() {
      const slider = () => $('params').querySelector('input[type=range]');
      const steps = [+slider().value];
      const press = async (key, inMenu = false) => {
        if (!(await invoke('press_key', { key, inMenu }))) throw Error(`nothing took ${key}`);
        await wait(400);
        steps.push(+slider().value);
      };
      for (const part of [0.25, 0.75]) {
        const { min, max } = slider();
        slider().value = +min + (max - min) * part;
        slider().dispatchEvent(new Event('input', { bubbles: true }));
        slider().dispatchEvent(new Event('change', { bubbles: true }));
        await wait(400);
        steps.push(+slider().value);
      }
      for (const key of ['z', 'z', 'Z', 'Z', 'z']) await press(key);
      // In a field they are for its text
      $('liveBtn').click();
      const field = $('obsAddress');
      field.focus();
      document.execCommand('selectAll');
      document.execCommand('insertText', false, 'example:1'); // another one than stands there
      field.setSelectionRange(0, 0);
      await press('a', true);
      const marked = field.selectionEnd - field.selectionStart, written = field.value;
      await press('z', true);
      return { steps, marked, written, undone: field.value };
    },

    /** The editor by itself, to compare it with a browser. */
    async speed() {
      await wait(3000);
      return { frames: await drawn(8), size: [innerWidth, innerHeight, devicePixelRatio] };
    },

    /** How fast it goes on while the program is hidden for a minute, every five seconds. */
    async long() {
      const { poses } = await openOutput();
      await invoke('hide', { how: 'program' });
      const from = performance.now();
      await wait(60000);
      const paces = Array(12).fill(0);
      for (const at of poses) if (at > from && at < from + 60000) paces[Math.floor((at - from) / 5000)]++;
      return { paces: paces.map((count) => count / 5) };
    },

    /** The output window, and how fast it goes on while the editor is hidden. */
    async output() {
      speak('zh-TW');
      const { output, poses } = await openOutput();
      await wait(1000);
      const menu = await invoke('menu_words'); // the other page has no say in it
      let drawn = 0;
      const draw = () => { drawn++; output.requestAnimationFrame(draw); };
      draw();
      /** What arrives in a second there, and what it draws. */
      const pace = async (seconds) => {
        await wait(1500);
        const from = [poses.length, drawn, performance.now()];
        await wait(seconds * 1000);
        const passed = (performance.now() - from[2]) / 1000;
        return [poses.length - from[0], drawn - from[1]].map((count) => Math.round((count / passed) * 10) / 10);
      };
      const paces = { seen: await pace(4) };
      const [titles] = await invoke('windows');
      const ground = () => output.getComputedStyle(output.document.body).backgroundColor;
      const grounds = [ground()];
      document.querySelector('[data-background=magenta]').click();
      await until(() => ground() !== grounds[0], 'another background').catch(() => {});
      grounds.push(ground());
      await picture('picture-output', true);
      await wait(1000);
      const states = {};
      for (const [how, seconds] of [['minimize', 6], ['cover', 6], ['program', 8]]) {
        await invoke('hide', { how });
        paces[how] = await pace(seconds);
        states[how] = document.visibilityState;
        await invoke('hide', { how: 'show' });
        await wait(1000);
      }
      const size = [output.innerWidth, output.innerHeight];
      await invoke('close_output');
      await until(() => $('liveBtn').getAttribute('data-state') !== 'ready', 'the end of the output window');
      await wait(3000); // its page would call again once a second if it went on
      if ($('liveBtn').getAttribute('data-state') === 'ready') throw Error('the page goes on without its window');
      $('liveWindow').click();
      await until(() => $('liveBtn').getAttribute('data-state') === 'ready', 'the second output window');
      const [again] = await invoke('windows');
      return { menu, paces, states, titles, grounds, size, again };
    },

    /** Tracking with a picture instead of the camera, by the real models from the network. */
    async camera() {
      const face = await createImageBitmap(new Blob([await invoke('read_file', { name: 'face.jpg' })], { type: 'image/jpeg' }));
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720, style: 'position:fixed;left:0;top:0;width:64px;z-index:9' }), context = canvas.getContext('2d');
      document.body.append(canvas); // one that is nowhere sends no pictures
      let shift = 0;
      setInterval(() => {
        context.fillStyle = '#567';
        context.fillRect(0, 0, 1280, 720);
        const height = 720, width = (face.width / face.height) * height;
        context.drawImage(face, (1280 - width) / 2 + Math.sin(shift++ / 8) * 60, 0, width, height);
      }, 40);
      const asked = [];
      Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { value: async (wish) => { asked.push(Object.keys(wish).filter((key) => wish[key])); return canvas.captureStream(25); } });
      speak('zh-TW');
      // The longest time without a new picture on the screen, from now on.
      let still = 0, last = performance.now(), isOn = true;
      const next = () => { const at = performance.now(); still = Math.max(still, Math.round(at - last)); last = at; if (isOn) requestAnimationFrame(next); };
      requestAnimationFrame(next);
      $('camOptBody').checked = true;
      $('modeCamera').click();
      if ($('camOptBody').checked) { $('camOptBody').checked = false; $('camOptBody').click(); }
      const labels = [];
      const look = () => { const now = `${$('camLabel').textContent} | ${$('camBodyNote').textContent}`; if (labels.at(-1) !== now) labels.push(now); return now; };
      const label = await until(() => /468/.test(look()) && $('camLabel').textContent, 'the tracking of the face', 45000).catch(() => null);
      await wait(1500);
      const body = await until(() => { look(); return $('camBodyNote').textContent === '正在追蹤你的身體' && $('camBodyNote').textContent; }, 'the tracking of the body', 20000).catch(() => null);
      isOn = false;
      const probe = document.createElement('canvas').getContext('2d');
      probe.drawImage($('camVideo'), 0, 0, 100, 100);
      const light = Math.max(...probe.getImageData(0, 0, 100, 100).data.filter((_, i) => i % 4 === 1));
      await picture('picture-camera');
      await wait(1000);
      return { asked, labels, label, body, still, light, size: [$('camVideo').videoWidth, $('camVideo').videoHeight, $('camVideo').paused], status: $('status').textContent };
    },

    /** The way to the camera and the microphone, with those that WebKit and Chromium draw for their own tests. */
    async mock() {
      const seen = {};
      for (const kind of ['video', 'audio']) {
        const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
        const [track] = stream.getTracks();
        seen[kind] = [track.kind, track.readyState, track.label];
        track.stop();
      }
      $('modeCamera').click();
      seen.size = await until(() => $('camVideo').videoWidth && [$('camVideo').videoWidth, $('camVideo').videoHeight], 'a picture');
      return seen;
    },

    /** Puts her into a real OBS. */
    async obs() {
      const { address, password } = JSON.parse(new TextDecoder().decode(await invoke('read_file', { name: 'obs.json' })));
      $('liveBtn').click();
      $('obsAddress').value = address;
      $('obsPassword').value = password;
      $('obsForm').requestSubmit();
      const states = [await until(() => $('obsState').getAttribute('data-state') === 'ready' && $('obsStateText').textContent, 'OBS')];
      $('obsAdd').click();
      const isThere = await until(() => !$('obsPicture').hidden, 'her picture in OBS', 40000).catch(() => false);
      const how = { states, message: $('obsMessage').textContent, hasPicture: !!isThere, url: $('liveUrl').value };
      await wait(1000);
      await picture('picture-obs-tab');
      await wait(1000);
      return how;
    },

    /** Talks with the programs that check.js has put there. */
    async ai() {
      const from = performance.now();
      $('aiBtn').click();
      await until(() => $('aiState').dataset.state === 'ready', 'the AI programs');
      const who = $('aiStateText').textContent, painter = $('aiPainter').textContent, last = () => document.querySelector('#aiTurns > :last-child');
      const say = async (text) => {
        $('aiWish').value = text;
        $('aiWish').dispatchEvent(new Event('input'));
        await until(() => !$('aiSend').disabled, 'the button that sends'); // not before the last changes are saved
        $('aiSend').click();
      };
      const proposal = (what) => until(() => last()?.querySelector('.ai-choice .primary'), what).catch((error) => { throw Error(`${error.message}: ${last()?.textContent}`); });
      await say('lower');
      const take = await proposal('the answer'), plan = last().querySelector('.ai-changes').textContent;
      await wait(600);
      await picture('picture-ai-settings');
      take.click();
      const settings = () => JSON.parse(Object.entries(localStorage).filter(([key]) => key.startsWith('mochi-edits-v1:')).map(([, text]) => text).at(-1));
      const taken = settings().layers.bangs.y;
      await say('wait');
      await wait(1500);
      $('aiSend').click();
      await wait(500);
      const stopped = [!!last().querySelector('.ai-proposal'), !!last().querySelector('.is-bad'), !!last().querySelector('.ai-again')];
      const boxes = async () => {
        const open = indexedDB.open('mochi-live2d-storage'), db = await new Promise((done) => (open.onsuccess = () => done(open.result)));
        const all = db.transaction('characters').objectStore('characters').getAll();
        return new Promise((done) => (all.onsuccess = () => done(all.result)));
      };
      await say('the same skirt');
      const keep = await proposal('the drawing');
      await wait(600);
      await picture('picture-ai-drawing');
      keep.click();
      await until(() => last().querySelector('.ai-proposal').dataset.outcome === 'taken', 'the copy');
      const [{ name, partOverrides: { skirt } }] = await boxes(), before = JSON.parse($('model').textContent).parts.find(({ id }) => id === 'skirt');
      const parts = Object.fromEntries(['x', 'y', 'width', 'height'].map((at) => [at, [before[at], skirt[at]]]));
      return { who, painter, plan, taken, parts, name, stopped, seconds: Math.round((performance.now() - from) / 1000) };
    },

    /** Changes something and is closed at once. The next time it has to be there. */
    async keep() {
      speak('en');
      document.querySelector('[data-workspace=edit]').click();
      return { language: document.documentElement.lang, isPageThere: true };
    },
    async quit() {
      speak('zh-CN');
      const number = await invoke('begin_file', { name: 'half.psd' });
      await invoke('add_piece', new Uint8Array(1000), { headers: { 'x-number': `${number}` } });
      return { language: document.documentElement.lang };
    },
    async kept() {
      return { language: document.documentElement.lang, choice: $('langSelect').value };
    },
  };

  window.addEventListener('load', async () => {
    let found;
    try {
      await until(() => $('partsList')?.children.length > 5, 'the editor');
      await wait(500);
      found = await PARTS[window.mochiPart]();
    } catch (error) {
      found = { failed: String(error?.message ?? error) };
    }
    // On Windows the program is closed by the button of the page. It does not end by itself if that does nothing.
    const close = window.mochiPart === 'bar' && !found.failed ? document.querySelector('.window-buttons .close') : null;
    await invoke('report', { text: JSON.stringify({ ...found, errors }), byMenu: window.mochiPart === 'quit', stays: Boolean(close) });
    close?.click();
  });
})();
