import { render } from "preact";
// First: libraries keep the page's `requestAnimationFrame` as they find it.
import { main } from "./pages";
// The design system's one stylesheet (tokens, fonts, every component), then the shell's own layout.
import "@openclapper/design/styles.css";
import "./shell.css";
import "./theme";
import "./extensions";
import { EmbedEditor, EmbedFile, embedOf, isCoreEmbed } from "./embed";
import { Shell } from "./wm/Shell";

// An editor alone, for the phone and tablet app's web view; else the desktop.
const embed = embedOf(location.hash);
render(embed ? (isCoreEmbed(embed.kind) ? <EmbedEditor kind={embed.kind} id={embed.id} theme={embed.theme} opens={embed.opens} /> : <EmbedFile kind={embed.kind} id={embed.id} theme={embed.theme} />) : <Shell />, main.document.getElementById("app")!);
