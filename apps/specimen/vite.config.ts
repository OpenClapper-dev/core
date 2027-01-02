import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { fileURLToPath } from "node:url";

// The design system's specimen app: every foundation card and component group in Light and Dark, and the boards (prototypes).
// Local only; nothing deploys it (docs/rewrite/README.md, design track D3).
// Its own port (scripts/ports.mjs), never another.
// `@studio/…` is the Studio's source (apps/studio/src), so a board can show a Studio part (docs/development.md, "The specimen app").
export default defineConfig({
  // Not the model's and the extensions' code, as in the Studio (apps/studio/vite.config.ts).
  plugins: [preact({ exclude: [/node_modules/, /\/packages\/(model|ext-[^/]+)\/src\//] })],
  resolve: { alias: { "@studio": fileURLToPath(new URL("../studio/src", import.meta.url)) } },
  build: { outDir: "dist", emptyOutDir: true },
  server: { port: 5175, strictPort: true },
});
