// The last words of a long script, when the page goes away before they were saved (docs/features/script.md, "Saving"): a
// request that outlives its page carries 64 KiB, so what is longer is kept in this browser and saved when the script is
// opened here again, unless the script was changed since.
import type { ScriptBody } from "@openclapper/model";

type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem">;
interface Rescued { body: ScriptBody; at: string }
const keyOf = (id: string) => `openclapper.script-left.${id}`;
/** The clocks of the server and of this browser may be this far apart, in ms. */
const APART = 3000;

export function keepScript(store: Kept, id: string, body: ScriptBody, now = new Date()) {
  try { store.setItem(keyOf(id), JSON.stringify({ body, at: now.toISOString() } satisfies Rescued)); } catch { /* no room: nothing more can be done */ }
}
/** What was left of a script, taken out; null without any, and `late` when the script was saved after the page went. */
export function takeScript(store: Kept, id: string, savedAt: string | null): { body: ScriptBody; late: boolean } | null {
  try {
    const s = store.getItem(keyOf(id));
    if (!s) return null;
    store.removeItem(keyOf(id));
    const r = JSON.parse(s) as Rescued;
    return r.body?.elements?.length ? { body: r.body, late: !!savedAt && new Date(savedAt).getTime() > new Date(r.at).getTime() + APART } : null;
  } catch { return null; }
}
