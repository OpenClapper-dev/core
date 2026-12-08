// Every board: each file in src/boards/ (not its subfolders) is one, its file name the board's id. No list to keep.
import type { BoardDef, FrameDef } from "./define";

export interface Board extends BoardDef { id: string }

const ID = /^[a-z0-9][a-z0-9-]*$/;
const files = import.meta.glob<{ default: BoardDef }>("../boards/*.tsx", { eager: true });

export const BOARDS: Board[] = Object.entries(files)
  .map(([path, mod]) => ({ id: path.replace(/^.*\/|\.tsx$/g, ""), ...mod.default }))
  .filter((b) => {
    // A mistake in a board file shows in the console rather than breaking the specimen.
    if (!ID.test(b.id)) { console.error(`board "${b.id}": its file name must be lower-case letters, digits and hyphens`); return false; }
    const ids = b.rows.flatMap((r) => r.frames ?? []).map((f) => f.id);
    const bad = ids.filter((id, i) => !ID.test(id) || ids.indexOf(id) !== i);
    if (bad.length) console.error(`board "${b.id}": frame ids must be unique, lower-case letters, digits and hyphens: ${bad.join(", ")}`);
    return true;
  })
  .sort((a, b) => a.name.localeCompare(b.name));

export const findBoard = (id: string | undefined): Board | undefined => BOARDS.find((b) => b.id === id);
export const framesOf = (b: Board): FrameDef[] => b.rows.flatMap((r) => r.frames ?? []);
export const findFrame = (b: Board, id: string | undefined): FrameDef | undefined => framesOf(b).find((f) => f.id === id);
