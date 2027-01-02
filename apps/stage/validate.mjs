import { readShots } from "./shots.js";
import { readFile, stat } from "node:fs/promises";
import { readDocument } from "./model.js";
import { readLook } from "./cinema.js";
const paths = process.argv.slice(2);
if (!paths.length) {
  console.error("Supply Stage JSON files to check.");
  process.exitCode = 1;
}
for (const path of paths) {
  try {
    if ((await stat(path)).size > 5000000)
      throw Error("Maximum file size is 5 MB.");
    const doc = JSON.parse(await readFile(path, "utf8"));
    const items = readDocument(doc);
    if (doc.type === "scene") {
      readLook(doc.lighting);
      readShots(doc.shots);
    }
    console.log(path, doc.type, items.length, "top-level items");
  } catch (e) {
    console.error(path, e.message);
    process.exitCode = 1;
  }
}
