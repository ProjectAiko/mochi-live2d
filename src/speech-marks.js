import { EXPRESSIONS } from './expressions.js';
import { MOVES } from './gestures.js';
import { markFor } from './speech-tags.js';

/**
 * The buttons that put a mark such as [happy] into the line that somebody types. They look like what they put there, so nobody
 * has to be told how to write one.
 *
 * @param {{
 *   bars: { faces: HTMLElement, moves: HTMLElement },
 *   field: HTMLInputElement,
 *   tr: (key: string) => string,
 *   own: () => { name: string }[],
 * }} page `own` reads the faces that the character has itself
 */
export function createMarks({ bars, field, tr, own }) {
  let listed = '';

  function insert(mark) {
    // The text may still be selected from the last time. A mark goes in front of it instead of replacing it.
    const at = field.selectionStart ?? field.value.length;
    field.value = field.value.slice(0, at) + mark + field.value.slice(at);
    field.focus();
    field.setSelectionRange?.(at + mark.length, at + mark.length);
  }

  function fill(bar, names) {
    for (const button of [...bar.children]) button.remove();
    bar.append(
      ...names.map((name) => {
        const mark = markFor(name),
          button = Object.assign(document.createElement('button'), { textContent: mark });
        button.onclick = () => insert(mark);
        return button;
      }),
    );
  }

  /** Other names need other buttons. They stay as they are otherwise, so that the focus does as well. */
  function sync() {
    const usual = Object.keys(EXPRESSIONS).map((id) => tr('expr.' + id)),
      faces = [...usual, ...own().map(({ name }) => name), tr('speech.plain')],
      moves = MOVES.map((id) => tr('act.' + id)),
      known = JSON.stringify([faces, moves]);
    if (known === listed) return;
    listed = known;
    fill(bars.faces, faces);
    fill(bars.moves, moves);
  }
  return { sync };
}
