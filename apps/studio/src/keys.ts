import { useContext, useEffect, useRef } from "preact/hooks";
import { ownsKey } from "@openclapper/design";
import { activeView, eachPage } from "./pages";
import { GLOBAL, liveMaps, register, WindowIdContext } from "./wm/keyboard";
import { shortcut, type ActionOf, type ScopeId } from "./shortcuts";

/** True while the key belongs to the field with the focus: single-key shortcuts must not fire then. */
export const isTyping = (e: KeyboardEvent): boolean => ownsKey(e.target, e.key);

/** Focus is in a field that edits text (not a checkbox, slider or list): it owns the text-editing keys. */
function inText(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t.tagName === "TEXTAREA" || t.isContentEditable) return true;
  return t.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "submit", "reset", "color", "file"].includes((t as HTMLInputElement).type);
}
/** Select all, copy, cut, paste, undo and redo act on the text being typed, not on what the app has selected (#426). */
const TEXT_KEYS = new Set(["Mod+a", "Mod+c", "Mod+x", "Mod+v", "Mod+z", "Mod+Z", "Mod+y"]);

let lastG = 0;
/** True right after a plain "G": the next key is a section jump (G S, G R, …), not a page shortcut. */
export const afterG = () => Date.now() - lastG < 1200;

/** A dialog, palette or sheet is open: page shortcuts pause (the overlay handles its own keys). */
export const overlayOpen = (page: Document = activeView().document) => !!page.querySelector("[data-overlay]");

/**
 * The key as the maps name it: `e.key` with modifier prefixes. With Alt a letter is taken from the
 * physical key, since Option (Mac) and AltGr (Ctrl+Alt on Windows) turn `e.key` into a symbol.
 */
function keyName(e: KeyboardEvent): string {
  // Digits too (Mod+Alt+1 picks a desktop; AltGr layouts turn the digit row into symbols). With
  // Shift the digit keeps its name and gets a Shift+ prefix.
  const digit = e.altKey && /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : null;
  if (digit) return `${e.metaKey || e.ctrlKey ? "Mod+" : ""}Alt+${e.shiftKey ? "Shift+" : ""}${digit}`;
  const letter = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : null;
  // Shift says which case a letter is, not Caps Lock: with that on (names in a script), Ctrl + Z is still undo.
  const key = letter || /^[a-z]$/i.test(e.key) ? (e.shiftKey ? (letter ?? e.key).toUpperCase() : (letter ?? e.key).toLowerCase()) : e.key;
  return `${e.metaKey || e.ctrlKey ? "Mod+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey && key.length > 1 ? "Shift+" : ""}${key}`;
}

type KeyMap = Record<string, (e: KeyboardEvent) => void | boolean>;

/** Offers a key to some maps in turn; the first that handles it wins and ends it. */
function offer(e: KeyboardEvent, maps: Iterable<KeyMap>) {
  if (e.defaultPrevented || overlayOpen((e.target as Node | null)?.ownerDocument ?? undefined)) return;
  const t = e.target as HTMLElement | null;
  // Enter and Space belong to the focused button or link.
  if ((e.key === "Enter" || e.key === " ") && t && (t.tagName === "BUTTON" || t.tagName === "A")) return;
  const mod = e.metaKey || e.ctrlKey;
  const name = keyName(e);
  // F3 (the next match) writes nothing: it works from the text it searches and from the field.
  const typing = !mod && !e.altKey && isTyping(e) && e.key !== "Escape" && e.key !== "F3";
  if (name === "g" && !typing) lastG = Date.now();
  if (typing || (inText(e) && TEXT_KEYS.has(name))) return;
  for (const map of maps) {
    const fn = map[name] ?? (e.shiftKey && e.key.length === 1 ? map[`Shift+${e.key.toUpperCase()}`] : undefined);
    if (!fn) continue;
    if (fn(e) === false) continue;
    e.preventDefault();
    return;
  }
}
/** The one keydown listener of every OS window: a key goes to the focused window's maps, then the global ones (wm/keyboard.ts). */
const onKeyDown = (e: KeyboardEvent) => offer(e, liveMaps());
let listening = false;

/**
 * The keys of a part of a window that has some of its own (the docked Files panel), as its `onKeyDown`: while the focus
 * is in it they come before the window's, and what it does not handle still reaches the window.
 */
export const keysIn = (map: KeyMap) => (e: KeyboardEvent) => offer(e, [map]);

/**
 * Keyboard shortcuts for one surface. Keys are matched against `e.key` with modifier prefixes
 * ("Alt+ArrowUp", "Shift+N", "Mod+s" where Mod is Ctrl or ⌘). Plain keys never fire while typing;
 * modified keys do (⌘S in the JSON editor), except the text-editing ones (select all, copy, cut, paste, undo, redo). The handler returns false to let the event through.
 * Inside a window the map only hears keys while that window has focus.
 */
export function useKeys(map: Record<string, (e: KeyboardEvent) => void | boolean>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  const owner = useContext(WindowIdContext) ?? GLOBAL;
  useEffect(() => {
    if (!enabled) return;
    if (!listening) { listening = true; eachPage(({ view }) => { view.addEventListener("keydown", onKeyDown); return () => view.removeEventListener("keydown", onKeyDown); }); }
    return register(owner, ref);
  }, [enabled, owner]);
}

type Handler = (e: KeyboardEvent) => void | boolean;

/**
 * A useKeys map for one scope of the registry (shortcuts.ts): each handler is put under its entry's
 * keys. Plain letters step aside right after G (the next key is a section jump); chord entries fire
 * only then. Handlers sharing a key run in turn until one does not return false.
 */
export function bind<S extends ScopeId>(scope: S, handlers: Partial<Record<ActionOf<S>, Handler>>): Record<string, Handler> {
  const byKey = new Map<string, Handler[]>();
  for (const [action, fn] of Object.entries(handlers) as [string, Handler | undefined][]) {
    const s = shortcut(scope, action);
    if (!fn || !s || s.info) continue;
    for (const k of s.keys) {
      const guarded: Handler = s.chord ? (e) => (afterG() ? fn(e) : false) : /^[a-z]$/i.test(k) ? (e) => (afterG() ? false : fn(e)) : fn;
      byKey.set(k, [...(byKey.get(k) ?? []), guarded]);
    }
  }
  return Object.fromEntries([...byKey].map(([k, fns]) => [k, (e: KeyboardEvent) => {
    for (const fn of fns) if (fn(e) !== false) return;
    return false;
  }]));
}

