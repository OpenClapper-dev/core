import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { contentFiles, contentFolders, contentList, contentPath, contentPlaces, contentRows, contentTakes, contentText, folderMisfit, isContentFolder, matchesSearch, type ContentRow } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { shootInto } from "../camera/state";
import { useNames } from "../media/values";
import { rename } from "../media/library";
import { projects } from "../projects";
import { Picture, useSeen } from "../places/picture";
import { openApp } from "../shell/nav";
import { Block, FolderIcon, Hint, Icon, Input, ListRow, makeStyles, ReorderList, SearchStrip, SectionLabel, Sheet, SheetList, SIZE, toast, type, useTheme, type DragScroll } from "../ui";
import { change, deleteFolder, newFolder, ownerOf, useFolded } from "./edit";

type Row = ContentRow<FileRec>;
type Files = ReadonlyMap<string, FileRec>;
/** What is open over the list: what a folder or the content gets, what one does with an item, where it goes, a name. */
type Open = { what: "add" | "files"; into: FileRec } | { what: "item"; row: Row } | { what: "to"; row: Row; also: boolean } | { what: "name"; folder?: FileRec; into?: FileRec } | null;

/** Whether the person may change the files of this project. */
export const useMayChange = (f: FileRec): boolean => projects.use().find((p) => p.id === f.project_id)?.role !== "viewer";

/**
 * The content of a file on the phone and the tablet (docs/features/files.md, "Content"; #774): links to files and the
 * folders that sort them, as a list that folds in place. Everything works offline. `arrange`: the list is being put in
 * another order (grips), in a page that is not pulled down to refresh meanwhile. `pick`: what a tap on a file does;
 * `more`: what the page offers for a file besides (Use as thumbnail).
 */
