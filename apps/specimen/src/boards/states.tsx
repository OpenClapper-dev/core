// Hover and focus audit (#537): every design-system card drawn with a state forced on all of it (hover, keyboard
// focus, pressed), Light beside Dark, with the contrast of each text and each focus ring measured and what falls short
// marked. Then the state rules of the Studio's own CSS, and the phone's pressed states from its palette.
// Removed once the fixes are in.
import "./states.css";
import type { ComponentType } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { TOKENS } from "@openclapper/design/tokens";
import { CARDS } from "../registry";
import { defineBoard, type FrameDef } from "../board";

type State = "rest" | "hover" | "focus" | "active";
const STATES: [State, string][] = [["rest", "At rest"], ["hover", "Hover"], ["focus", "Keyboard focus"], ["active", "Pressed"]];

// ---------- Colour maths ----------
type RGBA = [number, number, number, number];
const parse = (s: string): RGBA => {
  const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0];
  const p = m[1].split(/[,/\s]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]];
};
const over = (top: RGBA, under: RGBA): RGBA => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
const lum = ([r, g, b]: RGBA) => { const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a: RGBA, b: RGBA) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (h: string): RGBA => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]; };

/** What lies behind an element: its own and its ancestors' backgrounds laid over each other, up to an opaque one. */
function ground(el: Element | null): RGBA {
  const layers: RGBA[] = [];
  for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
  let out: RGBA = [255, 255, 255, 1];
  for (const l of layers.reverse()) out = over(l, out);
  return out;
}

// ---------- Forcing a state ----------
const PSEUDO: [RegExp, string][] = [[/:hover/g, ".sx-hover"], [/:focus-visible/g, ".sx-focus"], [/:focus-within/g, ".sx-focus"], [/:focus(?![-\w])/g, ".sx-focus"], [/:active/g, ".sx-active"]];
let forced = false;
/** Copies every rule that names :hover, :focus or :active to one that names a class instead, once per page, so a state can be put on any element. */
function forceRules() {
  if (forced) return; forced = true;
  const out: string[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSStyleRule) { if (/:(hover|focus|active)/.test(r.selectorText)) { let s = r.selectorText; for (const [re, to] of PSEUDO) s = s.replace(re, to); out.push(`${s}{${r.style.cssText}}`); } }
      else if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* a sheet of another origin: none here */ } }
  const style = document.createElement("style"); style.dataset.sx = "1"; style.textContent = out.join("\n"); document.head.append(style);
}

interface Flag { theme: string; what: string; ratio: number; need: number; who: string }
const OFF = "[disabled], :disabled, [aria-disabled='true'], .is-disabled, [inert]";
const FOCUSABLE = "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1']), [role='button'], [role='tab'], [role='switch'], [role='checkbox'], [role='slider']";
const name = (el: Element) => `${el.tagName.toLowerCase()}${[...el.classList].filter((c) => !c.startsWith("sx-")).slice(0, 2).map((c) => `.${c}`).join("")} "${(el.textContent ?? "").trim().slice(0, 24) || el.getAttribute("aria-label") || ""}"`;

/** A focus ring on the thing or on the wrapper that draws it for the thing (a field's box around its input). */
function ringOf(el: Element): RGBA | null {
  let e: Element | null = el;
  for (let i = 0; e && i < 3; i++, e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) return parse(cs.outlineColor);
    if (cs.boxShadow !== "none") return parse(cs.boxShadow);
  }
  return null;
}
/** What a state can change on a control, read before and after it is forced. */
const LOOK = ["color", "borderTopColor", "boxShadow", "outlineStyle", "outlineColor", "textDecorationLine", "opacity", "transform", "filter"] as const;
type Look = { ground: RGBA; rest: string };
const lookOf = (el: Element): Look => { const cs = getComputedStyle(el); return { ground: ground(el), rest: LOOK.map((k) => cs[k]).join("|") }; };

