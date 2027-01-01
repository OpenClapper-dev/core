// The Optics presets app (docs/features/optics.md, docs/rewrite/02-optics.md): the presets of the place one is in, a
// new one with the create flow, and what may change on one: the name, more lenses, archiving. What
// shapes the picture never changes; Duplicate opens the create flow with a preset's values.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BAR_GAP, RENAME, type CommandMenu, Badge, Button, EmptyState, FormField, Icon, NumberInput, SidebarNav, Switch, Table, cx } from "@openclapper/design";
import { figureText, opticsView, ratioText, sizeText } from "@openclapper/fov-math";
import { focalsOf, type PresetBody } from "@openclapper/model";
import { appSlate } from "./registry";
import { copyOutEntry } from "../CopyToProject";
import { fileSlate } from "../fileKinds";
import { isHome } from "../place";
import { bin, byId, copyNameOf, rename, rootOf, saveBody, useRoot } from "../files";
import { confirm, toast, toastError } from "../hosts";
import { presetsIn, usedFocals, type Preset } from "../optics";
import { Frame, useRowMenu } from "../Frame";
import { useNaming } from "../naming";
import { usePanels } from "../panels";
import { useAppView } from "../prefs";
import { usePending } from "../saving";
import { draftOf, PresetFlow } from "../PresetFlow";
import type { AppProps } from "./registry";
import { placeRoot } from "../place";

const lensText = (b: PresetBody) => (b.lenses.kind === "primes" ? `${[...b.lenses.primes].sort((x, y) => x - y).join(", ")} mm` : `${b.lenses.from}–${b.lenses.to} mm zoom`);
const formatText = (b: PresetBody) => `${b.formatName ?? "Own format"} · ${sizeText(b.format)}${b.multiplier !== 1 ? ` · ×${figureText(b.multiplier)}` : ""}${b.squeeze !== 1 ? ` · ${figureText(b.squeeze)}× anamorphic` : ""}${b.delivery ? ` · delivers ${ratioText(b.delivery)}` : ""}`;

