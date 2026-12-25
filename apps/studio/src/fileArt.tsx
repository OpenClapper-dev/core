// How a file is drawn, in a row and on a card (#578, docs/design.md "Icons"). One place decides it from the file and
// the person's settings (Settings, Appearance), so Files, the start screens, Add files, the timeline's files, the
// bin, the desktop and the search cannot drift apart.
import { AppIcon, Icon, type FileCardProps } from "@openclapper/design";
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import type { FileRec } from "./api";
import { photosOf } from "./collections";
import { lookOf, targetOf } from "./fileKinds";
import { imageUrl } from "./media";
import { presetsIn } from "./optics";
import { thumbOf } from "./photoParts";
import { usePrefs } from "./prefs";
import { CoverArt, FrameArt, coverOf } from "./shots/Cover";

/** The type's mark over a card's picture, in px. */
const MARK = { s: 20, m: 28, l: 36 };

export interface FileArt {
  /**
   * In a row, or as an icon: the file's slate, its picture on the board below the stick (a shortcut: what it opens).
   * Without `size` it is the row's: 24 px, or 20 while pictures are off. `frame`: one frame of a canvas.
   */
  icon: (f: FileRec, size?: number, frame?: string) => ComponentChildren;
  /** On a card, to spread on `FileCard`: the picture with the type's mark in the corner (a photo is its picture), or the type's icon. */
  card: (f: FileRec, frame?: string) => Pick<FileCardProps, "art" | "picture" | "badge" | "stack">;
}

/** How the files of a root are drawn; `map` holds the same files by id. */
export function useFileArt(files: readonly FileRec[] | null, map: ReadonlyMap<string, FileRec>): FileArt {
  const { rowArt, cardArt, cardMark } = usePrefs();
  return useMemo(() => {
    const all = files ?? [];
    const presets = new Map(presetsIn(all).map((p) => [p.id, p.body]));
    /** The file's picture, null when it has none; a folder never has one. `small` is a row's: thumbnails, cut to fill the board. */
    const pictureOf = (f: FileRec, small: boolean, frame?: string) => {
      if (frame) return <FrameArt to={f.id} frame={frame} files={map} presets={presets} fill={small} />;
      const thumb = thumbOf(f, all, map);
      if (!thumb) return null;
      return coverOf(f, map) ? <CoverArt f={f} files={map} presets={presets} fill={small} /> : <img src={thumb} alt="" draggable={false} loading="lazy" />;
    };
    return {
      icon(f, size = rowArt === "picture" ? 24 : 20, frame) {
        const l = lookOf(f, map), t = targetOf(f, map);
        return <AppIcon {...l.slate} size={size} off={l.broken} picture={rowArt === "picture" && t && "file" in t ? pictureOf(t.file, true, frame) : undefined} />;
      },
      card(f, frame) {
        const l = lookOf(f, map), pic = cardArt === "picture" ? pictureOf(f, false, frame) : null;
        const mark = (size: number) => <AppIcon {...l.slate} size={size} off={l.broken} />;
        const kids = f.type === "collection" ? photosOf(f, all) : null;
        return {
          art: pic ?? mark(48), picture: !!pic,
          badge: l.shortcut ? <Icon name="shortcut" size={12} /> : pic && f.type !== "photo" ? mark(MARK[cardMark]) : undefined,
          // Icon only: the stack still says how many it holds, but there is nothing to scrub through.
          stack: kids ? { srcs: cardArt === "picture" ? kids.filter((p) => p.photo?.stored.thumbnail).slice(0, 40).map((p) => imageUrl(p.id, "thumbnail")) : [], count: kids.length } : undefined,
        };
      },
    };
  }, [files, map, rowArt, cardArt, cardMark]);
}
