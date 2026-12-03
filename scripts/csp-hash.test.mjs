// The CSP check's reading of outside origins (#559): what is loaded counts, links and XML namespaces do not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { originsIn } from "./csp-hash.mjs";

test("origins the code loads from, not links or namespaces", () => {
  const code = `L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '<a href="https://www.openstreetmap.org/copyright">OSM</a>' });
    fetch(\`https://api.example.com/v1\`); const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="https://www.w3.org/1999/xlink">';`;
  assert.deepEqual(originsIn(code), ["https://tile.openstreetmap.org", "https://api.example.com"]);
});
