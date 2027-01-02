// Row 2 of the board: the threads on a file (#744). Several per file, each a comment with replies, open or resolved,
// in one list per file: a dock panel "Threads" that any app window shows for its file. The panel works: open a
// thread, reply, resolve, reopen, start one, search. Nothing is saved.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { AppFrame, Badge, Button, EmptyState, FileBrowser, FileCard, FileGrid, Highlight, Icon, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, cx, typeColor, typeGlyph, type CommandMenu, type DockLayout } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { ME, THINGS, TYPE_NAMES, account, first, picture, thing, type Thing } from "./data";
import { AT, Face, FileArt, Later, Over, THREADS, Win } from "./kit";
import { Message, NewMark, messageMenu, type Msg } from "./Message";
import { FileRef, Mention, RichField, Ticks } from "./Rich";

export interface Thread {
  id: string; first: Msg; replies: Msg[];
  /** The first comment as plain words: what the list shows of it, and what a search looks at. */
  text: string;
  resolved?: { by: string; at: string };
  /** Comments one has not read. */
  unread?: number;
  mention?: boolean;
  /** Phase 10 (#776): the spot in the file it is anchored to, by the number of its pin. */
  spot?: number;
}
const c = (id: string, by: string, at: string, body: ComponentChildren, more: Partial<Msg> = {}): Msg => ({ id, by, at, body, ...more });

