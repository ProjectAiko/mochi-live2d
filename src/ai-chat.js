// The conversation with an AI about a character. What it proposes lies on top of what it has proposed before, so that the user can
// say "a little darker", and the character gets all of that only when the user takes it.
import { ANSWER, planChanges, questionFor, readAnswer } from './ai-adjust.js';
import { createJob } from './ai-job.js';
import { createPainting } from './ai-painting.js';
import { stateWith } from './ai-trial.js';
import { planDrawings, unitOf } from './ai-units.js';

// As high as an AI needs to see it. A larger one only costs more.
const PORTRAIT_HEIGHT = 1168;
const MOST_TURNS = 40;
const isPending = ({ outcome }) => outcome === 'pending';

/**
 * One thing that the user has said, with what became of it.
 * @typedef {{
 *   id: number, wish: string, about: string[], by: string,
 *   state: 'asking' | 'drawing' | 'done', isStopped: boolean, problem: { cause: unknown, name: string, model?: string } | null,
 *   reply: string, answer: object | null, changes: object[], faces: object[], refused: string[],
 *   drawings: { ids: string[], wish: string, thumbs: string[] | null }[],
 *   pictures: object, all: object | null,
 *   outcome: 'pending' | 'taken' | 'left' | 'gone' | null, saved: object | null, isRestored: boolean,
 * }} Turn `pictures` are the new ones of this turn, and `all` has those of the turns before as well
 */
const NEW = {
  state: 'asking', isStopped: false, problem: null, reply: '', answer: null, changes: [], faces: [], refused: [], drawings: [],
  pictures: {}, all: null, outcome: null, saved: null, isRestored: false,
};
// The pictures themselves are large, and only what is on trial needs them.
const settled = (turn, outcome) => ({ ...turn, outcome, pictures: {}, all: null });
/** Makes room for another turn. What is still on trial stays however long the conversation is. */
function shortened(turns) {
  const old = turns.filter((turn) => !isPending(turn)).slice(0, Math.max(0, turns.length + 1 - MOST_TURNS));
  return turns.filter((turn) => !old.includes(turn));
}

/** What a turn was about, for the next question. */
const talkOf = (turns) => turns.map(({ wish, reply, drawings, outcome }) => ({
  wish, reply, outcome,
  drawn: drawings.filter(({ thumbs }) => thumbs).map(({ ids, wish: order }) => ({ layer: unitOf(ids), wish: order })),
}));

