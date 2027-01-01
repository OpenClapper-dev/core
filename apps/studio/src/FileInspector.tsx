// The Properties panel of a file browser (docs/features/files.md, "Properties"): nothing selected, one file, or several.
// Files and the start screens show the same one, so a file is looked at and changed alike in both.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { AppIcon, Button, EmptyState, Icon, PropertyList, PropertyRow, PropertySection, TextInput } from "@openclapper/design";
import { editTargets, isDefaultFolder, pointingAt } from "@openclapper/model";
import { fetchUses, type FileRec, type FileUse, type Root } from "./api";
import { day, type Browser } from "./browser";
import { targetsLine } from "./bulk";
import { addToCollection, groupInto } from "./collections";
import { count } from "./count";
import { fileSlate, hasWindow, kindOf, typeFacts } from "./fileKinds";
import * as ops from "./fileOps";
import * as store from "./files";
import { toastError } from "./hosts";
import { imageUrl } from "./media";
import { usePeople } from "./people";
import { CollectionSections, PhotoFactsSections, thumbOf } from "./photoParts";
import { PropertySections } from "./propertyEditors";
import { inNameOrder, labelOf, labelTip, readerOf } from "./props";
import { AccountSection } from "./team/Account";
import { NeedsSection, PlayedBy } from "./team/Needs";
import { useUser } from "./user";

export function FileInspector({ b, root, projectId, rootLabel, title, open }: {
  b: Browser; root: Root; projectId: string;
  /** What the top level is called where files are moved to. */
  rootLabel: string;
  /** Over the count while nothing is selected: what is listed. */
  title: string;
  open: (f: FileRec) => void;
}) {
  const home = root === "home", { chosen, all, map } = b;
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const people = usePeople(projectId);
  const one = chosen.length === 1 ? chosen[0] : null, targets = editTargets(chosen, b.photosIn), photos = chosen.filter((f) => f.type === "photo");
  return (
    <div className="st-info">
      {!chosen.length ? <EmptyState icon="info" title={title}>{count(b.items.length, "file")}. Select one to see its properties.</EmptyState>
        : one ? <OneFile key={one.id} f={one} files={all} map={map} facts={b.facts(one)} where={b.where(one)} who={(id) => (id === me?.id ? "You" : (id && people.get(id)) || "Someone else")} onOpen={() => open(one)} icon={b.art.icon(one, 48)}
          props={!home ? <PropertySections projectId={projectId} targets={[one]} defs={b.defs} files={all} /> : null} />
        : (
          <>
            <header className="st-info__head">
              <span className="st-info__icon"><Icon name="files" size={20} /><strong>{count(chosen.length, "file")} selected</strong></span>
              <span className="st-note">{[...new Set(chosen.map((f) => kindOf(f.type).plural))].join(", ")}</span>
              {!home && targets.collections.length > 0 && <span className="st-note">{targetsLine(targets)}</span>}
            </header>
            <div className="st-info__acts">
              {photos.length > 0 && <Button size="sm" icon="collection" onClick={() => void groupInto(root, all, photos).then(b.clear)}>Group into a collection…</Button>}
              {photos.length > 0 && <Button size="sm" icon="plus" onClick={() => addToCollection(root, all, photos)}>Add to collection…</Button>}
              <Button size="sm" icon="folder" disabled={chosen.every((f) => !!f.fixed)} onClick={() => ops.moveFilesTo(root, all, chosen, rootLabel)}>Move to…</Button>
              <Button size="sm" variant="danger" icon="trash" disabled={chosen.every((f) => !!f.fixed)} onClick={() => { void ops.binFiles(root, chosen); b.clear(); }}>To the recycle bin</Button>
            </div>
            {!home && <PropertyList><PropertySections projectId={projectId} targets={chosen} defs={b.defs} files={all} /></PropertyList>}
          </>
        )}
    </div>
  );
}

