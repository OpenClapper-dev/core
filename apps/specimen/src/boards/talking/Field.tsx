// Row 1 of the board: the rich-text field by itself, in every state it has, and how its text reads.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { DragCard, DragLabel, Icon, Kbd, List, ListRow, Radio, Switch, dragKind, dragThing, useDropTargets, cx } from "@openclapper/design";
import { keyLabel } from "@studio/shortcuts";
import { THINGS, thing } from "./data";
import { Col, Cols, FileArt, Stage } from "./kit";
import { FORMATS, FileRef, Mention, RefCard, Rich, RichField, Ticks, sendKey, slot, tickList, type FieldProps } from "./Rich";

/** The field by itself. */
export const field = (p: FieldProps & { says?: ComponentChildren } = {}) => function Field() {
  const { says, ...rest } = p;
  return <Stage narrow says={says}><RichField {...rest} /></Stage>;
};

const ALL = `<p>The pier works for ${slot("file", "s12a")}: <b>bold</b>, <i>italic</i>, <strike>struck through</strike>, <code>code</code> and a <a href="https://example.org">link</a>.</p>`
  + "<blockquote>A quote, for what somebody else said.</blockquote>"
  + "<ul><li>A bulleted list</li><li>with two lines</li></ul><ol><li>A numbered list</li><li>that counts by itself</li></ol>"
  + tickList([["Ask the harbour office", true], ["Book the generator"]])
  + `<p>${slot("person", "jonas")} can you look at ${slot("file", "plan")}?</p>`;

/** Every format in the field, and beside it the key of each: from the shortcut table's new scope. */
export function Formats() {
  return (
    <div className="tk-stage tk-split">
      <div><p className="tk-says">The field works: select words and press a button or its key.</p><RichField initial={ALL} hint /></div>
      <table className="tk-keys-table">
        <thead><tr><th>Format</th><th>Key</th><th>Or type</th></tr></thead>
        <tbody>
          {FORMATS.map((f) => <tr key={f.id}><th>{f.label}</th><td><Kbd keys={keyLabel(f.key)} /></td><td>{f.typed ?? (f.id === "bold" ? "**bold**" : f.id === "italic" ? "_italic_" : f.id === "strike" ? "~struck~" : "")}</td></tr>)}
          <tr><th>Mention somebody</th><td><Kbd keys="@" /></td><td>@ and the name</td></tr>
          <tr><th>Refer to a file</th><td><Kbd keys="#" /></td><td># and words of its label</td></tr>
          <tr><th>Send</th><td><Kbd keys={sendKey("enter")} /></td><td /></tr>
          <tr><th>New line</th><td><Kbd keys={keyLabel("Shift+Enter")} /></td><td /></tr>
        </tbody>
      </table>
    </div>
  );
}

const TODO = [{ text: "Ask the harbour office for the permit", by: "lena", at: "30 Dec, 16:20" }, { text: <>Book the generator for <FileRef id="s12a" /></>, by: "anna", at: "yesterday, 09:05" }, { text: "Mark the lamp posts on the plan" }, { text: "Send the call sheet" }];
/** A tick-box list as it reads: where one can write, who ticked and when, and where one can only read. */
export function TickLists() {
  return (
    <div className="tk-stage"><Cols>
      <Col title="In a thread or in chat">
        <p className="tk-says">Everybody who can write there ticks, a viewer too. The boxes work.</p>
        <Rich><p>Before the recce:</p><Ticks items={TODO} /></Rich>
      </Col>
      <Col title="Who ticked, and when">
        <p className="tk-says">Where the pointer rests on a ticked box.</p>
        <Rich><p>Before the recce:</p><Ticks items={TODO} tip={1} /></Rich>
      </Col>
      <Col title="In a description, for somebody who only reads the file">
        <p className="tk-says">The description is part of the file, so its boxes are the editors'.</p>
        <Rich><p>Before the recce:</p><Ticks items={TODO} why="You can only read this file" tip={2} /></Rich>
      </Col>
    </Cols></div>
  );
}

const LINK = "https://studio.example.org/#/file/lamp";
/** A pasted link of a file: what is pasted, and what the field makes of it. The field below takes the link. */
export function Pasted() {
  return (
    <div className="tk-stage"><Cols n={2}>
      <Col title="Copied in the Studio: File › Copy link">
        <p className="tk-says">Select it, copy it, and paste it into the field.</p>
        <p className="tk-url">{LINK}</p>
        <RichField placeholder="Paste the link here" initial="<p>The lamp is too bright in&nbsp;</p>" bar="none" />
      </Col>
      <Col title="Pasted: the file, not its address">
        <p className="tk-says">Any other link stays a link.</p>
        <div className="tk-field-wrap"><div className="tk-field"><div className="tk-field__text tk-rich"><p>The lamp is too bright in <FileRef id="lamp" /> </p></div></div>
          <p className="tk-field__note">The link is shown as the file. <button type="button" className="tk-linkbtn">Keep it as a link</button></p></div>
      </Col>
    </Cols></div>
  );
}

