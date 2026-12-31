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
      document.querySelector('[data-tab=live]').click();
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
      await wait(600);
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
      $('camOptBody').checked = true;
      $('modeCamera').click();
      if ($('camOptBody').checked) { $('camOptBody').checked = false; $('camOptBody').click(); }
      const labels = [];
      const look = () => { const now = `${$('camLabel').textContent} | ${$('camBodyNote').textContent}`; if (labels.at(-1) !== now) labels.push(now); return now; };
      const label = await until(() => /468/.test(look()) && $('camLabel').textContent, 'the tracking of the face', 45000).catch(() => null);
      await wait(1500);
      const body = await until(() => { look(); return $('camBodyNote').textContent === '正在追蹤你的身體' && $('camBodyNote').textContent; }, 'the tracking of the body', 20000).catch(() => null);
      const probe = document.createElement('canvas').getContext('2d');
      probe.drawImage($('camVideo'), 0, 0, 100, 100);
      const light = Math.max(...probe.getImageData(0, 0, 100, 100).data.filter((_, i) => i % 4 === 1));
      await picture('picture-camera');
      await wait(1000);
      return { asked, labels, label, body, light, size: [$('camVideo').videoWidth, $('camVideo').videoHeight, $('camVideo').paused], status: $('status').textContent };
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

    /** Changes something and is closed at once. The next time it has to be there. */
    async keep() {
      speak('en');
      document.querySelector('[data-tab=pose]')?.click();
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
    await invoke('report', { text: JSON.stringify({ ...found, errors }), byMenu: window.mochiPart === 'quit' });
  });
})();
