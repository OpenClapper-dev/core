// The content lists that windows of this page are editing right now. Such a window holds the file's lock and a copy of
// its list, so a change that comes from elsewhere on the page (a drop on a board, board/links.ts) goes through it: it
// shows there at once and is saved with what the window has not saved yet, instead of being refused by one's own window.

/** Changes the list as the window has it, and saves it; false when it could not be saved (the window has said why). */
export type ContentEditor = (change: (content: string[]) => string[]) => Promise<boolean>;

const open = new Map<string, ContentEditor>();
/** A window edits this file's content from now on; the answer ends that. */
export function editsContent(id: string, edit: ContentEditor): () => void {
  open.set(id, edit);
  return () => { if (open.get(id) === edit) open.delete(id); };
}
/** The window of this page that edits a file's content, if there is one. */
export const contentEditor = (id: string): ContentEditor | undefined => open.get(id);
