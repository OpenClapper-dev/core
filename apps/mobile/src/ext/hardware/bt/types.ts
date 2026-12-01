
/**
 * Lights (epic #206): the phone's side. "Fixture" because "device" already means this phone
 * (src/device.ts). A fixture is a light or the battery; its kind (packages/vocab/src/lighting.ts)
 * says what it can do, its driver how to reach it.
 */
export interface Fixture {
  id: string;
  label: string;
  kindId: string;
  /** Bluetooth address as Android reports it; NEEWER frames carry it too. */
  address: string;
  /** Set once a mesh fixture is provisioned (#212). */
  mesh: { networkId: string; unicast: number; elements: number } | null;
  createdAt: string;
  /** false until the Worker has acknowledged the PUT. */
  synced: boolean;
  /** Put to sleep in the Studio (#318): the proxy leaves it alone, no connection attempts. */
  asleep?: boolean;
}

/** One change to a fixture, and what it reports: shared with the Studio, which controls the lights through the proxy (#307). */
import type { LightCommand as Command, LightGroup, Telemetry } from "@openclapper/ext-hardware";
export type { Command, Telemetry };

/** One open Bluetooth connection, as ble/link.ts gives it to a driver (a fake one in tests). */
export interface Link {
  address: string;
  mtu: number;
  write(service: string, characteristic: string, bytes: Uint8Array, withResponse: boolean): Promise<void>;
  /** Resolves once notifications are on; the function turns them off. */
  notify(service: string, characteristic: string, cb: (bytes: Uint8Array) => void): Promise<() => void>;
  onDisconnect(cb: (error: unknown) => void): () => void;
  /** A characteristic's value (the camera's protocol version, #318); fake links in tests may leave it out. */
  read?(service: string, characteristic: string): Promise<Uint8Array>;
  close(): Promise<void>;
}

/**
 * A command waiting for a fixture. `together`: the fixtures of a flow's declared group that all get this same command
 * now (#518, fixture ids): only then may one message reach several of them. Without it the fixture gets its own.
 */
export interface Due { fixture: Fixture; cmd: Command; together?: readonly string[] }

/** A driver's live handle on one link. */
export interface Session {
  send(fixture: Fixture, cmd: Command): Promise<void>;
  /**
   * One write for the command in turn that may serve other fixtures of the link too (#426: a mesh group reaches
   * several lights at the same moment). `heads`: the first waiting command of every other fixture. Returns the
   * commands that are done; one left out is offered again (it needs another write, or was not part of this one).
   * With it, the hub writes through rounds instead of `send`.
   */
  round?(turn: Due, heads: readonly Due[]): Promise<readonly Due[]>;
  /**
   * The sets of fixtures the flows in use declare as groups (#518; the whole list, empty when none): get ready to reach
   * each set at once. Resolves when that is done, or after `timeoutMs`; the commands work either way.
   */
  prepare?(sets: Fixture[][], timeoutMs: number): Promise<void>;
  /** The groups it reaches several fixtures through at once (#514), for showing them: fixture ids, and which listen now. */
  groups?(): LightGroup[];
  close(): Promise<void>;
}

/** How a family of fixtures is reached: one file per driver in fixtures/drivers (#209 on). */
export interface Driver {
  id: string;
  /**
   * Which connection serves the fixture: its own address (GATT), or one per mesh network
   * ("mesh:<networkId>"), shared by every light of that network through one proxy node.
   */
  linkKey(fixture: Fixture): string;
  /**
   * Pause between two writes on one link; a newer command of the same op replaces a queued one. `gatherMs`: a
   * command waits this long first, so the commands of one moment for several fixtures can share a write (`Session.round`).
   */
  rate: { minIntervalMs: number; gatherMs?: number };
  /** Addresses to try for a link, best first (a mesh link can use any node of its network). */
  addressesFor(linkKey: string, fixtures: Fixture[]): string[];
  open(link: Link, fixtures: Fixture[], sink: (fixtureId: string, t: Telemetry) => void): Promise<Session>;
  /**
   * Fixtures that report on their own (a mesh asks every light when it connects, and polls): one not
   * heard within `firstMs` of the link coming up, or for `staleMs` since, shows as silent (#318).
   */
  answers?: { firstMs: number; staleMs: number };
  /**
   * The white frame carries the intensity (Sidus, NEEWER): an intensity for a fixture whose white command is
   * still queued goes out inside it, one write instead of two (#426: a white fade on lights sharing a link).
   */
  whiteCarriesIntensity?: boolean;
}
