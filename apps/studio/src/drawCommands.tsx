// What the drawing module can do, as commands for a window's menus (Frame.tsx): the same in a sketch, on a board and in a
// composition. The keys are each app's own from the shortcut table.
import type { Command, CommandEntry, CommandMenu, IconName } from "@openclapper/design";
import { orderLabel, ZoomNow, type Draw, type DrawView } from "@openclapper/draw";
import { historyCommands } from "./Frame";
import { keyFor } from "./shortcuts";

type Scope = "sketch" | "board" | "composition";
type Step = { can: boolean; run: () => void } | undefined;
const ORDER = [["front", undefined], ["forward", "arrow-up"], ["backward", "arrow-down"], ["back", undefined]] as const satisfies readonly (readonly [string, IconName | undefined])[];
/** Edit: undo and redo, then what is done to the selected objects. `more` goes after them, before Delete; `own`: Delete takes
 * something of the surface's own that is selected. */
export function drawEdit(scope: Scope, draw: Draw, undo: Step, redo: Step, more: CommandEntry[] = [], own?: Step): CommandMenu {
  const off = draw.readonly, key = (a: "undo" | "redo" | "duplicate" | "group" | "ungroup" | "remove" | "front" | "forward" | "backward" | "back") => keyFor(scope, a);
  const order: Command[] = ORDER.map(([how, icon]) => ({ id: `order-${how}`, label: orderLabel(how), icon, kbd: key(how), disabled: off || !draw.can(how), run: () => draw.order(how) }));
  return { id: "edit", label: "Edit", entries: [
    ...historyCommands(undo, redo, { undo: key("undo"), redo: key("redo") }), "-",
    { id: "object-duplicate", label: "Duplicate", icon: "copy", kbd: key("duplicate"), disabled: off || !draw.can("duplicate"), run: () => void draw.duplicate() },
    { id: "group", label: "Group", icon: "group", kbd: key("group"), disabled: off || !draw.can("group"), run: () => void draw.group() },
    { id: "ungroup", label: "Ungroup", kbd: key("ungroup"), disabled: off || !draw.can("ungroup"), run: () => void draw.ungroup() },
    { id: "order", label: "Order", disabled: off || !draw.ids.length, items: order }, ...more, "-",
    { id: "object-remove", label: "Delete", icon: "trash", danger: true, kbd: key("remove"), disabled: !own?.can && (off || !draw.can("remove")), run: () => void (own?.can ? own.run() : draw.remove()) }, "-",
    { id: "snap", label: "Snap", icon: "crosshair", checked: draw.snap, disabled: off, run: () => draw.setSnap(!draw.snap) },
  ] };
}

/** View: the zoom. `full`: the surface knows 100 %; `whole`: what fitting shows. */
export function drawZoom(scope: Scope, view: DrawView, whole: string, full?: boolean): CommandEntry[] {
  return [
    { id: "zoom-in", label: "Zoom in", icon: "plus", kbd: keyFor(scope, "zoomIn"), run: view.zoomIn },
    { id: "zoom-out", label: "Zoom out", icon: "minus", kbd: keyFor(scope, "zoomOut"), run: view.zoomOut },
    { id: "zoom-fit", label: whole, icon: "collapse", kbd: keyFor(scope, "fit"), run: view.reset, button: { draw: () => <ZoomNow view={view} title={`${whole} (${keyFor(scope, "fit")})`} /> } },
    full && { id: "zoom-full", label: "100 %", icon: "expand", kbd: keyFor(scope as "board", "full"), run: () => view.zoomTo(1) },
  ];
}

/** Draw: the tools, as the strip of tools has them. */
export function drawTools(scope: Scope, draw: Draw, setTool: (id: string) => void = (id) => draw.setTool(id as Parameters<Draw["setTool"]>[0])): CommandMenu {
  return { id: "draw", label: "Draw", entries: [{ id: "tool", label: "Tool", inline: true, button: false, disabled: draw.readonly, value: draw.tool, pick: setTool, options: draw.tools.map((t) => ({ value: t.id, label: t.label.split(":")[0], kbd: keyFor(scope, t.id as "pen") })) }] };
}
/** The buttons of a drawing's bar: the undo pair and the zoom; on the phone two fingers zoom, and a button fits. */
export const drawBar = (hosted?: boolean, more: readonly string[] = []): string[] => ["undo", "redo", ...(hosted ? ["zoom-fit"] : ["zoom-out", "zoom-fit", "zoom-in"]), ...more];
