import { randomUUID } from "expo-crypto";
import { remoteError, uniqueRemoteName, type RemoteBody } from "@openclapper/ext-hardware";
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
 * Import (#522): a new remote of the account from a read export (its panes given devices of this account already),
 * under a name of its own. Throws when the server cannot be reached (a remote is a file of the account: made online only).
 */
export async function importRemote(read: { name: string; body: RemoteBody }): Promise<PhoneRemote> {
  if (!canCall()) throw new Error("Importing needs a connection to the server.");
  const name = uniqueRemoteName(read.name, remotes.get().map((x) => x.name));
  const id = randomUUID();
  await putFile(id, { type: "remote", home: true, name, body: read.body as unknown as Record<string, unknown> });
  await loadRemotes();
  return { id, name, body: read.body };
}
