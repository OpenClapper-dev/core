/** Names of the stored pictures (renders) kept on the phone: by file and version, so a changed file is never shown by its old picture. */
interface Drawn { id: string; updated_at: string | null; created_at: string }

export const renderName = (f: Drawn, size: "render" | "thumbnail") => `${f.id}-${size === "render" ? "render" : "small"}-${(f.updated_at ?? f.created_at).replace(/\D/g, "")}.webp`;
/** The kept pictures that are an earlier version of one of these files. */
export function staleRenders(kept: readonly string[], files: readonly Drawn[]): string[] {
  const now = new Set(files.flatMap((f) => [renderName(f, "render"), renderName(f, "thumbnail")])), ids = new Set(files.map((f) => f.id));
  return kept.filter((name) => !now.has(name) && /-(render|small)-\d+\.webp$/.test(name) && ids.has(name.replace(/-(render|small)-\d+\.webp$/, "")));
}
