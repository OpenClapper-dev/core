// What a drop on a board changes in the files (#590, docs/features/board.md, "Areas"): the changes the rules planned
// (packages/model, areas.ts) are saved one drop after the other through the same requests as everywhere, a shot's content
// under its edit lock, and said in a toast with Undo. Undo and redo of the board take the links of a drop along.
import { useRef, useState } from "preact/hooks";
import { changesOf, editContent, fileType, linkKey, valueText, type ContentEdit, type DropPlan, type Kept, type LinkChanges, type LinkEdit, type LinkWorld, type Misfit } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { count } from "../count";
import { kindOf } from "../fileKinds";
import { releaseFile } from "../fileOps";
import * as store from "../files";
import { toast, toastError } from "../hosts";
import { labelOf, readerOf, setValues } from "../props";
import { contentEditor } from "../shots/open";

/** The project's files as they are now. */
const filesOf = (projectId: string) => store.getRoot({ project: projectId }).files ?? [];
const worldOf = (projectId: string): LinkWorld => { const files = filesOf(projectId); return { files: store.byId(files), defs: readerOf(files).defs }; };

// ---------- Words ----------

const quoted = (f: FileRec | undefined) => (f ? `“${labelOf(f)}”` : "a file that is gone");
/** One file by its name, several by their number. */
const those = (ids: readonly string[], files: ReadonlyMap<string, FileRec>) => (ids.length === 1 ? quoted(files.get(ids[0])) : count(ids.length, "file"));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the changes did, a line per content list and per value. */
function said(c: LinkChanges, projectId: string): string[] {
  const all = filesOf(projectId), files = store.byId(all), read = readerOf(all);
  const lines = c.content.flatMap(({ owner, add, remove }) => {
    const of = `the content of ${quoted(files.get(owner))}`;
    return [...(add.length ? [`${those(add, files)} added to ${of}`] : []), ...(remove.length ? [`${those(remove, files)} removed from ${of}`] : [])];
  });
  const groups = new Map<string, LinkChanges["values"]>();
  for (const v of c.values) { const k = `${v.property} ${JSON.stringify(v.to)}`; groups.set(k, [...(groups.get(k) ?? []), v]); }
  for (const g of groups.values()) {
    const d = read.defs.find((x) => x.id === g[0].property), text = d && valueText(d.def, g[0].to, (id) => { const f = files.get(id); return f && labelOf(f); });
    lines.push(`${those(g.map((v) => v.file), files)}: ${d?.name ?? "a property"} is now ${text ? `“${text}”` : "empty"}`);
  }
  return lines.map(upper);
}

/** Why a file dragged out is still linked. */
function keptText({ link, file, kept }: DropPlan["kept"][number], files: ReadonlyMap<string, FileRec>): string {
  const f = quoted(files.get(file)), owner = link.kind === "value" ? undefined : files.get(link.file ?? "");
  if (kept.why === "place") return `${f} stands in the area a second time, so it stays linked`;
  if (kept.why === "scene") return `${f} still plays in ${quoted(owner)}: its scene ${quoted(files.get(kept.by))} does`;
  const why: Record<Exclude<Kept["why"], "place" | "scene">, string> = { progression: "is shown by", sketch: "lies under the sketch", thumbnail: "is its thumbnail", internal: "was made inside it" };
  return `${f} stays in the content of ${quoted(owner)}: it ${why[kept.why]}${"by" in kept ? ` ${quoted(files.get(kept.by))}` : ""}`;
}

/** Why an area did nothing with files dropped into it: one line, for the first of them. */
function misfitText({ link, file, why }: { link: DropPlan["misfits"][number]["link"]; file: string; why: Misfit }, projectId: string): string {
  const all = filesOf(projectId), files = store.byId(all), f = files.get(file), kind = kindOf(f?.type ?? ""), name = "property" in link ? readerOf(all).defs.find((d) => d.id === link.property)?.name ?? "" : "";
  switch (why) {
    case "self": return "Nothing changed: this area stands for that very file";
    case "type": return `Nothing changed: the content of ${quoted(link.kind === "value" ? undefined : files.get(link.file ?? ""))} takes no ${kind.plural.toLowerCase()}`;
    case "property": return `Nothing changed: ${kind.plural.toLowerCase()} have no property “${name}”`;
    case "internal": return `Nothing changed: ${quoted(f)} is an internal file of ${quoted(files.get(f?.internal_of ?? ""))}`;
    case "depends": return `Nothing changed: this value of “${name}” does not fit the property it depends on`;
  }
}

