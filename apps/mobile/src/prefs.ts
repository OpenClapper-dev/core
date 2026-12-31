import { randomUUID } from "expo-crypto";
import { hadPreferences, isOlderAnswer, knownPreferences, sameContent, type HadPreferences } from "@openclapper/model";
import { canCall, listFiles, putFile, type FileRec } from "./api";
import { signedInUserId } from "./auth";
import { log } from "./log";
import { addSender, change as changeFile, onSettled, outbox, waiting } from "./outbox/outbox";
import { persisted } from "./store";
import type { ThemeChoice } from "./ui/theme";

/**
 * The person's preferences (docs/rewrite/09-shells.md): one `preferences` file in the account home,
 * shared with the Studio. The phone reads and sets its own keys (theme, collection mark, camera)
 * and leaves the Studio's (taskbar, pins, icons) as they are: a change goes through the outbox as any
 * file's does, key by key. A copy is kept on the phone, so the app draws at once.
 */
export interface Prefs {
  theme: ThemeChoice;
  /** How a collection's colour is drawn on its photos (the same preference as in the Studio). */
  collectionMark: "bar" | "barleft" | "dot" | "frame";
  /** How the text a search found is marked (#592), chosen in the Studio's Settings: the accent's tint, or amber. */
  searchMark: "accent" | "amber";
  /** The camera's lenses by the phone's own names (0.5×, 1×) or by focal length. */
  lensNames: "phone" | "focal";
  /** Collection mode asks for a name when a collection starts, ends, or never (the camera's collection mode, B8). */
  askCollectionName: "never" | "start" | "end";
  /** A light's parameters hidden per catalogue model (#426): in flows and on device cards (the Studio's too). */
  lightParamsHidden: Record<string, string[]>;
  /** What every flow keyframe's sheet leaves out (#426): its time, margins, parameters (the Studio's panel too). */
  keyframeFieldsHidden: string[];
}
export const DEFAULT_PREFS: Prefs = { theme: "auto", collectionMark: "bar", searchMark: "accent", lensNames: "phone", askCollectionName: "never", lightParamsHidden: {}, keyframeFieldsHidden: [] };

const PREFERENCES = "preferences";
/** The account's preferences as the server had them last, and which answer that was. */
const cache = persisted<{ userId: string | null; prefs: Partial<Prefs>; had?: HadPreferences | null }>("prefs.v3", { userId: null, prefs: {} });

const pick = (body: Record<string, unknown> | undefined): Partial<Prefs> => {
  const out: Partial<Prefs> = {};
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) if (body && body[k] !== undefined) (out as Record<string, unknown>)[k] = body[k];
  return out;
};
/** What was changed here and is not with the account yet. */
const waits = (): Partial<Prefs> => pick(Object.fromEntries(Object.entries(waiting(PREFERENCES)).map(([k, v]) => [k.replace(/^body:/, ""), v])));

export const getPrefs = (): Prefs => ({ ...DEFAULT_PREFS, ...cache.get().prefs, ...waits() });
export const usePrefs = (): Prefs => { cache.use(); outbox.use(); return getPrefs(); };

/** Changes preferences (from what the account has, not from what is shown for want of it): at once here, with the account when the server can be reached; set before anyone signed in, they go to whoever does. */
export function setPrefs(change: Partial<Prefs>) {
  const user = signedInUserId();
  changeFile({ id: PREFERENCES, type: "preferences", name: "Preferences", project_id: null, body: { ...cache.get().prefs, ...waits() } }, Object.fromEntries(Object.entries(change).map(([k, v]) => [`body:${k}`, v])), { known: !!user && cache.get().userId === user });
}

/** The account's preferences file, the oldest if two were made at once (as the Studio picks it). */
async function fetchFile(): Promise<FileRec | null> {
  const files = await listFiles({ home: true }, { type: "preferences", body: true });
  return [...files].sort((a, b) => a.created_at.localeCompare(b.created_at))[0] ?? null;
}
/** Takes the server's answer, unless a newer one is here; what waits in the outbox is laid over it (`getPrefs`). Nothing is drawn again when it says the same. */
function take(file: FileRec | null) {
  const was = cache.get(), userId = signedInUserId(), prefs = pick(file?.body);
  if (file && was.userId === userId && isOlderAnswer(file, was.had)) return;
  cache.set({ userId, prefs, had: file && hadPreferences(file) }, was.userId === userId && sameContent(was.prefs, prefs));
}
// The phone may not know the file's id, or there may be none yet. Keys this version no longer knows are dropped, or the server would refuse the file (#426).
addSender({ takes: (op) => op.id === PREFERENCES, find: fetchFile, orMake: () => putFile(randomUUID(), { type: "preferences", home: true, name: "Preferences", body: {} }), body: knownPreferences });
onSettled((op, file) => { if (op.id === PREFERENCES && file) take(file); });

let reading: Promise<void> | null = null, more = false;
/** Takes the account's preferences (what was changed here goes with the outbox). Another account signing in starts from its own, in the theme that is on. */
export function syncPrefs(): Promise<void> {
  // Asked for while a read is under way: that one may have missed what is asked about, so another follows.
  if (reading) { more = true; return reading; }
  reading = (async () => {
    do {
      more = false;
      const user = signedInUserId();
      if (!user || !canCall()) return;
      if (cache.get().userId !== null && cache.get().userId !== user) cache.set({ userId: null, prefs: { theme: getPrefs().theme } });
      try { const file = await fetchFile(); if (signedInUserId() === user) take(file); } catch (e) { log("warn", "prefs sync failed", e); }
    } while (more);
  })().finally(() => { reading = null; });
  return reading;
}
/** The home's socket named what changed (sync.ts): the preferences are read again when they may be among it. */
export function prefsHeard(files: string[] | null) {
  const id = cache.get().had?.id;
  if (!files || !id || files.includes(id)) void syncPrefs();
}

/** Whether preferences changed here still wait to be saved to the account. */
export const usePrefsPending = (): boolean => { outbox.use(); return Object.keys(waits()).length > 0; };
