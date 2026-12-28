// The review of a breakdown (docs/features/script.md, "The review"): what a checkpoint would change in the project, row by
// row beside its text, and nothing done before Apply. It lives in the script's window (ScriptApp puts its parts into the frame).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, Badge, Banner, Button, Combobox, cx, EmptyState, Icon, Segmented, Select, Spinner, SplitView } from "@openclapper/design";
import { compare, definitionsAmong, NAME_LABELS, NAME_TYPES, reviewOf, systemDef, type Choices, type NameType, type Review, type ReviewRow, type ScriptBody } from "@openclapper/model";
import * as api from "../api";
import type { Breakdown, Checkpoint, FileRec, Problem } from "../api";
import { count } from "../count";
import { kindOf } from "../fileKinds";
import * as store from "../files";
import { toastError } from "../hosts";
import { inNameOrder, labelOf, ownNameOf } from "../props";
import { bodyOf } from "./doc";
import { projectFiles } from "./links";
import { ReadText } from "./ScriptText";
import type { ScriptSurface } from "./surface";
import { optionWords, planWords, rowWords, type Words } from "./reviewText";
import "./review.css";

/** The checkpoint a review is open for. */
export interface Reviewing { c: Checkpoint; body: ScriptBody }
/** What an application did, for the window to say. */
export interface Applied { id: string; counts: Review["counts"]; folder: string | null }
type Show = "changes" | "conflicts" | "all";

/** The state of a review: the comparison, the choices, and applying it. Null while none is open. */
export function useReview(f: FileRec, files: FileRec[], last: Breakdown | null | undefined, on: Reviewing | null, onDone: (a: Applied) => void) {
  const root = { project: f.project_id! }, bin = store.useRoot(root).bin;
  const [choices, setChoices] = useState<Choices>({}), [show, setShow] = useState<Show>("changes"), [busy, setBusy] = useState(false), [problems, setProblems] = useState<{ text: string; list: Problem[] } | null>(null);
  // The text the last breakdown was made from; null when there is none, or its checkpoint is gone.
  const [was, setWas] = useState<{ of: string | null; body: ScriptBody | null } | null>(null);
  const ids = useRef<{ id: string; files: Map<string, string> }>({ id: "", files: new Map() });
  /** What the plan that was sent does. */
  const counts = useRef<Review["counts"] | null>(null);
  useEffect(() => { counts.current = null; if (on) ids.current = { id: crypto.randomUUID(), files: new Map() }; setChoices({}); setProblems(null); setShow("changes"); }, [on]);
  const point = last?.checkpoint ?? null;
  useEffect(() => {
    if (!on || last === undefined) return;
    let here = true;
    if (!point) { setWas({ of: null, body: null }); return; }
    api.fetchCheckpoint(f.id, point).then((c) => { if (here) setWas({ of: point, body: bodyOf(c) }); }, (e) => { if (here) { toastError(e); setWas({ of: point, body: null }); } });
    return () => { here = false; };
  }, [on, point, last === undefined]);

  const ready = on && last !== undefined && was && was.of === point && bin;
  const cmp = useMemo(() => { if (!ready) return null; const p = projectFiles(files, bin); return compare({ script: { id: f.id, name: f.name }, now: on.body, was: was.body, state: last?.state ?? null, ...p }); }, [ready, on, files, bin, last, was, f.name]);
  const newId = (key: string) => { let id = ids.current.files.get(key); if (!id) ids.current.files.set(key, id = crypto.randomUUID()); return id; };
  const review = useMemo(() => cmp && reviewOf(cmp, choices, newId, { id: ids.current.id, after: last?.id ?? null }), [cmp, choices]);

  const apply = async () => {
    if (!on || !review || busy) return;
    setBusy(true); setProblems(null);
    counts.current = review.counts;
    try {
      await api.breakDown(f.id, on.c.id, review.plan);
      onDone({ id: review.plan.id, counts: review.counts, folder: review.plan.folder?.id ?? null });
    } catch (e) {
      const list = e instanceof api.ApiError && e.status === 409 && Array.isArray(e.body.problems) ? (e.body.problems as Problem[]) : null;
      const why = e instanceof Error ? e.message : String(e);
      setProblems({ text: list ? (list.length ? "Nothing was applied: the project was changed since this review. It is compared again; look it over and apply it once more." : "Nothing was applied: someone else broke the script down meanwhile. It is compared again.") : `Nothing was confirmed as applied: ${why.charAt(0).toLowerCase()}${why.slice(1)}. Applying it again does nothing twice.`, list: list ?? [] });
    } finally { await store.loadRoot(root); setBusy(false); }
  };
  // Applied, though the answer never came: the script's last breakdown is this one.
  const sent = !!on && !!last && last.id === ids.current.id;
  useEffect(() => { if (sent && !busy && counts.current) onDone({ id: last!.id, counts: counts.current, folder: last!.state.folder }); }, [sent, busy]);
  return on ? { on, review, choices, choose: (more: Choices) => setChoices((c) => ({ ...c, ...more })), unchoose: (keys: string[]) => setChoices((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !keys.includes(k)))), show, setShow, busy, problems, dismiss: () => setProblems(null), apply, files, last: last ?? null } : null;
}
export type OpenReview = NonNullable<ReturnType<typeof useReview>>;

