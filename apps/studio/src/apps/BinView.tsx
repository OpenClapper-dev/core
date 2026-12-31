import { useMemo, useRef, useState } from "preact/hooks";
import { BAR_GAP, EmptyState, Highlight, PropertyList, PropertyRow, PropertySection, SearchInput, Table, menuEntries, type AppFrameProps, type CommandEntry, type CommandMenu } from "@openclapper/design";
import { binDaysLeft, matchesSearch } from "@openclapper/model";
import type { FileRec, Root } from "../api";
import { useFileArt } from "../fileArt";
import { kindOf } from "../fileKinds";
import { cameOrWent } from "../fileOps";
import { Frame } from "../Frame";
import * as store from "../files";
import { confirm, contextMenu, toast, toastError } from "../hosts";
import { count } from "../count";
import { bind, useKeys } from "../keys";
import { keyFor } from "../shortcuts";
import { appSlate } from "./registry";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
/** Empty a root's bin after asking once. */
export async function emptyBin(root: Root, n: number) {
  if (!n) return;
  if (!(await confirm({ title: "Empty the recycle bin?", message: `${count(n, "entry", "entries")} and what went with ${n === 1 ? "it" : "them"} are deleted for good.`, confirmLabel: "Empty the recycle bin", danger: true }))) return;
  try { await store.emptyBin(root); toast("The recycle bin is empty"); } catch (e) { toastError(e); }
}

/** A root's recycle bin in a window of its own. */
export function BinView({ root }: { root: Root }) {
  const { frame, list } = useBin(root, true);
  return <Frame app="bin" bar={BIN_BAR} {...frame}>{list}</Frame>;
}

/** The button a bin starts with. */
export const BIN_BAR = [BAR_GAP, "restore"];
/** What an app's frame shows for the bin: its menus, its search and its status line. */
type BinFrame = Required<Pick<AppFrameProps, "slate" | "name" | "search" | "status">> & { menus: CommandMenu[] };
/**
 * What is in a root's recycle bin, newest first: where each entry was, when it was deleted and how
 * long it stays. Restoring puts an entry back where it was, with everything that went along, and
 * back everywhere it was used. In parts, since Files shows it among its own panels: what goes into the
 * frame, the list, what is selected, and a fresh start. `shown`: the keys are the bin's.
 */
