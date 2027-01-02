// The same content on the phone and the tablet (#774): a prop's page with its content as a list that folds in place,
// and a photo added into a folder. Drawn only: nothing is taken or saved here.
import { useState } from "preact/hooks";
import { BottomSheet, BottomTabs, HeaderAction, Icon, List, ListRow, Screen, ScreenHeader, TouchButton, cx, type IconName } from "@openclapper/design";
import { LANTERN, PROJECT, TREE, file, find, holdsText, kidsIn, pic, rows, type Item } from "./data";
import { ContentFolder } from "./kit";

const TABS: { id: string; label: string; icon: IconName }[] = [{ id: "camera", label: "Camera", icon: "camera" }, { id: "files", label: "Files", icon: "folder" }, { id: "shots", label: "Shots", icon: "film-frame" }, { id: "settings", label: "Settings", icon: "settings" }];
const nameOf = (i: Item) => i.folder ?? file(i.file).name;

/** The content as touch rows: a folder folds on a tap, its plus adds into it; a file shows its picture. */
function Content({ start = TREE, folded: folded0 = [], onAdd, readOnly }: { start?: Item[]; folded?: string[]; onAdd: (id: string | null) => void; readOnly?: boolean }) {
  const [folded, setFolded] = useState(folded0);
  return (
    <>
      <div className="cf-m-head"><strong>Content</strong><span className="cf-quiet">{holdsText(start)}</span>{!readOnly && <button type="button" className="oc-m-btn" aria-label="Add to the content" onClick={() => onAdd(null)}><Icon name="plus" size={24} /></button>}</div>
      <List>
        {rows(start, folded).map(({ item: it, depth }) => { const f = it.folder === undefined ? file(it.file) : null, shut = folded.includes(it.id); return (
          <ListRow key={it.id} size="touch" className={cx("cf-m-row", !f && "is-folder")} style={{ paddingLeft: 12 + depth * 20 }}
            onClick={f ? undefined : () => setFolded((x) => (shut ? x.filter((y) => y !== it.id) : [...x, it.id]))}
            leading={f ? (f.hue === undefined ? <span className="cf-m-pic cf-m-pic--none"><Icon name="board" size={22} /></span> : <img className="cf-m-pic" src={pic(f.hue)} alt="" />) : <><Icon name={shut ? "chevron-right" : "chevron-down"} size={16} /><ContentFolder size={32} /></>}
            trailing={!f && !readOnly ? <button type="button" className="oc-m-btn" aria-label={`Add to ${it.folder}`} onClick={(e) => { e.stopPropagation(); onAdd(it.id); }}><Icon name="plus" size={24} /></button> : undefined}>
            <span className="cf-m-who">{nameOf(it)}{!f && <><br /><span className="cf-quiet">{kidsIn(it).length ? holdsText(kidsIn(it)) : "Empty"}</span></>}</span>
          </ListRow>
        ); })}
      </List>
    </>
  );
}
function Facts() {
  return <ul className="cf-m-facts"><li><span className="cf-quiet">Scenes</span><span>4, 7, 12</span></li><li><span className="cf-quiet">Status</span><span>To build</span></li></ul>;
}
function Sheet({ into, onClose }: { into: string | null; onClose: () => void }) {
  const name = into ? nameOf(find(TREE, into)!) : LANTERN.name;
  return (
    <BottomSheet title={`Add to ${name}`} onClose={onClose}>
      <div className="cf-m-sheet"><TouchButton variant="primary" icon="camera" block>Take a photo</TouchButton><TouchButton icon="image" block>Choose files of the project</TouchButton><TouchButton icon="folder-plus" block>New folder</TouchButton></div>
    </BottomSheet>
  );
}

/** A prop's page on the phone. `sheet`: the folder a photo is being added to. */
export const phone = ({ sheet: sheet0, folded, readOnly }: { sheet?: string; folded?: string[]; readOnly?: boolean } = {}) => function PropPage() {
  const [sheet, setSheet] = useState<string | null | undefined>(sheet0);
  return (
    <Screen header={<ScreenHeader title={LANTERN.name} subtitle="Prop" onBack={() => {}} actions={readOnly ? undefined : <HeaderAction icon="edit" label="Edit" />} />} footer={<BottomTabs value="files" tabs={TABS} />}>
      <img className="cf-m-hero" src={pic(38)} alt="" />
      <Facts />
      <Content folded={folded} onAdd={setSheet} readOnly={readOnly} />
      {sheet !== undefined && <Sheet into={sheet} onClose={() => setSheet(undefined)} />}
    </Screen>
  );
};
/** The tablet: the prop at the left, its content beside it, the tabs at the side. */
export function Tablet() {
  const [sheet, setSheet] = useState<string | null | undefined>(undefined);
  return (
    <div className="cf-m-tablet">
      <BottomTabs value="files" tabs={TABS} side />
      <Screen className="cf-m-tablet__file" header={<ScreenHeader title={LANTERN.name} subtitle={`Prop · ${PROJECT}`} onBack={() => {}} actions={<HeaderAction icon="edit" label="Edit" />} />}><img className="cf-m-hero" src={pic(38)} alt="" /><Facts /></Screen>
      <Screen><Content onAdd={setSheet} />{sheet !== undefined && <Sheet into={sheet} onClose={() => setSheet(undefined)} />}</Screen>
    </div>
  );
}
