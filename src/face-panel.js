import { createFaceBar } from './face-bar.js';
import { MOST_FACES, addFace, isSameFace, renameFace } from './faces.js';
import { idOfExpression } from './hotkey-script.js';
import { createKeyBox } from './key-list.js';

// An input method uses Enter and Escape as well. Safari only tells by this code.
const COMPOSING = 229;
const isEmpty = (values) => Object.keys(values).length === 0;

// The faces of a character: their buttons below the stage and in the pose tab,
// and the card that names, changes and deletes them. `editor` is what this needs
// from the rest of the page.
export function createFacePanel({ $, tr, keys, editor }) {
  // The one that the card is about.
  let chosen = null;
  const field = $('faceName');
  const bars = [
    createFaceBar({ bar: $('exprBar'), key: 'expr', press }),
    createFaceBar({ bar: $('faceList'), key: 'face', press }),
  ];
  const syncKeyBox = createKeyBox({
    button: $('faceKey'), keys, tr,
    idOf: () => idOfExpression(chosen),
    nameOf: () => tr('face.key'),
  });
  const current = () => editor.faces().find(({ id }) => id === chosen);

  function press(name) {
    if (editor.faces().some(({ id }) => id === name)) chosen = name;
    editor.press(name);
    sync();
  }

  function save(faces) {
    editor.save(faces);
    sync();
  }

  function change(values) {
    save(editor.faces().map((face) => (face.id === chosen ? { ...face, values } : face)));
  }

  // The same button saves what the sliders show or leads there first.
  function syncApply() {
    const face = current();
    if (!face) return;
    const values = editor.onSliders(face.id),
      isNew = !!values && !isEmpty(values) && !isSameFace(values, face.values);
    $('faceApply').textContent = tr(values ? 'face.update' : 'face.adjust');
    $('faceApply').disabled = !!values && !isNew;
    $('faceApply').classList.toggle('primary', isNew);
  }

  function sync() {
    const faces = editor.faces(),
      face = current(),
      { labels } = keys;
    for (const bar of bars) bar.sync(faces, labels);
    $('faceAdd').disabled = $('faceNew').disabled = faces.length >= MOST_FACES;
    $('faceEmpty').hidden = faces.length > 0;
    $('faceList').hidden = !faces.length;
    $('faceEditor').hidden = !face;
    if (!face) return;
    if (document.activeElement !== field) field.value = face.name;
    syncKeyBox(labels);
    syncApply();
  }

  function add() {
    const taken = editor.take();
    if (!taken) return;
    const { values, hint } = taken;
    if (isEmpty(values)) return editor.report(hint);
    const faces = addFace(editor.faces(), tr('face.new'), values);
    chosen = faces.at(-1).id;
    editor.save(faces);
    editor.hold(chosen);
    sync();
    field.focus();
    field.select();
    editor.report('face.saved');
  }

  $('faceAdd').onclick = $('faceNew').onclick = add;
  $('faceApply').onclick = () => {
    const values = editor.onSliders(chosen);
    if (!values) return editor.press(chosen, { isByHand: true });
    change(values);
    editor.report('face.updated', { name: current().name });
  };
  $('faceDelete').onclick = () => {
    const { name } = current(),
      place = editor.faces().findIndex(({ id }) => id === chosen);
    save(editor.faces().filter(({ id }) => id !== chosen));
    // This button is gone as well, and the keyboard needs a place to go on from.
    const left = [...$('faceList').children];
    (left[place] ?? left.at(-1) ?? $('faceNew')).focus();
    editor.report('face.deleted', { name });
  };
  field.onblur = () => {
    if (current()) save(renameFace(editor.faces(), chosen, field.value));
  };
  field.onkeydown = (event) => {
    if (event.isComposing || event.keyCode === COMPOSING) return;
    if (event.key === 'Escape') field.value = current().name;
    if (event.key === 'Enter' || event.key === 'Escape') field.blur();
  };

  return {
    sync,
    // The sliders have moved.
    follow: syncApply,
    show(name) {
      for (const bar of bars) bar.show(name);
      syncApply();
    },
  };
}
