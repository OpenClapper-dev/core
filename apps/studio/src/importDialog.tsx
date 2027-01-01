// Importing photos with a look first (#521): every import (Import, the menus, a drop from the computer) opens this
// dialog with the photos as they are on the computer; Upload sends them through the queue (media.ts) and the dialog
// follows them. It can be left while they upload: a toast then shows the overall progress until they are done.
import { useEffect, useRef, useState } from "preact/hooks";
import { AppIcon, Badge, Button, Dialog, Icon, ProgressBar, Spinner } from "@openclapper/design";
import { fileType, placementError } from "@openclapper/model";
import type { Root } from "./api";
import { fileSlate } from "./fileKinds";
import { FolderTree } from "./fileOps";
import * as store from "./files";
import { rootKey } from "./files";
import { endTaskToast, openDialog, taskToast, toast } from "./hosts";
import { batchProgress, forgetBatch, importBatch, onUploads, refusalOf, retryUploads, useBatch, type BatchFileState } from "./media";
import { usePlaceName } from "./projects";
import { labelOf } from "./props";

const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);
const photos = (n: number) => `${n} photo${n === 1 ? "" : "s"}`;
const STATE_LABEL: Record<BatchFileState, string> = { waiting: "Waiting", uploading: "Uploading", done: "Uploaded", failed: "Failed" };

/**
 * Open the import dialog for files from the computer, to land in `container` of `root` (a folder, a collection or null, the
 * top level), which can be changed there. Nothing is sent before Upload.
 */
export function previewImport(root: Root, files: Iterable<File>, container: string | null) {
  const list = [...files];
  if (!list.length) return;
  openDialog((close) => <ImportDialog root={root} files={list} container={container} close={close} />);
}

/** A batch left uploading: a toast with the overall progress until every photo is stored or stuck, then how it ended. */
function followInToast(id: number) {
  const key = `upload:${id}`;
  let stop = () => {};
  const show = () => {
    const p = batchProgress(id);
    if (!p) { stop(); endTaskToast(key); return; }
    if (!p.finished) { taskToast(key, `Uploading photos · ${p.done} of ${p.total}`, p.done, p.total); return; }
    stop(); endTaskToast(key); forgetBatch(id);
    if (!p.failed) { toast(`${photos(p.done)} uploaded`, { tone: "success" }); return; }
    const why = p.files.find((f) => f.state === "failed")?.error;
    toast(`${p.done} of ${p.total} uploaded · ${p.failed} failed${why ? `: ${why}` : ""}`, { tone: "warning", action: { label: "Try again", onClick: retryUploads } });
  };
  stop = onUploads(show);
  show();
}

interface Picked { key: number; file: File; url: string | null; why: string | null }

