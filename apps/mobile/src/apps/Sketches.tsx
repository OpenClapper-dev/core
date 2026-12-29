import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { emptySketch } from "@openclapper/model";
import { StartScreen } from "./StartScreen";
import { registerApp } from "./registry";

/**
 * Sketch as a tab (docs/rewrite/ux-5-phone.md, best on a tablet): the project's sketches, and the Studio's editor in a
 * web view to draw on one (docs/features/sketch.md). A new sketch is opened at once.
 */
const empty = () => emptySketch() as unknown as Record<string, unknown>;
const Sketches = ({ active }: { active: boolean }) => <StartScreen type="sketch" body={empty} active={active} />;
registerApp({ id: "sketch", label: "Sketch", icon: TYPE_GLYPHS.sketch, needsProject: true, Screen: Sketches });