export function useBin(root: Root, shown: boolean): { frame: BinFrame; list: preact.ComponentChildren; inspector: preact.ComponentChildren; restart: () => void } {
  const { files, bin } = store.useRoot(root);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const search = useRef<HTMLDivElement>(null);
  const live = useMemo(() => store.byId(files ?? []), [files]);
  const art = useFileArt(files, live);
  const entries = (bin ?? []).filter((f) => matchesSearch(q, [f.name]));
  const chosen = (sel.length ? sel : cur ? [cur] : []).filter((id) => entries.some((f) => f.id === id));

  const restore = async (ids: string[]) => {
    if (!ids.length) return;
    try {
      const back = (bin ?? []).filter((f) => ids.includes(f.id)), r = await store.restore(root, ids);
      cameOrWent(root, back);
      setSel([]); setCur(null);
      toast(`${ids.length === 1 ? `“${bin?.find((f) => f.id === ids[0])?.name ?? "It"}”` : count(ids.length, "entry", "entries")} restored${r.to_top.length ? `; ${r.to_top.length === ids.length ? "to the top level, its folder is gone" : `${r.to_top.length} to the top level`}` : ""}`);
    } catch (e) { toastError(e); }
  };
  const purge = async (ids: string[]) => {
    if (!ids.length) return;
    const one = ids.length === 1 ? bin?.find((f) => f.id === ids[0]) : null;
    if (!(await confirm({ title: one ? `Delete “${one.name}” for good?` : `Delete ${count(ids.length, "entry", "entries")} for good?`, confirmLabel: "Delete permanently", danger: true }))) return;
    try { await store.purge(root, ids); setSel([]); setCur(null); } catch (e) { toastError(e); }
  };
  useKeys(bind("bin", {
    search: () => search.current?.querySelector("input")?.focus(),
    all: () => setSel(entries.map((f) => f.id)),
    restore: () => void restore(chosen),
    purge: () => void purge(chosen),
  }), shown);

  const wasIn = (f: FileRec) => (f.internal_of ? "Inside another file" : f.container ? live.get(f.container)?.name ?? "A folder that is gone" : "Top level");
  const stays = (f: FileRec) => { const days = binDaysLeft(f.deleted_at!); return days === 0 ? "due" : `${days} d`; };
  /** What can be done with entries: in File for what is selected, and in a row's context menu. */
  const acts = (ids: string[]): CommandEntry[] => [
    { id: "restore", label: "Restore", icon: "history", kbd: keyFor("bin", "restore"), disabled: !ids.length, button: { text: true }, run: () => void restore(ids) }, "-",
    { id: "purge", label: "Delete permanently…", icon: "trash", kbd: keyFor("bin", "purge"), danger: true, disabled: !ids.length, run: () => void purge(ids) },
  ];
  const rowMenu = (id: string, e: MouseEvent) => {
    if (!chosen.includes(id)) { setSel([id]); setCur(id); }
    contextMenu(e, menuEntries(acts(chosen.includes(id) ? chosen : [id])));
  };
  const one = chosen.length === 1 ? entries.find((f) => f.id === chosen[0]) : undefined;
  return {
    restart: () => { setQ(""); setSel([]); setCur(null); },
    frame: {
      slate: appSlate("bin"), name: "Recycle bin",
      search: <span ref={search}><SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 170 }} /></span>,
      menus: [
        { id: "file", label: "File", entries: [
          ...acts(chosen),
          { id: "empty", label: "Empty the recycle bin…", danger: true, disabled: !(bin ?? []).length, run: () => void emptyBin(root, (bin ?? []).length) },
        ] },
        { id: "edit", label: "Edit", entries: [{ id: "all", label: "Select everything listed", icon: "check", kbd: keyFor("bin", "all"), disabled: !entries.length, run: () => setSel(entries.map((f) => f.id)) }] },
      ],
      status: <>{count(entries.length, "entry", "entries")}{chosen.length > 0 && <> · <strong>{chosen.length} selected</strong></>}</>,
    },
    inspector: one ? (
      <PropertyList>
        <PropertySection title={one.name} icon={kindOf(one.type).glyph}>
          <PropertyRow label="Type" value={kindOf(one.type).label} />
          <PropertyRow label="Was in" value={wasIn(one)} overflow="truncate" />
          <PropertyRow label="Deleted" value={when(one.deleted_at!)} />
          <PropertyRow label="Stays" value={stays(one)} />
        </PropertySection>
      </PropertyList>
    ) : <EmptyState icon="trash" title={chosen.length ? `${chosen.length} selected` : "Recycle bin"}>{chosen.length ? "" : count(entries.length, "entry", "entries")}</EmptyState>,
    list: (
      <div className="st-scroll">
        {!bin ? null : !entries.length ? <EmptyState icon={q ? "search" : "trash"} title={q ? `Nothing matches “${q}”` : "The recycle bin is empty"}>{q ? "" : "What is deleted stays here for 30 days."}</EmptyState> : (
          <Table selectable selected={sel} onSelect={setSel} cursor={cur ?? undefined} onCursor={setCur} onOpen={(id) => void restore([id])} rowProps={(id) => ({ onContextMenu: (e: MouseEvent) => rowMenu(id, e) })}
            columns={[{ key: "name", label: "Name" }, { key: "type", label: "Type" }, { key: "was", label: "Was in" }, { key: "when", label: "Deleted", mono: true }, { key: "left", label: "Stays", numeric: true }]}
            rows={entries.map((f) => {
              return {
                id: f.id,
                name: <span className="st-name">{art.icon(f)}<Highlight text={f.name} query={q} />{!!f.binned_with && <span className="st-note"> · with {count(f.binned_with, "file")}</span>}</span>,
                type: kindOf(f.type).label,
                was: wasIn(f),
                when: when(f.deleted_at!),
                left: stays(f),
              };
            })} />
        )}
      </div>
    ),
  };
}
