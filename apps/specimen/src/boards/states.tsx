// Hover and focus audit (#537): every design-system card drawn with a state forced on all of it (hover, keyboard
// focus, pressed), Light beside Dark, with the contrast of each text and each focus ring measured and what falls short
// marked. Then the state rules of the Studio's own CSS, and the phone's pressed states from its palette.
// Removed once the fixes are in.
import "./states.css";
import type { ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { TOKENS } from "@openclapper/design/tokens";
import { CARDS } from "../registry";
import { defineBoard, type FrameDef } from "../board";

type State = "rest" | "hover" | "focus" | "active";
const STATES: [State, string][] = [["rest", "At rest"], ["hover", "Hover"], ["focus", "Keyboard focus"], ["active", "Pressed"]];

// ---------- Colour maths ----------
type RGBA = [number, number, number, number];
const parse = (s: string): RGBA => {
  const m = s.match(/(rgba?|color)\((?:srgb )?([^)]+)\)/); if (!m) return [0, 0, 0, 0];
  // color-mix() comes out as color(srgb r g b / a), its channels from 0 to 1.
  const p = m[2].split(/[,/\s]+/).filter(Boolean).map(Number), k = m[1] === "color" ? 255 : 1;
  return [p[0] * k, p[1] * k, p[2] * k, p[3] === undefined ? 1 : p[3]];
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
const PSEUDO: [RegExp, string][] = [[/:hover/g, ".sx-hover"], [/:focus-visible/g, ".sx-focus"], [/:focus-within/g, ".sx-within"], [/:focus(?![-\w])/g, ".sx-focus"], [/:active/g, ".sx-active"]];
const copied = new WeakSet<CSSStyleSheet>();
/**
 * Copies every rule that names :hover, :focus or :active to one that names a class instead, so a state can be put on
 * any element. Each copy goes right behind its original: at the end of the page it would win over a later rule of the
 * same weight (a selected row's ground) that in truth wins over it.
 */
function forceRules() {
  const walk = (host: CSSStyleSheet | CSSGroupingRule) => {
    for (let i = host.cssRules.length - 1; i >= 0; i--) {
      const r = host.cssRules[i];
      if (r instanceof CSSStyleRule) { if (/:(hover|focus|active)/.test(r.selectorText)) { let s = r.selectorText; for (const [re, to] of PSEUDO) s = s.replace(re, to); try { host.insertRule(`${s}{${r.style.cssText}}`, i + 1); } catch { /* a scrollbar takes no class */ } } }
      else if ("cssRules" in r) walk(r as CSSGroupingRule);
    }
  };
  for (const sheet of document.styleSheets) if (!copied.has(sheet)) { copied.add(sheet); walk(sheet); }
}

interface Flag { theme: string; what: string; ratio: number; need: number; who: string }
const OFF = "[disabled], :disabled, [aria-disabled='true'], .is-disabled, [inert]";
const FOCUSABLE = "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1']), [role='button'], [role='tab'], [role='switch'], [role='checkbox'], [role='slider']";
/** Also hovered and pressed, but not themselves in the tab order. */
const ROWS = ".oc-row, .oc-option, .oc-table tbody tr:not(.oc-table__group-head)";
const TYPED = "input:not([type='checkbox']):not([type='radio']), textarea, [role='slider']";
/** Already chosen, one of several: choosing it again does nothing, so it need not answer the pointer. */
const CHOSEN = "[role='radio'][aria-checked='true'], [role='tab'][aria-selected='true'], [aria-current]";
const name = (el: Element) => `${el.tagName.toLowerCase()}${[...el.classList].filter((c) => !c.startsWith("sx-")).slice(0, 2).map((c) => `.${c}`).join("")} "${(el.textContent ?? "").trim().slice(0, 24) || el.getAttribute("aria-label") || ""}"`;

/** What a state can change on a part of a control besides its ground. */
const LOOK = ["color", "borderTopColor", "borderTopWidth", "borderBottomColor", "boxShadow", "outlineStyle", "outlineColor", "outlineWidth", "textDecorationLine", "textDecorationThickness", "opacity", "transform", "translate", "scale", "filter", "width", "height"] as const;
interface Part { el: Element; bg: string; look: string; shadow: string; outline: string; under: RGBA }
const outlineOf = (cs: CSSStyleDeclaration) => (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 ? `${cs.outlineColor}|${cs.outlineOffset}` : "");
const partOf = (el: Element, cs: CSSStyleDeclaration, under: Element | null): Part => ({ el, bg: cs.backgroundColor, look: LOOK.map((k) => cs[k]).join("|"), shadow: cs.boxShadow, outline: outlineOf(cs), under: ground(under) });

/** The thing that shows a control's state: the field's box around its input, the label around a checkbox, else itself. */
const shown = (el: Element) => (el.matches("input, textarea, select") && el.closest("label, .oc-input, .oc-palette__input")) || el;

/** A slider's thumb cannot be asked for its style: a probe takes on every rule that names it. */
function thumbOf(el: Element): Part {
  let css = "";
  const walk = (rules: CSSRuleList) => { for (const r of rules) { if (r instanceof CSSStyleRule) { for (const s of r.selectorText.split(/,(?![^(]*\))/)) if (s.includes("::-webkit-slider-thumb") && el.matches(s.replace("::-webkit-slider-thumb", ""))) css += r.style.cssText; } else if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules); } };
  for (const sheet of document.styleSheets) walk(sheet.cssRules);
  const probe = document.createElement("i"); probe.style.cssText = css; el.parentElement!.append(probe);
  const p = partOf(el, pick(getComputedStyle(probe)), el.parentElement); probe.remove();
  return p;
}
const pick = (cs: CSSStyleDeclaration) => Object.fromEntries([...LOOK, "backgroundColor", "outlineOffset"].map((k) => [k, cs[k as "color"]])) as unknown as CSSStyleDeclaration;