/**
 * Measures every text against what lies behind it; in the focus state every focusable thing's ring against what
 * surrounds it; and for hover and pressed, whether a control changed at all against how it looked at rest.
 */
function measure(root: HTMLElement, state: State, before: Map<Element, Look>): { flags: Flag[]; soft: Flag[] } {
  const flags: Flag[] = [], soft: Flag[] = [];
  root.querySelectorAll(".sx-flag, .sx-soft").forEach((e) => e.classList.remove("sx-flag", "sx-soft"));
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.closest(OFF) || el.closest("svg")) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 1) continue;
    const theme = el.closest("[data-theme]")?.getAttribute("data-theme") ?? "light";
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) {
      const bg = ground(el), fg = over(parse(cs.color), bg), r = ratio(fg, bg), px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
      if (r < (big ? 3 : 4.5) - 0.01) { flags.push({ theme, what: "text", ratio: r, need: big ? 3 : 4.5, who: name(el) }); el.classList.add("sx-flag"); }
    }
    if (!el.matches(FOCUSABLE)) continue;
    if (state === "focus") {
      const around = ground(el.parentElement), ring = ringOf(el);
      if (!ring) { flags.push({ theme, what: "no ring", ratio: 0, need: 3, who: name(el) }); el.classList.add("sx-flag"); }
      else { const r = ratio(over(ring, around), around); if (r < 3 - 0.01) { flags.push({ theme, what: "ring", ratio: r, need: 3, who: name(el) }); el.classList.add("sx-flag"); } }
    }
    const was = before.get(el);
    // The cards already hold a few samples frozen in a state (is-hover, is-pressed): they cannot change again.
    if ((state === "hover" || state === "active") && was && !el.matches(".is-hover, .is-pressed, .is-focus")) {
      const now = lookOf(el), step = ratio(now.ground, was.ground);
      if (now.rest === was.rest && step < 1.005) { soft.push({ theme, what: "no change", ratio: 0, need: 0, who: name(el) }); el.classList.add("sx-soft"); }
      else if (now.rest === was.rest && step < 1.1) { soft.push({ theme, what: "only the ground changes, by", ratio: step, need: 1.1, who: name(el) }); el.classList.add("sx-soft"); }
    }
  }
  return { flags, soft };
}

function Forced({ Card, state }: { Card: ComponentType; state: State }) {
  const box = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<{ flags: Flag[]; soft: Flag[] } | null>(null);
  useLayoutEffect(() => { forceRules(); }, []);
  useEffect(() => {
    const el = box.current!;
    // How every control looks at rest, read before the state goes on.
    const before = new Map<Element, Look>();
    for (const x of el.querySelectorAll(FOCUSABLE)) before.set(x, lookOf(x));
    const apply = () => { if (state !== "rest") for (const x of el.querySelectorAll("*")) x.classList.add(`sx-${state}`); };
    apply();
    const mo = new MutationObserver(apply); mo.observe(el, { childList: true, subtree: true });
    // After transitions settled: a colour in the middle of one would be measured wrong.
    const t = setTimeout(() => setFound(measure(el, state, before)), 800);
    return () => { mo.disconnect(); clearTimeout(t); };
  }, [state]);
  const line = (f: Flag, i: number) => <li key={i}><b>{f.theme === "dark" ? "Set" : "Sun"}</b> · {f.what}{f.ratio ? ` ${f.ratio.toFixed(2)}:1${f.need >= 3 ? `, needs ${f.need}:1` : ""}` : ""} · <code>{f.who}</code></li>;
  return (
    <div className="sx-frame">
      <div className={`sx-sum${found?.flags.length ? " is-bad" : ""}`}>{found === null ? "Measuring…" : `${found.flags.length || "Nothing"} below the minimum${found.soft.length ? ` · ${found.soft.length} barely change` : ""}`}</div>
      <div ref={box} className="sx-card"><Card /></div>
      {!!found?.flags.length && <><h5 className="sx-h">Below the minimum (red)</h5><ol className="sx-list">{found.flags.map(line)}</ol></>}
      {!!found?.soft.length && <><h5 className="sx-h">Barely change in this state (amber): to look at</h5><ol className="sx-list">{found.soft.map(line)}</ol></>}
    </div>
  );
}

