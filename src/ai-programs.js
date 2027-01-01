// Which AIs there are, and which of them the user wants to ask: programs on this computer, or services that take a key.
const KEY = 'mochi-ai-v1';
const isText = (value) => typeof value === 'string' && value.length < 200;

function readChoice(storage) {
  try {
    const { program, painter, models } = JSON.parse(storage.getItem(KEY)) ?? {};
    return {
      program: isText(program) ? program : null,
      painter: isText(painter) ? painter : null,
      models: Object.fromEntries(Object.entries(models ?? {}).filter((entry) => entry.every(isText))),
    };
  } catch {
    return { program: null, painter: null, models: {} };
  }
}

/**
 * @param {{ source: { programs: () => Promise<object[]> }, storage: Pick<Storage, 'getItem' | 'setItem'>, onChange: () => void }} page
 */
export function createPrograms({ source, storage, onChange }) {
  let all = null, isLooking = false, isAgain = false, problem = null, choice = readChoice(storage);

  const isReady = ({ state }) => state === 'ready';
  // Without a choice it is the first one that can answer, or that only has to be signed in to.
  const chosen = () => all?.find(({ id }) => id === choice.program) ?? all?.find(isReady) ?? all?.find(({ state }) => state !== 'missing') ?? null;
  // The one that answers also draws if it can, so that one key is enough.
  function painterOf() {
    const able = all?.filter(({ draws }) => draws) ?? [], isAsked = ({ id }) => id === chosen()?.id;
    return able.find(({ id }) => id === choice.painter) ?? able.find((one) => isAsked(one) && isReady(one)) ?? able.find(isReady) ??
      able.find(isAsked) ?? able[0] ?? null;
  }
  function modelOf(program) {
    const wanted = [choice.models[program.id], program.usual].find((id) => program.models.some((model) => model.id === id));
    return program.models.find(({ id }) => id === wanted) ?? program.models[0] ?? null;
  }

  function choose(next) {
    choice = next;
    try {
      storage.setItem(KEY, JSON.stringify(choice));
    } catch {
      // It stays chosen until the page is closed.
    }
    onChange();
  }

  /** Looks at the programs again. They take a few seconds to tell about themselves. */
  async function look() {
    isAgain = isLooking; // a key may be another one since they were asked
    if (isLooking) return;
    isLooking = true;
    onChange();
    do {
      isAgain = false;
      problem = null;
      try {
        all = await source.programs();
      } catch (error) {
        problem = error;
      }
    } while (isAgain);
    isLooking = false;
    onChange();
  }

  return {
    look,
    chooseProgram: (program) => choose({ ...choice, program }),
    choosePainter: (painter) => choose({ ...choice, painter }),
    chooseModel: (model) => choose({ ...choice, program: chosen().id, models: { ...choice.models, [chosen().id]: model } }),
    get all() { return all ?? []; },
    get isKnown() { return !!all; },
    get isLooking() { return isLooking; },
    get problem() { return problem; },
    /** The program that is asked about settings, with its model. It may not be ready. */
    get asked() {
      const program = chosen();
      return program && { ...program, model: modelOf(program) };
    },
    /** All that draw, and the one that does, if there is any. */
    get painters() { return all?.filter(({ draws }) => draws) ?? []; },
    get painter() { return painterOf(); },
    isReady: (program) => !!program && isReady(program),
  };
}
