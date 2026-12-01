import { randomUUID } from "expo-crypto";
import { parseRemoteFile, remoteError, uniqueRemoteName, type RemoteBody } from "@openclapper/ext-hardware";
import { canCall, listFiles, putFile } from "../../api";
import { log } from "../../log";
import { persisted } from "../../store";
import { onSync } from "../../sync";

/**
 * The account's remotes on the device (#426, docs/features/hardware.md "Remotes"): made in the Studio, files of the
 * account home, kept here so one opens offline too. Read again with every sync and when the list is opened.
 */
export interface PhoneRemote { id: string; name: string; body: RemoteBody }
const remotes = persisted<PhoneRemote[]>("hardware.remotes.v1", [], Array.isArray);

export async function loadRemotes(): Promise<void> {
  if (!canCall()) return;
  try {
    const files = await listFiles({ home: true }, { type: "remote", body: true });
    remotes.set(files.filter((f) => f.body && !remoteError(f.body)).map((f) => ({ id: f.id, name: f.name, body: f.body as unknown as RemoteBody })).sort((a, b) => a.name.localeCompare(b.name)));
  } catch (e) { log("warn", "remotes load failed", e); }
}
onSync(loadRemotes);
export const useRemotes = () => remotes.use();

/**
 * Import (#522): a new remote of the account from an export, under a name of its own. Throws with the reason when the
 * text is refused or the server cannot be reached (a remote is a file of the account: made online only).
 */
export async function importRemote(text: string): Promise<PhoneRemote> {
  const r = parseRemoteFile(text);
  if (!r.ok) throw new Error(r.error);
  if (!canCall()) throw new Error("Importing needs a connection to the server.");
  const name = uniqueRemoteName(r.name, remotes.get().map((x) => x.name));
  const id = randomUUID();
  await putFile(id, { type: "remote", home: true, name, body: r.body as unknown as Record<string, unknown> });
  await loadRemotes();
  return { id, name, body: r.body };
}
