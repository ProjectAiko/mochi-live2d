import { createChat } from './ai-chat.js';
import { createComposer } from './ai-composer.js';
import { createAiKeys } from './ai-keys.js';
import { createLocalAi } from './ai-local.js';
import { createPrograms } from './ai-programs.js';
import { createThread } from './ai-thread.js';
import { createWebAi } from './ai-web.js';

const PROBLEMS = ['not-started', 'too-long', 'no-answer', 'no-picture', 'missing'];

/**
 * The panel for AIs. The user talks with one of them, which changes settings and has another one draw layers again. The character
 * only has what the user has taken. In the desktop program these are the AI programs of the computer, and in a browser services that
 * take the user's own key.
 *
 * @param {{
 *   $: (id: string) => HTMLElement,
 *   tr: (key: string, values?: object) => string,
 *   desktop: { programs: Function, ask: Function, draw: Function, stop: Function, signIn: Function } | undefined,
 *   storage: Pick<Storage, 'getItem' | 'setItem'>,
 *   settings: ReturnType<typeof import('./chat-settings.js').createChatSettings>,
 *   browser: typeof globalThis,
 *   makeCanvas: (width: number, height: number) => HTMLCanvasElement,
 *   editor: {
 *     lang: () => string,
 *     labelFor: (part: string) => string,
 *     character: () => string,
 *     look: (proposal?: object | null) => { model: object, state: object, textures: object },
 *     portrait: (height: number, options?: { isPaper?: boolean, proposal?: object | null }) => string,
 *     take: (state: object) => boolean,
 *     hasEarlier: (ids: string[]) => boolean,
 *     savePictures: (pictures: object) => Promise<{ name: string, isCopy: boolean, isStored: boolean } | null>,
 *     restorePictures: (ids: string[]) => Promise<{ name: string, isCopy: boolean, isStored: boolean } | null>,
 *   },
 *   onChange: () => void,
 *   onKey: () => void,
 * }} page `settings` has the keys, and `onKey` tells that one is another one now. `look` and `portrait` are with what is proposed there. `portrait` gives a PNG file in Base64, and `onChange` tells that
 *   the stage has something else to show
 */
