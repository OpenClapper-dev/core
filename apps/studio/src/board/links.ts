// What a drop on a board changes in the files (#590, docs/features/board.md, "Areas"): the changes the rules planned
// (packages/model, areas.ts) are saved one drop after the other through the same requests as everywhere, a shot's content
// under its edit lock, and said in a toast with Undo. Undo and redo of the board take the links of a drop along.
import { useRef, useState } from "preact/hooks";
import { changesOf, contentFiles, contentOwner, isContentFolder, linkKey, valueText, type ContentOp, type DropPlan, type Kept, type LinkChanges, type LinkEdit, type LinkWorld, type Misfit } from "@openclapper/model";
import type { FileRec } from "../api";
import { Held } from "../briefLock";
import { changeContents, Said, undoOf } from "../content/change";
import { count } from "../count";
import { kindOf } from "../fileKinds";
import { contentName } from "../fileOps";
import * as store from "../files";
import { toast, toastError } from "../hosts";
import { labelOf, readerOf, setValues } from "../props";
import { placeRoot } from "../place";

/** The project's files as they are now. */
const filesOf = (projectId: string) => store.getRoot(placeRoot(projectId)).files ?? [];
const worldOf = (projectId: string): LinkWorld => { const files = filesOf(projectId); return { files: store.byId(files), defs: readerOf(files).defs }; };

// ---------- Words ----------

const quoted = (f: FileRec | undefined) => (f ? `“${labelOf(f)}”` : "a file that is gone");
/** One file by its name, several by their number. */
const those = (ids: readonly string[], files: ReadonlyMap<string, FileRec>) => (ids.length === 1 ? quoted(files.get(ids[0])) : count(ids.length, "file"));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the changes did, a line per content list and per value. */
function said(c: LinkChanges, projectId: string): string[] {
  const all = filesOf(projectId), files = store.byId(all), read = readerOf(all);
  const get = (id: string) => files.get(id);
  /** A content or a folder of it. */
  const place = (id: string) => { const f = files.get(id); return !f ? quoted(f) : isContentFolder(f) ? `“${contentName(f, files)}”` : `the content of ${quoted(f)}`; };
  const lines = c.content.map((o) => {
    if (o.op === "add") return `${those(o.files, files)} added to ${place(o.to)}`;
    if (o.op === "remove") return `${those(o.files, files)} removed from ${place(o.from)}`;
    if (o.op !== "move") return "";
    const folder = o.files.length === 1 && isContentFolder(files.get(o.files[0])) ? files.get(o.files[0]) : undefined;
    if (folder) return `${quoted(folder)} moved to ${place(o.to)}, with its ${count(contentFiles(folder, get).length, "file")}`;
    // Out of every folder, and still in that content.
    return !isContentFolder(files.get(o.to)) && contentOwner(files.get(o.from), get)?.id === o.to ? `${those(o.files, files)} ${o.files.length === 1 ? "is" : "are"} in ${place(o.to)}, in no folder` : `${those(o.files, files)} moved to ${place(o.to)}`;
  }).filter(Boolean);
  // A picture that was pasted on a board is no file of the project: whoever links it is told.
  const ofBoard = [...new Set(c.content.flatMap((o) => (o.op === "add" ? o.files : [])))].filter((id) => files.get(files.get(id)?.internal_of ?? "")?.type === "board");
  if (ofBoard.length) lines.push(`${ofBoard.length === 1 ? "The picture is" : "The pictures are"} only on this board and ${ofBoard.length === 1 ? "goes" : "go"} with it`);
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
  if (kept.why === "folder") return `${f} stays in “${files.get(kept.by) ? contentName(files.get(kept.by)!, files) : "a folder of it"}”, which has no area around it here`;
  const why: Record<Exclude<Kept["why"], "place" | "scene" | "folder">, string> = { progression: "is shown by", sketch: "lies under the sketch", thumbnail: "is its thumbnail", internal: "was made inside it" };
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
    case "folder": return `Nothing changed: ${quoted(f)} cannot go in there. A folder does not lie in itself, folders nest up to 8 deep, and its files must fit the content`;
    case "depends": return `Nothing changed: this value of “${name}” does not fit the property it depends on`;
  }
}

// ---------- Saving ----------

