// A character renamed (docs/features/script.md, "Renaming a character"): offers to rename its cues in the scripts too, so
// the next breakdown does not find another character in them.
import { changeTexts, cueName, cueRenames, scriptRefs, type ScriptElement, type TextChange } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { Held, underLock } from "../briefLock";
import { count } from "../count";
import * as store from "../files";
import { confirm, toast, toastError } from "../hosts";
import { labelOf } from "../props";
import { bodyOf } from "./doc";
import { scriptWriter } from "./open";

/** Changes a script's text: a step of the window that writes it, else saved under its lock. Whether it was changed. */
async function rewrite(script: FileRec, fn: (els: readonly ScriptElement[]) => ScriptElement[]): Promise<boolean> {
  const writer = scriptWriter(script.id);
  if (writer) { await writer.change(fn); return true; }
  try {
    await underLock(script.id, script.type, async (holder) => {
      const was = bodyOf(await api.fetchFile(script.id)), body = { ...was, elements: fn(was.elements) };
      await store.saveFile(script.id, { body, refs: scriptRefs(body) as { kind: string; to: string }[] }, holder);
    });
    await store.loadFiles(store.rootOf(script), [script.id]);
    return true;
  } catch (e) {
    if (e instanceof Held) toast(`“${labelOf(script)}” is unchanged: it is being edited in another window`, { tone: "warning" }); else toastError(e);
    return false;
  }
}

/** After a character's file got another name: asks whether its cues get it too, in every script that has some. */
export async function offerCues(character: FileRec, was: string, name: string): Promise<void> {
  try {
    const scripts = (store.getRoot(store.rootOf(character)).files ?? []).filter((f) => f.type === "script" && !f.internal_of), found: { script: FileRec; changes: TextChange[] }[] = [];
    for (const script of scripts) {
      const names = script.breakdown ? (await api.fetchBreakdown(script.id))?.state.names : undefined;
      const els = scriptWriter(script.id)?.elements() ?? bodyOf(await api.fetchFile(script.id)).elements, changes = cueRenames(els, names, { file: character.id, was, name });
      if (changes.length) found.push({ script, changes });
    }
    if (!found.length) return;
    const n = found.reduce((a, x) => a + x.changes.length, 0), said = [...new Set(found.flatMap((x) => x.changes.map((c) => cueName(c.from))))], where = found.length === 1 ? `“${labelOf(found[0].script)}”` : count(found.length, "script");
    const ok = await confirm({ title: "Rename the character in the script too?", message: `${count(n, "cue")} in ${where} ${n === 1 ? "says" : "say"} ${said.join(", ")} and ${n === 1 ? "becomes" : "become"} ${name.toUpperCase()}.`, confirmLabel: `Rename ${count(n, "cue")}` });
    if (!ok) return;
    const done: typeof found = [];
    for (const x of found) if (await rewrite(x.script, (els) => changeTexts(els, x.changes))) done.push(x);
    if (!done.length) return;
    toast(`${count(done.reduce((a, x) => a + x.changes.length, 0), "cue")} renamed to ${name.toUpperCase()}`, { action: { label: "Undo", onClick: () => { void (async () => { for (const x of done) await rewrite(x.script, (els) => changeTexts(els, x.changes, true)); })(); } } });
  } catch (e) { toastError(e); }
}
