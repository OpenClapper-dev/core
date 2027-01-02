import type { JSX } from "preact";
import { createPortal } from "preact/compat";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { BootClapper, Button, Desktop, Dialog, EmptyState, PanelsOutContext, ProjectPicker, Spinner, useView, ViewContext } from "@openclapper/design";

import { appDef, launch, extensionOn, homeExtensions, setActiveExtensions, worksHere } from "../apps/registry";
import { FirstHome } from "./FirstHome";
import { makeProject } from "./placeMenu";
import { NeedsExtension } from "./NeedsExtension";
import { ShortcutList } from "../apps/SettingsApp";
import { clearFiles } from "../files";
import { openDefaultFolder } from "../fileOps";
import { drawLeftBehind } from "../composition/pictures";
import { contextMenu, Hosts, toast, type MenuEntry } from "../hosts";
import { startRowKeys } from "../rowKeys";
import { envOf, useInstance } from "../instance";
import { bind, useKeys } from "../keys";
import { eachPage, main, type Page } from "../pages";
import { forgetPrefs, loadPrefs, taskbarOf, usePrefs, usePrefsState } from "../prefs";
import { HOME, isHome } from "../place";
import { lastPlace, setProjectId, switchProject, useProjectId } from "../project";
import { clearProjects, loadProjects, refreshProjects, useProjects } from "../projects";
import { EntryPage } from "../signin/Pages";
import { entryOf } from "../signin/route";
import { SignInPage } from "../signin/SignIn";
import { THEMES, setTheme, useTheme } from "../theme";
import { boot, featuresOf, signOut, useUser } from "../user";
import { requestClose, setCloser } from "./closeGuards";
import { DesktopIcons } from "./DesktopIcons";
import * as desktopState from "./desktopState";
import { setFocusSource } from "./keyboard";
import { beforeQuit, closeOsWindows, onOsWindows, osPages, startOsWindows } from "./osWindows";
import { closeOverlay, openOverlay, useOverlay } from "./overlays";
import { PanelWindow, useWindowPanels } from "./panelWindows";
import { setArea } from "./places";
import { openHash, startRouteBridge } from "./routeBridge";
import { SplitGrip } from "./SplitGrip";
import { Search } from "./Search";
import { osWindowMenu, Taskbar } from "./Taskbar";
import { TaskView } from "./TaskView";
import { Window } from "./Window";
import { keyFor } from "../shortcuts";
import * as wm from "./wm";
import { placeRoot } from "../place";

// The keys of a detached panel are its window's.
setFocusSource(() => wm.ownerOf(wm.getFocusedId()));

/** The place whose desktop the wm store holds right now; saves go there. */
let desktopOf: string | null = null;
wm.subscribe(() => { if (desktopOf) desktopState.save(wm.snapshot()); });

/**
 * Swap the wm store to a place's desktop: write out the old one, restore the new one as it was
 * left (windows of apps this build does not know, or that do not work there, are dropped; min sizes come from the registry).
 */
function showDesktop(projectId: string) {
  closeOsWindows();
  desktopState.flush();
  desktopOf = projectId;
  const stored = desktopState.load(projectId);
  // A restored window opens where it was: its route (a tab, a folder) is read back as its launch state.
  const here = (app: string) => { const d = appDef(app); return !!d && worksHere(d); };
  if (stored) wm.hydrate({ ...stored, windows: stored.windows.filter((w) => here(w.app)).map((w) => { if (w.panel) return w; const def = appDef(w.app)!; return { ...w, min: def.minSize, state: w.route ? def.fromRoute?.(w.route).state : undefined }; }) });
  else wm.reset();
}

// ---------- The first start-up (#523) ----------
// The clapper covers the Studio while it starts: the slate names the step the shell is at (Signing in, Projects,
// Desktop); once the desktop is there it says Action, claps (BOOT_CLAP_MS) and goes. Only once per page load: later
// loads show the spinner as before. A screen that needs the person (sign-in, an error, the project picker) ends it
// at once, without the clap.
type StartUp = { step: string } | "clap" | "over";
let startUp: StartUp = { step: "Signing in" };
const startUpListeners = new Set<() => void>();
function setStartUp(next: StartUp) {
  // Never back: once clapping or over, it stays so.
  if (startUp === "over" || (startUp === "clap" && next !== "over")) return;
  startUp = next;
  for (const cb of startUpListeners) cb();
}
const startUpOver = () => setStartUp("over");
/**
 * Where the shell is, for the start-up's slate: a step, "clap" (the desktop is there) or "over" (a screen that needs
 * the person); null: a part inside says.
 */
