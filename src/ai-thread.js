// Shows the conversation with an AI. It only draws what is there; ai-chat.js knows what that means.
import { unitOf } from './ai-units.js';

const SIDES = { '-1': 'wind.left', 0: 'wind.alternate', 1: 'wind.right' };
const IDEAS = ['ai.idea.swing', 'ai.idea.face', 'ai.idea.skirt'];

function make(tag, className, ...inside) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (inside.length === 1 && typeof inside[0] === 'string') node.textContent = inside[0];
  else node.append(...inside.filter(Boolean));
  return node;
}
function makeButton(text, act, { className = '', isPressed, isDisabled = false } = {}) {
  const button = make('button', className, text);
  button.type = 'button';
  button.onclick = act;
  button.disabled = isDisabled;
  if (isPressed !== undefined) button.setAttribute('aria-pressed', String(isPressed));
  return button;
}

/**
 * @param {{ $: Function, tr: Function, labelFor: (part: string) => string, explain: (cause: unknown, who: { name: string, model?: string }) => string,
 *   hasEarlier: (ids: string[]) => boolean, chat: ReturnType<typeof import('./ai-chat.js').createChat>,
 *   onIdea: (text: string) => void }} page
 */
export function createThread({ $, tr, labelFor, explain, hasEarlier, chat, onIdea }) {
  const made = new Map();
  let clock = null, lastIdeas = '';
  const nameOf = (ids) => labelFor(unitOf(ids));

  function titleOf({ part, set, group, label }) {
    if (set) return tr('ai.set.' + set);
    if (part) return labelFor(part);
    if (group) return tr('group.' + group);
    return tr(label.startsWith('wind.') ? 'wind.title' : 'tab.rig');
  }
  function valueOf({ field, label }, value) {
    if (label === 'layer.visible') return tr(value ? 'ai.shown' : 'ai.hidden');
    return field === 'wind.direction' ? tr(SIDES[value]) : String(Math.round(value * 100) / 100);
  }
  // A set has no value of its own, only how it changes.
  function textOf(change) {
    const { set, label, now, to } = change;
    if (set) return label === 'layer.scale' ? `${tr(label)} ×${to}` : `${tr(label)} ${to > 0 ? '+' : ''}${to}`;
    if (label === 'layer.visible') return `${valueOf(change, now)} → ${valueOf(change, to)}`;
    return `${tr(label)} ${valueOf(change, now)} → ${valueOf(change, to)}`;
  }
  function changeList(changes) {
    const titles = [...new Set(changes.map(titleOf))];
    return make('ul', 'ai-changes', ...titles.map((title) => make('li', '',
      make('b', '', title),
      make('span', '', changes.filter((change) => titleOf(change) === title).map(textOf).join(' · ')))));
  }

  function thumbs({ ids, thumbs: [before, after] }) {
    const figure = (src, text) => {
      const image = make('img');
      Object.assign(image, { src, alt: `${nameOf(ids)} · ${text}` });
      return make('figure', '', image, make('figcaption', '', text));
    };
    return make('div', 'ai-drawn', make('b', '', nameOf(ids)),
      make('div', 'ai-thumbs', figure(before, tr('ai.before')), figure(after, tr('ai.after'))));
  }

  // Only one of the new faces can be on the character at a time.
  const faceText = ({ name, isNew }) => tr(isNew ? 'ai.face' : 'ai.faceChanged', { name });
  const faceRow = (faces, isTop, { face }) => make('div', 'ai-faces', ...faces.map((one, index) => (isTop
    ? makeButton(faceText(one), () => chat.chooseFace(index), { isPressed: index === face })
    : make('span', '', faceText(one)))));

  function choice({ isBefore, isLocked }) {
    return [
      make('div', 'pill-group ai-compare',
        makeButton(tr('ai.before'), () => chat.compare(true), { isPressed: isBefore }),
        makeButton(tr('ai.after'), () => chat.compare(false), { isPressed: !isBefore })),
      make('div', 'ai-choice',
        makeButton(tr('ai.take'), chat.take, { className: 'primary', isDisabled: isLocked }),
        makeButton(tr('ai.leave'), chat.leave, { isDisabled: isLocked })),
    ];
  }
  function outcomeText({ outcome, saved }) {
    if (outcome !== 'taken') return tr('ai.outcome.' + outcome);
    if (!saved) return tr('ai.outcome.taken');
    return tr(saved.isCopy ? 'ai.savedCopy' : 'ai.savedArt', saved) + (saved.isStored ? '' : '\n' + tr('files.temporary'));
  }

  function card(turn, isTop, view) {
    const drawn = turn.drawings.filter((drawing) => drawing.thumbs), ids = drawn.flatMap((drawing) => drawing.ids),
      canRestore = turn.outcome === 'taken' && ids.length && !turn.isRestored && hasEarlier(ids),
      box = make('div', 'ai-proposal',
        ...drawn.map(thumbs),
        turn.faces.length && faceRow(turn.faces, isTop, view),
        turn.changes.length && changeList(turn.changes),
        turn.refused.length && make('p', '', tr('ai.refused', { n: turn.refused.length })),
        ...(isTop ? choice(view) : [make('p', 'ai-outcome', turn.isRestored ? tr('ai.restored') : outcomeText(turn))]),
        canRestore && makeButton(tr('ai.restore'), () => chat.restore(ids, turn.id), { isDisabled: view.isLocked }));
    box.dataset.outcome = isTop ? 'top' : turn.outcome;
    return box;
  }

  function steps({ state, drawings }) {
    const now = state === 'asking' ? 0 : 1 + drawings.findIndex((drawing) => !drawing.thumbs),
      texts = [
        tr(state === 'asking' ? 'ai.thinking' : 'ai.thought'),
        ...drawings.map(({ ids }, i) => tr(i + 1 < now ? 'ai.drew' : i + 1 === now ? 'ai.drawing' : 'ai.drawNext', { name: nameOf(ids) })),
      ];
    return make('ol', 'ai-steps', ...texts.map((text, at) => {
      const line = make('li', '', make('span', '', text));
      line.dataset.state = at < now ? 'done' : at === now ? 'now' : 'later';
      if (at !== now) return line;
      clock = make('span', 'ai-seconds', tr('ai.seconds', { n: chat.seconds }));
      clock.setAttribute('aria-hidden', 'true'); // nobody wants to hear every second
      line.append(clock);
      return line;
    }));
  }

  function answerOf(turn, isTop, view) {
    const { state, reply, problem, isStopped, outcome, refused } = turn, isDone = state === 'done',
      hasFailed = !!problem || isStopped;
    return make('li', 'ai-answer',
      make('b', 'ai-by', turn.by),
      reply && make('p', 'ai-text', reply),
      !isDone && steps(turn),
      isDone && outcome && card(turn, isTop, view),
      isDone && !outcome && !reply && !hasFailed && make('p', 'ai-text', tr('ai.nothing')),
      isDone && !outcome && refused.length && make('p', 'ai-note', tr('ai.refused', { n: refused.length })),
      problem && make('p', 'ai-note is-bad', explain(problem.cause, problem)),
      isStopped && make('p', 'ai-note', tr('ai.stopped')),
      isDone && hasFailed && !outcome && makeButton(tr('ai.again'), () => chat.again(turn.id), { className: 'ai-again', isDisabled: !chat.canSend }));
  }
  function wishOf({ wish, about }) {
    return make('li', 'ai-wished', about.length && make('span', 'ai-tag', nameOf(about)), make('p', 'ai-text', wish));
  }

  // Only what is different is made again, so that selected text and the focus stay where they are.
  function nodesOf(turn, view, lang) {
    const isTop = turn.id === view.top, known = made.get(turn.id),
      key = [lang, turn, isTop, isTop && view.isBefore, isTop && view.face, view.isLocked, (turn.isStopped || !!turn.problem) && chat.canSend];
    if (known?.key.every((value, i) => value === key[i])) return known;
    const nodes = { key, wish: known?.key[0] === lang ? known.wish : wishOf(turn), answer: answerOf(turn, isTop, view) };
    made.set(turn.id, nodes);
    return nodes;
  }

  function syncIdeas(isBlank) {
    $('aiBlank').hidden = !isBlank;
    const texts = IDEAS.map((key) => tr(key)), known = texts.join('\n');
    if (known === lastIdeas) return;
    lastIdeas = known;
    $('aiIdeas').replaceChildren(...texts.map((text) => makeButton(text, () => onIdea(text))));
  }

  return {
    nameOf,
    /** @param {string} lang the language that the texts are in now */
    sync(lang) {
      const { turns } = chat.view, hadFocus = $('aiTurns').contains?.(document.activeElement) ?? false;
      syncIdeas(!turns.length);
      const nodes = turns.map((turn) => nodesOf(turn, chat.view, lang));
      for (const id of [...made.keys()].filter((known) => !turns.some((turn) => turn.id === known))) made.delete(id);
      const wanted = nodes.flatMap(({ wish, answer }) => [wish, answer]), there = [...$('aiTurns').children];
      if (wanted.length === there.length && wanted.every((node, i) => node === there[i])) return;
      $('aiTurns').replaceChildren(...wanted);
      // The button that was pressed is another one now, or gone.
      if (hadFocus && !$('aiTurns').contains(document.activeElement)) $('aiThread').focus({ preventScroll: true });
    },
    tick() {
      if (clock) clock.textContent = tr('ai.seconds', { n: chat.seconds });
    },
  };
}