const FILES = dragKind<string>("talking-file");
/** Files dragged into the field: the rows at the left are dragged with the design system's drag, the field takes them. */
export function Dropped() {
  const drops = useDropTargets(), [ids, setIds] = useState<string[]>(["s12a"]);
  const html = `<p>For tomorrow: ${ids.map((id) => slot("file", id)).join(" ")} </p>`;
  return (
    <div className="tk-stage tk-split tk-split--drop">
      <div>
        <p className="tk-says">Drag a file into the field.</p>
        <List>{["lamp", "plan", "pier4", "mara", "recce"].map((id) => { const t = thing(id); return <ListRow key={id} size="lg" leading={<FileArt t={t} size={24} />} meta={t.where} onPointerDown={(e: PointerEvent) => dragThing(e, () => FILES.of(id, { icon: <FileArt t={t} size={20} />, name: t.label }))}>{t.label}</ListRow>; })}</List>
      </div>
      <div>
        <p className="tk-says">The field, with the drag as it is over it.</p>
        <RichField key={ids.join()} initial={html} dropping={drops.over === "field"}
          rest={drops.target("field", { takes: (d) => (FILES.in(d) ? "Add to the text" : null), onDrop: (d) => { const id = FILES.in(d); if (id) setIds((l) => [...l, id]); } })} />
        <div className="tk-dragpose"><DragCard icon={<FileArt t={thing("lamp")} size={20} />} name="Pier, lamp" /><DragLabel says="Add to the text" /></div>
        <p className="tk-says">What the field does not take, a panel dragged by its tab for one:</p>
        <div className="tk-dragpose tk-dragpose--still"><DragCard icon={<Icon name="info" />} name="Properties" /><DragLabel says={null} /></div>
      </div>
    </div>
  );
}

const Line = ({ label, children }: { label: string; children: ComponentChildren }) => <div className="tk-refline"><span className="tk-quiet">{label}</span><Rich><p>{children}</p></Rich></div>;
/** The inline reference by type, and the states it has. */
export function Refs() {
  return (
    <div className="tk-stage"><Cols n={2}>
      <Col title="By type">
        <Line label="Shot, with its ID">We start with <FileRef id="s12a" /> at the blue hour.</Line>
        <Line label="Photo">The lamp in <FileRef id="lamp" /> is too bright.</Line>
        <Line label="Sketch">See <FileRef id="plan" /> for the positions.</Line>
        <Line label="Location">Parking at <FileRef id="pier4" /> is behind the shed.</Line>
        <Line label="Person, with who they play"><FileRef id="mara" /> has a fitting on the 8th.</Line>
        <Line label="Board">The colours are on <FileRef id="look" />.</Line>
        <Line label="Folder">Everything from the recce is in <FileRef id="recce" />.</Line>
        <Line label="Shot list"><FileRef id="day2" /> moved by an hour.</Line>
        <Line label="Scene, with its number">Is <FileRef id="sc14" /> still in?</Line>
      </Col>
      <Col title="States">
        <Line label="Renamed since: the label of now">Can <FileRef id="dusk" /> move to Thursday?</Line>
        <Line label="In the recycle bin">We lost <FileRef id="ramp" /> on the way.</Line>
        <Line label="Deleted for good">It was in <FileRef id="old" /> as well.</Line>
        <Line label="The reader has no access to it">The budget is in <FileRef id="secret" />.</Line>
        <Line label="A long label is cut, and whole in its card">We meet at <FileRef id="shed" /> at six.</Line>
        <Line label="A person mentioned · oneself · somebody who left">Thanks <Mention id="jonas" />, <Mention id="ida" /> and <Mention id="emre" />.</Line>
        <Line label="Everybody of the conversation"><Mention id="everyone" /> call time is 14:00.</Line>
        <Line label="With the keys: the focus is on it, Enter opens it"><span className="tk-ref is-focus"><FileArt t={thing("s14")} /><span className="tk-ref__state">14</span><span className="tk-ref__name">Elsa finds the key</span></span></Line>
      </Col>
    </Cols></div>
  );
}

/** The hover card of a few types and states, open. */
export function Cards() {
  return (
    <div className="tk-stage tk-cards">
      {["s12a", "lamp", "mara", "pier4", "dusk", "ramp", "old", "secret"].map((id) => <div key={id} className={cx("tk-cardpose")}><RefCard t={THINGS.find((t) => t.id === id)!} /></div>)}
    </div>
  );
}

const LONG = `<p>${"The harbour office wants every vehicle listed by plate and driver before the night, and the list has to be with them two working days ahead. ".repeat(12)}</p>`;
/** The field at its longest: it grows to a third of its window and scrolls; the count shows near the end; past it nothing is sent. */
export function Longest() {
  return (
    <div className="tk-stage"><Cols n={2}>
      <Col title="Near the most it takes"><p className="tk-says">The count shows from nine tenths on.</p><RichField initial={LONG} max={1800} /></Col>
      <Col title="Past it"><p className="tk-says">Send is off, and the field says by how much.</p><RichField initial={LONG} max={1500} /></Col>
    </Cols></div>
  );
}

/** Which key sends: the default and the other way, with the setting that chooses. */
export function Sending() {
  const [send, setSend] = useState<"enter" | "ctrl">("enter"), [bar, setBar] = useState(true);
  return (
    <div className="tk-stage"><Cols n={2}>
      <Col title="The field, as the setting says">
        <p className="tk-says">Ctrl + Enter always sends. In a list Enter makes the next line.</p>
        <RichField key={send + bar} send={send} bar={bar ? "full" : "none"} hint initial="<p>See you at six.</p>" />
      </Col>
      <Col title="Settings › Chat">
        <div className="tk-setting">
          <strong>Enter</strong>
          <Radio name="tk-send" value="enter" checked={send === "enter"} onChange={() => setSend("enter")}>Sends the message</Radio>
          <Radio name="tk-send" value="ctrl" checked={send === "ctrl"} onChange={() => setSend("ctrl")}>Makes a new line ({sendKey("ctrl")} sends)</Radio>
        </div>
        <div className="tk-setting"><Switch checked={bar} onChange={setBar}>Formatting buttons under the field</Switch></div>
      </Col>
    </Cols></div>
  );
}
