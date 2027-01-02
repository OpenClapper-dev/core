// The fake project of the board "Folders in a file's content" (#774): the props a breakdown made, the files around
// them, and the content of one prop as a tree of folders and links. Nothing is saved.

export type FileType = "photo" | "sketch" | "board" | "prop" | "scene" | "character" | "costume" | "person" | "shot" | "set" | "location";
export interface Fake { id: string; name: string; type: FileType; /** Its picture, by the hue it is drawn in; none: the type's icon. */ hue?: number; /** Where it lies in Files. */ place: string }

export const PROJECT = "Harbour film";
const photo = (id: string, name: string, hue: number, place = "Photos"): Fake => ({ id, name, type: "photo", hue, place });
export const FILES: Fake[] = [
  photo("front", "Lantern, front", 38), photo("set", "Lantern, on set", 28, "Photos › Pier at night"), photo("storm", "Storm lantern", 200),
  photo("p1", "Pasted image 1", 50), photo("p2", "Pasted image 2", 340), photo("p3", "Pasted image 3", 120), photo("p4", "Pasted image 4", 265),
  photo("glass", "Glass, ribbed", 170), photo("flame", "Flame test", 18),
  { id: "sk", name: "Lantern sketch", type: "sketch", hue: 90, place: "Sketches" },
  { id: "moods", name: "Light moods", type: "board", place: "Boards" },
];
export const file = (id: string): Fake => FILES.find((f) => f.id === id)!;

/** The props the breakdown made; the first one has content already. */
export const PROPS: Fake[] = ["Brass lantern", "Ferry ticket", "Suitcase", "Pocket watch", "Sea chart", "Rope", "Letter", "Harmonica"].map((name, i) => ({ id: `prop${i}`, name, type: "prop" as const, place: "Breakdown › Props" }));
export const LANTERN = PROPS[0];

/** An item of a content: a folder of the file, or a link to a file of the project. A file may be linked in several folders. */
export type Item = { id: string; folder: string; kids: Item[] } | { id: string; file: string; folder?: undefined };
const link = (id: string, f = id): Item => ({ id, file: f });
const folder = (id: string, name: string, kids: Item[]): Item => ({ id, folder: name, kids });

/** The prop's content as it is today: one flat list. */
export const FLAT: Item[] = ["front", "set", "sk", "storm", "p1", "p2", "p3", "moods"].map((f) => link(f));
/** The same with folders, two deep; "Lantern, front" is in two of them, "Light" is empty. */
export const TREE: Item[] = [
  folder("brain", "Brainstorming", [
    folder("shapes", "Shapes", [link("p1"), link("p2"), link("storm"), link("front-b", "front")]),
    folder("light", "Light", []),
    link("p3"), link("moods"),
  ]),
  folder("final", "Final design", [link("front"), link("sk")]),
  link("set"),
];

/** Every item with its depth, in reading order; what is in a folded folder is left out. */
export function rows(items: Item[], folded: readonly string[], depth = 0, parent: string | null = null): { item: Item; depth: number; parent: string | null; at: number }[] {
  return items.flatMap((item, at) => [{ item, depth, parent, at }, ...(item.folder !== undefined && !folded.includes(item.id) ? rows(item.kids, folded, depth + 1, item.id) : [])]);
}
export const find = (items: Item[], id: string): Item | undefined => { for (const i of items) { if (i.id === id) return i; const k = i.folder !== undefined ? find(i.kids, id) : undefined; if (k) return k; } return undefined; };
/** The names of the folders an item lies in, the outermost first. */
export function pathOf(items: Item[], id: string, path: string[] = []): string[] | null {
  for (const i of items) { if (i.id === id) return path; const p = i.folder !== undefined ? pathOf(i.kids, id, [...path, i.folder]) : null; if (p) return p; }
  return null;
}
export const without = (items: Item[], id: string): Item[] => items.filter((i) => i.id !== id).map((i) => (i.folder !== undefined ? { ...i, kids: without(i.kids, id) } : i));
/** Puts an item into a folder (null: the top of the content) at a place. */
export const put = (items: Item[], into: string | null, at: number, item: Item): Item[] => (into === null ? [...items.slice(0, at), item, ...items.slice(at)] : items.map((i) => (i.folder === undefined ? i : i.id === into ? { ...i, kids: [...i.kids.slice(0, at), item, ...i.kids.slice(at)] } : { ...i, kids: put(i.kids, into, at, item) })));
/** What lies in an item: a folder's items, nothing in a link. */
export const kidsIn = (i: Item): Item[] => (i.folder !== undefined ? i.kids : []);
export const holds = (i: Item, id: string): boolean => i.id === id || (i.folder !== undefined && i.kids.some((k) => holds(k, id)));
/** What a folder holds at any depth: folders and links. */
export function count(items: Item[]): { folders: number; files: number } {
  return items.reduce((n, i) => { const k = i.folder !== undefined ? count(i.kids) : null; return k ? { folders: n.folders + 1 + k.folders, files: n.files + k.files } : { folders: n.folders, files: n.files + 1 }; }, { folders: 0, files: 0 });
}
export const holdsText = (items: Item[]): string => { const { folders, files } = count(items); return [folders && `${folders} ${folders === 1 ? "folder" : "folders"}`, `${files} ${files === 1 ? "file" : "files"}`].filter(Boolean).join(" · "); };
/** In how many folders of the content a file is linked. */
export const places = (items: Item[], f: string): number => items.reduce((n, i) => n + (i.folder !== undefined ? places(i.kids, f) : i.file === f ? 1 : 0), 0);

/** A stand-in picture: a lamp before a ground of one hue. Content of the fake project, not a colour of the app. */
export function pic(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="hsl(${hue} 32% 22%)"/><circle cx="80" cy="62" r="46" fill="hsl(${hue} 60% 46%)" opacity=".35"/><path d="M68 28h24l-4 10h-16z M64 38h32v6h-32z M66 44h28l4 42h-36z M60 86h40v8h-40z" fill="hsl(${hue} 45% 72%)"/><path d="M80 52c6 8 8 14 0 24c-8-10-6-16 0-24" fill="hsl(${(hue + 30) % 360} 90% 62%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
