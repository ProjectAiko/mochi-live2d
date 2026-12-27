// A page on which somebody sees what was found in a PSD, and puts right what is wrong.
import { missingParts } from './edit-state.js';
import { findParts, idsOf, partsOf } from './part-finder.js';
import { partLabel } from './part-labels.js';
import { createPreview, thumbnailOf } from './part-preview.js';

const GROUPS = {
  head: ['bangs', 'side', 'mid', 'back', 'ear', 'flower'],
  face: ['face', 'nose', 'blush', 'shadow'],
  eyes: ['brow', 'upper', 'lower', 'white', 'iris', 'glint', 'shut'],
  mouth: ['smile', 'cavity', 'lip', 'teeth', 'tongue', 'round'],
  body: ['neck', 'body', 'belt', 'skirt', 'tail'],
  limbs: ['arm', 'fore', 'cuff', 'hand', 'thigh', 'calf', 'shoe'],
};
const MOUTHS = ['smile', 'cavity', 'round'];
// The template calls these after what Aiko has there. Other characters have more than that.
const WIDER = new Set(['ear', 'neck', 'tail']);
const SIDES = ['R', 'L', 'both'];
const THUMB = 88;
const PREVIEW = 900;

const needsLook = ({ by, isSure }) => by !== 'you' && by !== 'empty' && !isSure;

/** The names of the parts that nothing was found for and that a character needs to move. */
export function lackingParts(found, doc) {
  const ids = found.flatMap(idsOf), hasMouth = MOUTHS.some((id) => ids.includes(id));
  const { required } = missingParts(doc, hasMouth ? [...ids, ...MOUTHS] : ids);
  return [...new Set(required.map((id) => id.replace(/[RL]$/, '')))];
}

