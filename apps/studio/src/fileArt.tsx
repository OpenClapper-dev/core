// How a file is drawn, in a row and on a card (#578, docs/design.md "Icons"). One place decides it from the file and
// the person's settings (Settings, Appearance), so Files, the start screens, the docked Files panel, the
// bin, the desktop and the search cannot drift apart.
import { AppIcon, Icon, type FileCardProps } from "@openclapper/design";
import type { ComponentChildren } from "preact";
import { isCompositionType } from "@openclapper/model";
import { useMemo } from "preact/hooks";
import type { FileRec } from "./api";
import { photosOf } from "./collections";
import { lookOf, targetOf } from "./fileKinds";
import { imageUrl } from "./media";
import { thumbOf } from "./photoParts";
import { usePrefs } from "./prefs";
import { isClear } from "./sketch/base";
import { CoverArt } from "./shots/Cover";
import { coverOf } from "./shots/progression";
import { scrubOf } from "./tracks/Scrubbed";
import { worldOf, type World } from "./tracks/shown";

/** The type's mark over a card's picture, in px. */
const MARK = { s: 20, m: 28, l: 36 };

export interface FileArt {
  /**
   * In a row, or as an icon: the file's slate, its picture on the board below the stick (a shortcut: what it opens).
   * Without `size` it is the row's: 24 px, or 20 while pictures are off.
   */
  icon: (f: FileRec, size?: number) => ComponentChildren;
  /** On a card, to spread on `FileCard`: the picture with the type's mark in the corner (a photo is its picture), or the type's icon. */
  card: (f: FileRec) => Pick<FileCardProps, "art" | "picture" | "badge" | "stack" | "scrub">;
}

/** How the files of a root are drawn; `map` holds the same files by id. */
export function useFileArt(files: readonly FileRec[] | null, map: ReadonlyMap<string, FileRec>): FileArt {
  const { rowArt, cardArt, cardMark } = usePrefs();
  return useMemo(() => {
    const all = files ?? [];
    let read: World | null = null;
    /** What the progressions of the cards are read from: made once, when the first of them is drawn. */
    const world = () => (read ??= { ...worldOf(all, map), small: true });
    /** The file's picture, null when it has none; a folder never has one. `small` is a row's: thumbnails, cut to fill the board. */
    const pictureOf = (f: FileRec, small: boolean) => {
      const thumb = thumbOf(f, all, map);
      if (!thumb) return null;
      return coverOf(f, map) ? <CoverArt f={f} files={map} fill={small} /> : <img src={thumb} alt="" draggable={false} loading="lazy" style={isClear(f) ? { background: "var(--surface)", ...(isCompositionType(f.type) && !small ? { objectFit: "contain", padding: "6%", boxSizing: "border-box" } : {}) } : undefined} />;
    };
    return {
      icon(f, size = rowArt === "picture" ? 24 : 20) {
        const l = lookOf(f, map), t = targetOf(f, map);
        return <AppIcon {...l.slate} size={size} off={l.broken} picture={rowArt === "picture" && t && "file" in t ? pictureOf(t.file, true) : undefined} />;
      },
      card(f) {
        const l = lookOf(f, map), pic = cardArt === "picture" ? pictureOf(f, false) : null;
        const mark = (size: number) => <AppIcon {...l.slate} size={size} off={l.broken} />;
        const kids = f.type === "collection" ? photosOf(f, all) : null;
        const cover = pic ? coverOf(f, map) : null, plays = cover?.type === "progression" ? map.get(cover.to) : undefined;
        return {
          art: pic ?? mark(48), picture: !!pic,
          badge: l.shortcut ? <Icon name="shortcut" size={12} /> : pic && f.type !== "photo" ? mark(MARK[cardMark]) : undefined,
          // Icon only: the stack still says how many it holds, but there is nothing to scrub through.
          stack: kids ? { srcs: cardArt === "picture" ? kids.filter((p) => p.photo?.stored.thumbnail).slice(0, 40).map((p) => imageUrl(p.id, "thumbnail")) : [], count: kids.length } : undefined,
          // A shot shown by its progression runs through it under the pointer (#570).
          scrub: plays ? scrubOf(plays, world(), pic) : undefined,
        };
      },
    };
  }, [files, map, rowArt, cardArt, cardMark]);
}
