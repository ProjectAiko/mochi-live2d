const COMPOSING = 229;

/**
 * Where the user writes to an AI, and what the wish is about.
 * @param {{ $: Function, tr: Function, nameOf: (ids: string[]) => string, chat: ReturnType<typeof import('./ai-chat.js').createChat> }} page
 */
export function createComposer({ $, tr, nameOf, chat }) {
  const field = $('aiWish');
  let about = [];

  function send() {
    const wish = field.value.trim();
    if (!wish || !chat.canSend) return;
    const asked = { wish, about };
    field.value = '';
    about = [];
    chat.send(asked);
  }

  function sync() {
    const { isBusy } = chat, label = tr(isBusy ? 'ai.stop' : 'ai.send'), name = about.length ? nameOf(about) : '';
    $('aiAbout').hidden = !name;
    $('aiAboutName').textContent = name;
    field.placeholder = name ? tr('ai.placeholder.layer', { name }) : tr('ai.placeholder');
    $('aiSend').textContent = isBusy ? '■' : '↑';
    $('aiSend').title = label;
    $('aiSend').setAttribute('aria-label', label);
    $('aiSend').disabled = !isBusy && (!chat.canSend || !field.value.trim());
    $('aiClear').hidden = !chat.view.turns.length;
  }

  field.oninput = sync;
  // Safari says that somebody has finished composing before it tells about the key that did it.
  field.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === COMPOSING) return;
    event.preventDefault();
    send();
  };
  $('aiSend').onclick = () => (chat.isBusy ? chat.stop() : send());
  $('aiClear').onclick = () => {
    chat.clear();
    field.focus();
  };
  $('aiAboutClear').onclick = () => {
    about = [];
    sync();
    field.focus();
  };

  return {
    sync,
    write(text) {
      field.value = text;
      sync();
      field.focus();
    },
    /** The next wish is about these layers. */
    pick(ids) {
      about = ids;
      sync();
      field.focus();
    },
    forget() {
      about = [];
    },
  };
}
