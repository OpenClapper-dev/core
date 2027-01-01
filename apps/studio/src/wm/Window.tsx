import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppIcon, AppWindow, useView, ViewContext, type Slate } from "@openclapper/design";
import { appSlate } from "../apps/registry";
import { contextMenu, type MenuEntry } from "../hosts";
import { requestClose } from "./closeGuards";
import { WindowIdContext } from "./keyboard";
import { canOpen, newOsWindow } from "./osWindows";
import { onAreas, drawn, forget, placed, scrollBack, viewIn } from "./places";
import { startSplitDrag } from "./SplitGrip";
import { HANDLE_DIRS, useWindowDrag } from "./useWindowDrag";
import { keyFor } from "../shortcuts";
import * as wm from "./wm";
import type { Win } from "./wm";

/** Where a window shrinks to when minimised: the taskbar button it is behind (its own, its app's, "»"), else its app's pin. */
function taskButton(win: Win, page: Document): DOMRect | undefined {
  const el = page.querySelector(`[data-task-id~="${win.id}"]`) ?? page.querySelector(`[data-pin-id="app:${win.app}"]`);
  return el?.getBoundingClientRect();
}

/** A window's icon with its mark. */
export const WinIcon = ({ win, size, slate }: { win: Win; size: number; /** What it shows, when that is not the app. */ slate?: Slate }) => <span className="st-winicon"><AppIcon {...slate ?? appSlate(win.app)} size={size} />{win.mark && <i role="img" aria-label={win.mark} title={win.mark} />}</span>;

/** A window's actions (title bar and taskbar right-click): sizes, snapping, desktops, close. */
export function windowMenu(win: Win, extra: MenuEntry[] = []): MenuEntry[] {
  const desks = win.panel ? [] : wm.getDesks();
  return [
    ...(win.panel ? [{ id: "dock", label: "Dock again", icon: "sidebar", run: () => wm.close(win.id) } satisfies MenuEntry, { separator: true } satisfies MenuEntry] : []),
    ...extra,
    { id: "min", label: "Minimise", icon: "minus", run: () => wm.minimize(win.id) },
    { id: "max", label: win.mode === "max" ? "Restore" : "Maximise", icon: win.mode === "max" ? "restore" : "maximize", run: () => wm.toggleMax(win.id) },
    { id: "left", label: "Snap left", icon: "sidebar", kbd: keyFor("wm", "snapLeft"), run: () => wm.setSnap(win.id, "left") },
    { id: "right", label: "Snap right", icon: "columns", kbd: keyFor("wm", "snapRight"), run: () => wm.setSnap(win.id, "right") },
    { separator: true },
    ...(win.panel && !canOpen && win.surface === wm.MAIN ? [] : [{ heading: "Move to" } satisfies MenuEntry]),
    ...(canOpen || win.surface !== wm.MAIN ? [
      ...[wm.MAIN, ...wm.getSurfaces().map((s) => s.id)].filter((s) => win.desk === wm.getActiveDesk() && s !== win.surface).map((s): MenuEntry => ({ id: `surface-${s}`, label: wm.surfaceName(s), icon: "window", run: () => wm.moveToSurface(win.id, s) })),
      ...(canOpen && win.desk === wm.getActiveDesk() ? [{ id: "surface-new", label: "New OS window", icon: "external", run: () => newOsWindow(win.id) } satisfies MenuEntry] : []),
    ] : []),
    ...desks.map((d, i): MenuEntry => ({ id: `desk-${d.id}`, label: d.name, icon: "desktop", checked: d.id === win.desk ? true : undefined, disabled: d.id === win.desk, kbd: i < 9 ? keyFor("wm", "deskMove", i) : undefined, run: () => wm.moveToDesk(win.id, d.id) })),
    ...(win.panel ? [] : [
      { id: "desk-new", label: "New desktop", icon: "plus", run: () => wm.moveToDesk(win.id, "new") } satisfies MenuEntry,
      { separator: true } satisfies MenuEntry,
      { id: "close", label: "Close window", icon: "close", danger: true, kbd: keyFor("wm", "close"), run: () => void requestClose(win.id) } satisfies MenuEntry,
    ]),
  ];
}

/**
 * One window: the design system's frame, moved and sized by the window manager. Geometry comes
 * from the store (inline in normal mode, the frame's own classes for maximised, snapped and
 * minimised); during a drag the frame is written directly and committed once at the end. A window
 * of another desktop, or of an OS window that is not open, stays mounted but hidden, so its app keeps its state. Its
 * elements are in the OS window it stands in (places.ts).
 */
export function Window(props: WindowProps) {
  const { win } = props, [, again] = useState(0);
  useEffect(() => onAreas(() => again((n) => n + 1)), []);
  useEffect(() => () => forget(win.id), []);
  const box = placed(win), view = viewIn(box), away = props.away || !drawn(win);
  useLayoutEffect(() => { if (!away) scrollBack(win.id); }, [away, view]);
  return createPortal(<ViewContext.Provider value={view}><Frame {...props} away={away} /></ViewContext.Provider>, box);
}
interface WindowProps { win: Win; focused: boolean; away?: boolean; closing?: boolean; onClosed: () => void; children: ComponentChildren }
function Frame({ win, focused, away, closing, onClosed, children }: WindowProps) {
  const ref = useRef<HTMLElement>(null), view = useView();
  const { onBarPointerDown, onHandlePointerDown } = useWindowDrag(win, ref);
  const normal = win.mode === "normal";
  const b = win.bounds;
  return (
    <AppWindow frameRef={ref} title={win.title} icon={<WinIcon win={win} size={16} />} drawIcon={(slate) => <WinIcon win={win} size={16} slate={slate} />} closeKey={keyFor("wm", "close")} focused={focused} resizable={false}
      state={win.mode === "snapped" ? `snap-${win.snap ?? "left"}` : win.mode} closing={closing} onClosed={onClosed} minimizeTarget={win.mode === "min" ? taskButton(win, view.document) : undefined}
      className={away ? "st-away" : undefined} aria-hidden={away || undefined} data-win-id={win.id}
      style={{ left: b.x, top: b.y, width: b.w, height: b.h, zIndex: win.z }}
      onFocus={() => { if (wm.getFocusedId() !== win.id) wm.focus(win.id); }}
      onClose={() => void requestClose(win.id)} onMinimize={() => wm.minimize(win.id)} onMaximize={() => wm.toggleMax(win.id)}
      onBarPointerDown={onBarPointerDown} onBarContextMenu={(e) => { if (!(e.target as HTMLElement).closest("button, input")) contextMenu(e, windowMenu(win)); }}
      frame={<>
        {/* A snapped window keeps its inner edge, and it moves the split: the window beside follows. */}
        {win.mode === "snapped" && <div className={`st-handle st-handle--${win.snap === "left" ? "e" : "w"}`} onPointerDown={startSplitDrag(win.surface)} onDblClick={() => wm.setSplit(wm.SPLIT_DEFAULT, win.surface)} />}
        {normal && HANDLE_DIRS.map((dir) => <div key={dir} className={`st-handle st-handle--${dir}`} onPointerDown={(e) => onHandlePointerDown(e, dir)} />)}
      </>}>
      <WindowIdContext.Provider value={win.id}>{children}</WindowIdContext.Provider>
    </AppWindow>
  );
}
