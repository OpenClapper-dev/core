// The timing of a shot list in the Studio (docs/features/shot-list.md, "Timing"): a light as a tag,
// a shot's ID as a pill, the plan on the band's axis, a budget per light and the sum of the day. The rules (the plan,
// the windows, the IDs) are @openclapper/model's, shared with the tablet.
import type { ComponentChildren } from "preact";
import { Badge, Highlight, Icon, cx, type IconName } from "@openclapper/design";
import { clockOf, fmtLeft, LIGHT_LABELS, REPEATED_VALUE, windowsOf, type Budget, type DayMinutes, type Light, type Plan } from "@openclapper/model";

export const LIGHT_ICON: Record<Light | "any", IconName> = { dawn: "sunrise", golden: "sun-low", day: "sun", dusk: "sunset", night: "moon", any: "bulb" };
export const lightLabel = (l: Light | null) => (l ? LIGHT_LABELS[l] : "Any time");
/** A span of minutes; nothing planned reads "0 min". */
export const span = (m: number) => (m <= 0 ? "0 min" : fmtLeft(m));
export const spans = (ws: readonly (readonly [number, number])[]) => ws.map((w) => `${clockOf(w[0])}–${clockOf(w[1])}`).join(", ");
/** Names a block often has; any other can be typed. */
export const BLOCK_NAMES = ["Pause", "Lens switch", "Meal", "Company move", "Rework the scene"];

/** The light a shot needs as every row, card and budget names it: the band's colour, an icon and the word. */
export const LightTag = ({ light, bare }: { light: Light | null; bare?: boolean }) => {
  const inner = <><span className={`slp-key slp-l--${light ?? "any"}`} /><Icon name={LIGHT_ICON[light ?? "any"]} size={12} />{lightLabel(light)}</>;
  return bare ? <span className="slp-light">{inner}</span> : <Badge className="slp-light">{inner}</Badge>;
};

/** What names a shot in the list: its ID as a pill, or its running number ("#9") in the same shape, dimmer. `query`: what a search is for, marked in it. */
export const IdPill = ({ id, no, query = "" }: { id: { text: string; repeated: boolean } | null; no?: number; query?: string }) => (
  <span className={cx("slp-id", !id && "slp-id--plain")} title={id?.repeated ? `${id.text}. ${REPEATED_VALUE}` : id?.text}>{id?.repeated && <Icon name="warning" size={12} label={REPEATED_VALUE} />}{id ? <Highlight text={id.text} query={query} /> : `#${no}`}</span>
);

/** What a light has left: over its budget, shots pushed out of it by the order, or what is spare. */
function BudgetState({ b }: { b: Budget }) {
  if (b.capacity == null) return <Badge icon="clock">No window</Badge>;
  if (b.over > 0) return <Badge tone="danger" icon="warning">{fmtLeft(b.over)} over</Badge>;
  if (b.out > 0) return <Badge tone="warning" icon="alert">{b.out} out of the light</Badge>;
  return <Badge tone="success" icon="check">{span(b.capacity - b.planned - b.between)} spare</Badge>;
}

/** One light's budget: what its shots need and what stands between them, against how long the light lasts from the start. */
function BudgetCard({ b, sun, from }: { b: Budget; sun: DayMinutes; from: number }) {
  const need = b.planned + b.between, scale = Math.max(need, b.capacity ?? 0, 1);
  const wins = b.light ? windowsOf(sun, b.light).filter((w) => w[1] > from).map((w) => [Math.max(w[0], from), w[1]] as const) : [];
  const w = (m: number) => `${(m / scale) * 100}%`;
  return (
    <div className={cx("slp-budget", b.over > 0 && "is-over")}>
      <div className="slp-budget__top"><LightTag light={b.light} bare /><span className="slp-budget__n">{b.shots} {b.shots === 1 ? "shot" : "shots"}</span><BudgetState b={b} /></div>
      {b.capacity != null && (
        <div className="slp-meter" role="img" aria-label={`${span(need)} needed of ${span(b.capacity)}`}>
          <span className="slp-meter__fill" style={{ width: w(b.planned) }} />
          {b.between > 0 && <span className="slp-meter__mid" style={{ left: w(b.planned), width: w(b.between) }} />}
          {b.over > 0 && <span className="slp-meter__over" style={{ left: w(b.capacity), right: 0 }} />}
        </div>
      )}
      <div className="slp-budget__nums">
        <strong>{span(b.planned)}</strong>{b.between > 0 && <> + <strong>{span(b.between)}</strong> in between</>}{b.capacity != null ? <> of {span(b.capacity)} <span>({spans(wins) || "none left"})</span></> : " at any time"}
        {b.over === 0 && b.out > 0 && <span> · fits in sum, not in this order</span>}
        {b.unset > 0 && <span> · {b.unset} without a duration</span>}
      </div>
    </div>
  );
}

/** The budgets of the lights the list's shots need. */
export const Budgets = ({ p, sun }: { p: Plan; sun: DayMinutes }) => (p.budgets.length ? <div className="slp-budgets">{p.budgets.map((b) => <BudgetCard key={b.light ?? "any"} b={b} sun={sun} from={p.from} />)}</div> : null);

/** The start, the sum and the wrap; with `problems` (the slim bar) also what does not fit. */
export function Summary({ p, call, live, noLight, problems }: { p: Plan; call: number | null; live: boolean; noLight?: boolean; problems?: boolean }) {
  const over = p.budgets.filter((b) => b.over > 0);
  return (
    <div className="slp-sum">
      <span><Icon name="clock" size={14} />{live ? "From now" : call != null ? "Crew call" : "No crew call: starts with the light"} <strong>{clockOf(p.from)}</strong></span>
      <span><strong>{span(p.total)}</strong> planned{live && " for what is left"}{p.blocks > 0 && <>, {span(p.blocks)} of it blocks</>}</span>
      <span>Wrap <strong>{clockOf(p.wrap)}</strong></span>
      {p.unset > 0 && <span>{p.unset} {p.unset === 1 ? "shot" : "shots"} without a duration</span>}
      {noLight && <span>No Light property on shots: add one in Settings › Properties to plan by the light.</span>}
      {problems && over.map((b) => <Badge key={b.light} tone="danger" icon="warning">{lightLabel(b.light)}: {fmtLeft(b.over)} over</Badge>)}
      {problems && p.out > 0 && <Badge tone="warning" icon="alert">{p.out} {p.out === 1 ? "shot" : "shots"} out of the light</Badge>}
    </div>
  );
}

/** A row of the plan strip: where it stands on the axis and how it is drawn. */
export interface StripItem { key: string; start: number; end: number; label: string; title: string; light: Light | null; block: boolean; out: boolean }

/** The plan on the band's time axis, with the crew call marked. */
export function PlanStrip({ items, pct, call }: { items: StripItem[]; pct: (min: number) => string; call: number | null }): ComponentChildren {
  return (
    <>
      <div className="slp-plan" role="img" aria-label="The shots and blocks on the day's time axis">
        {items.map((x) => (
          <span key={x.key} title={x.title} className={cx("slp-block", x.block ? "slp-block--pause" : `slp-l--${x.light ?? "any"}`, x.out && "is-out")} style={{ left: pct(x.start), width: `calc(${pct(x.end)} - ${pct(x.start)})` }}>{x.block ? null : x.label}</span>
        ))}
      </div>
      {call != null && <span className="slp-callmark" style={{ left: pct(call) }}><b>Crew call {clockOf(call)}</b></span>}
    </>
  );
}