export function createAiPanel({ $, tr, desktop, storage, settings, browser, makeCanvas, editor, onChange, onKey }) {
  const source = desktop ? createLocalAi(desktop) : createWebAi({ settings, browser }),
    programs = createPrograms({ source, storage, onChange: sync }),
    keys = source.hasKeys && createAiKeys({ $, tr, settings, browser, onKey: changeKey }),
    chat = createChat({ source, browser, programs, editor, makeCanvas, onChange: change, onTick: () => thread.tick() }),
    thread = createThread({
      $, tr, explain, chat, labelFor: editor.labelFor, hasEarlier: editor.hasEarlier, onIdea: (text) => composer.write(text),
    }),
    composer = createComposer({ $, tr, chat, nameOf: thread.nameOf });

  function explain(problem, { name, model = '' }) {
    const { kind, reason, detail, message } = problem ?? {};
    if (reason) return tr('chat.error.' + reason, { name, model, detail, address: '' });
    if (PROBLEMS.includes(kind)) return tr('ai.error.' + kind, { name, detail: detail ?? '' }).trim();
    if (message?.startsWith('ai.error.')) return tr(message, { detail: problem.cause?.message ?? '' });
    return tr('ai.error.not-started', { name, detail: message ?? String(problem) });
  }

  function change() {
    sync();
    onChange();
  }

  const stateOf = ({ state }) => tr('ai.state.' + state);
  function summary() {
    if (programs.isLooking) return ['connecting', tr('ai.looking')];
    if (programs.problem) return ['off', explain(programs.problem, { name: 'Mochi' })];
    if (!programs.isKnown) return ['off', ''];
    const { asked } = programs;
    if (!asked) return ['off', tr('ai.none')];
    return programs.isReady(asked)
      ? ['ready', [asked.name, asked.model?.label].filter(Boolean).join(' · ')]
      : ['off', `${asked.name} · ${stateOf(asked)}`];
  }

  function fillMenu(id, options, value) {
    const known = JSON.stringify(options);
    if ($(id).dataset.known !== known) {
      $(id).dataset.known = known;
      $(id).replaceChildren(...options.map(([key, name]) => new Option(name, key)));
    }
    $(id).value = value;
    $(id).disabled = !options.length;
  }

  function aboutKey({ state, problem, name, model }, isPainter) {
    if (state === 'no-key') return tr(isPainter ? 'ai.key.painter' : 'ai.key.hint', { name });
    return explain(problem, { name, model: model?.label });
  }
  // What is left to do before a program answers.
  function setupOf(program) {
    const box = document.createElement('div'), about = document.createElement('p'), isMissing = program.state === 'missing';
    box.className = 'ai-setup';
    box.append(about);
    if (keys) {
      about.textContent = aboutKey(program, program.id !== programs.asked?.id);
      return box;
    }
    about.textContent = tr(isMissing ? 'ai.install' : 'ai.signInHint', { name: program.name });
    if (isMissing) {
      const command = document.createElement('code');
      command.textContent = program.install;
      box.append(command);
      return box;
    }
    const button = document.createElement('button');
    button.textContent = tr('ai.signIn', { name: program.name });
    button.onclick = async () => {
      try {
        await source.signIn(program.id);
      } catch (problem) {
        about.textContent = explain(problem, program);
      }
    };
    box.append(button);
    return box;
  }

  function sync() {
    const [state, text] = summary(), { asked, painter, all } = programs,
      named = (program) => [program.id, programs.isReady(program) ? program.name : `${program.name} · ${stateOf(program)}`];
    $('aiState').dataset.state = state;
    if (text !== $('aiStateText').textContent) $('aiStateText').textContent = text;
    $('aiLook').disabled = programs.isLooking;
    fillMenu('aiProgram', all.map(named), asked?.id ?? '');
    fillMenu('aiModel', asked?.models.map(({ id, label }) => [id, label]) ?? [], asked?.model?.id ?? '');
    // One key is enough to begin, so nothing is said about a second one before the first is there.
    const isBegun = programs.isReady(asked) || !keys, helper = isBegun ? painter : null;
    $('aiModelRow').hidden = $('aiPainterRow').hidden = !isBegun;
    fillMenu('aiPainter', programs.painters.map(named), painter?.id ?? '');
    const unready = [...new Map([asked, helper].filter((program) => program && !programs.isReady(program)).map((program) => [program.id, program])).values()];
    $('aiSetup').replaceChildren(...unready.map(setupOf));
    if (keys) keys.sync({ asked, painter: helper });
    thread.sync(editor.lang());
    composer.sync();
  }
  function syncAbout() {
    const kind = source.hasKeys ? '.web' : '';
    $('aiMoreSent').textContent = tr('ai.more.sent' + kind);
    $('aiMoreCost').textContent = tr('ai.more.cost' + kind);
    $('aiKeys').hidden = $('aiMoreKeys').hidden = !source.hasKeys;
  }

  /** Somebody has opened the panel. The programs are only asked then. */
  function open() {
    sync();
    if (!programs.isLooking && (!programs.isKnown || source.isStale)) look();
  }
  // Whoever still has to do something sees right away what it is.
  async function look() {
    await programs.look();
    const isWaiting = !programs.isReady(programs.asked) || (!keys && !programs.isReady(programs.painter));
    if (isWaiting) $('aiWho').open = true;
  }
  function changeKey() {
    onKey();
    look();
  }

  $('aiLook').onclick = look;
  $('aiProgram').onchange = () => programs.chooseProgram($('aiProgram').value);
  $('aiPainter').onchange = () => programs.choosePainter($('aiPainter').value);
  $('aiModel').onchange = () => programs.chooseModel($('aiModel').value);

  syncAbout();

  return {
    open,
    /** What the stage shows on trial, see ai-trial.js. */
    get proposal() { return chat.proposal; },
    /** The user has pointed at some layers, and the next wish is about them. */
    pick: (ids) => composer.pick(ids),
    restore: (ids) => chat.restore(ids),
    translate() {
      for (const id of ['aiProgram', 'aiModel', 'aiPainter']) $(id).dataset.known = '';
      syncAbout();
      sync();
    },
    /** The pictures of the character are others now, also if it is the same one. */
    renew: () => chat.renew(),
    /** The settings or the character can be others now. Nobody sees this while a tab is open. */
    follow(isOpen) {
      if (chat.follow()) composer.forget();
      if (isOpen) sync();
    },
  };
}
