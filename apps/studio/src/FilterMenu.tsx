import { Button, Chip, List, ListRow, Popover, type IconName } from "@openclapper/design";
import type { FilterField, FilterGroup } from "@openclapper/model";
import type { FileRec } from "./api";
import type { ReadyFilter } from "./browser";
import { kindOf } from "./fileKinds";
import { count } from "./count";
import { FilterBuilder, ruleCount } from "./FilterBuilder";
import { labelOf } from "./props";

/** The filter in force in a file browser: rules and file types, from a saved filter or made here. */
export interface FilterState {
  group: FilterGroup;
  types: readonly string[];
  /** The filter file it was opened from; `changed`: it is no longer as saved. */
  saved: FileRec | null;
  changed: boolean;
  /** There is something to save: a change, or a search text by itself. */
  savable: boolean;
}

/**
 * The Filter button of a file browser and, beside it, the filter in force as a chip to remove (#574). The button opens
 * the filters that are ready to pick, the saved ones, the file types and the rules; the list behind follows as they change.
 */
export function FilterMenu({ filter, fields, types, ready = [], filters, matching, onGroup, onTypes, onPick, onReady, onClear, onSave, open, onOpen: setOpen }: {
  /** Whether it is open: View › Filter… opens it too. */
  open: boolean; onOpen: (open: boolean) => void;
  filter: FilterState;
  fields: FilterField[];
  /** The types that can be picked, where the list holds several. */
  types: readonly { type: string; plural: string }[];
  /** What the window the browser is docked in suggests. */
  ready?: readonly ReadyFilter[];
  /** The project's saved filters. */
  filters: readonly FileRec[];
  /** How many files are listed now. */
  matching: number;
  onGroup: (g: FilterGroup) => void;
  onTypes: (types: string[]) => void;
  onPick: (id: string) => void;
  onReady: (r: ReadyFilter) => void;
  onClear: () => void;
  /** Saves to the filter file it came from, else as a new one; absent where no filter can be kept (the account home). */
  onSave?: () => void;
}) {
  const { group, saved, changed } = filter, rules = ruleCount(group), on = rules > 0 || filter.types.length > 0 || !!saved;
  // Picked from the menu or built the same by hand: it has the ready one's name as long as its rules are those.
  const as = saved || filter.types.length ? undefined : ready.find((r) => JSON.stringify(r.group) === JSON.stringify(group));
  const name = as ? as.label : saved ? `${labelOf(saved)}${changed ? " · changed" : ""}` : [rules && count(rules, "rule"), filter.types.length === 1 ? `Type: ${kindOf(filter.types[0]).label}` : filter.types.length && count(filter.types.length, "type")].filter(Boolean).join(" · ");
  const row = (id: string, icon: IconName, label: string, on: boolean, pick: () => void, sub?: string) => {
    const go = () => { pick(); setOpen(false); };
    return <ListRow key={id} icon={icon} meta={sub} selected={on} tabIndex={0} onClick={go} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }}>{label}</ListRow>;
  };
  const toggle = (type: string) => onTypes(filter.types.includes(type) ? filter.types.filter((t) => t !== type) : [...filter.types, type]);
  return (
    <>
      <Popover open={open} onOpenChange={setOpen} maxWidth={620} trigger={<Button size="sm" variant={on ? "secondary" : "quiet"} icon="filter" aria-label="Filter" aria-haspopup="dialog" aria-expanded={open}><span className="st-wide">Filter</span></Button>}>
        <div className="st-fmenu">
          {ready.length > 0 && <List>{ready.map((r) => row(r.id, r.icon, r.label, r === as, () => onReady(r), r.sub))}</List>}
          {filters.length > 0 && <>
            <span className="st-fmenu__label">Saved filters</span>
            <List className="st-fmenu__saved">{filters.map((f) => row(f.id, "filter", labelOf(f), f.id === saved?.id, () => onPick(f.id)))}</List>
          </>}
          {types.length > 1 && <>
            <span className="st-fmenu__label">File types</span>
            <div className="st-fmenu__types">{types.map((t) => <Chip key={t.type} selected={filter.types.includes(t.type)} onToggle={() => toggle(t.type)}>{t.plural}</Chip>)}</div>
          </>}
          <FilterBuilder group={group} fields={fields} onChange={onGroup} />
          <div className="st-fmenu__foot">
            <span className="st-note">{count(matching, "file")} match{matching === 1 ? "es" : ""}</span>
            <span style={{ flex: 1 }} />
            {on && <Button size="sm" variant="quiet" onClick={onClear}>{saved ? "Close the filter" : "Clear"}</Button>}
            {onSave && <Button size="sm" variant="primary" icon="save" disabled={!filter.savable} onClick={onSave}>{saved ? "Save" : "Save as a filter"}</Button>}
          </div>
        </div>
      </Popover>
      {on && <Chip className="st-fchip" icon="filter" title={name} onRemove={onClear}><span>{name}</span></Chip>}
    </>
  );
}
