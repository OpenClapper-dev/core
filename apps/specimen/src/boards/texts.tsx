// Text review (#538): every text the Studio, the phone and the admin board display was collected and judged by one
// rule; this board shows only the texts proposed to change, one frame per app, for the owner to strike what should
// stay. The data is in ./texts/ (one file per app). Removed once the changes are applied.
import "./texts.css";
import { defineBoard, useParam } from "../board";
import { ADMIN } from "./texts/admin";
import { COUNTS } from "./texts/counts";
import { DESIGN } from "./texts/design";
import { PHONE } from "./texts/phone";
import { STUDIO } from "./texts/studio";
import type { TextChange, TextKind } from "./texts/types";
import { WORDS } from "./texts/words";

const KIND: Record<TextKind, string> = { label: "Label", hint: "Hint", tooltip: "Tooltip", empty: "Empty state", toast: "Toast", confirm: "Confirmation", error: "Error", status: "Status" };
const KINDS = Object.keys(KIND) as TextKind[];
const APPS = [["studio", "Studio", STUDIO, "apps/studio/src/"], ["phone", "Phone", PHONE, "apps/mobile/src/"], ["admin", "Admin board", ADMIN, "apps/admin/ui/src/"], ["design", "Design system", DESIGN, "packages/design/src/"]] as const;

