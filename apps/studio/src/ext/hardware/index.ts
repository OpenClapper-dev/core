// The Hardware extension in the Studio (docs/features/hardware.md): its devices in the Devices app, and its phone app
// as a tab a phone can show. Imported only by src/extensions.ts.
import { TYPE_GLYPHS } from "@openclapper/design";
import { HARDWARE_TYPES } from "@openclapper/ext-hardware";
import { registerApp } from "../../apps/registry";
import { registerDeviceView, registerPhoneTab } from "../../devices";
import { registerFileColor } from "../../fileKinds";
import { RemotesApp } from "./RemotesApp";
import { Card, Panel, arrange, commands, cells, menu, setAsleep, useContext } from "./view";

registerDeviceView({ extension: "hardware", kinds: HARDWARE_TYPES, useContext, Card, Panel, menu, cells, arrange, setAsleep, commands });
registerPhoneTab({ id: "hardware", label: "Hardware", icon: "light-fixture", extension: "hardware" });
registerPhoneTab({ id: "remotes", label: "Remotes", icon: TYPE_GLYPHS.remote, extension: "hardware" });
// Remotes (#426): a remote control built from chosen controls of the account's devices; a file of the account home.
registerApp({
  id: "remotes", name: "Remotes", glyph: TYPE_GLYPHS.remote, color: 9, tier: "extension", extension: "hardware", singleton: true, opens: ["remote"],
  defaultSize: { w: 1180, h: 760 }, minSize: { w: 820, h: 480 }, component: RemotesApp,
  fromRoute: (rest) => ({ resource: rest ? { type: "remote", id: rest } : null }), about: "Remote controls built from your devices' controls",
});
registerFileColor("remote", 9);