function useStartUp(at: string | null) {
  useLayoutEffect(() => { if (at !== null) setStartUp(at === "clap" || at === "over" ? at : { step: at }); }, [at]);
}
function StartUpCurtain() {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); startUpListeners.add(cb); return () => { startUpListeners.delete(cb); }; }, []);
  if (startUp === "over") return null;
  return <div className="st-startup"><BootClapper step={startUp === "clap" ? undefined : startUp.step} done={startUp === "clap"} onDone={startUpOver} /></div>;
}

const Boot = ({ children }: { children: JSX.Element }) => <div className="st-root"><div className="oc-boot">{children}</div><Hosts /></div>;

/**
 * The Studio (main.tsx): the sign-in page until someone is signed in, then their desktop. Keyed by
 * the user, so another account starts from fresh data.
 */
export function Shell() {
  const user = useUser();
  useEffect(() => { void boot(); }, []);
  // The preferences are the account's: read when someone is signed in, forgotten when nobody is.
  const who = user.status === "signed-in" ? user.me.user.id : null;
  useEffect(() => { if (who) void loadPrefs(who); else if (user.status === "signed-out") forgetPrefs(); }, [who, user.status]);
  return <><ShellBody /><StartUpCurtain /></>;
}

/**
 * The page before one is signed in that the address names (#749), or null. Registering and "Forgot password" are for
 * somebody who is not signed in; the link of a mail opens its page for anybody, and the page stays when its token has
 * left the address.
 */
function useEntry(signedOut: boolean) {
  const [entry, setEntry] = useState(() => entryOf(main.location.hash));
  useEffect(() => { const cb = () => setEntry(entryOf(main.location.hash)); main.addEventListener("hashchange", cb); return () => main.removeEventListener("hashchange", cb); }, []);
  return entry && (signedOut || entry.page === "confirm" || entry.page === "reset" || entry.page === "open") ? entry : null;
}

function ShellBody() {
  const user = useUser(), entry = useEntry(user.status === "signed-out");
  useStartUp(entry ? "over" : user.status === "checking" ? "Signing in" : user.status === "signed-in" ? null : "over");
  if (entry) return <div className="st-root"><EntryPage entry={entry} /><Hosts /></div>;
  if (user.status === "signed-in") return <SignedIn key={user.me.user.id} />;
  if (user.status === "error") return <Boot><EmptyState icon="cloud-off" title="Could not reach OpenClapper" action={<Button onClick={() => void boot()}>Try again</Button>}>{user.message}</EmptyState></Boot>;
  if (user.status === "checking") return <Boot><Spinner /></Boot>;
  return <div className="st-root"><SignInPage /><Hosts /></div>;
}

/**
 * Loads the projects and shows the desktop of a place (#748): the one this tab was in before a reload, else where the
 * person wants to start: the place used last, Home, or asked each time. Home also when the place is out of reach.
 */