// ---------- The Studio's own CSS ----------
const SHEETS = import.meta.glob("../../../studio/src/**/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
interface AppRule { file: string; selector: string; decl: [string, string][] }
const COLOURED = ["color", "background-color", "background", "border-color", "outline-color", "outline", "box-shadow", "fill", "stroke", "opacity", "filter"];
function appRules(): AppRule[] {
  const out: AppRule[] = [];
  for (const [path, text] of Object.entries(SHEETS)) {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(text);
    const walk = (rules: CSSRuleList) => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule) { if (/:(hover|focus|active)/.test(r.selectorText)) out.push({ file: path.split("/studio/src/")[1], selector: r.selectorText, decl: [...r.style].map((p) => [p, r.style.getPropertyValue(p)] as [string, string]).filter(([p]) => COLOURED.includes(p) || p.startsWith("border") || p.startsWith("outline")) }); }
        else if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules);
      }
    };
    walk(sheet.cssRules);
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}
/** A declared colour as each theme resolves it. */
function Swatch({ prop, value }: { prop: string; value: string }) {
  const refs = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const colourish = /color|background|fill|stroke/.test(prop) && !/^(none|transparent|inherit|currentcolor)$/i.test(value);
  return <span className="sx-decl"><code>{prop}: {value}</code>{colourish && (["light", "dark"] as const).map((t, i) => <span key={t} data-theme={t} className="sx-sw"><span ref={refs[i]} style={{ background: value }} /></span>)}</span>;
}
function AppCss() {
  const rules = appRules();
  const files = [...new Set(rules.map((r) => r.file))];
  return (
    <div className="sx-app">
      <p>{rules.length} rules in {files.length} files of the Studio restyle hover, focus or pressed themselves. They cannot be drawn here without the apps' data, so they are listed with what they set; the two squares are the colour in Sun and in Set. <strong>A rule that only sets a colour on hover with no background, or the other way round, is the usual place a contrast problem hides.</strong></p>
      {files.map((f) => (
        <section key={f}>
          <h4>{f} · {rules.filter((r) => r.file === f).length}</h4>
          <table><tbody>{rules.filter((r) => r.file === f).map((r, i) => <tr key={i}><td><code>{r.selector}</code></td><td>{r.decl.length ? r.decl.map(([p, v]) => <Swatch key={p} prop={p} value={v} />) : <em>no colour: layout or cursor only</em>}</td></tr>)}</tbody></table>
        </section>
      ))}
    </div>
  );
}

