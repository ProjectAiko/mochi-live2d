const REASONS = { 401: 'bad-key', 402: 'no-credit', 404: 'no-model', 429: 'too-often' };

/** What the status of an answer says about a problem. */
export const reasonOf = (status) => REASONS[status] ?? (status >= 500 ? 'busy' : 'other');

/** Why an AI does not answer. The page has a text for each reason, and `detail` is what the service itself says. */
export class ChatError extends Error {
  /**
   * @param {string} reason
   * @param {string} [detail]
   */
  constructor(reason, detail = '') {
    super(detail || reason);
    this.reason = reason;
    this.detail = detail;
  }
}

/** Anything that goes wrong is a problem with a text. */
export const asProblem = (error) =>
  error instanceof ChatError ? error : new ChatError('other', String(error?.message ?? error));