function SignedIn() {
  const { list, error } = useProjects();
  const projectId = useProjectId();
  const user = useUser();
  const instance = useInstance();
  const prefs = usePrefs(), settled = !["local", "loading"].includes(usePrefsState());
  const reached = (id: string | null): id is string => isHome(id) || !!list?.some((p) => p.id === id);
  const valid = list && reached(projectId) ? projectId : null;
  const [ready, setReady] = useState<string | null>(null), [asks, setAsks] = useState(false);

  useEffect(() => { clearProjects(); clearFiles(); void loadProjects(); }, []);
  // The start, once it is known what the person wants and what they reach; later, a place that is out of reach gives way to Home.
  useEffect(() => {
    if (!list || valid || asks || !settled) return;
    if (projectId) { setProjectId(HOME); toast("The project you were in is gone, or you do not reach it any more", { tone: "info" }); return; }
    if (prefs.startAt === "ask") { setAsks(true); return; }
    const last = lastPlace();
    setProjectId(prefs.startAt === "last" && reached(last) ? last : HOME);
  }, [list, valid, asks, settled]);
  // What one reaches changes without one's doing: looked at again when the Studio is.
  useEffect(() => {
    const look = () => {
      if (main.document.visibilityState !== "visible") return;
      void refreshProjects().then((came) => { for (const p of came) toast(`You were added to ${p.name}`, { tone: "success", action: { label: "Open", onClick: () => void switchProject(p.id) } }); });
    };
    main.document.addEventListener("visibilitychange", look);
    return () => main.document.removeEventListener("visibilitychange", look);
  }, []);
  useEffect(() => {
    if (!valid) return;
    const first = ready === null;
    showDesktop(valid);
    // A deep link applies once, on top of the restored desktop; later the bridge keeps the URL.
    if (first) openHash(main.location.hash);
    setReady(valid);
  }, [valid]);
  useEffect(() => (ready ? startRouteBridge() : undefined), [!!ready]);
  useEffect(startRowKeys, []);
  useEffect(() => (ready ? startOsWindows() : undefined), [!!ready]);
  useStartUp(!list ? (error ? "over" : "Projects") : asks && !valid ? "over" : ready && ready === valid ? "clap" : "Desktop");
  useEffect(() => {
    const flush = () => { const as = beforeQuit(); if (as && desktopOf) desktopState.save(as); desktopState.flush(); };
    main.addEventListener("pagehide", flush);
    return () => main.removeEventListener("pagehide", flush);
  }, []);

  if (!list) return <Boot>{error ? <EmptyState icon="cloud-off" title="Could not load" action={<Button onClick={() => void loadProjects()}>Try again</Button>}>{error}</EmptyState> : <Spinner />}</Boot>;
  if (!valid) {
    if (!asks) return <Boot><Spinner /></Boot>;
    const me = user.status === "signed-in" ? user.me : null;
    const wsName = (id: string) => me?.workspaces.find((w) => w.id === id)?.name ?? "";
    return (
      <div className="st-root">
        <ProjectPicker home={{ id: HOME, name: "Home", meta: "Yours alone" }} env={envOf(instance)} user={me?.user.name ?? me?.user.email} projects={list.map((p) => ({ id: p.id, name: p.name, meta: [wsName(p.workspace_id), `${p.file_count} file${p.file_count === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }))}
          onPick={setProjectId} onNew={() => void makeProject()} onSignOut={() => void signOut()} />
        <Hosts />
      </div>
    );
  }
  return <DesktopShell projectId={valid} ready={ready === valid} />;
}

const LEFT_BEHIND_MS = 6000;
/**
 * One surface of the desktop, filling the OS window it is drawn in: its ground with the snap preview, its taskbar, the
 * overlays and hosts that were asked for there. The windows are put into its area by themselves (places.ts), so they stay
 * the same ones when they change the surface. Icons are the main one's.
 */
function SurfaceView({ surface, projectId, icons }: { surface: string; projectId: string; icons?: JSX.Element }) {
  const root = useRef<HTMLDivElement>(null), view = useView();
  const split = wm.useSplit(surface), zone = wm.useSnapPreview(surface), overlay = useOverlay(surface), prefs = usePrefs();
  useEffect(() => {
    const el = root.current!.querySelector<HTMLElement>(".oc-desktop__area")!;
    const fit = () => wm.setViewport({ w: el.clientWidth, h: el.clientHeight }, surface);
    fit();
    const ro = new view.ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  useEffect(() => { root.current!.querySelector<HTMLElement>(".oc-desktop__area")!.style.setProperty("--oc-split", String(split)); }, [split]);
  const area = useCallback((el: HTMLElement | null) => setArea(surface, el), [surface]);
  const pct = (n: number) => `${n * 100}%`;
  const snapPreview: JSX.CSSProperties | undefined = zone === "max" ? { inset: 0 } : zone === "left" ? { left: 0, top: 0, bottom: 0, width: pct(split) } : zone === "right" ? { right: 0, top: 0, bottom: 0, width: pct(1 - split) } : undefined;
  return (
    <div ref={root} className="st-root">
      <Desktop taskbarEdge={prefs.taskbarEdge} snapPreview={snapPreview} taskbar={icons || taskbarOf(prefs).extraBar ? <Taskbar projectId={projectId} surface={surface} /> : undefined} icons={icons}
        overlay={<>
          {overlay === "taskview" && <TaskView onClose={closeOverlay} />}
          {overlay === "palette" && <Search projectId={projectId} onClose={closeOverlay} />}
          {overlay === "sheet" && <Dialog fixed data-overlay className="st-sheet" title="Keyboard shortcuts" onClose={closeOverlay}><ShortcutList /></Dialog>}
        </>}>
        {!icons && <ExtraGround />}
        {icons && isHome(projectId) && <FirstHome />}
        <div ref={area} className="st-windows" />
        <SplitGrip surface={surface} />
      </Desktop>
      <Hosts page={surface} />
    </div>
  );
}
/** The ground of an extra OS window: no icons, a click takes the focus from its windows. Its menu holds what its taskbar does, which may be off. */
function ExtraGround() {
  return <div className="st-desk" onPointerDown={(e) => { if (e.button === 0) wm.focusDesktop(); }} onContextMenu={(e) => contextMenu(e, [
    { id: "taskview", label: "Task view", icon: "task-view", kbd: keyFor("wm", "taskView"), run: () => openOverlay("taskview") },
    ...osWindowMenu(), { separator: true },
    { id: "taskbar", label: "Taskbar settings", icon: "settings", run: () => { launch({ app: "settings", state: { tab: "taskbar" } }); } },
  ])} />;
}
/** Draws a surface into the page of its OS window. */
function OsWindow({ page, projectId }: { page: Page; projectId: string }) {
  const desk = wm.useDesks().find((d) => d.id === wm.getActiveDesk());
  const [box] = useState(() => { const el = page.view.document.createElement("div"); el.id = "app"; page.view.document.body.replaceChildren(el); return el; });
  const title = `${wm.surfaceName(page.id)} · ${desk?.name ?? ""} · OpenClapper`;
  useEffect(() => { page.view.document.title = title; }, [title]);
  return createPortal(<ViewContext.Provider value={page.view}><SurfaceView surface={page.id} projectId={projectId} /></ViewContext.Provider>, box);
}
/** An app whose dock panels may be detached. */
const WithPanels = ({ win, children }: { win: wm.Win; children: JSX.Element }) => <PanelsOutContext.Provider value={useWindowPanels(win)}>{children}</PanelsOutContext.Provider>;
function useOsPages(): Page[] {
  const [list, set] = useState(osPages);
  useEffect(() => { set(osPages()); return onOsWindows(() => set(osPages())); }, []);
  return list;
}

function DesktopShell({ projectId, ready }: { projectId: string; ready: boolean }) {
  const windows = wm.useAllWindows();
  const activeDesk = wm.useActiveDesk();
  const focusedId = wm.useFocusedId();
  const shown = wm.useShown();
  const pages = useOsPages();
  const prefs = usePrefs();
  const [theme] = useTheme();
  // How Highlight marks what a search found: on the root element, so menus and dialogs in the body follow it too.
  useEffect(() => eachPage(({ view }) => { view.document.documentElement.dataset.match = prefs.searchMark; }), [prefs.searchMark]);
  const { list } = useProjects(), features = featuresOf(useUser());
  // The project's extensions decide which apps are offered, at home the account's features (set before the taskbar and the windows render).
  setActiveExtensions(isHome(projectId) ? homeExtensions(features) : list?.find((p) => p.id === projectId)?.extensions ?? []);
  // A closed window fades first (the frame's own animation), then leaves the store.
  const [closing, setClosing] = useState<string[]>([]);
  // Pictures that show a composition as it was: drawn again once the project has been open for a moment.
  useEffect(() => { if (!ready) return; const t = setTimeout(() => drawLeftBehind(projectId), LEFT_BEHIND_MS); return () => clearTimeout(t); }, [projectId, ready]);
  useEffect(() => { setCloser((id) => setClosing((c) => (c.includes(id) ? c : [...c, id]))); return () => setCloser(wm.close); }, []);

  // Read when a key is pressed: turning to an OS window with that press moves the focus first.
  const focusedWin = () => wm.getAllWindows().find((w) => w.id === wm.getFocusedId()) ?? null;
  /** Desktop n (1-based) from a digit key, by its physical key. */
  const deskOfKey = (e: KeyboardEvent) => wm.getDesks()[Number(e.code.slice(5)) - 1];
  const onFocused = (fn: (id: string) => void) => () => { const w = focusedWin(); if (w) fn(w.id); };
  const snapTo = (half: "left" | "right") => onFocused((id) => wm.setSnap(id, focusedWin()?.snap === half && focusedWin()?.mode === "snapped" ? null : half));
  const open = (app: string, state?: unknown) => () => { launch({ app, state }); };

  useKeys(bind("global", {
    palette: () => openOverlay("palette"),
    sheet: () => openOverlay("sheet"),
    goFiles: open("files"),
    goMedia: () => openDefaultFolder(placeRoot(projectId), "photo"),
    goProject: open("settings", { tab: isHome(projectId) ? "projects" : "general" }),
    goSettings: open("settings"),
  }));
  useKeys(bind("wm", {
    next: () => wm.cycle(1),
    prev: () => wm.cycle(-1),
    close: onFocused((id) => void requestClose(id)),
    minimize: onFocused(wm.minimize),
    maximize: onFocused(wm.toggleMax),
    snapLeft: snapTo("left"),
    snapRight: snapTo("right"),
    desktop: () => wm.toggleDesktop(),
    taskView: () => openOverlay("taskview"),
    tasks: open("tasks"),
    deskNext: () => wm.switchDesk(1),
    deskPrev: () => wm.switchDesk(-1),
    deskNew: () => { wm.addDesk({ go: true }); },
    deskGo: (e) => { const d = deskOfKey(e); if (d) wm.switchDesk(d.id); else return false; },
    deskMove: (e) => { const w = focusedWin(); const d = deskOfKey(e); if (!w || !d) return false; wm.moveToDesk(w.id, d.id); },
  }));

  const nextTheme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];

  /** What the shell adds to the desktop's right-click menu, under the icons' own entries. */
  const shellMenu: MenuEntry[] = [
    { id: "taskview", label: "Task view", icon: "task-view", kbd: keyFor("wm", "taskView"), run: () => openOverlay("taskview") },
    { id: "newdesk", label: "New desktop", icon: "plus", kbd: keyFor("wm", "deskNew"), run: () => { wm.addDesk({ go: true }); } },
    ...osWindowMenu(),
    { separator: true },
    { id: "theme", label: `Theme: switch to ${nextTheme === "auto" ? "the system's" : nextTheme}`, icon: "palette", run: () => setTheme(nextTheme) },
    { id: "settings", label: "Settings…", icon: "settings", run: open("settings") },
  ];

  return (
    <>
      <SurfaceView surface={wm.MAIN} projectId={projectId} icons={<DesktopIcons projectId={projectId} shellMenu={shellMenu} />} />
      {pages.map((p) => <OsWindow key={p.id} page={p} projectId={projectId} />)}
      {/* Every desktop's windows stay mounted (apps keep their state); the others are hidden. */}
      {ready && windows.map((w) => {
        const def = appDef(w.app);
        if (!def) return null;
        const App = def.component;
        return (
          <Window key={w.id} win={w} focused={w.id === focusedId} away={w.off || w.desk !== activeDesk || (w.surface !== wm.MAIN && !shown.has(w.surface))} closing={closing.includes(w.id)}
            onClosed={() => { setClosing((c) => c.filter((x) => x !== w.id)); wm.close(w.id); }}>
            {w.panel ? <PanelWindow win={w} /> : !extensionOn(def.extension) ? <NeedsExtension id={def.extension!} /> : <WithPanels win={w}><App win={w} focused={w.id === wm.ownerOf(focusedId)} resource={w.resource} projectId={projectId} setTitle={(t) => wm.setTitle(w.id, t)} setRoute={(r) => wm.setRoute(w.id, r)}
              open={(intent) => { launch(intent); }} close={() => void requestClose(w.id)} /></WithPanels>}
          </Window>
        );
      })}
    </>
  );
}
