/**
 * What the task manager lists (docs/features/desktop.md, "Task manager"; #742): the window manager's desktops, OS windows,
 * windows and detached panels as rows, in the order they stand in. Pure, tested in rows.test.ts.
 */
import { MAIN, type Desk, type Surface, type Win } from "../wm/wm.ts";

export type Grouping = "desk" | "app" | "none";
/** The choices of its View menu. `os`: when an OS window has a row of its own. */
export interface TaskView { group: Grouping; os: "several" | "always" | "never"; panels: boolean; minimised: boolean }
export const TASK_VIEW: TaskView = { group: "desk", os: "several", panels: true, minimised: true };

/** `key` is a row's own; `n`: how many windows stand under it, detached panels not counted. */
export type Row =
  | { kind: "desk"; key: string; desk: Desk; n: number }
  | { kind: "os"; key: string; desk: string; surface: string; n: number }
  | { kind: "app"; key: string; app: string; n: number }
  | { kind: "win"; key: string; win: Win; depth: number; /** A detached panel's window. */ owner?: Win };
export const deskKey = (id: string) => `desk:${id}`;
export const osKey = (desk: string, surface: string) => `os:${desk}:${surface}`;
export const appKey = (app: string) => `app:${app}`;

export interface Listed { desks: readonly Desk[]; surfaces: readonly Surface[]; windows: readonly Win[] }
/**
 * The rows in sight. `fits`: what the search and the app's filter leave; null while neither narrows, then empty desktops
 * are listed too. `folded`: the keys of the groups that are closed.
 */
export function taskRows({ desks, surfaces, windows }: Listed, view: TaskView, fits: ((w: Win) => boolean) | null, folded: ReadonlySet<string>): Row[] {
  // A panel its window does not draw now is nowhere to be seen.
  const all = windows.filter((w) => !w.off), byId = new Map(all.map((w) => [w.id, w]));
  const listed = all.filter((w) => (view.panels || !w.panel) && (view.minimised || w.mode !== "min") && (!fits || fits(w))), there = new Set(listed.map((w) => w.id));
  /** Windows with their detached panels under them, wherever those stand; one whose window is not listed stands alone. */
  const under = (list: readonly Win[], depth: number): Row[] => list.filter((w) => !w.panel || !there.has(w.panel.of)).flatMap((w): Row[] => [
    { kind: "win", key: w.id, win: w, depth, owner: w.panel && byId.get(w.panel.of) },
    ...listed.filter((p) => p.panel?.of === w.id).map((p): Row => ({ kind: "win", key: p.id, win: p, depth: depth + 1, owner: w })),
  ]);
  const count = (list: readonly Win[]) => list.filter((w) => !w.panel).length;
  if (view.group === "none") return under(listed, 0);
  if (view.group === "app") return [...new Set(listed.map((w) => w.app))].flatMap((app): Row[] => {
    const mine = listed.filter((w) => w.app === app), key = appKey(app);
    return [{ kind: "app", key, app, n: count(mine) }, ...(folded.has(key) ? [] : under(mine, 1))];
  });
  return desks.flatMap((desk): Row[] => {
    const mine = listed.filter((w) => w.desk === desk.id), key = deskKey(desk.id);
    if (fits && !mine.length) return [];
    const head: Row = { kind: "desk", key, desk, n: count(mine) };
    if (folded.has(key)) return [head];
    const extra = surfaces.filter((s) => s.desk === desk.id).sort((a, b) => a.n - b.n);
    // A desktop that is one OS window needs no row for it.
    if (view.os === "never" || (view.os === "several" && !extra.length)) return [head, ...under(mine, 1)];
    return [head, ...[MAIN, ...extra.map((s) => s.id)].flatMap((surface): Row[] => {
      const here = mine.filter((w) => w.surface === surface), k = osKey(desk.id, surface);
      if (fits && !here.length) return [];
      return [{ kind: "os", key: k, desk: desk.id, surface, n: count(here) }, ...(folded.has(k) ? [] : under(here, 2))];
    })];
  });
}
/** The row a window's row stands in: where ← goes from it. */
export function parentOf(rows: readonly Row[], key: string): string | null {
  const at = rows.findIndex((r) => r.key === key), row = rows[at];
  if (!row || row.kind === "desk" || row.kind === "app") return null;
  for (let i = at - 1; i >= 0; i--) {
    const r = rows[i];
    if (row.kind === "os" ? r.kind === "desk" : r.kind !== "win" || r.depth < row.depth) return r.key;
  }
  return null;
}

/** Whether moving a window there would do something: a detached panel stays on its window's desktop, a window that stands there stays. */
export const canMove = (w: Win, desk: string, surface: string): boolean => (w.desk === desk ? w.surface !== surface : !w.panel);
/** The window in front on each OS window that can be seen, the task manager itself (`but`) left out: one looks through it. */
export function inFront(windows: readonly Win[], active: string, shown: ReadonlySet<string>, but: string): ReadonlySet<string> {
  const top = new Map<string, Win>();
  for (const w of windows) if (w.desk === active && !w.off && w.mode !== "min" && w.id !== but && (w.surface === MAIN || shown.has(w.surface))) { const was = top.get(w.surface); if (!was || w.z > was.z) top.set(w.surface, w); }
  return new Set([...top.values()].map((w) => w.id));
}
