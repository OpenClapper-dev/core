// How Settings › Properties shows the catalogue: as a list or as a graph, narrowed, and how the graph is drawn. The window's
// View menu and the page share it. What View sets is kept with the account, what the page is narrowed to with the window.
import { useRef, useState } from "preact/hooks";
import type { CommandEntry } from "@openclapper/design";
import { useAppView } from "../../../prefs";
import { keyFor } from "../../../shortcuts";
import type { Look } from "./layout";

/** What the menu asks of the graph while it is on screen. */
export interface GraphHandle { zoomIn: () => void; zoomOut: () => void; fit: () => void; full: () => void; arrange: () => void }

export function usePropertiesView() {
  const [shown, setShown] = useAppView<string>("settings", "properties", "list"), graph = shown === "graph";
  const [look, setLook] = useAppView<string>("settings", "graph.rows", "compact");
  /** "one" and "several" on every reference, else only "several". */
  const [words, setWords] = useAppView("settings", "graph.words", false);
  /** A reference to several types is a line per type, else one that parts. */
  const [each, setEach] = useAppView("settings", "graph.each", false);
  const [orphans, setOrphans] = useAppView("settings", "graph.orphans", false);
  const [scope, setScope] = useState("all"), [section, setSection] = useState<string | null>(null);
  const handle = useRef<GraphHandle | null>(null);
  const zoom = (id: keyof GraphHandle & ("zoomIn" | "zoomOut" | "fit" | "full"), label: string, icon: "plus" | "minus" | "collapse" | "expand"): CommandEntry => ({ id: `graph-${id}`, label, icon, kbd: keyFor("properties", id), disabled: !graph, run: () => handle.current?.[id]() });
  const entries: CommandEntry[] = [
    { id: "properties", label: "Shown as", inline: true, value: shown, pick: setShown, options: [{ value: "list", label: "List", icon: "list" }, { value: "graph", label: "Graph", icon: "graph" }] },
    "-",
    { id: "graph-shows", label: "In the graph", icon: "eye", disabled: !graph, items: [
      { id: "graph-rows", label: "Rows", inline: true, button: false, value: look, pick: setLook, options: [{ value: "compact", label: "Name only" }, { value: "typed", label: "With the field type" }, { value: "sections", label: "Under their sections" }] },
      "-",
      { id: "graph-words", label: "“One” or “several” on every reference", checked: words, run: () => setWords(!words) },
      { id: "graph-each", label: "A line for each file type", checked: each, run: () => setEach(!each) },
      { id: "graph-orphans", label: "Orphaned file types and properties", checked: orphans, disabled: scope !== "all" || section !== null, run: () => setOrphans(!orphans) },
    ] },
    zoom("zoomIn", "Zoom in", "plus"), zoom("zoomOut", "Zoom out", "minus"), zoom("fit", "Show everything", "collapse"), zoom("full", "100 %", "expand"),
    { id: "graph-arrange", label: "Arrange", icon: "grid", disabled: !graph, run: () => handle.current?.arrange() },
    "-",
  ];
  return { graph, shown, setShown, look: (["compact", "typed", "sections"].includes(look) ? look : "compact") as Look, words, each, orphans, setOrphans, scope, setScope, section, setSection, handle, entries };
}
export type PropertiesView = ReturnType<typeof usePropertiesView>;