function ImportDialog({ root, files, container: asked, close }: { root: Root; files: File[]; container: string | null; close: () => void }) {
  const [container, setContainer] = useState(asked), [choosing, setChoosing] = useState<string | null>(null);
  const all = store.useRoot(root).files ?? [], into = container ? all.find((f) => f.id === container) : undefined, rootLabel = usePlaceName(rootKey(root));
  /** Where they go, with the folder's icon. */
  const where = <span className="st-name">{into ? <AppIcon {...fileSlate(into)} size={20} /> : <Icon name={root === "home" ? "home" : "reel"} size={20} />}<strong>{into ? labelOf(into) : rootLabel}</strong></span>;
  const chosen = choosing === null || choosing === "root" ? null : all.find((f) => f.id === choosing) ?? null, no = placementError(fileType("photo")!, chosen && { type: chosen.type, fixed: chosen.fixed }, root === "home" ? "home" : "project");
  // Thumbnails straight from the files (object URLs), each revoked when it is taken out or the dialog goes.
  const [picked, setPicked] = useState<Picked[]>(() => files.map((file, key) => { const why = refusalOf(file); return { key, file, why, url: why ? null : URL.createObjectURL(file) }; }));
  const urls = useRef(picked.map((p) => p.url));
  const [batch, setBatch] = useState<number | null>(null);
  const sent = useRef<number | null>(null);
  // Gone (closed, or another dialog took its place): before Upload nothing was sent; while uploading the upload goes
  // on and a toast follows it.
  useEffect(() => () => {
    for (const u of urls.current) if (u) URL.revokeObjectURL(u);
    const b = sent.current;
    if (b !== null) { if (batchProgress(b)?.finished) forgetBatch(b); else followInToast(b); }
  }, []);
  const progress = useBatch(batch);
  const ok = picked.filter((p) => !p.why), refused = picked.filter((p) => p.why);
  const total = ok.reduce((n, p) => n + p.file.size, 0);

  const remove = (key: number) => {
    const p = picked.find((x) => x.key === key);
    if (p?.url) { URL.revokeObjectURL(p.url); urls.current = urls.current.filter((u) => u !== p.url); }
    setPicked((l) => l.filter((x) => x.key !== key));
  };
  const upload = () => {
    const r = importBatch(root, ok.map((p) => p.file), container);
    if (r.batch === null) { toast("Nothing to upload", { tone: "warning" }); close(); return; }
    sent.current = r.batch;
    setBatch(r.batch);
  };
  const leave = close;

  if (batch !== null && progress) {
    const { done, failed, total: n, finished } = progress;
    return (
      <Dialog fixed className="st-import" title={finished ? (failed ? `${done} of ${n} uploaded` : `${photos(done)} uploaded`) : `Uploading ${photos(n)}`} onClose={leave}
        footer={finished
          ? <>{failed > 0 && <Button icon="refresh" onClick={retryUploads}>Try again</Button>}<Button variant="primary" onClick={leave}>Done</Button></>
          : <Button onClick={leave}>Hide, keep uploading</Button>}>
        <div className="st-import__sum">
          <span>{done} of {n} done{failed ? ` · ${failed} failed` : ""}</span>
          <span className="st-import__into">Into {where}</span>
        </div>
        <ProgressBar value={done} max={n} label="Photos uploaded" />
        <ul className="st-import__list">
          {progress.files.map((f, i) => (
            <li key={f.id} className={`is-${f.state}`}>
              <Thumb url={ok[i]?.url ?? null} />
              <span className="st-import__name">{f.name}<small>{bytes(f.size)}</small></span>
              <span className="st-import__state" title={f.error ?? undefined}>
                {f.state === "uploading" ? <Spinner size={14} /> : <Icon name={f.state === "done" ? "check" : f.state === "failed" ? "warning" : "clock"} size={14} />}
                {f.state === "failed" && f.error ? `Failed: ${f.error}` : STATE_LABEL[f.state]}
              </span>
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }

  if (choosing !== null) {
    return (
      <Dialog fixed title="Import into…" onClose={() => setChoosing(null)} footer={<><Button onClick={() => setChoosing(null)}>Back</Button><Button variant="primary" disabled={!!no} title={no ?? undefined} onClick={() => { setContainer(chosen?.id ?? null); setChoosing(null); }}>Choose it</Button></>}>
        <FolderTree files={all} rootLabel={rootLabel} value={choosing} onChange={setChoosing} />
      </Dialog>
    );
  }
  return (
    <Dialog fixed className="st-import" title={ok.length === 1 ? "Upload a photo" : `Upload ${photos(ok.length)}`} onClose={leave}
      footer={<><Button onClick={leave}>Cancel</Button><Button variant="primary" icon="upload" disabled={!ok.length} onClick={upload}>{ok.length > 1 ? `Upload ${ok.length}` : "Upload"}</Button></>}>
      <div className="st-import__sum">
        <span><Badge>{photos(ok.length)}</Badge> {bytes(total)}</span>
        <span className="st-import__into">Into {where}<Button size="sm" onClick={() => setChoosing(container ?? "root")}>Change…</Button></span>
      </div>
      {!ok.length && <p className="st-note">Nothing left to upload.</p>}
      <ul className="st-import__grid">
        {ok.map((p) => (
          <li key={p.key}>
            <Thumb url={p.url} />
            <span className="st-import__name" title={p.file.name}>{p.file.name}<small>{bytes(p.file.size)}</small></span>
            <Button size="sm" variant="quiet" icon="close" label={`Leave out ${p.file.name}`} title="Leave it out" className="st-import__out" onClick={() => remove(p.key)} />
          </li>
        ))}
      </ul>
      {refused.length > 0 && (
        <div className="st-import__refused">
          <strong>{refused.length === 1 ? "Left out" : `${refused.length} left out`}</strong>
          <ul>{refused.map((p) => <li key={p.key}>{p.file.name}: {p.why}</li>)}</ul>
        </div>
      )}
    </Dialog>
  );
}

function Thumb({ url }: { url: string | null }) {
  return <span className="st-import__thumb">{url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <Icon name="image" size={20} />}</span>;
}