/** Sets values, the files that get the same one together. */
async function saveValues(projectId: string, values: readonly { file: string; property: string; to: unknown }[]): Promise<void> {
  const groups = new Map<string, { property: string; to: unknown; ids: string[] }>();
  for (const v of values) { const k = `${v.property} ${JSON.stringify(v.to)}`, g = groups.get(k) ?? { property: v.property, to: v.to, ids: [] }; g.ids.push(v.file); groups.set(k, g); }
  for (const g of groups.values()) await setValues(projectId, g.ids, { [g.property]: g.to });
}

/** What one drop changed, to take back and to do again. */
export interface LinkStep { undo: () => unknown; redo: () => unknown }
export interface Links {
  /** Carries a plan out and says what it did. `step`: the board as it is after the drop, whose undo takes the links along. */
  run: (plan: DropPlan, step?: object) => void;
  /** Something else a step of the board did on the server (a folder made, a copy of one): taken back and done again with it. */
  with: (step: LinkStep, body: object) => void;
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

  /** Saves changes; what was refused is said and left out of the answer. `back`: what takes the contents back. */
  const save = async (c: LinkChanges): Promise<{ done: LinkChanges; back: ContentOp[] }> => {
    const done: LinkChanges = { content: [], values: [] }, back: ContentOp[] = [], root = placeRoot(projectId);
    for (const op of c.content) {
      // What is so already, by now, changes nothing and is not said.
      const undo = undoOf(root, [op]), files = store.byId(filesOf(projectId));
      if (!undo.length) continue;
      try { await changeContents(root, [op]); done.content.push(op); back.unshift(...undo); } catch (e) {
        if (e instanceof Said) continue;
        if (!(e instanceof Held)) { toastError(e); continue; }
        const who = e.by && nameOf(e.by), at = op.op === "move" || op.op === "remove" ? op.from : op.op === "add" ? op.to : "";
        toast(`The content of ${quoted(contentOwner(files.get(at), (id) => files.get(id)))} is unchanged: ${who ? `${who} is editing it` : e.by ? "it is being edited in another window of yours" : "someone is editing it"}`, { tone: "warning" });
      }
    }
    try { await saveValues(projectId, c.values); done.values = c.values; } catch (e) { toastError(e); }
    return { done, back };
  };

  const run: Links["run"] = (plan, body) => {
    const c = changesOf(plan.edits, worldOf(projectId)), files = store.byId(filesOf(projectId)), notes = plan.kept.map((k) => keptText(k, files));
    if (!c.content.length && !c.values.length) {
      const thumb = plan.kept.filter((k) => k.kept.why === "thumbnail");
      if (thumb.length) toast(notes.join(" · "), { action: { label: "Remove it anyway", onClick: () => run({ edits: thumb.map((k) => ({ link: k.link, file: k.file, on: false })), kept: [], misfits: [] }) } });
      else if (notes.length) toast(notes.join(" · "));
      else if (plan.misfits.length) toast(misfitText(plan.misfits[0], projectId), { tone: "warning" });
      return;
    }
    /** What is so now of the changes, and how the content lists go back; nothing before the first save and after an undo. */
    let made: { done: LinkChanges; back: ContentOp[] } | null = null;
    /** The toast that offers Undo; undone by the key, it offers nothing any more. */
    let offer = () => {};
    const forward = async () => {
      const keys = plan.edits.map(busyKey);
      setBusy((was) => new Set([...was, ...keys]));
      try { made = await save(c); }
      finally { setBusy((was) => { const n = new Set(was); for (const k of keys) n.delete(k); return n; }); }
    };
    const undo = () => inTurn(async () => {
      offer();
      if (!made) return;
      const { done, back } = made, now = worldOf(projectId).files;
      made = null;
      // A value somebody has changed since stays as it is.
      const values = done.values.filter((v) => JSON.stringify(now.get(v.file)?.values?.[v.property] ?? null) === JSON.stringify(v.to)).map((v) => ({ ...v, from: v.to, to: v.from }));
      await save({ content: back, values });
      if (back.length || values.length) toast("The links are as they were");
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
  const along: Links["with"] = (step, body) => { steps.current.set(body, { undo: () => inTurn(async () => { await step.undo(); }), redo: () => inTurn(async () => { await step.redo(); }) }); };
  return { run, with: along, busy, at: (b) => steps.current.get(b) };
}
