/**
 * The line below the stage. The character says what is typed there, or an AI answers it as the character.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string) => string,
 *   speech: ReturnType<typeof import('./speech-panel.js').createSpeechPanel>,
 *   chat: ReturnType<typeof import('./chat-panel.js').createChatPanel>,
 *   openTab: (name: string) => void,
 * }} page
 */
export function createSayRow({ $, tr, speech, chat, openTab }) {
  const field = $('sayText'),
    isBusy = () => speech.isBusy || chat.isBusy;

  async function ask() {
    const text = field.value.trim();
    if (!text) return;
    field.value = '';
    const isKept = await chat.send(text);
    // Nobody should have to type a question again because of a problem.
    if (!isKept && !field.value) field.value = text;
  }

  function act() {
    if (chat.isOn) ask();
    else speech.say(field.value);
  }

  $('sayForm').onsubmit = (event) => {
    event.preventDefault();
    act();
    // The next line replaces this one, and Enter alone says it once more.
    if (!chat.isOn) field.select();
  };
  $('sayGo').onclick = () => (isBusy() ? chat.stop() : act());
  $('sayPlain').onclick = () => chat.turn(false);
  $('sayChat').onclick = () => chat.turn(true);
  $('sayVoice').onclick = () => (chat.isOn ? chat.open() : openTab('speech'));

  /** Something about the voice or the AI has changed. */
  function sync() {
    const { isOn } = chat,
      hint = tr(isOn ? 'chat.placeholder' : 'say.placeholder'),
      message = (isOn && chat.message) || speech.message || (chat.isWaiting ? tr('chat.thinking') : '');
    $('sayPlain').setAttribute('aria-pressed', !isOn);
    $('sayChat').setAttribute('aria-pressed', isOn);
    field.placeholder = hint;
    field.setAttribute('aria-label', hint);
    $('sayGo').textContent = tr(isBusy() ? 'say.stop' : isOn ? 'chat.send' : 'say.go');
    $('sayGo').classList.toggle('on', isBusy());
    $('sayVoice').textContent = isOn ? chat.label : speech.label;
    $('sayVoice').title = tr(isOn ? 'chat.withTitle' : 'say.voiceTitle');
    // Screen readers read it out whenever it is set.
    if (message !== $('sayMessage').textContent) $('sayMessage').textContent = message;
    // They would not want to hear every step of a download.
    $('sayMessage').dataset.progress = message === speech.message ? speech.progress : '';
  }
  return { sync };
}
