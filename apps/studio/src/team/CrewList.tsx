// The crew list as a document (docs/features/team.md, "The crew list"): its options beside the pages as they print. The pages
// are worked out here from the heights of the rows, so what one sees is what comes out, and printed from a page of their own.
import { Button, Checkbox, Dialog, FormField, Segmented, SettingsGroup, TextInput } from "@openclapper/design";
import { CREW_COLUMNS, crewListOf, crewListOptions, crewPages, localDate, MAX_CREW_TITLE, showDate, type CrewColumn, type CrewListOptions, type CrewPage, type CrewRow, type CrewSection, type CrewTable } from "@openclapper/model";
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { FileRec } from "../api";
import * as store from "../files";
import { openDialog, toastError } from "../hosts";
import { thumbOf } from "../photoParts";
import { placeRoot } from "../place";
import { useProjects } from "../projects";
import { readerOf, starterOf, teamIn } from "../props";
import { Face, many } from "./parts";

export const printCrewList = (projectId: string) => openDialog((close) => <CrewListDialog projectId={projectId} close={close} />);

type Row = CrewRow<FileRec>; type Table = CrewTable<FileRec>; type Section = CrewSection<FileRec>;
/** How wide each column is, as shares of the page. */
const SHARE: Record<string, number> = { position: 3, role: 2.6, name: 3.1, phone: 2.9, email: 3.4, agency: 2.8 };

/** Prints elements as pages of their own: in a frame with the Studio's styles, gone once the print dialog is closed. */
async function print(sheets: readonly Element[], paper: CrewListOptions["paper"], title: string) {
  const page = sheets[0].ownerDocument, frame = page.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  page.body.append(frame);
  const doc = frame.contentDocument!, view = frame.contentWindow!;
  // The name a PDF is saved under.
  doc.title = title;
  doc.documentElement.dataset.theme = "light";
  const styles = [...page.querySelectorAll('style, link[rel="stylesheet"]')].map((x) => doc.importNode(x, true));
  const loaded = styles.filter((x) => x.nodeName === "LINK").map((x) => new Promise((done) => { x.addEventListener("load", done); x.addEventListener("error", done); }));
  const own = doc.createElement("style");
  own.textContent = `@page { size: ${paper === "a4" ? "A4" : "letter"}; margin: 0 } html, body { height: auto; margin: 0; overflow: visible; background: #fff } .cl-sheet { border: 0; box-shadow: none; break-after: page } .cl-sheet:last-child { break-after: auto }`;
  doc.head.append(...styles, own);
  doc.body.append(...sheets.map((x) => doc.importNode(x, true)));
  await Promise.all([...loaded, ...[...doc.images].map((i) => i.decode().catch(() => {}))]);
  await doc.fonts.ready;
  const gone = () => frame.remove();
  view.addEventListener("afterprint", () => setTimeout(gone, 0));
  view.print();
}

/** One page, always paper: white in both themes. */
function Sheet({ o, project, page, of, children }: { o: CrewListOptions; project: string; page: number; of: number; children?: ComponentChildren }) {
  return (
    <article className={`cl-sheet cl-sheet--${o.paper}`} data-theme="light">
      <header><span><strong>{project}</strong><br />{o.title}</span><span>As of {showDate(localDate())}</span></header>
      <div className="cl-sheet__body">{children}</div>
      <footer><span>Confidential: for the team of this production only.</span><span>Page {page} of {of}</span></footer>
    </article>
  );
}
function TableOf({ t, portraits, files, map }: { t: Table; portraits: boolean; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec> }) {
  const all = t.columns.reduce((n, c) => n + SHARE[c.key], 0);
  const cell = (r: Row, key: string) => (key === "name" && portraits ? <span className="cl-name">{thumbOf(r.person, files, map) ? <Face f={r.person} files={files} map={map} size="sm" /> : <i />}{r.cells.name[0]}</span> : r.cells[key].map((x, i) => <div key={i}>{x}</div>));
  return (
    <table className="cl-table">
      <colgroup>{t.columns.map((c) => <col key={c.key} style={{ width: `${(SHARE[c.key] / all) * 100}%` }} />)}</colgroup>
      <thead data-h={t.id}><tr>{t.columns.map((c) => <th key={c.key} className={portraits && c.key === "name" ? "cl-faced" : undefined}>{c.label}</th>)}</tr></thead>
      {t.sections.map((s) => (
        <tbody key={s.id}>
          {s.label && <tr className="cl-section" data-h={`${t.id}:${s.id}`}><th colSpan={t.columns.length}>{s.label}</th></tr>}
          {s.rows.map((r) => <tr key={r.person.id} data-h={`${t.id}:${s.id}:${r.person.id}`}>{t.columns.map((c) => <td key={c.key}>{cell(r, c.key)}</td>)}</tr>)}
        </tbody>
      ))}
    </table>
  );
}

