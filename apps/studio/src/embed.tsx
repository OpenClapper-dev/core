// An editor alone, for the phone and tablet app's web view (docs/features/canvas.md, "The tablet"): a canvas, or a
// photo's framing mode (docs/features/media.md): `#/embed/canvas|photo/<id>?theme=light|dark`. No desktop, no taskbar: the app around it has its own header.
// The session arrives as the cookie the web route set (GET /api/web).
import { useEffect, useState } from "preact/hooks";
import { EmptyState, Spinner } from "@openclapper/design";
import * as api from "./api";
import { Editing } from "./apps/CanvasApp";
import { byId, useRoot } from "./files";
import { saveFrames } from "./framing/frames";
import { PhotoEditor } from "./framing/PhotoEditor";
import { Hosts } from "./hosts";
import { usePeople } from "./people";
import { loadPrefs } from "./prefs";
import { setTheme } from "./theme";
import { boot, useUser } from "./user";

export const embedOf = (hash: string): { kind: string; id: string; theme: string | null } | null => {
  const m = /^#\/embed\/([a-z][a-z0-9-]{1,39})\/([0-9a-f-]{36})(?:\?(.*))?$/i.exec(hash);
  return m ? { kind: m[1], id: m[2], theme: new URLSearchParams(m[3] ?? "").get("theme") } : null;
};

/** An editor an extension offers to the phone's web view (`#/embed/<type>/<id>`): it gets the file and its project. */
export type EmbedView = (p: { file: api.FileRec; projectId: string }) => preact.JSX.Element;
const embeds = new Map<string, EmbedView>();
export function registerEmbed(type: string, view: EmbedView) { embeds.set(type, view); }

/** A file of a registered type, alone in the page; the session as for the canvas. */
export function EmbedFile({ kind, id, theme }: { kind: string; id: string; theme: string | null }) {
  const user = useUser();
  const [file, setFile] = useState<api.FileRec | null | "gone">(null);
  useEffect(() => { if (theme === "light" || theme === "dark") setTheme(theme); void boot(); }, []);
  useEffect(() => { if (user.status === "signed-in") void api.get<{ file: api.FileRec }>(`/api/files/${id}`).then((r) => setFile(r.file), () => setFile("gone")); }, [user.status]);
  if (user.status === "checking" || (user.status === "signed-in" && file === null)) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  if (user.status !== "signed-in") return <EmptyState icon="lock" title="Not signed in">Open it from the app again.</EmptyState>;
  if (!embeds.has(kind) || file === "gone" || !file || file.type !== kind || !file.project_id) return <EmptyState icon="file" title="This file is gone">It was deleted, or it is not yours to open.</EmptyState>;
  return embeds.get(kind)!({ file, projectId: file.project_id });
}

/** The core's own editors: a canvas, a photo's framing mode. */
export const isCoreEmbed = (kind: string): kind is "canvas" | "photo" => kind === "canvas" || kind === "photo";
export function EmbedEditor({ kind, id, theme }: { kind: "canvas" | "photo"; id: string; theme: string | null }) {
  const user = useUser();
  // The account's preferences, as on the desktop: the text size used last (#571), where the panels sit.
  const who = user.status === "signed-in" ? user.me.user.id : null;
  useEffect(() => { if (who) void loadPrefs(who, true); }, [who]);
  const [file, setFile] = useState<api.FileRec | null | "gone">(null);
  const [project, setProject] = useState<api.Project | undefined>();
  useEffect(() => { if (theme === "light" || theme === "dark") setTheme(theme); void boot(); }, []);
  useEffect(() => {
    if (user.status !== "signed-in") return;
    void api.get<{ file: api.FileRec }>(`/api/files/${id}`).then((r) => setFile(r.file), () => setFile("gone"));
  }, [user.status]);
  const projectId = file && file !== "gone" ? file.project_id : null;
  useEffect(() => { if (projectId) void api.fetchProjects().then((ps) => setProject(ps.find((p) => p.id === projectId)), () => {}); }, [projectId]);
  if (user.status === "checking" || (user.status === "signed-in" && file === null)) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  if (user.status !== "signed-in") return <EmptyState icon="lock" title="Not signed in">Open the {kind} from the app again.</EmptyState>;
  if (file === "gone" || !file || file.type !== kind || !projectId) return <EmptyState icon={kind === "photo" ? "image" : "brush"} title={`This ${kind} is gone`}>It was deleted, or it is not yours to open.</EmptyState>;
  if (file.type === "photo") return <EmbeddedPhoto file={file} projectId={projectId} />;
  return <Embedded file={file} projectId={projectId} workspaceId={project?.workspace_id} live={project?.canvas_live} me={user.me.user} />;
}

declare global { interface Window { /** For the app around the page: closes the editor, then posts "closed". */ openclapperClose?: () => void; ReactNativeWebView?: { postMessage: (data: string) => void } } }

/**
 * The app closes its web view without a word to the page (no `pagehide`): it asks first, the editor goes as a window
 * does, and the app is told once `last` has saved what is left.
 */
function useClosing(last: () => Promise<unknown>): boolean {
  const [closing, setClosing] = useState(false);
  useEffect(() => { window.openclapperClose = () => setClosing(true); return () => { delete window.openclapperClose; }; }, []);
  useEffect(() => { if (closing) void last().then(() => window.ReactNativeWebView?.postMessage("closed")); }, [closing]);
  return closing;
}

function EmbeddedPhoto({ file, projectId }: { file: api.FileRec; projectId: string }) {
  const { files } = useRoot({ project: projectId });
  const f = files?.find((x) => x.id === file.id), closing = useClosing(() => saveFrames(file.id));
  if (!files || !f?.photo || closing) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  return <div className="fr-standalone"><PhotoEditor hosted f={f} files={files} map={byId(files)} projectId={projectId} active framing onFraming={() => {}} /><Hosts /></div>;
}

function Embedded({ file, projectId, workspaceId, live, me }: { file: api.FileRec; projectId: string; workspaceId: string | undefined; live: api.CanvasLive | undefined; me: api.Me["user"] }) {
  const { files } = useRoot({ project: projectId });
  const people = usePeople(workspaceId);
  const current = files?.find((f) => f.id === file.id) ?? null;
  // The last change is saved and the lock let go (lockLeft.ts) before the app hears that it is closed.
  const closing = useClosing(() => api.locksLeft.free(file.id));
  if (!files || !current || closing) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  return (
    <div className="cv-standalone">
      <Editing live={live} file={current} files={files} projectId={projectId} active hosted me={{ id: me.id, name: me.name ?? me.email }} nameOf={(u) => (u === me.id ? "You" : people.get(u) ?? "Someone")} />
      <Hosts />
    </div>
  );
}