export function ContentSection({ f, files, locked, arrange, onArrange, scroll, pick, current, badge, more, open }: {
  f: FileRec; files: Files;
  /** Somebody edits it in the Studio. */
  locked?: boolean;
  arrange: boolean; onArrange: (on: boolean) => void; scroll: DragScroll;
  pick: (x: FileRec) => void; current?: string | null; badge?: (id: string) => string | null;
  more?: (x: FileRec, close: () => void) => ReactNode;
  open: (x: FileRec) => void;
}) {
  const s = useStyles(), { c } = useTheme(), names = useNames(), may = useMayChange(f), free = may && !locked, get = (id: string) => files.get(id);
  const [folded, fold] = useFolded(f.id), [sheet, setSheet] = useState<Open>(null), close = () => setSheet(null);
  const count = contentFiles(f, get).length, all = contentRows(f, get), folders = contentFolders(f, get), nameOf = (x: FileRec) => (x.id === f.id ? names.label(f) : x.name);
  /** A folder with the folders it lies in. */
  const pathOf = (x: FileRec) => contentPath(x, get).map((p) => p.name).join(" › ");
  const order = (holder: string, rows: readonly Row[]) => (from: number, to: number) => {
    const rest = rows.filter((_, i) => i !== from);
    change([{ op: "move", from: holder, to: holder, files: [rows[from].id], before: rest[to]?.id ?? null }]);
  };

  const row = (r: Row, grip: ReactNode, lifted: boolean) => {
    const x = r.file, folder = isContentFolder(x), shut = folded.has(r.id), called = folder ? x!.name : x && !x.deleted_at ? names.label(x) : "Missing file", places = folder ? 0 : contentPlaces(f, r.id, get).length, mark = badge?.(r.id);
    return (
      <View style={lifted ? { backgroundColor: c.surface } : null}>
        <Pressable onPress={() => (folder ? fold(r.id) : x && !x.deleted_at ? pick(x) : setSheet({ what: "item", row: r }))} onLongPress={() => setSheet({ what: "item", row: r })}
          accessibilityRole="button" accessibilityState={folder ? { expanded: !shut } : { selected: current === r.id }} accessibilityHint={folder ? undefined : "Press and hold for more"}
          style={({ pressed }) => [s.row, { paddingLeft: 12 + r.depth * 20 }, folder && s.folder, current === r.id && !folder && s.on, pressed && { backgroundColor: c.surfaceSunken }]}>
          {folder ? <><Icon name={shut ? "chevron-right" : "chevron-down"} size={18} color={c.textDim} /><FolderIcon of={f.type} size={32} /></> : <Thumb id={r.id} files={files} />}
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[s.name, folder && type("body", "bold")]} numberOfLines={2}>{called}</Text>
            <Text style={s.meta} numberOfLines={1}>{folder ? contentText(x!, get) : [mark, x && kindOf(x.type).label, places > 1 && `${places} places`].filter(Boolean).join(" · ")}</Text>
          </View>
          {arrange ? grip : free && (
            <>
              {folder && <Press icon="plus" label={`Add to ${called}`} onPress={() => setSheet({ what: "add", into: x! })} />}
              <Press icon="more" label={`More for ${called}`} onPress={() => setSheet({ what: "item", row: r })} />
            </>
          )}
        </Pressable>
        {folder && !shut && list(r.id)}
      </View>
    );
  };
  const list = (holder: string): ReactNode => {
    const rows = all.filter((r) => r.holder === holder);
    return <ReorderList items={rows} keyOf={(r) => r.key} enabled={arrange && free} onMove={order(holder, rows)} scroll={scroll} render={(r, _i, grip, lifted) => row(r, grip, lifted)} />;
  };
  const shoot = (into: FileRec) => {
    shootInto.set({ project: f.project_id!, id: into.id, name: nameOf(into) });
    if (openApp("camera")) close(); else { shootInto.set(null); toast("Camera is not a tab on this device (Settings › Tabs)", "danger"); }
  };

  return (
    <>
      <Block style={{ paddingTop: 12, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}><SectionLabel>{`Content · ${count}`}</SectionLabel></View>
        {free && all.length > 1 && <Press icon={arrange ? "check" : "grip"} label={arrange ? "Done arranging" : "Another order"} onPress={() => onArrange(!arrange)} />}
        {free && !arrange && <Press icon="plus" label="Add to the content" onPress={() => setSheet({ what: "add", into: f })} />}
      </Block>
      {arrange && <Block style={{ paddingTop: 0 }}><Hint>Drag an item by its grip. Another folder: Move to…, in the item's menu.</Hint></Block>}
      {all.length ? list(f.id) : <Block><Hint>{may ? "Nothing yet. Add photos and files of the project, in folders where that helps." : "Nothing yet."}</Hint></Block>}

      {sheet?.what === "add" && (
        <Sheet visible title={`Add to ${nameOf(sheet.into)}`} onClose={close}>
          <SheetList>
            <ListRow icon="camera" title="Take photos" meta="The camera links them until you stop it there" onPress={() => shoot(sheet.into)} />
            <ListRow icon="files" title="Choose files of the project" onPress={() => setSheet({ what: "files", into: sheet.into })} />
            <ListRow icon="folder-plus" title="New folder" onPress={() => setSheet({ what: "name", into: sheet.into })} />
          </SheetList>
        </Sheet>
      )}
      {sheet?.what === "files" && <FilesSheet f={f} into={sheet.into} title={`Add to ${nameOf(sheet.into)}`} files={files} onClose={close} />}
      {sheet?.what === "name" && <NameSheet folder={sheet.folder} onClose={close} onDone={(n) => { close(); if (sheet.folder) rename(sheet.folder.id, n); else if (newFolder(sheet.into!, n) && folded.has(sheet.into!.id)) fold(sheet.into!.id); }} />}
      {sheet?.what === "item" && (() => {
        const r = sheet.row, x = r.file, folder = isContentFolder(x), there = !!x && !x.deleted_at, held = there && x.type === "progression";
        return (
          <Sheet visible title={folder ? x!.name : there ? names.label(x) : "Missing file"} onClose={close}>
            <SheetList>
              {folder && free && <ListRow icon="plus" title="Add to it" trailing={null} onPress={() => setSheet({ what: "add", into: x! })} />}
              {folder && free && <ListRow icon="edit" title="Rename" trailing={null} onPress={() => setSheet({ what: "name", folder: x! })} />}
              {folder && !free && <ListRow icon="chevron-down" title={folded.has(r.id) ? "Unfold" : "Fold"} trailing={null} onPress={() => { fold(r.id); close(); }} />}
              {there && !folder && !held && <ListRow icon="external" title="Open" trailing={null} onPress={() => { close(); open(x); }} />}
              {there && !folder && free && more?.(x, close)}
              {there && !held && free && (folders.length > 0 || r.holder !== f.id) && <ListRow icon="arrow-right" title="Move to…" onPress={() => setSheet({ what: "to", row: r, also: false })} />}
              {there && !folder && !held && free && folders.length > 0 && <ListRow icon="link" title="Also add to…" onPress={() => setSheet({ what: "to", row: r, also: true })} />}
              {folder && free && <ListRow icon="trash" title="Delete" trailing={null} titleColor={c.danger} onPress={() => { close(); deleteFolder(x!); }} />}
              {!folder && !held && free && <ListRow icon="close" title={r.holder === f.id ? "Remove from the content" : "Remove from this folder"} trailing={null} titleColor={c.danger} onPress={() => { close(); change([{ op: "remove", from: r.holder, files: [r.id] }]); }} />}
            </SheetList>
          </Sheet>
        );
      })()}
      {sheet?.what === "to" && (() => {
        const { row: r, also } = sheet, x = r.file!;
        const fits = (to: FileRec) => (isContentFolder(x) ? to.id !== r.holder && !folderMisfit(to, x, get) : !contentList(to).includes(r.id));
        return (
          <Sheet visible title={also ? "Also add to" : "Move to"} sub={isContentFolder(x) ? x.name : names.label(x)} onClose={close}>
            <SheetList>
              {[f, ...folders].map((to) => <ListRow key={to.id} art={to.id === f.id ? undefined : <FolderIcon of={f.type} size={28} />} icon={to.id === f.id ? kindOf(f.type).glyph : undefined} title={to.id === f.id ? `The top of ${names.label(f)}` : pathOf(to)} trailing={null} disabled={!fits(to)}
                onPress={() => { if (change([also ? { op: "add", to: to.id, files: [r.id] } : { op: "move", from: r.holder, to: to.id, files: [r.id] }])) { close(); toast(`${also ? "Added to" : "Moved to"} ${nameOf(to)}`); } }} />)}
            </SheetList>
          </Sheet>
        );
      })()}
    </>
  );
}

/** A button at the end of a row, as large as a finger. */
function Press({ icon, label, onPress }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onPress: () => void }) {
  const s = useStyles();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => [s.press, pressed && s.pressed]}><Icon name={icon} /></Pressable>;
}
function Thumb({ id, files }: { id: string; files: Files }) {
  const seen = useSeen(id, files);
  return <View style={{ borderRadius: 4, overflow: "hidden" }}><Picture seen={seen} width={56} height={42} /></View>;
}

