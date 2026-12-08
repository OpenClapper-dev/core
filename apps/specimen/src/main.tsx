import "@openclapper/design/styles.css";
import "./specimen.css";
import { render } from "preact";
import { BOARDS, findBoard, findFrame } from "./board/boards";
import { BoardView } from "./board/BoardView";
import { FramePage } from "./board/FramePage";
import { useRoute } from "./board/route";
import { CARDS } from "./registry";

const GROUPS = [...new Set(CARDS.map((c) => c.group))];

/**
 * The specimen's pages, each at its own link (docs/development.md, "The specimen app"): `#/card/<id>`,
 * `#/board/<id>`, `#/board/<id>/<frame>`, and `#/frame/<board>/<frame>` (one frame alone, what a board embeds).
 * The bare address shows the first card; anything else that matches nothing says so.
 */
function App() {
  const { path } = useRoute();
  const [kind, id, sub] = path;
  if (kind === "frame") {
    const b = findBoard(id), f = b && findFrame(b, sub);
    return f && path.length === 3 ? <FramePage frame={f} /> : <div className="sp-full-missing"><Missing /></div>;
  }
  const card = kind === undefined ? CARDS[0] : kind === "card" && path.length === 2 ? CARDS.find((c) => c.id === id) : undefined;
  const board = kind === "board" && (path.length === 2 || path.length === 3) ? findBoard(id) : undefined;
  const boardOk = board && (sub === undefined || findFrame(board, sub));
  return (
    <div className="sp">
      <nav className="sp-nav" aria-label="Specimens">
        <h2>Boards</h2>
        {BOARDS.length
          ? BOARDS.map((b) => <a key={b.id} href={`#/board/${b.id}`} aria-current={b === board ? "page" : undefined}>{b.name}</a>)
          : <p className="sp-hint">None yet: add a file to <code>src/boards/</code> (docs/development.md).</p>}
        {GROUPS.map((g) => (
          <div key={g}>
            <h2>{g}</h2>
            {CARDS.filter((c) => c.group === g).map((c) => <a key={c.id} href={`#/card/${c.id}`} aria-current={c === card ? "page" : undefined}>{c.name}</a>)}
          </div>
        ))}
      </nav>
      {board && boardOk ? <main className="sp-main sp-board"><BoardView board={board} focus={sub} /></main>
        : card ? (
          <main className="sp-main sp-card">
            <header className="sp-head"><h1>{card.name}</h1><p>{card.subtitle}</p></header>
            <card.Component />
          </main>
        ) : <main className="sp-main"><Missing /></main>}
    </div>
  );
}

/** A link that matches no card, board or frame: perhaps one that was removed. */
function Missing() {
  return (
    <div className="sp-missing">
      <h1>Nothing at this link</h1>
      <p><code>{location.hash || "#/"}</code> matches no card, board or frame; it may have been removed.</p>
      <p><a className="oc-link" href="#/">Back to the specimens</a></p>
    </div>
  );
}

render(<App />, document.getElementById("root")!);
