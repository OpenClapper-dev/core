import type { ComponentType } from "react";
import { isHome } from "../place";
import type { IconName } from "../ui";

/**
 * The apps with a touch form (docs/rewrite/09-shells.md): what can be a tab on a phone or tablet.
 * The ids are the catalogue's, the same as the Studio's; a device's tabs naming an app this build
 * does not have (Shots before step B6, an extension's) are kept in the device file and not shown.
 */
export interface PhoneApp {
  id: string;
  label: string;
  icon: IconName;
  /**
   * Where it works (#748): in every `place`, Home or a project, or in a `project` only, and then it asks for one while none
   * is chosen; `home`: shows what is the account's own, in every place the same; `any`: needs none.
   */
  lives: "place" | "project" | "home" | "any";
  /** The extension that brings it: a tab only where that is on; one that lives at home wherever the account has it. */
  extension?: string;
  /** `active`: this tab is the one in front. Apps stay mounted while another tab is in front. `over`: not the tab, but over another app, on this file (only the shot list does that). */
  Screen: ComponentType<{ active: boolean; over?: { id: string; back: () => void } }>;
}

const apps = new Map<string, PhoneApp>();
const order: string[] = [];

export function registerApp(app: PhoneApp) {
  if (!apps.has(app.id)) order.push(app.id);
  apps.set(app.id, app);
}
export const appOf = (id: string) => apps.get(id) ?? null;
/** What is on where one is (`useWhere` of projects.ts). */
export interface Where { place: string | null; on: readonly string[]; own: readonly string[] }
/** The app, when this build has it, it works in the place one is in and its extension (if any) is on there. */
export const usableApp = (id: string, w: Where) => { const a = apps.get(id); return a && !(a.lives === "project" && isHome(w.place)) && (!a.extension || (a.lives === "home" ? w.own : w.on).includes(a.extension)) ? a : null; };
/** The app, when it can be a tab of this device at all, here or in another place. */
export const offeredApp = (id: string, w: Where) => { const a = apps.get(id); return a && (!a.extension || w.own.includes(a.extension) || w.on.includes(a.extension)) ? a : null; };
export const needsPlace = (a: PhoneApp) => a.lives === "place" || a.lives === "project";
/** Every app of this build, in catalogue order; Settings is not among the choices. */
export const catalogue = (): PhoneApp[] => order.map((id) => apps.get(id)!).filter((a) => a.id !== "setup");
