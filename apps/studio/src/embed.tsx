// An editor alone, for the phone and tablet app's web view (docs/features/sketch.md, "On the phone and the tablet"): a
// sketch, a board, or a photo's framing mode (docs/features/media.md): `#/embed/sketch|board|photo/<id>?theme=light|dark`.
// No desktop, no taskbar: the app around it has its own header, and opens the files a board leads to (`&opens=photo,shot`:
// the types it has a page for; elsewhere.ts). The session arrives as the cookie the web route set (GET /api/web).
import { useEffect, useState } from "preact/hooks";
import { EmptyState, sheetsFor, Spinner, stepBack, type DockSheets } from "@openclapper/design";
import * as api from "./api";
import { Editing as EditingBoard } from "./apps/BoardApp";
import { Editing } from "./apps/SketchApp";
import { homeExtensions, setActiveExtensions } from "./apps/registry";
import { openMessage, setOutside } from "./elsewhere";
import { byId, useRoot } from "./files";
import { saveFrames } from "./framing/frames";
import { PhotoEditor } from "./framing/PhotoEditor";
import { Hosts } from "./hosts";
import { allUploaded } from "./media";
import { main } from "./pages";
import { usePeople } from "./people";
import { loadPrefs } from "./prefs";
import { loadProjects, useProjects } from "./projects";
import { setTheme } from "./theme";
import { boot, featuresOf, useUser } from "./user";
import { isHome, placeOf, placeRoot } from "./place";

export const embedOf = (hash: string): { kind: string; id: string; theme: string | null; opens: string[] } | null => {
  const m = /^#\/embed\/([a-z][a-z0-9-]{1,39})\/([0-9a-f-]{36})(?:\?(.*))?$/i.exec(hash), q = new URLSearchParams(m?.[3] ?? "");
  return m ? { kind: m[1], id: m[2], theme: q.get("theme"), opens: (q.get("opens") ?? "").split(",").filter(Boolean) } : null;
};

/** An editor an extension offers to the phone's web view (`#/embed/<type>/<id>`): it gets the file and its project. */
export type EmbedView = (p: { file: api.FileRec; projectId: string }) => preact.JSX.Element;
const embeds = new Map<string, EmbedView>();
export function registerEmbed(type: string, view: EmbedView) { embeds.set(type, view); }

/** A file of a registered type, alone in the page; the session as for the sketch. */
export function EmbedFile({ kind, id, theme }: { kind: string; id: string; theme: string | null }) {
  const user = useUser();
  const [file, setFile] = useState<api.FileRec | null | "gone">(null);
  useEffect(() => { if (theme === "light" || theme === "dark") setTheme(theme); void boot(); }, []);
  useEffect(() => { if (user.status === "signed-in") void api.get<{ file: api.FileRec }>(`/api/files/${id}`).then((r) => setFile(r.file), () => setFile("gone")); }, [user.status]);
  if (user.status === "checking" || (user.status === "signed-in" && file === null)) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  if (user.status !== "signed-in") return <EmptyState icon="lock" title="Not signed in">Open it from the app again.</EmptyState>;
  if (!embeds.has(kind) || file === "gone" || !file || file.type !== kind) return <EmptyState icon="file" title="This file is gone">It was deleted, or it is not yours to open.</EmptyState>;
  return embeds.get(kind)!({ file, projectId: placeOf(file) });
}

/** The app takes the page away 10 s after it asked it to close (SketchView.tsx): what still uploads has as long. */
const UPLOADS_MS = 10_000;
/** The core's own editors: a sketch, a board, a photo's framing mode. */
type CoreKind = "sketch" | "board" | "photo";
export const isCoreEmbed = (kind: string): kind is CoreKind => kind === "sketch" || kind === "board" || kind === "photo";

/** How the panels show on this screen, as it is turned; and what is pressed made large enough for a finger (`data-touch`). */
function useSmallScreen(): DockSheets | undefined {
  const now = () => sheetsFor(main.innerWidth, main.screen);
  const [sheets, setSheets] = useState(now);
  useEffect(() => { const read = () => setSheets(now()); main.addEventListener("resize", read); return () => main.removeEventListener("resize", read); }, []);
  useEffect(() => { main.document.documentElement.dataset.touch = sheets ?? ""; }, [sheets]);
  return sheets;
}

