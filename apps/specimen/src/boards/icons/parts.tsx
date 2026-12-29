// The frames of the icons board (#709, part B): what each app and file type has today on both clients, what is
// proposed, the derived types as a family, everything at real sizes in real components, the collection's slate, and
// the guideline. Every frame calls `useGlyphs` first, so the proposed glyphs can be drawn by the real components.
import type { ComponentChildren } from "preact";
import { AppIcon, Badge, BottomTabs, cx, FileCard, FileGrid, Icon, List, ListRow, Segmented, Taskbar, TaskbarButton, TaskbarClock, type IconName } from "@openclapper/design";
import { useParam } from "../../board";
import { APP_LOOKS, TYPE_LOOKS, typeLabel, typeLook } from "../fixtures/looks";
import { isNew, useGlyphs, x, type NewName } from "./glyphs";
import "./icons.css";

// ───────────────────────────── What was found ─────────────────────────────

/** A glyph that stands for more than its app or type (read from the two clients on 2026-12-29). */
const ALSO: Partial<Record<IconName, string>> = {
  timeline: "Also Flows: its tab and files on the phone; in the Studio “This flow is gone”, the Flow section and Show track",
  bulb: "Also “Edit with AI…” in Settings (properties, naming) and “any light” of a shot list",
  film: "The same drawing as scene. Also the Tracks panel, a clip's properties, the master timeline, a setup step on the phone",
  scene: "The same drawing as film (Tabler's movie), which the Tracks panel, clips and the master timeline have",
  sliders: "Also Customize and options: Flows, Camera layouts, Sketch, Compositions, Frames, Settings › Customizations",
  slate: "Also the project: its taskbar button, Settings › General. And Break down… of a script",
  layers: "Also the Layers panel (Board, Compositions, Flows) and the collections switch",
  list: "Also the List view's switch of every file browser",
  brush: "Also the Tools panel of a timeline and a shot (drawing tools: close enough)",
  tag: "Also the tags of a script and its Elements panel",
  edit: "Also Rename, everywhere",
};
/** Types that belong to another type and show nothing of it. */
const PARENT: Record<string, string> = { template: "composition", collection: "photo", progression: "timeline", extra: "character" };

const Name = ({ glyph }: { glyph: IconName | null }) => (glyph ? <code className={cx("ic-code", isNew(glyph) && "is-new")}>{isNew(glyph) ? glyph.slice(2) : glyph}</code> : <span className="ic-none">none</span>);
const Flag = ({ tone, children }: { tone: "warning" | "neutral" | "danger"; children: ComponentChildren }) => <Badge tone={tone} icon={tone === "neutral" ? undefined : tone === "danger" ? "error" : "warning"}>{children}</Badge>;

