// The docked Files panel (#568, docs/design.md "The file browser"): Files itself, inside a window that gathers files (a
// shot, a set, a location, a timeline, a board), or takes one (the photo a sketch is drawn on). The only way to choose files there: never a dialog. It lists what the window
// takes; a click selects a file and shows it large below, a double click, Enter, the plus or a drag adds it.
import "./shots/shots.css";
import { useMemo, useState } from "preact/hooks";
import { Badge, Button, Chip, cx, EmptyState, FileBrowser, Icon, Places, PropertyList, Tree, TYPE_GLYPHS } from "@openclapper/design";
import { belongings, contentFiles, contentFolders, contentList, defaultFolderOf, holdsContent, isBreakdownType, editTargets, isCompositionType, stateInList, tracksOf, type OwnerType } from "@openclapper/model";
import type { FileRec } from "./api";
import { asksFor, useBrowser, useRemembered, type Browser, type BrowserScope, type BrowserSession, type ReadyFilter } from "./browser";
import { targetsLine } from "./bulk";
import { count } from "./count";
import { kindOf } from "./fileKinds";
import { contentName, dragFiles, openFile } from "./fileOps";
import * as store from "./files";
import { contextMenu, toast } from "./hosts";
import { bind, keysIn } from "./keys";
import { withPhotos } from "./picking";
import { usePlaceName } from "./projects";
import { PropertySections } from "./propertyEditors";
import { labelOf, ownNameOf, readerOf } from "./props";
import { Pic } from "./shots/Pic";
import { see, type Seen } from "./shots/picture";
import { keyFor } from "./shortcuts";
import { coverOf } from "./shots/progression";
import { worldOf } from "./tracks/shown";
import { Player } from "./tracks/StageView";
import { isHome, placeRoot } from "./place";

/** One place files go to: a content list, a progression, a timeline. */
export interface FilesTarget {
  id: string;
  /** As the buttons say it: "the content". */
  where: string;
  /** Where a file is that it has, when that is not "in" it: "on the board". */
  at?: string;
  /** The file types it takes; a collection goes in as its photos. */
  takes: readonly string[];
  /** How often a file is in it. */
  used: (id: string) => number;
  /** It takes a file more than once, and says how often it has it; else a file that is in it cannot be added. */
  again?: boolean;
  /** What its button and menu say instead of "Add to …": "Put underneath". */
  act?: string;
  /** Why it does not take this file, in words (a composition that holds the one it would be placed in); null: it does. */
  refuse?: (f: FileRec) => string | null;
  /** It takes one file: with several selected nothing can be added. */
  one?: boolean;
  add: (ids: string[]) => void;
}

const OWN_WINDOW: readonly OwnerType[] = ["shot", "set", "location"];
const { shot, scene, set, location, timeline, board } = TYPE_GLYPHS, ICON = { shot, scene, set, location, timeline, board };
const isOwner = (type: string): type is OwnerType => type in ICON;
const isIn = (t: FilesTarget) => t.at ?? `in ${t.where}`, isInUp = (t: FilesTarget) => { const s = isIn(t); return s[0].toUpperCase() + s.slice(1); };
const addTo = (t: FilesTarget) => t.act ?? `Add to ${t.where}`;