export function EmbedEditor({ kind, id, theme, opens }: { kind: CoreKind; id: string; theme: string | null; opens: readonly string[] }) {
  const user = useUser();
  // The account's preferences, as on the desktop: the text size used last (#571), where the panels sit.
  const who = user.status === "signed-in" ? user.me.user.id : null;
  useEffect(() => { if (who) void loadPrefs(who, true); }, [who]);
  const [file, setFile] = useState<api.FileRec | null | "gone">(null);
  const sheets = useSmallScreen();
  useEffect(() => { if (theme === "light" || theme === "dark") setTheme(theme); setOutside({ types: opens, open: (to) => main.ReactNativeWebView?.postMessage(openMessage(to)) }); void boot(); }, []);
  useEffect(() => {
    if (user.status !== "signed-in") return;
    void api.get<{ file: api.FileRec }>(`/api/files/${id}`).then((r) => setFile(r.file), () => setFile("gone"));
  }, [user.status]);
  const projectId = file && file !== "gone" ? placeOf(file) : null, features = featuresOf(user);
  const { list, error } = useProjects(), project = list?.find((p) => p.id === projectId);
  // As the desktop does: what the project's extensions add to a drawing (the lights of a placed composition) is drawn here too, and is in the picture this editor stores.
  setActiveExtensions(isHome(projectId) ? homeExtensions(features) : project?.extensions ?? []);
  useEffect(() => { if (projectId) void loadProjects(); }, [projectId]);
  if (user.status === "checking" || (user.status === "signed-in" && (file === null || (projectId && !list && !error)))) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  if (user.status !== "signed-in") return <EmptyState icon="lock" title="Not signed in">Open the {kind} from the app again.</EmptyState>;
  if (file === "gone" || !file || file.type !== kind || !projectId) return <EmptyState icon={kind === "photo" ? "image" : kind === "board" ? "board" : "brush"} title={`This ${kind} is gone`}>It was deleted, or it is not yours to open.</EmptyState>;
  if (file.type === "photo") return <EmbeddedPhoto file={file} projectId={projectId} sheets={sheets} />;
  if (file.type === "board") return <EmbeddedBoard file={file} projectId={projectId} sheets={sheets} />;
  return <Embedded file={file} projectId={projectId} live={project?.live} me={user.me.user} sheets={sheets} />;
}

declare global { interface Window { /** For the app around the page: closes the editor, then posts "closed". */ openclapperClose?: () => void; /** Android's back: closes the innermost thing that is open here and posts "stepped", or posts "back" when nothing is. */ openclapperBack?: () => void; ReactNativeWebView?: { postMessage: (data: string) => void } } }

/**
 * The app closes its web view without a word to the page (no `pagehide`): it asks first, the editor goes as a window
 * does, and the app is told once `last` has saved what is left. Android's back closes the keyboard but leaves the
 * field: what is being typed is put in first, as a press on something else would.
 */
function useClosing(last: () => Promise<unknown>): boolean {
  const [closing, setClosing] = useState(false);
  useEffect(() => { main.openclapperClose = () => { (main.document.activeElement as HTMLElement | null)?.blur(); setTimeout(() => setClosing(true)); }; return () => { delete main.openclapperClose; }; }, []);
  useEffect(() => { main.openclapperBack = () => main.ReactNativeWebView?.postMessage(stepBack() ? "stepped" : "back"); return () => { delete main.openclapperBack; }; }, []);
  useEffect(() => { if (closing) void last().then(() => main.ReactNativeWebView?.postMessage("closed")); }, [closing]);
  return closing;
}

function EmbeddedPhoto({ file, projectId, sheets }: { file: api.FileRec; projectId: string; sheets: DockSheets | undefined }) {
  const { files } = useRoot(placeRoot(projectId));
  const f = files?.find((x) => x.id === file.id), closing = useClosing(() => saveFrames(file.id));
  if (!files || !f?.photo || closing) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  return <div className="fr-standalone"><PhotoEditor hosted sheets={sheets} f={f} files={files} map={byId(files)} projectId={projectId} active framing onFraming={() => {}} /><Hosts /></div>;
}

function EmbeddedBoard({ file, projectId, sheets }: { file: api.FileRec; projectId: string; sheets: DockSheets | undefined }) {
  const { files, bin } = useRoot(placeRoot(projectId));
  const f = files?.find((x) => x.id === file.id), closing = useClosing(() => Promise.all([api.locksLeft.gone(file.id), allUploaded(UPLOADS_MS)]));
  if (closing || !files) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  // Moved to the recycle bin meanwhile, here or elsewhere.
  if (!f) return <EmptyState icon="board" title="This board is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <div className="bd-standalone"><EditingBoard hosted sheets={sheets} f={f} files={files} bin={bin ?? []} projectId={projectId} active /><Hosts /></div>;
}

function Embedded({ file, projectId, live, me, sheets }: { file: api.FileRec; projectId: string; live: api.LiveUpdates | undefined; me: api.Me["user"]; sheets: DockSheets | undefined }) {
  const { files, bin } = useRoot(placeRoot(projectId));
  const people = usePeople(projectId);
  const current = files?.find((f) => f.id === file.id) ?? null;
  // The last change is saved and the lock let go (lockLeft.ts) before the app hears that it is closed.
  const closing = useClosing(() => api.locksLeft.gone(file.id));
  if (!files || !current || closing) return <div className="st-center" style={{ height: "100vh" }}><Spinner /></div>;
  return (
    <div className="sk-standalone">
      <Editing live={live} file={current} files={files} bin={bin ?? []} projectId={projectId} active hosted alone sheets={sheets} me={{ id: me.id, name: me.name ?? me.email }} nameOf={(u) => (u === me.id ? "You" : people.get(u) ?? "Someone")} />
      <Hosts />
    </div>
  );
}
