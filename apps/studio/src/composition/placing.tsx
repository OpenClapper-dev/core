// Compositions placed in a drawing (docs/features/compositions.md, "Placed"): how one stands there, what one does with it, and
// how a selection becomes one. The same on every surface of the drawing module; a board gives its places a frame.
import { AppIcon, Button, PropertyLine, PropertySection, Switch } from "@openclapper/design";
import { newId, toEdit, toStore, type DrawMenuEntry, type Obj, type P, type Paper } from "@openclapper/draw";
import { BOARD_REACH, compositionRefs, detached, gathered, MARK_LETTERS, MARK_ON_PAPER, markingAt, partLabel, placeBeside, placedAt, REACH, roomOf, seatMark, takeParts, templateOf, TEXT_SIZE, type CompositionParts, type Drawing, type DrawObject, type Marking, type DrawnBody, type Spot } from "@openclapper/model";
import type { FileRec } from "../api";
import { count } from "../count";
import { opensHere } from "../elsewhere";
import { fileSlate } from "../fileKinds";
import { openFile, restoreFiles } from "../fileOps";
import * as store from "../files";
import { prompt, toast, toastError } from "../hosts";
import { labelOf } from "../props";
import { DrawingArt } from "./Art";
import { storePicture } from "./pictures";
import { circleIn, fitted, instanceName, readerIn, type Files } from "./read";
import { placeRoot } from "../place";

/** What a surface says about itself. */
export interface Surface {
  f: FileRec; projectId: string; files: Files; bin: Files;
  /** What it is called in a sentence: "sketch". */
  what: string;
  paper: Paper;
  /** Nothing is changed now. */
  locked: boolean;
  /** Without edges: things lie further out. */
  endless?: boolean;
  /** The newest objects, and a change of them as one step; `parts`: with it a change of what extensions keep with this composition. */
  now: () => readonly DrawObject[];
  command: (fn: (os: readonly DrawObject[]) => DrawObject[], parts?: (ext: CompositionParts | undefined) => CompositionParts | undefined, made?: string) => void;
  /** How many times as large the paper is as the one its lines and letters are measured on (a flow's larger stage). */
  scale?: number;
  /** The surface shows itself what extensions put on a composition (a flow its lights, live): nothing is drawn of it here, nor is there a switch. */
  live?: boolean;
  /** Why this one is not placed here, in words. */
  refuse?: (f: FileRec) => string | null;
  /** Takes a placed composition apart itself; false: as anywhere. */
  takeApart?: (o: DrawObject) => boolean;
  /** What goes into a new composition besides the drawings: how many things, and what extensions keep of them, their points taken to its plane. `command` is then told the new file. */
  extra?: { count: number; parts: (toPlane: (p: P) => P) => CompositionParts | undefined };
  /** It is a composition itself: the lights of one that is taken apart in it become its own. */
  composition?: boolean;
  /** The letters of a light's name on it, as a share of its width (a paper's, where nothing else is said). */
  letters?: number;
  undo: () => void;
  select: (ids: string[]) => void;
  /** Told once a composition stands where a selection stood, and how it was before (a board's areas take it). */
  onPlaced?: (before: readonly DrawObject[], ids: string[]) => void;
  /** Where the drawing of a placed composition stands, and the object that shows a new one there, on a surface that frames it (a board). */
  frame?: { spot: (o: DrawObject) => Spot; around: (p: Spot) => Spot };
}

/** The kinds a composition is made of. */
const DRAWN: readonly string[] = ["pen", "line", "arrow", "rect", "ellipse", "text", "stencil", "group"];
const placed = (file: string, at: Spot & { view?: DrawObject["view"] }, more: Partial<DrawObject> = {}): DrawObject => ({ id: newId("f"), kind: "file", name: "", file, ...at, stroke: 0, width: 0, opacity: 1, visible: true, locked: false, ...more });