export function FilesPanel({ about, files, projectId, targets, takes, disabled, alone, columns, tag, session }: {
  /** The file the window is about. */
  about: FileRec & { type: string };
  files: FileRec[];
  projectId: string;
  /** Where files go; the first is what a double click, Enter and the plus add to. */
  targets: readonly FilesTarget[];
  /** What the window takes, in words: "photos and sketches only". */
  takes?: string;
  /** Nothing can be added now (somebody else edits). */
  disabled?: boolean;
  /** The columns beside the name until the person picks others ("lists": the shot lists a shot is in). */
  columns?: readonly string[];
  /** What a file goes by in this window beside its name: a shot's ID in a shot list. */
  tag?: BrowserScope["tag"];
  /** The window is the whole page (the phone's web view): there is no other one to open a file in. */
  alone?: boolean;
  /** The window keeps what is searched, filtered and selected while the panel is folded. */
  session: { current: BrowserSession | null };
}) {
  const keep = `panel-${about.type}`;
  // The first time it opens where most of what it takes lies: in that type's default folder, once one is there.
  const [folder, setFolder] = useRemembered<string | null>(`${keep}.folder.${projectId}`, useMemo(() => { const type = targets[0]?.takes[0] ?? "", at = defaultFolderOf(files, type); return at && files.some((f) => f.type === type && f.container === at.id) ? at.id : null; }, []));
  const [tree, setTree] = useRemembered(`${keep}.tree`, !alone && !columns);
  const [size, setSize] = useRemembered(`${keep}.preview`, 300);
  const project = usePlaceName(projectId);
  const map = useMemo(() => store.byId(files), [files]);
  const at = folder ? map.get(folder) : undefined, here = at && kindOf(at.type).holds ? at.id : null;
  const main = targets[0];
  /** Where a double click, Enter and the plus put a file: the first place that takes it. */
  const mainOf = (f: FileRec) => targets.find((t) => fresh(t, [f]).length) ?? targets.find((t) => t.takes.includes(f.type)) ?? main;
  const here1 = `this ${kindOf(about.type).label.toLowerCase()}`;
  // What the content holds, by its folders. For a shot, a set and a location the filter "In this shot" says more than that (what its progressions show).
  const ofContent = holdsContent(about.type) && (isBreakdownType(about.type) || !isOwner(about.type)), [own, setOwn] = useRemembered(`${keep}.own`, false), only = ofContent && own;
  const get = (id: string) => map.get(id), me = map.get(about.id) ?? about, content = useMemo(() => (only ? contentFiles(me, get).flatMap((id) => get(id) ?? []) : []), [map, only]);
  const byFolder = (list: FileRec[]) => {
    const folders = contentFolders(me, get), there = new Map(list.map((f) => [f.id, f])), inside = (f: FileRec) => contentList(f).flatMap((id) => there.get(id) ?? []), sorted = new Set(folders.flatMap((f) => contentList(f)));
    return !folders.length ? null : [
      ...folders.map((f) => ({ id: f.id, label: contentName(f, map).split(" › ").slice(1).join(" › "), icon: "folder" as const, files: inside(f) })),
      { id: "top", label: "In no folder", icon: "files" as const, files: list.filter((f) => !sorted.has(f.id) || contentList(me).includes(f.id)) },
    ];
  };
  const offer = useMemo(() => { const all = new Set(targets.flatMap((t) => t.takes)); if (all.has("photo")) all.add("collection"); return [...all]; }, [targets.map((t) => t.takes.join()).join(";")]);

  const ready = useMemo((): ReadyFilter[] => {
    const up = [...belongings(readerOf(files).defs, files)(about.id)].map((id) => map.get(id)!);
    const by = (type: string, ids: string[]) => ({ match: "all" as const, rules: [{ field: `belongs:${type}`, op: "in" as const, value: ids }] });
    return [
      ...(isOwner(about.type) && !ofContent ? [{ id: "here", label: `In ${here1}`, icon: ICON[about.type], group: by(about.type, [about.id]) }] : []),
      // What the window's file belongs to; a timeline belongs to nothing.
      ...OWN_WINDOW.filter((t) => t !== about.type).flatMap((type) => { const own = up.filter((f) => f.type === type); return own.length ? [{ id: type, label: `In this ${type}`, sub: own.map(labelOf).join(", "), icon: ICON[type], group: by(type, own.map((f) => f.id)) }] : []; }),
      // For the next shooting day: what an earlier one left over and none has done since.
      ...(about.type === "shotlist" ? [{ id: "skipped", label: "Skipped in a shot list", sub: "Not done in another", icon: "skip-forward" as const, group: stateInList("skipped") }] : []),
      { id: "recent", label: "Recent", sub: "Changed in the last 24 hours", icon: "history", group: { match: "all", rules: [{ field: "updated", op: "within", value: 1 }] } },
    ];
  }, [files, about.id]);

  const go = (id: string | null) => { setFolder(id); if (only) setOwn(false); b.clear(); };
  /** What adding these files to a target would put in: collections as their photos, without what it cannot take again. */
  const fresh = (t: FilesTarget, list: readonly FileRec[]) => { const into = withPhotos(list, b.photosIn).filter((f) => t.takes.includes(f.type) && (t.again || !t.used(f.id)) && !t.refuse?.(f)); return t.one && into.length > 1 ? [] : into; };
  const add = (t: FilesTarget, list: readonly FileRec[]) => {
    if (disabled) return;
    const into = fresh(t, list);
    const no = into.length ? null : list.map((f) => t.refuse?.(f)).find(Boolean);
    if (into.length) t.add(into.map((f) => f.id));
    else if (no) toast(no, { tone: "info" });
    else if (withPhotos(list, b.photosIn).some((f) => t.used(f.id))) toast(`Already ${isIn(t)}`, { tone: "info" });
  };
  /** A double click or Enter: into a folder or a collection, anything else is added. */
  const enter = (f: FileRec) => { if (kindOf(f.type).holds) go(f.id); else add(mainOf(f), [f]); };
  /** Whether everything a file stands for is in a target already; for one that counts, how often. */
  const usedOf = (t: FilesTarget, f: FileRec) => { if (f.type !== "collection") return t.used(f.id); const kids = b.photosIn(f); return !t.again && kids.length > 0 && kids.every((k) => t.used(k.id)) ? 1 : 0; };
  const usedMark = (t: FilesTarget, f: FileRec) => {
    const n = usedOf(t, f);
    return !n ? null : t.again ? <Badge key={t.id} count title={`${n} × ${isIn(t)}`}>{n}×</Badge> : <span key={t.id} className="st-used" role="img" aria-label={isInUp(t)} title={isInUp(t)}><Icon name="check" size={12} /></span>;
  };
  const b = useBrowser({
    root: placeRoot(projectId), keep, columns: keep, offer, folder: here, about: about.id, ready, visible: columns ?? [], tag, session, onOpen: enter,
    ...(only ? { own: () => content } : {}), parts: (list, rules) => (only || asksFor(rules, about.id) ? byFolder(list) : null),
    mark: (f) => (f.type === "folder" ? null : <>
      {targets.map((t) => usedMark(t, f))}
      {fresh(mainOf(f), [f]).length > 0 && <Button size="sm" variant="quiet" icon="plus" label={mainOf(f).act ? `${mainOf(f).act}: ${labelOf(f)}` : `Add ${labelOf(f)} to ${mainOf(f).where}`} disabled={disabled} data-nodrag onDblClick={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); add(mainOf(f), [f]); }} />}
    </>),
  });
  const group = (f: FileRec) => (b.sel.includes(f.id) ? b.chosen : [f]).filter((x) => x.type !== "folder");
  const menu = (f: FileRec, e: MouseEvent) => {
    if (!b.sel.includes(f.id)) b.selectOnly(f.id);
    const list = group(f), one = list.length === 1 || f.type === "folder";
    contextMenu(e, [
      ...(list.length ? targets.map((t, i) => ({ id: `add-${t.id}`, label: addTo(t), icon: "plus" as const, kbd: i ? undefined : keyFor("panel", "add"), disabled: disabled || !fresh(t, list).length, run: () => add(t, list) })) : []),
      one && kindOf(f.type).holds && { id: "into", label: f.type === "collection" ? "Show its photos" : "Open the folder", icon: "folder-open", run: () => go(f.id) },
      one && !alone && { id: "open", label: f.type === "folder" ? "Open in Files" : "Open in a new window", icon: "external", run: () => openFile(f, map) },
    ]);
  };
  const item = (id: string) => {
    const f = map.get(id)!;
    return { onPointerDown: f.type === "folder" ? undefined : (e: PointerEvent) => dragFiles(e, map, () => group(f)), onContextMenu: (e: MouseEvent) => menu(f, e) };
  };
  const move = (d: 1 | -1) => () => { const i = b.cur ? b.ids.indexOf(b.cur) : d > 0 ? -1 : b.ids.length; if (b.ids.length) b.selectOnly(b.ids[Math.min(b.ids.length - 1, Math.max(0, i + d))]); };
  const keys = keysIn({
    ...bind("panel", {
      search: () => b.search.current?.querySelector("input")?.focus(),
      down: move(1), up: move(-1),
      add: () => { if (b.chosen.length === 1) enter(b.chosen[0]); else if (b.chosen.length) { const list = b.chosen.filter((f) => f.type !== "folder"); add(targets.find((t) => fresh(t, list).length) ?? main, list); } else return false; },
      parent: () => { if (here) go(map.get(here)!.container); },
      all: () => b.setSel(b.ids),
      clear: () => { if (b.sel.length || b.cur) b.clear(); else return false; },
    }),
    // What the window deletes with this key is not what is selected here.
    Delete: () => {},
  });

  const path = store.pathOf(files, here), shown = b.chosen.filter((f) => f.type !== "folder");
  const empty = b.narrowed ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => { b.setQ(""); b.clearFilter(); }}>Show all files</Button>}>{here ? `Searched in “${labelOf(at!)}” and below.` : ""}</EmptyState>
    : <EmptyState icon="folder-open" title={here ? "Nothing in this folder" : "Nothing to add yet"}>{here ? "" : "Photos are imported in Files."}</EmptyState>;
  return (
    // Focusable by a press, so its keys are its own and not the window's.
    <div className="st-filespanel" tabIndex={-1} onKeyDown={keys}>
      <FileBrowser {...b.listing} item={item} empty={empty} tools={<>{b.tools}{ofContent && <Chip icon="filter" selected={only} onToggle={setOwn}>In {here1}</Chip>}</>} views={<>{b.groupMenu}{b.collectionSwitch}{b.viewSwitch()}</>}
        frame={{ kind: "panel", places: tree, onPlaces: setTree, previewSize: size, onPreviewSize: setSize, scroll: session.current!.scroll }}
        places={<Places><Tree nodes={[{ id: "root", label: project, icon: isHome(projectId) ? "home" : "reel", children: b.tree }]} defaultExpanded={["root"]} expanded={["root", ...path.map((f) => f.id)]} selected={here ?? "root"} onSelect={(id) => go(id === "root" ? null : id)} /></Places>}
        path={{ items: [{ id: "root", label: project }, ...path.map((f) => ({ id: f.id, label: labelOf(f) }))], onNavigate: (id) => go(id === "root" ? null : id) }}
        inspector={shown.length ? <Preview key={shown.map((f) => f.id).join()} b={b} shown={shown} wide={tree || !!alone} projectId={projectId} targets={targets} disabled={disabled} alone={alone} fresh={fresh} used={usedOf} add={add} /> : null}
        status={<>{count(b.items.length, "file")}{b.scope}{takes && <> · {takes}</>}{b.sel.length > 1 && <> · <strong>{b.sel.length} selected</strong> <Chip icon="close" onToggle={b.clear}>Clear</Chip></>}</>} />
    </div>
  );
}

