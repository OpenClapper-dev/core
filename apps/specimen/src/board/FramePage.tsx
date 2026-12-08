// One frame of a board on its own page (`#/frame/<board>/<frame>`): what the board embeds in an iframe, and what
// "open alone" shows. The component runs at 100 % in a page of the frame's size, so overlays, viewport units and
// shortcuts behave as in the app.
import { useEffect, useLayoutEffect } from "preact/hooks";
import type { FrameDef } from "./define";
import { sizeOf } from "./define";
import { setQuery, toBoard, useParam, type FrameMessage } from "./route";

/** An overlay is open in the frame: Escape is its, not the board's. */
const overlayOpen = () => !!document.querySelector(".oc-floating, [aria-modal='true'], .oc-dialog, .oc-sheet");

/** The frame's page: its component in a box of the frame's size, themed by the `theme` param on the root element. */
export function FramePage({ frame }: { frame: FrameDef }) {
  const [theme] = useParam("theme", "light");
  const { w, h } = sizeOf(frame.size);
  // On the root, so the design system's overlays (portalled to the body) are themed too.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => { delete document.documentElement.dataset.theme; };
  }, [theme]);
  useEffect(() => {
    if (window.parent === window) return undefined;
    // The board sends its query (and this frame's theme) whenever it changes.
    const onMessage = (e: MessageEvent<FrameMessage>) => {
      if (e.origin !== location.origin || e.source !== window.parent || e.data?.oc !== "params") return;
      setQuery(e.data.params, true);
    };
    // Escape gives the board its pointer back, unless something in the frame uses it.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !overlayOpen()) toBoard({ oc: "escape" }); };
    // A pinch (ctrl+wheel) zooms the board, not this page.
    const onWheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); toBoard({ oc: "wheel", x: e.clientX, y: e.clientY, dy: e.deltaY }); } };
    addEventListener("message", onMessage);
    addEventListener("keydown", onKey, true);
    addEventListener("wheel", onWheel, { passive: false });
    return () => { removeEventListener("message", onMessage); removeEventListener("keydown", onKey, true); removeEventListener("wheel", onWheel); };
  }, []);
  return (
    <div className="fr-page">
      <div className="fr-box" style={{ width: w, height: h }}><frame.Component /></div>
    </div>
  );
}