// ---------- Saving ----------

/** Someone else edits the file whose content was to change. */
class Held extends Error { by: string | null; constructor(by: string | null) { super("held"); this.by = by; } }

/**
 * Changes a file's content list as the server has it now; a type that is edited under a lock is locked for as long. A
 * window of this page that edits the file makes the change itself. The answer brings the list back; null: not saved, and
 * said already.
 */
async function saveContent(projectId: string, id: string, edit: ContentEdit): Promise<ContentEdit | null> {
  const window = contentEditor(id);
  if (window) {
    let back: ContentEdit = { add: [], remove: [] };
    const saved = await window((had) => { const r = editContent(had, edit); back = r.back; return r.list; });
    return saved ? back : null;
  }
  const type = filesOf(projectId).find((f) => f.id === id)?.type, holder = fileType(type)?.lockable ? `b${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}` : null;
  if (holder) {
    await api.locksLeft.free(id);
    const got = await api.takeLock(id, holder);
    if (!got.ok) throw new Held(got.lock?.by ?? null);
  }
  try {
    const f = await api.fetchFile(id);
    if (f.deleted_at) throw new Error(`${quoted(f)} is in the recycle bin`);
    const had = (f.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to), { list, back } = editContent(had, edit);
    if (list.join() !== had.join()) await store.saveFile(id, { refs: list.map((to) => ({ kind: "content", to })) }, holder ?? undefined);
    return back;
  } finally {
    if (holder) await api.releaseLock(id, holder);
    await store.loadFiles({ project: projectId }, [id]);
  }
}
/** Sets values, the files that get the same one together. */
async function saveValues(projectId: string, values: readonly { file: string; property: string; to: unknown }[]): Promise<void> {
  const groups = new Map<string, { property: string; to: unknown; ids: string[] }>();
  for (const v of values) { const k = `${v.property} ${JSON.stringify(v.to)}`, g = groups.get(k) ?? { property: v.property, to: v.to, ids: [] }; g.ids.push(v.file); groups.set(k, g); }
  for (const g of groups.values()) await setValues(projectId, g.ids, { [g.property]: g.to });
}

/** What one drop changed, to take back and to do again. */
export interface LinkStep { undo: () => void; redo: () => void }
export interface Links {
  /** Carries a plan out and says what it did. `step`: the board as it is after the drop, whose undo takes the links along. */
  run: (plan: DropPlan, step?: object) => void;
  /** What is on its way: files (by `linkKey` and id) that will be linked in a moment. */
  busy: ReadonlySet<string>;
}
export const busyKey = (e: Pick<LinkEdit, "link" | "file">) => `${linkKey(e.link)} ${e.file}`;

/**
 * The links of one board's window. `last`: the board as it is now; `undoBoard`: its own undo, which the toast's Undo uses
 * while the drop is still the last thing that happened, so the object goes back as well.
 */
