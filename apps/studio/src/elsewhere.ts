/**
 * A page without the desktop: an editor alone in the phone app's web view (embed.tsx). It has no other windows, so a
 * file is opened by the app around it, over the editor; the page says which one (`outside`). The app names the types
 * it has a page for as it opens the editor; what would open anything else is not offered.
 */
export interface Outside { types: readonly string[]; open: (id: string) => void }
let outside: Outside | null = null;
export const setOutside = (o: Outside | null) => { outside = o; };
export const getOutside = () => outside;
/** Whether opening a file of this type leads anywhere from here. */
export const opensHere = (type: string): boolean => !outside || outside.types.includes(type);

/** What the page tells the app (`ReactNativeWebView.postMessage`): "closed", or a file to open, as JSON. */
export const openMessage = (id: string): string => JSON.stringify({ open: id });
