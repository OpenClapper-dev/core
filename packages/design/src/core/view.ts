import { createContext } from "preact";
import { useContext } from "preact/hooks";

type View = Window & typeof globalThis;

/**
 * The browser window a part of the page is drawn in. The Studio moves a window's elements into another OS window while
 * they stay mounted (#567): what an effect has bound to the old one (a listener, an observer) goes dead there, so an
 * effect that does names this window among its dependencies and starts again in the new one.
 */
export const ViewContext = createContext<View | null>(null);

/** The window this component is drawn in; the page's own where nobody says otherwise. */
export const useView = (): View => useContext(ViewContext) ?? (globalThis as unknown as View);
