import { setLogging } from "./log";
import { pretendAway, setOfflineMode } from "./net";
import { persisted } from "./store";

/**
 * What belongs to this phone rather than to the account: offline mode, the camera's buttons,
 * the debug log. Applied at start, before the first request.
 */
export interface LocalSettings {
  /** No requests at all; photos wait in the queue. */
  offlineMode: boolean;
  logging: boolean;
  /** Development builds: the server is pretended away (net.ts). */
  serverAway?: boolean;
  /** How large the camera's buttons are on this device (#426): small on a phone, large on a tablet. */
  cameraButtons?: CameraButtonSize;
  /** Photos taken with this device go into a folder per day in Photos (#746), unless another folder is chosen in the camera. */
  dayFolders?: boolean;
  /** How the app turns while the Camera tab is open (#426): as the device is held, or always landscape or portrait. */
  cameraOrientation?: "auto" | "landscape" | "portrait";
}
export type CameraButtonSize = "s" | "m" | "l";
/** The camera's button sizes (dp): the button, its icon, the shutter. */
export const CAMERA_BUTTONS: Record<CameraButtonSize, { size: number; icon: number; shutter: number }> = {
  s: { size: 40, icon: 18, shutter: 64 },
  m: { size: 48, icon: 22, shutter: 76 },
  l: { size: 60, icon: 28, shutter: 92 },
};

export const settings = persisted<LocalSettings>("settings.v2", { offlineMode: false, logging: false });
/** This device's camera button sizes. */
export const useCameraButtons = () => CAMERA_BUTTONS[settings.use().cameraButtons ?? "m"] ?? CAMERA_BUTTONS.m;

export function setSettings(change: Partial<LocalSettings>) {
  settings.set((s) => ({ ...s, ...change }));
  apply();
}

/** Puts the stored switches into effect. */
export function apply() {
  const s = settings.get();
  setLogging(s.logging);
  pretendAway(!!s.serverAway);
  setOfflineMode(s.offlineMode);
}
