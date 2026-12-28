// What the script names, by category (docs/features/script.md, "Elements"): how often, what it is linked to, and a way through its places.
import { useRef, useState } from "preact/hooks";
import { AppIcon, Button, cx, EmptyState, Highlight, Icon, SearchInput } from "@openclapper/design";
import { matchesSearch, NAME_LABELS, NAME_TYPES, type Mention, type Name } from "@openclapper/model";
import type { FileRec } from "../api";
import { count } from "../count";
import { fileSlate, hasWindow, kindOf } from "../fileKinds";
import { openFile, showInFiles } from "../fileOps";
import { contextMenu } from "../hosts";
import { labelOf } from "../props";
import type { Links } from "./links";

/** Names that are one file are one line: two words for it, or a tag linked by hand beside its name. */
interface Line { key: string; n: Name; file: FileRec | null; at: Name["at"]; also: string[]; lines: number }
export function Elements({ links, onGo, onTag }: { links: Links; onGo: (at: Name["at"][number]) => void; /** Tags the places the action names a character at; none: the script is read only. */ onTag?: (at: Mention[]) => void }) {
  const [q, setQ] = useState(""), [shut, setShut] = useState<ReadonlySet<string>>(new Set()), [on, setOn] = useState<{ key: string; n: number } | null>(null), box = useRef<HTMLDivElement>(null);
  const lines = new Map<string, Line>();
  for (const n of links.names) {
    const file = links.fileOf(n.type, n.name, n.file), key = file?.id ?? n.key, had = lines.get(key);
    if (had) { had.at = [...had.at, ...n.at]; had.lines += n.lines; if (n.name !== had.n.name) had.also.push(n.name); }
    else lines.set(key, { key, n, file, at: n.at, also: [], lines: n.lines });
  }
  const groups = NAME_TYPES.map((t) => ({ t, list: [...lines.values()].filter((l) => l.n.type === t && matchesSearch(q, [l.n.name, ...l.also, l.file ? labelOf(l.file) : ""])) })).filter((g) => g.list.length);
  // Each click goes to the next of its places.
  const go = (l: Line, d = 1) => { const n = on?.key === l.key ? (on.n + d + l.at.length) % l.at.length : 0; setOn({ key: l.key, n }); onGo([...l.at].sort((a, b) => a.i - b.i || a.from - b.from)[n]); };
  if (!links.names.length) return <EmptyState icon="tag" title="Nothing named yet">Sets come from the headings, characters from the cues. Select words in the text to tag a prop, a vehicle or an extra.</EmptyState>;
  return (
    <div ref={box} className="sc-elements">
      <SearchInput size="sm" value={q} placeholder="Search" onChange={setQ} />
      {!groups.length && <p className="st-note sc-none">No match</p>}
      {groups.map(({ t, list }) => (
        <section key={t} className={`sc-cat--${t}`}>
          <button type="button" className="sc-elements__head" aria-expanded={!shut.has(t)} onClick={() => setShut((s) => { const to = new Set(s); if (!to.delete(t)) to.add(t); return to; })}><Icon name={shut.has(t) ? "chevron-right" : "chevron-down"} size={12} /><Icon name={kindOf(t).glyph} /><span>{NAME_LABELS[t][1]}</span><small className="oc-num">{list.length}</small></button>
          {!shut.has(t) && <ul>{list.map((l) => {
            const mentions = t === "character" ? links.mentions.filter((m) => { const f = links.fileOf("character", m.key.slice("character:".length)); return (f?.id ?? m.key) === l.key; }) : [];
            const label = l.file ? labelOf(l.file) : l.n.name, other = [l.n.name, ...l.also].filter((x) => x.toLowerCase() !== label.toLowerCase());
            return (
              <li key={l.key} className={cx("sc-element", on?.key === l.key && "is-current")} tabIndex={0} role="button" title={l.lines ? `${count(l.at.length, "place")}, ${count(l.lines, "cue")}` : count(l.at.length, "place")} onClick={() => go(l)}
                onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(l, e.shiftKey ? -1 : 1); } }}
                onContextMenu={(e) => l.file && contextMenu(e, [hasWindow(l.file.type) && { id: "open", label: "Open", icon: "external", run: () => openFile(l.file!, links.map) }, { id: "files", label: "Show in Files", icon: "folder-open", run: () => showInFiles(l.file!, links.map) }])}>
                {l.file ? <AppIcon {...fileSlate(l.file)} size={20} /> : <span className="sc-element__none" title="No file yet"><Icon name={kindOf(t).glyph} size={12} /></span>}
                <span className="sc-element__name"><Highlight text={label} query={q} />{other.length > 0 && <small><Highlight text={other.join(", ")} query={q} /></small>}</span>
                <small className="oc-num">{on?.key === l.key ? `${on.n + 1} / ${l.at.length}` : l.at.length}</small>
                {onTag && mentions.length > 0 && <Button size="sm" variant="quiet" icon="tag" title={`Tag ${label} in the action, ${count(mentions.length, "place")}`} aria-label={`Tag ${label} in the action, ${count(mentions.length, "place")}`} onClick={(e) => { e.stopPropagation(); onTag(mentions); }}>{mentions.length}</Button>}
                {l.file && <Button size="sm" variant="quiet" icon="folder-open" label={`Show ${label} in Files`} onClick={(e) => { e.stopPropagation(); showInFiles(l.file!, links.map); }} />}
              </li>
            );
          })}</ul>}
        </section>
      ))}
    </div>
  );
}
