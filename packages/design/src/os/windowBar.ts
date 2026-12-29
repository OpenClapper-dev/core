import { createContext, type ComponentChildren } from "preact";
import type { Slate } from "./AppIcon";

/**
 * The title bar a window lends to what it shows (`AppWindow` to `AppFrame`): the frame puts the file's slate and name, its
 * menus, the saved state and the lock in it. Null where there is no window around it (the phone app's web view).
 */
export interface WindowBar {
  /** Where the frame draws; null until the bar is there. */
  el: HTMLElement | null;
  /** The window has the focus: Alt and F10 are for its menus. */
  active: boolean;
  /** This frame stands inside another one (a sketch edited in a shot's window): the title bar is the outer one's, and its menus are behind a button of its own bar. */
  inner?: boolean;
  /** The icon as the window manager draws it, with its mark. */
  icon: (slate: Slate) => ComponentChildren;
  /** Closes the window, with its key. */
  close?: { run: () => void; kbd?: string };
  /** The frame is there: the bar leaves out its own icon and title. The answer gives them back. */
  take: () => () => void;
}
export const WindowBarContext = createContext<WindowBar | null>(null);
