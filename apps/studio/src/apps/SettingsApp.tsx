import { useEffect, useState } from "preact/hooks";
import { FormField, Kbd, Segmented, SettingsGroup, SettingsLayout, Switch, type Command, type IconName } from "@openclapper/design";
import { useInstance } from "../instance";
import { setPrefs, usePrefs, usePrefsState } from "../prefs";
import { SCOPES, keysLabel, shortcutsOf, type ScopeId } from "../shortcuts";
import { THEMES, useTheme, type Theme } from "../theme";
import * as store from "../files";
import { Frame } from "../Frame";
import { useProjects } from "../projects";
import { isHome } from "../place";
import { featuresOf, useUser } from "../user";
import { AccountPage, useWorkspaceList, WorkspacePage, WorkspacesPage } from "./AccountPage";
import { PROJECT_TABS, ProjectPage, type ProjectTab } from "./ProjectApp";
import { usePropertiesView } from "./project/graph/view";
import { SecurityPage } from "./SecurityPage";
import { TaskbarPage } from "./TaskbarPage";
import { appSlate, launch, YOUR_PAGES, type AppProps } from "./registry";
import type { ResourceRef } from "../wm/wm";
import { placeRoot } from "../place";

const TABS = ["appearance", "files", "taskbar", "account", "security", "shortcuts", "about", "workspaces", ...PROJECT_TABS] as const;
/** A fixed page, or one workspace's page (`ws:<id>`). */
type Tab = (typeof TABS)[number] | `ws:${string}`;
const isTab = (v: unknown): v is Tab => typeof v === "string" && (TABS.includes(v as (typeof TABS)[number]) || v.startsWith("ws:"));
const TITLE: Record<(typeof TABS)[number], string> = { workspaces: "Workspaces", appearance: "Appearance", files: "Files", taskbar: "Taskbar", account: "Account", security: "Security", shortcuts: "Keyboard shortcuts", about: "About", general: "General", members: "Members", customizations: "Customizations", properties: "Properties", naming: "Naming patterns", extensions: "Extensions", projects: "All projects" };
/** The entry of a project's Settings that opens one's own. */
const YOURS = "yours";
/** A settings page file's page, as a tab (#426: one file per page; "project" is the General page). */
const PAGE_TAB: Record<string, Tab> = { general: "general", properties: "properties", naming: "naming", customizations: "customizations", extensions: "extensions", appearance: "appearance", files: "files", taskbar: "taskbar", account: "account", security: "security", shortcuts: "shortcuts" };

/** Every shortcut of the registry, scope by scope: the same list as the `?` sheet and docs/shortcuts.md. */
export function ShortcutList() {
  return (
    <>
      {(Object.keys(SCOPES) as ScopeId[]).map((id) => (
        <SettingsGroup key={id} title={SCOPES[id].label}>
          <dl className="st-keys">{shortcutsOf(id).map((s) => <div key={s.action}><dt>{s.label}</dt><dd><Kbd keys={keysLabel(s)} /></dd></div>)}</dl>
        </SettingsGroup>
      ))}
    </>
  );
}

/**
 * Settings (docs/rewrite/09-shells.md, #426), by scope (#748): in a project the project's pages (General, properties, naming
 * patterns, extensions with the feature) and the way to one's own; at home one's own (appearance, files, taskbar, account,
 * security, shortcuts), the workspaces and all projects, which a project shows in a window of its own ("Your settings", the app
 * `yours`). Each page is a file in its root's Settings folder; opening one (or a property, a naming pattern, the
 * preferences) shows its page.
 */
