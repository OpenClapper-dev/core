import { useEffect, useState } from "react";
import { changedLast, START_FILES } from "@openclapper/model";
import { canCall, useCanCall } from "../api";
import { kindOf } from "../browse/kinds";
import { BrowseRow, Listing, useLibraryRefresh, useSearch, useShelf, viewAction } from "../browse/parts";
import { useListView } from "../browse/views";
import { loadLibrary } from "../media/library";
import { make as makeFile, sent } from "../outbox/outbox";
import { rootAt } from "../place";
import { usePlace } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { usePlaceHead } from "../shell/places";
import { Empty, Header, Layers, Screen, toast } from "../ui";
import { SketchWeb } from "./SketchView";
import { FilePage } from "./FilePage";
import { FilesScreen } from "./Files";
import { appOf } from "./registry";

/** The app each type opens in. */
const APP: Record<string, string> = { shot: "shots", set: "sets", location: "locations", person: "team", sketch: "sketch", board: "board" };

/**
 * What an app of one type opens on, as the Studio's start screens (#573, #597): its files changed last, a search
 * through all of them, New, and the way to all of them in Files. A new sketch or board opens in its editor, which needs
 * a connection; anything else is made without one too.
 */
export function StartScreen({ type, body, active }: { type: string; /** What a new file starts with. */ body?: () => Record<string, unknown>; active: boolean }) {
  const app = APP[type], kind = kindOf(type), one = kind.label.toLowerCase(), plural = kind.plural.toLowerCase();
  const project = usePlace(), head = usePlaceHead();
  const shelf = useShelf();
  const [view, setView] = useListView(app);
  const [open, setOpen] = useState<string | null>(null);
  /** A sketch opens in its editor, without a connection on its page with the picture; what was open stays when the connection comes or goes. */
  const [draw, setDraw] = useState(true);
  const show = (id: string) => { setDraw(canCall()); setOpen(id); };
  /** The file just made here: a new board opens in its editor. */
  const [made, setMade] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const refresh = useLibraryRefresh();
  const search = useSearch(plural);
  // Not from the listed files: another app also opens one that is internal to a shot or a set, which no list shows.
  const asked = open ? shelf.map.get(open) : undefined, page = asked?.type === type && !asked.deleted_at ? asked : undefined;
  const over = !!page || browsing;
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useEffect(() => { setOpen(null); setBrowsing(false); }, [project?.id]);
  useEffect(() => onOpen(app, (id) => { setBrowsing(false); show(id); }), []);
  useBack(search.open ? search.close : null, active && !over);
  const drawn = type === "sketch" || type === "board", online = useCanCall();
  const make = async () => {
    if (!project) return;
    if (drawn && !online) { toast(`A new ${one} is drawn in its editor, which needs a connection`, "neutral"); return; }
    const f = makeFile(rootAt(project.id), type, body ? { body: body() } : {});
    try { if (drawn) await sent(f.id); } catch (e) { toast(`The editor cannot open yet: ${(e as Error).message}`, "danger"); return; }
    setMade(f.id); show(f.id);
    const at = f.container ? shelf.map.get(f.container) : undefined;
    if (at) toast(`“${f.name}” is in ${at.name}`, "ok", { label: "Show in Files", run: () => { if (!openApp("files", `in:${at.id}`)) toast("Files is not a tab on this device (Settings › Tabs)", "neutral"); } });
  };
  const all = shelf.files.filter((f) => f.type === type);
  const items = search.q ? changedLast(all.filter(shelf.matches(search.q))) : changedLast(all).slice(0, START_FILES);
  const close = () => { setOpen(null); setMade(null); };
  return (
    <Layers>
      <Screen scroll={false} header={<Header title={appOf(app)!.label} place={head} actions={[search.action, viewAction(view, setView), { icon: "plus", label: drawn && !online ? `New ${one} (needs a connection)` : `New ${one}`, onPress: () => void make() }]} />}>
        {search.field}
        <Listing items={items} shelf={shelf} view={view} query={search.q} refresh={refresh} onPress={(f) => show(f.id)}
          foot={!search.q && <BrowseRow n={all.length} type={type} onPress={() => { if (!openApp("files", type)) setBrowsing(true); }} />}
          empty={search.q ? <Empty icon="search" title="Nothing matches" /> : <Empty icon={kind.glyph} title={`No ${plural} yet`} body="Make one with the plus." />} />
      </Screen>
      {browsing && <FilesScreen active={active} type={type} onClose={() => setBrowsing(false)} />}
      {/* A sketch is opened to draw on it. */}
      {page && (type === "sketch" && draw ? <SketchWeb active={active} id={page.id} name={shelf.names.label(page)} onClose={close} />
        : <FilePage key={page.id} editing={type === "board" && made === page.id} f={page} shelf={shelf} active={active} back={close} go={setOpen} open={(f) => openApp(APP[f.type], f.id)} />)}
    </Layers>
  );
}
