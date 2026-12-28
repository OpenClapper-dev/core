/**
 * What an editor in the web view tells the app (apps/studio/src/elsewhere.ts, embed.tsx): that it is closed, with its
 * last change saved; asked to go back, that it closed something of its own (a menu, a sheet) or has nothing open; or that
 * a file is to be opened, which the web page cannot do. Anything else is not for the app.
 */
export type EditorMessage = { closed: true } | { back: "stepped" | "out" } | { open: string };

export function editorMessage(data: string): EditorMessage | null {
  if (data === "closed") return { closed: true };
  if (data === "stepped") return { back: "stepped" };
  if (data === "back") return { back: "out" };
  try {
    const m = JSON.parse(data) as { open?: unknown } | null;
    return typeof m?.open === "string" && /^[0-9a-f-]{36}$/i.test(m.open) ? { open: m.open } : null;
  } catch { return null; }
}
