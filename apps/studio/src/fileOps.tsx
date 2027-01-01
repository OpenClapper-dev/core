import { useState } from "preact/hooks";
import { sketchOn } from "./sketch/base";
import { AppIcon, Button, Dialog, Icon, Tree, dragKind, dragThing, type DropMode, type TreeNodeData } from "@openclapper/design";
import { MAX_FILE_NAME, defaultFolderOf, fileType, fixedRank, isCompositionType, isDefaultFolder, placeBeside, placementError, systemDef } from "@openclapper/model";
import { drawFollowers } from "./composition/pictures";
import { instancesOf } from "./composition/read";
import * as api from "./api";
import type { FileRec, Root } from "./api";
import { appDef, appFor, launch, settingsFor } from "./apps/registry";
import { HOME, isHome } from "./place";
import { getProjectId, switchProject } from "./project";
import { getOutside } from "./elsewhere";
import { fileSlate, hasWindow, kindOf, lookOf, startOf, targetOf } from "./fileKinds";
import * as store from "./files";
import { confirm, openDialog, prompt, toast, toastError } from "./hosts";
import { getPrefs } from "./prefs";
import { labelOf, readerOf, setValues } from "./props";
import { offerCues } from "./script/cues";

/**
 * What a person does with files, wherever they do it (the Files app, the desktop, the bin): each
 * operation asks what it needs, changes the store, and says what happened. Views call these and
 * hold no rules of their own.
 */

/** Files dragged inside the Studio: their ids. Folders, the desktop, the bin, the taskbar, lanes and a progression's track take them. */
export const FILES = dragKind<string[]>("files");
/** Starts dragging files, from the `onPointerDown` of what shows one of them; `list` is asked once the drag begins. */
export const dragFiles = (e: PointerEvent, map: ReadonlyMap<string, FileRec>, list: () => FileRec[], onEnd?: () => void) => dragThing(e, () => {
  const files = list(), [f] = files;
  if (!f) return null;
  const l = lookOf(f, map), many = files.length > 1;
  return FILES.of(files.map((x) => x.id), { icon: many ? <Icon name="files" /> : <AppIcon {...l.slate} size={20} />, name: many ? count(files.length) : labelOf(f), count: files.length });
}, onEnd);