export function SettingsApp({ win, projectId, setTitle, setRoute }: AppProps) {
  const st = win.state as { tab?: string; open?: ResourceRef } | undefined, own = win.app === "yours" || isHome(projectId), first: Tab = own ? "appearance" : "general";
  const granted = featuresOf(useUser()).length > 0;
  const fits = (t: Tab | null): t is Tab => !!t && (t !== "extensions" || granted) && (YOUR_PAGES.includes(t) || t.startsWith("ws:")) === own;
  const asked = st?.tab;
  const { files } = store.useRoot(placeRoot(projectId));
  const home = store.useRoot("home");
  const tabOf = (r: ResourceRef | null): Tab | null => {
    if (!r) return null;
    if (r.type === "property") return "properties";
    if (r.type === "naming") return "naming";
    if (r.type === "preferences") return "appearance";
    const f = [...(files ?? []), ...(home.files ?? [])].find((x) => x.id === r.id);
    return PAGE_TAB[(f?.body as { page?: string } | undefined)?.page ?? ""] ?? null;
  };
  const named = (): Tab => { const t = tabOf(st?.open ?? null) ?? (isTab(asked) ? asked : first); return fits(t) ? t : first; };
  const [tab, setTab] = useState<Tab>(named);
  // Launched again (a link, a page file opened): the page it names, or the first one; a file's page once the files are there.
  useEffect(() => { if (win.stateSeq) setTab(named()); }, [win.stateSeq]);
  useEffect(() => { const t = tabOf(st?.open ?? null); if (fits(t)) setTab(t); }, [!!files, !!home.files]);
  const project = useProjects().list?.find((p) => p.id === projectId);
  const wsList = useWorkspaceList();
  const wsOpen = tab.startsWith("ws:") ? wsList.list?.find((w) => w.id === tab.slice(3)) : undefined;
  const titleOf = (t: Tab) => (t === "general" ? project?.name ?? "Project" : t.startsWith("ws:") ? wsOpen?.name ?? "Workspace" : TITLE[t as (typeof TABS)[number]]);
  const title = `${win.app === "yours" ? "Your settings" : "Settings"} · ${titleOf(tab)}`;
  useEffect(() => { setTitle(title); setRoute(tab === first ? "" : tab); }, [tab, title]);
  const [theme, setTheme] = useTheme();
  const prefs = usePrefs();
  const saved = usePrefsState();
  const instance = useInstance();
  const sections: { label: string; items: { id: string; label: string; icon: IconName }[] }[] = own ? [
        { label: "You", items: [{ id: "appearance", label: "Appearance", icon: "palette" }, { id: "files", label: "Files", icon: "folder" }, { id: "taskbar", label: "Taskbar", icon: "taskbar" }, { id: "account", label: "Account", icon: "user" }, { id: "security", label: "Security", icon: "lock" }, { id: "shortcuts", label: "Shortcuts", icon: "keyboard" }, { id: "about", label: "About", icon: "info" }] },
        { label: "Workspaces", items: [{ id: "workspaces", label: "All workspaces", icon: "users" }, ...(wsList.list ?? []).map((w) => ({ id: `ws:${w.id}`, label: w.name, icon: (w.personal ? "user" : "users") as "user" | "users" }))] },
        { label: "Projects", items: [{ id: "projects", label: "All projects", icon: "files" }] },
      ] : [
        { label: project?.name ?? "This project", items: [{ id: "general", label: "General", icon: "reel" }, { id: "members", label: "Members", icon: "users" }, { id: "properties", label: "Properties", icon: "tag" }, { id: "naming", label: "Naming patterns", icon: "edit" }, ...(granted ? [{ id: "extensions", label: "Extensions", icon: "extension" as const }] : []), { id: "customizations", label: "Customizations", icon: "sliders" }] },
        { label: "Yours", items: [{ id: YOURS, label: "Your settings", icon: "home" }] },
      ];
  const go = (id: string) => { if (id === YOURS) launch({ app: "yours" }); else setTab(id as Tab); };
  const properties = usePropertiesView();
  const pages = sections.map((x): Command => (x.items.length === 1 ? { id: `page-${x.items[0].id}`, label: x.items[0].label, button: false, run: () => go(x.items[0].id) } : { id: `pages-${x.label}`, label: x.label, button: false, value: tab, pick: (t) => setTab(t as Tab), options: x.items.map((i) => ({ value: i.id, label: i.label })) }));
  const note = <p className="st-note">{saved === "unsaved" ? "Not saved to your account yet: the server could not be reached. It is kept in this browser and saved when it answers again." : "Saved with your account. Window layouts stay with this browser."}</p>;
  return (
    <Frame app={win.app} slate={appSlate("settings")} name={title} menus={[{ id: "view", label: "View", entries: tab === "properties" ? [...properties.entries, ...pages] : pages }]}><SettingsLayout value={tab} onChange={go} title={titleOf(tab)} wide={tab === "properties" || tab === "naming" || tab === "members" || tab.startsWith("ws:")}
      sections={sections}>
      {(PROJECT_TABS as readonly string[]).includes(tab) && <ProjectPage tab={tab as ProjectTab} winId={win.id} projectId={projectId} properties={properties} />}
      {tab === "appearance" && (
        <>
          <SettingsGroup title="Theme">
            <FormField label="Colours"><span><Segmented label="Theme" value={theme} onChange={(v) => setTheme(v as Theme)} options={THEMES.map((t) => ({ value: t, label: t === "auto" ? "As the system" : t === "light" ? "Light" : "Dark", icon: t === "auto" ? "desktop" : t === "light" ? "sun" : "moon" }))} /></span></FormField>
          </SettingsGroup>
          {note}
          <SettingsGroup title="Files with a picture">
            <FormField label="In lists"><span><Segmented label="Files in lists" value={prefs.rowArt} onChange={(v) => setPrefs({ rowArt: v as typeof prefs.rowArt })} options={[{ value: "picture", label: "Picture in the type's slate" }, { value: "icon", label: "Icon only" }]} /></span></FormField>
            <FormField label="On cards"><span><Segmented label="Files on cards" value={prefs.cardArt} onChange={(v) => setPrefs({ cardArt: v as typeof prefs.cardArt })} options={[{ value: "picture", label: "Picture with the type's mark" }, { value: "icon", label: "Icon only" }]} /></span></FormField>
            <FormField label="Type's mark on cards"><span><Segmented label="Type's mark on cards" value={prefs.cardMark} onChange={(v) => setPrefs({ cardMark: v as typeof prefs.cardMark })} options={[{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }]} /></span></FormField>
          </SettingsGroup>
          <SettingsGroup title="Search">
            <FormField label="Matched text in a search"><span><Segmented label="Matched text in a search" value={prefs.searchMark} onChange={(v) => setPrefs({ searchMark: v as typeof prefs.searchMark })} options={[{ value: "accent", label: "Accent" }, { value: "amber", label: "Amber" }]} /></span></FormField>
          </SettingsGroup>
          <SettingsGroup title="Media">
            <FormField label="Collection mark"><span><Segmented label="Collection mark" value={prefs.collectionMark} onChange={(v) => setPrefs({ collectionMark: v as typeof prefs.collectionMark })} options={[{ value: "bar", label: "Bar below" }, { value: "barleft", label: "Bar left" }, { value: "dot", label: "Dot" }, { value: "frame", label: "Frame" }]} /></span></FormField>
          </SettingsGroup>
          <SettingsGroup title="Start">
            <FormField label="When the Studio starts" hint="A page that is loaded again stays where it was."><span><Segmented label="When the Studio starts" value={prefs.startAt} onChange={(v) => setPrefs({ startAt: v as typeof prefs.startAt })} options={[{ value: "last", label: "The place used last" }, { value: "home", label: "Home" }, { value: "ask", label: "Ask" }]} /></span></FormField>
          </SettingsGroup>
          <SettingsGroup title="Desktop">
            <Switch checked={prefs.binOnDesktop} onChange={(v) => setPrefs({ binOnDesktop: v })}>Recycle bin on the desktop</Switch>
          </SettingsGroup>
        </>
      )}
      {tab === "files" && (
        <>
          {note}
          <SettingsGroup title="New files">
            <FormField label="Made or imported at the top" hint="Of a project or of your Home. What is made inside a folder stays there.">
              <span><Segmented label="New files at the top" value={prefs.newAtTop ? "top" : "default"} onChange={(v) => setPrefs({ newAtTop: v === "top" })} options={[{ value: "default", label: "Go to their default folder" }, { value: "top", label: "Stay at the top" }]} /></span>
            </FormField>
          </SettingsGroup>
          <SettingsGroup title="Pictures on a board">
            <FormField label="A picture pasted on a board" hint="Also one dropped on it from outside. On the board it is no file of the project: it is copied and deleted with the board, and a link to it in a content goes with it.">
              <span><Segmented label="A picture pasted on a board" value={prefs.pastedTo} onChange={(v) => setPrefs({ pastedTo: v as typeof prefs.pastedTo })} options={[{ value: "board", label: "Stays on the board" }, { value: "photos", label: "Goes to Photos" }, { value: "pasted", label: "Goes to Photos › Pasted" }]} /></span>
            </FormField>
          </SettingsGroup>
          <SettingsGroup title="In a project">
            <Switch checked={prefs.homeInFiles} onChange={(v) => setPrefs({ homeInFiles: v })}>Show Home under the project's folders</Switch>
            <Switch checked={prefs.contentInTree} onChange={(v) => setPrefs({ contentInTree: v })}>Content folders in the folder tree</Switch>
          </SettingsGroup>
        </>
      )}
      {tab === "taskbar" && <TaskbarPage note={note} />}
      {tab === "account" && <AccountPage />}
      {tab === "security" && <SecurityPage />}
      {tab === "workspaces" && <WorkspacesPage list={wsList.list} error={wsList.error} reload={wsList.reload} onOpen={(id) => setTab(`ws:${id}`)} />}
      {wsOpen && <WorkspacePage ws={wsOpen} onChanged={wsList.reload} />}
      {tab === "shortcuts" && <ShortcutList />}
      {tab === "about" && (
        <SettingsGroup title="OpenClapper Studio">
          <dl className="st-keys">
            <div><dt>Version</dt><dd>{__OPENCLAPPER_VERSION__}</dd></div>
            <div><dt>Build</dt><dd>{__OPENCLAPPER_COMMIT__}</dd></div>
            <div><dt>Installation</dt><dd>{instance || "production"}</dd></div>
          </dl>
        </SettingsGroup>
      )}
    </SettingsLayout></Frame>
  );
}
