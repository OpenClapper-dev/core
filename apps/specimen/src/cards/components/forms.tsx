// Port of components/forms/forms.card.html.
import { Checkbox, Chip, CodeInput, ColorChooser, colorCss, Combobox, FindInput, NumberInput, NumberSlider, PasswordInput, Radio, SearchInput, Segmented, Select, Slider, Switch, TextArea, TextInput } from "@openclapper/design";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

const OPTS = [{ value: "ff", label: "Full frame" }, { value: "s35", label: "Super 35" }, { value: "mft", label: "Four Thirds" }];

/** Finding in a text, with matches and without. */
function Finds() {
  const [f, setF] = useState("anna"), [at, setAt] = useState(1), [none, setNone] = useState("zebra");
  return (
    <>
      <L>find in a text · which match, the one before and after (Enter, Shift + Enter)</L>
      <div className="r"><FindInput value={f} onChange={setF} count={5} at={at} onStep={(d) => setAt((x) => (x + d + 5) % 5)} /><FindInput value={none} onChange={setNone} count={0} at={-1} onStep={() => {}} /></div>
    </>
  );
}
/** A code from a mail or an app, one that is wrong, and a recovery code. */
function Codes() {
  const [a, setA] = useState(""), [b, setB] = useState("482 913"), [c, setC] = useState("K7Q2M-9XDPT-4HWRC");
  return (
    <>
      <L>codes · from a mail or an app, a wrong one, a recovery code</L>
      <div className="r" style={{ maxWidth: 560 }}><CodeInput value={a} onValue={setA} /><CodeInput value={b} onValue={setB} invalid /><CodeInput words value={c} onValue={setC} /></div>
    </>
  );
}
/** Fields that save (docs/design.md): the line below counts what an app would have sent. */
function Saves() {
  const [doc, setDoc] = useState<{ name: string; mm: number; colour: number | string }>({ name: "Scene 4", mm: 35, colour: "#4f6bd8" });
  const [sent, setSent] = useState(0);
  const [live, setLive] = useState<number | string | null>(null);
  const save = (c: Partial<typeof doc>) => { setDoc((d) => ({ ...d, ...c })); setSent((n) => n + 1); };
  return (
    <>
      <L>fields that save · on blur and Enter, Esc restores; the picker when it is let go</L>
      <div className="r"><TextInput value={doc.name} required aria-label="Name" onCommit={(name) => save({ name })} style={{ width: 132 }} /><NumberInput commitOnBlur value={doc.mm} unit="mm" min={1} onChange={(mm) => save({ mm })} style={{ width: 96 }} /></div>
      <div style={{ maxWidth: 260 }}><ColorChooser value={doc.colour} label="Colour" onInput={setLive} onChange={(colour) => { setLive(null); save({ colour }); }} /></div>
      <p className="oc-tnum"><i style={{ display: "inline-block", width: 12, height: 12, background: colorCss(live ?? doc.colour) }} /> {doc.name} · {doc.mm} mm · {sent} saved</p>
    </>
  );
}

function Demo() {
  const [n, setN] = useState(24);
  const [q, setQ] = useState("");
  const [v, setV] = useState("grid");
  const [c, setC] = useState(true);
  const [s, setS] = useState(40);
  const [o, setO] = useState("s35");
  const w = { width: 132 };
  return (
    <div>
      <L>text · hover · focus · invalid · disabled</L>
      <div className="r"><TextInput placeholder="Name" style={w} /><TextInput defaultValue="Focus" className="is-focus" style={w} /><TextInput defaultValue="Scene 4/" invalid style={w} /><TextInput defaultValue="Disabled" disabled style={w} /></div>
      <L>number with unit · password · search</L>
      <div className="r"><NumberInput value={n} onChange={setN} unit="mm" min={1} style={{ width: 96 }} /><NumberInput mixed commitOnBlur value={null} unit="mm" onChange={() => {}} onClear={() => {}} style={{ width: 110 }} /><PasswordInput defaultValue="secret12" style={w} /><SearchInput value={q} onChange={setQ} kbd="Ctrl + F" style={{ width: 184 }} /></div>
      <Finds />
      <Codes />
      <L>select · combobox (cursor outline, chosen check)</L>
      <div className="r" style={{ alignItems: "flex-start", marginBottom: 116 }}><Select options={OPTS} value={o} onChange={setO} style={w} /><Combobox options={OPTS} value={o} onChange={setO} defaultOpen style={{ width: 150 }} /></div>
      <L>checkbox · radio · switch</L>
      <div className="r" style={{ gap: 14 }}><Checkbox checked={c} onChange={setC}>On</Checkbox><Checkbox checked={false} onChange={() => {}}>Off</Checkbox><Checkbox indeterminate checked={false} onChange={() => {}}>Mixed</Checkbox><Checkbox checked disabled onChange={() => {}}>Disabled</Checkbox></div>
      <div className="r" style={{ gap: 14 }}><Radio name={"r" + Math.random()} value="a" checked onChange={() => {}}>Fill</Radio><Radio value="b" checked={false} onChange={() => {}}>Fit</Radio><Switch checked={c} onChange={setC}>Grid</Switch><Switch checked={false} onChange={() => {}}>Off</Switch><Switch checked disabled onChange={() => {}}>Disabled</Switch></div>
      <L>segmented · chips (choice, removable)</L>
      <div className="r"><Segmented label="View" value={v} onChange={setV} options={[{ value: "grid", label: "Grid", icon: "grid" }, { value: "list", label: "List", icon: "list" }, { value: "map", label: "Map", icon: "map" }]} /></div>
      <div className="r"><Chip selected>Day</Chip><Chip>Night</Chip><Chip disabled>Dusk</Chip><Chip onRemove={() => {}} icon="tag">Exterior</Chip></div>
      <L>slider · text area</L>
      <div className="r"><Slider value={s} onChange={setS} style={{ width: 130 }} /><Slider value={60} disabled style={{ width: 90 }} /></div>
      <div className="r" style={{ width: 280 }}><NumberSlider label="Opacity" min={0} max={1} step={0.01} factor={100} unit="%" value={s / 100} onChange={(v) => setS(Math.round(v * 100))} /></div>
      <TextArea rows={2} placeholder="Notes" />
      <Saves />
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