/** What is wrong with a file's name, or null. */
export const nameCheck = (v: string) => (!v ? "Type a name" : v.length > MAX_FILE_NAME ? `At most ${MAX_FILE_NAME} characters` : null);
const count = (n: number, one = "file") => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * A folder (or collection) in a window of its own, as an OS file manager opens one: one window per folder
 * (#426), so an open one comes to the front. `null` is the root (the project's, or the home's). `show`: a file in it to select.
 */
export function openFolder(id: string | null, home = false, type = "folder", show?: string) {
  launch({ app: "files", resource: id ? { type, id } : null, state: { folder: id, home, show } });
}
/** "Show in Files": the folder or collection a file lies in, with the file selected; one made inside another file is shown by that one. */
export function showInFiles(f: FileRec, files: ReadonlyMap<string, FileRec>) {
  const at = f.internal_of ? files.get(f.internal_of) ?? f : f;
  openFolder(at.container, at.home, at.container ? files.get(at.container)?.type : undefined, at.id);
}

/** Open a file in the app registered for its type; a folder opens in Files, a shortcut opens what it points at. */
export function openFile(f: FileRec, files: ReadonlyMap<string, FileRec>) {
  if (f.type === "shortcut") {
    const t = targetOf(f, files);
    if (!t) { toast(`“${f.name}” opens something that is gone`, { tone: "warning" }); return; }
    if ("app" in t) { launch({ app: t.app }); return; }
    openFile(t.file, files);
    return;
  }
  // A file made only inside another (a shot's progression) opens with the file it lives in.
  if (f.internal_of && fileType(f.type)?.insideOf) { const parent = files.get(f.internal_of); if (parent) { openFile(parent, files); return; } }
  const outside = getOutside();
  if (outside) { if (outside.types.includes(f.type)) outside.open(f.id); else toast(`“${labelOf(f)}” opens in the Studio`, { tone: "info" }); return; }
  if (kindOf(f.type).holds) { openFolder(f.id, f.home, f.type); return; }
  // A filter opens in the file browser, which lists what matches it now.
  if (f.type === "filter") { launch({ app: "files", state: { filter: f.id } }); return; }
  if (!hasWindow(f.type)) { showInFiles(f, files); return; }
  const app = appFor(f.type);
  // Seen from a project (its Files can show the home's folders), a file of one's own opens at home, unless its app comes along (#748).
  if (f.home && !isHome(getProjectId()) && app && app.lives !== "home" && app.id !== "settings") {
    toast(`“${labelOf(f)}” is in your Home and opens there`, { tone: "info", action: { label: "Go to Home", onClick: () => void switchProject(HOME).then((ok) => { if (ok) openFile(f, files); }) } });
    return;
  }
  // An app that is one window in all opens as itself, told which file (`state.open`); any other opens a window for this file.
  if (app) launch(app.singleton ? { app: app.id === "settings" && f.home ? settingsFor("home") : app.id, state: { open: { type: f.type, id: f.id } } } : { app: app.id, resource: { type: f.type, id: f.id }, title: f.name });
  else toast(`No app opens a ${kindOf(f.type).label.toLowerCase()} yet`, { tone: "info" });
}

/** A photo in the Photo app's framing mode (docs/features/media.md, "Framing"). */
export const openFraming = (f: FileRec) => { launch({ app: "photo", resource: { type: "photo", id: f.id }, title: f.name, state: { framing: true } }); };

/** Why a fixed folder is not renamed, moved, copied or deleted: on its menu's entries that are off; undefined for any other file. */
export const fixedWhy = (f: FileRec | null | undefined): string | undefined => (f?.fixed ? `${f.name} is a ${isDefaultFolder(f.fixed) ? "default" : "fixed"} folder: it keeps its name and its place` : undefined);
/** The default folder of a type (#746), in a window of its own. */
export const openDefaultFolder = (root: Root, type: string) => openFolder(defaultFolderOf(store.getRoot(root).files ?? [], type)?.id ?? null, root === "home");
/** Says where a new file lies that was made out of sight of its folder (#746): "… is in Shots", with the way there. */
export function landed(f: FileRec) {
  const files = store.byId(store.getRoot(store.rootOf(f)).files ?? []), at = files.get(f.container ?? "");
  if (at?.fixed) toast(`“${labelOf(f)}” is in ${at.name}`, { tone: "success", action: { label: "Show in Files", onClick: () => showInFiles(store.getRoot(store.rootOf(f)).files?.find((x) => x.id === f.id) ?? f, files) } });
}

/** A new file with what its type starts with, named by the server from its type's pattern; without a container in its type's default folder (null: the top level). The view it was asked in then opens its name (`useNaming`). */
export async function newFile(root: Root, type: string, container?: string | null): Promise<FileRec | null> {
  try { return await store.create(root, type, { container, ...startOf(type)?.(store.getRoot(root).files ?? []) }); } catch (e) { toastError(e); return null; }
}

/** A new shot of a scene: its Scene is set, it lies in Shots, and its window opens. */
export async function newShotIn(scene: FileRec): Promise<void> {
  const root = store.rootOf(scene), def = systemDef(readerOf(store.getRoot(root).files).defs, "shot.scene");
  if (root === "home" || !def) return;
  const shot = await newFile(root, "shot");
  if (!shot) return;
  try { await setValues(root.project, [shot.id], { [def.id]: [scene.id] }); } catch (e) { toastError(e); }
  launch({ app: "shot", resource: { type: "shot", id: shot.id }, title: shot.name });
  landed(shot);
}

/**
 * A sketch with a photo as its base, opened at once (docs/rewrite/05-composition.md): beside the photo in a folder of
 * one's own (next to its collection, which holds photos only), else in Sketches (`placeBeside`).
 */
export async function sketchFromPhoto(photo: FileRec, files: ReadonlyMap<string, FileRec>): Promise<void> {
  try {
    const id = crypto.randomUUID(), at = photo.container ? files.get(photo.container) : undefined;
    const container = placeBeside(files, at?.type === "collection" ? at.container : photo.container, "sketch");
    const f = await store.create(store.rootOf(photo), "sketch", { id, container, ...sketchOn(photo) });
    launch({ app: "sketch", resource: { type: "sketch", id }, title: f.name });
    landed(f);
  } catch (e) { toastError(e); }
}

/** Renames a file. One that is named elsewhere by its words is asked about after: a character in its scripts. */
export async function rename(f: FileRec, name: string): Promise<unknown> {
  const done = await store.rename(f, name);
  // Not waited for: the field the name was typed in closes now.
  if (f.type === "character" && f.name !== name) void offerCues(f, f.name, name);
  return done;
}

/** Rename in a dialog: only for a file that is not in sight as a row, card or icon (`useNaming` names those in place). Returns whether a name was confirmed. */
export async function renameFile(f: FileRec, save: (f: FileRec, name: string) => Promise<unknown> = rename): Promise<boolean> {
  const name = await prompt({ title: `Rename ${kindOf(f.type).label.toLowerCase()}`, label: "Name", value: f.name, confirmLabel: "Rename", check: nameCheck });
  if (!name) return false;
  if (name === f.name) return true;
  try { await save(f, name); return true; } catch (e) { toastError(e); return false; }
}

/** Asks before a template goes that instances are made from: without it they have no drawing. */
async function askTemplates(root: Root, list: readonly FileRec[]): Promise<boolean> {
  const going = new Set(list.map((f) => f.id)), files = store.getRoot(root).files ?? [];
  const left = list.filter((f) => f.type === "template").map((t) => ({ t, by: instancesOf(t.id, files).filter((i) => !going.has(i.id)) })).filter((x) => x.by.length);
  if (!left.length) return true;
  const names = left.flatMap((x) => x.by.map((i) => `“${labelOf(i)}”`)), what = left.map((x) => `“${labelOf(x.t)}”`).join(", ");
  return confirm({ title: `Delete ${what}?`, message: `${names.slice(0, 8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""} ${names.length === 1 ? "is an instance of it and shows" : "are instances of it and show"} “Missing file” until the template is restored. To keep a drawing, detach it from the template first.`, confirmLabel: "Delete", danger: true });
}

/** To the recycle bin, with Undo. Fixed folders stay. Returns whether they went. */
export async function binFiles(root: Root, list: FileRec[]): Promise<boolean> {
  const ok = list.filter((f) => !f.fixed);
  if (!ok.length) return false;
  if (!(await askTemplates(root, ok))) return false;
  const ids = ok.map((f) => f.id);
  try {
    await store.bin(root, ids);
    cameOrWent(root, ok);
    toast(ok.length === 1 ? `“${labelOf(ok[0])}” moved to the recycle bin` : `${count(ok.length)} moved to the recycle bin`, { action: { label: "Undo", onClick: () => void restoreFiles(root, ok).catch(toastError) } });
    return true;
  } catch (e) { toastError(e); return false; }
}
/** Back from the recycle bin; the pictures of what shows a composition among them are drawn again. */
export async function restoreFiles(root: Root, list: readonly FileRec[]): Promise<void> { await store.restore(root, list.map((f) => f.id)); cameOrWent(root, list); }
/** The stored pictures of what shows these compositions show them no more, or again. */
export function cameOrWent(root: Root, list: readonly FileRec[]) { for (const f of list) if (isCompositionType(f.type)) drawFollowers(store.rootKey(root), f.id); }

/** Why these files cannot go into that container, before asking the server: the same rules, from the shared model. */
export function moveError(files: readonly FileRec[], list: FileRec[], container: string | null, root: Root): string | null {
  const m = store.byId(files);
  const into = container ? m.get(container) : null, above = new Set<string>();
  for (let c = container; c && !above.has(c); c = m.get(c)?.container ?? null) above.add(c);
  for (const f of list) {
    if (f.fixed) return `The ${f.name} folder cannot be moved`;
    if (above.has(f.id)) return "A folder cannot go inside itself";
    const t = fileType(f.type);
    const wrong = t && placementError(t, into ? { type: into.type, fixed: into.fixed } : null, root === "home" ? "home" : "project");
    if (wrong) return wrong[0].toUpperCase() + wrong.slice(1);
  }
  return null;
}

/** Move files into a container (null: the top level); what is there already is left out, and so are fixed folders among them. Returns whether anything moved. */
export async function moveFiles(root: Root, files: readonly FileRec[], list: FileRec[], container: string | null): Promise<boolean> {
  const moving = list.filter((f) => !f.fixed && f.container !== container && f.id !== container);
  if (!moving.length) return false;
  const wrong = moveError(files, moving, container, root);
  if (wrong) { toast(wrong, { tone: "warning" }); return false; }
  const from = new Map(moving.map((f) => [f.id, f.container]));
  try {
    await store.move(root, moving.map((f) => f.id), container);
    const into = container ? store.byId(files).get(container) : null, where = container ? `“${into ? labelOf(into) : "the folder"}”` : "the top level";
    toast(`${moving.length === 1 ? `“${labelOf(moving[0])}”` : count(moving.length)} moved to ${where}`, {
      action: { label: "Undo", onClick: () => { for (const back of new Set(from.values())) void store.move(root, moving.filter((f) => from.get(f.id) === back).map((f) => f.id), back).catch(toastError); } },
    });
    return true;
  } catch (e) { toastError(e); return false; }
}

/** A fixed folder is never moved or copied: a drag of one makes a shortcut, with any key (#746), and so does one of files it is among. */
const wayOf = (list: readonly FileRec[], mode: DropMode): DropMode => (list.some((f) => f.fixed) ? "link" : mode);
/** The files a drop on a container (null: the top level) takes, by what the keys make of it: a move, a copy, a shortcut there. */
function droppable(root: Root, files: ReadonlyMap<string, FileRec>, list: readonly FileRec[], container: string | null, asked: DropMode): FileRec[] {
  const mode = wayOf(list, asked), mine = list.filter((f) => !f.internal_of && f.id !== container), into = container ? files.get(container) : null;
  if (!mine.length || (container && !into)) return [];
  if (mode === "link") {
    const t = fileType("shortcut");
    return t && !placementError(t, into ? { type: into.type, fixed: into.fixed } : null, root === "home" ? "home" : "project") ? mine.filter((f) => targetOf(f, files) && !(f.fixed && f.container === container)) : [];
  }
  const to = mode === "move" ? mine.filter((f) => f.container !== container) : mine;
  return moveError([...files.values()], to, container, root) ? [] : to;
}
/** What dropping files on a container does, for the drag's label; null: it takes none of them, or not this way. One rule for Files, its tree and path, and the desktop. */
export function dropSays(root: Root, files: ReadonlyMap<string, FileRec>, list: readonly FileRec[], container: string | null, asked: DropMode, rootLabel: string): string | null {
  const mode = wayOf(list, asked);
  if (!droppable(root, files, list, container, mode).length) return null;
  const into = container ? files.get(container) : null, where = into ? labelOf(into) : rootLabel;
  if (mode === "link") return `Link ${into?.fixed === "desktop" ? "on" : "in"} ${where}`;
  return mode === "copy" ? `Copy to ${where}` : `${into?.type === "collection" ? "Add" : "Move"} to ${where}`;
}
/** Drops files on a container, as `dropSays` said. Returns the ids of what stands there now for it, in the files' order; none when nothing did. */
export async function dropFiles(root: Root, files: ReadonlyMap<string, FileRec>, list: readonly FileRec[], container: string | null, asked: DropMode): Promise<string[]> {
  const mode = wayOf(list, asked), all = [...files.values()], taken = droppable(root, files, list, container, mode), made: FileRec[] = [];
  if (!taken.length) return [];
  if (mode === "move") return (await moveFiles(root, all, taken, container)) ? taken.map((f) => f.id) : [];
  const had = new Set(files.keys());
  // One after the other: each copy's name is chosen beside the ones made before it.
  for (const f of taken) {
    if (mode === "copy") { try { made.push(await store.duplicate(f, { container })); } catch (e) { toastError(e); break; } continue; }
    const t = targetOf(f, files), s = t && (await makeShortcut(root, all, t, container));
    if (s) made.push(s);
  }
  const own = made.filter((f) => !had.has(f.id));
  if (own.length) {
    const into = container ? files.get(container) : null, where = into ? `“${labelOf(into)}”` : "the top level", what = taken.length === 1 ? `“${labelOf(taken[0])}”` : count(own.length);
    toast(mode === "copy" ? `${what} copied to ${where}` : `${own.length === 1 ? "Shortcut" : "Shortcuts"} to ${what} made ${into?.fixed === "desktop" ? "on" : "in"} ${where}`, {
      action: { label: "Undo", onClick: () => void store.bin(root, own.map((f) => f.id)).catch(toastError) },
    });
  }
  return made.map((f) => f.id);
}

/** Makes an internal file a file of the project, after asking. Returns whether it is one now. */
export async function releaseFile(f: FileRec): Promise<boolean> {
  if (!(await confirm({ title: `Make “${labelOf(f)}” a file of its own?`, message: "It appears in Files and in search, and other files can use it. This cannot be undone.", confirmLabel: "Make it a file of its own" }))) return false;
  try { await api.releaseFile(f.id); await store.loadRoot(store.rootOf(f)); toast(`“${labelOf(f)}” is now a file of its own`, { tone: "info" }); const now = store.getRoot(store.rootOf(f)).files?.find((x) => x.id === f.id); if (now) landed(now); return true; } catch (e) { toastError(e); return false; }
}

export async function duplicateFile(f: FileRec): Promise<void> {
  try { const copy = await store.duplicate(f); toast(`Copied as “${copy.name}”`); } catch (e) { toastError(e); }
}

/** A shortcut to a file or an app, in a container (the Desktop folder). One per target there: a second one is not made. */
export async function makeShortcut(root: Root, files: readonly FileRec[], target: { file: FileRec } | { app: string }, container: string | null): Promise<FileRec | null> {
  const m = store.byId(files);
  const same = files.find((f) => f.type === "shortcut" && f.container === container && (() => { const t = targetOf(f, m); return !!t && ("app" in target ? "app" in t && t.app === target.app : "file" in t && t.file.id === target.file.id); })());
  if (same) { toast(`“${same.name}” is there already`, { tone: "info" }); return same; }
  try {
    return "app" in target
      ? await store.create(root, "shortcut", { name: appDef(target.app)?.name ?? target.app, container, body: { app: target.app }, refs: [] })
      : await store.create(root, "shortcut", { name: target.file.name, container, body: { app: null }, refs: [{ kind: "target", to: target.file.id }] });
  } catch (e) { toastError(e); return null; }
}

/**
 * The folders of a root as tree nodes: the fixed ones first in their own order, a line, then one's own by name; or all by
 * name (`defaultsFirst` false). `skip` leaves out folders that cannot be a target (what is being moved).
 */
export function folderNodes(files: readonly FileRec[], parent: string | null, o: { skip?: ReadonlySet<string>; defaultsFirst?: boolean } = {}): TreeNodeData[] {
  const { skip, defaultsFirst = getPrefs().views.files?.defaultsFirst !== false } = o, rank = (f: FileRec) => (defaultsFirst && f.fixed ? fixedRank(f.fixed) : Infinity);
  const here = files.filter((f) => kindOf(f.type).holds && f.container === parent && !f.internal_of && !skip?.has(f.id))
    .sort((a, b) => (rank(a) === rank(b) ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) : rank(a) - rank(b)));
  return here.map((f, i) => ({ id: f.id, label: labelOf(f), icon: <AppIcon {...fileSlate(f)} size={16} />, apart: defaultsFirst && i > 0 && !f.fixed && !!here[i - 1].fixed, children: folderNodes(files, f.id, o) }));
}