export function createPartPicker({ $, tr, lang, makeCanvas }) {
  const element = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className, ...props });
  const nameOf = (part) => (WIDER.has(part) ? tr(`parts.${part}`) : partLabel(part, lang()));

  function partMenu(kinds, name) {
    const menu = element('select', 'match-kind'), listed = new Set(Object.values(GROUPS).flat());
    menu.setAttribute('aria-label', tr('parts.part', { name }));
    menu.append(element('option', '', { value: '', textContent: tr('parts.unused') }));
    const signs = [...kinds.all].filter((part) => !listed.has(part));
    for (const [group, parts] of Object.entries({ ...GROUPS, signs })) {
      const list = element('optgroup', '', { label: tr(`parts.${group}`) });
      for (const part of parts)
        if (kinds.all.has(part)) list.append(element('option', '', { value: part, textContent: nameOf(part) }));
      menu.append(list);
    }
    return menu;
  }
  function sideMenu(name) {
    const menu = element('select', 'match-side');
    menu.setAttribute('aria-label', tr('parts.side', { name }));
    menu.append(...SIDES.map((side) => element('option', '', { value: side, textContent: tr(`parts.${side}`) })));
    return menu;
  }
  function rowFor(layer, kinds) {
    const name = layer.name || '—', row = element('li', 'match-row'), words = element('div', 'match-words'),
      how = element('span', 'match-how'), picture = thumbnailOf(layer, THUMB, makeCanvas),
      kind = partMenu(kinds, name), side = sideMenu(name);
    picture.className = 'match-thumb';
    words.append(element('b', '', { textContent: name, title: [...layer.groups, name].join(' / ') }), how);
    row.append(picture, words, kind, side);
    return { row, how, kind, side };
  }

  const empty = () => [...$('partsRows').children].forEach((row) => row.remove());

  // The page behind must not be reached with the keyboard, where files can be deleted.
  function coverPage() {
    const page = $('partsPage'), before = document.activeElement,
      behind = [...page.parentElement?.children ?? []].filter((other) => other !== page && !other.inert);
    for (const other of behind) other.inert = true;
    page.hidden = false;
    return () => {
      page.hidden = true;
      for (const other of behind) other.inert = false;
      before?.focus?.();
    };
  }

  function showSums({ found, doc, count, isAll, isEmpty }) {
    const lacking = lackingParts(found, doc).map(nameOf);
    $('partsLacking').textContent = lacking.length ? tr('files.requiredParts', { names: lacking.join(', ') }) : '';
    $('partsToCheck').textContent = tr('parts.toCheck', { n: found.filter(needsLook).length });
    $('partsAll').textContent = tr('parts.all', { n: count });
    $('partsToCheck').setAttribute('aria-pressed', String(!isAll));
    $('partsAll').setAttribute('aria-pressed', String(isAll));
    $('partsNone').hidden = !isEmpty;
    $('partsTake').disabled = !found.some(({ part }) => part);
  }
  function showRow({ row, how, kind, side }, entry, kinds) {
    const { part, side: at, by } = entry;
    row.dataset.state = needsLook(entry) ? 'check' : part ? 'used' : 'unused';
    how.textContent = tr(`parts.by.${by === 'id' || by === 'label' ? 'name' : by ?? 'unknown'}`);
    kind.value = part ?? '';
    side.value = at ?? 'both';
    side.hidden = !kinds.pairs.has(part);
  }

  function createStage(psd, kinds) {
    const preview = createPreview(psd, PREVIEW, makeCanvas), stage = $('partsStage');
    let found = [], pointed;
    const isShown = (i) => !!found[i].part && !kinds.resting.has(found[i].part) && !psd.layers[i].hidden;
    const paint = () => preview.draw(stage.getContext('2d'), isShown, pointed);
    stage.width = preview.width;
    stage.height = preview.height;
    return {
      show(next) {
        found = next;
        paint();
      },
      point(i) {
        if (pointed === i) return;
        pointed = i;
        paint();
      },
    };
  }

  // The list of the layers.
  function createList(psd, { doc, kinds, choices, stage }) {
    let settled = choices, found = findParts(psd.layers, psd, doc, settled), isAll = !found.some(needsLook), hasChanged = false;
    // What was not certain once stays in its list, also after somebody has settled it.
    const doubtful = new Set();
    const order = psd.layers.map((_, i) => i).filter((i) => psd.layers[i].box).reverse(),
      rows = new Map(order.map((i) => [i, rowFor(psd.layers[i], kinds)]));
    function show() {
      found.forEach((entry, i) => needsLook(entry) && doubtful.add(i));
      for (const [i, parts] of rows) {
        showRow(parts, found[i], kinds);
        parts.row.hidden = !isAll && !doubtful.has(i);
      }
      showSums({ found, doc, count: rows.size, isAll, isEmpty: !isAll && !doubtful.size });
      stage.show(found);
    }
    function choose(i, choice) {
      hasChanged = true;
      settled = new Map([...settled, [i, choice]]);
      found = findParts(psd.layers, psd, doc, settled);
      show();
    }
    for (const [i, { row, kind, side }] of rows) {
      row.onpointerenter = row.onfocusin = row.onclick = () => stage.point(i);
      kind.onchange = () => choose(i, { part: kind.value || null });
      side.onchange = () => choose(i, { part: kind.value, side: side.value });
    }
    const filter = (all) => () => {
      isAll = all;
      show();
    };
    $('partsToCheck').onclick = filter(false);
    $('partsAll').onclick = filter(true);
    show();
    return { rows: [...rows.values()].map(({ row }) => row), found: () => found, hasChanged: () => hasChanged };
  }

  let current = null;
  /**
   * Shows what was found and waits for an answer.
   * @param {ReturnType<import('./psd.js').openPsd>} psd
   * @param {{ doc: object, choices?: Map<number, object> }} options
   * @returns {Promise<import('./part-finder.js').Found[] | null>} null if somebody changed their mind
   */
  function ask(psd, { doc, choices = new Map() }) {
    const kinds = partsOf(doc), stage = createStage(psd, kinds), list = createList(psd, { doc, kinds, choices, stage });
    empty();
    $('partsRows').append(...list.rows);
    $('partsRows').onpointerleave = () => stage.point(undefined);
    const uncover = coverPage();
    $($('partsTake').disabled ? 'partsCancel' : 'partsTake').focus();
    return new Promise((resolve) => {
      const close = (answer) => {
        current = null;
        empty();
        uncover();
        resolve(answer);
      };
      current = { close, hasChanged: list.hasChanged };
      $('partsCancel').onclick = $('partsClose').onclick = () => current?.close(null);
      $('partsTake').onclick = () => current?.close(list.found());
    });
  }
  /** For the Escape key. What somebody has chosen is not thrown away at once: the key only leads to the button for that. */
  function cancel() {
    const button = $('partsCancel');
    if (current?.hasChanged() && document.activeElement !== button) button.focus();
    else current?.close(null);
  }
  return { ask, cancel, isOpen: () => !!current };
}
