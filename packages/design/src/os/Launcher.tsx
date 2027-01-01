import { matchesSearch } from "@openclapper/model";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { IconName } from "../core/glyphs";
import { Highlight } from "../core/Highlight";
import { SearchInput } from "../forms/SearchInput";
import { cx } from "../util";
import { AppIcon } from "./AppIcon";
import { PlaceMark } from "./PlaceMark";

/** The app grid opened from the taskbar, with a search field and a section for extensions. */
export interface LauncherProps extends JSX.HTMLAttributes<HTMLDivElement> {
  apps: { id: string; label: string; glyph: IconName; color?: number }[];
  extensions?: { id: string; label: string; glyph: IconName; color?: number; enabled?: boolean }[];
  /** A last group of apps that come from another place, each with that place's mark on its icon ("From your Home"). */
  from?: { label: string; mark: IconName; apps: LauncherProps["apps"] };
  onOpen?: (id: string) => void;
  /** Right-click on an app (pin it to the taskbar). */
  onMenu?: (id: string, e: JSX.TargetedMouseEvent<HTMLButtonElement>) => void;
}

type LauncherApp = LauncherProps["apps"][number] & { enabled?: boolean };

export function Launcher({ apps = [], extensions = [], from, onOpen, onMenu, className, style, ...rest }: LauncherProps) {
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector("input")?.focus(); }, []);
  const match = (a: LauncherApp) => matchesSearch(q, [a.label]);
  const tile = (a: LauncherApp, mark?: IconName) => (
    <button key={a.id} type="button" className={cx("oc-launcher__app", a.enabled === false && "is-off")} onClick={() => onOpen && onOpen(a.id)} onContextMenu={onMenu && ((e) => { e.preventDefault(); onMenu(a.id, e); })}>
      <span className="oc-launcher__art"><AppIcon kind="app" glyph={a.glyph} color={a.color} size={32} off={a.enabled === false} />{mark && <PlaceMark icon={mark} className="oc-launcher__mark" />}</span>
      <span><Highlight text={a.label} query={q} /></span>
      {a.enabled === false && <span className="oc-launcher__off">Off</span>}
    </button>
  );
  const ext = extensions.filter(match), there = from?.apps.filter(match) ?? [];
  return (
    <div ref={box} role="dialog" aria-label="Launcher" className={cx("oc-launcher", className)} style={style} {...rest}>
      <SearchInput value={q} onChange={setQ} placeholder="Search apps" />
      <div className="oc-launcher__heading">Apps</div>
      <div className="oc-launcher__grid">{apps.filter(match).map((a) => tile(a))}</div>
      {ext.length > 0 && <div className="oc-launcher__heading">Extensions</div>}
      {ext.length > 0 && <div className="oc-launcher__grid">{ext.map((a) => tile(a))}</div>}
      {from && there.length > 0 && <div className="oc-launcher__heading"><PlaceMark icon={from.mark} />{from.label}</div>}
      {from && there.length > 0 && <div className="oc-launcher__grid">{there.map((a) => tile(a, from.mark))}</div>}
    </div>
  );
}