/** The shots of a scene, and a new one. */
function SceneShots({ scene, map }: { scene: FileRec; map: ReadonlyMap<string, FileRec> }) {
  const shots = inNameOrder(pointingAt(scene, "shot", readerOf(store.getRoot(store.rootOf(scene)).files).defs, map));
  return (
    <PropertySection title={`Shots · ${shots.length}`} icon="film-frame">
      <span className="st-tags">
        {shots.map((x) => <button key={x.id} type="button" className="st-tag" title={`Open ${labelTip(x)}`} onClick={() => ops.openFile(x, map)}><AppIcon {...fileSlate(x)} size={16} />{labelOf(x)}</button>)}
        <Button size="sm" icon="plus" onClick={() => void ops.newShotIn(scene)}>New shot</Button>
      </span>
    </PropertySection>
  );
}

/** The properties of one file: its name (editable), what it is, its facts or settings, its system properties, and where it is used. */
function OneFile({ f, files, map, facts, where, who, onOpen, icon, props }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; facts: string; where: string; who: (id: string | null) => string; onOpen: () => void; icon: ComponentChildren; props?: ComponentChildren }) {
  const [uses, setUses] = useState<FileUse[] | null>(null);
  useEffect(() => { let on = true; void fetchUses(f.id).then((u) => { if (on) setUses(u); }, () => {}); return () => { on = false; }; }, [f.id, f.updated_at]);
  const k = kindOf(f.type);
  const thumb = f.type === "photo" && f.photo?.stored.preview ? imageUrl(f.id, "preview") : thumbOf(f, files);
  return (
    <>
      <header className="st-info__head">
        {thumb ? <img className="st-info__pic" src={thumb} alt="" onDblClick={onOpen} /> : <span className="st-info__icon">{icon}</span>}
        <TextInput value={f.name} required disabled={!!f.fixed} aria-label="Name" maxLength={120} onCommit={(to) => ops.rename(f, to).catch(toastError)} />
        <span className="st-info__type"><AppIcon {...fileSlate(f)} size={20} />{isDefaultFolder(f.fixed) ? "Default folder" : f.fixed ? "Fixed folder" : k.label}<span style={{ flex: 1 }} />{hasWindow(f.type) && <Button size="sm" variant="quiet" onClick={onOpen}>Open</Button>}</span>
      </header>
      <PropertyList>
        {f.type === "photo" ? <PhotoFactsSections f={f} map={map} /> : f.type === "collection" ? <CollectionSections c={f} files={files} /> : hasWindow(f.type) && f.type !== "person" && (
          <PropertySection title={k.label} icon="info">
            {typeFacts(f.type).length ? typeFacts(f.type).map((x) => <PropertyRow key={x.key} label={x.label} value={x.text(f, map) + (x.more?.(f) ?? "")} />)
              : <PropertyRow label={k.holds ? "Holds" : f.type === "shortcut" ? "Opens" : "Kind"} value={facts} />}
          </PropertySection>
        )}
        {props}
        {(f.type === "scene" || f.type === "shot") && f.project_id && <NeedsSection f={f} files={files} map={map} projectId={f.project_id} />}
        {f.type === "person" && f.project_id && <AccountSection f={f} files={files} projectId={f.project_id} />}
        {f.type === "character" && f.project_id && <PlayedBy f={f} files={files} map={map} projectId={f.project_id} />}
        {f.type === "scene" && <SceneShots scene={f} map={map} />}
        <PropertySection title="System" icon="clock" defaultOpen={f.type !== "photo"}>
          <PropertyRow label="In" value={where} overflow="truncate" />
          <PropertyRow label="Created" value={day(f.created_at)} />
          <PropertyRow label="Created by" value={who(f.created_by)} />
          {f.updated_at && <PropertyRow label="Changed" value={day(f.updated_at)} />}
        </PropertySection>
        {uses && uses.length > 0 && (
          <PropertySection title={`Used in · ${uses.length}`} icon="link">
            {uses.map((u) => <PropertyRow key={`${u.id}-${u.kind}`} label={kindOf(u.type).label} value={map.has(u.id) ? labelOf(map.get(u.id)!) : u.name} overflow="truncate" />)}
          </PropertySection>
        )}
      </PropertyList>
    </>
  );
}
