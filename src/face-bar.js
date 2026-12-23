import { idOfExpression } from './hotkey-script.js';

// The style sheet draws the key, because a new language replaces the text. There
// is little room in the corner of a button.
function showKey(button, label) {
  if (label) {
    button.dataset.key = label.replace('Num ', 'N');
    button.setAttribute('aria-keyshortcuts', label.replace('Num ', ''));
  } else {
    delete button.dataset.key;
    button.removeAttribute('aria-keyshortcuts');
  }
}

// The buttons for faces: the ones of the page, and after them those of the
// character. `key` is the data attribute that holds the name of a face.
export function createFaceBar({ bar, key, press }) {
  const own = new Map();
  let shown = null;

  function bind(button) {
    button.onclick = () => press(button.dataset[key]);
  }

  function show(name) {
    shown = name;
    for (const button of bar.children) button.classList.toggle('on', button.dataset[key] === name);
  }

  function rebuild(faces) {
    for (const button of own.values()) button.remove();
    own.clear();
    for (const { id } of faces) {
      const button = document.createElement('button');
      button.className = 'own-face';
      button.dataset[key] = id;
      bind(button);
      own.set(id, button);
    }
    bar.append(...own.values());
  }

  for (const button of bar.children) bind(button);
  return {
    show,
    // `labels` are those of the hotkeys. Only another list needs other buttons,
    // so that the focus stays where it is.
    sync(faces, labels) {
      const ids = faces.map(({ id }) => id);
      if (ids.join() !== [...own.keys()].join()) rebuild(faces);
      for (const { id, name } of faces) Object.assign(own.get(id), { textContent: name, title: name });
      for (const button of bar.children) showKey(button, labels.get(idOfExpression(button.dataset[key])));
      show(shown);
    },
  };
}