export function useLinks({ projectId, nameOf, last, undoBoard }: { projectId: string; /** Someone's name; null for this person. */ nameOf: (userId: string) => string | null; last: () => object; undoBoard: () => void }): Links & { at: (body: object) => LinkStep | undefined } {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const line = useRef<Promise<unknown>>(Promise.resolve()), steps = useRef(new WeakMap<object, LinkStep>());
  /** One after the other: two quick drops into one shot would ask for its lock at once. */
  const inTurn = (fn: () => Promise<void>) => { line.current = line.current.then(fn).catch(toastError); };

  /** Saves changes; what was refused is said and left out of the answer. */
  const save = async (c: LinkChanges, edits: ReadonlyMap<string, ContentEdit>): Promise<{ done: LinkChanges; back: Map<string, ContentEdit> }> => {
    const done: LinkChanges = { content: [], values: [] }, back = new Map<string, ContentEdit>(), files = store.byId(filesOf(projectId));
    for (const x of c.content) {
      try {
        const b = await saveContent(projectId, x.owner, edits.get(x.owner)!);
        if (!b) continue;
        back.set(x.owner, b);
        // What was so already, on the server, did not change.
        const add = x.add.filter((id) => b.remove.includes(id)), remove = x.remove.filter((id) => b.add.some((a) => a.id === id));
        if (add.length || remove.length) done.content.push({ owner: x.owner, add, remove });
      } catch (e) {
        if (!(e instanceof Held)) { toastError(e); continue; }
        const who = e.by && nameOf(e.by);
        toast(`The content of ${quoted(files.get(x.owner))} is unchanged: ${who ? `${who} is editing it` : e.by ? "it is being edited in another window of yours" : "someone is editing it"}`, { tone: "warning" });
      }
    }
    try { await saveValues(projectId, c.values); done.values = c.values; } catch (e) { toastError(e); }
    return { done, back };
  };

  const run: Links["run"] = (plan, body) => {
    const c = changesOf(plan.edits, worldOf(projectId)), files = store.byId(filesOf(projectId)), notes = plan.kept.map((k) => keptText(k, files));
    if (!c.content.length && !c.values.length) {
      const thumb = plan.kept.filter((k) => k.kept.why === "thumbnail"), inside = plan.misfits.find((m) => m.why === "internal");
      if (thumb.length) toast(notes.join(" · "), { action: { label: "Remove it anyway", onClick: () => run({ edits: thumb.map((k) => ({ link: k.link, file: k.file, on: false })), kept: [], misfits: [] }) } });
      else if (notes.length) toast(notes.join(" · "));
      else if (inside) {
        const f = files.get(inside.file)!;
        toast(misfitText(inside, projectId), { tone: "warning", action: { label: "Make it a project file…", onClick: () => void releaseFile(f).then((ok) => { if (ok) run({ edits: [{ link: inside.link, file: f.id, on: true }], kept: [], misfits: [] }); }) } });
      } else if (plan.misfits.length) toast(misfitText(plan.misfits[0], projectId), { tone: "warning" });
      return;
    }
    /** What is so now of the changes, and how the content lists go back; nothing before the first save and after an undo. */
    let made: { done: LinkChanges; back: Map<string, ContentEdit> } | null = null;
    /** The toast that offers Undo; undone by the key, it offers nothing any more. */
    let offer = () => {};
    const forward = async () => {
      const keys = plan.edits.map(busyKey);
      setBusy((was) => new Set([...was, ...keys]));
      try { made = await save(c, new Map(c.content.map((x) => [x.owner, { add: x.add.map((id) => ({ id })), remove: x.remove }]))); }
      finally { setBusy((was) => { const n = new Set(was); for (const k of keys) n.delete(k); return n; }); }
    };
    const undo = () => inTurn(async () => {
      offer();
      if (!made) return;
      const { done, back } = made, now = worldOf(projectId).files;
      made = null;
      // A value somebody has changed since stays as it is.
      const values = done.values.filter((v) => JSON.stringify(now.get(v.file)?.values?.[v.property] ?? null) === JSON.stringify(v.to)).map((v) => ({ ...v, from: v.to, to: v.from }));
      const r = await save({ content: done.content.map((x) => ({ owner: x.owner, add: x.remove, remove: x.add })), values }, back);
      const lines = said(r.done, projectId);
      if (lines.length) toast(lines.join(" · "));
    });
    const step: LinkStep = { undo, redo: () => inTurn(async () => { if (made) return; await forward(); const lines = made ? said((made as { done: LinkChanges }).done, projectId) : []; if (lines.length) toast(lines.join(" · ")); }) };
    if (body) steps.current.set(body, step);
    inTurn(async () => {
      await forward();
      const lines = made ? said((made as { done: LinkChanges }).done, projectId) : [];
      if (lines.length) offer = toast([...lines, ...notes].join(" · "), { action: { label: "Undo", onClick: () => (steps.current.get(last()) === step ? undoBoard() : step.undo()) } });
      else if (notes.length) toast(notes.join(" · "));
    });
  };
  return { run, busy, at: (b) => steps.current.get(b) };
}
