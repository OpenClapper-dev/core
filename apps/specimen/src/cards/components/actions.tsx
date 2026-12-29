// Port of components/actions/actions.card.html.
import { Button, Link, type ButtonProps } from "@openclapper/design";
import { L, Pair } from "../../kit";

const VARIANTS = [["secondary", "Secondary"], ["primary", "Primary"], ["quiet", "Quiet"], ["danger", "Danger"]] as const;
/** Every state of every variant, held: the pointer and the keys show the same ones. */
const STATES: [string, Partial<ButtonProps>][] = [["Rest", {}], ["Hover", { className: "is-hover" }], ["Focus", { className: "is-focus" }], ["Pressed", { className: "is-pressed" }], ["Open", { "aria-haspopup": "menu", "aria-expanded": true, iconAfter: "chevron-down" }], ["Selected", { selected: true }], ["Disabled", { disabled: true }]];

function Demo() {
  return (
    <div>
      <L>variants</L>
      <div className="r"><Button>Secondary</Button><Button variant="primary" icon="plus">Primary</Button><Button variant="quiet">Quiet</Button><Button variant="danger" icon="trash">Delete</Button></div>
      <L>states · open is while its menu shows</L>
      {VARIANTS.map(([variant, name]) => <div key={variant} className="r" data-states={variant} style={{ flexWrap: "wrap" }}>{STATES.map(([label, props]) => <Button key={label} size="sm" variant={variant} {...props}>{label === "Rest" ? name : label}</Button>)}</div>)}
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