/** The name of a folder: a new one, or another for one that is there. */
function NameSheet({ folder, onClose, onDone }: { folder?: FileRec; onClose: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState(folder?.name ?? ""), done = () => onDone(name.trim().slice(0, 120) || folder?.name || "New folder");
  return (
    <Sheet visible title={folder ? "Rename the folder" : "New folder"} onClose={onClose} doneLabel={folder ? "Rename" : "Make it"} onDone={done}>
      <Block><Input value={name} onChangeText={setName} placeholder="New folder" autoFocus selectTextOnFocus maxLength={120} returnKeyType="done" onSubmitEditing={done} accessibilityLabel="Name of the folder" /></Block>
    </Sheet>
  );
}

/** Files of the project to link: what the content takes, without what is in this folder already; nothing internal. */
function FilesSheet({ f, into, title, files, onClose }: { f: FileRec; into: FileRec; title: string; files: Files; onClose: () => void }) {
  const names = useNames(), [chosen, setChosen] = useState<string[]>([]), [q, setQ] = useState("");
  const takes = contentTakes(ownerOf(f).type), had = contentList(files.get(into.id));
  const offered = [...files.values()].filter((x) => x.id !== f.id && !x.internal_of && !x.fixed && !x.deleted_at && takes.includes(x.type) && !had.includes(x.id) && matchesSearch(q, [x.name, names.label(x)]))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const add = () => { if (!chosen.length) { onClose(); return; } if (change([{ op: "add", to: into.id, files: chosen }])) onClose(); };
  return (
    <Sheet visible title={title} sub={chosen.length ? `${chosen.length} selected` : "Pick several"} onClose={onClose} doneLabel="Add" onDone={add}>
      <SearchStrip value={q} onChangeText={setQ} placeholder="Search" />
      <SheetList>
        {!offered.length ? <Block><Hint>{q ? "No match." : "Nothing else in the project to add."}</Hint></Block>
          : offered.slice(0, MOST).map((x) => <ListRow key={x.id} icon={kindOf(x.type).glyph} title={names.label(x)} query={q} meta={names.line(x, kindOf(x.type).label)} selected={chosen.includes(x.id)} trailing={null} onPress={() => setChosen(chosen.includes(x.id) ? chosen.filter((y) => y !== x.id) : [...chosen, x.id])} />)}
        {offered.length > MOST && <Block><Hint>{`${offered.length - MOST} more: search for them.`}</Hint></Block>}
      </SheetList>
    </Sheet>
  );
}
/** The sheet draws every row at once. */
const MOST = 200;


const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 6, paddingRight: 4, borderBottomWidth: 1, borderBottomColor: c.border },
  folder: { backgroundColor: c.surface },
  on: { backgroundColor: c.accentTint },
  name: { ...type("body"), color: c.text },
  meta: { ...type("small"), color: c.textDim },
  press: { width: SIZE.touchMin, height: SIZE.touchMin, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  pressed: { backgroundColor: c.surfaceSunken },
}));