/** New files from templates, so that what is placed is always a composition; the others stay as they are. */
export async function asCompositions(ids: readonly string[], projectId: string, files: Files, container: string | null): Promise<string[]> {
  const out: string[] = [], known = new Map(files);
  for (const id of ids) {
    const t = files.get(id);
    if (t?.type !== "template") { out.push(id); continue; }
    const made = await makeInstance(t, projectId, known, instanceName(t, known.values()), container);
    known.set(made.id, made);
    out.push(made.id);
  }
  return out;
}
/** A new instance of a template, with its picture. */
export async function makeInstance(t: FileRec, projectId: string, files: Files, name: string, container: string | null): Promise<FileRec> {
  const body = { of: t.id, values: {} }, f = await store.create(placeRoot(projectId), "composition", { name, container: placeBeside(files, container, "composition"), body, refs: compositionRefs(body) as { kind: string; to: string }[] });
  void storePicture(f.id, new Map(files).set(f.id, f), document).then(() => store.loadFiles(placeRoot(projectId), [f.id])).catch(() => {});
  return f;
}

/** A drawing's lines and letters `k` times as wide: they are measured on another paper than they lie on. */
export const widened = (o: DrawObject, k: number): DrawObject => (k === 1 ? o : { ...o, width: o.width * k, ...(o.kind === "text" ? { size: (o.size ?? TEXT_SIZE) * k } : {}) });

