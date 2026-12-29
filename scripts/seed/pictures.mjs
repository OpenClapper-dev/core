#!/usr/bin/env node
// The pictures of the root seed (docs/development.md, "The seed Ruinenlust"): one JPEG per photo in seeds/<name>/photos, in Git LFS.
//
//   node scripts/seed/pictures.mjs add <picture> <name>   puts a picture into the seed: 1280 px, without any metadata
//   node scripts/seed/pictures.mjs check                  fails when a picture of the seed holds metadata, or is no picture
//
// The repository is public: look at a picture before it goes in (people, number plates, signs), and check before a commit.
// The smaller sizes are made when the seed runs. sharp is loaded only when a picture is made, so the tests do without it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SeedError } from "./client.mjs";

/** The longer side a picture is kept with, and what a client makes of an original (apps/studio/src/media.ts). */
export const EDGE = 1280;
const SIZES = { thumbnail: [400, 80], preview: [2048, 86] };
export const sharp = async () => (await import("sharp")).default;

/** What a file of the pictures' folder is: a picture, the pointer Git LFS leaves where it did not fetch it, or neither. */
export function kindOf(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  return bytes.subarray(0, 60).toString("latin1").startsWith("version https://git-lfs.github.com/spec/") ? "pointer" : "other";
}

/**
 * Everything in a JPEG that is not the picture: application segments (EXIF, GPS, XMP, IPTC, maker notes, colour profiles,
 * thumbnails), comments, and bytes after its end. The plain JFIF header of 16 bytes says only the density and is allowed.
 */
export function metadataOf(b) {
  if (kindOf(b) !== "jpeg") return ["no JPEG"];
  const found = [];
  let at = 2;
  while (at < b.length) {
    if (b[at] !== 0xff) return [...found, `no marker at ${at}`];
    const m = b[at + 1];
    if (m === 0xff) { at++; continue; }
    if (m === 0xd9) { if (at + 2 < b.length) found.push(`${b.length - at - 2} bytes after the end`); return found; }
    const size = b.readUInt16BE(at + 2);
    if ((m >= 0xe0 && m <= 0xef) || m === 0xfe) {
      const jfif = m === 0xe0 && size === 16 && b.toString("latin1", at + 4, at + 9) === "JFIF\0" && b[at + 16] === 0 && b[at + 17] === 0;
      if (!jfif) found.push(`${m === 0xfe ? "COM" : `APP${m - 0xe0}`} (${size} bytes)`);
    }
    at += 2 + size;
    // The picture itself, up to the next marker that is not part of it.
    if (m === 0xda) while (at < b.length && !(b[at] === 0xff && b[at + 1] !== 0 && !(b[at + 1] >= 0xd0 && b[at + 1] <= 0xd7))) at++;
  }
  return [...found, "no end"];
}

/** A picture as the seed keeps it: upright, sRGB, encoded anew, so that nothing of the file it came from is left but what it shows. */
export async function stripped(source) {
  const out = await (await sharp())(source).rotate().resize(EDGE, EDGE, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  const left = metadataOf(out);
  if (left.length) throw new SeedError(`metadata is left: ${left.join(", ")}`);
  return out;
}

/** A picture's size, upright as it is kept. */
export async function sizeOf(original) { const { width, height } = await (await sharp())(original).metadata(); return { width, height }; }
/** One of the three images of a photo, as a client uploads them. */
export async function imageOf(original, part) {
  const [edge, quality] = SIZES[part] ?? [];
  return edge ? (await sharp())(original).resize(edge, edge, { fit: "inside", withoutEnlargement: true }).jpeg({ quality }).toBuffer() : original;
}

/** Reads the pictures of these photos; says what to do when they are not here. */
export function readPictures(dir, names) {
  const at = names.map((name) => [name, join(dir, `${name}.jpg`)]), gone = at.filter(([, p]) => !existsSync(p)).map(([name]) => name);
  if (gone.length) throw new SeedError(`${gone.length} of ${names.length} pictures are not in ${dir} (${gone.slice(0, 3).join(", ")}${gone.length > 3 ? " …" : ""}).\nThey are kept in Git LFS: install git-lfs, then git lfs install --local && git lfs pull`);
  const all = new Map(at.map(([name, p]) => [name, readFileSync(p)])), pointers = [...all.values()].filter((b) => kindOf(b) === "pointer").length;
  if (pointers) throw new SeedError(`${pointers} of ${names.length} pictures are only Git LFS pointers: git-lfs did not fetch them.\nInstall git-lfs, then: git lfs install --local && git lfs pull`);
  const odd = [...all].find(([, b]) => kindOf(b) !== "jpeg");
  if (odd) throw new SeedError(`${odd[0]}.jpg is no JPEG`);
  return all;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = fileURLToPath(new URL("../../seeds/ruinenlust/photos", import.meta.url)), [what, from, name] = process.argv.slice(2);
  if (what === "add" && from && /^[a-z0-9-]+$/.test(name ?? "")) {
    writeFileSync(join(dir, `${name}.jpg`), await stripped(from));
    console.log(`${name}.jpg is in the seed's folder. Add "photo:${name}" to seeds/ruinenlust/photos.json.`);
  } else if (what === "check") {
    const names = readdirSync(dir).filter((f) => f.endsWith(".jpg"));
    let bad = 0;
    for (const f of names) { const left = metadataOf(readFileSync(join(dir, f))); if (left.length) { bad++; console.error(`${f}: ${left.join(", ")}`); } }
    console.log(`${names.length} pictures, ${bad} with something in them besides the picture`);
    process.exit(bad || !names.length ? 1 : 0);
  } else { console.error("usage: node scripts/seed/pictures.mjs add <picture> <name-in-kebab-case> | check"); process.exit(2); }
}
