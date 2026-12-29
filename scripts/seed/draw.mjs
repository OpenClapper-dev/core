// The picture of a sketch, for the seed: an editor stores one with every save, and a sketch no editor saved shows only its
// photo or nothing. Drawn as the Studio does (apps/studio/src/drawn.ts), from the same geometry (packages/model), as an SVG
// that sharp turns into pixels. Letters are in the machine's own sans serif; the first save in the editor puts that right.
import { arrowHead, PENS, smooth, STENCIL_GRID, STENCIL_STROKE, taper, textDrawing } from "../../packages/model/src/index.ts";
import { sharp } from "./pictures.mjs";

/** Grey and the design system's eight colours (packages/design, tokens.css): on paper as in Sun, on a photo as in Set. */
const PAPER = ["#5c5c5e", "#C2410C", "#96690A", "#4D7C0F", "#0F766E", "#0369A1", "#4338CA", "#A21CAF", "#BE123C"], PHOTO = ["#b0b0b2", "#F08A5D", "#E0B050", "#9CCB5A", "#4FC9BB", "#5BB8F0", "#9A9BFF", "#E580EE", "#FF7F9E"];
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** One object as SVG on a surface of W × H px; a placed composition is left out (the Studio draws such a sketch when the project is opened). */
function shape(o, W, H, colours) {
  const colour = (c) => (typeof c === "string" ? c : colours[c ?? 0]), unit = W / 1000, c = colour(o.stroke), at = `opacity="${o.opacity}"`, sw = o.width * 1.3 * unit;
  const turn = (x, y) => (o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ""), mx = (o.x + o.w / 2) * W, my = (o.y + o.h / 2) * H;
  if (o.kind === "pen" || o.kind === "line" || o.kind === "arrow") {
    const q = []; for (let i = 0; i < (o.pts ?? []).length; i += 2) q.push([(o.x + o.pts[i] * o.w) * W, (o.y + o.pts[i + 1] * o.h) * H]);
    if (q.length < 2) return "";
    const pen = o.kind === "pen" ? PENS[o.pen ?? "pen"] : null, w = sw * (pen?.scale ?? 1), g = `<g opacity="${o.opacity * (pen?.opacity ?? 1)}"${turn(mx, my)}>`;
    if (pen?.taper) return `${g}<path d="${taper(q, w)}" fill="${c}"/></g>`;
    const d = pen ? smooth(q) : `M${q.map((p) => p.join(" ")).join(" L")}`, dash = pen?.dash ? ` stroke-dasharray="${pen.dash.map((x) => x * unit).join(" ")}"` : "";
    return `${g}<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="${pen?.cap ?? "round"}"${dash}/>${o.kind === "arrow" ? `<path d="${arrowHead(q.at(-2), q.at(-1), w)}" fill="${c}"/>` : ""}</g>`;
  }
  if (o.kind === "rect" || o.kind === "ellipse") {
    const w = Math.max(0, o.w * W - sw), h = Math.max(0, o.h * H - sw), look = `fill="${o.fill == null ? "none" : colour(o.fill)}" stroke="${c}" stroke-width="${sw}" ${at}${turn(mx, my)}`;
    return o.kind === "rect" ? `<rect x="${o.x * W + sw / 2}" y="${o.y * H + sw / 2}" width="${w}" height="${h}" ${look}/>` : `<ellipse cx="${mx}" cy="${my}" rx="${w / 2}" ry="${h / 2}" ${look}/>`;
  }
  if (o.kind === "text") {
    const t = textDrawing(o, W, H, unit);
    return `<g ${at}${turn(mx, t.y + t.h / 2)} font-family="Atkinson Hyperlegible Next, sans-serif" font-size="${t.size}" fill="${c}">${o.fill == null ? "" : `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" fill="${colour(o.fill)}"/>`}${t.lines.map((l) => `<text x="${l.x}" y="${l.y}">${esc(l.text)}</text>`).join("")}</g>`;
  }
  if (o.kind !== "stencil") return "";
  const side = Math.min(o.w * W, o.h * H), k = side / STENCIL_GRID;
  return `<g ${at}${turn(mx, my)}><g transform="translate(${mx - side / 2} ${my - side / 2}) scale(${k})" fill="none" stroke="${c}" stroke-width="${STENCIL_STROKE}" stroke-linecap="round" stroke-linejoin="round">${o.solid ? `<path d="${o.solid}" fill="${c}" stroke="none"/>` : ""}<path d="${o.path ?? ""}"/></g></g>`;
}

/** A sketch's render and thumbnail; `photo`: the picture it is drawn on. */
export async function sketchPictures(body, photo) {
  const s = await sharp(), groups = new Map(body.objects.filter((o) => o.kind === "group").map((o) => [o.id, o])), look = body.surface.look, W = 1600;
  const on = photo ? s(photo).resize(W) : null, H = photo ? (await s(photo).metadata().then((m) => Math.round((W * m.height) / m.width))) : Math.round(W / body.surface.aspect);
  // The exposure in stops; contrast and saturation are left to the editor.
  if (on && look?.exposure) on.linear(2 ** look.exposure, 0);
  const seen = body.objects.filter((o) => o.kind !== "group" && o.visible && groups.get(o.group)?.visible !== false);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${seen.map((o) => shape(o, W, H, photo ? PHOTO : PAPER)).join("")}</svg>`);
  const { color } = body.surface, ground = color == null ? { r: 0, g: 0, b: 0, alpha: 0 } : typeof color === "string" ? color : PAPER[color];
  const under = on ? await on.png().toBuffer() : { create: { width: W, height: H, channels: 4, background: ground } };
  const whole = await s(under).composite([{ input: svg }]).png().toBuffer(), clear = !photo && body.surface.color == null, as = (img) => (clear ? img.png() : img.jpeg({ quality: 86 }));
  return { render: await as(s(whole)).toBuffer(), thumbnail: await as(s(whole).resize(400, 400, { fit: "inside" })).toBuffer() };
}
