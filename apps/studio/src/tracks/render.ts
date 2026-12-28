// The picture of a progression or a timeline (docs/features/timeline.md, "Its picture"): the stage at its start, or at the
// first moment that shows something, drawn as the player shows it. Uploaded after a save, with a thumbnail, so a card, a
// row, a board and the phone have it without building a stage.
import { toEdit } from "@openclapper/draw";
import { coverTime, markingOf, pictureIn, shapeAt, stageAt, stageTheme, type TracksBody } from "@openclapper/model";
import { drawObject, load, paint, paintOnPhoto, wordsReady } from "../drawn";
import { drawComposition } from "../composition/render";
import { playedAt, shownBy, spotOf, type World } from "./shown";

async function drawStage(page: Document, body: TracksBody, t: number, world: World, w: number, h: number): Promise<HTMLCanvasElement> {
  const cv = page.createElement("canvas");
  cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
  const g = cv.getContext("2d")!, W = cv.width, H = cv.height, dark = stageTheme(body.stage.color) === "dark", on = stageAt(body, t);
  g.fillStyle = dark ? paintOnPhoto(page, body.stage.color) : paint(page, body.stage.color);
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = "high";
  await wordsReady(page, on.map((s) => ({ text: s.clip.drawn?.text })));
  for (const { clip: c, local, at } of on) {
    if (c.kind === "drawn") { await drawObject(g, page, toEdit(shapeAt(c, at)), { W, H, unit: W / 1000, dark }); continue; }
    const s = shownBy(c, world, body.stage.aspect), b = spotOf(c, s, at, body.stage.aspect), box = { x: b.x * W, y: b.y * H, w: b.w * W, h: b.h * H };
    if (s.drawing) {
      if (at.opacity <= 0) continue;
      g.save();
      g.globalAlpha = at.opacity;
      g.translate(box.x + box.w / 2, box.y + box.h / 2); g.rotate((b.rot * Math.PI) / 180);
      await drawComposition(g, page, s.drawing, { x: -box.w / 2, y: -box.h / 2, w: box.w, h: box.h }, { dark, how: markingOf({ ...c, ...at }) });
      g.restore();
      continue;
    }
    const img = s.none || at.opacity <= 0 ? null : s.plays ? await drawStage(page, s.plays.body, playedAt(c, s.plays, local), world, Math.min(box.w, W), Math.min(box.h, W / s.aspect)) : s.src ? await load(s.src) : null;
    if (!img) continue;
    g.save();
    g.globalAlpha = at.opacity;
    g.translate(box.x + box.w / 2, box.y + box.h / 2); g.rotate((at.rot * Math.PI) / 180); g.translate(-box.w / 2, -box.h / 2);
    g.beginPath(); g.rect(0, 0, box.w, box.h); g.clip();
    const cut = s.crop ? pictureIn(s.crop) : { x: 0, y: 0, w: 1, h: 1 };
    g.drawImage(img, cut.x * box.w, cut.y * box.h, cut.w * box.w, cut.h * box.h);
    g.restore();
  }
  return cv;
}

/** Drawn at `longEdge` px on its long side. `page`: the document it is edited in, whose fonts it takes. */
export async function renderTracks(page: Document, body: TracksBody, world: World, longEdge: number): Promise<Blob> {
  const a = body.stage.aspect, cv = await drawStage(page, body, coverTime(body), world, a >= 1 ? longEdge : longEdge * a, a >= 1 ? longEdge / a : longEdge);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("the picture could not be made"))), "image/webp", 0.88));
}
