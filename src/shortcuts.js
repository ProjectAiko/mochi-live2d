const STORE = 'mochi-keys-v1';
// Letters and digits by their place on the keyboard. An input method changes
// what they type, but not where they are.
const KEYS = /^(Key|Digit|Numpad)([A-Z\d])$/;
const LONGEST_LABEL = 5;
const MODIFIERS = ['Control', 'Meta', 'Alt', 'Shift'];
const isPlain = ({ ctrlKey, metaKey, altKey, shiftKey }) => !(ctrlKey || metaKey || altKey || shiftKey);
const isOwn = ({ id }) => id.startsWith('expression.my-');

function readKey({ code, key }) {
  const [, kind, name] = KEYS.exec(code) ?? [];
  if (!kind) return null;
  if (kind === 'Numpad') return { code, label: 'Num ' + name };
  // Keyboards differ in the letters that are printed on them.
  const isTyped = kind === 'Key' && /^[!-~]$/.test(key);
  return { code, label: isTyped ? key.toUpperCase() : name };
}

function readSaved(storage) {
  try {
    const saved = JSON.parse(storage.getItem(STORE)) ?? {};
    const isKey = ([, key]) =>
      KEYS.test(key?.code) && typeof key.label === 'string' && key.label.length <= LONGEST_LABEL;
    return new Map(Object.entries(saved).filter(isKey));
  } catch {
    // Damaged or blocked storage only costs the keys.
    return new Map();
  }
}

// The keys of expressions, actions and views while this page has the focus. They
// belong to the person at the keyboard and not to a character, so they stay in
// the browser. `items` are the hotkeys that there are at the moment.
export function createShortcuts({ storage, items, run, isBlocked, onChange, report }) {
  let keys = readSaved(storage),
    listening = null;

  // Another character may use a key for one of its faces. A face of the
  // character comes before everything that all of them share.
  function holders() {
    const all = items(),
      byCode = new Map();
    for (const item of [...all.filter(isOwn), ...all.filter((item) => !isOwn(item))]) {
      const code = keys.get(item.id)?.code;
      if (code && !byCode.has(code)) byCode.set(code, item);
    }
    return byCode;
  }

  function save(next) {
    keys = next;
    try {
      storage.setItem(STORE, JSON.stringify(Object.fromEntries(keys)));
    } catch {
      // The keys still work until the page is closed.
    }
  }

  function listen(id) {
    listening = id;
    onChange();
  }

  // Takes the key from whatever has it here.
  function assign(id, key) {
    const loser = holders().get(key.code);
    const here = new Set(items().map((item) => item.id));
    const others = [...keys].filter(([other, { code }]) => other !== id && !(here.has(other) && code === key.code));
    save(new Map([...others, [id, key]]));
    if (!loser || loser.id === id) return;
    const winner = items().find((item) => item.id === id);
    report('keys.moved', { key: key.label, from: loser.label, to: winner.label });
  }

  function learn(event) {
    // More is about to come.
    if (MODIFIERS.includes(event.key)) return;
    if (event.key === 'Tab') return listen(null);
    // These belong to the browser and to the undo of this page.
    if (event.ctrlKey || event.metaKey) return report('keys.only');
    event.preventDefault();
    event.stopImmediatePropagation();
    const isRemoval = ['Backspace', 'Delete'].includes(event.key);
    const key = isPlain(event) ? readKey(event) : null;
    if (isRemoval) save(new Map([...keys].filter(([id]) => id !== listening)));
    else if (key) assign(listening, key);
    else if (event.key !== 'Escape') return report('keys.only');
    listen(null);
  }

  function onKey(event) {
    // An undo can take away what the key is for.
    if (listening && !items().some(({ id }) => id === listening)) listening = null;
    if (listening) return learn(event);
    if (!isPlain(event) || event.isComposing || isBlocked(event)) return;
    const item = holders().get(event.code);
    if (!item) return;
    event.preventDefault();
    if (!event.repeat) run(item);
  }

  return {
    get listening() {
      return listening;
    },
    get items() {
      return items();
    },
    // The labels of the keys that do something at the moment, by item.
    get labels() {
      return new Map([...holders().values()].map(({ id }) => [id, keys.get(id).label]));
    },
    listen,
    onKey,
  };
}
