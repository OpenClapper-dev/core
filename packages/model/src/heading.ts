/**
 * What a scene heading says (docs/features/script.md, "Scene headings"): INT or EXT, the place, the time of day. English
 * and German, tolerant of how people write them: "INT. KITCHEN - DAY", "I/E CAR – NIGHT", "INNEN. KÜCHE – TAG",
 * "KÜCHE - INNEN/TAG". Pure; the text itself is never changed.
 */
import type { SceneTime, Side } from "./breakdown.ts";
import { fold } from "./properties.ts";

export interface Heading {
  side: Side | null;
  /** The place as it is written, without INT/EXT and the time. */
  place: string;
  /** The time as it is written; empty without one. */
  time: string;
  /** What it means, where it is one of the scene property's; "MAGIC HOUR" is a time and none of them. */
  timeId: SceneTime | null;
}

// Longest first: "INT./EXT." before "INT".
const BOTH = String.raw`(?:INT|INNEN|INTERIOR)\.?\s*[\/&+]\s*(?:EXT|AUSSEN|AUßEN|EXTERIOR)|(?:EXT|AUSSEN|AUßEN|EXTERIOR)\.?\s*[\/&+]\s*(?:INT|INNEN|INTERIOR)|I\s*\/\s*E|E\s*\/\s*I|I\s*\/\s*A|A\s*\/\s*I`;
const INSIDE = "INTERIOR|INNEN|INT", OUTSIDE = "EXTERIOR|AUSSEN|AUßEN|EXT|EST";
const SIDE = new RegExp(String.raw`^(?:(${BOTH})|(${INSIDE})|(${OUTSIDE}))(?![\p{L}\p{N}])[.:]?`, "iu");
const DASH = /\s+[-–—]+\s+|\s*[–—]\s*|\s+[-–—]+$/gu;

/** Words for a time of day, folded, to what they mean (null: a time, but none of the property's). */
const TIMES: Record<string, SceneTime | null> = {
  dawn: "dawn", sunrise: "dawn", daybreak: "dawn", "first light": "dawn", "early morning": "morning", morning: "morning", day: "day", daytime: "day", noon: "day", midday: "day", afternoon: "afternoon", "late afternoon": "afternoon",
  evening: "evening", dusk: "dusk", sunset: "dusk", twilight: "dusk", night: "night", midnight: "night", continuous: "continuous", cont: "continuous", "moments later": "later", "minutes later": "later", "hours later": "later", later: "later",
  "same time": "same", same: "same", "magic hour": null, "golden hour": null, "blue hour": null,
  morgendammerung: "dawn", sonnenaufgang: "dawn", morgengrauen: "dawn", "fruher morgen": "morning", morgens: "morning", morgen: "morning", vormittag: "morning", tag: "day", tags: "day", mittag: "day", nachmittag: "afternoon", abend: "evening", abends: "evening",
  abenddammerung: "dusk", sonnenuntergang: "dusk", dammerung: "dusk", nacht: "night", nachts: "night", mitternacht: "night", fortlaufend: "continuous", kontinuierlich: "continuous", weiter: "continuous", "kurz darauf": "later", "wenig spater": "later", spater: "later", gleichzeitig: "same", "goldene stunde": null, "blaue stunde": null,
};
const WORDS = Object.keys(TIMES).sort((a, b) => b.length - a.length);
/** The time a piece of a heading names, undefined when it names none: "DAY", "NIGHT (FLASHBACK)", "DAY 2", "DAY/NIGHT". */
function timeOf(piece: string): SceneTime | null | undefined {
  const t = fold(piece).replace(/\([^)]*\)/g, " ").replace(/[.,:]+$/g, "").replace(/\s+/g, " ").trim();
  const w = WORDS.find((x) => t === x || (t.startsWith(x) && /^\s*(?:\d+|\/.*|,.*)$/u.test(t.slice(x.length))));
  return w === undefined ? undefined : TIMES[w];
}
const sideOf = (m: RegExpMatchArray): Side => (m[1] ? "intext" : m[2] ? "int" : "ext");
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s.,:–—-]+|[\s,:–—-]+$/gu, "");

/** Reads a scene heading; what it does not say is empty or null. */
export function parseHeading(text: string): Heading {
  let rest = text.trim().replace(/^\.(?=[^.])/, "").replace(/\s*#[^#\s]+#$/, ""), side: Side | null = null;
  const m = SIDE.exec(rest);
  if (m) { side = sideOf(m); rest = rest.slice(m[0].length); }
  // The pieces between dashes, each with where it begins and ends in what is left of the text.
  const pieces: { from: number; to: number }[] = [];
  let at = 0;
  for (const d of rest.matchAll(DASH)) { pieces.push({ from: at, to: d.index }); at = d.index + d[0].length; }
  pieces.push({ from: at, to: rest.length });
  const read = (p: { from: number; to: number }) => rest.slice(p.from, p.to).trim();
  let end = pieces.length, time = "", timeId: SceneTime | null = null;
  while (end > 0) {
    const p = pieces[end - 1], words = read(p);
    let t = timeOf(words), written = words;
    if (t === undefined && !side) {
      // The German order, the side at the end: "KÜCHE – INNEN/TAG", "KÜCHE - INNEN - TAG".
      const s = SIDE.exec(words), after = s ? words.slice(s[0].length).replace(/^[\s/,.-]+/, "") : "";
      if (s && (!after || timeOf(after) !== undefined)) {
        side = sideOf(s);
        end--;
        if (after) { t = timeOf(after); written = after; end++; } else continue;
      }
    }
    if (t === undefined && end === pieces.length) {
      // "KITCHEN, NIGHT": a comma instead of the dash.
      const c = words.lastIndexOf(","), tail = c > 0 ? words.slice(c + 1).trim() : "", ct = tail ? timeOf(tail) : undefined;
      if (ct !== undefined) return { side, place: tidy(rest.slice(0, p.from) + words.slice(0, c)), time: tail, timeId: ct };
    }
    if (t === undefined || (end === 1 && !m && !side)) break;
    // The first time counts for what it means: "NIGHT - LATER" is at night.
    time = time ? `${written} - ${time}` : written; timeId = t ?? timeId;
    end--;
  }
  return { side, place: end ? tidy(rest.slice(0, pieces[end - 1].to)) : "", time, timeId };
}
/** Whether a line reads as a scene heading by itself: it begins with INT, EXT and so on (Fountain's rule, with the German words). */
export const isHeading = (line: string): boolean => { const m = SIDE.exec(line.trim()); return !!m && (/[.:]$/.test(m[0]) || /^\s+\S/.test(line.trim().slice(m[0].length))); };
/** The length of INT/EXT at the start of a heading with the space after it; 0 when it is not written yet. */
export const sideLength = (text: string): number => { const m = SIDE.exec(text), after = m ? /^\s+/.exec(text.slice(m[0].length)) : null; return m && after ? m[0].length + after[0].length : 0; };
/** Whether two places are written alike: case, accents and the kind of dash aside. */
export const placeKey = (place: string): string => fold(place).replace(DASH, " - ").replace(/\s+/g, " ").trim();
