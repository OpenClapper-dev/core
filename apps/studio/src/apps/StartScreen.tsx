import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, Button, EmptyState, FileCard, FileGrid, SearchInput, Spinner, Toolbar, ToolbarSpacer } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { appFor, appSlate } from "./registry";
import type { FileRec } from "../api";
import * as store from "../files";
import { useNaming } from "../naming";
import { labelOf, namesOf, ownNameOf } from "../props";
import { useFileArt } from "../fileArt";
import { kindOf } from "../fileKinds";
import { contextMenu } from "../hosts";
import { keyFor } from "../shortcuts";
import * as wm from "../wm/wm";

/**
 * What a per-file app shows when it is opened without a file (#426), as a desktop program's start
 * screen: the project's files of its type to open in this window, and New. Opening one turns this
 * window into that file's window; one already open elsewhere comes to the front instead. A file is
 * renamed here too (right-click or F2) and a new one named, on its card (#587), so neither has to be looked up in Files.
 */
export function StartScreen({ winId, projectId, type, setTitle, setRoute, extra, canCreate = true, action }: {
  winId: string; projectId: string; type: string; setTitle: (t: string) => void; setRoute: (r: string) => void;
  /** Cards before the files (the master timeline in Timeline). */
  extra?: ComponentChildren;
  canCreate?: boolean;
  /** A button next to New (Import photos in Photo). */
  action?: ComponentChildren;
}) {
  const { files } = store.useRoot({ project: projectId });
  const map = useMemo(() => store.byId(files ?? []), [files]);
  const art = useFileArt(files, map);
  const kind = kindOf(type);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  const naming = useNaming(pane, map, (f) => open(f));
  useEffect(() => { setTitle(kind.label); setRoute(""); }, [type]);
  const list = useMemo(() => (files ?? [])
    .filter((f) => f.type === type && !f.internal_of && (f.id === naming.id || matchesSearch(q, namesOf(f))))
    .sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at)), [files, type, q, naming.id]);
  const open = (f: FileRec) => { wm.setResource(winId, { type: f.type, id: f.id }); };
  const menu = (f: FileRec, e: MouseEvent) => {
    e.preventDefault();
    contextMenu(e, [
      { id: "open", label: "Open", icon: "external", run: () => open(f) },
      { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("start", "rename"), run: () => naming.rename(f) },
    ]);
  };
  const create = async () => {
    setBusy(true);
    await naming.make({ project: projectId }, type, null);
    setBusy(false);
  };
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  return (
    <div className="oc-app st-start">
      <Toolbar>
        <span className="st-start__title"><AppIcon {...appSlate(appFor(type)?.id ?? "")} size={24} />{kind.plural}</span>
        <ToolbarSpacer />
        <SearchInput size="sm" placeholder={`Search ${kind.plural.toLowerCase()}`} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        {action}
        {canCreate && <Button size="sm" variant="primary" icon="plus" disabled={busy} onClick={() => void create()}>New {kind.label.toLowerCase()}</Button>}
      </Toolbar>
      <div ref={pane} className="st-scroll st-start__body">
        {!list.length && !extra ? (
          <EmptyState icon={kind.glyph} title={q ? "Nothing matches" : `No ${kind.plural.toLowerCase()} yet`} />
        ) : (
          <FileGrid>
            {extra}
            {list.map((f) => (
              <FileCard key={f.id} data-file-id={f.id} nameEdit={naming.edit(f)} name={labelOf(f)} own={ownNameOf(f)} query={q} meta={new Date(f.updated_at ?? f.created_at).toLocaleDateString()} {...art.card(f)}
                title={`Open ${labelOf(f)}`} onClick={() => open(f)} onContextMenu={(e) => menu(f, e)}
                onKeyDown={(e) => { if (e.key === "Enter") open(f); if (e.key === "F2") { e.preventDefault(); naming.rename(f); } }} />
            ))}
          </FileGrid>
        )}
      </div>
    </div>
  );
}
