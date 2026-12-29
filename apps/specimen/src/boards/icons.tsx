// The glyph round (#709, part B): what every app and file type has on both clients, what should change and why,
// derived types as variants of their parent, and all of it at real sizes in real components. The proposed glyphs are
// drawn in `icons/glyphs.ts` and are not in the shared set yet. Removed once it is settled.
import { defineBoard } from "../board";
import { Collection, context, Family, Guideline, Inventory, Kept, Proposal } from "./icons/parts";

export default defineBoard({
  name: "Icons: the glyph round",
  issue: 709,
  rows: [
    {
      heading: "1 · Today: every app and file type, on both clients",
      note: <>
        <p>One shared set (<code>packages/design/src/core/glyphs.ts</code>: Tabler 3.51 outline under our names, and fifteen drawn in-house). The Studio and the phone each name a glyph per app and per type in tables of their own; here they stand side by side.</p>
        <p><strong>Found:</strong> two apps and two types with a different glyph on each client (Flows, Timeline); seven types the phone has no entry for; four types that belong to another and show nothing of it; and eleven glyphs that also stand for something else. The scene and <code>film</code> are one drawing under two names.</p>
      </>,
      frames: [{ id: "inventory", title: "The inventory", size: { w: 1700, h: 1780 }, Component: Inventory }],
    },
    {
      heading: "2 · The proposal",
      note: <>
        <p><strong>Seven changes, everything else stays.</strong> Each change has its reason; where it is open there are candidates, the recommended one outlined. Each glyph is drawn large to judge its lines, then at 24, 20 and 16 px. Two are drawn in-house (the tracks, the keyframes) and the derived ones are built on their parents; three are Tabler's.</p>
        <p><strong>To decide:</strong> the Timeline's glyph (tracks or zigzag), Flows' (bulb or keyframes), and for a collection whether the mark or the photos one behind the other. Row 4 shows every choice in place.</p>
      </>,
      frames: [
        { id: "proposal", title: "What changes, and why", size: { w: 1500, h: 900 }, Component: Proposal },
        { id: "kept", title: "What stays, and who keeps a glyph with several meanings", size: { w: 1500, h: 900 }, Component: Kept },
      ],
    },
    {
      heading: "3 · Derived types: the parent with a cue",
      note: <>
        <p>A template is the composition's glyph with a cue, not a glyph of its own; the same for a collection (of photos) and a progression (a timeline inside a shot). Three ways to draw the cue, each applied to all of them, large and at 24 and 16 px, then inside the file's slate at 32, 24 and 16 px.</p>
        <p><strong>Recommended: A, the mark.</strong> <strong>Not a derivation:</strong> the extra (last row, greyed, to compare), the filter, set and location.</p>
      </>,
      frames: [{ id: "family", title: "Parent and variant, three cues", size: { w: 1500, h: 860 }, Component: Family }],
    },
    {
      heading: "4 · At real sizes, in real places",
      note: <>
        <p>Plain at 16, 20 and 24 px; in the slate as a file (plain stick) and as an app (striped) from 16 to 48 px; a file row at 24 and at 20 px, cards, the taskbar with pinned apps and files, and the phone's file rows and tab bar. <strong>Sun at the left, Set at the right.</strong> The switches at the top change the open choices in every place at once; they are kept in the link.</p>
        <p>The first frame is today, to compare. The rows, cards, taskbar and tab bar are the design system's components; the phone's are its web references, since the app itself is React Native.</p>
      </>,
      frames: [
        { id: "context-today", title: "Today", size: { w: 1500, h: 1660 }, Component: context(true) },
        { id: "context", title: "Proposed: try the switches", size: { w: 1500, h: 1660 }, Component: context() },
      ],
    },
    {
      heading: "5 · The collection's slate",
      note: <p>Decided: a collection's slate keeps the <strong>photo colour</strong>; the collection's own colour stays as the <strong>dot</strong> only (<code>fileSlate</code> today gives the stick the collection's colour). Before, after, and after with the proposed glyph; a photo stands first in each list to compare.</p>,
      frames: [{ id: "collection", title: "Before and after", size: { w: 1500, h: 1040 }, Component: Collection }],
    },
    {
      heading: "6 · The guideline",
      note: <p>What would be added to <code>docs/design.md</code>, “Icons” (and the drawing rules to <code>packages/design/GUIDELINES.md</code>). It says what rows 2 and 3 recommend; it changes with the answers.</p>,
      frames: [{ id: "guideline", title: "Glyphs: the proposed text", size: { w: 1100, h: 620 }, Component: Guideline }],
    },
  ],
});
