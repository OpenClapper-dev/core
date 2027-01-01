// The stored pictures of compositions and of what shows them (docs/features/compositions.md, "Pictures"). In the Studio a
// placed composition is drawn live; its pictures are for cards, rows and the phone. Whoever edits a composition draws its
// picture, then those of everything that shows it, the nearest first, so none of them stays behind.
import * as api from "../api";
import type { FileRec } from "../api";
import * as store from "../files";
import { followers, leftBehind } from "./follow";
import { readerIn, type Files } from "./read";
import { renderComposition } from "./render";
import { placeRoot } from "../place";

/** The longer side of a composition's picture and of its thumbnail, in px. */
const LONG = { render: 1600, thumbnail: 400 } as const;
export const PARTS = ["render", "thumbnail"] as const;

/** Draws and stores the pictures of a composition or a template; `holder`: the lock this window has on it. */
export async function storePicture(id: string, files: Files, page: Document, holder = ""): Promise<void> {
  const d = readerIn(files).of(id);
  for (const part of PARTS) { const image = await renderComposition(page, d, LONG[part]); if (image) await api.putRender(id, part, image, holder); }
}

/** How a type of file is drawn anew when something on it changed. */
type Redraw = (f: FileRec, files: Files, page: Document) => Promise<void>;
const redraws = new Map<string, Redraw>();
export function registerRedraw(type: string, how: Redraw) { redraws.set(type, how); }
const drawn = (type: string) => redraws.has(type);
for (const type of ["composition", "template"]) registerRedraw(type, (f, files, page) => storePicture(f.id, files, page));

const waiting = new Map<string, ReturnType<typeof setTimeout>>();
let line: Promise<unknown> = Promise.resolve();
const FOLLOW_AFTER_MS = 4000;
/**
 * After a composition was saved and drawn: the pictures of what shows it, once it rests. One that somebody edits is left to
 * that window, which sees the change and draws its own. What is missed (the page closed meanwhile) is drawn when it is next opened to edit, or the project is (`drawLeftBehind`).
 */
export function drawFollowers(projectId: string, id: string): void {
  clearTimeout(waiting.get(id));
  waiting.set(id, setTimeout(() => {
    waiting.delete(id);
    drawAll(projectId, (files) => followers(id, files, drawn));
  }, FOLLOW_AFTER_MS));
}
/** Draws the pictures of these files anew, one after the other, as they are when their turn comes. */
function drawAll(projectId: string, which: (files: Files) => FileRec[]) {
  line = line.then(async () => {
    const files = store.byId(store.getRoot(placeRoot(projectId)).files ?? []), done: string[] = [];
    for (const f of which(files)) {
      try { await redraws.get(f.type)!(f, files, document); done.push(f.id); }
      // Somebody else has it open (423), or it went away: not this window's to say.
      catch (e) { if (!(e instanceof api.ApiError)) console.warn("a picture could not be drawn again", e); }
    }
    if (done.length) await store.loadFiles(placeRoot(projectId), done);
  }).catch(() => {});
}
/**
 * When a project is opened: the pictures that were left behind (the page that changed a composition closed before it had drawn the others) or
 * never made (a composition no editor saved), of compositions and of what shows some, so the phone gets them without anyone opening each file.
 */
export function drawLeftBehind(projectId: string): void {
  drawAll(projectId, (files) => leftBehind(files, drawn));
}