function Pick({ label, value, options, onPick }: { label: string; value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return (
    <p className="tx-pick"><span>{label}</span>
      {options.map(([v, text]) => <button key={v} type="button" className={value === v ? "is-on" : ""} aria-pressed={value === v} onClick={() => onPick(v)}>{text}</button>)}
    </p>
  );
}

/** One app's proposals: a table grouped by the app's areas, narrowed by kind and by reword or remove. */
function Changes({ app, rows, base }: { app: string; rows: readonly TextChange[]; base: string }) {
  const [kind, setKind] = useParam(`${app}-kind`, "all");
  const [act, setAct] = useParam(`${app}-do`, "all");
  const shown = rows.filter((r) => (kind === "all" || r.kind === kind) && (act === "all" || (act === "remove") === (r.to === null)));
  const areas = [...new Set(shown.map((r) => r.area))];
  const has = (k: TextKind) => rows.some((r) => r.kind === k);
  return (
    <div className="tx-page">
      <div className="tx-filters">
        <p className="tx-base">Paths are under <code>{base}</code> unless they start with <code>apps/</code> or <code>packages/</code>.</p>
        <Pick label="Kind" value={kind} onPick={(v) => setKind(v === "all" ? null : v)}
          options={[["all", `All · ${rows.length}`], ...KINDS.filter(has).map((k): [string, string] => [k, `${KIND[k]} · ${rows.filter((r) => r.kind === k).length}`])]} />
        <Pick label="Proposal" value={act} onPick={(v) => setAct(v === "all" ? null : v)}
          options={[["all", "Both"], ["reword", `Reword · ${rows.filter((r) => r.to !== null).length}`], ["remove", `Remove · ${rows.filter((r) => r.to === null).length}`]]} />
      </div>
      {!shown.length ? <p className="tx-none">No proposal of this kind.</p> : (
        <table className="tx-table">
          <thead><tr><th>Id</th><th>Where</th><th>Today</th><th>Proposed</th><th>Why</th></tr></thead>
          {areas.map((area) => (
            <tbody key={area}>
              <tr className="tx-area"><th colSpan={5}>{area} <span>{shown.filter((r) => r.area === area).length}</span></th></tr>
              {shown.filter((r) => r.area === area).map((r) => (
                <tr key={r.id}>
                  <td className="tx-id">{r.id}</td>
                  <td className="tx-where">{r.where}<span className="tx-kind">{KIND[r.kind]}</span>{r.file.split(", ").map((f) => <code key={f} title={f}>{f.startsWith(base) ? f.slice(base.length) : f}</code>)}</td>
                  <td className="tx-old">{r.old}</td>
                  <td className="tx-new">{r.to === null ? <span className="tx-gone">Removed</span> : r.to}</td>
                  <td className="tx-why">{r.why}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      )}
    </div>
  );
}

function Rule() {
  return (
    <div className="tx-page tx-prose">
      <h4>A text on screen has one of five jobs. One that has none goes.</h4>
      <ol>
        <li><strong>Name</strong> a thing or an action: a label, a title, a button. A noun or a verb, not a sentence; the same word for the same thing everywhere, and never two things under one word in one sentence.</li>
        <li><strong>State</strong> what is so right now, when it can change: Saved, 3 waiting, Nobody is editing. A status bar counts and states; it does not teach.</li>
        <li><strong>Consequence</strong>: before something that cannot be undone, that affects others or that touches data, what will happen, in one sentence.</li>
        <li><strong>Failure</strong>: what went wrong and what to do about it, in the user's words, not the system's.</li>
        <li><strong>An empty place</strong>: what belongs here and the one action that starts it. It disappears with the first thing made.</li>
      </ol>
      <h4>Goes or shrinks</h4>
      <ul>
        <li>A hint that repeats its label, a tooltip that repeats its button, a second sentence that restates the first.</li>
        <li>The same thing said twice on one screen at one moment (an empty stage and an empty strip, each with the full instruction).</li>
        <li>How the program works inside: what is stored where, what is sent when, why a rule exists.</li>
        <li>Mouse and keyboard lessons on every hover (“click to…, drag to…, right-click to…”). A tooltip names its button, with its key in brackets, and may add the one consequence the label cannot carry. Shortcuts are listed in Settings › Shortcuts.</li>
        <li>Narration and reassurance (“It exists on its own.”, “Lenses can always be added.”), the roadmap (“later documents and flows”), the app's history (“as before groups”).</li>
        <li>Text that describes the layout (“in the bar above”, “on the right”).</li>
        <li>Developer words where a film person's word exists: instance, render, mount, relay, message, request, queue, sync, cron, API, HTTP, Durable Object, “points at”, “Mod”.</li>
        <li>A place named that is no longer there (the Project app; Setup → Lights).</li>
      </ul>
      <h4>Stays</h4>
      <ul>
        <li>What a first-time user needs once and cannot guess, where it is needed, as long as it leaves when it is not: an empty state, not a permanent caption.</li>
        <li>Every consequence and every failure. They are shortened here, never dropped, except where the dialog's own title says the same.</li>
        <li>Promises about data (a photo stays on the phone until the server has it; a Position is sent to Open-Meteo) and the steps of pairing hardware.</li>
        <li>A text that does its job. Nothing is proposed for taste alone.</li>
      </ul>
      <p className="tx-changed"><strong>Changed against the draft:</strong> the status bar under State; “one screen, one moment”; the tooltip rule; shortcuts out of panels; one word also within one sentence; stale places; the list of developer words, from what was found; what stays.</p>
    </div>
  );
}

function Counts() {
  const sum = (f: (c: (typeof COUNTS)[keyof typeof COUNTS]) => number) => APPS.reduce((n, [id]) => n + f(COUNTS[id]), 0);
  const kinds = ["label", "hint", "tooltip", "empty", "toast", "confirm", "error"] as const;
  return (
    <div className="tx-page tx-prose">
      <h4>What was read</h4>
      <table className="tx-counts">
        <thead><tr><th /><th>Texts</th><th>Reword</th><th>Remove</th><th>Untouched</th></tr></thead>
        <tbody>
          {APPS.map(([id, name]) => { const c = COUNTS[id]; return <tr key={id}><th>{name}</th><td>{c.collected}</td><td>{c.reword}</td><td>{c.remove}</td><td>{c.collected - c.places}</td></tr>; })}
          <tr className="tx-sum"><th>All</th><td>{sum((c) => c.collected)}</td><td>{sum((c) => c.reword)}</td><td>{sum((c) => c.remove)}</td><td>{sum((c) => c.collected - c.places)}</td></tr>
        </tbody>
      </table>
      <p>Reword and Remove count proposals; one proposal may stand for a phrase in several places, and Untouched subtracts the places. The Studio's texts include the server's answers it shows as they are.</p>
      <h4>By kind</h4>
      <table className="tx-counts">
        <thead><tr><th />{kinds.map((k) => <th key={k}>{KIND[k]}</th>)}</tr></thead>
        <tbody>{APPS.map(([id, name]) => <tr key={id}><th>{name}</th>{kinds.map((k) => <td key={k}>{COUNTS[id].byKind[k]}</td>)}</tr>)}</tbody>
      </table>
      <p>Sorted by a script, by where a text sits in the code: the kinds are approximate (a title can be a heading or a tooltip). The proposals were sorted by hand.</p>
      <h4>How to review</h4>
      <ol>
        <li>Each frame below lists only what is proposed to change: the text today, the proposal, and why. Everything not listed stays as it is.</li>
        <li>Tell me the ids to strike (“not S-014, P-003”), and any you want worded differently. A whole area works too (“nothing in Flows”).</li>
        <li>The word list has its own ids (W-01…): say yes or no to each word; the last six are questions.</li>
        <li>What is left is applied to the apps, with their docs.</li>
      </ol>
    </div>
  );
}

function Words() {
  return (
    <div className="tx-page">
      <table className="tx-table tx-table--words">
        <thead><tr><th>Id</th><th>One thing</th><th>Its names today</th><th>Proposed</th><th>Note</th></tr></thead>
        <tbody>
          {WORDS.map((w) => (
            <tr key={w.id}>
              <td className="tx-id">{w.id}</td>
              <td className="tx-where">{w.thing}</td>
              <td className="tx-old">{w.words}</td>
              <td className="tx-new">{w.use ?? <span className="tx-ask">Your call</span>}</td>
              <td className="tx-why">{w.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const frame = (id: (typeof APPS)[number][0]) => () => { const a = APPS.find((x) => x[0] === id)!; return <Changes app={id} rows={a[2]} base={a[3]} />; };

export default defineBoard({
  name: "Text review",
  issue: 538,
  rows: [
    {
      heading: "The rule, the counts, how to review",
      note: <p>Every text the three clients display was collected from the code and read. The rule on the left decided keep, reword or remove. Texts are selectable in every frame; click a frame first.</p>,
      frames: [
        { id: "rule", title: "What a text is for", size: { w: 760, h: 1010 }, Component: Rule },
        { id: "counts", title: "Counts and how to review", size: { w: 760, h: 1010 }, Component: Counts },
      ],
    },
    {
      heading: "Proposed changes",
      note: <p>One frame per app, grouped by its areas; each frame scrolls. Filter by kind and by reword or remove at the top of a frame (kept in the link).</p>,
      frames: [
        { id: "studio", title: `Studio · ${STUDIO.length} proposals`, size: { w: 1280, h: 1600 }, Component: frame("studio") },
        { id: "phone", title: `Phone · ${PHONE.length} proposals`, size: { w: 1280, h: 1600 }, Component: frame("phone") },
        { id: "admin", title: `Admin board · ${ADMIN.length} proposals`, size: { w: 1280, h: 620 }, Component: frame("admin") },
        { id: "design", title: `Design system defaults · ${DESIGN.length} proposals`, size: { w: 1280, h: 620 }, Component: frame("design") },
      ],
    },
    {
      heading: "One thing, one word",
      note: <p>Things that go by several names. Where a word is proposed, the texts that change are in the frames above or counted in the note; “Your call” is a question, with nothing changed until answered.</p>,
      frames: [{ id: "words", title: `Words · ${WORDS.length}`, size: { w: 1280, h: 1360 }, Component: Words }],
    },
    {
      heading: "Not judged, for you to decide",
      note: <ol>
        <li><strong>The two AI prompts</strong> (Settings › Properties and Naming patterns, “Edit with AI”): shown to the user, written for a model. Left as they are.</li>
        <li><strong>The shortcut list</strong> (113 lines in Settings › Shortcuts): reference text, long on purpose. Only its words follow the word list (tick, choose, select).</li>
        <li><strong>The transmitter's picture on the phone</strong> shows a developer's readout (“fps · Mbit/s · decode ms · lost · dropped”, “packets · NAL · decoder”). Keep for everyone, move behind the debug log, or remove?</li>
        <li><strong>Pairing failures</strong> pass the protocol's words through (“the light refused: invalid PDU”, “does not offer the P-256/CMAC algorithm”). They help a bug report and nobody else. Keep, or one sentence (“The light refused pairing; reset it and try again”) with the detail in the debug log?</li>
        <li><strong>The server's contract errors</strong> (about 400: “refs[3].to must be a UUID”, “a frame has a centre, an orientation and visibility”): a user meets them only through a bug. Left as they are; the handful a user can meet are in the Studio's and the admin board's frames.</li>
      </ol>,
    },
  ],
});
