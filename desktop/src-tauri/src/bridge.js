// Runs in the page before everything else and gives it what a browser has and the web view of a program lacks.
(() => {
  if (window.opener) return; // the output window only shows her, and would have the menus speak its own language
  const PIECE = 32e6; // bytes that are read and written at once, because the web view cannot read a very large file whole
  const WORDS = { ja: ['キャンセル', 'OK'], en: ['Cancel', 'OK'], 'zh-TW': ['取消', '確定'], 'zh-CN': ['取消', '确定'] };
  const STYLE = `
    .desktop-question { width: min(420px, 90vw); padding: 20px; border: 1px solid var(--mochi-border); border-radius: 14px; background: var(--mochi-card); color: var(--mochi-text); box-shadow: var(--mochi-shadow); font: inherit; }
    .desktop-question::backdrop { background: rgba(0, 0, 0, 0.5); }
    .desktop-question p { margin: 0 0 14px; line-height: 1.6; overflow-wrap: anywhere; }
    .desktop-question input { box-sizing: border-box; width: 100%; margin-bottom: 14px; }
    .desktop-question div { display: flex; justify-content: flex-end; gap: 8px; }
  `;
  // On a Mac and on Windows the top row is the title bar of the window as well, see title_bar.rs and title_bar/windows.rs
  const IS_MAC = /^Mac/.test(navigator.platform), IS_WINDOWS = /^Win/.test(navigator.platform);
  /** The row keeps the width of `widths`, a border to each side, free of its own buttons. It cannot be scrolled there either. */
  const room = (widths) => `header#topBar { border: solid transparent; border-width: ${widths}; background: linear-gradient(var(--mochi-border) 0 0) bottom / 100% 1px no-repeat border-box, var(--mochi-panel); }`;
  const COVERED = `
    .modal-backdrop { padding-top: 48px; }
    .window-grip { display: none; position: fixed; inset: 0 0 auto; height: 28px; z-index: 70; }
    body.zen .window-grip, body:has(> .modal-backdrop:not([hidden])) .window-grip { display: block; }
    body.zen .window-grip { z-index: 45; } /* below the button that leads back */
  `;
  // In full screen the round buttons of a Mac are gone
  const MAC_BAR = `
    :root { --window-buttons: 80px; }
    :root.is-fullscreen { --window-buttons: 0px; }
    ${room('0 0 0 var(--window-buttons)')}
    @container toolbar (min-width: 1155.1px) { .brand { width: calc(260px - var(--window-buttons)); } }
  `;
  // The buttons of Windows stay above everything, and lie one dot short of the line under the row. With `app-region` Windows itself takes hold of the window, also for a finger, and has its menu at the right button.
  const WINDOWS_BAR = `
    :root { --window-buttons: 138px; }
    ${room('0 var(--window-buttons) 0 0')}
    header#topBar, .window-grip { app-region: drag; }
    header#topBar :is(button, select, input, a, label), .window-buttons { app-region: no-drag; }
    .window-buttons { display: flex; position: fixed; top: 0; right: 0; z-index: 80; height: 47px; background: var(--mochi-panel); color: var(--mochi-text); }
    .window-buttons button { display: flex; align-items: center; justify-content: center; width: 46px; height: 100%; padding: 0; border: 0; border-radius: 0; background: transparent; color: inherit; cursor: default; }
    .window-buttons button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
    .window-buttons button:active { background: color-mix(in srgb, currentColor 18%, transparent); }
    .window-buttons button.close:hover { background: #c42b1c; color: #fff; }
    .window-buttons button.close:active { background: #b3271a; }
    .window-buttons button:focus-visible { outline: 2px solid var(--mochi-accent); outline-offset: -3px; }
    .window-buttons .when-maximized, :root.is-maximized .window-buttons .when-small { display: none; }
    :root.is-maximized .window-buttons .when-maximized { display: block; }
    body:has(> .modal-backdrop:not([hidden])) .window-buttons, .desktop-question .window-buttons { background: transparent; color: #fff; } /* on what dims the page */
    body.zen .window-buttons { height: 32px; }
    body.zen #exitZen { top: 46px; } /* below the buttons */
  `;
  const BAR = IS_MAC ? MAC_BAR + COVERED : IS_WINDOWS ? WINDOWS_BAR + COVERED : '';
  // Minimize, maximize, restore and close
  const CAPTIONS = { ja: ['最小化', '最大化', '元に戻す', '閉じる'], en: ['Minimize', 'Maximize', 'Restore Down', 'Close'], 'zh-TW': ['最小化', '最大化', '往下還原', '關閉'], 'zh-CN': ['最小化', '最大化', '向下还原', '关闭'] };
  const glyph = (path, name = '') => `<svg class="${name}" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
  const invoke = (...more) => window.__TAURI_INTERNALS__.invoke(...more);
  const language = () => document.documentElement.lang;

  /** Has the user choose where `blob` goes and writes it there. Returns false if they would rather not. */
  async function save(blob, name) {
    const number = await invoke('begin_file', { name });
    if (number === null) return false;
    let isWhole = false;
    try {
      for (let at = 0; at < blob.size; at += PIECE) {
        const bytes = new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer());
        await invoke('add_piece', bytes, { headers: { 'x-number': `${number}` } });
      }
      isWhole = true;
    } finally {
      await invoke('end_file', { number, isWhole });
    }
    return true;
  }

  /** Calls `act` every so many milliseconds by the clock of the program. That of the page all but stops while nobody sees the window. */
  let onTick = () => {};
  function createTicker(act) {
    onTick = act;
    return { run: (interval) => invoke('set_pace', { interval }).catch((error) => console.warn(error)) };
  }

  /** Asks in the page. `answer` reads what the user has chosen, and `none` stands for a question that was closed. */
  function ask(message, { input, answer, none }) {
    const box = document.createElement('dialog'),
      text = document.createElement('p'),
      form = document.createElement('form'),
      row = document.createElement('div');
    const [cancel, ok] = (WORDS[language()] ?? WORDS.ja).map((label) => {
      const button = document.createElement('button');
      button.textContent = label;
      return button;
    });
    box.className = 'desktop-question';
    form.method = 'dialog';
    cancel.type = 'button';
    cancel.onclick = () => box.close();
    ok.value = 'ok';
    ok.className = 'primary';
    text.textContent = message;
    row.append(cancel, ok);
    form.append(text, ...(input ? [input] : []), row);
    box.append(form);
    // The keys of the page are not meant while it asks
    box.addEventListener('keydown', (event) => event.stopPropagation());
    document.body.append(box);
    // Nothing outside of a question can be pressed, so the buttons of the window go in with it
    const buttons = document.querySelector('.window-buttons');
    if (buttons) box.append(buttons);
    box.showModal();
    (input ?? ok).focus();
    input?.select();
    return new Promise((resolve) => {
      box.onclose = () => {
        if (buttons) document.body.append(buttons);
        box.remove();
        resolve(box.returnValue === 'ok' ? answer() : none);
      };
    });
  }

  window.confirm = (message) => ask(message, { answer: () => true, none: false });
  window.prompt = (message, value = '') => {
    const input = Object.assign(document.createElement('input'), { type: 'text', value });
    return ask(message, { input, answer: () => input.value, none: null });
  };
  // The AI programs that are on this Mac, see ai/mod.rs. Each question has a number of its own, by which it can be stopped.
  const ai = Object.freeze({
    programs: () => invoke('ai_programs'),
    ask: (question) => invoke('ai_ask', { question }),
    draw: (order) => invoke('ai_draw', { order }),
    stop: (number) => invoke('ai_stop', { number }),
    signIn: (program) => invoke('ai_sign_in', { program }),
  });
  window.mochiDesktop = Object.freeze({ page: PAGE_FOR_OBS, save, createTicker, tick: () => onTick(), ...(IS_MAC && { ai }) });

  // There before the page is drawn for the first time, and after its own styles
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLE + BAR);
  document.adoptedStyleSheets = [sheet];

  /** The buttons that Windows would have in a title bar. */
  function addButtons() {
    const root = document.documentElement, bar = document.createElement('span'); // a `div` would be taken for the row of a question
    bar.className = 'window-buttons';
    const buttons = [
      ['minimize', 'minimize', glyph('M0 5.5h10')],
      ['maximize', 'internal_toggle_maximize', glyph('M.5.5h9v9h-9z', 'when-small') + glyph('M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2', 'when-maximized')],
      ['close', 'close', glyph('M0 0l10 10M10 0L0 10')],
    ].map(([name, command, picture]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = name;
      button.innerHTML = picture;
      button.onmousedown = (event) => event.preventDefault(); // or the space bar would press it again later
      button.onclick = () => invoke(`plugin:window|${command}`);
      return button;
    });
    const name = () => {
      const [minimize, maximize, restore, close] = CAPTIONS[language()] ?? CAPTIONS.ja;
      [minimize, root.classList.contains('is-maximized') ? restore : maximize, close].forEach((words, at) => {
        buttons[at].title = words;
        buttons[at].setAttribute('aria-label', words);
      });
    };
    new MutationObserver(name).observe(root, { attributeFilter: ['lang', 'class'] });
    name();
    bar.append(...buttons);
    document.body.append(bar); // after the row and the strip, so that they do not take its presses
    invoke('plugin:window|is_maximized').then((is) => root.classList.toggle('is-maximized', is)); // later the program tells
    // The web view keeps the keys to itself
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' || !event.altKey || event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
      invoke('system_menu').catch((error) => console.warn(error));
    }, true);
  }

  /** Has the top row move the window. Where something covers the row or takes its place, a strip along the upper edge does it. */
  function becomeTitleBar() {
    const grip = document.createElement('div');
    grip.className = 'window-grip';
    document.body.prepend(grip); // Windows lets what comes later in the page win, and the button that ends the preview has to
    for (const [part, how] of [[grip, ''], [document.getElementById('topBar'), 'deep']]) part.setAttribute('data-tauri-drag-region', how);
    if (IS_WINDOWS) return addButtons();
    invoke('plugin:window|is_fullscreen').then((is) => document.documentElement.classList.toggle('is-fullscreen', is)); // later the program tells
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (BAR) becomeTitleBar();
    const tell = () => invoke('set_language', { language: language() }).catch((error) => console.warn(error));
    new MutationObserver(tell).observe(document.documentElement, { attributeFilter: ['lang'] });
    tell();
  });
})();
