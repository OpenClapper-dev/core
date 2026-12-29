/**
 * The Hardware extension on the phone (docs/features/hardware.md): its app, its camera control, its sync task and its
 * channel on the phone link. Imported only by src/extensions.ts.
 */
import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { registerApp } from "../../apps/registry";
import { registerCameraControlView } from "../../camera/controls";
import { log } from "../../log";
import { onSync } from "../../sync";
import { syncDevices } from "./library";
import { syncMeshNetworks } from "./meshNetworks";
import "./proxy";
import { HardwareSheet } from "./ui/CameraSheet";
import { HardwareApp } from "./ui/HardwareApp";
import { RemotesApp } from "./ui/RemotesApp";

// The camera control the model catalogue names "hardware": the device cards over the camera.
registerCameraControlView("hardware", { Sheet: HardwareSheet });
registerApp({ id: "hardware", label: "Hardware", icon: "light-fixture", needsProject: false, extension: "hardware", Screen: HardwareApp });
// The remotes as a tab of their own (#603): up to four at once, arranged; no project needed, they are the account's.
registerApp({ id: "remotes", label: "Remotes", icon: TYPE_GLYPHS.remote, needsProject: false, extension: "hardware", Screen: RemotesApp });

// Beside the uploads, after them (08-extensions.md): networks first (a light names its network), then the
// devices. It never delays or fails a photo upload.
onSync(async () => {
  try {
    await syncMeshNetworks();
    await syncDevices();
  } catch (e) { log("info", "hardware sync skipped", { error: e }); }
});
