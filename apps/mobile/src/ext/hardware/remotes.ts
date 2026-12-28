import { remoteError, uniqueRemoteName, type RemoteBody } from "@openclapper/ext-hardware";
import type { FileRec } from "../../api";
import { homeFiles } from "../../media/homeFiles";
import { make } from "../../outbox/outbox";
import { onSync } from "../../sync";

/**
 * The account's remotes on the device (#426, docs/features/hardware.md "Remotes"): made in the Studio, files of the
 * account home, kept here so one opens offline too. Read again with every sync and when the list is opened.
 */
export interface PhoneRemote { id: string; name: string; body: RemoteBody }
const files = homeFiles("remote", (f) => !!f.body && !remoteError(f.body));
const remoteOf = (f: FileRec): PhoneRemote => ({ id: f.id, name: f.name, body: f.body as unknown as RemoteBody });
export const loadRemotes = files.load;
onSync(loadRemotes);
export const useRemotes = (): PhoneRemote[] => files.use().map(remoteOf).sort((a, b) => a.name.localeCompare(b.name));

/** Import (#522): a new remote of the account from a read export (its panes given devices of this account already), under a name of its own. */
export const importRemote = (read: { name: string; body: RemoteBody }): PhoneRemote =>
  remoteOf(make({ home: true }, "remote", { name: uniqueRemoteName(read.name, files.all().map((x) => x.name)), body: read.body as unknown as Record<string, unknown> }));
