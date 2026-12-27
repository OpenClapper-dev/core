import { emptyCanvas } from "@openclapper/model";
import { StartScreen } from "./StartScreen";
import { registerApp } from "./registry";

/**
 * Canvas as a tab (docs/rewrite/ux-5-phone.md, best on a tablet): the project's canvases, and the Studio's editor in a
 * web view to draw on one (docs/features/canvas.md). A new canvas is opened at once.
 */
const empty = () => emptyCanvas() as unknown as Record<string, unknown>;
const Canvases = ({ active }: { active: boolean }) => <StartScreen type="canvas" body={empty} active={active} />;
registerApp({ id: "canvas", label: "Canvas", icon: "brush", needsProject: true, Screen: Canvases });
