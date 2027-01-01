const KEY = 'mochi-workspace-v1';
const START = 'play';
/** What each workspace has in the panel. It starts with the first of them. */
export const WORKSPACES = {
  play: ['pose', 'face', 'speech'],
  edit: ['layer', 'warp', 'rig', 'physics'],
  animate: ['animation'],
  live: ['live', 'hotkeys', 'outputs'],
};
/** The talk with an AI takes the place of the panel in any of them. */
export const ASIDE = 'ai';
const NAMES = Object.keys(WORKSPACES),
  TABS = Object.values(WORKSPACES).flat();
// Below this width the list of layers lies over the stage, and only when somebody asks for it. See theme.css.
const NARROW = '(max-width: 900px)';

export const workspaceOf = (tab) => NAMES.find((name) => WORKSPACES[name].includes(tab)) ?? null;

/** What was on last time. The list of layers is of use where layers are edited, and elsewhere only to whoever opens it. */
export function readWorkspace(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage.getItem(KEY));
  } catch {
    // Damaged or blocked storage only costs the last choices.
  }
  const listOf = (name) => (typeof saved?.lists?.[name] === 'boolean' ? saved.lists[name] : name === 'edit');
  return {
    name: NAMES.includes(saved?.name) ? saved.name : START,
    lists: Object.fromEntries(NAMES.map((name) => [name, listOf(name)])),
  };
}

/**
 * The workspaces in the toolbar with their tabs, and the two panels beside the stage. A workspace only changes what there is to
 * see: what has `data-in` shows in the ones that it names, see workspaces.css. Whatever is running goes on.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   storage: Pick<Storage, 'getItem' | 'setItem'>,
 *   browser: { matchMedia?: typeof globalThis.matchMedia },
 *   open: (tab: string) => void,
 * }} page `open` is called for every button. It has to call `show`
 */
export function createWorkspaces({ $, storage, browser, open }) {
  const saved = readWorkspace(storage),
    narrow = browser.matchMedia?.(NARROW);
  let name = START,
    [tab] = WORKSPACES[START],
    { lists } = saved,
    latest = Object.fromEntries(NAMES.map((each) => [each, WORKSPACES[each][0]]));

  function keep() {
    try {
      storage.setItem(KEY, JSON.stringify({ name, lists }));
    } catch {
      // The choice still counts until the page is closed.
    }
  }

  function mark(button, isOn) {
    button.classList.toggle('on', isOn);
    button.setAttribute('aria-pressed', isOn);
  }

  function syncTabs() {
    Object.assign($('studioView').dataset, { workspace: name, aside: String(tab === ASIDE) });
    for (const button of $('workspaces').children) mark(button, button.dataset.workspace === name);
    for (const button of $('tabs').children) {
      button.hidden = workspaceOf(button.dataset.tab) !== name;
      mark(button, button.dataset.tab === tab);
    }
    // One alone is no choice.
    $('tabs').hidden = tab === ASIDE || WORKSPACES[name].length === 1;
    for (const each of [...TABS, ASIDE]) $(each).hidden = each !== tab;
    mark($('aiBtn'), tab === ASIDE);
  }

  const isListOver = () => $('leftPanel').classList.contains('mobile-open');
  function syncList() {
    $('leftPanel').classList.toggle('collapsed', !lists[name]);
    $('toggleLeft').classList.toggle('on', narrow?.matches ? isListOver() : lists[name]);
  }
  function coverStage(isOver) {
    $('leftPanel').classList.toggle('mobile-open', isOver);
    syncList();
  }

  const isPanelOpen = () => !$('rightPanel').classList.contains('collapsed');
  function setPanel(isOpen) {
    $('rightPanel').classList.toggle('collapsed', !isOpen);
    $('toggleRight').classList.toggle('on', isOpen);
  }

  function show(next) {
    const earlier = name;
    tab = next;
    if (next !== ASIDE) {
      name = workspaceOf(next);
      latest = { ...latest, [name]: next };
    }
    syncTabs();
    if (name === earlier) return;
    coverStage(false);
    keep();
  }

  for (const button of $('workspaces').children) button.onclick = () => open(latest[button.dataset.workspace]);
  for (const button of $('tabs').children) button.onclick = () => open(button.dataset.tab);
  $('aiBtn').onclick = $('aiClose').onclick = () => {
    const isShown = tab === ASIDE && isPanelOpen() && !$('studioView').hidden;
    setPanel(true);
    open(isShown ? latest[name] : ASIDE);
  };
  $('toggleRight').onclick = () => setPanel(!isPanelOpen());
  $('toggleLeft').onclick = () => {
    if (narrow?.matches) return coverStage(!isListOver());
    lists = { ...lists, [name]: !lists[name] };
    syncList();
    keep();
  };
  narrow?.addEventListener?.('change', () => coverStage(false));
  syncTabs();
  syncList();

  return {
    get name() {
      return name;
    },
    get tab() {
      return tab;
    },
    show,
    openPanel: () => setPanel(true),
    /** Goes back to where the last visit ended. */
    resume() {
      if (saved.name !== name) open(latest[saved.name]);
    },
  };
}
