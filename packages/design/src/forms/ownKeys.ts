/** The keys an input that takes no text uses itself; any other key is free for the app's shortcuts. */
const MOVES = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
const OWN: Record<string, readonly string[]> = { checkbox: [" "], radio: [" ", ...MOVES], range: [...MOVES, "Home", "End", "PageUp", "PageDown"], button: [" ", "Enter"], submit: [" ", "Enter"], reset: [" ", "Enter"], color: [" ", "Enter"], file: [" ", "Enter"] };

/**
 * Whether a key pressed on this element belongs to the form field it is in: every key in a field that is typed in (and
 * in a native list), only the few it uses in a checkbox or a slider, which keep the focus after a click and would
 * otherwise swallow an app's shortcuts until something else is clicked.
 */
export function ownsKey(on: EventTarget | null, key: string): boolean {
  const el = (on as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
  if (!el) return false;
  const own = el.tagName === "INPUT" ? OWN[(el as HTMLInputElement).type] : undefined;
  return own ? own.includes(key) : true;
}