export function PresetsApp({ win, projectId, setTitle }: AppProps) {
  const { files } = useRoot(placeRoot(projectId));
  const presets = presetsIn(files);
  const used = useMemo(() => usedFocals(files), [files]);
  const asked = win.resource?.type === "preset" ? win.resource.id : null;
  const [cur, setCur] = useState<string | null>(asked);
  useEffect(() => { if (asked) setCur(asked); }, [asked, win.stateSeq]);
  const [showArchived, setShowArchived] = useAppView("presets", "archived", false);
  const [flow, setFlow] = useState<{ start?: ReturnType<typeof draftOf>; title?: string } | null>(null);
  const shown = presets.filter((p) => showArchived || !p.body.archived);
  const one = presets.find((p) => p.id === cur) ?? null;
  // What the File menu is about: the open preset, in the list of all the selected one.
  const [sel, setSel] = useState<string | null>(null);
  const about = one ?? shown.find((p) => p.id === sel) ?? null;
  const open = (id: string | null) => { setCur(id); if (id) setSel(id); };
  const rows = useRowMenu(), side = useRef<HTMLDivElement>(null), table = useRef<HTMLDivElement>(null);
  const naming = useNaming(one ? side : table, useMemo(() => byId(files ?? []), [files]), () => {});
  useEffect(() => { setTitle(one ? `Optics presets · ${one.name}` : "Optics presets"); }, [one?.name]);

  const [panels, setPanels, resetPanels] = usePanels("presets", { left: { tabs: ["list"] } });
  const usedHere = about ? used.get(about.id) : undefined;
  const remove = async (p: Preset) => {
    if (!(await confirm({ title: `Delete “${p.name}”?`, message: "No frame uses it. It goes to the recycle bin.", confirmLabel: "Delete", danger: true }))) return;
    try { await bin(rootOf(p.file), [p.id]); setCur(null); } catch (e) { toastError(e); }
  };
  const archived = presets.filter((p) => p.body.archived).length;

  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "new", label: "New preset", icon: "plus", button: { text: true, primary: true }, run: () => setFlow({}) }, "-",
      { id: "open", label: "Open", icon: "external", disabled: !!one || !about, row: !one, run: () => { if (about) open(about.id); } },
      // The open preset is renamed in the title, one that is only selected in its row.
      one ? { id: RENAME, label: "Rename", icon: "edit", row: true } : { id: "row-rename", label: "Rename", icon: "edit", button: false, disabled: !about, row: true, run: () => { if (about) naming.rename(about.file); } },
      { id: "duplicate", label: "Duplicate as a new preset…", icon: "copy", disabled: !about, row: true, run: () => { if (about) setFlow({ start: draftOf(copyNameOf(about.file), about.body), title: "Duplicate as a new preset" }); } },
      copyOutEntry(about?.file),
      { id: "archive", label: about?.body.archived ? "Remove from the archive" : "Archive", icon: "archive", disabled: !about, row: true, run: () => { if (about) void saveBody(about.file, { ...about.body, archived: !about.body.archived }).catch(toastError); } }, "-",
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, disabled: !about || !!usedHere?.size, row: true, run: () => { if (about) void remove(about); } },
    ] },
    { id: "view", label: "View", entries: [
      { id: "all", label: "All presets", icon: "list", disabled: !one, run: () => setCur(null) },
      { id: "archived", label: "Archived too", checked: showArchived, button: { draw: () => <Switch checked={showArchived} onChange={setShowArchived}>Archived too</Switch> }, run: () => setShowArchived(!showArchived) },
    ] },
  ];
  return (
    <Frame app="presets" slate={one ? fileSlate(one.file) : appSlate("presets")} name={one?.name ?? "Optics presets"} onRename={one ? (to) => rename(one.file, to) : undefined} menus={menus} rows={{ ...rows, rename: () => { if (one) naming.rename(one.file); } }} bar={["archived", BAR_GAP, "new"]}
      lock={one?.body.archived ? <Badge icon="archive">Archived</Badge> : undefined}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, zoneSizes: { left: 220 }, panels: [{ id: "list", title: "Presets", icon: "lens", body: (
        <div ref={side}><SidebarNav value={cur ?? "all"} onChange={(id) => open(id === "all" ? null : id)} itemProps={(id) => (id === "all" ? undefined : { onContextMenu: (e: MouseEvent) => rows.open(e, () => open(id)) })} sections={[{ items: [{ id: "all", label: "All presets", icon: "list" }] }, ...(shown.length ? [{ label: "Presets", items: shown.map((p) => ({ id: p.id, label: p.name, icon: "lens" as const, nameEdit: one ? naming.edit(p.file) : undefined })) }] : [])]} /></div>
      ) }] }}
      status={<>{presets.length} preset{presets.length === 1 ? "" : "s"} · {isHome(projectId) ? "yours" : "this project's"}{archived > 0 && ` · ${archived} archived`}{about && (usedHere?.size ? ` · frames use it at ${[...usedHere].sort((x, y) => x - y).join(", ")} mm` : " · no frame uses it")}</>}>
      <div className="st-scroll">
        {!presets.length && files ? (
          <EmptyState icon="lens" title="No optics presets yet" action={<Button variant="primary" icon="plus" onClick={() => setFlow({})}>New preset</Button>}>A camera with its lenses. Frames on photos use it.</EmptyState>
        ) : one ? <PresetPage key={one.id} p={one} used={usedHere ?? new Set()} />
          : (
            <div ref={table}><Table selected={about ? [about.id] : []} onSelect={([id]) => setSel(id)} onOpen={open} rowProps={(id) => ({ "data-file-id": id, onContextMenu: (e: MouseEvent) => rows.open(e, () => setSel(id)) })}
              columns={[{ key: "name", label: "Name" }, { key: "format", label: "Format" }, { key: "lenses", label: "Lenses" }, { key: "use", label: "Frames", numeric: true, width: 90 }]}
              rows={shown.map((p) => ({ id: p.id, name: <span className="st-inline">{naming.edit(p.file) ?? <strong>{p.name}</strong>}{p.body.archived && <Badge>Archived</Badge>}</span>, format: formatText(p.body), lenses: lensText(p.body), use: used.get(p.id)?.size ? `${used.get(p.id)!.size} mm in use` : "–" }))} /></div>
          )}
      </div>
      {flow && <PresetFlow projectId={projectId} files={files} start={flow.start} title={flow.title} onCreated={(id) => { open(id); toast("Preset created"); }} onClose={() => setFlow(null)} />}
    </Frame>
  );
}

