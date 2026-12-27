import { Fragment, useState, type ReactElement } from "react";
import { useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { authHeaders, sketchImageUrl, type FileRec } from "../api";
import type { Shelf } from "../browse/parts";
import { libraryFile, loadLibrary } from "../media/library";
import { Block, Button, Header, Hint, Layers, Screen, toast, useTheme } from "../ui";
import { EditorWeb } from "./SketchView";
import { hasPage, PAGES } from "./pages";

/**
 * A board on the phone (docs/features/board.md, "On the phone"): its picture as it was last saved, kept on the phone once
 * seen, and the way to the editor.
 */
export function BoardPage({ board, shelf, back, onEdit }: { board: FileRec; shelf: Shelf; back: () => void; onEdit: () => void }) {
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  // The picture that could not be loaded; a newer one is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const uri = board.rendered ? sketchImageUrl(board, "render") : null, w = width - 32, h = height * 0.62;
  return (
    <Screen header={<Header title={shelf.names.label(board)} sub={shelf.names.line(board, "Board")} onBack={back} actions={[{ icon: "edit", label: "Edit the board", onPress: onEdit }]} />}>
      {uri && failed !== uri
        // Without a colour of its own a board is transparent: it needs a ground to be seen on.
        ? <View style={{ alignItems: "center", paddingVertical: 16 }}><Image source={{ uri, headers: authHeaders() }} contentFit="contain" cachePolicy="disk" onError={() => setFailed(uri)} accessibilityLabel={`The board “${shelf.names.label(board)}”`} style={{ width: w, height: h, backgroundColor: c.surface }} /></View>
        : <Block><Hint>{uri ? "The board’s picture cannot be shown without a connection." : "Nothing is on this board yet."}</Hint></Block>}
      <Block><Button kind="secondary" icon="edit" label="Edit the board" onPress={onEdit} /></Block>
    </Screen>
  );
}

/**
 * The board's editor, and over it the pages of the files it leads to: a double tap or Open on a placed file asks for one
 * (`editorMessage`), and back returns to the board, which stays open below and keeps its lock. `page`: such a page, from
 * who shows this one (`FilePage`, which this would otherwise import back).
 */
export function BoardWeb({ board, shelf, active, onClose, page }: { board: FileRec; shelf: Shelf; active: boolean; onClose: () => void; page: (p: { f: FileRec; active: boolean; back: () => void; go: (id: string) => void; open: (f: FileRec) => void }) => ReactElement }) {
  const [over, setOver] = useState<string[]>([]);
  const open = async (id: string) => {
    // Placed a moment ago on another device: this one does not know it yet.
    if (!libraryFile(id)) await loadLibrary();
    if (libraryFile(id)) setOver((st) => (st[st.length - 1] === id ? st : [...st, id]));
    else toast("This file cannot be opened: no connection, or it is gone", "danger");
  };
  const pages = over.flatMap((id) => { const f = shelf.map.get(id); return f && !f.deleted_at ? [f] : []; });
  const pop = () => setOver(pages.slice(0, -1).map((f) => f.id));
  const next = (f: FileRec) => {
    if (f.id === board.id) setOver([]);
    else if (hasPage(f.type)) setOver((st) => [...st, f.id]);
    else toast(`“${shelf.names.label(f)}” opens in the Studio`, "neutral");
  };
  return (
    <Layers>
      <EditorWeb type="board" id={board.id} name={shelf.names.label(board)} active={active && !pages.length} opens={PAGES.filter((t) => t !== "board")} onOpen={(id) => void open(id)} onClose={onClose} />
      {pages.map((f, i) => <Fragment key={i}>{page({ f, active: active && i === pages.length - 1, back: pop, go: (id) => setOver((st) => st.map((x) => (x === f.id ? id : x))), open: next })}</Fragment>)}
    </Layers>
  );
}