/** The threads on shot 12A. */
export const SHOT_THREADS: Thread[] = [
  { id: "t1", unread: 2, mention: true, text: "Can we move this to the blue hour? Ida Marek the lamp in Pier, lamp burns out otherwise.",
    first: c("t1a", "jonas", "30 Dec, 18:02", <p>Can we move this to the blue hour? <Mention id="ida" /> the lamp in <FileRef id="lamp" /> burns out otherwise.</p>, { mention: true }),
    replies: [c("t1b", "lena", "30 Dec, 18:40", <p>The harbour closes the pier at 22:00, so the blue hour works for them.</p>, { reactions: [["👍", ["jonas", "tom"]]] }),
      c("t1c", "tom", "Today, 14:02", <p>Then 12B goes first. I changed <FileRef id="day2" />.</p>)] },
  { id: "t2", text: "Two 18K on the crane side, or one with a frame? See Lighting plan, pier",
    first: c("t2a", "priya", "Yesterday, 09:14", <p>Two 18K on the crane side, or one with a frame? See <FileRef id="plan" />.</p>),
    replies: [c("t2b", "jonas", "Yesterday, 10:30", <><p>One with a frame. For it we need:</p><Ticks items={[{ text: "A 12 × 12 frame", by: "priya", at: "yesterday, 11:02" }, { text: "Two more sandbags per stand" }, { text: "The crane's key from the harbour office" }]} /></>)] },
  { id: "t3", text: "Permit: the harbour office wants the plates of every vehicle.",
    first: c("t3a", "anna", "29 Dec, 11:20", <p><b>Permit:</b> the harbour office wants the plates of every vehicle.</p>, { edited: true }), replies: [] },
  { id: "t4", resolved: { by: "ida", at: "28 Dec" }, text: "Is the ferry in the shot, or do we wait until it has left?",
    first: c("t4a", "tom", "27 Dec, 16:45", <p>Is the ferry in the shot, or do we wait until it has left?</p>),
    replies: [c("t4b", "ida", "27 Dec, 17:10", <p>In the shot. It leaves at 17:40, see <FileRef id="dusk" />.</p>), c("t4c", "tom", "27 Dec, 17:12", <p>Good, then the call is 16:30.</p>)] },
  { id: "t5", resolved: { by: "lena", at: "22 Dec" }, text: "Parking for the trucks is behind the customs shed.",
    first: c("t5a", "lena", "22 Dec, 08:30", <p>Parking for the trucks is behind the customs shed.</p>), replies: [] },
];
const WHO = ["jonas", "lena", "tom", "anna", "priya", "mira"];
const SAID = ["Where does the dolly track end?", "The lamp post is in frame at 24 mm.", "Do we need the rain machine here?", "Sound asks for the generator to stand further off.", "Costume: the coat is not dry by then.", "Can the ferry wait five minutes?", "Is the second camera on the crane?", "The tide is low at 21:10."];
/** A file with many threads. */
export const MANY: Thread[] = [...SHOT_THREADS.slice(0, 3), ...Array.from({ length: 21 }, (_, i): Thread => ({
  id: `m${i}`, text: SAID[i % SAID.length], unread: i === 2 ? 1 : undefined, resolved: i % 4 === 3 ? { by: WHO[(i + 1) % WHO.length], at: `${20 - (i % 9)} Dec` } : undefined,
  first: c(`m${i}a`, WHO[i % WHO.length], `${28 - (i % 12)} Dec, ${String(9 + (i % 9)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`, <p>{SAID[i % SAID.length]}</p>),
  replies: Array.from({ length: i % 3 }, (_, j) => c(`m${i}r${j}`, WHO[(i + j + 2) % WHO.length], `${28 - (i % 12)} Dec`, <p>Noted.</p>)),
}))];
/** The sketch's comments of today as the same threads, each with its spot (phase 10). */
export const SKETCH_THREADS: Thread[] = [
  { id: "k1", spot: 1, unread: 1, text: "This 18K blocks the crane's way.", first: c("k1a", "jonas", "30 Dec, 12:10", <p>This 18K blocks the crane's way.</p>), replies: [c("k1b", "priya", "30 Dec, 12:31", <p>Moved it two metres to the shed.</p>)] },
  { id: "k2", spot: 2, text: "Cable run across the pier: needs a ramp.", first: c("k2a", "tom", "30 Dec, 12:40", <p>Cable run across the pier: needs a ramp.</p>), replies: [] },
  { id: "k0", text: "Can you draw the night version as a second sketch?", first: c("k0a", "ida", "29 Dec, 19:05", <p>Can you draw the night version as a second sketch?</p>), replies: [c("k0b", "jonas", "29 Dec, 19:40", <p>Tomorrow.</p>)] },
  { id: "k3", spot: 3, resolved: { by: "jonas", at: "29 Dec" }, text: "Camera B here?", first: c("k3a", "mira", "28 Dec, 10:00", <p>Camera B here?</p>), replies: [] },
];

const replies = (n: number) => (n === 1 ? "1 reply" : `${n} replies`);
/** The numbered pin of a thread that is anchored to a spot. */
export const Pin = ({ n, resolved }: { n: number; resolved?: boolean }) => <span className={cx("tk-pin", resolved && "is-resolved")}>{n}</span>;

export interface PanelProps {
  of: Thing; threads: Thread[];
  /** The thread that is open. */
  open?: string | null;
  tab?: "open" | "resolved";
  /** The field of a new thread is open. */
  starting?: boolean;
  q?: string;
  /** The menu of a comment is open: its id. */
  menu?: string;
  /** The question before a comment is deleted. */
  asks?: boolean;
  /** Who looks: somebody who only reads the file still comments. */
  me?: string;
}
/** The Threads panel of a file. */
export function ThreadsPanel({ of: file, threads: given, open: open0 = null, tab: tab0 = "open", starting: starting0, q: q0 = "", menu, asks, me = ME }: PanelProps) {
  const [threads, setThreads] = useState(given), [open, setOpen] = useState(open0), [tab, setTab] = useState<string>(tab0), [starting, setStarting] = useState(!!starting0), [q, setQ] = useState(q0), [mine, setMine] = useState(false);
  const what = TYPE_NAMES[file.type].toLowerCase();
  const count = (r: boolean) => threads.filter((t) => !!t.resolved === r).length;
  const shown = threads.filter((t) => !!t.resolved === (tab === "resolved") && (!mine || t.mention) && matchesSearch(q, [t.text, account(t.first.by).name]));
  const change = (id: string, f: (t: Thread) => Thread) => setThreads((l) => l.map((t) => (t.id === id ? f(t) : t)));
  const start = (html: string) => { const id = `n${threads.length}`; setThreads((l) => [{ id, text: "A new thread", first: { id: `${id}a`, by: me, at: "Just now", html }, replies: [] }, ...l]); setStarting(false); setTab("open"); setOpen(id); };
  if (!threads.length && !starting) return (
    <div className="tk-threads"><EmptyState icon={THREADS} title={`No threads on this ${what} yet`} action={<Button variant="primary" icon="plus" onClick={() => setStarting(true)}>New thread</Button>}>What there is to say about this {what}: each thread a comment with its replies.</EmptyState></div>
  );
  return (
    <div className="tk-threads">
      <div className="tk-threads__head">
        <Segmented label="Threads" value={tab} onChange={setTab} options={[{ value: "open", label: `Open ${count(false)}` }, { value: "resolved", label: `Resolved ${count(true)}` }]} />
        <Button size="sm" variant="quiet" icon={AT} selected={mine} label="Only those that mention you" title="Only those that mention you" onClick={() => setMine(!mine)} />
        <span className="tk-room" />
        <Button size="sm" variant="primary" icon="plus" onClick={() => setStarting(true)}>New thread</Button>
      </div>
      {threads.length > 8 && <SearchInput size="sm" value={q} onChange={setQ} placeholder="Search the threads" />}
      {starting && <div className="tk-threads__new"><RichField placeholder={`Start a thread on this ${what}`} sendLabel="Start" onSend={start} focus={!starting0} /><Button size="sm" variant="quiet" onClick={() => setStarting(false)}>Cancel</Button></div>}
      <div className="tk-threads__list">
        {!shown.length && <p className="tk-threads__none">{q ? "No thread found" : mine ? "No thread mentions you" : tab === "open" ? "No open thread" : "No resolved thread"}</p>}
        {shown.map((t) => {
          const a = account(t.first.by), last = t.replies[t.replies.length - 1];
          if (open !== t.id) return (
            <button key={t.id} type="button" className={cx("tk-thread", t.unread && "is-unread", t.resolved && "is-resolved")} onClick={() => { setOpen(t.id); change(t.id, (x) => ({ ...x, unread: undefined })); }}>
              <span className="tk-thread__head">{t.spot && <Pin n={t.spot} resolved={!!t.resolved} />}<Face id={t.first.by} size="sm" /><strong>{a.name}</strong><span className="tk-quiet tk-num">{t.first.at}</span><span className="tk-room" />
                {t.mention && <Badge tone="accent" icon={AT}>You</Badge>}{t.unread && <span className="tk-dot" aria-label={`${t.unread} not read`} />}</span>
              <span className="tk-thread__text"><Highlight text={t.text} query={q} /></span>
              <span className="tk-thread__foot">{t.resolved ? <><Icon name="check" size={12} />Resolved by {first(t.resolved.by)} · {t.resolved.at}</> : t.replies.length ? <>{replies(t.replies.length)} · {first(last.by)}, {last.at}</> : "No reply yet"}{t.unread && !t.resolved && <strong> · {t.unread} new</strong>}</span>
            </button>
          );
          const unreadFrom = t.unread ? t.replies.length - t.unread : -1;
          return (
            <div key={t.id} className={cx("tk-thread is-open", t.resolved && "is-resolved")}>
              <div className="tk-thread__bar">
                {t.spot && <Pin n={t.spot} resolved={!!t.resolved} />}
                <Button size="sm" variant="quiet" icon="chevron-up" onClick={() => setOpen(null)}>{t.spot ? "On the sketch" : `About the ${what}`}</Button>
                <span className="tk-room" />
                {t.resolved ? <Button size="sm" icon="undo" onClick={() => change(t.id, (x) => ({ ...x, resolved: undefined }))}>Reopen</Button>
                  : <Button size="sm" icon="check" onClick={() => { change(t.id, (x) => ({ ...x, resolved: { by: me, at: "today" } })); setOpen(null); }}>Resolve</Button>}
              </div>
              {t.resolved && <p className="tk-thread__done"><Icon name="check" size={12} />Resolved by {account(t.resolved.by).name} · {t.resolved.at}</p>}
              <Message m={{ ...t.first, menu: menu === t.first.id }} thread />
              {t.replies.map((r, i) => <div key={r.id}>{i === unreadFrom && <NewMark />}<Message m={{ ...r, menu: menu === r.id }} thread /></div>)}
              {!t.resolved && <RichField placeholder="Reply" bar="none" onSend={(html) => change(t.id, (x) => ({ ...x, replies: [...x.replies, { id: `${x.id}r${x.replies.length}`, by: me, at: "Just now", html }] }))} />}
              {asks && <div className="tk-ask" role="alertdialog" aria-label="Delete this comment?"><strong>Delete this comment?</strong><p>Its replies stay, under “This message was deleted.”</p><div><Button size="sm">Cancel</Button><Button size="sm" variant="danger" icon="trash">Delete</Button></div></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
/** The panel alone, as it stands in a dock. */
export const panel = (p: PanelProps) => function Panel() { return <div className="tk-panel"><ThreadsPanel {...p} /></div>; };

const PANELS: DockLayout = { right: { tabs: ["info", "threads"] } };
const MENUS: CommandMenu[] = [
  { id: "file", label: "File", entries: [{ id: "rename", label: "Rename", icon: "edit" }, { id: "link", label: "Copy link", icon: "link" }] },
  { id: "edit", label: "Edit", entries: [{ id: "add", label: "Add photos…", icon: "plus", button: { text: "Add photos" } }] },
  { id: "view", label: "View", entries: [{ id: "threads", label: "Threads", icon: THREADS, button: { text: "Threads" } }] },
];
/** The Properties of a shot, with the line that counts its threads. */
function ShotProps({ file, open, mine }: { file: Thing; open: number; mine?: boolean }) {
  return (
    <PropertyList>
      <PropertySection title="Shot" icon={typeGlyph("shot")}>{file.facts?.map(([k, v]) => <PropertyRow key={k} label={k} value={v} />)}</PropertySection>
      <PropertySection title="Threads" icon={THREADS}>
        <div className="tk-propline"><span>{open ? <><strong>{open} open</strong>{mine && <> · <Badge tone="accent" icon={AT}>1 mentions you</Badge></>}</> : <span className="tk-quiet">None yet</span>}</span><Button size="sm" variant="quiet" icon={THREADS}>{open ? "Show" : "New thread"}</Button></div>
      </PropertySection>
    </PropertyList>
  );
}
/**
 * A shot's window with the Threads panel in the tabs of Properties. `front`: the one in front; `reads`: who looks only
 * reads the file.
 */
export const shotWindow = ({ front = "threads", reads, ...p }: Partial<PanelProps> & { front?: "info" | "threads"; reads?: boolean } = {}) => function ShotWindow() {
  // Who only reads is another person: nothing in the list is about "you".
  const file = thing("s12a"), threads = (p.threads ?? SHOT_THREADS).map((t) => (reads ? { ...t, mention: false, unread: undefined, first: { ...t.first, mention: false } } : t)), [layout, setLayout] = useState<DockLayout>({ right: { tabs: ["info", "threads"], active: front } });
  const open = threads.filter((t) => !t.resolved).length;
  return (
    <Win title={`${file.state} · ${file.label}`}>
      <AppFrame slate={{ kind: "file", glyph: typeGlyph("shot"), color: typeColor("shot") }} name={`${file.state} · ${file.label}`} menus={MENUS} toolbar={{ first: ["add", "threads"], choice: {}, onChange: () => {} }}
        lock={reads ? <Badge icon="eye">You can only read this shot</Badge> : undefined} status={<>4 photos · {open} open {open === 1 ? "thread" : "threads"}</>}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { right: 400 }, panels: [
          { id: "info", title: "Properties", icon: "info", body: <ShotProps file={file} open={open} mine={threads.some((t) => t.mention)} /> },
          { id: "threads", title: open ? `Threads · ${open}` : "Threads", icon: THREADS, body: <ThreadsPanel of={file} {...p} threads={threads} me={reads ? "priya" : ME} /> },
        ] }}>
        <div className="tk-content"><h4>Content</h4><FileGrid>{[215, 200, 250, 180].map((h, i) => <FileCard key={h} name={["Pier, wide", "Pier, lamp", "Gate", "Ferry ramp"][i]} meta="Photo" picture art={<img src={picture(h)} alt="" />} selected={i === 0} />)}</FileGrid></div>
      </AppFrame>
    </Win>
  );
};

/** A comment's menu as it opens: one's own, and somebody else's for an admin of the project. */
export function Menus() {
  return (
    <div className="tk-stage"><div className="tk-cols" style={{ "--tk-cols": 3 }}>
      <section className="tk-col"><h4>One's own comment</h4><div className="tk-menupose"><Over items={messageMenu(true, true, true)} /></div></section>
      <section className="tk-col"><h4>Somebody else's, for an admin of the project</h4><div className="tk-menupose"><Over items={messageMenu(false, true, true)} /></div></section>
      <section className="tk-col"><h4>Somebody else's, for anybody else</h4><div className="tk-menupose"><Over items={messageMenu(false, false, true)} /></div></section>
    </div></div>
  );
}

/** The sketch's comments of today in the same list, each with its pin: the end state of phase 10. */
export function SketchWindow() {
  const file = thing("plan"), [layout, setLayout] = useState<DockLayout>({ right: { tabs: ["threads"] } });
  return (
    <Win title={file.label}>
      <AppFrame slate={{ kind: "file", glyph: typeGlyph("sketch"), color: typeColor("sketch") }} name={file.label} menus={MENUS.slice(0, 1).concat({ id: "view", label: "View", entries: [{ id: "threads", label: "Threads", icon: THREADS, button: { text: "Threads" } }] })}
        toolbar={{ first: ["threads"], choice: {}, onChange: () => {} }} lock={<Later>Phase 10 · #776</Later>} status={<>3 open threads, 2 of them on a spot</>}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout({ right: { tabs: ["threads"] } }), zoneSizes: { right: 400 }, panels: [{ id: "threads", title: "Threads · 3", icon: THREADS, body: <ThreadsPanel of={file} threads={SKETCH_THREADS} open="k1" /> }] }}>
        <div className="tk-paper">
          <svg viewBox="0 0 640 400" role="img" aria-label="A sketch of the pier with three lights">
            <rect x="60" y="150" width="520" height="70" rx="4" className="tk-paper__pier" /><rect x="430" y="60" width="120" height="70" className="tk-paper__shed" />
            <path d="M120 130l30 -40l30 40z M300 300l30 -40l30 40z M500 280l30 -40l30 40z" className="tk-paper__light" /><path d="M150 130v60 M330 260v-60 M530 240v-40" className="tk-paper__beam" />
            <path d="M200 260c40 30 90 30 130 0" className="tk-paper__cable" />
          </svg>
          <span style={{ left: "22%", top: "20%" }}><Pin n={1} /></span><span style={{ left: "40%", top: "68%" }}><Pin n={2} /></span><span style={{ left: "80%", top: "60%" }}><Pin n={3} resolved /></span>
        </div>
      </AppFrame>
    </Win>
  );
}

const PANELS_FILES: DockLayout = { right: { tabs: ["info"] } };
/** Files: a column counts each file's open threads, and Properties has the same line. */
export function FilesWindow() {
  const list = THINGS.filter((t) => !t.gone && !t.hidden && t.type !== "folder").slice(0, 11), by = (id: string) => list.find((t) => t.id === id)!;
  const [selected, onSelect] = useState(["s12a"]), [cursor, onCursor] = useState<string | null>("s12a"), [layout, setLayout] = useState(PANELS_FILES);
  const sel = selected.length === 1 ? by(selected[0]) : null;
  return (
    <Win title="Files">
      <FileBrowser
        frame={{ kind: "window", slate: { kind: "app", glyph: "folder", color: typeColor("folder") }, name: "Files", menus: [{ id: "view", label: "View", entries: [{ id: "col", label: "Column “Threads”", checked: true }] }], toolbar: { first: [], choice: {}, onChange: () => {} },
          dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS_FILES) }, panels: { inspector: { id: "info" } } }}
        inspector={sel ? <PropertyList>
          <PropertySection title={TYPE_NAMES[sel.type]} icon={typeGlyph(sel.type)}>{sel.facts?.map(([k, v]) => <PropertyRow key={k} label={k} value={v} />)}</PropertySection>
          <PropertySection title="Threads" icon={THREADS}><div className="tk-propline"><span>{sel.threads ? <strong>{sel.threads} open</strong> : <span className="tk-quiet">None yet</span>}</span><Button size="sm" variant="quiet" icon={THREADS}>{sel.threads ? "Show" : "New thread"}</Button></div></PropertySection>
        </PropertyList> : <EmptyState icon="info" title="Nothing selected" />}
        status={<>{list.length} files · {list.filter((t) => t.threads).length} with open threads</>}
        view="list" sections={[{ id: "all", ids: list.map((t) => t.id) }]}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 110 }, { key: "where", label: "Folder", width: 200 }, { key: "threads", label: "Threads", width: 96 }] }}
        row={(id) => { const t = by(id); return {
          name: <span className="tk-name"><FileArt t={t} size={24} />{t.state && <span className="tk-ref__state">{t.state}</span>}{t.label}</span>, type: TYPE_NAMES[t.type], where: t.where,
          threads: t.threads ? <span className={cx("tk-count-cell", t.unread && "is-unread")} title={t.unread ? "With comments you have not read" : undefined}><Icon name={THREADS} size={12} />{t.threads}{t.unread && <span className="tk-dot" />}</span> : "",
        }; }}
        card={(id) => ({ name: by(id).label, art: <FileArt t={by(id)} size={48} /> })}
        selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={() => {}} />
    </Win>
  );
}
