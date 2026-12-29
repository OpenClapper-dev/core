// What the editor of clips can do, as commands for a window's menus (Frame.tsx): the same in a timeline and in a shot's
// progression. Clip and Playback are menus of their own; the transport over the tracks is a shorter way to some of them.
import type { Command, CommandEntry, CommandMenu } from "@openclapper/design";
import { allClips, CLIP_MS, lengthOf } from "@openclapper/model";
import { prompt } from "../hosts";
import { historyCommands } from "../Frame";
import { keyFor } from "../shortcuts";
import { usePlaying } from "./clock";
import { STEP_MS } from "./time";
import type { Scale } from "./TracksPanel";
import type { Editor } from "./useEditor";

type Key = Parameters<typeof keyFor<"tracks">>[1];
const key = (a: Key) => keyFor("tracks", a);
/** The lengths offered for new clips, s. */
const LENGTHS = [1, 2, 3, 5];

async function askLength(ed: Editor) {
  const [least, most] = [STEP_MS / 1000, CLIP_MS.max / 1000], read = (v: string) => Number(v.replace(",", "."));
  const v = await prompt({ title: "Length of new clips", label: "Seconds", value: String(ed.ms / 1000), check: (x) => (x && read(x) >= least && read(x) <= most ? null : `From ${least} to ${most} seconds`) });
  if (v !== null) ed.setMs(read(v) * 1000);
}

/** `off`: the stage is something else's now (a sketch is edited there, nothing is there to edit). */
export function useTracksMenus(ed: Editor, at: Scale, off: boolean): { edit: CommandEntry[]; zoom: CommandEntry[]; clip: CommandMenu; playback: CommandMenu } {
  const { clock, doc, draw, view, body } = ed, playing = usePlaying(clock), timeline = ed.kind === "timeline", empty = off || !lengthOf(body), fixed = off || ed.readonly, some = !fixed && ed.free(ed.sel).length > 0;
  const act = (id: string, label: string, icon: Command["icon"], k: Key | null, run: () => void, disabled: boolean, more: Partial<Command> = {}): Command => ({ id, label, icon, kbd: k ? key(k) : undefined, run, disabled, ...more });
  const s = String(ed.ms / 1000), lengths = LENGTHS.map(String);
  return {
    edit: [
      ...historyCommands(doc.undo, doc.redo, { undo: key("undo"), redo: key("redo") }, fixed), "-",
      act("cut", "Cut", undefined, "cut", () => ed.copy(true), !some),
      act("copy", "Copy", undefined, "copy", () => ed.copy(false), off || !ed.sel.length),
      act("paste", "Paste at the playhead", "clipboard", "paste", () => ed.paste(), fixed || !ed.canPaste),
      act("clip-duplicate", "Duplicate the clips", "copy", "duplicate", () => (ed.area.current === "stage" ? void draw.duplicate() : ed.duplicate()), !some),
      act("clip-remove", ed.keys.length ? "Delete the keyframes" : "Delete the clips", "trash", "remove", () => (ed.keys.length ? ed.removeKeys() : ed.remove()), fixed || (!ed.keys.length && !some), { danger: true }), "-",
      act("clip-all", "Select every clip", undefined, "all", () => ed.select(allClips(body).map((c) => c.id)), empty),
      { id: "tool", label: "Tool", icon: "brush", button: false, disabled: fixed, value: draw.tool, pick: (t) => { clock.pause(); draw.setTool(t as Parameters<typeof draw.setTool>[0]); }, options: draw.tools.map((t) => ({ value: t.id, label: t.label.split(":")[0], kbd: key(t.id as "select") })) },
    ],
    zoom: [
      act("stage-zoom-in", "Zoom the stage in", "plus", null, view.zoomIn, off), act("stage-zoom-out", "Zoom the stage out", "minus", null, view.zoomOut, off),
      act("stage-fit", "Fit the stage", "collapse", null, view.reset, off), "-",
      act("tracks-wider", "Wider tracks", "zoom-in", null, () => at.put(at.scale * 1.25), empty), act("tracks-narrower", "Narrower tracks", "zoom-out", null, () => at.put(at.scale / 1.25), empty),
      act("tracks-fit", "Fit the tracks into the width", "arrows-horizontal", null, at.fit, empty),
    ],
    clip: { id: "clip", label: "Clip", entries: [
      act("split", "Split at the playhead", "scissors", "split", ed.split, fixed || empty),
      timeline && act("placeholder", "Placeholder", "hourglass", "placeholder", () => ed.addPlaceholder(), fixed),
      timeline && act("chapter", "Chapter", "bookmark", "chapter", () => void ed.chapter(), fixed || !ed.one, { checked: !!ed.one?.chapter }), "-",
      { id: "clip-order", label: "Order", disabled: !some, items: ([["front", "Bring to front", undefined], ["forward", "Bring forward", "arrow-up"], ["backward", "Send backward", "arrow-down"], ["back", "Send to back", undefined]] as const).map(([how, label, icon]) => act(`clip-${how}`, label, icon, how, () => draw.order(how), !draw.can(how))) }, "-",
      act("together", "Keep together", "link", null, () => ed.setTogether(!ed.together), off, { checked: ed.together }),
      act("snap", "Snap", "crosshair", null, () => draw.setSnap(!draw.snap), off, { checked: draw.snap }),
      { id: "clip-length", label: "Length of new clips", icon: "clock", items: [
        { id: "clip-length-s", label: "Seconds", inline: true, button: false, value: s, pick: (v) => ed.setMs(Number(v) * 1000), options: (lengths.includes(s) ? lengths : [...lengths, s].sort((a, b) => Number(a) - Number(b))).map((v) => ({ value: v, label: `${v} s` })) }, "-",
        { id: "clip-length-other", label: "Other…", run: () => void askLength(ed) },
      ] },
    ] },
    playback: { id: "playback", label: "Playback", entries: [
      act("play", playing ? "Pause" : "Play", playing ? "pause" : "play", "play", () => clock.toggle(), empty),
      act("to-start", "To the start", "skip-back", "start", () => ed.seek(0), empty), act("to-end", "To the end", "skip-forward", "end", () => ed.seek(clock.length), empty), "-",
      act("edge-prev", "To the clip edge before", undefined, "prevEdge", () => void ed.toEdge(-1), empty), act("edge-next", "To the next clip edge", undefined, "nextEdge", () => void ed.toEdge(1), empty),
      act("key-prev", "To the keyframe before", undefined, "prevKey", () => void ed.toKey(-1), empty), act("key-next", "To the next keyframe", undefined, "nextKey", () => void ed.toKey(1), empty), "-",
      act("loop", "Loop", "repeat", null, () => ed.setLoop(!ed.loop), off, { checked: ed.loop }),
    ] },
  };
}
