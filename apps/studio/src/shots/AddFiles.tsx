// Picking files of the project for a content list or a progression (docs/features/shots.md). A collection is never
// referenced: it opens, and the photos chosen from it are added one by one. For a progression only pictures are
// offered, and a canvas with frames is added whole or through one of its frames. A list, or cards (#560) where photos
// are big enough to tell apart: a collection's card opens to its photos, a canvas's frames open from its card.
import { useState } from "preact/hooks";
import { Button, Checkbox, Dialog, EmptyState, FileCard, FileGrid, Highlight, Icon, SearchInput, Segmented, cx } from "@openclapper/design";
import { matchesSearch, type CanvasBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { photosOf, tintOf } from "../collections";
import { useFileArt } from "../fileArt";
import { kindOf } from "../fileKinds";
import { OwnName } from "../labels";
import { usePrefs } from "../prefs";
import { labelOf, namesOf, ownNameOf } from "../props";
import type { PicCtx, PicRef } from "./picture";

const key = (r: PicRef) => `${r.to}|${r.frame ?? ""}`;
/** What is never offered: the project's settings, and what only exists for another file. */
const HIDDEN = new Set(["property", "naming", "preferences", "shortcut", "folder", "filter", "preset"]);
type View = "list" | "cards";
/** The view last used, in this browser. */
const VIEW_KEY = "shots.addFiles.view";
const viewOf = (): View => { try { return localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "list"; } catch { return "list"; } };

export function AddFiles({ title, pictures, files, ctx, self, onAdd, onClose }: { title: string; pictures: boolean; files: readonly FileRec[]; ctx: PicCtx; self: string; onAdd: (refs: PicRef[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [open, setOpen] = useState<string[]>([]);
  const [chosen, setChosen] = useState<PicRef[]>([]);
  const [view, setViewState] = useState<View>(viewOf);
  const setView = (v: View) => { setViewState(v); setInside(null); try { localStorage.setItem(VIEW_KEY, v); } catch { /* not kept */ } };
  // Cards: the collection or canvas opened to its photos or frames, or null for the top.
  const [inside, setInside] = useState<string | null>(null);
  const prefs = usePrefs();
  const art = useFileArt(files, ctx.files);
  const at = (id: string) => ctx.files.get(id)!;
  const offered = (t: string) => (pictures ? t === "photo" || t === "canvas" || t === "collection" : !HIDDEN.has(t));
  const inColl = (f: FileRec) => !!f.container && ctx.files.get(f.container)?.type === "collection";
  const want = (f: FileRec) => !f.deleted_at && !f.internal_of && !f.fixed && f.id !== self && offered(f.type) && !inColl(f)
    && (kind === "all" || f.type === kind || (kind === "photo" && f.type === "collection")) && matchesSearch(q, namesOf(f));
  const top = files.filter(want).sort((a, b) => kindOf(a.type).label.localeCompare(kindOf(b.type).label) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const has = (r: PicRef) => chosen.some((c) => key(c) === key(r));
  const toggle = (rs: PicRef[]) => setChosen(rs.every(has) ? chosen.filter((c) => !rs.some((r) => key(r) === key(c))) : [...chosen, ...rs.filter((r) => !has(r))]);
  const twist = (id: string) => setOpen(open.includes(id) ? open.filter((x) => x !== id) : [...open, id]);
  const row = (r: PicRef, label: string, meta: string, depth = 0, frames = 0) => (
    <li key={key(r)} className={cx("sh-pickrow", has(r) && "is-on")} style={{ paddingLeft: 8 + depth * 28 }} onClick={() => toggle([r])}>
      <Checkbox checked={has(r)} onChange={() => toggle([r])} aria-label={`Choose ${label}`} />
      {art.icon(at(r.to), 24, r.frame)}
      <span className="sh-pickrow__name"><Highlight text={label} query={q} /><small><OwnName f={at(r.to)} query={q} sep=" · " />{meta}</small></span>
      {frames > 0 && <Button size="sm" variant="quiet" iconAfter={open.includes(r.to) ? "chevron-up" : "chevron-down"} onClick={(e) => { e.stopPropagation(); twist(r.to); }}>{frames} frames</Button>}
    </li>
  );
  /** One card that is chosen or not by a click; `more` opens what it holds (a canvas's frames). */
  const pickCard = (r: PicRef, label: string, meta: string, more?: { n: number; what: string }) => { const drawn = art.card(at(r.to), r.frame); return (
    <FileCard key={key(r)} name={label} own={ownNameOf(at(r.to))} query={q} meta={meta} {...drawn} selected={has(r)} title={`Click to ${has(r) ? "leave out" : "choose"} ${label}`} onClick={() => toggle([r])}
      badge={<>{drawn.badge}<span className="sh-cardpick"><Checkbox checked={has(r)} onChange={() => toggle([r])} aria-label={`Choose ${label}`} />{more && <Button size="sm" variant="quiet" iconAfter="chevron-right" onClick={(e) => { e.stopPropagation(); setInside(r.to); }}>{more.n} {more.what}</Button>}</span></>} />
  ); };
  const cards = () => {
    const holder = inside ? ctx.files.get(inside) : undefined;
    if (holder) {
      // Inside a collection (its photos) or a canvas (the whole, then each frame).
      const refs: { r: PicRef; label: string; meta: string }[] = holder.type === "collection"
        ? photosOf(holder, files).map((c) => ({ r: { to: c.id }, label: labelOf(c), meta: "Photo" }))
        : [{ r: { to: holder.id }, label: labelOf(holder), meta: "Canvas · as a whole" }, ...((holder.body as unknown as CanvasBody | undefined)?.frames ?? []).map((fr) => ({ r: { to: holder.id, frame: fr.id }, label: `${labelOf(holder)} · ${fr.name}`, meta: "One frame of the canvas" }))];
      const all = refs.map((x) => x.r);
      return (
        <div className="sh-pickcards">
          <div className="sh-bar"><Button size="sm" variant="quiet" icon="arrow-left" onClick={() => setInside(null)}>All files</Button><strong>{labelOf(holder)}</strong><span style={{ flex: 1 }} />{holder.type === "collection" && <Button size="sm" variant="quiet" disabled={!all.length} onClick={() => toggle(all)}>{all.length && all.every(has) ? "None" : "All of them"}</Button>}</div>
          {refs.length ? <FileGrid className="sh-cardgrid">{refs.map((x) => pickCard(x.r, x.label, x.meta))}</FileGrid> : <EmptyState icon="image" title="Nothing in here" />}
        </div>
      );
    }
    return (
      <div className="sh-pickcards"><FileGrid className="sh-cardgrid">
        {top.map((f) => {
          if (f.type === "collection") {
            const kids = photosOf(f, files), n = kids.filter((c) => has({ to: c.id })).length;
            return <FileCard key={f.id} name={labelOf(f)} own={ownNameOf(f)} query={q} meta={`${kids.length} photos${n ? ` · ${n} selected` : ""}`} {...art.card(f)} selected={n > 0}
              tint={tintOf(f)} mark={prefs.collectionMark}
              title="Click to open it and select its photos" onClick={() => setInside(f.id)} />;
          }
          const frames = pictures && f.type === "canvas" ? ((f.body as unknown as CanvasBody | undefined)?.frames ?? []) : [];
          return pickCard({ to: f.id }, labelOf(f), frames.length ? "Canvas · as a whole" : kindOf(f.type).label, frames.length ? { n: frames.length, what: frames.length === 1 ? "frame" : "frames" } : undefined);
        })}
      </FileGrid></div>
    );
  };
  return (
    <Dialog fixed className="sh-pick" title={title} onClose={onClose}
      footer={<><span className="sh-hint">{pictures ? "Pictures only: photos, canvases, or one frame of a canvas." : "Any file of the project. Nothing is copied."}</span><span style={{ flex: 1 }} /><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!chosen.length} onClick={() => onAdd(chosen)}>Add {chosen.length || ""}</Button></>}>
      <div className="sh-bar"><SearchInput size="sm" value={q} onChange={(v) => { setQ(v); setInside(null); }} placeholder="Name" style={{ width: 200 }} /><span style={{ flex: 1 }} /><Segmented label="Type" value={kind} onChange={(v) => { setKind(v); setInside(null); }} options={[{ value: "all", label: "All" }, { value: "photo", label: "Photos" }, { value: "canvas", label: "Canvases" }]} /><Segmented label="View" value={view} onChange={(v) => setView(v as View)} options={[{ value: "list", label: "List" }, { value: "cards", label: "Cards" }]} /></div>
      {!top.length ? <EmptyState icon="search" title="Nothing matches" /> : view === "cards" ? cards() : (
        <ul className="sh-picklist">
          {top.flatMap((f) => {
            if (f.type === "collection") {
              const kids = photosOf(f, files), refs = kids.map((c) => ({ to: c.id })), on = open.includes(f.id), n = refs.filter(has).length;
              return [
                <li key={f.id} className="sh-pickrow sh-pickrow--coll" onClick={() => twist(f.id)}>
                  <Icon name={on ? "chevron-down" : "chevron-right"} size={12} />{art.icon(f, 24)}
                  <span className="sh-pickrow__name"><Highlight text={labelOf(f)} query={q} /><small><OwnName f={f} query={q} sep=" · " />Collection · {kids.length} photos{n > 0 && ` · ${n} selected`}</small></span>
                  <Button size="sm" variant="quiet" disabled={!refs.length} onClick={(e) => { e.stopPropagation(); toggle(refs); }}>{refs.length && refs.every(has) ? "None" : "All of them"}</Button>
                </li>,
                ...(on ? kids.map((c) => row({ to: c.id }, labelOf(c), "Photo", 1)) : []),
              ];
            }
            const frames = pictures && f.type === "canvas" ? ((f.body as unknown as CanvasBody | undefined)?.frames ?? []) : [];
            return [row({ to: f.id }, labelOf(f), frames.length ? "Canvas · as a whole" : kindOf(f.type).label, 0, frames.length), ...(open.includes(f.id) ? frames.map((fr) => row({ to: f.id, frame: fr.id }, `${labelOf(f)} · ${fr.name}`, "One frame of the canvas", 1)) : [])];
          })}
        </ul>
      )}
    </Dialog>
  );
}
