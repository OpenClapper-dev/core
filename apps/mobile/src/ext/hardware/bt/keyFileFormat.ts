import { modelOf } from "@openclapper/ext-hardware";

// The mesh key file's shape and its check (#516, ../keyFile.ts writes and takes it over); apart so it tests without the phone.
/** The phone's own address in every network (meshNetworks.ts PHONE_UNICAST): a light's is above it. */
const PHONE_UNICAST = 0x0001;

export const KEY_FILE_FORMAT = "openclapper-mesh-keys";
/** An import starts this far above the file's count: what the exporting installation used after it wrote the file. */
export const IMPORT_MARGIN = 1 << 14;

export interface KeyFileDevice { id: string; name: string; model: string; address: string; mesh: { network: string; unicast: number; elements: number } }
export interface KeyFileNetwork { id: string; name: string; ivIndex: number; nextUnicast: number; createdAt: string; seq: number; secrets: unknown }
export interface KeyFile { format: typeof KEY_FILE_FORMAT; version: 1; exportedAt: string; networks: KeyFileNetwork[]; devices: KeyFileDevice[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The file's text, or why it is not one. Checked whole before anything is stored: an import never stops halfway over a bad file. */
export function parseKeyFile(text: string): { file: KeyFile } | { error: string } {
  let v: unknown;
  try { v = JSON.parse(text.trim()); } catch { return { error: "This is not a key file (it does not read as one)." }; }
  const f = v as Partial<KeyFile> | null;
  if (!f || typeof f !== "object" || f.format !== KEY_FILE_FORMAT) return { error: "This is not a key file." };
  if (f.version !== 1) return { error: "This key file is from a newer version of the app." };
  if (!Array.isArray(f.networks) || !Array.isArray(f.devices) || !f.networks.length) return { error: "The key file holds no network." };
  for (const n of f.networks) {
    const s = n?.secrets as { netKey?: unknown; appKey?: unknown; nodes?: unknown } | undefined;
    if (!n || !UUID.test(String(n.id)) || typeof n.name !== "string" || !Number.isInteger(n.ivIndex) || !Number.isInteger(n.nextUnicast) || !Number.isInteger(n.seq) || n.seq < 0
      || !s || typeof s.netKey !== "string" || typeof s.appKey !== "string" || !s.nodes || typeof s.nodes !== "object") return { error: "The key file is damaged (a network)." };
  }
  for (const d of f.devices) {
    if (!d || !UUID.test(String(d.id)) || typeof d.name !== "string" || modelOf(d.model)?.transport !== "mesh" || typeof d.address !== "string"
      || !d.mesh || !f.networks.some((n) => n.id === d.mesh.network) || !Number.isInteger(d.mesh.unicast) || d.mesh.unicast <= PHONE_UNICAST) return { error: "The key file is damaged (a device)." };
  }
  return { file: f as KeyFile };
}
