// Port of components/actions/actions.card.html.
import { useState } from "preact/hooks";
import { Button, Link, ToggleButton, type ButtonProps } from "@openclapper/design";
import { L, Pair } from "../../kit";

const VARIANTS = [["secondary", "Secondary"], ["primary", "Primary"], ["quiet", "Quiet"], ["danger", "Danger"]] as const;
/** Every state of every variant, held: the pointer and the keys show the same ones. */
const STATES: [string, Partial<ButtonProps>][] = [["Rest", {}], ["Hover", { className: "is-hover" }], ["Focus", { className: "is-focus" }], ["Pressed", { className: "is-pressed" }], ["Open", { "aria-haspopup": "menu", "aria-expanded": true, iconAfter: "chevron-down" }], ["Selected", { selected: true }], ["Disabled", { disabled: true }]];

function Toggles({ tone }: { tone: "accent" | "record" }) {
  const [on, setOn] = useState(true);
  return (
    <div className="r" data-states={`toggle-${tone}`} style={{ flexWrap: "wrap" }}>
      <ToggleButton size="sm" tone={tone} on={on} onChange={setOn}>{tone === "record" ? "Record" : "Focus assist"}</ToggleButton>
      <ToggleButton size="sm" tone={tone} on={false} onChange={() => {}}>Off</ToggleButton>
      {[["On", ""], ["Hover", "is-hover"], ["Focus", "is-focus"], ["Pressed", "is-pressed"]].map(([label, c]) => <ToggleButton key={label} size="sm" tone={tone} on className={c} onChange={() => {}}>{label}</ToggleButton>)}
      <ToggleButton size="sm" tone={tone} on disabled onChange={() => {}}>On, disabled</ToggleButton>
    </div>
  );
}

function Demo() {
  return (
    <div>
      <L>variants</L>
      <div className="r"><Button>Secondary</Button><Button variant="primary" icon="plus">Primary</Button><Button variant="quiet">Quiet</Button><Button variant="danger" icon="trash">Delete</Button></div>
      <L>states · open is while its menu shows</L>
      {VARIANTS.map(([variant, name]) => <div key={variant} className="r" data-states={variant} style={{ flexWrap: "wrap" }}>{STATES.map(([label, props]) => <Button key={label} size="sm" variant={variant} {...props}>{label === "Rest" ? name : label}</Button>)}</div>)}
      <L>toggle buttons · on is filled and ticked, a recording red</L>
      {(["accent", "record"] as const).map((tone) => <Toggles key={tone} tone={tone} />)}
      <L>loading · disabled</L>
      <div className="r"><Button variant="primary" loading>Saving</Button><Button disabled>Disabled</Button><Button variant="primary" disabled>Disabled</Button></div>
      <L>icon-only · sizes 24, 28, 36</L>
      <div className="r"><Button variant="quiet" icon="grid" label="Grid" /><Button icon="more" label="More" /><Button size="sm">Small</Button><Button>Medium</Button><Button size="lg">Large</Button></div>
      <L>link</L>
      <div className="r" style={{ gap: 14 }}><Link href="#">Link</Link><Link href="#" className="is-hover">Hover</Link><Link href="#" external>External</Link><Link disabled>Disabled</Link></div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