// ---------- The phone's pressed states, from its palette (apps/mobile/src/ui/theme.tsx) ----------
type Tok = keyof typeof TOKENS.light;
/** Where · the text's token · the ground at rest · the ground while pressed. */
const PHONE: [string, Tok, Tok, Tok][] = [
  ["Button, primary", "textOnAccent", "accent", "accentPressed"],
  ["Button, approve", "textInverse", "success", "success"],
  ["Button, danger (solid)", "textInverse", "danger", "danger"],
  ["Button, danger (outline)", "danger", "surface", "dangerTint"],
  ["Button, outline · icon button · list row · field row · switch row · segment · shot list entry", "text", "surface", "surfacePressed"],
  ["Button, archive", "text", "surfaceHover", "surfacePressed"],
  ["Hardware: a device's row", "text", "surface", "borderDivider"],
  ["Secondary text on a pressed row", "textSecondary", "surface", "surfacePressed"],
];
function Phone() {
  return (
    <div className="sx-app">
      <p>The phone has no hover and no focus ring; a press changes the ground. Computed from the palette the app derives from the shared tokens. Also pressed, without a colour: the camera's shutter (shrinks), camera controls, the shot list's tick (fades to 70 %).</p>
      <table>
        <thead><tr><th>Where</th><th>Sun: rest → pressed</th><th>Set: rest → pressed</th><th>Seen as pressed?</th></tr></thead>
        <tbody>{PHONE.map(([where, fg, rest, press]) => {
          const cell = (t: "light" | "dark") => { const T = TOKENS[t] as unknown as Record<Tok, string>, a = ratio(hex(T[fg]), hex(T[rest])), b = ratio(hex(T[fg]), hex(T[press])); return <td><span className="sx-chip" style={{ color: T[fg], background: T[rest] }}>Aa</span> → <span className="sx-chip" style={{ color: T[fg], background: T[press] }}>Aa</span> <span className={b < 4.5 ? "sx-bad" : ""}>{a.toFixed(1)} → {b.toFixed(1)}:1</span></td>; };
          const step = (t: "light" | "dark") => { const T = TOKENS[t] as unknown as Record<Tok, string>; return ratio(hex(T[rest]), hex(T[press])); };
          const same = rest === press, faint = !same && Math.min(step("light"), step("dark")) < 1.15;
          return <tr key={where}><td>{where}</td>{cell("light")}{cell("dark")}<td className={same || faint ? "sx-bad" : ""}>{same ? "No: the same colour; only a 1 px shift" : `${faint ? "Barely" : "Yes"}: ground changes by ${step("light").toFixed(2)} (Sun), ${step("dark").toFixed(2)} (Set)`}</td></tr>;
        })}</tbody>
      </table>
    </div>
  );
}

// ---------- The board ----------
const GROUPS = ["actions", "forms", "core", "data", "navigation", "layout", "layouts", "window-frame", "overlays", "os", "feedback", "drag", "phone"];
const SIZE = { w: 1100, h: 820 };
const rows = GROUPS.map((id) => CARDS.find((c) => c.id === id)).filter((c): c is (typeof CARDS)[number] => !!c).map((c) => ({
  heading: c.name,
  frames: STATES.map(([s, label]): FrameDef => ({ id: `${c.id}-${s}`, title: `${c.name} · ${label}`, size: SIZE, Component: () => <Forced Card={c.Component} state={s} /> })),
}));

export default defineBoard({
  name: "Hover and focus audit",
  issue: 537,
  rows: [
    {
      heading: "Hover, focus and pressed, in Sun and Set",
      note: <>
        <p>Each row is one card of the design system, four times: at rest, with <strong>hover</strong> forced onto everything in it, with <strong>keyboard focus</strong> forced, and <strong>pressed</strong>. Inside a frame, Sun is on the left and Set on the right, as on the cards.</p>
        <p><strong>Measured:</strong> every text against what lies behind it (4.5:1, or 3:1 for large text), and in the focus frames every focusable thing's ring against what surrounds it (3:1; "no ring" when it has neither an outline nor a shadow). What falls short gets a dashed red outline and is listed under the card. In the hover and pressed frames, a control that looks the same as at rest, or whose ground changes by less than 1.1:1 and nothing else, gets a dotted amber outline: not wrong by a rule, but to look at. Disabled things are left out. Not measured: icons, and edges of controls at rest.</p>
        <p>Forcing a state onto everything at once is harsher than real use (a row and the button in it are both "hovered"), so look at a flag before trusting it; and look for what the measurement cannot see: a hover that changes nothing, or changes too little to notice.</p>
      </>,
    },
    ...rows,
    {
      heading: "The Studio's own CSS",
      frames: [{ id: "app-css", title: "State rules outside the design system", size: { w: 1100, h: 1400 }, Component: AppCss }],
    },
    {
      heading: "The phone",
      frames: [{ id: "phone", title: "Pressed states, from the palette", size: { w: 1100, h: 520 }, Component: Phone }],
    },
  ],
});
