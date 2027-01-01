import { OLLAMA, SERVICES, isKey, readAddress } from './chat-services.js';

const KEY = 'mochi-chat-v1';
const KEYS = 'mochi-chat-keys-v1';
const LONGEST_MODEL = 200;

const USUAL = { isOn: false, service: 'claude', models: {}, address: OLLAMA, keeps: false };

const known = (values, isValid) =>
  Object.fromEntries(Object.keys(SERVICES).flatMap((id) => (isValid(values?.[id]) ? [[id, values[id]]] : [])));
const isModel = (value) => typeof value === 'string' && !!value && value.length <= LONGEST_MODEL;

// A key is for one site alone, so that of one's own service goes by its address.
const siteOf = (service, { address }) => (service === 'own' ? new URL(address).origin : service);
function withKey(keys, site, key) {
  const { [site]: _, ...others } = keys;
  return key ? { ...others, [site]: key } : others;
}

const READERS = {
  isOn: (value) => value === true,
  service: (value) => (Object.hasOwn(SERVICES, value) ? value : USUAL.service),
  models: (value) => known(value, isModel),
  address: (value) => (typeof value === 'string' && readAddress(value)) || USUAL.address,
  keeps: (value) => value === true,
};

/**
 * Which AI the character talks with. The keys are in a place of their own, and only there: they never go into a character, into
 * a file or to an output.
 *
 * @param {{ getItem: Function, setItem: Function, removeItem: Function }} storage
 */
export function createChatSettings(storage) {
  const load = (key) => {
    try {
      return JSON.parse(storage.getItem(key));
    } catch {
      // Damaged or blocked storage only costs the last choices.
      return null;
    }
  };
  const save = (key, values) => {
    try {
      if (values) storage.setItem(key, JSON.stringify(values));
      else storage.removeItem(key);
    } catch {
      // The choice still counts until the page is closed.
    }
  };

  const loadKeys = () =>
    Object.fromEntries(Object.entries(load(KEYS) ?? {}).filter(([, key]) => typeof key === 'string' && isKey(key)));
  const saveKeys = (all) => save(KEYS, Object.keys(all).length ? all : null);

  const saved = load(KEY);
  let now = Object.fromEntries(Object.entries(READERS).map(([key, read]) => [key, read(saved?.[key])])),
    keys = now.keeps ? loadKeys() : {};
  // A window that did not know of this may have kept one after all.
  if (!now.keeps) saveKeys({});

  // Whoever does not want keys to be kept means every window of the page, also those that were open before.
  const keepsStill = () => now.keeps && load(KEY)?.keeps !== false;

  // Another window of the page may have kept or removed keys in the meantime, so nothing else is written.
  function putKey(site, key) {
    now = { ...now, keeps: keepsStill() };
    keys = withKey(keys, site, key);
    if (now.keeps) saveKeys(withKey(loadKeys(), site, key));
  }

  return {
    /** @returns {Readonly<typeof USUAL>} */
    get now() {
      return now;
    },
    /** @param {Partial<typeof USUAL>} changes */
    change(changes) {
      const before = now;
      now = { ...now, keeps: keepsStill(), ...changes };
      save(KEY, now);
      if (now.keeps !== before.keeps) saveKeys(now.keeps ? { ...loadKeys(), ...keys } : {});
      // Nobody needs the key of the last address any more.
      const last = siteOf('own', before);
      if (last !== siteOf('own', now)) putKey(last, '');
    },
    keyOf: (service) => keys[siteOf(service, now)] ?? '',
    setKey: (service, key) => putKey(siteOf(service, now), key),
  };
}
