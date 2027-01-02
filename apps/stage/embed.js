import { editor } from "./main.js";
import markup from "./index.html?raw";
import design from "@openclapper/design/styles.css?inline";
import style from "./style.css?inline";
import { render } from "preact";

// Studio supplies a dedicated host for each open Stage. Only the static
// editor template is parsed as HTML. Scene data always goes through the reader.
export function mountEditor(host, options) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const css = document.createElement("style");
  css.textContent =
    design +
    "\n" +
    style +
    "\n#shell{height:100%;} :host{display:block;min-height:0;flex:1;overflow:auto;}";
  const doc = new DOMParser().parseFromString(markup, "text/html");
  doc.querySelectorAll("script").forEach((s) => s.remove());
  root.replaceChildren(css, ...doc.body.childNodes);
  const instance = editor(root, { ...options, project: true });
  return {
    ...instance,
    dispose() {
      instance.dispose();
      for (const id of ["shots", "review", "shell"])
        render(null, root.getElementById(id));
      root.replaceChildren();
    },
  };
}
