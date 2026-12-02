/**
 * A remote as JSON (#522): to pass one on or move it between installations, as a file or copied text.
 * `{ format, version, name, body }`, the body as the file type keeps it, each pane with its device's model. A device's
 * id means nothing elsewhere, so an import maps every pane to a device of its model of the account (`importChoices`,
 * `mapPanes`); its controls stay.
 */
import { paneWithDevice, remoteError, type RemoteBody } from "./remote.ts";
import { modelOf } from "./catalogue.ts";

export const REMOTE_FILE_FORMAT = "openclapper-remote";
export const REMOTE_FILE_VERSION = 1;
const NAME_MAX = 120;

/** The text of a remote's export; `modelOfDevice` fills in a pane's model from its device where the pane lacks it. */
export function formatRemoteFile(name: string, body: RemoteBody, modelOfDevice: (id: string) => string | undefined = () => undefined): string {
  const panes = body.panes.map((p) => { const model = (p.device && modelOfDevice(p.device)) || p.model; return model ? { ...p, model } : p; });
  return JSON.stringify({ format: REMOTE_FILE_FORMAT, version: REMOTE_FILE_VERSION, name, body: { ...body, panes } }, null, 2);
}

/** A device as an import offers it: its id, name and model. */
export interface ImportDevice { id: string; name: string; model: string }
/**
 * For each pane of an import: the devices of the account it can be given (those of its model; any, for a pane that
 * names none) and the one picked to start with: the same device where this account has it, else the only one of the
 * model, else none.
 */
export function importChoices(body: RemoteBody, devices: readonly ImportDevice[]): { pane: string; model: string | undefined; options: ImportDevice[]; picked: string | null }[] {
  return body.panes.map((p) => {
    const options = p.model ? devices.filter((d) => d.model === p.model) : [...devices];
    const same = p.device ? options.find((d) => d.id === p.device) : undefined;
    return { pane: p.id, model: p.model, options, picked: same?.id ?? (p.model && options.length === 1 ? options[0].id : null) };
  });
}
/** The import's body with each pane given the device picked for it (null: none yet; the controls stay for when one is). */
export function mapPanes(body: RemoteBody, picked: Readonly<Record<string, string | null>>, devices: readonly ImportDevice[]): RemoteBody {
  return {
    ...body,
    panes: body.panes.map((p) => {
      const d = devices.find((x) => x.id === picked[p.id]);
      return d ? paneWithDevice(p, d.id, modelOf(d.model)).pane : { ...p, device: null };
    }),
  };
}

/**
 * Reads an export: the name and the body, checked with the remote file type's own check (the Worker's), or why it is
 * refused. A blank name becomes "Imported remote", a long one is cut.
 */
export function parseRemoteFile(text: string): { ok: true; name: string; body: RemoteBody } | { ok: false; error: string } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { ok: false, error: "This is not JSON." }; }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "This is not a remote." };
  const f = v as Record<string, unknown>;
  if (f.format !== REMOTE_FILE_FORMAT) return { ok: false, error: "This is not a remote (its format is not openclapper-remote)." };
  if (f.version !== REMOTE_FILE_VERSION) return { ok: false, error: `This remote is version ${String(f.version)}; this app reads version ${REMOTE_FILE_VERSION}.` };
  if (f.name !== undefined && typeof f.name !== "string") return { ok: false, error: "Its name is not text." };
  const body = f.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "It holds no remote." };
  const err = remoteError(body);
  if (err) return { ok: false, error: `The remote is not valid: ${err}.` };
  const name = (typeof f.name === "string" ? f.name.trim() : "").slice(0, NAME_MAX) || "Imported remote";
  return { ok: true, name, body: body as RemoteBody };
}

/** An imported remote's name beside the account's: "Lights", then "Lights 2", "Lights 3". */
export function uniqueRemoteName(name: string, taken: readonly string[]): string {
  const have = new Set(taken.map((x) => x.toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) { const tail = ` ${n}`, next = `${name.slice(0, NAME_MAX - tail.length)}${tail}`; if (!have.has(next.toLowerCase())) return next; }
}
