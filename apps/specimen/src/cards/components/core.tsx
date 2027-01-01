// Port of components/core/core.card.html.
import { AppIcon, Avatar, Badge, Divider, FileCard, Highlight, Icon, Kbd, List, ListRow } from "@openclapper/design";
import { L, Pair } from "../../kit";

const FOUND = ["Side entrance, wide", "Über der Straße", "Riverside mill"];

/** What a search found, as the lists show it: a row, a chosen row, a hit in a property value (secondary text), a card. */
function Found({ look, title }: { look: "accent" | "amber"; title: string }) {
  const q = "side uber str";
  return (
    <div data-match={look}>
      <L>{title}</L>
      <List>
        {FOUND.map((name, i) => <ListRow key={name} selected={i === 1} leading={<AppIcon kind="file" glyph="film-frame" color={1} size={20} />}><Highlight text={name} query={q} /></ListRow>)}
        <ListRow leading={<AppIcon kind="file" glyph="film-frame" color={1} size={20} />}>Stairs, up <span style={{ color: "var(--text-secondary)" }}>· Set: <Highlight text="Side wing" query={q} /></span></ListRow>
      </List>
      <div className="r" style={{ marginTop: 6 }}>
        <FileCard style={{ width: 130 }} name={FOUND[0]} query={q} meta="Shot" art={<AppIcon kind="file" glyph="film-frame" color={1} size={40} />} />
        <FileCard style={{ width: 130 }} selected name={FOUND[1]} query={q} meta="Shot" art={<AppIcon kind="file" glyph="film-frame" color={1} size={40} />} />
      </div>
    </div>
  );
}

function Demo() {
  return (
    <div>
      <L>badge · tone always with an icon</L>
      <div className="r"><Badge>Draft</Badge><Badge tone="accent" icon="info">New</Badge><Badge tone="success" icon="check">Approved</Badge><Badge tone="warning" icon="warning">Unreviewed</Badge><Badge tone="danger" icon="error">Failed</Badge><Badge count>12</Badge></div>
      <L>keyboard hint · avatar</L>
      <div className="r"><Kbd keys="Ctrl + K" /><Kbd keys="Shift + Del" /><Kbd keys="F2" /><Avatar name="Ada Okafor" size="sm" /><Avatar name="Ada Okafor" /><Avatar name="Jon Park" size="lg" /></div>
      <L>icon 12, 16, 20 · divider</L>
      <div className="r"><Icon name="camera" size={12} /><Icon name="camera" /><Icon name="camera" size={20} /><Divider orientation="vertical" /><Icon name="folder" /><Icon name="pin" /><Icon name="clock" /></div>
      <Divider />
      <Found look="accent" title={'highlight · what a search found ("side uber str") · accent, the default'} />
      <Found look="amber" title="highlight · amber (Settings, Appearance)" />
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
