import { useState } from "preact/hooks";
import { Button, Chip, List, ListRow, Popover } from "@openclapper/design";
import type { FilterField, FilterGroup } from "@openclapper/model";
import type { FileRec } from "./api";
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
 * the saved filters, the file types and the rules; the list behind follows as they change.
 */
export function FilterMenu({ filter, fields, types, filters, matching, onGroup, onTypes, onPick, onClear, onSave }: {
  filter: FilterState;
  fields: FilterField[];
  /** The types that can be picked, where the list holds several. */
  types: readonly { type: string; plural: string }[];
  /** The project's saved filters. */
  filters: readonly FileRec[];
  /** How many files are listed now. */
  matching: number;
  onGroup: (g: FilterGroup) => void;
  onTypes: (types: string[]) => void;
  onPick: (id: string) => void;
  onClear: () => void;
  /** Saves to the filter file it came from, else as a new one; absent where no filter can be kept (the account home). */
  onSave?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { group, saved, changed } = filter, rules = ruleCount(group), on = rules > 0 || filter.types.length > 0 || !!saved;
  const name = saved ? `${labelOf(saved)}${changed ? " · changed" : ""}` : [rules && count(rules, "rule"), filter.types.length && count(filter.types.length, "type")].filter(Boolean).join(" · ");
  const toggle = (type: string) => onTypes(filter.types.includes(type) ? filter.types.filter((t) => t !== type) : [...filter.types, type]);
  return (
    <>
      <Popover open={open} onOpenChange={setOpen} maxWidth={620} trigger={<Button size="sm" variant={on ? "secondary" : "quiet"} icon="filter" selected={open || undefined} aria-label="Filter" aria-haspopup="dialog" aria-expanded={open}><span className="st-wide">Filter</span></Button>}>
        <div className="st-fmenu">
          {filters.length > 0 && <>
            <span className="st-fmenu__label">Saved filters</span>
            <List className="st-fmenu__saved">{filters.map((f) => <ListRow key={f.id} icon="filter" selected={f.id === saved?.id} tabIndex={0} onClick={() => { onPick(f.id); setOpen(false); }} onKeyDown={(e) => { if (e.key === "Enter") { onPick(f.id); setOpen(false); } }}>{labelOf(f)}</ListRow>)}</List>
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
