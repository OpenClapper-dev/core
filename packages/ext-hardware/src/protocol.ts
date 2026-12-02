/**
 * The Hardware extension's channel on the phone link (docs/rewrite/08-extensions.md, "One live link, with
 * channels"). The core relays it unread; the phone checks every request it acts on (parseHardwareRequest),
 * the Studio is trusted no more than any client. It replaces the first app's `lights.*` messages, which rode
 * on the layout preview's room.
 */
import { parseClaim, type HardwareClaim } from "./passive.ts";
import { parseLightCommand, type FixtureLive, type LightCommand, type ScannedDevice, type ProvisionStage } from "./lightProxy.ts";

export const HARDWARE_CHANNEL = "hardware";

/**
 * Studio (or another phone) → the proxy phone. `hello` asks for its state now; `sync` makes it read the device
 * list again (a device was added, renamed, put to sleep or removed); `reconnect` drops every connection and
 * connects again one by one, or with `device` only the connection that serves that device (#519: a mesh light's is
 * its network's, so all its lights); `scan` starts or stops a scan for nearby devices; `provision` pairs a mesh light
 * into the phone's network or runs its setup again (`fresh`: after a reset, a new address).
 */
export type HardwareRequest =
  /** `together`: a declared group's lights that get this same command now (#518): one message may reach them all. */
  | { type: "command"; device: string; command: LightCommand; together?: string[] }
  | { type: "hello" }
  | { type: "sync" }
  | { type: "reconnect"; device?: string }
  /** Lights that change together through groups (on), or one message per light (#518); the phone reconnects to apply it. */
  | { type: "groups"; on: boolean }
  | { type: "scan"; on: boolean }
  | { type: "provision"; device: string; fresh?: boolean }
  /**
   * One phone holds the connections (#426): `proxy.ask` (the Studio) asks that phone to hold them (null: none), the
   * others let go; `proxy.take` (a phone switching its proxy on) tells the others to let go.
   */
  | { type: "proxy.ask"; phone: string | null }
  | { type: "proxy.take"; phone: string }
  /** What a client holds (passive.ts), by its own random id: its hand control, its flows' lights. */
  | ({ type: "claim"; client: string } & HardwareClaim);

/** The proxy phone → every Studio and phone, on every change (a few times a second at most) and on `hello`. */
export interface HardwareState {
  type: "state";
  /** The phone's device id and name. */
  phone: { id: string; name: string };
  /** The proxy switch is on: the phone holds every awake device and takes commands. */
  proxy: boolean;
  devices: FixtureLive[];
  /** The groups the phone moves several lights through at once (#514, the Aputure mesh), as it has them now. */
  groups?: LightGroup[];
  /** false: groups are switched off on the phone, every light gets its own message (#518). */
  groupsOn?: boolean;
}
/**
 * Lights that get one message together (mesh/groups.ts on the phone): made by the phone for the groups the flows in use
 * declare (#518). `listening`: those that confirmed it in this connection; the others get their own messages meanwhile.
 */
export interface LightGroup { address: number; members: string[]; listening: string[] }
export interface HardwareScan { type: "scan.state"; phase: "idle" | "scanning" | "done" | "error"; message?: string; found: ScannedDevice[] }
export interface HardwareProvision { type: "provision.state"; device: string; phase: "running" | "done" | "error"; stage: ProvisionStage | null; resume: boolean; error?: string }
export type HardwareReport = HardwareState | HardwareScan | HardwareProvision;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A request from the wire, or null when it is malformed. */
export function parseHardwareRequest(v: unknown): HardwareRequest | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  switch (m.type) {
    case "hello": case "sync": return { type: m.type };
    case "reconnect": return m.device === undefined ? { type: "reconnect" } : typeof m.device === "string" && UUID.test(m.device) ? { type: "reconnect", device: m.device } : null;
    case "scan": return typeof m.on === "boolean" ? { type: "scan", on: m.on } : null;
    case "groups": return typeof m.on === "boolean" ? { type: "groups", on: m.on } : null;
    case "proxy.ask": return m.phone === null || (typeof m.phone === "string" && UUID.test(m.phone)) ? { type: "proxy.ask", phone: m.phone as string | null } : null;
    case "proxy.take": return typeof m.phone === "string" && UUID.test(m.phone) ? { type: "proxy.take", phone: m.phone } : null;
    case "claim": { if (typeof m.client !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(m.client)) return null; const c = parseClaim(m); return c ? { type: "claim", client: m.client, ...c } : null; }
    case "provision": return typeof m.device === "string" && UUID.test(m.device) ? { type: "provision", device: m.device, ...(m.fresh === true ? { fresh: true } : {}) } : null;
    case "command": {
      if (typeof m.device !== "string" || !UUID.test(m.device)) return null;
      const command = parseLightCommand(m.command);
      const t = m.together;
      if (t !== undefined && (!Array.isArray(t) || t.length < 2 || t.length > 64 || !t.every((d) => typeof d === "string" && UUID.test(d)) || !t.includes(m.device))) return null;
      return command ? { type: "command", device: m.device, command, ...(t ? { together: t as string[] } : {}) } : null;
    }
    default: return null;
  }
}

/** Reports of a change made here are ignored this long, so a slider does not jump back while the light catches up. */
export const REPORT_HOLD_MS = 1500;
