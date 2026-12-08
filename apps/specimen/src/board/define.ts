// What a board file declares (docs/development.md, "The specimen app"): a name, the issue it belongs to, and rows of
// frames. The board lays them out itself, row after row; nothing about where they sit is stored.
import type { ComponentChildren, ComponentType } from "preact";

/** The preset sizes of a frame's screen, in CSS px: a phone, a tablet (portrait), a Studio desktop window. */
export const SIZES = {
  phone: { w: 412, h: 852 },
  tablet: { w: 800, h: 1216 },
  desktop: { w: 1280, h: 800 },
} as const;

export type FrameSize = keyof typeof SIZES | { w: number; h: number };

export interface FrameDef {
  /** Unique in its board; lower-case letters, digits and hyphens: it is part of the frame's link. */
  id: string;
  title: string;
  /** The size of the page the frame shows (with `device`: the screen inside the drawn device). */
  size: FrameSize;
  /** Draws the Android device (AndroidFrame) around the frame. */
  device?: boolean;
  /** Rendered alone, at 100 %, on the frame's own page. */
  Component: ComponentType;
}

export interface RowDef {
  heading?: string;
  /** Text above the row's frames: what to look at, what was decided. */
  note?: ComponentChildren;
  frames?: FrameDef[];
}

export interface BoardDef {
  name: string;
  /** The GitHub issue the board belongs to. */
  issue?: number;
  rows: RowDef[];
}

/** A board file's default export. Only types it: the board is plain data. */
export const defineBoard = (board: BoardDef): BoardDef => board;

/** A frame's screen size in px. */
export const sizeOf = (s: FrameSize): { w: number; h: number } => (typeof s === "string" ? SIZES[s] : s);

/** What AndroidDevice adds around the screen: an 8 px edge on every side, a 40 px status bar and a 24 px gesture bar. */
export const DEVICE_EXTRA = { w: 16, h: 16 + 40 + 24 } as const;

/** The size the frame takes on the board: its screen, and the device around it when it has one. */
export function outerSize(f: Pick<FrameDef, "size" | "device">): { w: number; h: number } {
  const s = sizeOf(f.size);
  return f.device ? { w: s.w + DEVICE_EXTRA.w, h: s.h + DEVICE_EXTRA.h } : s;
}
