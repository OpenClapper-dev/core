// Naming in place (#587; docs/design.md, "Naming").
import { AppIcon, FileCard, FileGrid, FileTile, Icon, NameEdit, Table, useNameClick, type IconName } from "@openclapper/design";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

const FILES: { id: string; name: string; glyph: IconName; color: number }[] = [{ id: "a", name: "Scouting", glyph: "folder", color: 5 }, { id: "b", name: "Shot 012", glyph: "film-frame", color: 1 }, { id: "c", name: "Harbour at dawn, wide", glyph: "brush", color: 7 }];

/** The field with an error, standing still: a real one has the focus, and a page has only one. */
const Refused = ({ children }: { children: string }) => <span className="oc-nameedit is-invalid"><input className="oc-nameedit__el" aria-label="Refused name" value={children} readOnly tabIndex={-1} /></span>;

function Demo() {
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(FILES.map((f) => [f.id, f.name])));
  const [sel, setSel] = useState("row-b");
  const [at, setAt] = useState<string | null>(null);
  const click = useNameClick(setAt);
  // One name is taken here, as a server may refuse one: after a moment, at the field.
  const save = (id: string) => (to: string) => new Promise<void>((done, no) => setTimeout(() => { if (to.toLowerCase() === "taken") no(new Error("this name is taken")); else { setNames((n) => ({ ...n, [id]: to })); done(); } }, 300));
  const edit = (key: string, id: string): ComponentChildren => (at === key ? <NameEdit name={names[id]} check={(v) => (v.length > 40 ? "At most 40 characters" : null)} onSave={save(id)} onDone={() => setAt(null)} /> : undefined);
  const on = (key: string) => ({ onClick: (e: MouseEvent) => { click(e, key, sel === key); setSel(key); }, onKeyDown: (e: KeyboardEvent) => { if (e.key === "F2") { e.preventDefault(); setAt(key); } } });
  const icon = (f: (typeof FILES)[number], size: number) => <AppIcon kind={f.glyph === "folder" ? "folder" : "file"} glyph={f.glyph} color={f.color} size={size} />;
  const inRow = (art: ComponentChildren, name: ComponentChildren) => <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>{art}{name}</span>;
  return (
    <div>
      <L>click a selected name again after a pause (or F2 on a card or icon) · Enter, Tab, a click outside save · Esc, a blank name: as it was · “taken” is refused, more than 40 characters too</L>
      <div style={{ marginBottom: 12 }}>
        <Table selected={[sel.replace("row-", "")]} onSelect={([id]) => setSel(`row-${id}`)} rowProps={(id) => ({ onClick: on(`row-${id}`).onClick })} columns={[{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 90 }]}
          rows={FILES.map((f) => ({ id: f.id, name: inRow(icon(f, 20), edit(`row-${f.id}`, f.id) ?? <span data-filename>{names[f.id]}</span>), type: "File" }))} />
      </div>
      <FileGrid style={{ padding: 0, marginBottom: 12 }}>
        {FILES.map((f) => <FileCard key={f.id} name={names[f.id]} meta="File" art={icon(f, 48)} selected={sel === `card-${f.id}`} nameEdit={edit(`card-${f.id}`, f.id)} {...on(`card-${f.id}`)} />)}
      </FileGrid>
      <div className="r" style={{ alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
        {FILES.map((f) => <FileTile key={f.id} name={names[f.id]} icon={icon(f, 36)} selected={sel === `tile-${f.id}`} nameEdit={edit(`tile-${f.id}`, f.id)} {...on(`tile-${f.id}`)} />)}
      </div>
      <L>refused: what is wrong stands under the field, which stays open · row, card, icon</L>
      <div style={{ marginBottom: 4 }}><Table columns={[{ key: "name", label: "Name" }]} rows={[{ id: "x", name: inRow(icon(FILES[1], 20), <Refused>Taken</Refused>) }]} /></div>
      <div className="oc-nameedit__error" style={{ marginBottom: 12 }}><Icon name="warning" size={14} />This name is taken</div>
      <div className="r" style={{ alignItems: "flex-start", gap: 24 }}>
        <FileCard style={{ width: 140 }} selected name="Taken" meta="Shot" art={icon(FILES[1], 48)} nameEdit={<Refused>Taken</Refused>} />
        <FileTile selected name="Taken" icon={icon(FILES[1], 36)} nameEdit={<Refused>Taken</Refused>} />
      </div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
