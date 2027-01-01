// The Properties panel of a shot list's window (docs/features/shot-list.md): what the selected rows carry in this list
// (minutes, state), then the shots' own properties; with several selected a change goes to all of them.
import { Button, DropdownMenu, Icon, NumberInput, PropertyList, PropertyRow, PropertySection, Segmented, Select, TextInput } from "@openclapper/design";
import { clockOf, fmtAhead, localDate, MAX_BLOCK_NAME, MAX_MINUTES, rowKey, SHOT_STATES, shotRows, showDate, STATE_LABELS, type BlockRow, type ListFilter, type Plan, type ShotListDoc, type ShotListRow, type ShotState } from "@openclapper/model";
import type { FileRec } from "../api";
import { count } from "../count";
import { PropertySections } from "../propertyEditors";
import { labelOf, ownNameOf, readerOf } from "../props";
import { CoverArt } from "../shots/Cover";
import { coverOf } from "../shots/progression";
import { BLOCK_NAMES, span } from "./plan";

export function RowProperties({ list, chosen, n, doc, plan, place, files, map, projectId, short, problem, onMinutes, onState, onName, onOpen, onRemove, onBlockAfter }: {
  /** The list itself: its own properties show while no row is selected. */
  list: FileRec;
  chosen: ShotListRow[]; n: Record<ListFilter, number>; doc: ShotListDoc; plan: Plan | null; place: string | null; files: FileRec[]; map: ReadonlyMap<string, FileRec>; projectId: string;
  /** What a row is called in one word. */
  short: (r: ShotListRow) => string;
  /** What is wrong with a row's place in the day. */
  problem: (r: ShotListRow) => string | null;
  onMinutes: (keys: string[], minutes: number | null) => void; onState: (keys: string[], state: ShotState) => void; onName: (key: string, name: string) => unknown;
  onOpen: (shot: string) => void; onRemove: (keys: string[]) => void; onBlockAfter: (key: string) => void;
}) {
  if (!chosen.length) {
    return (
      <PropertyList>
        <PropertySection title="Shot list" icon="list">
          <PropertyRow label="Date" value={`${showDate(doc.date)} (${fmtAhead(doc.date, localDate())})`} />
          <PropertyRow label="Crew call" value={doc.call ?? "–"} />
          <PropertyRow label="Location" value={place ?? "–"} />
          <PropertyRow label="Shots" value={`${n.all} · ${n.left} left · ${n.done} done · ${n.skipped} skipped`} />
          {plan && <PropertyRow label="Planned" value={span(plan.total)} />}
          {plan && <PropertyRow label="Wrap" value={clockOf(plan.wrap)} />}
        </PropertySection>
        <PropertySections projectId={projectId} targets={[list]} defs={readerOf(files).defs} files={files} />
      </PropertyList>
    );
  }
  const keys = chosen.map(rowKey), one = chosen.length === 1 ? chosen[0] : null, blocks = chosen.filter((r): r is BlockRow => r.kind === "block").length;
  const shots = shotRows(chosen).map((r) => map.get(r.shot)).filter((x): x is FileRec => !!x && !x.deleted_at), shotCount = chosen.length - blocks;
  const minutes = new Set(chosen.map((r) => r.minutes)), states = new Set(chosen.map((r) => r.state)), state = states.size === 1 ? chosen[0].state : null;
  const can = blocks ? SHOT_STATES.filter((s) => s !== "skipped") : SHOT_STATES;
  const file = one ? shots[0] : undefined;
  return (
    <div className="st-info">
      <header className="st-info__head">
        {one ? <>
          {file && coverOf(file, map) && <span className="sl-art"><CoverArt f={file} files={map} /></span>}
          {one.kind === "block" ? <span className="sl-blockname"><TextInput key={keys[0]} size="sm" aria-label="Name of the block" value={one.name} required maxLength={MAX_BLOCK_NAME} onCommit={(to) => onName(keys[0], to)} />
              <DropdownMenu size="sm" variant="quiet" label="Usual names" align="end" items={BLOCK_NAMES.map((b) => ({ id: b, label: b }))} onSelect={(to) => void onName(keys[0], to)} /></span>
            : <><strong>{file ? labelOf(file) : "A shot that is gone"}</strong>{file && (ownNameOf(file) || readerOf(files).label(file) !== short(one)) && <span className="st-note">{[short(one), ownNameOf(file)].filter(Boolean).join(" · ")}</span>}</>}
        </> : <>
          {shots.some((x) => coverOf(x, map)) && <span className="sl-pile">{shots.filter((x) => coverOf(x, map)).slice(0, 4).map((x) => <span key={x.id}><CoverArt f={x} files={map} fill /></span>)}</span>}
          <strong>{[shotCount && count(shotCount, "shot"), blocks && count(blocks, "block")].filter(Boolean).join(" and ")} selected</strong>
        </>}
      </header>
      <PropertyList>
        <PropertySection title="In this list" icon="list">
          {one && problem(one) && <p className="slp-prob sl-problem"><Icon name="warning" size={14} />{problem(one)}</p>}
          <PropertyRow label="Minutes">
            <NumberInput key={keys.join()} size="sm" unit="min" step={5} min={0} max={MAX_MINUTES} commitOnBlur aria-label="Minutes" placeholder="–" style={{ width: 130 }} mixed={minutes.size > 1} value={minutes.size > 1 ? null : chosen[0].minutes}
              onChange={(m) => onMinutes(keys, Math.round(m))} onClear={() => onMinutes(keys, null)} />
          </PropertyRow>
          <PropertyRow label="State">
            {one ? <Segmented label="State" value={one.state} onChange={(s) => onState(keys, s as ShotState)} options={can.map((s) => ({ value: s, label: STATE_LABELS[s] }))} />
              : <Select size="sm" aria-label="State" value={state ?? ""} onChange={(s) => onState(keys, s as ShotState)} options={[...(state ? [] : [{ value: "", label: "Mixed", disabled: true }]), ...can.map((s) => ({ value: s as string, label: STATE_LABELS[s] }))]} />}
          </PropertyRow>
        </PropertySection>
        {shots.length > 0 && <PropertySections projectId={projectId} targets={shots} defs={readerOf(files).defs} files={files} />}
      </PropertyList>
      <div className="st-info__acts sl-acts">
        {file && <Button size="sm" icon="external" onClick={() => onOpen(file.id)}>Open</Button>}
        {one && <Button size="sm" variant="quiet" icon="hourglass" onClick={() => onBlockAfter(keys[0])}>Add a block after this</Button>}
        <Button size="sm" variant="quiet" icon="close" onClick={() => onRemove(keys)}>{one?.kind === "block" ? "Delete the block" : "Remove from the list"}</Button>
      </div>
    </div>
  );
}
