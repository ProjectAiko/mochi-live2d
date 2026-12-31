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
    box.showModal();
    (input ?? ok).focus();
    input?.select();
    return new Promise((resolve) => {
      box.onclose = () => {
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
  window.mochiDesktop = Object.freeze({ page: PAGE_FOR_OBS, save, createTicker, tick: () => onTick() });

  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    const tell = () => invoke('set_language', { language: language() }).catch((error) => console.warn(error));
    new MutationObserver(tell).observe(document.documentElement, { attributeFilter: ['lang'] });
    tell();
  });
})();
