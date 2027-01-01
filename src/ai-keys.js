import { SERVICES } from './chat-services.js';

/**
 * The fields for the user's own keys: one for the service that answers, and one for the service that draws if that is another one.
 * The character's chat uses the same keys, so nobody has to enter one twice.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string, values?: object) => string,
 *   settings: ReturnType<typeof import('./chat-settings.js').createChatSettings>,
 *   browser: { location?: Location },
 *   onKey: () => void,
 * }} page `onKey` tells that a key is another one now, or stays in the browser now
 */
export function createAiKeys({ $, tr, settings, browser, onKey }) {
  // Browsers let every other file read what one of them keeps.
  const isFile = browser.location?.protocol === 'file:',
    fields = [['aiKey', 'aiKeyRow'], ['aiPaintKey', 'aiPaintKeyRow']];
  let owners = [null, null];

  fields.forEach(([field], at) => {
    $(field).onchange = () => {
      if (!owners[at]) return;
      settings.setKey(owners[at], $(field).value.trim());
      onKey();
    };
  });
  $('aiKeeps').onchange = () => {
    settings.change({ keeps: $('aiKeeps').checked });
    onKey();
  };

  function syncField([field, row], service, isAnother) {
    $(row).hidden = !service;
    if (!service) return;
    const { name, keyPage } = SERVICES[service], key = settings.keyOf(service);
    $(field + 'Name').textContent = tr('ai.key', { name });
    Object.assign($(field + 'Page'), { href: keyPage, textContent: tr('chat.keyPage', { name }) });
    // Whoever is entering one does not lose it.
    if (isAnother || document.activeElement !== $(field)) $(field).value = key;
  }

  return {
    /** @param {{ asked: { id: string } | null, painter: { id: string } | null }} chosen */
    sync({ asked, painter }) {
      const next = [asked?.id ?? null, painter && painter.id !== asked?.id ? painter.id : null];
      fields.forEach((field, at) => syncField(field, next[at], next[at] !== owners[at]));
      owners = next;
      $('aiKeeps').checked = settings.now.keeps;
      $('aiKeepsRow').hidden = isFile;
      $('aiAboutKey').textContent = tr(isFile ? 'chat.more.key.file' : 'chat.more.key');
    },
  };
}