/** @param {object} page `onChange` tells that the stage has something else to show as well, and `onTick` comes every second */
export function createChat({ source, browser, programs, editor, makeCanvas, onChange, onTick }) {
  const job = createJob({ stop: source.stop, browser, onChange: onTick }), paint = createPainting({ source, editor, makeCanvas }),
    threads = new Map();
  /** @type {Turn[]} */
  let turns = [];
  let owner = editor.character(), latest = 0, running = null, isBefore = false, face = 0, isSaving = false;
  // The copy that is about to take the place of the character, and that the conversation goes on with.
  let heir = null;

  const pending = () => turns.filter(isPending);
  const find = (id) => turns.find((turn) => turn.id === id);
  function patch(id, change) {
    turns = turns.map((turn) => (turn.id === id ? { ...turn, ...change } : turn));
  }
  function settle(outcome, isOne = isPending) {
    turns = turns.map((turn) => (isOne(turn) ? settled(turn, outcome) : turn));
  }

  function proposalOf(steps) {
    const answers = steps.map(({ answer }) => answer).filter(Boolean), pictures = steps.at(-1)?.all ?? null;
    return answers.length || pictures ? { answers, pictures } : null;
  }

  /** What an AI says to a wish, and what that means for the character. */
  async function answerTo({ id, wish, about }, program, below) {
    const seen = editor.look(below), canDraw = programs.isReady(programs.painter),
      picture = program.sees ? editor.portrait(PORTRAIT_HEIGHT, { isPaper: true, proposal: below }) : null,
      talk = talkOf(turns.filter((turn) => turn.id !== id)),
      outcome = await job.run((number) => source.ask({
        number, program: program.id, model: program.model?.id ?? '', schema: ANSWER, picture,
        text: questionFor({ doc: seen.model, state: seen.state, wish, about, lang: editor.lang(), talk, hasPicture: !!picture, canDraw, howToDraw: source.howToDraw }),
      }));
    if (!outcome) return null;
    if (outcome.problem) throw outcome.problem;
    const read = readAnswer(outcome.result), { changes, faces, refused } = planChanges(seen.model, seen.state, read),
      art = planDrawings(seen.model, seen.state, canDraw ? read.drawings : []);
    return {
      reply: read.reply, changes, faces, refused: [...refused, ...art.refused],
      answer: changes.length || faces.length ? { changes: read.changes, faces: read.faces } : null,
      drawings: art.drawings.map((drawing) => ({ ...drawing, thumbs: null })),
    };
  }

  /** Draws one picture of a turn, which then belongs to what the next one starts from. */
  async function draw(id, { ids, wish }, below) {
    const { answer, pictures } = find(id), all = { ...below?.pictures, ...pictures },
      proposal = { answers: [...(below?.answers ?? []), ...(answer ? [answer] : [])], pictures: Object.keys(all).length ? all : null },
      outcome = await job.run((number) => paint({ number, program: programs.painter.id, ids, wish, proposal }));
    if (!outcome || running !== id) return;
    if (outcome.problem) throw outcome.problem;
    const { thumbs, pictures: drawn } = outcome.result, turn = find(id);
    patch(id, {
      pictures: { ...turn.pictures, ...drawn },
      drawings: turn.drawings.map((drawing) => (drawing.ids === ids ? { ...drawing, thumbs } : drawing)),
    });
    onChange();
  }

  function finish(id) {
    const turn = find(id), below = pending().at(-1)?.all ?? null, hasArt = Object.keys(turn.pictures).length > 0;
    patch(id, {
      state: 'done', all: hasArt ? { ...below, ...turn.pictures } : below,
      outcome: turn.answer || hasArt ? 'pending' : null,
    });
    running = null;
    face = 0;
    onChange();
  }

  const canSend = () => !running && !isSaving && programs.isReady(programs.asked);

  async function send({ wish, about }) {
    if (!wish || !canSend()) return;
    const program = programs.asked, below = proposalOf(pending()), id = ++latest;
    turns = [...shortened(turns), { ...NEW, id, wish, about, by: [program.name, program.model?.label].filter(Boolean).join(' · ') }];
    running = id;
    isBefore = false;
    onChange();
    let who = { name: program.name, model: program.model?.label };
    try {
      const said = await answerTo(find(id), program, below);
      if (running !== id) return;
      patch(id, { ...said, state: 'drawing' });
      if (said.drawings.length) who = { name: programs.painter.name, model: programs.painter.drawsWith };
      for (const drawing of said.drawings) {
        onChange();
        await draw(id, drawing, below);
        if (running !== id) return;
      }
    } catch (cause) {
      if (running !== id) return;
      patch(id, { problem: { cause, ...who } });
    }
    finish(id);
  }

  /** What is there already stays. */
  function stop() {
    if (!running) return;
    const id = running;
    running = null;
    job.stop();
    patch(id, { isStopped: true });
    finish(id);
  }

  // Saving takes a moment, and nothing else may happen to the character in the meantime.
  async function save(id, work) {
    if (isSaving || running) return;
    isSaving = true;
    onChange();
    let problem = null;
    try {
      await work();
    } catch (cause) {
      problem = { cause: Error('ai.error.saving', { cause }), name: '' };
    }
    isSaving = false;
    heir = null;
    if (id) patch(id, { problem });
    onChange();
    return problem;
  }

  const take = () => {
    const steps = pending(), top = steps.at(-1);
    if (!top || editor.isHeld()) return;
    return save(top.id, async () => {
      const saved = top.all && await editor.savePictures(top.all, (copy) => { heir = copy; });
      if (top.all && !saved) return;
      const { model, state } = editor.look(), next = stateWith(model, state, proposalOf(steps).answers);
      if (next !== state && !editor.take(next)) return;
      settle('taken');
      patch(top.id, { saved });
      isBefore = false;
    });
  };

  // What was proposed before is the latest again then. What is being made lies on top of it, so it has to wait.
  function leave() {
    const top = pending().at(-1);
    if (!top || isSaving || running) return;
    settle('left', ({ id }) => id === top.id);
    isBefore = false;
    face = 0;
    onChange();
  }

  function dropArt() {
    if (pending().some(({ all }) => all)) settle('gone');
  }

  /**
   * Gives layers the picture back that they had at first. `id` is the turn that says so, if it is one.
   * @returns {Promise<{ isRestored: boolean, problem?: object | null }>} neither of both where something else is still going on
   */
  async function restore(ids, id = null) {
    let isRestored = false;
    const problem = await save(id, async () => {
      isRestored = !!await editor.restorePictures(ids);
      if (!isRestored) return;
      dropArt();
      if (id) patch(id, { isRestored: true });
    });
    return { isRestored, problem };
  }

  return {
    send, stop, take, leave, restore,
    again: (id) => send(find(id)),
    clear() {
      stop();
      turns = [];
      onChange();
    },
    compare(isNowBefore) {
      isBefore = isNowBefore;
      onChange();
    },
    chooseFace(index) {
      face = index;
      isBefore = false;
      onChange();
    },
    get canSend() { return canSend(); },
    get isBusy() { return !!running; },
    get seconds() { return job.seconds; },
    get view() { return { turns, top: pending().at(-1)?.id ?? null, isBefore, face, isLocked: isSaving || !!running }; },
    /** What the stage shows, see ai-trial.js. */
    get proposal() {
      const steps = pending(), shown = proposalOf(isBefore ? steps.slice(0, -1) : steps);
      return shown && { ...shown, face: isBefore ? null : steps.at(-1).faces[face]?.values ?? null };
    },
    /** The character has other pictures now, also if it is the same one. What was drawn for the old ones does not fit. */
    renew() {
      if (isSaving) return;
      stop();
      dropArt();
    },
    /**
     * Every character has a conversation of its own. The one about the built-in character goes on with the copy of her.
     * @returns {boolean} whether this is another character now
     */
    follow() {
      const now = editor.character();
      if (now === owner) return false;
      if (now !== heir) {
        stop();
        settle('gone');
        threads.set(owner, turns);
        turns = threads.get(now) ?? [];
      }
      owner = now;
      return true;
    },
  };
}
