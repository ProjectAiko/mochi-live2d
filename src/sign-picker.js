import { readSign, SIGNS } from './hands.js';

// A picture tells everybody what a sign looks like. Its name is there for whoever cannot see it.
const PICTURES = {
  palm: '✋', fist: '✊', point: '☝️', peace: '✌️', thumb: '👍', ok: '👌', three: '3️⃣', four: '4️⃣', foxSign: '🦊', fingerHeart: '💗',
  catPaw: '🐾',
};

/**
 * A row of buttons for the sign that a hand makes, as its number in SIGNS. The first one is 0 and leaves it to the arm.
 * @param {HTMLElement} container
 * @param {{ nameOf: (sign: number) => string, pick: (sign: number) => void }} page
 * @returns shows the sign that is on. Its `label` also brings the names of the signs into another language, and `offer`
 *   tells which signs there are to pick from.
 */
export function createSignPicker(container, { nameOf, pick }) {
  const [row, label, bar] = ['div', 'span', 'div'].map((tag) => document.createElement(tag));
  row.className = 'control sign-row';
  bar.className = 'sign-bar';
  bar.setAttribute('role', 'group');
  const buttons = [null, ...SIGNS].map((name, sign) => {
    const button = document.createElement('button');
    if (name) button.textContent = PICTURES[name];
    button.onclick = () => pick(sign);
    return button;
  });
  bar.append(...buttons);
  row.append(label, bar);
  container.append(row);

  let [offered, shown] = [SIGNS.map((_, i) => i + 1), 0];
  // Whatever is on can be taken back, even if there is no picture of it any more.
  function enable() {
    buttons.forEach((button, sign) => {
      button.disabled = sign ? !offered.includes(sign) : !offered.length && !shown;
    });
  }
  function show(chosen) {
    // Both sides of a hand share a button.
    const on = SIGNS.indexOf(readSign(chosen).name) + 1;
    buttons.forEach((button, sign) => button.setAttribute('aria-pressed', String(sign === on)));
    if (chosen === shown) return;
    shown = chosen;
    enable();
  }
  show.label = (text) => {
    label.textContent = text;
    bar.setAttribute('aria-label', text);
    const [auto, ...signs] = buttons;
    auto.textContent = nameOf(0);
    signs.forEach((button, i) => {
      button.title = nameOf(i + 1);
      button.setAttribute('aria-label', button.title);
    });
  };
  show.offer = (signs) => {
    offered = signs;
    enable();
  };
  return show;
}
