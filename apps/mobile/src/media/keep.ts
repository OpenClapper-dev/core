import { log } from "../log";
import { currentProject } from "../projects";
import { settings } from "../settings";
import { fetchImage, fetchRenders, isCached } from "./cache";
import { libraryOf } from "./library";
import { learnPaper } from "./papers";

let keeping: Promise<void> | null = null;
/** Downloads the thumbnails and previews of the project's photos not on the phone yet, then the pictures of its sketches, progressions, timelines and boards as they are now (Settings › Offline). */
export function keepOnPhone(): Promise<void> {
  if (keeping) return keeping;
  keeping = (async () => {
    const p = currentProject(), lib = p && libraryOf(p.id);
    if (!lib) return;
    for (const f of lib.files.filter((x) => x.type === "photo" && x.photo?.stored.preview)) {
      if (!settings.get().keepProject) return;
      try {
        if (!isCached(f.id, "thumbnail")) await fetchImage(f.id, "thumbnail");
        if (!isCached(f.id, "preview")) await fetchImage(f.id, "preview");
      } catch (e) { log("warn", "keep on phone stopped", e); return; }
    }
    for (const f of lib.files) if (f.type === "sketch" && settings.get().keepProject) await learnPaper(f);
    try { await fetchRenders(lib.files.filter((x) => x.rendered && !x.deleted_at), () => settings.get().keepProject); } catch (e) { log("warn", "keep on phone stopped", e); }
  })().finally(() => { keeping = null; });
  return keeping;
}
