import { useEffect, useState } from "preact/hooks";
import { EmptyState, Spinner } from "@openclapper/design";
import { collectionOf, photosOf } from "../collections";
import * as store from "../files";
import { PhotoEditor } from "../framing/PhotoEditor";
import * as wm from "../wm/wm";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";
import { labelOf } from "../props";
import { placeRoot } from "../place";

/** What a photo is opened with: the list to step through, and whether in the framing mode. */
export interface PhotoLaunch { list?: string[]; framing?: boolean }

/** One photo; opened without one, the start screen of the project's photos (#426). */
export function PhotoApp(p: AppProps) {
  return p.resource ? <PhotoView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type="photo" canCreate={false} setTitle={p.setTitle} setRoute={p.setRoute} />;
}

/**
 * The Photo app (docs/features/media.md): one photo, large, with its facts and its frames. ← and → step through
 * the list it was opened from (or its collection, else its folder).
 */
function PhotoView({ win, resource, projectId, focused, setTitle, setRoute }: AppProps) {
  const { files } = store.useRoot(placeRoot(projectId));
  const all = files ?? [];
  const map = store.byId(all);
  const asked = win.state as PhotoLaunch | undefined;
  const [id, setId] = useState(resource?.id ?? "");
  const [framing, setFraming] = useState(!!asked?.framing);
  useEffect(() => { if (resource?.id) setId(resource.id); if (win.stateSeq && asked?.framing) setFraming(true); }, [resource?.id, win.stateSeq]);
  const f = map.get(id);

  // The list to step through: the one it was opened from, else its collection, else its folder.
  const given = asked?.list;
  const coll = f ? collectionOf(f, map) : undefined;
  const list = given?.length && given.includes(id) ? given.filter((x) => map.get(x)?.type === "photo")
    : coll ? photosOf(coll, all).map((p) => p.id)
    : all.filter((p) => p.type === "photo" && !p.internal_of && p.container === f?.container).sort((a, b) => (a.photo?.taken_at ?? "").localeCompare(b.photo?.taken_at ?? "")).map((p) => p.id);
  const at = list.indexOf(id);
  // The window stands for the photo it shows (one window per file): stepping onto one open elsewhere brings that window up.
  const step = (d: number) => { const next = list[at + d]; if (next && wm.setResource(win.id, { type: "photo", id: next })) setId(next); };
  useEffect(() => { if (f) { setTitle(f.name); setRoute(f.id); } }, [f?.id, f?.name]);

  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f || f.type !== "photo" || !f.photo) return <div className="oc-app"><EmptyState icon="image" title="This photo is gone">It was deleted, or it is in the recycle bin.</EmptyState></div>;
  return <PhotoEditor f={f} files={all} map={map} projectId={projectId} active={focused} framing={framing} onFraming={setFraming} list={{ at, count: list.length, step }}
    where={`${at >= 0 ? `${at + 1} of ${list.length} · ` : ""}${coll ? `in “${labelOf(coll)}” · ` : ""}`} />;
}
