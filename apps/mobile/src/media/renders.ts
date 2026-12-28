/** Names of the stored pictures (renders) kept on the phone: by file and version, so a changed picture is not taken for its old one. */
export interface Drawn { id: string; updated_at: string | null; created_at: string; /** When its picture was made. */ rendered_at?: string }

/** The version of a picture: when it was made. A file that is only renamed or moved keeps its picture. */
export const pictureVersion = (f: Drawn): string => f.rendered_at ?? f.updated_at ?? f.created_at;
const part = (size: "render" | "thumbnail") => (size === "render" ? "render" : "small");
export const renderName = (f: Drawn, size: "render" | "thumbnail") => `${f.id}-${part(size)}-${pictureVersion(f).replace(/\D/g, "")}.webp`;
/** The kept pictures of a file in one size, whatever their version, the newest first. */
export const earlierRenders = (kept: Iterable<string>, f: Pick<Drawn, "id">, size: "render" | "thumbnail"): string[] => [...kept].filter((n) => n.startsWith(`${f.id}-${part(size)}-`)).sort().reverse();
/** The newest of them: better than none while the server cannot be asked. */
export const earlierRender = (kept: Iterable<string>, f: Pick<Drawn, "id">, size: "render" | "thumbnail"): string | undefined => earlierRenders(kept, f, size)[0];
