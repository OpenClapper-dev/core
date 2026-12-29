// The Flows extension in the Studio (docs/features/flows.md): its app, how its files look and its phone tab (the
// device has its own native editor). Imported only by src/extensions.ts.
import { TYPE_GLYPHS } from "@openclapper/design";
import { registerApp } from "../../apps/registry";
import { registerPhoneTab } from "../../devices";
import { registerFileColor, registerMakeable, registerTypeFacts } from "../../fileKinds";
import { fmtSeconds } from "@openclapper/ext-flows";
import { bodyOf } from "./facts";
import "./compositionLights";
import { flowFromRoute, FlowsApp } from "./FlowsApp";

registerApp({
  id: "flows", name: "Flows", glyph: TYPE_GLYPHS.flow, color: 11, tier: "extension", extension: "flows", singleton: false, opens: ["flow"],
  defaultSize: { w: 1320, h: 820 }, minSize: { w: 760, h: 480 }, component: FlowsApp,
  fromRoute: flowFromRoute, about: "Timed programmes for lights and cameras",
});
registerFileColor("flow", 11);
registerMakeable({ type: "flow", extension: "flows" });
registerPhoneTab({ id: "flows", label: "Flows", icon: TYPE_GLYPHS.flow, extension: "flows" });
registerTypeFacts("flow", [
  { key: "length", label: "Length", width: 90, numeric: true, text: (f) => fmtSeconds(bodyOf(f).durationMs), sort: (f) => bodyOf(f).durationMs },
  { key: "tracks", label: "Tracks", width: 90, numeric: true, text: (f) => String(bodyOf(f).tracks.length), sort: (f) => bodyOf(f).tracks.length },
]);
