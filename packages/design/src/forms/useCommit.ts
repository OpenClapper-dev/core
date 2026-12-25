import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

type Field = HTMLInputElement | HTMLTextAreaElement;
/** What a typed text is saved as, or null: it cannot be saved, the stored value comes back. */
export type ReadText = (text: string) => string | null;

/** One line of text: without the spaces around it. A blank one is saved as "", or not at all when the field is `required`. */
export const readLine = (required?: boolean, check?: (text: string) => boolean): ReadText => (text) => {
  const t = text.trim();
  return t ? (!check || check(t) ? t : null) : required ? null : "";
};
/** Several lines: how they begin (an indented first line) stays. */
export const readLines = (required?: boolean, check?: (text: string) => boolean): ReadText => (text) => {
  const t = text.trimEnd();
  return t ? (!check || check(t) ? t : null) : required ? null : "";
};

/** What a field that saves holds: its own text while it is typed in and until its saves have settled, else nothing (it shows the stored value). */
export class Draft {
  /** The field's own text; null: the stored value shows. */
  own: string | null = null;
  /** Typed in since the last commit or restore. */
  typed = false;
  private sent: string[] = [];

  type(text: string) { this.own = text; this.typed = true; }
  /** Back to what is stored, or to what is being saved. */
  restore() { this.typed = false; this.own = this.sent.at(-1) ?? null; }
  /**
   * Hands a typed text on, once, when it says something new. `save` may answer a promise: the text stays until it has
   * settled, so neither a reload meanwhile nor an earlier save's answer puts an older one back. `done` is told then.
   */
  commit(stored: string, read: ReadText, save: (text: string) => unknown, done: () => void) {
    if (!this.typed) return;
    const text = read(this.own ?? "");
    // Against what is on its way, not only what is stored: typing the stored value again takes back a save under way.
    if (text === null || text === (this.sent.at(-1) ?? stored)) { this.restore(); return; }
    this.typed = false;
    const out = save(text);
    if (!(out instanceof Promise)) { this.own = null; return; }
    this.own = text;
    this.sent.push(text);
    const settle = () => { this.sent.shift(); if (!this.sent.length && !this.typed) this.own = null; done(); };
    out.then(settle, settle);
  }
}

/**
 * The one way a text field saves (docs/design.md, "Fields that save"): it keeps its own text while it is typed in,
 * commits on blur and on Enter, and Esc puts the stored value back. `TextInput`, `TextArea` (`onCommit`) and
 * `NumberInput` (`commitOnBlur`) have it built in; use it directly only for a field drawn by hand.
 */
export function useCommit({ value, onCommit, read, multiline }: { value: string; onCommit: (text: string) => unknown; read: ReadText; multiline?: boolean }) {
  const [, tick] = useState(0);
  const draft = useRef<Draft | null>(null);
  const d = (draft.current ??= new Draft());
  const now = useRef({ value, onCommit, read });
  now.current = { value, onCommit, read };
  const shown = () => tick((n) => n + 1);
  const type = (text: string) => { d.type(text); shown(); };
  const commit = () => { const n = now.current; d.commit(n.value, n.read, n.onCommit, shown); shown(); };
  const restore = () => { d.restore(); shown(); };
  // Taken away while it is typed in (its window closed by a key): what was typed is not lost.
  useEffect(() => () => commit(), []);
  return {
    /** What the field shows. */
    text: d.own ?? value,
    typed: d.typed,
    type, commit, restore,
    field: {
      value: d.own ?? value,
      onInput: (e: JSX.TargetedEvent<Field>) => type(e.currentTarget.value),
      onBlur: commit,
      onKeyDown: (e: JSX.TargetedKeyboardEvent<Field>) => {
        if (e.isComposing) return;
        if (e.key === "Enter" && !multiline) e.currentTarget.blur();
        if (e.key === "Escape") {
          // A typed text is what this Esc takes back; the dialog or popover around the field stays.
          if (d.typed) { e.stopPropagation(); e.preventDefault(); restore(); }
          e.currentTarget.blur();
        }
      },
    },
  };
}
