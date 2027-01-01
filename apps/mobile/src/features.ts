import { extensionDefs, extensionOpen } from "@openclapper/model";
import { canCall, me } from "./api";
import { onAuthChange, signedInUserId } from "./auth";
import { log } from "./log";
import { persisted } from "./store";

/**
 * The features the account was given (#748, docs/features/accounts.md, "Features"), as last read from the server: what of
 * Hardware and Flows this phone offers. Null: not known yet (nobody signed in, or not read since the app was updated);
 * then what a project has on decides, which the server tells each account as it may see it.
 */
interface Given { user: string; features: string[] }
const store = persisted<Given | null>("features.v1", null);
const known = (v: Given | null, user: string | null) => (v && v.user === user ? v.features : null);
export const useFeatures = (): readonly string[] | null => known(store.use(), signedInUserId());
/** The extensions these features open. */
export const openTo = (features: readonly string[]): string[] => extensionDefs().map((e) => e.id).filter((e) => extensionOpen(e, features));

export async function syncFeatures(): Promise<void> {
  const user = signedInUserId();
  if (!user || !canCall()) return;
  try {
    const m = await me(), features = m.features ?? [], had = known(store.get(), user);
    if (m.user.id === user && JSON.stringify(had) !== JSON.stringify(features)) store.set({ user, features });
  } catch (e) { log("info", "features not read", { error: e }); }
}
// Of somebody else's nothing is kept.
onAuthChange(() => { const user = signedInUserId(); if (user && store.get() && store.get()!.user !== user) store.set(null); });