/** A picture inside a file, to look at. */
interface Member { key: string; label: string; seen: Seen | null }

/** The pictures a file holds, in order: a collection's photos, a photo or a sketch itself, a shot's picture. A shot shown by a progression is played instead (`playedIn`). */
function membersOf(f: FileRec, map: ReadonlyMap<string, FileRec>, photosIn: (c: FileRec) => FileRec[]): Member[] {
  if (f.type === "collection") return photosIn(f).map((p) => ({ key: p.id, label: labelOf(p), seen: see(p.id, map) }));
  const of = f.type === "shot" ? coverOf(f, map)?.to : f.type === "photo" || f.type === "sketch" || isCompositionType(f.type) ? f.id : null;
  return of ? [{ key: "", label: labelOf(f), seen: see(of, map) }] : [];
}
/** The progression a shot is shown by. */
const playedIn = (f: FileRec | null, map: ReadonlyMap<string, FileRec>): FileRec | null => { const c = f?.type === "shot" ? coverOf(f, map) : null; return c?.type === "progression" ? map.get(c.to) ?? null : null; };

/** What is selected, below the list: the picture, what it is called, a few facts, what one does with it, its properties. */
function Preview({ b, shown, wide, projectId, targets, disabled, alone, fresh, used, add }: {
  b: Browser; shown: FileRec[]; wide: boolean; projectId: string; targets: readonly FilesTarget[]; disabled?: boolean; alone?: boolean;
  fresh: (t: FilesTarget, list: readonly FileRec[]) => FileRec[]; used: (t: FilesTarget, f: FileRec) => number; add: (t: FilesTarget, list: readonly FileRec[]) => void;
}) {
  const { map, all } = b, one = shown.length === 1 ? shown[0] : null, coll = one?.type === "collection" ? one : null;
  const members = useMemo(() => (one ? membersOf(one, map, b.photosIn) : []), [one, map]);
  // One picture of several, picked in the strip. A collection starts as itself, any other file with its first picture.
  const [key, setKey] = useState<string | null>(null);
  const picked = members.find((m) => m.key === key) ?? null, large = picked ?? (coll ? null : members[0] ?? null);
  /** The file that is looked at: the photo picked out of a collection, else what is selected. */
  const look = coll && picked ? map.get(picked.key)! : one;
  const plays = playedIn(one, map), world = useMemo(() => worldOf(all, map), [all, map]);
  const acts = look ? [look] : shown;
  const pile = large ? [] : withPhotos(shown, b.photosIn), into = editTargets(shown, b.photosIn);
  const drag = (e: PointerEvent) => dragFiles(e, map, () => acts);
  const facts: [string, string][] = !look ? [] : [
    ["Type", kindOf(look.type).label],
    ...(look.type === "collection" ? [["Holds", b.facts(look)] as [string, string]] : []),
    ...(look.photo ? [["Taken", new Date(look.photo.taken_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })], ["Size", `${look.photo.width} × ${look.photo.height}`]] as [string, string][] : [["Changed", new Date(look.updated_at ?? look.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })] as [string, string]]),
    ["In", b.where(look)],
  ];
  const button = (t: FilesTarget, i: number) => {
    const n = fresh(t, acts).length;
    return n > 0 && <Button key={t.id} size="sm" variant={i ? "secondary" : "primary"} icon="plus" disabled={disabled} onClick={() => add(t, acts)}>{t.act || (look && look.type !== "collection") ? addTo(t) : `Add ${count(n, coll ? "photo" : "file")} to ${t.where}`}</Button>;
  };
  return (
    <section className={cx("st-pick", wide && "st-pick--wide")} aria-label="Selected">
      <div className="st-pick__look">
        <div className="st-pick__art" onPointerDown={disabled ? undefined : drag}>
          {plays ? <span data-nodrag className="st-pick__play"><Player key={plays.id} body={tracksOf(plays.body)} world={world} name={labelOf(plays)} /></span> : large ? (large.seen ? <span className="sh-box"><Pic seen={large.seen} /></span> : <EmptyState icon={kindOf(one!.type).glyph} title="No picture yet" />)
            : pile.length ? <span className="st-pick__pile" style={{ "--n": Math.min(pile.length, 4) }}>{pile.slice(0, 4).map((p) => <span key={p.id}>{b.art.card(p).art}</span>)}{pile.length > 4 && <b>+{pile.length - 4}</b>}</span>
            : one && b.art.icon(one, 64)}
        </div>
        {members.length > 1 && (
          <div className="st-pick__strip" role="listbox" aria-label={`Pictures of ${labelOf(one!)}`}>
            {members.map((m) => (
              <button type="button" key={m.key} role="option" aria-selected={m === large} title={m.label} className={cx(m === large && "is-on")} onClick={() => setKey(m === picked ? null : m.key)}>
                <span className="sh-box">{m.seen && <Pic seen={m.seen} lazy />}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="st-pick__about">
        <div className="st-pick__text">
          <strong title={look ? labelOf(look) : undefined}>{look ? labelOf(look) : `${count(shown.length, "file")} selected`}</strong>
          {look && ownNameOf(look) && <span className="st-note">{ownNameOf(look)}</span>}
          {picked && !coll && <span className="st-note">{picked.label}</span>}
          {look && targets.map((t) => { const n = used(t, look); return n > 0 && <Badge key={t.id} tone={t.again ? undefined : "success"} icon="check">{t.again ? `${n} × ${isIn(t)}` : isInUp(t)}</Badge>; })}
        </div>
        <div className="st-pick__acts">{targets.map(button)}{look && !alone && <Button size="sm" variant="quiet" icon="external" title="Open in a new window" onClick={() => openFile(look, map)}>Open</Button>}</div>
        {facts.length > 0 && <dl className="st-pick__facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd title={v}>{v}</dd></div>)}</dl>}
        {into.collections.length > 0 && !picked && <p className="st-note">{targetsLine(into)}</p>}
        <PropertyList><PropertySections projectId={projectId} targets={coll && picked ? acts : shown} defs={b.defs} files={all} /></PropertyList>
      </div>
    </section>
  );
}
