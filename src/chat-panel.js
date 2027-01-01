import { createChat } from './chat.js';
import { createConnection } from './chat-connection.js';
import { createChatLog } from './chat-log.js';
import { promptFor } from './chat-prompt.js';
import { SERVICES, readAddress } from './chat-services.js';
import { createTagReader } from './speech-tags.js';

// Ollama takes such pages without being told to.
const NEARBY = ['localhost', '127.0.0.1'];

/**
 * The card for talking with the character: an AI answers as the character, whose voice and face act what it writes. Nothing goes
 * to a service before the user turns this on.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string, values?: object) => string,
 *   settings: ReturnType<typeof import('./chat-settings.js').createChatSettings>,
 *   browser: typeof globalThis,
 *   speech: ReturnType<typeof import('./speech-panel.js').createSpeechPanel>,
 *   editor: {
 *     openTab: (name: string) => void,
 *     faces: () => { id: string, name: string, values: object }[],
 *     character: () => { id: string, name: string, persona: string },
 *     describe: (persona: string) => void,
 *   },
 *   onChange: () => void,
 * }} page `editor` is what this needs from the rest of the page, and `onChange` tells that the line below the stage has changed
 */
export function createChatPanel({ $, tr, settings, browser, speech, editor, onChange }) {
  // The settings keep the last address that was right, with its key. Nobody is asked there while the field says something else.
  const connection = createConnection({
      settings, browser, onChange: sync, address: () => (hasAddress ? settings.now.address : null),
    }),
    talk = createChat({ ask, browser, onChange: sync }),
    showLog = createChatLog({ place: $('chatLines'), readTag: createTagReader(editor.faces) });
  let problem = null,
    listed = '',
    hasAddress = true,
    partner = editor.character().id;

  function ask(question) {
    const { name, persona } = editor.character();
    return connection.ask({ ...question, system: promptFor({ name, persona, lang: speech.lang, own: editor.faces() }) });
  }

  function explain({ reason, detail }, { service, address, model } = connection.chosen) {
    const isOwn = service === 'own',
      // A program at home may be closed, or closed to this page.
      key = isOwn && ['offline', 'no-answer'].includes(reason) ? 'offline-own' : reason;
    return tr('chat.error.' + key, { name: isOwn ? tr('chat.own') : SERVICES[service].name, model, address, detail });
  }

  function stateOf({ isChecking, problem: trouble, count }) {
    if (isChecking) return tr('chat.checking');
    if (trouble) return explain(trouble);
    if (count === null) return '';
    return count ? tr('chat.ready', { count }) : explain({ reason: 'no-models' });
  }

  // The menu stays as it is while nothing in it is different, so that nobody loses it while it is open.
  function syncModels() {
    const { menu, model } = connection,
      known = JSON.stringify(menu);
    if (known !== listed) {
      listed = known;
      for (const option of [...$('chatModel').children]) option.remove();
      $('chatModel').append(...menu.map(({ id, name }) => new Option(name, id)));
    }
    $('chatModel').disabled = !menu.length;
    $('chatModel').value = model?.id ?? '';
  }

  function sync() {
    const state = stateOf(connection),
      { messages, isBusy } = talk;
    syncModels();
    // Screen readers read it out whenever it is set.
    if (state !== $('chatMessage').textContent) $('chatMessage').textContent = state;
    $('chatTalk').hidden = !messages.length;
    showLog(messages, { names: { user: tr('chat.you'), assistant: editor.character().name }, isBusy });
    onChange();
  }

  // What the page says about the chosen service.
  function syncService() {
    const { service } = settings.now,
      { name, keyPage } = SERVICES[service],
      { protocol, hostname, origin } = browser.location ?? {},
      isFile = protocol === 'file:',
      isOwn = service === 'own';
    $('chatAddressRow').hidden = $('chatAboutOwn').hidden = !isOwn;
    $('chatKey').placeholder = isOwn ? tr('chat.keyMaybe') : '';
    $('chatKeyPage').hidden = isOwn;
    if (keyPage) Object.assign($('chatKeyPage'), { href: keyPage, textContent: tr('chat.keyPage', { name }) });
    $('chatAboutClaude').hidden = service !== 'claude';
    $('chatAboutOllama').hidden = !isOwn || NEARBY.includes(hostname);
    $('chatAboutOllama').textContent = isFile ? tr('chat.more.file') : tr('chat.more.ollama', { origin });
    // Browsers let every other file read what one of them keeps.
    $('chatKeepsRow').hidden = isFile;
    $('chatAboutKey').textContent = tr(isFile ? 'chat.more.key.file' : 'chat.more.key');
  }

  function fill() {
    const { service, address, keeps } = settings.now;
    $('chatService').value = service;
    $('chatAddress').value = address;
    $('chatKey').value = settings.keyOf(service);
    $('chatKeeps').checked = keeps;
    hasAddress = true;
    syncService();
  }

  function syncPersona() {
    const { persona } = editor.character();
    // Whoever is writing it does not lose their place.
    if (persona !== $('chatPersona').value) $('chatPersona').value = persona;
  }

  function open() {
    editor.openTab('speech');
    $('chatCard').open = true;
    $('chatCard').scrollIntoView?.({ block: 'start' });
  }

  // Another service, key or address. Nobody is asked about it as long as the character only says lines.
  function renew() {
    problem = null;
    if (settings.now.isOn) return void connection.check();
    connection.reset();
    sync();
  }

  function stop() {
    talk.stop();
    speech.stop();
  }
  function clear() {
    stop();
    problem = null;
    talk.clear();
  }

  function turn(isOn) {
    settings.change({ isOn });
    problem = null;
    if (!isOn) talk.stop();
    else {
      open();
      if (connection.count === null && !connection.isChecking) connection.check();
    }
    sync();
  }

  async function send(text) {
    speech.stop();
    problem = null;
    const before = talk.messages.length,
      trouble = await talk.send(text, speech.sayInPieces());
    if (!trouble) return true;
    problem = trouble;
    if (trouble.reason === 'no-key') {
      open();
      $('chatKey').focus();
    }
    sync();
    return talk.messages.length > before;
  }

  $('chatService').onchange = () => {
    settings.change({ service: $('chatService').value });
    fill();
    renew();
  };
  // A key is for the address above it, so it only stays in its field until that is one.
  function takeKey() {
    const { service } = settings.now;
    if (service !== 'own' || hasAddress) settings.setKey(service, $('chatKey').value.trim());
  }
  $('chatAddress').onchange = () => {
    const address = readAddress($('chatAddress').value),
      isWaiting = $('chatKey').value.trim() !== settings.keyOf('own');
    hasAddress = !!address;
    if (address) {
      settings.change({ address });
      if (isWaiting) takeKey();
      fill();
    }
    renew();
  };
  $('chatKey').onchange = () => {
    takeKey();
    renew();
  };
  $('chatKeeps').onchange = () => settings.change({ keeps: $('chatKeeps').checked });
  $('chatModel').onchange = () => {
    const { service, models } = settings.now;
    settings.change({ models: { ...models, [service]: $('chatModel').value } });
    problem = null;
    sync();
  };
  $('chatPersona').oninput = () => editor.describe($('chatPersona').value);
  $('chatClear').onclick = clear;

  for (const [id, { name }] of Object.entries(SERVICES)) $('chatService').append(new Option(name ?? '', id));
  $('chatCard').open = settings.now.isOn;
  fill();
  if (settings.now.isOn) connection.check();

  return {
    /** Whether an AI answers what the user types. */
    get isOn() {
      return settings.now.isOn;
    },
    turn,
    /** Whether an answer is on its way. */
    get isBusy() {
      return talk.isBusy;
    },
    /** Whether nothing of it is there yet. */
    get isWaiting() {
      return talk.isWaiting;
    },
    /** The name of the AI. */
    get label() {
      return tr('chat.with', { name: connection.model?.name ?? '…' });
    },
    /** Why there was no answer. */
    get message() {
      return problem ? explain(problem, connection.asked) : '';
    },
    /**
     * Asks the AI something. The character says the answer, instead of anything that it is still saying.
     *
     * @param {string} text
     * @returns {Promise<boolean>} whether the question is a part of the conversation. It is not if nothing was answered
     */
    send,
    /** Ends the answer and the voice. */
    stop,
    /** Shows the settings. */
    open,
    /** Somebody has changed a key elsewhere on the page. */
    syncKeys() {
      fill();
      renew();
    },
    /** The character is another one, or has changed. Another one knows nothing of the conversation. */
    syncCharacter() {
      const { id } = editor.character();
      syncPersona();
      if (id === partner) return;
      partner = id;
      if (talk.messages.length) clear();
    },
    translate() {
      for (const option of $('chatService').children)
        option.textContent = SERVICES[option.value].name ?? tr('chat.service.own');
      syncService();
      // The page also comes here at its start, as soon as the character is there.
      syncPersona();
      sync();
    },
  };
}