/** One preset: what it is (fixed), its lenses (add; remove only what no frame uses), archive. Its name is in the title bar, the rest in File. */
function PresetPage({ p, used }: { p: Preset; used: Set<number> }) {
  const [own, setOwn] = useState<number | null>(null);
  const [b, edit] = usePending(p.body);
  const save = (change: { body: PresetBody }) => edit(() => change.body, (body) => saveBody(p.file, body as unknown as Record<string, unknown>).catch(toastError));
  const focals = focalsOf(b.lenses);
  const minUsed = used.size ? Math.min(...used) : null, maxUsed = used.size ? Math.max(...used) : null;
  const v = (f: number) => opticsView({ format: b.format, multiplier: b.multiplier, squeeze: b.squeeze, focal: f, delivery: b.delivery });
  return (
    <div className="pp">
      <FormField label="Camera" hint="Fixed. For another camera, duplicate the preset.">
        <span className="pp-fixed"><Icon name="lock" size={12} /> {formatText(b)}</span>
      </FormField>
      <FormField label="Lenses" hint={used.size ? "A focal length that frames use cannot be removed." : undefined}>
        {b.lenses.kind === "primes" ? (
          <>
            <div className="pp-primes">
              {focals.map((f) => {
                const inUse = used.has(f);
                return (
                  <span key={f} className={cx("pp-prime", inUse && "is-used")} title={inUse ? "Used by frames" : undefined}>
                    <strong>{f} mm</strong><span className="st-note">{v(f).horizontal.toFixed(0)}° · like {v(f).fullFrame.toFixed(0)} mm FF</span>
                    {inUse ? <Badge>in use</Badge> : focals.length > 1 && <Button size="sm" variant="quiet" icon="close" label={`Remove ${f} mm`} onClick={() => void save({ body: { ...b, lenses: { kind: "primes", primes: focals.filter((x) => x !== f) } } })} />}
                  </span>
                );
              })}
            </div>
            <span className="st-inline"><NumberInput size="sm" value={own} unit="mm" step={1} min={1} max={2000} placeholder="mm" onChange={(x) => setOwn(Math.round(x))} /><Button size="sm" icon="plus" disabled={!own || focals.includes(own)} onClick={() => { if (own) { void save({ body: { ...b, lenses: { kind: "primes", primes: [...focals, own] } } }); setOwn(null); } }}>Add a focal length</Button></span>
          </>
        ) : (
          <span className="st-inline">
            <NumberInput size="sm" commitOnBlur value={b.lenses.from} unit="mm" step={1} min={1} max={Math.min(minUsed ?? 2000, b.lenses.to - 1)} onChange={(x) => { const n = Math.round(x); if (b.lenses.kind === "zoom") void save({ body: { ...b, lenses: { kind: "zoom", from: n, to: b.lenses.to } } }); }} />
            <span>to</span>
            <NumberInput size="sm" commitOnBlur value={b.lenses.to} unit="mm" step={1} min={Math.max(maxUsed ?? 1, b.lenses.from + 1)} max={2000} onChange={(x) => { const n = Math.round(x); if (b.lenses.kind === "zoom") void save({ body: { ...b, lenses: { kind: "zoom", from: b.lenses.from, to: n } } }); }} />
            {used.size > 0 && <span className="st-note">Frames use {minUsed}–{maxUsed} mm</span>}
          </span>
        )}
      </FormField>
      <div className="pp-acts">
        <Button icon="archive" onClick={() => void save({ body: { ...b, archived: !b.archived } })}>{b.archived ? "Remove from the archive" : "Archive"}</Button>
      </div>
      {used.size > 0 && <p className="st-note">Archived: no longer offered; frames that use it keep working.</p>}
    </div>
  );
}