export function placing(s: Surface) {
  const aspect = s.paper.w / s.paper.h, letters = s.letters ?? (s.endless ? MARK_LETTERS : MARK_ON_PAPER), reach = s.endless ? BOARD_REACH : REACH, read = readerIn(s.files), files = s.files;
  const fileOf = (o: Pick<Obj, "file">) => { const f = o.file ? files.get(o.file) : undefined; return f && !f.deleted_at ? f : undefined; };
  /** On a board other files are placed too; anywhere else a placed file is a composition. */
  const isPlaced = (o: Pick<Obj, "kind" | "file">) => o.kind === "file" && (!s.frame || (files.get(o.file ?? "") ?? s.bin.get(o.file ?? ""))?.type === "composition");
  /** What it is called; one that is missing says where it went. */
  const label = (o: Pick<Obj, "file">) => { const f = fileOf(o), was = o.file ? files.get(o.file) ?? s.bin.get(o.file) : undefined; return f ? labelOf(f) : was ? `${labelOf(was)} · in the recycle bin` : "Missing file"; };

  const drawing = (o: Pick<Obj, "file">) => (fileOf(o) ? read.of(o.file) : null);
  const spotOf = (o: DrawObject): Spot & { view?: DrawObject["view"] } => s.frame?.spot(o) ?? fitted([o], files, aspect)[0];
  /** The part of its plane a placed composition is seen by, and how what extensions put on it is drawn there; null: hidden. */
  const roomIn = (o: Pick<Obj, "file">) => { const d = drawing(o); return d && roomOf(d); };
  const how = (o: Pick<Obj, "file" | "w" | "rot" | "bare">): Marking | null => { const v = s.live ? null : roomIn(o); return v ? markingAt(o, v, letters) : null; };
  const wide = s.scale ?? 1;
  const round = (o: DrawObject) => toStore(toEdit(o), reach);

  /** Puts compositions, and instances of templates, on top of everything around a point, side by side, at the size they were drawn. */
  const place = async (ids: readonly string[], at: P) => {
    if (s.locked) return;
    const ok = ids.filter((id) => { const f = files.get(id), no = f && (circleIn(f, s.f, files) ?? s.refuse?.(f)); if (no) toast(no, { tone: "warning" }); return f && !no; });
    if (!ok.length) return;
    try {
      const made = await asCompositions(ok, s.projectId, files, s.f.container), now = store.byId(store.getRoot(placeRoot(s.projectId)).files ?? []), fresh = readerIn(now);
      const spots = made.map((id) => placedAt(fresh.of(id)?.box ?? null, at, s.paper.w, aspect)), gap = 24 / s.paper.w, wide = spots.reduce((a, x) => a + x.w + gap, -gap);
      let x = at[0] - wide / 2;
      const os = spots.map((p, i) => { const o = round(placed(made[i], { ...p, x })); x += p.w + gap; return o; });
      s.command((was) => [...was, ...os]);
      s.select(os.map((o) => o.id));
    } catch (e) { toastError(e); }
  };

  /** An undo offered in a toast is of that step only: once something else changed it is the window's own Undo. */
  const offerUndo = (text: string, back?: () => void) => {
    const after = JSON.stringify(s.now());
    toast(text, { action: { label: "Undo", onClick: () => { if (JSON.stringify(s.now()) !== after) { toast(`The ${s.what} changed since: use its own Undo`, { tone: "info" }); return; } s.undo(); back?.(); } } });
  };
  /** The placed composition as plain drawings that follow nothing, in its place in the stack. */
  const detach = (id: string) => {
    const o = s.now().find((x) => x.id === id), d = o && drawing(o), room = d && roomOf(d);
    if (!o || !room || s.locked || s.takeApart?.(o)) return;
    // In a composition its lights go on as that one's own; anywhere else those that show stay as drawings.
    const spot = spotOf(o), mine = s.composition ? d.marks.map((m) => seatMark(m, room, spot, aspect)) : [];
    const parts = detached(d, { ...spot, opacity: o.opacity, group: o.group }, aspect, label(o), newId, s.composition ? null : how({ ...o, ...spot })).map((x) => round(widened(x, wide))), tops = parts.filter((x) => o.group || !x.group);
    s.command((os) => os.flatMap((x) => (x.id === id ? parts : [x])), mine.length ? (ext) => takeParts(ext, mine, newId) : undefined);
    s.select(tops.map((x) => x.id));
    offerUndo(`“${label(o)}” detached: ${count(parts.filter((x) => x.kind !== "group").length, "drawing")}`);
  };

  /** What a selection would put into a new composition; null when something in it is no drawing (a photo on a board, an area). */
  const gatherable = (ids: readonly string[]): DrawObject[] | null => {
    const os = s.now().filter((o) => ids.includes(o.id) || (!!o.group && ids.includes(o.group)));
    if (!os.some((o) => o.kind !== "group") || (os.length === 1 && os[0].kind === "file" && !s.extra?.count)) return null;
    return os.every((o) => DRAWN.includes(o.kind) || (o.kind === "file" && fileOf(o)?.type === "composition")) ? os : null;
  };
  /** "Make a composition of it": the selection becomes a file, which stands where it stood. */
  const make = async (ids: readonly string[]) => {
    const os = gatherable(ids);
    if (!os || s.locked) return;
    const group = os.filter((o) => o.kind === "group");
    const as = await prompt({ title: "Make a composition of it", label: "Name of the composition", value: group.length === 1 && group[0].name !== "Group" ? group[0].name : "", confirmLabel: "Make", check: (v) => (!v ? "Type a name" : v.length > 120 ? "At most 120 characters" : null) });
    if (!as) return;
    // Another one may have changed them meanwhile.
    const still = gatherable(ids);
    if (!still) return;
    const g = gathered(still.map((o) => (o.kind === "file" ? { ...o, ...spotOf(o) } : widened(o, 1 / wide))), s.paper.w, aspect), { place: in_ } = g;
    const ext = s.extra?.count ? s.extra.parts(([x, y]) => [in_.view[0] + ((x - in_.x) / in_.w) * in_.view[2], in_.view[1] + ((y - in_.y) / in_.h) * in_.view[3]]) : undefined;
    const body: DrawnBody = { objects: g.objects.map((o) => toStore(toEdit(o), BOARD_REACH)), ...(ext ? { ext } : {}) };
    try {
      const f = await store.create(placeRoot(s.projectId), "composition", { name: as, container: placeBeside(s.files, s.f.container, "composition"), body: body as unknown as Record<string, unknown>, refs: compositionRefs(body) as { kind: string; to: string }[] });
      // Members of a group that stays: the composition is one in their place.
      const gone = new Set(still.map((x) => x.id)), top = still[still.length - 1], inside = top.group && !gone.has(top.group) && still.every((x) => x.group === top.group) ? { group: top.group } : {};
      const { view, ...at } = g.place, o = round(placed(f.id, s.frame ? s.frame.around(at) : { ...at, view }, inside));
      const before = s.now();
      s.command((was) => {
        // A group without members goes too.
        const out = was.flatMap((x) => (x.id === top.id ? [o] : gone.has(x.id) ? [] : [x])), used = new Set(out.map((x) => x.group));
        return out.filter((x) => x.kind !== "group" || used.has(x.id));
      }, undefined, f.id);
      s.select([o.id]);
      s.onPlaced?.(before, [o.id]);
      void storePicture(f.id, new Map(files).set(f.id, f), document).then(() => store.loadFiles(placeRoot(s.projectId), [f.id])).catch(() => {});
      offerUndo(`“${as}” is a composition now`, () => void store.bin(placeRoot(s.projectId), [f.id]).catch(toastError));
    } catch (e) { toastError(e); }
  };

  const open = (o: Pick<Obj, "file">) => { const f = fileOf(o); if (f) openFile(f, files); };
  const templateFile = (f: FileRec | undefined) => { const t = f && templateOf(f); return t ? files.get(t) : undefined; };
  /** The menu's first entries for what is selected. `held`: nothing of it may be changed. */
  const menu = (os: readonly Obj[], held: boolean): DrawMenuEntry[] => {
    const o = os.length === 1 && os[0].kind === "file" ? os[0] : null, f = o && isPlaced(o) ? fileOf(o) : undefined, t = templateFile(f), ids = os.map((x) => x.id), can = !held && !s.locked;
    return [
      ...(f && opensHere(f.type) ? [{ id: "open", label: "Open", icon: "external", run: () => open(o!) } as const] : []),
      ...(t && !t.deleted_at && opensHere(t.type) ? [{ id: "open-template", label: "Open its template", icon: "template", run: () => openFile(t, files) } as const] : []),
      ...(can && f && roomIn(o!) ? [{ id: "detach", label: "Detach", icon: "scissors", run: () => detach(o!.id) } as const] : []),
      ...(can && gatherable(ids) ? [{ id: "make", label: "Make a composition of it…", icon: "composition", run: () => void make(ids) } as const] : []),
    ];
  };

  /** The switch that hides what extensions put on a placed composition: its lights. */
  const hiding = (o: Pick<Obj, "id" | "bare">, d: Drawing) => (
    <PropertyLine label={[...new Set(d.marks.map((m) => partLabel(m.part)))].join(", ")}>
      <Switch checked={!o.bare} disabled={s.locked} aria-label="Shown with its lights" onChange={(on) => s.command((os) => os.map((x) => { if (x.id !== o.id) return x; const { bare: _was, ...rest } = x; return on ? rest : { ...rest, bare: true }; }))} />
    </PropertyLine>
  );
  /** The properties of one placed composition. */
  const section = (o: Obj) => {
    const f = fileOf(o), t = templateFile(f), was = !f && o.file ? s.bin.get(o.file) : undefined, d = drawing(o);
    return (
      <PropertySection title="Placed composition" icon="composition">
        <PropertyLine><span className="bd-of">{f && <AppIcon {...fileSlate(f)} size={20} />}<strong>{label(o)}</strong></span></PropertyLine>
        {t && <PropertyLine label="Template">{labelOf(t)}</PropertyLine>}
        {f && !d && <p className="dr-note">Its template is missing, so there is nothing to show.</p>}
        {f && !s.frame && d?.box && o.view && <PropertyLine label="Shown at"><span className="oc-num">{Math.round((o.w * s.paper.w * 100) / (o.view[2] * 1000))} %</span></PropertyLine>}
        {d && d.marks.length > 0 && !s.live && hiding(o, d)}
        <div className="dr-bar dr-bar--wraps">
          {f && opensHere(f.type) && <Button size="sm" icon="external" onClick={() => open(o)}>Open</Button>}
          {d && roomOf(d) && <Button size="sm" variant="quiet" icon="scissors" disabled={s.locked} title="Plain drawings here, which do not follow the composition any more" onClick={() => detach(o.id)}>Detach</Button>}
          {was && <Button size="sm" icon="undo" onClick={() => void restoreFiles(placeRoot(s.projectId), [was]).catch(toastError)}>Restore it</Button>}
        </div>
      </PropertySection>
    );
  };
  /** Below the properties of a selection that can become one. */
  const makeBar = (ids: readonly string[]) => (gatherable(ids) ? <div className="dr-bar"><Button size="sm" icon="composition" disabled={s.locked} onClick={() => void make(ids)}>Make a composition of it…</Button></div> : null);
  const view = (o: Obj) => <DrawingArt d={drawing(o)} label={fileOf(o) ? `${label(o)} · its template is missing` : label(o)} how={how(o)} />;
  const icon = (o: Obj) => { const f = fileOf(o); return f ? <AppIcon {...fileSlate(f)} size={16} /> : null; };
  return { read, hiding, isPlaced, label, drawing, place, detach, make, menu, section, makeBar, view, icon, open };
}
export type Placing = ReturnType<typeof placing>;
