const NO_KEY = '—';
const HEADINGS = { expression: 'dock.expr', action: 'dock.clips', view: 'live.output' };
const kindOf = (id) => id.split('.')[0];

function make(tag, className, children = []) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

// The box that shows the hotkey of something and learns another one. `idOf` and
// `nameOf` tell what it is for at the moment.
export function createKeyBox({ button, keys, tr, idOf, nameOf }) {
  button.onclick = () => {
    const next = keys.listening === idOf() ? null : idOf();
    // Safari does not focus a button that is clicked. Without the focus nothing
    // would end the question when the user goes on with something else.
    button.focus();
    keys.listen(next);
  };
  button.onblur = () => {
    if (keys.listening === idOf()) keys.listen(null);
  };
  return function sync(labels) {
    const isAsking = keys.listening === idOf(),
      text = isAsking ? tr('keys.press') : labels.get(idOf());
    button.textContent = text ?? NO_KEY;
    button.classList.toggle('on', isAsking);
    // The text next to a box is its name for a screen reader, which would leave
    // out what the box says.
    button.setAttribute('aria-label', `${nameOf()}: ${text ?? tr('keys.none')}`);
  };
}

// Every hotkey of this page, with a box to change it.
export function createKeyList({ box, keys, tr }) {
  const rows = new Map(),
    headings = new Map();

  function addRow(grid, id) {
    const name = make('span', 'key-name'),
      button = make('button', 'key-box');
    grid.append(make('label', 'key-item', [name, button]));
    const nameOf = () => name.textContent;
    rows.set(id, { name, sync: createKeyBox({ button, keys, tr, idOf: () => id, nameOf }) });
  }

  function rebuild(ids) {
    for (const child of [...box.children]) child.remove();
    rows.clear();
    headings.clear();
    for (const kind of new Set(ids.map(kindOf))) {
      if (HEADINGS[kind]) {
        headings.set(HEADINGS[kind], make('span', 'live-label'));
        box.append(headings.get(HEADINGS[kind]));
      }
      const grid = make('div', 'key-grid');
      for (const id of ids) if (kindOf(id) === kind) addRow(grid, id);
      box.append(grid);
    }
  }

  return function sync() {
    const { items, labels } = keys,
      ids = items.map(({ id }) => id);
    if (ids.join() !== [...rows.keys()].join()) rebuild(ids);
    for (const [key, heading] of headings) heading.textContent = tr(key);
    for (const { id, label } of items) {
      rows.get(id).name.textContent = label;
      rows.get(id).sync(labels);
    }
  };
}
