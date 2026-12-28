// The Board app (docs/features/board.md, #610): one window per board. A window that edits holds the edit lock (lock.ts),
// the others watch it read-only as it changes. It saves every change on its own a moment after it was made, keeps the
// history for undo and redo, and draws and uploads the board's picture once the board rests.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { EmptyState, Spinner, type DockSheets, type SavedState } from "@openclapper/design";
import { History, type Draft, type Steps } from "@openclapper/draw";
import { boardRefs, emptyBoard, type BoardBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { BoardEditor } from "../board/BoardEditor";
import { areaLook } from "../board/area";
import { useLinks } from "../board/links";
import type { PlacedImage } from "../board/pasted";
import { placedObject, placedOf, type Placing } from "../board/placed";
import { renderBoard, type BoardInput } from "../board/render";
import { isStale } from "../board/stale";
import { registerRedraw } from "../composition/pictures";
import { binFiles, duplicateFile } from "../fileOps";
import * as store from "../files";
import { toastError } from "../hosts";
import { useEditLock } from "../lock";
import { presetsIn } from "../optics";
import { usePeople } from "../people";
import { readerOf, type Definition } from "../props";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";

const SAVE_AFTER_MS = 700;
/** Its picture is drawn once the board rests: with many files on it that takes a moment, and nobody looks at it meanwhile. */
const PICTURE_AFTER_MS = 3000;
/** The longer side of the board's picture and of its thumbnail, in px. */
const LONG = { render: 4096, thumbnail: 400 } as const;
/** The largest picture the server takes. */
const MOST_BYTES = { render: 12 * 1024 * 1024, thumbnail: 600 * 1024 };

// A file on a board changed while nobody has the board open (a composition, #616): its pictures are drawn anew.
registerRedraw("board", async (f, files, page) => {
  const all = [...files.values()], placing: Placing = { map: files, bin: new Map(), presets: new Map(presetsIn(all).map((p) => [p.id, p.body])), defs: readerOf(all).defs as Definition[] };
  await storeBoard(f.id, { page, body: bodyOf(f), placed: (o) => placedOf(o, placing), area: (o) => areaLook(o, placing) }, "");
});
/** Draws and stores a board's picture and its thumbnail. */
async function storeBoard(id: string, input: BoardInput, holder: string) {
  for (const part of ["render", "thumbnail"] as const) {
    let image = await renderBoard(input, LONG[part]);
    // A picture too heavy for the server is drawn half as large.
    for (let k = 2; image && image.size > MOST_BYTES[part] && k <= 4; k *= 2) image = await renderBoard(input, LONG[part] / k);
    if (image) await api.putRender(id, part, image, holder);
  }
}

/** A board; opened without one, the start screen of the project's boards. */
export function BoardApp(p: AppProps) {
  return p.win.resource?.type === "board" ? <BoardView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type="board" setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function BoardView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.id ?? "", { files, bin } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Board"); setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!f || f.type !== "board") return <EmptyState icon="board" title="This board is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} close={close} />;
}

const bodyOf = (f: { body?: Record<string, unknown> }): BoardBody => ({ ...emptyBoard(), ...(f.body as Partial<BoardBody> | undefined) });

/**
 * The files a board names that went to the recycle bin with another one (a sketch inside a shot): the bin lists only
 * the other one, so they are asked for one by one, and read "in the recycle bin" instead of "Missing file".
 */
function useBinnedAlong(body: BoardBody, files: FileRec[], bin: FileRec[]): ReadonlyMap<string, FileRec> {
  const [found, setFound] = useState<ReadonlyMap<string, FileRec>>(new Map());
  const lost = useMemo(() => { const there = new Set([...files, ...bin].map((f) => f.id)); return boardRefs(body).map((r) => r.to).filter((id) => !there.has(id)).join(); }, [body, files, bin]);
  useEffect(() => {
    let on = true;
    if (!lost) { if (found.size) setFound(new Map()); return; }
    // One that is gone for good is not found: it stays missing.
    void Promise.all(lost.split(",").map((id) => api.fetchFile(id).catch(() => null))).then((fs) => { if (on) setFound(new Map(fs.flatMap((f) => (f?.deleted_at ? [[f.id, f]] : [])))); });
    return () => { on = false; };
  }, [lost]);
  return found;
}