/** The folders of a root to choose one from; "root" is the top level. */
export const FolderTree = ({ files, rootLabel, skip, value, onChange }: { files: readonly FileRec[]; rootLabel: string; skip?: ReadonlySet<string>; value: string; onChange: (id: string) => void }) => (
  <Tree className="st-picker" nodes={[{ id: "root", label: rootLabel, icon: rootLabel === "Home" ? "home" : "reel", children: folderNodes(files, null, { skip }) }]} defaultExpanded={["root"]} expanded={store.pathOf(files, value).map((f) => f.id)} selected={value} onSelect={onChange} />
);
function FolderPicker({ files, rootLabel, skip, title, onPick, close }: { files: readonly FileRec[]; rootLabel: string; skip: ReadonlySet<string>; title: string; onPick: (container: string | null) => void; close: () => void }) {
  const [sel, setSel] = useState("root");
  return (
    <Dialog fixed title={title} onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" onClick={() => { close(); onPick(sel === "root" ? null : sel); }}>Move here</Button></>}>
      <FolderTree files={files} rootLabel={rootLabel} skip={skip} value={sel} onChange={setSel} />
    </Dialog>
  );
}

/** Ask where to, then move. */
export function moveFilesTo(root: Root, files: readonly FileRec[], asked: FileRec[], rootLabel: string) {
  const list = asked.filter((f) => !f.fixed);
  if (!list.length) return;
  const skip = new Set(list.flatMap((f) => [...store.subtree(files, f.id)]));
  openDialog((close) => <FolderPicker files={files} rootLabel={rootLabel} skip={skip} close={close} title={list.length === 1 ? `Move “${labelOf(list[0])}” to…` : `Move ${count(list.length)} to…`} onPick={(c) => void moveFiles(root, files, list, c)} />);
}
