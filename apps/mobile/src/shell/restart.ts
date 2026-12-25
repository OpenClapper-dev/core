import { reloadAppAsync } from "expo";
import { log } from "../log";

/**
 * Restart from Settings (#525): reloads the JavaScript in place, so every screen reads its state again without the
 * app being closed. What waits (the upload queue, drafts, unsent edits) is persisted and survives; what is under
 * way in memory (an upload being sent, a pairing) is cut off, so modules name it here and Settings asks first.
 */
const checks: (() => string | null)[] = [];
/** A module's check: what a restart would cut off now (a short phrase), or null. */
export const addRestartCheck = (check: () => string | null) => { checks.push(check); };
/** What a restart would cut off now. */
export const restartBlockers = (): string[] => checks.map((c) => c()).filter((x): x is string => !!x);

/** Reloads the app from the same bundle (`reloadAppAsync`, release and debug builds alike). */
export async function restartApp(): Promise<void> {
  log("info", "restart from Settings");
  await reloadAppAsync("Restart from Settings");
}
