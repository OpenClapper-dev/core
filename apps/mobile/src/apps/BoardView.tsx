import { useState, type ComponentType } from "react";
import { useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { useCanCall, type FileRec } from "../api";
import type { Shelf } from "../browse/parts";
import { renderSource, useSource } from "../media/cache";
import { libraryFile, loadLibrary } from "../media/library";
import { Block, Button, Header, Hint, Layers, Screen, toast, useTheme } from "../ui";
import type { FilePage } from "./FilePage";
import { hasPage, PAGES } from "./pages";
import { EditorWeb } from "./SketchView";

/**
 * A board on the phone (docs/features/board.md, "On the phone"): its picture as it was last saved, kept on the phone once
 * seen, and the way to the editor.
 */
export function BoardPage({ board, shelf, back, onEdit }: { board: FileRec; shelf: Shelf; back: () => void; onEdit: () => void }) {
  const { c } = useTheme();
  const { width, height } = useWindowDimensions(), online = useCanCall();
  const { source, away, onError } = useSource(board.rendered ? renderSource(board, "render") : null), w = width - 32, h = height * (online ? 0.62 : 0.52);
  return (
    <Screen header={<Header title={shelf.names.label(board)} sub={shelf.names.line(board, "Board")} onBack={back} actions={[online && { icon: "edit", label: "Edit the board", onPress: onEdit }]} />}>
      {board.rendered && !away
        // Without a colour of its own a board is transparent: it needs a ground to be seen on.
        ? <View style={{ alignItems: "center", paddingVertical: 16 }}><Image source={source} contentFit="contain" cachePolicy="disk" onError={onError} accessibilityLabel={`The board “${shelf.names.label(board)}”`} style={{ width: w, height: h, backgroundColor: c.surface }} /></View>
        : <Block><Hint>{board.rendered ? "The board’s picture cannot be shown without a connection." : "Nothing is on this board yet."}</Hint></Block>}
      <Block><Button kind="secondary" icon="edit" label="Edit the board" disabled={!online} onPress={onEdit} />{!online && <Hint>The editor needs a connection.</Hint>}</Block>
    </Screen>
  );
}

/**
 * The board's editor, and over it the pages of the files it leads to: a double tap or Open on a placed file asks for one
 * (`editorMessage`), and back returns to the board, which stays open below and keeps its lock. `Page` is
 * handed in: a file's page opens the board, and the board opens files' pages.
 */
export function BoardWeb({ Page, board, shelf, active, onClose }: { Page: ComponentType<Parameters<typeof FilePage>[0]>; board: FileRec; shelf: Shelf; active: boolean; onClose: () => void }) {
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
      {pages.map((f, i) => <Page key={i} f={f} shelf={shelf} active={active && i === pages.length - 1} back={pop} go={(id) => setOver((st) => st.map((x) => (x === f.id ? id : x)))} open={next} />)}
    </Layers>
  );
}