/** Every app and every file type: the Studio's glyph, the phone's, and what does not fit. */
export function Inventory() {
  useGlyphs();
  return (
    <div className="ic-page ic-cols">
      <section>
        <h3>Apps · {APP_LOOKS.length}</h3>
        <table className="ic-table">
          <thead><tr><th>App</th><th>Studio</th><th>Phone</th><th>Found</th></tr></thead>
          <tbody>{APP_LOOKS.map((a) => (
            <tr key={a.id}>
              <th>{a.name}{a.phoneName && <small> · {a.phoneName}</small>}</th>
              <td>{a.studio ? <span className="ic-cell"><AppIcon kind="app" glyph={a.studio} color={a.color} size={24} /><Name glyph={a.studio} /></span> : <span className="ic-none">no app</span>}</td>
              <td>{a.phone ? <span className="ic-cell"><Icon name={a.phone} size={22} /><Name glyph={a.phone} /></span> : <span className="ic-none">no app</span>}</td>
              <td><div className="ic-found">
                {a.studio && a.phone && a.studio !== a.phone && <Flag tone="danger">Two glyphs</Flag>}
                {[a.studio ?? a.phone].filter((g): g is IconName => !!g && !!ALSO[g]).map((g) => <span key={g}><Flag tone="warning">Several meanings</Flag> {ALSO[g]}</span>)}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <section>
        <h3>File types · {TYPE_LOOKS.length}</h3>
        <table className="ic-table">
          <thead><tr><th>Type</th><th>Studio</th><th>Phone</th><th>Found</th></tr></thead>
          <tbody>{TYPE_LOOKS.map((t) => (
            <tr key={t.type}>
              <th>{typeLabel(t.type)}{t.breakdown && <small> · breakdown</small>}</th>
              <td><span className="ic-cell"><AppIcon kind="file" glyph={t.studio} color={t.color} size={24} /><Name glyph={t.studio} /></span></td>
              <td>{t.phone ? <span className="ic-cell"><Icon name={t.phone} size={22} /><Name glyph={t.phone} /></span> : <span className="ic-cell"><Icon name="file" size={22} /><span className="ic-none">no entry: the plain file</span></span>}</td>
              <td><div className="ic-found">
                {t.phone && t.studio !== t.phone && <Flag tone="danger">Two glyphs</Flag>}
                {!t.phone && <Flag tone="danger">Missing on the phone</Flag>}
                {PARENT[t.type] && <span><Flag tone="warning">Unrelated</Flag> to its {PARENT[t.type]}: <Icon name={typeLook(PARENT[t.type]).studio} /></span>}
                {[t.studio].filter((g): g is IconName => !!ALSO[g]).map((g) => <span key={g}><Flag tone="warning">Several meanings</Flag> {ALSO[g]}</span>)}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}

// ───────────────────────────── What is proposed ─────────────────────────────

/** The choices that are open, kept in the link: every frame that shows proposals follows them. */
export interface Choice { tl: string; fl: string; cue: string }
export function useChoice(): [Choice, ComponentChildren] {
  const [tl, setTl] = useParam("timeline", "tracks"), [fl, setFl] = useParam("flows", "bulb"), [cue, setCue] = useParam("cue", "mark");
  const bar = (
    <div className="ic-choice">
      <label>Timeline<Segmented label="Timeline" value={tl} onChange={setTl} options={[{ value: "zigzag", label: "Zigzag", icon: "timeline" }, { value: "tracks", label: "Tracks", icon: x("x-tracks") }]} /></label>
      <label>Flows<Segmented label="Flows" value={fl} onChange={setFl} options={[{ value: "bulb", label: "Bulb", icon: "bulb" }, { value: "keys", label: "Keyframes", icon: x("x-flow") }]} /></label>
      <label>Derived types<Segmented label="Cue" value={cue} onChange={setCue} options={[{ value: "mark", label: "A · The mark" }, { value: "own", label: "B · Own symbol" }, { value: "dash", label: "C · Dashed" }]} /></label>
    </div>
  );
  return [{ tl, fl, cue }, bar];
}
const timelineOf = (c: Choice): IconName => (c.tl === "tracks" ? x("x-tracks") : "timeline");
const flowOf = (c: Choice): IconName => (c.fl === "keys" ? x("x-flow") : "bulb");
/** A file type's glyph as proposed, under the choices made. */
export function after(type: string, c: Choice): IconName {
  const cue = c.cue as "mark" | "own" | "dash";
  if (type === "timeline") return timelineOf(c);
  if (type === "flow") return flowOf(c);
  if (type === "template") return x(cue === "dash" ? "x-template-dash" : "x-template-mark");
  if (type === "collection") return x(`x-collection-${cue}` as NewName);
  if (type === "progression") return c.tl === "tracks" ? x(`x-progression-${cue}` as NewName) : x(cue === "dash" ? "x-progression-zigzag-dash" : "x-progression-zigzag");
  if (type === "shotlist") return x("x-list-check");
  if (type === "remote") return x("x-device-remote");
  return typeLook(type).studio;
}
const APP_TYPE: Record<string, string> = { timeline: "timeline", flows: "flow", shotlist: "shotlist", remotes: "remote" };
export const appAfter = (id: string, c: Choice): IconName => (APP_TYPE[id] ? after(APP_TYPE[id], c) : (APP_LOOKS.find((a) => a.id === id)!.studio ?? APP_LOOKS.find((a) => a.id === id)!.phone)!);

const Big = ({ glyph, label, pick }: { glyph: IconName; label: string; pick?: boolean }) => (
  <figure className={cx("ic-big", pick && "is-pick")}>
    <span className="ic-big__draw"><Icon name={glyph} size={48} stroke={2} /></span>
    <span className="ic-big__sizes"><Icon name={glyph} size={24} /><Icon name={glyph} size={20} /><Icon name={glyph} size={16} /></span>
    <figcaption>{label}</figcaption>
  </figure>
);
interface Change { what: string; today: [IconName, string][]; to: [IconName, string, boolean?][]; why: ComponentChildren }
const CHANGES: Change[] = [
  { what: "Timeline (app and file)", today: [["timeline", "Studio"], ["film", "Phone"]], to: [[x("x-tracks"), "A · Tracks, drawn (recommended)", true], ["timeline", "B · The zigzag on both"]],
    why: <>Clips on two tracks, one above and two below that start later: what the file is. The zigzag is Tabler's picture of a line chart, and <code>film</code> is the scene's drawing. The Tracks panel, a clip's properties and the master timeline, which have <code>film</code> today, take the same glyph. <strong>B</strong> changes only the phone.</> },
  { what: "Flows (app and file)", today: [["bulb", "Studio"], ["timeline", "Phone"]], to: [["bulb", "A · The bulb on both (recommended)", true], [x("x-flow"), "B · Keyframes, drawn"]],
    why: <>The bulb is what the Studio has and reads as “light” at once; the phone and the Studio's own stray zigzags follow it. Its two other uses move: Edit with AI… to Tabler's <code>sparkles</code>, “any light” of a shot list to <code>brightness</code>. <strong>B</strong>, two keyframes and the curve between them, says “programmed over time” and fits camera tracks too, but nobody knows it yet.</> },
  { what: "Template", today: [["template", "Both"]], to: [[x("x-template-mark"), "The composition with the mark", true]], why: <>Compositions are made from it: the same picture, marked. The four diamonds of today survive as the mark.</> },
  { what: "Collection", today: [["layers", "Both"]], to: [[x("x-collection-mark"), "The photo with the mark", true], [x("x-collection-own"), "Or: photos one behind the other"]], why: <>A collection is photos. <code>layers</code> is then the Layers panel's alone.</> },
  { what: "Progression", today: [["slideshow", "Both"]], to: [[x("x-progression-mark"), "The timeline with the mark", true], [x("x-progression-zigzag"), "If the zigzag stays"]], why: <>The glossary's words: “the same inside a shot”. It is edited as a timeline, so it looks like one.</> },
  { what: "Shot list (app and file)", today: [["list", "Both"]], to: [[x("x-list-check"), "Tabler's list-check", true]], why: <><code>list</code> is the List view's switch in every file browser, beside this very icon in Files. A shot list is ticked off: left, done, skipped.</> },
  { what: "Remotes (app and file)", today: [["sliders", "Both"]], to: [[x("x-device-remote"), "Tabler's device-remote", true]], why: <><code>sliders</code> means Customize or options elsewhere: in Flows, Camera layouts, Sketch, Compositions and the Frames panel. A remote is a remote control. The phone has no entry for the file yet.</> },
];
const KEEP_NOTE: Record<string, string> = {
  extra: "Not derived: an extra is not made from a character and is no part of one; they are two kinds of cast. With the mark it would read as a lesser character (row 3 shows it).",
  scene: "Keeps Tabler's movie. The other uses of that drawing (Tracks, a clip, the master) go to the timeline's glyph, so it is the scene's alone.",
  shot: "Keeps the slate. To settle another time: the project has it too (taskbar, Settings › General).",
  filter: "Not derived from the folder: nothing is put into it. Keeps the funnel, which the Filter button has too: the same thing.",
  set: "The brief named home as a glyph with several meanings: in the code it stands for sets only.",
};
const CHANGED = new Set(["timeline", "flow", "template", "collection", "progression", "shotlist", "remote"]);
const PHONE_GAPS = TYPE_LOOKS.filter((t) => !t.phone).map((t) => typeLabel(t.type).toLowerCase());

/** Seven changes, each with its reason and, where it is open, its candidates. */
export function Proposal() {
  useGlyphs();
  return (
    <div className="ic-page">
      <h3>Change · 7 of {TYPE_LOOKS.length} types, 4 of {APP_LOOKS.length} apps</h3>
      <div className="ic-changes">{CHANGES.map((c) => (
        <article key={c.what} className="ic-change">
          <h4>{c.what}</h4>
          <div className="ic-change__row">
            {c.today.map(([g, l]) => <Big key={l} glyph={g} label={`Today · ${l}`} />)}
            <Icon name="arrow-right" size={20} className="ic-arrow" />
            {c.to.map(([g, l, pick]) => <Big key={l} glyph={g} label={l} pick={pick} />)}
          </div>
          <p>{c.why}</p>
        </article>
      ))}</div>
      <p className="ic-lead"><strong>The phone gets the entries it lacks</strong>, the Studio's: {PHONE_GAPS.join(", ")}.</p>
    </div>
  );
}

/** Everything else stays. */
export function Kept() {
  useGlyphs();
  const kept = TYPE_LOOKS.filter((t) => !CHANGED.has(t.type));
  return (
    <div className="ic-page">
      <h3>Keep · {kept.length} types and the {APP_LOOKS.length - 4} other apps</h3>
      <div className="ic-kept">{kept.map((t) => (
        <div key={t.type} className={cx("ic-keep", KEEP_NOTE[t.type] && "ic-keep--note")}>
          <AppIcon kind="file" glyph={t.studio} color={t.color} size={24} /><span><strong>{typeLabel(t.type)}</strong> <Name glyph={t.studio} />{KEEP_NOTE[t.type] && <small>{KEEP_NOTE[t.type]}</small>}</span>
        </div>
      ))}</div>
      <h4>Apps that keep theirs</h4>
      <div className="ic-kept ic-kept--apps">{APP_LOOKS.filter((a) => !APP_TYPE[a.id]).map((a) => { const g = (a.studio ?? a.phone)!; return <div key={a.id} className="ic-keep"><AppIcon kind="app" glyph={g} color={a.color} size={24} /><span><strong>{a.name}</strong> <Name glyph={g} /></span></div>; })}</div>
      <h4>One glyph, several meanings: who keeps it</h4>
      <table className="ic-table">
        <thead><tr><th>Glyph</th><th>Keeps it</th><th>Moves</th></tr></thead>
        <tbody>
          <tr><th><Icon name="bulb" size={20} /> bulb</th><td>Flows</td><td>Edit with AI… → <Icon name={x("x-sparkles")} /> <code>sparkles</code> (Tabler, new) · “any light” → <Icon name="brightness" /> <code>brightness</code></td></tr>
          <tr><th><Icon name="timeline" size={20} /> timeline</th><td>Nobody with Tracks; the Timeline with B</td><td>Every use for a flow → the Flows glyph</td></tr>
          <tr><th><Icon name="film" size={20} /> film = scene</th><td>The scene</td><td>Tracks panel, a clip, the master timeline, the phone's timeline → the timeline's glyph</td></tr>
          <tr><th><Icon name="sliders" size={20} /> sliders</th><td>Customize and options</td><td>Remotes → <Icon name={x("x-device-remote")} /> <code>device-remote</code></td></tr>
          <tr><th><Icon name="layers" size={20} /> layers</th><td>The Layers panel</td><td>Collection → the photo with the mark</td></tr>
          <tr><th><Icon name="list" size={20} /> list</th><td>The List view</td><td>Shot list → <Icon name={x("x-list-check")} /> <code>list-check</code></td></tr>
          <tr><th><Icon name="slate" size={20} /> slate</th><td>The shot</td><td>Break down… → <Icon name="files" /> <code>files</code> (it makes files). The project: open, see “Shot” above</td></tr>
          <tr><th><Icon name="brush" size={20} /> <Icon name="tag" size={20} /> <Icon name="edit" size={20} /></th><td colSpan={2}>Left as they are: the second meaning is close to the first (drawing tools; a script's tags; renaming).</td></tr>
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────────── The derived family ─────────────────────────────

const FAMILY: { type: string; parent: IconName; parentName: string; mark: NewName; own: NewName; dash: NewName; says: string; no?: boolean }[] = [
  { type: "template", parent: "composition", parentName: "Composition", mark: "x-template-mark", own: "x-template-mark", dash: "x-template-dash", says: "Compositions are made from it. Its own symbol is the mark itself: a diamond of today's glyph." },
  { type: "collection", parent: "image", parentName: "Photo", mark: "x-collection-mark", own: "x-collection-own", dash: "x-collection-dash", says: "It holds photos. Its own symbol: the edge of the next photo behind." },
  { type: "progression", parent: x("x-tracks"), parentName: "Timeline (tracks)", mark: "x-progression-mark", own: "x-progression-own", dash: "x-progression-dash", says: "A timeline inside a shot. Its own symbol: it plays." },
  { type: "progression", parent: "timeline", parentName: "Timeline (zigzag)", mark: "x-progression-zigzag", own: "x-progression-zigzag", dash: "x-progression-zigzag-dash", says: "The same, should the zigzag stay: it is drawn smaller to leave the corner free." },
  { type: "extra", parent: "character", parentName: "Character", mark: "x-extra-mark", own: "x-extra-own", dash: "x-extra-dash", says: "Shown to compare, not proposed: an extra is not derived from a character.", no: true },
];
const Cell = ({ glyph, color, pick }: { glyph: IconName; color: number; pick?: boolean }) => (
  <td className={cx("ic-fam", pick && "is-pick")}>
    <span className="ic-fam__draw"><Icon name={glyph} size={56} stroke={2} /></span>
    <span className="ic-fam__sizes"><Icon name={glyph} size={24} /><Icon name={glyph} size={16} /><AppIcon kind="file" glyph={glyph} color={color} size={32} /><AppIcon kind="file" glyph={glyph} color={color} size={24} /><AppIcon kind="file" glyph={glyph} color={color} size={16} /></span>
  </td>
);
/** Parent and variant, with three ways of drawing the cue, each applied to all of them. */
export function Family() {
  useGlyphs();
  return (
    <div className="ic-page">
      <table className="ic-table ic-table--fam">
        <thead><tr><th>Derived type</th><th>Its parent</th><th>A · The mark<small>One small diamond in the upper right corner, the same for all (recommended)</small></th><th>B · A symbol of its own<small>What the relation is, in the same corner</small></th><th>C · Dashed<small>The parent's contour dashed</small></th></tr></thead>
        <tbody>{FAMILY.map((f) => { const color = typeLook(f.type).color; return (
          <tr key={f.parentName} className={cx(f.no && "is-no")}>
            <th>{typeLabel(f.type)}<small>{f.says}</small></th>
            <Cell glyph={f.parent} color={typeLook(f.type === "progression" ? "timeline" : PARENT[f.type]).color} />
            <Cell glyph={x(f.mark)} color={color} pick={!f.no} /><Cell glyph={x(f.own)} color={color} /><Cell glyph={x(f.dash)} color={color} />
          </tr>
        ); })}</tbody>
      </table>
      <p className="ic-lead"><strong>Why the mark:</strong> in a 24 px slate the glyph is 12 px, and whatever stands in the corner is three pixels: a symbol of its own cannot be told from another there, a mark can be told from none. Dashes break the picture up at 16 px, and the dashed outline already means “off” on a slate (an extension that is off, a broken shortcut). The upper right corner is free in the composition and the tracks; the photo's frame opens for it.</p>
      <p className="ic-lead"><strong>Not derived, and left alone:</strong> extra and character (two kinds of cast); filter and folder (nothing is put into a filter); set and location (a set is in the story, a location in the world; neither is made from the other); the shortcut, which already takes the whole icon of what it opens and adds the arrow.</p>
    </div>
  );
}

// ───────────────────────────── At real sizes, in real places ─────────────────────────────

const SHOWN = ["timeline", "progression", "flow", "composition", "template", "photo", "collection", "shotlist", "remote"];
const NAMES: Record<string, string> = { timeline: "First cut", progression: "Progression", flow: "Car chase, night", composition: "Car 1", template: "Car", photo: "Pier, wide", collection: "Pier at night", shotlist: "Day 1 · harbour", remote: "Set lights" };
const SLATES = [16, 20, 24, 32, 48];

function Places({ c, before }: { c: Choice; before?: boolean }) {
  const glyph = (t: string) => (before ? typeLook(t).studio : after(t, c)), phoneGlyph = (t: string) => (before ? typeLook(t).phone ?? "file" : after(t, c));
  const appGlyph = (id: string) => (before ? APP_LOOKS.find((a) => a.id === id)!.studio! : appAfter(id, c)), phoneApp = (id: string) => (before ? APP_LOOKS.find((a) => a.id === id)!.phone! : appAfter(id, c));
  const color = (t: string) => typeLook(t).color;
  const apps = ["timeline", "flows", "shotlist", "remotes", "composition"];
  return (
    <div className="ic-places">
      <div className="ic-sizes">
        {SHOWN.map((t) => (
          <div key={t} className="ic-sizes__row">
            <span className="ic-sizes__name">{typeLabel(t)}</span>
            <span className="ic-sizes__plain"><Icon name={glyph(t)} size={16} /><Icon name={glyph(t)} size={20} /><Icon name={glyph(t)} size={24} /></span>
            {SLATES.map((s) => <AppIcon key={s} kind="file" glyph={glyph(t)} color={color(t)} size={s} />)}
            {t === "timeline" && SLATES.map((s) => <AppIcon key={s} kind="app" glyph={appGlyph("timeline")} color={6} size={s} />)}
            {t === "flow" && SLATES.map((s) => <AppIcon key={s} kind="app" glyph={appGlyph("flows")} color={11} size={s} />)}
            {t === "shotlist" && SLATES.map((s) => <AppIcon key={s} kind="app" glyph={appGlyph("shotlist")} color={11} size={s} />)}
            {t === "remote" && SLATES.map((s) => <AppIcon key={s} kind="app" glyph={appGlyph("remotes")} color={9} size={s} />)}
          </div>
        ))}
      </div>
      <div className="ic-two">
        <List className="ic-rows">{SHOWN.map((t, i) => <ListRow key={t} size="lg" leading={<AppIcon kind="file" glyph={glyph(t)} color={color(t)} size={24} />} meta={typeLabel(t)} selected={i === 4}>{NAMES[t]}</ListRow>)}</List>
        <List className="ic-rows">{SHOWN.map((t) => <ListRow key={t} leading={<AppIcon kind="file" glyph={glyph(t)} color={color(t)} size={20} />} meta={typeLabel(t)}>{NAMES[t]}</ListRow>)}</List>
      </div>
      <FileGrid className="ic-cards">{SHOWN.slice(0, 7).map((t) => <FileCard key={t} name={NAMES[t]} meta={typeLabel(t)} art={<AppIcon kind="file" glyph={glyph(t)} color={color(t)} size={48} />} />)}</FileGrid>
      <Taskbar style={{ position: "relative" }}
        pinned={[...apps.map((id) => ({ id, title: id, icon: <AppIcon kind="app" glyph={appGlyph(id)} color={APP_LOOKS.find((a) => a.id === id)!.color} size={20} /> })), ...["collection", "template", "progression"].map((t) => ({ id: t, title: t, icon: <AppIcon kind="file" glyph={glyph(t)} color={color(t)} size={20} /> }))]}
        tasks={[{ id: "w1", title: "First cut", icon: <AppIcon kind="app" glyph={appGlyph("timeline")} color={6} size={16} />, state: "active" }, { id: "w2", title: "Car chase, night", icon: <AppIcon kind="app" glyph={appGlyph("flows")} color={11} size={16} />, state: "running" }, { id: "w3", title: "Day 1 · harbour", icon: <AppIcon kind="app" glyph={appGlyph("shotlist")} color={11} size={16} />, state: "running" }]}>
        <TaskbarButton icon="search" label="Search" /><TaskbarClock>14:32</TaskbarClock>
      </Taskbar>
      <div className="ic-phone">
        <List className="ic-rows">{["timeline", "flow", "template", "collection", "progression", "shotlist", "remote"].map((t) => <ListRow key={t} size="touch" leading={<Icon name={phoneGlyph(t)} size={22} />} meta={typeLabel(t)} chevron>{NAMES[t]}</ListRow>)}</List>
        <BottomTabs value="flows" tabs={[{ id: "media", label: "Media", icon: "image" }, { id: "shots", label: "Shots", icon: "slate" }, { id: "flows", label: "Flows", icon: phoneApp("flows") }, { id: "shotlist", label: "Shot list", icon: phoneApp("shotlist") }, { id: "remotes", label: "Remotes", icon: phoneApp("remotes") }]} />
      </div>
    </div>
  );
}
/** Plain at 16, 20 and 24 px; as a file and as an app from 16 to 48 px; rows, cards, the taskbar, the phone: in Sun and in Set. */
export const context = (before?: boolean) => function Context() {
  useGlyphs();
  const [c, bar] = useChoice();
  return (
    <div className="ic-context">
      {before ? <div className="ic-choice"><strong>Today</strong> (the phone's part with the phone's glyphs)</div> : bar}
      <div className="ic-pair"><div data-theme="light"><Places c={c} before={before} /></div><div data-theme="dark"><Places c={c} before={before} /></div></div>
    </div>
  );
};

// ───────────────────────────── The collection's slate ─────────────────────────────

const COLLS: [name: string, tint: string, n: number][] = [["Pier at night", "var(--app-1)", 3], ["Rooftops", "var(--app-9)", 12], ["Ferry interiors", "var(--app-7)", 5]];
function Colls({ how }: { how: "today" | "after" | "glyph" }) {
  const glyph: IconName = how === "glyph" ? x("x-collection-mark") : "layers";
  const slate = (tint: string, size: number) => <AppIcon kind="file" glyph={glyph} color={4} stick={how === "today" ? tint : undefined} size={size} />;
  return (
    <div className="ic-colls">
      <List className="ic-rows">
        <ListRow size="lg" leading={<AppIcon kind="file" glyph="image" color={4} size={24} />} meta="Photo">Ferry ramp</ListRow>
        {COLLS.map(([name, tint, n]) => <ListRow key={name} size="lg" leading={slate(tint, 24)} meta={`${n} photos`}>{how !== "today" && <i className="ic-dot" style={{ background: tint }} />}{name}</ListRow>)}
      </List>
      <FileGrid className="ic-cards">
        <FileCard name="Ferry ramp" meta="Photo" art={<AppIcon kind="file" glyph="image" color={4} size={48} />} />
        {COLLS.map(([name, tint, n]) => <FileCard key={name} name={name} meta={`${n} photos`} art={slate(tint, 48)} tint={tint} mark="dot" />)}
      </FileGrid>
    </div>
  );
}
/** Decided: a collection's slate keeps the photo colour; its own colour stays as the dot only. */
export function Collection() {
  useGlyphs();
  const col = (title: string, how: "today" | "after" | "glyph") => <section><h4>{title}</h4><div className="ic-pair ic-pair--tight"><div data-theme="light"><Colls how={how} /></div><div data-theme="dark"><Colls how={how} /></div></div></section>;
  return (
    <div className="ic-page ic-colls-page">
      {col("Today: the stick has the collection's colour", "today")}
      {col("After: the photo colour, the dot alone is the collection's", "after")}
      {col("After, with the proposed glyph", "glyph")}
    </div>
  );
}

// ───────────────────────────── The guideline ─────────────────────────────

export function Guideline() {
  return (
    <div className="ic-page ic-doc">
      <h3>Glyphs (proposed for docs/design.md, “Icons”)</h3>
      <ul>
        <li><strong>One glyph per concept, on every client.</strong> An app and the file type it opens share theirs. The Studio's tables (<code>LOOK</code>, the app registry) and the phone's (<code>GLYPHS</code>, its app registry) name the same glyph for the same thing; a type the phone can list has an entry there. A test compares the tables.</li>
        <li><strong>One concept per glyph.</strong> A glyph that stands for an app or a file type stands for nothing else: not for a panel, a button or a setting. When two things want the same picture, the app or type keeps it and the other takes another; two types never share one. The same thing in another place (the Make a sketch button with the sketch's brush) is the same concept.</li>
        <li><strong>A derived type is its parent's glyph with the mark</strong>: a small diamond in the upper right corner, 4 units across, 2 units clear of the rest. Derived means made from its parent or made of it: a template (compositions are made from it), a collection (of photos), a progression (a timeline inside a shot). Two types that are merely alike are not derived, and each has its own glyph. A parent has at most one derived type per mark.</li>
        <li><strong>The slate says app or file, and whose</strong>: stripes and colour as before; the mark changes neither. A collection's own colour is the dot beside its name, never its slate.</li>
        <li><strong>When to draw our own.</strong> First look in Tabler. Draw when Tabler has no picture of the thing, or when its picture means something else here (the line chart for a timeline). Never to make an icon prettier.</li>
        <li><strong>How:</strong> the 24 grid, a 2 px stroke, round caps and joins, no fill, 2 px clear at the edges, corners of rectangles 2 px, strokes at least 2 px apart. Plain paths, no masks, no transforms: both clients draw the same markup. It must read at 16 px, and at 12 px inside a 24 px slate, before it goes in. A new glyph gets its place on the “Film glyphs” card, and its SVG in <code>assets/icons/film/</code>.</li>
        <li><strong>A double meaning is found, not waited for:</strong> before a glyph is given to a new thing, search both clients for its name. What it already stands for decides.</li>
      </ul>
    </div>
  );
}
