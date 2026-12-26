import type { JSX } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { viewOf } from "../drag/session";
import { Floating } from "../overlays/Floating";
import { cx } from "../util";
import { readLine, useCommit } from "./useCommit";

/** How a naming ended: Enter may mean more than the others (a new canvas opens). */
export type NamedBy = "enter" | "tab" | "escape" | "leave";

/**
 * The name of something in a list, edited where it stands (#587): in a `Table` cell, as `nameEdit` of a `FileCard` or
 * a `FileTile`. It takes the focus with the whole name selected. Enter, Tab and a click outside save it, Esc and a
 * blank text leave the name as it was. A name that cannot be saved (`check`, or `onSave`'s promise refused) is said
 * under the field, which stays open. The view renders it in place of the name and takes it away in `onDone`.
 */
export interface NameEditProps {
  name: string;
  /** Saves a changed name; the field waits for the promise and shows the message of its error. */
  onSave: (name: string) => unknown;
  /** What is wrong with a name, before it is sent. */
  check?: (name: string) => string | null;
  onDone: (by: NamedBy) => void;
  /** A save was refused after the field was gone (its folder or window closed): nothing here can show it any more. */
  onLost?: (error: unknown) => void;
  "aria-label"?: string;
}

const said = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); return m.charAt(0).toUpperCase() + m.slice(1); };

export function NameEdit({ name, onSave, check, onDone, onLost, "aria-label": label = "Name" }: NameEditProps) {
  const box = useRef<HTMLSpanElement>(null), el = useRef<HTMLInputElement>(null), id = useId();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const now = useRef({ check, onDone, onLost });
  now.current = { check, onDone, onLost };
  /** `out`: the save under way, answering what was wrong with it. `over`: told `onDone`. `gone`: taken away. */
  const s = useRef<{ out: Promise<string | null> | null; over: boolean; gone: boolean }>({ out: null, over: false, gone: false }).current;
  const c = useCommit({
    value: name, read: readLine(true, (t) => !now.current.check?.(t)),
    onCommit: (text) => (s.out = (async () => onSave(text))().then(() => null, (e: unknown) => {
      // Typed again, as it were: the refused text stays in the field to be put right.
      if (s.gone) now.current.onLost?.(e); else c.type(text);
      return said(e);
    })),
  });

  const end = (by: NamedBy) => {
    if (s.over) return;
    s.over = true;
    // The keys go on where they were: on the card or row the field stood in.
    if (by !== "leave") el.current?.closest<HTMLElement>(".oc-filecard, [data-file-id]")?.focus({ preventScroll: true });
    now.current.onDone(by);
  };
  /** Stays open with what is wrong. The focus comes back unless the person went on to something else. */
  const refuse = (why: string) => {
    setError(why);
    const i = el.current!;
    viewOf(i).setTimeout(() => { if (!s.gone && i.ownerDocument.activeElement?.contains(i)) i.focus(); });
  };
  const underWay = () => s.out;
  const finish = async (by: NamedBy) => {
    if (s.over || underWay()) return;
    if (by === "escape") { c.restore(); end(by); return; }
    const text = el.current!.value.trim(), wrong = text && text !== name ? now.current.check?.(text) : null;
    if (wrong) { refuse(wrong); return; }
    c.commit();
    const out = underWay();
    if (!out) { end(by); return; }
    setSaving(true); setError(null);
    const refused = await out;
    s.out = null;
    if (s.gone) return;
    setSaving(false);
    if (refused === null) end(by); else refuse(refused);
  };

  useLayoutEffect(() => {
    const i = el.current!;
    // The whole row or card, not only its name.
    i.closest(".oc-table tr, .oc-filecard")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    i.focus(); i.select();
  }, []);
  useEffect(() => () => { s.gone = true; end("leave"); }, []);

  const own = (e: Event) => e.stopPropagation();
  const keys = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.isComposing) return;
    // The keys of the row, the card and the window around it (open, move, go up a folder) are not meant while typing.
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    const by = e.key === "Enter" ? "enter" : e.key === "Tab" ? "tab" : e.key === "Escape" ? "escape" : null;
    if (by) { e.preventDefault(); void finish(by); }
  };
  return (
    <span ref={box} className={cx("oc-nameedit", error && "is-invalid")} onClick={own} onDblClick={own} onContextMenu={own}>
      <input ref={el} className="oc-nameedit__el" aria-label={label} aria-invalid={!!error || undefined} aria-describedby={error ? id : undefined} readOnly={saving} spellcheck={false} autocomplete="off"
        value={c.text} onInput={(e) => { setError(null); c.type(e.currentTarget.value); }} onBlur={() => void finish("leave")} onKeyDown={keys} />
      {error && <Floating anchor={box}><div id={id} role="alert" className="oc-nameedit__error"><Icon name="warning" size={14} />{error}</div></Floating>}
    </span>
  );
}