/** A board being edited or watched. `hosted`: alone in the phone app's web view (embed.tsx), on a small screen with its panels as `sheets`. */
export function Editing({ f, files, bin, projectId, active, close, hosted, sheets }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean; close?: () => void; hosted?: boolean; sheets?: DockSheets }) {
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId), people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const [body, setBody] = useState(() => bodyOf(f));
  const along = useBinnedAlong(body, files, bin);
  const placing = useMemo((): Placing => ({ map: store.byId(files), bin: new Map([...along, ...store.byId(bin)]), presets: new Map(presetsIn(files).map((p) => [p.id, p.body])), defs: readerOf(files).defs as Definition[] }), [files, bin, along]);

  // ---------- The document, its history, saving under the lock ----------
  const latest = useRef(body), held = useRef(placing);
  held.current = placing;
  const show = (b: BoardBody) => { latest.current = b; setBody(b); };
  const hist = useRef<History<BoardBody> | null>(null), history = (hist.current ??= new History<BoardBody>());
  const [remote, setRemote] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<SavedState>("saved");
  const page = useRef<Document | null>(null);
  const waits = useRef<{ save?: ReturnType<typeof setTimeout>; picture?: ReturnType<typeof setTimeout> }>({});
  /** What is on its way to the server: one save or picture after the other. */
  const under = useRef<Promise<unknown>>(Promise.resolve());
  const lock = useEditLock(f, nameOf, (x) => { history.clear(); show(bodyOf(x)); setRemote(null); }, () => leave(),
    { realtime: project?.live === "realtime", onRemote: (d) => show(bodyOf(d)), onDraft: setRemote });

  const failed = (e: unknown) => { if (e instanceof api.ApiError && e.status === 423) lock.lost(); else toastError(e); };
  const inTurn = (fn: () => Promise<void>) => (under.current = (api.goingAway() ? Promise.resolve() : under.current).then(fn));
  const save = () => {
    clearTimeout(waits.current.save); waits.current.save = undefined;
    return inTurn(async () => {
      if (!lock.held()) return;
      const b = latest.current;
      setSaved("saving");
      try {
        await store.saveFile(f.id, { body: b, refs: boardRefs(b) as { kind: string; to: string }[] }, lock.holder);
        setSaved(waits.current.save ? "changed" : "saved");
        void store.loadFiles({ project: projectId }, [f.id]);
      } catch (e) { setSaved("unsaved"); failed(e); }
    });
  };
  const picture = () => {
    clearTimeout(waits.current.picture); waits.current.picture = undefined;
    return inTurn(async () => {
      if (!lock.held()) return;
      const input = { page: page.current ?? document, body: latest.current, placed: (o: Parameters<typeof placedOf>[0]) => placedOf(o, held.current), area: (o: Parameters<typeof areaLook>[0]) => areaLook(o, held.current) };
      try {
        await storeBoard(f.id, input, lock.holder);
        void store.loadFiles({ project: projectId }, [f.id]);
      } catch (e) { failed(e); }
    });
  };
  const soon = (what: "save" | "picture", ms: number, fn: () => unknown) => { clearTimeout(waits.current[what]); waits.current[what] = setTimeout(fn, ms); };
  /** What waits is saved now; settles once everything has. */
  function flush(): Promise<unknown> { if (waits.current.save) void save(); if (waits.current.picture) void picture(); return under.current; }

  /** The window closes: images still on their way to the server are placed once they are there, before the lock is let go. */
  const rest = useRef<(() => Promise<PlacedImage[]> | null) | null>(null);
  function leave(): Promise<unknown> {
    const saved = flush(), left = lock.held() ? rest.current?.() : null;
    if (!left) return saved;
    return left.then((images) => {
      if (!images.length) return under.current;
      latest.current = { ...latest.current, objects: [...latest.current.objects, ...images.map(placedObject)] };
      void save();
      return picture();
    });
  }

  const put = (b: BoardBody) => {
    show(b); setSaved("changed");
    soon("save", SAVE_AFTER_MS, save); soon("picture", PICTURE_AFTER_MS, picture);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const change = (b: BoardBody) => { if (!lock.held()) return; history.record(latest.current); put(b); };
  const jump = (to: BoardBody | undefined) => { if (to && lock.held()) put(to); };
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => jump(history.cancel()) };

  // The links a drop made or removed belong to its step: they go back, and are made again, with it (board/links.ts).
  const undo = () => { const step = links.at(latest.current), to = lock.held() ? history.undo(latest.current) : undefined; jump(to); if (to) step?.undo(); };
  const redo = () => { const to = lock.held() ? history.redo(latest.current) : undefined; jump(to); if (to) links.at(to)?.redo(); };
  const links = useLinks({ projectId, nameOf: (u) => (u === me?.id ? null : nameOf(u)), last: () => latest.current, undoBoard: undo });

  // A placed file or an area's changed elsewhere (its picture, its label): the board shows it at once, and its picture is drawn again.
  const looks = useMemo(() => body.objects.map((o) => { if (o.kind === "area") { const a = areaLook(o, placing); return `${a.label}${a.does ?? ""}${JSON.stringify(a.color)}`; } if (o.kind !== "file") return ""; const p = placedOf(o, placing); return `${p.label}${p.small ?? ""}${p.aspect}${p.drawing ? JSON.stringify(p.drawing) : ""}`; }).join("|"), [body.objects, placing]);
  const drawn = useRef<string | null>(null);
  // One that was left behind while nobody edited is drawn again as soon as somebody does.
  useEffect(() => { if (lock.editing && isStale(f.rendered_at, latest.current.objects, placing.map, placing.bin)) soon("picture", PICTURE_AFTER_MS, picture); }, [lock.editing]);
  useEffect(() => { const first = drawn.current === null; drawn.current = looks; if (!first && lock.held()) soon("picture", PICTURE_AFTER_MS, picture); }, [looks]);

  return (
    <BoardEditor f={f} files={files} projectId={projectId} body={body} onChange={change} steps={steps} placing={placing} active={active} page={page} rest={rest} hosted={hosted} sheets={sheets}
      access={lock.editing ? { editing: true, onStop: () => void lock.stop(async () => { await flush(); }) } : { editing: false, by: lock.by, onEdit: () => void lock.edit(), onTakeOver: () => void lock.takeOver() }}
      undo={{ can: history.canUndo, run: undo }} redo={{ can: history.canRedo, run: redo }} links={links}
      onRename={lock.editing ? (to) => store.rename(f, to, lock.holder).catch(toastError) : undefined}
      menu={[{ id: "copy", label: "Duplicate", icon: "copy", run: () => void flush().then(() => duplicateFile(f)) }, ...(hosted ? [] : [{ separator: true } as const, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => void flush().then(() => binFiles({ project: projectId }, [f])).then((gone) => { if (gone) close?.(); }) } as const])]}
      saved={saved} onDraft={lock.sendDraft} remoteDraft={lock.editing ? null : remote}
      status={lock.editing ? "" : lock.live ? " · read-only, live" : " · read-only, read again every 5 s"} />
  );
}
