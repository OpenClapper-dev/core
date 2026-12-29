import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { emptyBoard } from "@openclapper/model";
import { StartScreen } from "./StartScreen";
import { registerApp } from "./registry";

/**
 * Board as a tab (docs/features/board.md, "On the phone"; off by default): the project's boards, each with its picture,
 * and the Studio's editor in a web view. A new board is opened to be filled at once.
 */
const empty = () => emptyBoard() as unknown as Record<string, unknown>;
const Boards = ({ active }: { active: boolean }) => <StartScreen type="board" body={empty} active={active} />;
registerApp({ id: "board", label: "Board", icon: TYPE_GLYPHS.board, needsProject: true, Screen: Boards });
