import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useView, type DockTaker, type PanelPlace, type PanelsOut } from "@openclapper/design";
import { allPages } from "../pages";
import { areaOf } from "./places";
import * as wm from "./wm";
import type { Win } from "./wm";

/**
 * Detached dock panels (#567): a panel of a window that stands in a window of its own, on any surface. The window manager
 * knows it as a window with `panel` (whose, and which); what is in it is drawn by the dock it came from, which stays in
 * its app, so every app's panels can do it and none knows of it. This is what the two say to each other.
 */

/** Where each panel window wants its panel drawn. */
const places = new Map<string, PanelPlace>();
/** The docks of a window: what each draws now, and how it takes a panel back. */
interface Drawing { panels: { id: string; title: string }[]; taker: DockTaker }
const docks = new Map<string, Set<Drawing>>();
const listeners = new Set<() => void>();
const tell = () => { for (const cb of listeners) cb(); };
const panelsOf = (of: string) => wm.getAllWindows().filter((w) => w.panel?.of === of);
const find = (of: string, id: string) => panelsOf(of).find((w) => w.panel!.id === id);

/** A panel window is there while a dock draws its panel, and is called after it and its window. */
function settle(of: string) {
  const drawn = new Map([...(docks.get(of) ?? [])].flatMap((d) => d.panels.map((p) => [p.id, p.title] as const))), owner = wm.getAllWindows().find((w) => w.id === of);
  for (const w of panelsOf(of)) {
    const title = drawn.get(w.panel!.id);
    wm.setOff(w.id, title === undefined);
    if (title !== undefined && owner) wm.setTitle(w.id, `${title} – ${owner.title}`);
  }
}

/** Where the title bar is held when a panel is dragged out of its dock. */
const GRIP = { x: 48, y: 16 };

/** What the docks of a window are offered (`PanelsOutContext`). */
export function useWindowPanels(win: Win): PanelsOut {
  const [seen, look] = useState(0), id = win.id;
  useEffect(() => { const cb = () => look((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  const mine = wm.useAllWindows().filter((w) => w.panel?.of === id), key = mine.map((w) => `${w.id} ${w.panel!.id}`).join();
  useEffect(() => settle(id), [win.title, key]);
  return useMemo((): PanelsOut => ({
    out: new Map(mine.map((w) => [w.panel!.id, places.get(w.id) ?? null])),
    detach: (p, size, to) => {
      const own = wm.getAllWindows().find((w) => w.id === id)!.surface, surface = "over" in to ? allPages().find((x) => x.view === to.over.view)?.id ?? own : own;
      const area = areaOf(surface)?.closest(".oc-desktop__area")?.getBoundingClientRect(), at = "over" in to ? { x: to.over.e.clientX - GRIP.x, y: to.over.e.clientY - GRIP.y } : to.at;
      wm.openPanel(id, p, size, area && { surface, x: at.x - area.left, y: at.y - area.top });
    },
    dock: (panel) => { const w = find(id, panel); if (w) wm.close(w.id); },
    show: (panel) => { const w = find(id, panel); if (w && !w.off) wm.focus(w.id); },
    draws: (panels, taker) => {
      const d: Drawing = { panels, taker }, all = docks.get(id) ?? new Set<Drawing>();
      docks.set(id, all.add(d));
      settle(id);
      return () => { all.delete(d); if (!all.size) docks.delete(id); settle(id); };
    },
  }), [id, key, seen]);
}

/** The inside of a panel window: a place for the dock to draw into. */
export function PanelWindow({ win }: { win: Win }) {
  const box = useRef<HTMLDivElement>(null), view = useView();
  useEffect(() => {
    places.set(win.id, { el: box.current!, view });
    tell();
    return () => { places.delete(win.id); tell(); };
  }, [view]);
  return <div ref={box} className="oc-app st-panel" />;
}

/** The dock a panel window goes back to when it is dropped there: the one that draws its panel. */
export function dockOf(win: Win): DockTaker | undefined {
  return win.panel && [...(docks.get(win.panel.of) ?? [])].find((d) => d.panels.some((p) => p.id === win.panel!.id))?.taker;
}
