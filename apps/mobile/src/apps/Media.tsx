import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { useEffect, useRef, useState } from "react";
import { byTime, stackCollections } from "@openclapper/model";
import type { FileRec } from "../api";
import { countOf } from "../browse/kinds";
import { photosIn, takenOf } from "../browse/listing";
import { BrowseRow, Listing, PHOTO_CARDS, useLibraryRefresh, useSearch, useShelf, viewAction, type Shelf } from "../browse/parts";
import { useListView } from "../browse/views";
import { importPictures } from "../media/importPictures";
import { loadLibrary, makeCollection } from "../media/library";
import { usePlace } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { usePlaceHead } from "../shell/places";
import { persisted } from "../store";
import { Block, Button, Empty, Header, Layers, Screen, Seg, toast } from "../ui";
import { FilePage } from "./FilePage";
import { FilesScreen } from "./Files";
import { registerApp } from "./registry";

/**
 * Media on the phone (docs/rewrite/ux-5-phone.md): every photo of the project, and its sketches. Collections as stacks
 * in their colour, or spread out with each photo carrying its collection's mark (the account's preference, as in the
 * Studio). A badge on what is still uploading or stuck. Import from the phone runs through the camera's pipeline; the
 * long-press on a photo starts selecting photos to make a collection. Folders are browsed in Files (#597).
 */
const spreadOut = persisted<boolean>("mediaSpread.v1", false);

/** A photo is opened with the list the grid showed, in its order, to step through (#557). */
interface Open { id: string; list?: string[] }

function Media({ active }: { active: boolean }) {
  const project = usePlace();
  const shelf = useShelf();
  const [stack, setStack] = useState<Open[]>([]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const push = (o: Open) => setStack((st) => [...st, o]);
  const pop = () => setStack((st) => st.slice(0, -1));
  const reset = (st: Open[]) => { setPicked(null); setBrowsing(false); setStack(st); };
  useEffect(() => onOpen("media", (id) => reset([{ id }])), []);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  const seen = useRef(project?.id);
  useEffect(() => { if (seen.current !== project?.id) { seen.current = project?.id; reset([]); } }, [project?.id]);

  // The collection and the page opened on the way lie over the list, each keeping its place.
  const over = stack.flatMap((o) => { const f = shelf.map.get(o.id); return f && !f.deleted_at ? [{ o, f }] : []; });
  const front = (i: number) => active && !browsing && i === over.length - 1;
  const place = (here: FileRec | null, i: number) => <Photos key={i} shelf={shelf} active={front(i)} here={here} picked={i === over.length - 1 ? picked : null} setPicked={setPicked} open={push} back={here ? pop : undefined}
    browse={() => { if (!openApp("files", "photo")) setBrowsing(true); }} />;
  return (
    <Layers>
      {place(null, -1)}
      {over.map(({ o, f }, i) => (f.type === "collection" ? place(f, i)
        : <FilePage key={i} f={f} shelf={shelf} active={front(i)} back={pop} list={o.list} go={(id) => setStack((st) => st.map((x) => (x === o ? { ...o, id } : x)))} open={(x) => push({ id: x.id })} />))}
      {browsing && <FilesScreen active={active} type="photo" onClose={() => setBrowsing(false)} />}
    </Layers>
  );
}

/** Every photo, or those of a collection. */
function Photos({ shelf, active, here, picked, setPicked, open, back, browse }: { shelf: Shelf; active: boolean; here: FileRec | null; picked: string[] | null; setPicked: (p: string[] | null) => void; open: (o: Open) => void; back?: () => void; browse: () => void }) {
  const project = usePlace();
  const head = usePlaceHead();
  const [view, setView] = useListView("media");
  const spread = spreadOut.use();
  const refresh = useLibraryRefresh();
  const search = useSearch("photos");
  useBack(picked ? () => setPicked(null) : search.open ? search.close : back, active);
  const collections = here ? [] : shelf.files.filter((f) => f.type === "collection" && shelf.photos(f.id).length > 0);
  const photos = here ? photosIn(shelf.files, here.id) : shelf.files.filter((f) => f.type === "photo").sort((a, b) => byTime(takenOf(a), takenOf(b)));
  const sketches = here || picked ? [] : shelf.files.filter((f) => f.type === "sketch").sort((a, b) => byTime(b.updated_at ?? b.created_at, a.updated_at ?? a.created_at));
  const items = stackCollections([...collections, ...sketches, ...photos.reverse()], { photosOf: (c) => shelf.photos(c.id), matches: shelf.matches(search.q), spread: spread || !!picked });
  const list = items.filter((f) => f.type === "photo").map((f) => f.id);
  // The server names it from the project's pattern (#548): unique, whatever was renamed or deleted.
  const make = () => {
    if (!picked?.length || !project) return;
    makeCollection(project.id, picked); setPicked(null);
    toast(`Collection of ${countOf(picked.length, "photo")} made`);
  };
  const press = (f: FileRec) => {
    if (picked) setPicked(picked.includes(f.id) ? picked.filter((x) => x !== f.id) : [...picked, f.id]);
    else open({ id: f.id, list: f.type === "photo" ? list : undefined });
  };
  const title = picked ? `${picked.length} selected` : here ? shelf.names.label(here) : "Media";
  const sub = picked ? "Tap photos to select them" : here ? shelf.names.line(here, `Collection · ${countOf(photos.length, "photo")}`) : undefined;
  return (
    <Screen scroll={false}
      header={<Header title={title} sub={sub} place={picked || here ? undefined : head} onBack={picked ? () => setPicked(null) : back}
        actions={[search.action, viewAction(view, setView), !picked && { icon: "upload", label: "Import from the phone", onPress: () => { if (project) void importPictures(project.id, here?.id); } }]} />}
      footer={picked ? <><Button style={{ flex: 1 }} kind="secondary" label="Cancel" onPress={() => setPicked(null)} /><Button style={{ flex: 1 }} icon="collection" label="New collection" disabled={!picked.length} onPress={make} /></> : undefined}>
      {search.field}
      <Listing items={items} shelf={shelf} view={view} cards={PHOTO_CARDS} query={search.q} typed where={!here} picked={picked} refresh={refresh}
        head={!picked && collections.length > 0 && <Block style={{ paddingVertical: 8 }}><Seg block options={[{ id: "stacked", label: "Collections stacked", icon: "collection" }, { id: "spread", label: "Spread out", icon: "image" }]} value={spread ? "spread" : "stacked"} onChange={(v) => spreadOut.set(v === "spread")} accessibilityLabel="Collections stacked or spread out" /></Block>}
        foot={!here && !picked && !search.q && <BrowseRow n={photos.length} type="photo" onPress={browse} />}
        onPress={press} // Always there: a card whose long press were taken away while it is held would count the release as a tap and unselect itself.
        onLongPress={(f) => { if (!picked && f.type === "photo") setPicked([f.id]); }}
        empty={search.q ? <Empty icon="search" title="Nothing matches" /> : <Empty icon="image" title={here ? "Nothing in here yet" : "No photos yet"} body={here ? undefined : "Take one with the camera, or import pictures from the phone with the upload button."} />} />
    </Screen>
  );
}

registerApp({ id: "media", label: "Media", icon: TYPE_GLYPHS.photo, lives: "place", Screen: Media });
