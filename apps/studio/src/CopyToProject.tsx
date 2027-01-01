/**
 * "Copy to a project…" (#748, docs/features/files.md "At home"): a file of one's Home as a detached copy in a project one may
 * change. The dialog says where it goes and what goes along before it is made; the toast leads to it. What is copied and
 * how is the server's (`copyto.ts` of the Worker).
 */
import { useEffect, useState } from "preact/hooks";
import { AppIcon, Button, Dialog, Icon, List, ListRow, Spinner, type MenuEntry } from "@openclapper/design";
import { defaultFolderOf, fileType, placementError } from "@openclapper/model";
import { copyToProject, fetchCopyTo, type FileRec } from "./api";
import { count } from "./count";
import { fileSlate, kindOf } from "./fileKinds";
import { FolderTree, showInFiles } from "./fileOps";
import * as store from "./files";
import { openDialog, toast, toastError } from "./hosts";
import { placeRoot } from "./place";
import { useProjects } from "./projects";
import { labelOf } from "./props";
import { goTo } from "./wm/placeMenu";

/** Whether a file can go into a project: one of one's own, of a type a project has, not a fixed folder or a shortcut; or a person of a project, into another (#743). */
export const canCopyOut = (f: FileRec | null | undefined): f is FileRec => !!f && (f.home || f.type === "person") && !f.fixed && f.type !== "shortcut" && fileType(f.type)?.made !== "system" && !!fileType(f.type)?.roots.includes("project");
/** The entry of a menu, for a file it can be done with. */
export const copyOutEntry = (f: FileRec | null | undefined): (MenuEntry & { id: string; label: string; icon: "reel"; run: () => void }) | false =>
  canCopyOut(f) && { id: "copy-to", label: "Copy to a project…", icon: "reel", run: () => openDialog((close) => <CopyDialog f={f} close={close} />) };

/** "its 3 checkpoints, 2 photos and a composition": what goes along, in words. */
function alongText(along: readonly { type: string }[], checkpoints: number): string {
  const by = new Map<string, number>();
  for (const f of along) by.set(f.type, (by.get(f.type) ?? 0) + 1);
  const parts = [...(checkpoints ? [count(checkpoints, "checkpoint")] : []), ...[...by].map(([t, n]) => count(n, kindOf(t).label.toLowerCase(), kindOf(t).plural.toLowerCase()))];
  return parts.length ? parts.join(", ") : "Nothing else";
}

function CopyDialog({ f, close }: { f: FileRec; close: () => void }) {
  const { list: every } = useProjects(), list = every?.filter((p) => p.id !== f.project_id), first = list?.find((p) => p.role !== "viewer")?.id ?? null;
  const [to, setTo] = useState<string | null>(first), [at, setAt] = useState<string | null | undefined>(undefined), [choosing, setChoosing] = useState(false);
  const [along, setAlong] = useState<string | null>(null), [left, setLeft] = useState<string[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { void fetchCopyTo(f.id).then((r) => setAlong(alongText(r.along, r.checkpoints)), (e) => { toastError(e); close(); }); }, [f.id]);
  // What the chosen project has no place for of a person's values.
  useEffect(() => { let on = true; setLeft([]); if (f.project_id && to) void fetchCopyTo(f.id, to).then((r) => { if (on) setLeft(r.left); }, toastError); return () => { on = false; }; }, [f.id, to]);
  const project = list?.find((p) => p.id === to) ?? null;
  const copy = async () => {
    if (!project) return;
    setBusy(true);
    try {
      const made = await copyToProject(f.id, { id: crypto.randomUUID(), project_id: project.id, ...(at === undefined ? {} : { container: at }) });
      close();
      toast(`“${labelOf(f)}” copied to ${project.name}`, { tone: "success", action: { label: "Show in the project", onClick: () => void goTo(project.id).then(async (ok) => {
        if (!ok) return;
        await store.loadRoot({ project: project.id });
        showInFiles(made, store.byId(store.getRoot({ project: project.id }).files ?? []));
      }) } });
    } catch (e) { toastError(e); setBusy(false); }
  };
  return (
    <Dialog fixed title="Copy to a project" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" icon="copy" disabled={!project || busy || along === null} loading={busy} onClick={() => void copy()}>Copy</Button></>}>
      <div className="st-copyto">
        <span className="st-name"><AppIcon {...fileSlate(f)} size={20} /><strong>{labelOf(f)}</strong></span>
        {!list?.length ? <p className="st-note">{f.home ? "You are in no project yet." : "You are in no other project."}</p> : (
          <List className="st-pick__list">
            {list.map((p) => <ListRow key={p.id} size="lg" icon="reel" selected={p.id === to} disabled={p.role === "viewer"} meta={p.role === "viewer" ? "You can only look" : undefined} onClick={() => { setTo(p.id); setAt(undefined); setChoosing(false); }}>{p.name}</ListRow>)}
          </List>
        )}
        {project && <Into key={project.id} f={f} project={project} at={at} choosing={choosing} onChoose={() => setChoosing(!choosing)} onPick={setAt} />}
        <dl className="st-copyto__facts"><dt>With it</dt><dd>{along === null ? <Spinner /> : f.home ? along : along === "Nothing else" ? "What is written about them" : `What is written about them, ${along}`}</dd></dl>
        {left.length > 0 && <dl className="st-copyto__facts"><dt>Stays here</dt><dd>{left.join(", ")}</dd></dl>}
        <p className="st-note">{project ? `The copy belongs to ${project.name}. ` : ""}It does not follow this file, and this file stays {f.home ? "in your Home" : "where it is"}.</p>
      </div>
    </Dialog>
  );
}

/** Where in the project: its type's default folder until another one is picked. */
function Into({ f, project, at, choosing, onChoose, onPick }: { f: FileRec; project: { id: string; name: string }; at: string | null | undefined; choosing: boolean; onChoose: () => void; onPick: (at: string | null) => void }) {
  const { files } = store.useRoot(placeRoot(project.id)), into = at === undefined ? defaultFolderOf(files ?? [], f.type) : files?.find((x) => x.id === at) ?? null;
  const fits = (id: string) => { const c = id === "root" ? null : files?.find((x) => x.id === id) ?? null; return !placementError(fileType(f.type)!, c && { type: c.type, fixed: c.fixed }, "project"); };
  return (
    <>
      <dl className="st-copyto__facts"><dt>Into</dt><dd className="st-name">{!files ? <Spinner /> : <>{into ? <AppIcon {...fileSlate(into)} size={20} /> : <Icon name="reel" size={20} />}<strong>{into ? labelOf(into) : `The top of ${project.name}`}</strong><Button size="sm" onClick={onChoose}>{choosing ? "Done" : "Change…"}</Button></>}</dd></dl>
      {choosing && files && <FolderTree files={files} rootLabel={project.name} value={into?.id ?? "root"} onChange={(id) => { if (fits(id)) onPick(id === "root" ? null : id); }} />}
    </>
  );
}