const wanted = (r: ReviewRow, show: Show) => (show === "all" ? true : show === "conflicts" ? r.kind === "conflict" : r.kind !== "same");

/** The bar over a review: what is listed, and what applying does. */
export function ReviewBar({ r }: { r: OpenReview }) {
  if (!r.review) return null;
  const { rows, counts } = r.review;
  return (
    <>
      <Segmented label="Show" value={r.show} onChange={(v) => r.setShow(v as Show)} options={[{ value: "changes", label: `Changes ${rows.filter((x) => wanted(x, "changes")).length}` }, { value: "conflicts", label: `Conflicts ${counts.conflicts}`, ...(counts.conflicts ? { icon: "warning" as const } : {}) }, { value: "all", label: "Everything" }]} />
      <span className="sr-sum" role="status">{planWords(counts)}</span>
    </>
  );
}

export function ReviewBody({ r, label }: { r: OpenReview; /** What the checkpoint is called. */ label: string }) {
  const read = useRef<ScriptSurface | null>(null), [at, setAt] = useState<{ id: string; place: ReviewRow["at"] } | null>(null), [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const map = useMemo(() => store.byId(r.files), [r.files]), defs = useMemo(() => definitionsAmong(r.files), [r.files]);
  if (!r.review) return <div className="st-center"><Spinner /></div>;
  const { rows, plan } = r.review, made = new Map(plan.make.map((m) => [m.id, m.name])), numbers = new Map(rows.flatMap((x) => (x.id.startsWith("scene:") && x.kind !== "conflict" ? [[x.id.slice(6), x.number ?? ""] as const] : [])));
  const names = new Map(rows.flatMap((x) => (x.file && !made.has(x.file) && !map.has(x.file) ? [[x.file, x.title] as const] : [])));
  const words: Words = {
    file: (id) => made.get(id) ?? (map.has(id) ? labelOf(map.get(id)!) : names.get(id) ?? "Missing file"), scene: (id) => numbers.get(id) ?? null,
    property: (key) => systemDef(defs, key)?.name ?? key, option: (key, id) => systemDef(defs, key)?.def.options?.find((o) => o.id === id)?.label ?? id,
  };
  const groups = (["scene", ...NAME_TYPES] as (NameType | "scene")[]).map((g) => ({ g, all: rows.filter((x) => x.group === g), list: rows.filter((x) => x.group === g && wanted(x, r.show)) })).filter((x) => x.list.length);
  const go = (x: ReviewRow) => setAt({ id: x.id, place: x.at });
  const step = (e: KeyboardEvent, d: number) => { const all = [...(e.currentTarget as HTMLElement).closest(".sr-list")!.querySelectorAll<HTMLElement>(".sr-row")], i = all.indexOf(e.currentTarget as HTMLElement); e.preventDefault(); all[i + d]?.focus(); };
  return (
    <SplitView className="sr" defaultSize={680} min={360} max={1100}>
      <div className="sr-list">
        {r.problems && <Banner tone="warning" onDismiss={r.dismiss} title={r.problems.text}>{r.problems.list.length > 0 && <ul className="sr-problems">{r.problems.list.slice(0, 8).map((p) => <li key={p.file + p.reason}>“{p.name}” {p.reason}</li>)}{r.problems.list.length > 8 && <li>and {r.problems.list.length - 8} more</li>}</ul>}</Banner>}
        {!groups.length && <EmptyState icon="check" title={r.show === "conflicts" ? "No conflicts" : "Nothing to change"}>{r.show === "conflicts" ? "Nothing the script knows was changed by hand in the project." : `The project is as “${label}” has it.`}</EmptyState>}
        {groups.map(({ g, all, list }) => {
          const asks = list.filter((x) => x.kind !== "same" && x.options.includes("skip")), off = asks.length > 0 && asks.every((x) => x.choice === "skip"), k = kindOf(g), title = g === "scene" ? "Scenes" : NAME_LABELS[g][1];
          return (
            <section key={g} aria-label={title}>
              <header className="sr-head">
                <button type="button" aria-expanded={!shut.has(g)} onClick={() => setShut((s) => { const to = new Set(s); if (!to.delete(g)) to.add(g); return to; })}><Icon name={shut.has(g) ? "chevron-right" : "chevron-down"} size={12} /><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /><strong>{title}</strong><small>{summary(all)}</small></button>
                {asks.length > 1 && <Button size="sm" variant="quiet" onClick={() => (off ? r.unchoose(asks.map((x) => x.id)) : r.choose(Object.fromEntries(asks.map((x) => [x.id, "skip"]))))}>{off ? "As proposed" : "Skip all"}</Button>}
              </header>
              {!shut.has(g) && list.map((x) => <Row key={x.id} x={x} r={r} words={words} current={at?.id === x.id} onGo={() => go(x)} onStep={step} />)}
            </section>
          );
        })}
      </div>
      <ReadText body={r.on.body} surface={read} place={at?.place} />
    </SplitView>
  );
}
/** "12 new, 1 cut". */
function summary(rows: readonly ReviewRow[]): string {
  const n = (f: (r: ReviewRow) => boolean) => rows.filter(f).length;
  const parts: [number, string][] = [[n((r) => r.makes && r.choice === "make"), "new"], [n((r) => r.kind === "link" && !r.makes), "linked"], [n((r) => r.kind === "rename" && r.choice === "rename"), "renamed"], [n((r) => r.kind === "change" && r.choice === "take"), "changed"], [n((r) => r.kind === "back" && r.choice !== "skip"), "back"], [n((r) => r.kind === "cut"), "cut"], [n((r) => r.kind === "gone"), "not named any more"], [n((r) => r.kind === "missing"), "deleted"], [n((r) => r.choice === "skip"), "skipped"], [n((r) => r.kind === "same"), "as before"]];
  const conflicts = n((r) => r.kind === "conflict");
  return [...parts.filter(([c]) => c).map(([c, what]) => `${c} ${what}`), ...(conflicts ? [count(conflicts, "conflict")] : [])].join(", ");
}

function Row({ x, r, words, current, onGo, onStep }: { x: ReviewRow; r: OpenReview; words: Words; current: boolean; onGo: () => void; onStep: (e: KeyboardEvent, d: number) => void }) {
  // "Link to a file" or "the same as" was picked, and not yet to which: what is shown is still what would happen.
  const [open, setOpen] = useState<"file" | "with" | null>(null), field = useRef<HTMLSpanElement>(null);
  const mode = open ?? (x.choice.startsWith("file:") ? "file" : x.choice.startsWith("with:") ? "with" : null);
  useEffect(() => { if (open) field.current?.querySelector("input")?.focus(); }, [open]);
  const name = x.group !== "scene", taken = new Set(name ? [] : Object.values(r.last?.state.scenes ?? {}).map((s) => s.file));
  const links = x.kind === "conflict" || x.kind === "cut" || x.kind === "gone" || x.kind === "renumber" || !x.options.includes("make") ? [] : r.files.filter((f) => f.type === x.group && !taken.has(f.id));
  const others = name && x.options.includes("make") ? r.review!.rows.filter((o) => o.group === x.group && o.id !== x.id && o.options.includes("make")) : [];
  const same = x.kind === "same" && !name;
  const options = [...x.options.map((o) => ({ value: o, label: optionWords(x, o) })), ...(links.length ? [{ value: "file", label: "Link to a file" }] : []), ...(others.length ? [{ value: "with", label: "The same as another" }] : [])];
  const pick = (v: string) => { if (v === "file" || v === "with") setOpen(v); else { setOpen(null); r.choose({ [x.id]: v }); } };
  const text = rowWords(x, words), title = x.kind === "renumber" ? count(x.numbers!.length, "scene gets another number", "scenes get another number") : x.title;
  const like = x.like && x.choice === "make" ? x.like : null;
  return (
    <div className={cx("sr-row", `is-${x.kind}`, x.choice === "skip" && "is-skipped", current && "is-current")} tabIndex={0} aria-current={current ? "true" : undefined}
      onClick={(e) => { if (!(e.target as Element).closest("button, input, .oc-combo")) onGo(); }}
      onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onGo(); } else if (e.key === "ArrowDown") onStep(e, 1); else if (e.key === "ArrowUp") onStep(e, -1); }}>
      {x.number !== undefined && x.kind !== "conflict" ? <span className="sr-row__no oc-num">{x.number}</span> : <span className="sr-row__no">{x.kind === "conflict" && <Icon name="warning" size={12} />}</span>}
      <div className="sr-row__text">
        <span className="sr-row__title"><strong>{title}</strong>{x.kind === "conflict" && <small>Scene {x.number}</small>}{x.uses !== undefined && x.uses > 1 && <small>{count(x.uses, "place")}</small>}{x.again && <Badge>Skipped last time</Badge>}</span>
        <span className="sr-row__what">{text.map((t, i) => <span key={i}>{t}</span>)}</span>
        {like && <Button size="sm" onClick={() => { setOpen(null); r.choose({ [x.id]: like.value }); }}>The same as “{like.name}”?</Button>}
      </div>
      {!same && options.length > 0 && <div className="sr-row__pick">
        <Select size="sm" aria-label={`What to do with ${title}`} value={mode ?? x.choice} onChange={pick} options={options} />
        {mode === "file" && <span ref={field}><Combobox size="sm" placeholder={`Which ${kindOf(x.group).label.toLowerCase()}?`} value={x.choice.startsWith("file:") ? x.choice.slice(5) : ""} onChange={(v) => { setOpen(null); r.choose({ [x.id]: `file:${v}` }); }} options={inNameOrder([...links, ...(x.file && x.choice.startsWith("file:") && !links.some((f) => f.id === x.file) ? r.files.filter((f) => f.id === x.file) : [])]).map((f) => ({ value: f.id, label: labelOf(f), also: ownNameOf(f) ?? undefined }))} /></span>}
        {mode === "with" && <span ref={field}><Combobox size="sm" placeholder="Which one?" value={x.choice.startsWith("with:") ? x.choice.slice(5) : ""} onChange={(v) => { setOpen(null); r.choose({ [x.id]: `with:${v}` }); }} options={others.map((o) => ({ value: o.id, label: o.title }))} /></span>}
      </div>}
    </div>
  );
}