function CrewListDialog({ projectId, close }: { projectId: string; close: () => void }) {
  const { files: stored } = store.useRoot(placeRoot(projectId)), files = stored ?? [], map = useMemo(() => store.byId(files), [stored]);
  const project = useProjects().list?.find((p) => p.id === projectId), settings = files.find((f) => f.type === "settings" && f.body?.page === "general");
  // What is changed here shows at once; for whoever may change the project it is kept there.
  const [now, setNow] = useState<Partial<CrewListOptions>>({}), o = useMemo(() => ({ ...crewListOptions(settings?.body?.crewList), ...now }), [settings?.body, now]);
  const set = (change: Partial<CrewListOptions>) => {
    const next = { ...o, ...change };
    setNow(next);
    if (settings && project?.role !== "viewer") void store.saveBody(settings, { page: "general", crewList: next }).catch(toastError);
  };
  const groups = starterOf(files, "group")?.def.options ?? [], flip = <T,>(all: readonly T[], list: readonly T[], x: T) => all.filter((y) => (y === x ? !list.includes(y) : list.includes(y)));
  const list = useMemo(() => crewListOf(teamIn(files), readerOf(files), o), [stored, o]);

  // ---- The pages: everything is laid out once out of sight, and broken by the heights it has there.
  const measure = useRef<HTMLDivElement>(null), sheets = useRef<HTMLDivElement>(null), [pages, setPages] = useState<CrewPage<FileRec>[]>([]), [fonts, setFonts] = useState(0);
  useLayoutEffect(() => {
    const el = measure.current!, rooms = el.querySelector<HTMLElement>(".cl-sheet__body")!.clientHeight, heights = new Map([...el.querySelectorAll<HTMLElement>("[data-h]")].map((x) => [x.dataset.h!, x.getBoundingClientRect().height]));
    setPages(crewPages(list.tables, rooms, (t: Table, s?: Section, r?: Row) => heights.get([t.id, s?.id, r?.person.id].filter((x) => x !== undefined).join(":")) ?? 0));
  }, [list, o.paper, o.portraits, fonts]);
  useLayoutEffect(() => { let on = true; void measure.current!.ownerDocument.fonts.ready.then(() => { if (on) setFonts((n) => n + 1); }); return () => { on = false; }; }, []);
  const name = project?.name ?? "", shown = { portraits: o.portraits, files, map };
  return (
    <Dialog fixed className="cl-dialog" title="Print the crew list" onClose={close}
      footer={<><span className="st-note cl-says">{pages.length === 1 ? "1 page" : `${pages.length} pages`}{project?.role === "viewer" ? "" : ". These choices are kept for the project."}</span><Button onClick={close}>Close</Button><Button variant="primary" icon="printer" disabled={!pages.length} onClick={() => void print([...sheets.current!.children], o.paper, `${name}, ${o.title}`).catch(toastError)}>Print or save as PDF…</Button></>}>
      <div className="cl">
        <div className="cl-options">
          <SettingsGroup title="Who">
            {groups.map((g) => <Checkbox key={g.id} checked={o.groups.includes(g.id)} onChange={() => set({ groups: flip(groups.map((x) => x.id), o.groups, g.id) })}>{g.id === "crew" ? "Crew, by department" : g.id === "cast" ? "Cast, with the roles" : many(g.label)}</Checkbox>)}
            {!groups.length && <p className="st-note">People need the property Group to be listed. Team adds it.</p>}
            {list.ungrouped > 0 && groups.length > 0 && <p className="st-note">{list.ungrouped === 1 ? "1 person is" : `${list.ungrouped} people are`} in no group and not on the list.</p>}
          </SettingsGroup>
          <SettingsGroup title="Columns">
            {(Object.keys(CREW_COLUMNS) as CrewColumn[]).map((c) => <Checkbox key={c} checked={o.columns.includes(c)} onChange={() => set({ columns: flip(Object.keys(CREW_COLUMNS) as CrewColumn[], o.columns, c) })}>{c === "agency" ? "Agency of the cast" : CREW_COLUMNS[c]}</Checkbox>)}
            <Checkbox checked={o.portraits} onChange={(portraits) => set({ portraits })}>Portraits</Checkbox>
          </SettingsGroup>
          <SettingsGroup title="Page">
            <FormField label="Title"><TextInput size="sm" value={o.title} required maxLength={MAX_CREW_TITLE} onCommit={(title) => set({ title })} /></FormField>
            <FormField label="Paper"><span><Segmented label="Paper" value={o.paper} onChange={(p) => set({ paper: p as CrewListOptions["paper"] })} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }]} /></span></FormField>
            <FormField label="Crew in order"><span><Segmented label="Crew in order" value={o.order} onChange={(x) => set({ order: x as CrewListOptions["order"] })} options={[{ value: "department", label: "By department" }, { value: "name", label: "By name" }]} /></span></FormField>
          </SettingsGroup>
        </div>
        <div className="cl-pages">
          <div ref={sheets} className="cl-stack">{pages.map((p, i) => <Sheet key={i} o={o} project={name} page={i + 1} of={pages.length}>{p.map((t) => <TableOf key={t.id} t={t} {...shown} />)}</Sheet>)}</div>
          {!pages.length && <p className="st-note">Nobody to list: choose a group, or give people one.</p>}
          <div ref={measure} className="cl-measure" aria-hidden="true"><Sheet o={o} project={name} page={1} of={1} /><div className={`cl-sheet cl-sheet--${o.paper} is-open`} data-theme="light">{list.tables.map((t) => <TableOf key={t.id} t={t} {...shown} />)}</div></div>
        </div>
      </div>
    </Dialog>
  );
}