/** Every part of a control that may carry its state, its ::before and ::after too, without the controls inside it. */
function partsOf(el: Element): Part[] {
  const root = shown(el), out: Part[] = [];
  for (const e of [root, ...root.querySelectorAll("*")]) {
    const f = e.closest(FOCUSABLE); if (f && f !== el && f !== root && root.contains(f)) continue;
    out.push(partOf(e, getComputedStyle(e), e.parentElement));
    for (const pseudo of ["::before", "::after"]) { const cs = getComputedStyle(e, pseudo); if (cs.content !== "none" && cs.content !== "normal") out.push(partOf(e, cs, e)); }
  }
  if (el.matches("input[type='range']")) out.push(thumbOf(el));
  return out;
}
/** How far a control's look moved between two states: its biggest step of ground, and whether anything else moved. */
function moved(a: Part[], b: Part[]): { step: number; other: boolean } {
  let step = 1, other = a.length !== b.length;
  b.forEach((p, i) => { const q = a[i]; if (!q) return; if (p.look !== q.look) other = true; if (p.bg !== q.bg) step = Math.max(step, ratio(over(parse(p.bg), p.under), over(parse(q.bg), p.under))); });
  return { step, other };
}
/** The best contrast any ring reaches that the focus put on: what lies outside of it, or inside for one drawn inwards. */
function ringOf(a: Part[], b: Part[]): { best: number; melts: boolean } | null {
  let best = 0, melts = false;
  b.forEach((p, i) => {
    const q = a[i], own = over(parse(p.bg), p.under); if (!q) return;
    if (p.outline && p.outline !== q.outline) { const [c, off] = p.outline.split("|"), g = parseFloat(off) < 0 ? own : p.under; best = Math.max(best, ratio(over(parse(c), g), g)); }
    if (p.shadow === q.shadow) return;
    const layers = [...p.shadow.matchAll(/((?:rgba?|color)\([^)]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px( inset)?/g)].filter((m) => Number(m[4]) === 0);
    layers.forEach((m, j) => { const g = m[6] ? own : p.under, c = over(parse(m[1]), g); best = Math.max(best, ratio(c, g)); if (j === 0 && !m[6] && !p.outline && parse(p.bg)[3] === 1 && ratio(c, own) < 1.5 && ratio(own, p.under) > 2) melts = true; });
  });
  return best ? { best, melts } : null;
}

/**
 * Puts the state on one control at a time, as a pointer or the Tab key would (a hover and a press also hold for all
 * that contains the control, and what is pressed is hovered too), and measures it against how it looked without.
 */
function measure(box: HTMLElement, state: State): { flags: Flag[]; soft: Flag[]; marks: [Element, string][] } {
  const flags: Flag[] = [], soft: Flag[] = [], marks: [Element, string][] = [];
  const themeOf = (el: Element) => el.closest("[data-theme]")?.getAttribute("data-theme") ?? "light";
  const flag = (el: Element, what: string, r: number, need: number) => { if (marks.some(([e, c]) => e === el && c === "sx-flag")) return; flags.push({ theme: themeOf(el), what, ratio: r, need, who: name(el) }); marks.push([el, "sx-flag"]); };
  const hint = (el: Element, what: string, r = 0) => { soft.push({ theme: themeOf(el), what, ratio: r, need: 0, who: name(el) }); marks.push([el, "sx-soft"]); };
  const seen = (el: Element) => { const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && (el as HTMLElement).getClientRects().length > 0; };
  const texts = (root: Element) => {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (el.closest(OFF) || el.closest("svg") || !seen(el) || Number(getComputedStyle(el).opacity) < 1 || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
      const cs = getComputedStyle(el), bg = ground(el), r = ratio(over(parse(cs.color), bg), bg), px = parseFloat(cs.fontSize), need = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
      if (r < need - 0.01) flag(el, "text", r, need);
    }
  };
  if (state === "rest") { texts(box); return { flags, soft, marks }; }
  const put = (el: Element, s: string) => { el.classList.add(`sx-${s}`); for (let e = el.parentElement; e && e !== box; e = e.parentElement) e.classList.add(s === "focus" ? "sx-within" : `sx-${s}`); };
  const clear = () => box.querySelectorAll(".sx-hover, .sx-focus, .sx-within, .sx-active").forEach((e) => e.classList.remove("sx-hover", "sx-focus", "sx-within", "sx-active"));
  for (const el of box.querySelectorAll(state === "focus" ? FOCUSABLE : `${FOCUSABLE}, ${ROWS}`)) {
    if (!seen(el) || shown(el).matches(".is-hover, .is-pressed, .is-focus")) continue;
    if (el.closest(OFF)) {
      if (state === "focus" || !el.matches(OFF) || getComputedStyle(shown(el)).pointerEvents === "none" || getComputedStyle(el).pointerEvents === "none") continue;
      const a = partsOf(el); put(el, state); const m = moved(a, partsOf(el)); clear();
      if (m.other || m.step > 1.005) flag(el, "disabled, but reacts", 0, 0);
      continue;
    }
    // A phone has no hover, and what a tab holds without a place in the tab order cannot be focused.
    if ((state === "hover" && el.closest(".oc-m, .oc-cam, [class*='oc-m-']")) || (state === "focus" && (el as HTMLElement).tabIndex < 0)) continue;
    const rest = partsOf(el);
    if (state === "focus") {
      put(el, "focus"); put(shown(el), "within"); texts(shown(el));
      const ring = ringOf(rest, partsOf(el));
      if (!ring) { if (!el.matches(".is-cursor")) flag(el, "no ring", 0, 3); } else if (ring.best < 3 - 0.01) flag(el, "ring", ring.best, 3); else if (ring.melts) hint(el, "the ring has its own fill's colour and no gap");
    } else {
      put(el, "hover");
      const hover = partsOf(el);
      if (state === "hover") {
        texts(shown(el));
        const m = moved(rest, hover);
        if (!m.other && m.step < 1.1 && !el.matches(`${CHOSEN}, .is-cursor`)) hint(el, m.step < 1.005 ? "no change" : "only the ground changes, by", m.step < 1.005 ? 0 : m.step);
      } else {
        put(el, "active"); texts(shown(el));
        const m = moved(hover, partsOf(el));
        if (!m.other && m.step < 1.1 && !el.matches(`${CHOSEN}, ${TYPED}, a`)) hint(el, m.step < 1.005 ? "pressed looks like hover" : "pressed differs from hover only by", m.step < 1.005 ? 0 : m.step);
      }
    }
    clear();
  }
  return { flags, soft, marks };
}

function Forced({ Card, state }: { Card: ComponentType; state: State }) {
  const box = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<{ flags: Flag[]; soft: Flag[] } | null>(null);
  useEffect(() => {
    const el = box.current!;
    const apply = () => { if (state !== "rest") for (const x of el.querySelectorAll("*")) x.classList.add(`sx-${state}`, ...(state === "focus" ? ["sx-within"] : [])); };
    const mo = new MutationObserver(apply);
    // After what a card fills in late is there. Without transitions, a changed style can be read at once.
    const t = setTimeout(() => {
      forceRules(); el.classList.add("sx-still");
      // What takes the focus by itself (the command palette) would be measured as focused at rest.
      (document.activeElement as HTMLElement | null)?.blur();
      const got = measure(el, state);
      el.classList.remove("sx-still"); apply(); mo.observe(el, { childList: true, subtree: true });
      for (const [e, c] of got.marks) e.classList.add(c);
      setFound(got);
    }, 800);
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
  ["Button, approve", "textInverse", "success", "successPressed"],
  ["Button, danger (solid)", "textInverse", "danger", "dangerPressed"],
  ["Button, danger (outline)", "danger", "surface", "dangerTint"],
  ["Button, outline · icon button · list row · field row · switch row · segment · shot list entry", "text", "surface", "surfacePressed"],
  ["Button, archive", "text", "surfaceHover", "surfacePressed"],
  ["Hardware: a device's row", "text", "surface", "surfacePressed"],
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
        <p>The picture shows the state on everything at once; the measuring puts it on one control at a time, as a pointer would.</p>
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
