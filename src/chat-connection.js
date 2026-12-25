import { ChatError, asProblem } from './chat-problem.js';
import { SERVICES, connect } from './chat-services.js';

/**
 * The AI that the settings name: which models there are to choose from, and what the chosen one answers.
 *
 * @param {{
 *   settings: ReturnType<typeof import('./chat-settings.js').createChatSettings>,
 *   address: () => string | null,
 *   browser: Pick<typeof globalThis, 'fetch'>,
 *   onChange: () => void,
 * }} means `address` tells where a service of one's own is, or null while nobody knows
 */
export function createConnection({ settings, address, browser, onChange }) {
  let models = null,
    problem = null,
    // Stops the question for the models that is on its way, and tells when it is answered.
    asking = null,
    answered = null,
    asked = null;

  function open() {
    const { service } = settings.now,
      fetch = (...request) => browser.fetch(...request);
    return connect(service, { key: settings.keyOf(service), address: address(), fetch });
  }

  // The usual model comes first. One that was chosen before stays, unless it is gone from one's own computer.
  function menu() {
    const { service, models: chosen } = settings.now,
      last = chosen[service],
      isGone = service === 'own' && models,
      all = [SERVICES[service].model, ...(models ?? []), last && !isGone && { id: last, name: last }].filter(Boolean);
    return all.filter(({ id }, i) => all.findIndex((other) => other.id === id) === i);
  }
  function model() {
    const all = menu(),
      { service, models: chosen } = settings.now;
    return all.find(({ id }) => id === chosen[service]) ?? all[0] ?? null;
  }

  const chosen = () => ({ service: settings.now.service, address: settings.now.address, model: model()?.id ?? '' });

  async function list(mine) {
    let found = null,
      trouble = null;
    try {
      found = await open().models({ signal: mine.signal });
    } catch (error) {
      trouble = asProblem(error);
    }
    // Something else has been chosen in the meantime. Whoever waits for this goes on waiting for that.
    if (mine !== asking) return answered;
    asking = null;
    models = found;
    problem = trouble;
    onChange();
  }

  function reset() {
    asking?.abort();
    asking = answered = models = problem = null;
  }
  function check() {
    reset();
    asking = new AbortController();
    answered = list(asking);
    onChange();
    return answered;
  }

  return {
    /** What there is to choose from, as far as anybody knows. */
    get menu() {
      return menu();
    },
    /** The model that answers, or null if a program has to tell first what it has. */
    get model() {
      return model();
    },
    /** How many models there are, or null before the service has told. */
    get count() {
      return models && menu().length;
    },
    get isChecking() {
      return !!asking;
    },
    /** Why the service did not tell. */
    get problem() {
      return problem;
    },
    /** @returns {{ service: string, address: string, model: string }} who gets the next question */
    get chosen() {
      return chosen();
    },
    /** Who has got the last one. Somebody else may be chosen by the time that there is an answer. */
    get asked() {
      return asked ?? chosen();
    },
    /** Asks for the models, which also shows whether the key and the address are right. It never fails. */
    check,
    /** Forgets what is known, because another service is chosen. */
    reset,
    /**
     * @param {Omit<Parameters<ReturnType<typeof connect>['reply']>[0], 'model'>} question
     * @returns {ReturnType<ReturnType<typeof connect>['reply']>}
     */
    async ask(question) {
      asked = chosen();
      if (!asked.model) {
        await (asking ? answered : check());
        asked = chosen();
      }
      if (!asked.model) throw problem ?? new ChatError('no-models');
      const end = await open().reply({ ...question, model: asked.model });
      // The service is there after all.
      if (problem) check();
      return end;
    },
  };
}
