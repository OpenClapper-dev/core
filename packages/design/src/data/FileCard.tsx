import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { Highlight } from "../core/Highlight";
import { Icon } from "../core/Icon";
import { Spinner } from "../feedback/Spinner";
import { cx } from "../util";

/** How a collection's colour is drawn on its photos and its tile: a personal preference. */
export type CollectionMark = "bar" | "barleft" | "dot" | "frame";
/** Where a file's upload stands: queued, usable (the preview is there), or refused and waiting for a retry. */
export type UploadState = "waiting" | "preview" | "stuck";

const UPLOAD: Record<UploadState, { label: string; icon?: "cloud-upload" | "warning" }> = {
  waiting: { label: "Waiting to upload" },
  preview: { label: "Preview uploaded, the original follows", icon: "cloud-upload" },
  stuck: { label: "Upload stuck: it will be tried again", icon: "warning" },
};

/** The small badge on a picture that says how its upload stands. */
export function UploadBadge({ state, className, ...rest }: { state: UploadState } & JSX.HTMLAttributes<HTMLSpanElement>) {
  const u = UPLOAD[state];
  return <span role="img" aria-label={u.label} title={u.label} className={cx("oc-upload", `oc-upload--${state}`, className)} {...rest}>{u.icon ? <Icon name={u.icon} size={12} /> : <Spinner size={10} />}</span>;
}

/**
 * A file as a card in a grid: its picture or its type icon, its name and a line of facts. Selecting
 * is the app's, as in an OS file manager (a click, Ctrl/Shift-click, a rectangle: `useMarquee`); the
 * card shows hover and selection as a lighter and a stronger background, nothing more.
 *
 * A collection is a **stack** (`stack`: its pictures' sources): moving the pointer across it shows
 * each in turn under a line, with "n / count" in the corner, as on clips in an editor. What runs over
 * time (a shot shown by its progression) is one card, not a stack: `scrub` gives what it shows where the
 * pointer is, by time, and what stands in the corner meanwhile. A photo of a
 * collection, and the collection itself, carry the collection's colour (`tint`) as a `mark`.
 */
export interface FileCardProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "name" | "selected"> {
  /** What the file is called: its label, which can be something else than its name. */
  name: string;
  /** The file's own name, where `name` is another label of it: quieter, before the facts. */
  own?: string | null;
  /** The typed query of the list it is in: what matched in the names is marked. */
  query?: string;
  meta?: ComponentChildren;
  /** The picture, or the file type's icon. */
  art: ComponentChildren;
  /** Art that is a picture gets the dark stage behind it; an icon the sunken surface. */
  picture?: boolean;
  /** A small mark over the art's corner (the type icon over a picture, a shortcut's arrow). */
  badge?: ComponentChildren;
  selected?: boolean;
  /** Something is dragged over it and may be dropped. */
  dropTarget?: boolean;
  onOpen?: () => void;
  /** A collection: the pictures to scrub through (image sources, in order) and how many it holds. */
  stack?: { srcs: string[]; count: number };
  /** Something that runs over time: what it shows where the pointer is, from 0 at the left edge to 1 at the right, and what is said of it (the time). Called only while the pointer is on it, so what it needs can be loaded then. */
  scrub?: { at: (k: number) => ComponentChildren; says?: (k: number) => string };
  /** The collection's colour (any CSS colour) and how it is drawn. */
  tint?: string;
  mark?: CollectionMark;
  /** How the file's upload stands; absent when it is stored. */
  upload?: UploadState;
  /** In place of the name while it is edited (`NameEdit`). */
  nameEdit?: ComponentChildren;
}

export function FileCard({ name, own: ownName, query = "", meta, art, picture, badge, selected, dropTarget, onOpen, stack, scrub: over, tint, mark = "bar", upload, nameEdit, className, style, ...rest }: FileCardProps) {
  // While the name is edited in the label's place it is not said twice.
  const own = nameEdit ? null : ownName;
  const [scrub, setScrub] = useState<{ i: number; x: number; k: number } | null>(null);
  const move = (e: JSX.TargetedMouseEvent<HTMLSpanElement>) => {
    if (!over && (!stack || stack.srcs.length < 2)) return;
    const r = e.currentTarget.getBoundingClientRect(), x = Math.min(Math.max(e.clientX - r.left, 0), r.width - 1);
    setScrub({ i: Math.floor((x / r.width) * (stack?.srcs.length ?? 0)), x, k: x / Math.max(1, r.width - 1) });
  };
  const shown = scrub && over ? over.at(scrub.k) : scrub && stack ? <img src={stack.srcs[scrub.i]} alt="" draggable={false} /> : art;
  return (
    <div role="option" tabIndex={0} aria-selected={!!selected} data-menurow={rest.onContextMenu ? "" : undefined}
      className={cx("oc-filecard", selected && "is-selected", dropTarget && "is-drop", stack && "is-stack", tint && `oc-filecard--${mark}`, className)}
      style={tint ? { ...(typeof style === "object" ? style : {}), "--oc-coll": tint } : style} onDblClick={onOpen} {...rest}>
      <span className={cx("oc-filecard__art", picture && "oc-filecard__art--picture")} onMouseMove={move} onMouseLeave={() => setScrub(null)}>
        {shown}
        {badge && !scrub && <span className="oc-filecard__badge">{badge}</span>}
        {stack && <span className="oc-filecard__count">{scrub ? `${scrub.i + 1} / ${stack.count}` : stack.count}</span>}
        {!stack && scrub && over?.says && <span className="oc-filecard__count">{over.says(scrub.k)}</span>}
        {scrub && <span className="oc-filecard__scrub" style={{ left: scrub.x }} />}
        {upload && <UploadBadge state={upload} className="oc-filecard__upload" />}
      </span>
      {nameEdit ? <span className="oc-filecard__name is-edited">{nameEdit}</span>
        : <span className="oc-filecard__name" data-filename title={own ? `${name} · ${own}` : name}>{tint && mark === "dot" && <i className="oc-filecard__dot" />}<Highlight text={name} query={query} /></span>}
      {(own || meta != null) && <span className="oc-filecard__meta">{own && <Highlight text={own} query={query} />}{own && meta != null && " · "}{meta}</span>}
    </div>
  );
}

/** The grid that holds file cards. */
export interface FileGridProps extends JSX.HTMLAttributes<HTMLDivElement> {
  children?: ComponentChildren;
}

export function FileGrid({ children, className, ...rest }: FileGridProps) {
  return <div role="listbox" aria-multiselectable="true" className={cx("oc-filegrid", className)} {...rest}>{children}</div>;
}

/** A collection's colour where it is named in a list or a property: a dot and the name. */
export function CollectionTag({ tint, children }: { tint: string; children?: ComponentChildren }) {
  return <span className="oc-colltag"><i style={{ background: tint }} />{children}</span>;
}
