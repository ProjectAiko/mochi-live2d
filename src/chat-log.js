import { withoutTags } from './speech-lines.js';

/**
 * Shows a conversation. What an AI writes is only ever a text here, and never becomes a part of the page.
 *
 * @param {{ place: HTMLElement, readTag: (name: string) => object | null }} means the marks that `readTag` knows are left out
 */
export function createChatLog({ place, readTag }) {
  let rows = [];

  function addRow() {
    const [line, name, said] = ['p', 'b', 'span'].map((tag) => document.createElement(tag));
    line.append(name, said);
    place.append(line);
    return { line, name, said, message: null };
  }

  // A reply of nothing but marks shows them, and one that has only begun waits for its first word.
  function readable({ role, text }, isOpen) {
    if (role === 'user') return text;
    return withoutTags(text, readTag).trim() || (isOpen ? '…' : text.trim());
  }

  /**
   * @param {{ role: 'user' | 'assistant', text: string }[]} messages
   * @param {{ names: { user: string, assistant: string }, isBusy: boolean }} state whether the last one is still being written
   */
  return function sync(messages, { names, isBusy }) {
    for (const { line } of rows.slice(messages.length)) line.remove();
    rows = messages.map((message, i) => {
      const row = rows[i] ?? addRow(),
        isOpen = isBusy && i === messages.length - 1;
      row.name.textContent = names[message.role];
      // A text that stays the same keeps what somebody has selected in it.
      if (message === row.message && isOpen === row.isOpen) return row;
      row.line.dataset.role = message.role;
      row.said.textContent = readable(message, isOpen);
      return { ...row, message, isOpen };
    });
  };
}
