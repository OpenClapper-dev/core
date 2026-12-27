import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Text, useWindowDimensions, View } from "react-native";
import { WebView } from "react-native-webview";
import type { SketchBody } from "@openclapper/model";
import { authHeaders, sketchImageUrl, getFile, webUrl, type FileRec } from "../api";
import { libraryFile, loadLibrary } from "../media/library";
import { useNames } from "../media/values";
import { useBack } from "../shell/back";
import { Block, Button, FIXED, Header, Hint, makeStyles, Screen, type, useKeyboardOver, useTheme } from "../ui";
import { editorMessage } from "./editorMessage";

/** A sketch on the phone (docs/features/sketch.md): its picture, and the editor, the Studio's in a web view (the tablet's way to draw). */
export function SketchPage({ sketch, back, onEdit }: { sketch: FileRec; back: () => void; onEdit: () => void }) {
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const [surface, setSurface] = useState<SketchBody["surface"] | null>(null);
  const [failed, setFailed] = useState(false);
  const names = useNames();
  useEffect(() => { getFile(sketch.id).then((f) => setSurface((f.body as unknown as SketchBody).surface), () => setFailed(true)); }, [sketch.id, sketch.updated_at]);
  const on = sketch.refs?.find((r) => r.kind === "base")?.to, base = on ? libraryFile(on)?.photo : null;
  const aspect = surface?.kind === "blank" ? surface.aspect : base ? base.width / base.height : 4 / 3;
  // As large as fits.
  const w = Math.min(width - 32, height * 0.6 * aspect);
  return (
    <Screen header={<Header title={names.label(sketch)} sub={names.line(sketch, "Sketch")} onBack={back} actions={[{ icon: "brush", label: "Edit the sketch", onPress: onEdit }]} />}>
      <View style={{ alignItems: "center", paddingVertical: 16 }}>
        {/* A drawing on transparent paper needs a ground to be seen on. */}
        <View style={{ width: w, height: w / aspect, overflow: "hidden", backgroundColor: surface?.kind === "blank" && surface.color === null ? c.surface : FIXED.photoBg }}>
          <Image source={{ uri: sketchImageUrl(sketch, "render"), headers: authHeaders() }} onError={() => setFailed(true)} style={{ width: w, height: w / aspect }} />
        </View>
      </View>
      {!surface && !failed && <ActivityIndicator style={{ marginTop: 16 }} />}
      {failed && <Block><Hint>The sketch cannot be shown: no connection, or it was never saved.</Hint></Block>}
      <Block><Button kind="secondary" icon="brush" label="Edit the sketch" onPress={onEdit} /></Block>
    </Screen>
  );
}

/** The longest wait for the editor's last save as it closes; a board draws its picture from everything on it. */
const CLOSE_MS = { sketch: 5000, photo: 5000, board: 10_000 } as const;
const SAYS = { sketch: "Sketch", photo: "Framing", board: "Board" } as const;
/**
 * An editor of the Studio in a web view (05-composition.md: the embedded way first): a sketch, a board, or a photo's
 * framing mode. The web view opens /api/web with this session as a bearer header; the server sets the same session as a cookie and
 * sends it on to the editor page. Back closes it; the editor saves on its own and lets the lock go.
 */
export const SketchWeb = (p: { id: string; name: string; onClose: () => void; active: boolean }) => <EditorWeb type="sketch" {...p} />;
export function EditorWeb({ type: kind, id, name, onClose, active, opens = [], onOpen }: { type: keyof typeof SAYS; /** The types of file this app can open for the editor, and what opens one. */ opens?: readonly string[]; onOpen?: (id: string) => void; id: string; name: string; onClose: () => void; /** Its tab is in front: Android's back is its own. */ active: boolean }) {
  const { name: theme } = useTheme();
  const s = useStyles();
  const [error, setError] = useState<string | null>(null);
  const web = useRef<WebView>(null), loaded = useRef(false), wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [closing, setClosing] = useState(false);
  // The page ends above the keyboard, as every screen: what is typed in a panel at its foot stays in sight.
  const box = useRef<View>(null), over = useKeyboardOver(box);
  const gone = () => { if (wait.current) clearTimeout(wait.current); wait.current = null; void loadLibrary(); onClose(); };
  /** The web view goes without a word to its page: the page saves the last change and lets the lock go first, and answers "closed". A second press does not wait. */
  const close = () => {
    if (closing || error || !loaded.current) { gone(); return; }
    setClosing(true);
    wait.current = setTimeout(gone, CLOSE_MS[kind]);
    web.current?.injectJavaScript('if (window.openclapperClose) window.openclapperClose(); else window.ReactNativeWebView.postMessage("closed"); true;');
  };
  useEffect(() => () => { if (wait.current) clearTimeout(wait.current); }, []);
  useBack(close, active);
  const hear = (data: string) => { const m = editorMessage(data); if (!m) return; if ("closed" in m) gone(); else if (!closing) onOpen?.(m.open); };
  return (
    <View ref={box} collapsable={false} style={[s.page, over > 0 && { paddingBottom: over }]}>
      <Header title={name} sub={closing ? "Saving…" : `${SAYS[kind]} · saves on its own`} onBack={close} />
      {error ? <Block><Text style={s.err}>{error}</Text><Hint>The editor needs a connection to the server.</Hint></Block> : (
        <WebView ref={web} onLoadEnd={() => { loaded.current = true; }} onMessage={(e) => hear(e.nativeEvent.data)} overScrollMode="never" source={{ uri: webUrl(`/#/embed/${kind}/${id}?theme=${theme}${opens.length ? `&opens=${opens.join(",")}` : ""}`), headers: authHeaders() }} style={{ flex: 1 }} sharedCookiesEnabled thirdPartyCookiesEnabled={false}
          setSupportMultipleWindows={false} startInLoadingState renderLoading={() => <ActivityIndicator style={{ marginTop: 32 }} />}
          onError={(e) => setError(e.nativeEvent.description || "The editor could not be opened")} onHttpError={(e) => setError(`The server answered ${e.nativeEvent.statusCode}`)} />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // It lies over the list it was opened from.
  page: { flex: 1, backgroundColor: c.bg },
  err: { ...type("body", "semibold"), color: c.danger },
}));
