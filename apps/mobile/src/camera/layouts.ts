import { BUILTIN_LAYOUTS, copyName, isBuiltinLayout, layoutError, type LayoutBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { device, setDeviceLayout } from "../device";
import { previewLayout } from "../link";
import { homeFiles } from "../media/homeFiles";
import { change, make } from "../outbox/outbox";
import { onSync } from "../sync";

/**
 * The camera layouts on the phone (docs/features/camera-layouts.md): the built-in Camera and Viewfinder and the
 * account's own (files of its home, kept on the phone so the camera opens with them offline). The one in use is
 * the device's choice (changed here or in the Studio); a layout the Studio previews takes its place meanwhile.
 */
export interface PhoneLayout { id: string; name: string; body: LayoutBody; builtin: boolean }
const files = homeFiles("layout", (f) => !!f.body && !layoutError(f.body));
const layoutOf = (f: FileRec): PhoneLayout => ({ id: f.id, name: f.name, body: f.body as unknown as LayoutBody, builtin: false });
export const useOwnLayouts = (): PhoneLayout[] => files.use().map(layoutOf);
onSync(files.load);

/** Every layout the phone can use: the built-in ones first. */
export function allLayouts(): PhoneLayout[] {
  return [
    ...(["camera", "viewfinder"] as const).map((id) => ({ id, name: BUILTIN_LAYOUTS[id].name, body: BUILTIN_LAYOUTS[id].body, builtin: true })),
    ...files.all().map(layoutOf),
  ];
}

/** The layout in use: the Studio's preview, else the device's choice, else the Viewfinder (a choice that is gone falls back). */
export function useLayout(): { layout: PhoneLayout; preview: boolean; orientation: "portrait" | "landscape" | null } {
  const prev = previewLayout.use();
  const own = useOwnLayouts();
  const dev = device.use();
  if (prev && !layoutError(prev.layout as Record<string, unknown>)) return { layout: { id: "preview", name: "Studio preview", body: prev.layout as LayoutBody, builtin: true }, preview: true, orientation: prev.orientation };
  const choice = dev.layout ?? "viewfinder";
  const mine = own.find((l) => l.id === choice);
  const layout: PhoneLayout = mine ? mine : isBuiltinLayout(choice) ? { id: choice, name: BUILTIN_LAYOUTS[choice].name, body: BUILTIN_LAYOUTS[choice].body, builtin: true } : { id: "viewfinder", name: "Viewfinder", body: BUILTIN_LAYOUTS.viewfinder.body, builtin: true };
  return { layout, preview: false, orientation: null };
}

export const chooseLayout = (id: string) => setDeviceLayout(id);

// ---------- Changing a layout's look and options on the phone ----------
// The bars are arranged in the Studio; the look and the options can be changed here too (decided for B8), one by one,
// so what the Studio changed meanwhile stays.
export function editLayout(id: string, patch: { look?: Partial<LayoutBody["look"]>; options?: Partial<LayoutBody["options"]> }) {
  const f = files.get(id);
  if (f) change(f, Object.fromEntries((["look", "options"] as const).flatMap((part) => Object.entries(patch[part] ?? {}).map(([k, v]) => [`body:${part}.${k}`, v]))));
}

/** A copy of a layout to change (a built-in one cannot be), used on this device at once. */
export const copyLayoutToChange = (from: PhoneLayout) => chooseLayout(make({ home: true }, "layout", { name: copyName(from.name, allLayouts().map((l) => l.name)), body: from.body as unknown as Record<string, unknown> }).id);
