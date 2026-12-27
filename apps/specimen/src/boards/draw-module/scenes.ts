// What lies on the paper of each frame of the draw-module board when it opens.
import { glyphArt, type DObj } from "./objects";
import type { P } from "./geom";

export type ToolId = "select" | "scale" | "text" | "stencil";
export interface Scene {
  paper: { w: number; h: number };
  objs: DObj[];
  tools: ToolId[];
  panels: ("properties" | "layers")[];
  /** Selected when the frame opens. */
  sel?: string[];
  /** The paper's grid in px, and whether it is on when the frame opens. */
  grid?: number; gridOn?: boolean;
  /** Layers opens these groups. */
  open?: string[];
}

/** A picture drawn here, in place of a photo of a project: a quay at dusk, 16:9. */
const PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27365e"/><stop offset=".55" stop-color="#e58a5c"/><stop offset="1" stop-color="#f6c98b"/></linearGradient></defs>'
  + '<rect width="320" height="180" fill="url(#s)"/><circle cx="214" cy="104" r="17" fill="#ffe9b8"/><path d="M0 118h320v62H0z" fill="#1d2b44"/><path d="M0 118l52-26 34 14 46-30 40 24 30-10 48 22 70-16v20H0z" fill="#2b3350"/>'
  + '<path d="M196 122h36M186 132h56M172 146h84" stroke="#f6c98b" stroke-width="3" stroke-linecap="round" opacity=".7"/><path d="M24 118V84h30v34M30 84V70h8v14" fill="#141b2c"/><path d="M0 150h120l14 30H0z" fill="#0f1524"/></svg>',
)}`;

const INK = "#1c1c1c";
const base = { stroke: INK, width: 4, opacity: 1, visible: true, locked: false };
const rect = (id: string, name: string, x: number, y: number, w: number, h: number, more: Partial<DObj> = {}): DObj => ({ ...base, id, kind: "rect", name, x, y, w, h, ...more });
const photo = (id: string, name: string, x: number, y: number, w: number, more: Partial<DObj> = {}): DObj => ({ ...base, id, kind: "picture", name, x, y, w, h: (w * 9) / 16, src: PHOTO, keepRatio: true, width: 0, ...more });
const stencil = (id: string, icon: Parameters<typeof glyphArt>[0], x: number, y: number, s: number, more: Partial<DObj> = {}): DObj => ({ ...base, id, kind: "stencil", name: `Stencil: ${icon}`, icon, art: glyphArt(icon), x, y, w: s, h: s, width: 0, ...more });
const text = (id: string, t: string, x: number, y: number, more: Partial<DObj> = {}): DObj => ({ ...base, id, kind: "text", name: "", text: t, size: 32, auto: true, x, y, w: 0, h: 0, width: 0, ...more });
const arrow = (id: string, name: string, a: P, b: P, more: Partial<DObj> = {}): DObj => {
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
  return { ...base, id, kind: "arrow", name, x, y, w, h, pts: [a, b].map((q): P => [w ? (q[0] - x) / w : 0, h ? (q[1] - y) / h : 0]), ...more };
};
/** A hand-drawn wave. */
const stroke = (id: string, x: number, y: number, w: number, h: number, more: Partial<DObj> = {}): DObj => ({ ...base, id, kind: "pen", name: "Pen", pen: "pen", x, y, w, h, pts: Array.from({ length: 25 }, (_, i): P => [i / 24, 0.5 - 0.5 * Math.sin((i / 24) * Math.PI * 3) * (1 - i / 60)]), ...more });

const PAPER = { w: 1280, h: 720 };

export const HANDLES: Scene = {
  paper: PAPER, tools: ["select", "scale"], panels: ["properties"], sel: ["rect"],
  objs: [
    rect("rect", "Rectangle", 90, 80, 320, 200, { stroke: 5 }),
    photo("photo", "Photo", 500, 70, 400),
    stencil("cam", "camera", 1000, 100, 150, { stroke: INK }),
    arrow("arrow", "Arrow", [120, 600], [520, 440], { stroke: 1, width: 6 }),
    stroke("pen", 640, 420, 420, 180, { stroke: 3, width: 5 }),
  ],
};

export const SNAPPING: Scene = {
  paper: PAPER, tools: ["select", "scale"], panels: ["properties"], sel: ["rect"], grid: 80,
  objs: [
    photo("photo", "Photo", 120, 90, 480),
    rect("rect", "Rectangle", 700, 130, 300, 170, { stroke: 5 }),
    rect("note", "Note", 160, 450, 250, 150, { stroke: 2, fill: "#fff3c4" }),
    stencil("cam", "camera", 900, 440, 140, { stroke: INK }),
  ],
};

export const GROUPS: Scene = {
  paper: PAPER, tools: ["select", "scale"], panels: ["properties", "layers"], sel: ["set"], open: ["set"],
  objs: [
    rect("floor", "Floor", 120, 110, 440, 300, { width: 3, group: "set" }),
    stencil("cam", "camera", 160, 300, 90, { stroke: INK, rot: 330, group: "set" }),
    stencil("lamp", "light-fixture", 440, 140, 80, { stroke: INK, rot: 20, group: "set" }),
    arrow("move", "Move", [260, 330], [430, 230], { stroke: 1, width: 5, group: "set" }),
    text("label", "Kitchen\nday 2", 300, 130, { size: 28, group: "set" }),
    { ...base, id: "set", kind: "group", name: "Set", x: 0, y: 0, w: 0, h: 0, width: 0, keepRatio: true },
    photo("photo", "Photo", 720, 110, 360),
    rect("frame", "Rectangle", 760, 400, 240, 170, { stroke: 5, width: 8 }),
    text("free", "Second unit", 760, 600, { size: 36, stroke: 4 }),
  ],
};

export const TEXT: Scene = {
  paper: PAPER, tools: ["select", "scale", "text"], panels: ["properties", "layers"], sel: ["two"],
  objs: [
    photo("photo", "Photo", 660, 90, 520, { locked: true }),
    text("two", "Side demolished\nask the owner first", 110, 110, { size: 40, stroke: INK }),
    text("wrap", "A longer note that wraps at the width of its box. Drag a side to change where.", 110, 320, { size: 26, auto: false, w: 380, stroke: INK }),
    text("on", "Day", 700, 130, { size: 56, stroke: "#ffffff", fill: "#000000" }),
  ],
};

export const LOCKED: Scene = {
  paper: PAPER, tools: ["select"], panels: ["layers"],
  objs: [
    rect("ground", "Background", 80, 70, 1120, 580, { width: 2, fill: "#e9eef6", locked: true }),
    photo("a", "Quay", 150, 140, 380),
    photo("b", "Quay 2", 590, 140, 380, { rot: 4 }),
    photo("plan", "Plan", 760, 400, 300, { locked: true, rot: 352 }),
    stencil("cam", "camera", 260, 440, 120, { stroke: INK }),
    text("t", "Wide, then closer", 420, 480, { size: 34, stroke: INK }),
  ],
};

export const MENU: Scene = {
  paper: PAPER, tools: ["select"], panels: ["layers"], sel: ["blue"], open: ["pair"],
  objs: [
    rect("red", "Red", 180, 130, 360, 260, { stroke: 1, fill: "#f6b3ad" }),
    rect("blue", "Blue", 360, 220, 360, 260, { stroke: 5, fill: "#b3c8f6" }),
    { ...base, id: "amber", kind: "ellipse", name: "Amber", x: 560, y: 150, w: 300, h: 300, stroke: 2, fill: "#f6dfa0" },
    rect("green", "Green", 760, 300, 300, 240, { stroke: 3, fill: "#b9e3c0", group: "pair" }),
    stencil("cam", "camera", 900, 250, 150, { stroke: INK, group: "pair" }),
    { ...base, id: "pair", kind: "group", name: "Group", x: 0, y: 0, w: 0, h: 0, width: 0, keepRatio: true },
    text("t", "Order", 240, 520, { size: 44, stroke: INK }),
  ],
};

export const STENCILS: Scene = {
  paper: { w: 960, h: 720 }, tools: ["select", "scale", "stencil"], panels: [],
  objs: [
    rect("road", "Road", 80, 300, 800, 150, { width: 3, fill: "#eceff3" }),
    stencil("cam", "camera", 130, 500, 110, { stroke: INK }),
  ],
};
