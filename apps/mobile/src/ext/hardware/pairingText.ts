import type { ProvisionStage } from "@openclapper/ext-hardware";
import { ProvisioningError } from "./bt/mesh/provision.ts";

/** A pairing failure whose message is already the sentence to show, on the phone and in the Studio. */
export class PairingError extends Error {}

const AGAIN = "Switch the light off and on, keep it close to the phone, then try again.";

/**
 * What a failed pairing says: one plain sentence with what to do. What the protocol answered stays out of it;
 * the caller writes the error itself to the debug log.
 */
export function pairingFailure(e: unknown, stage: ProvisionStage | null): string {
  if (e instanceof PairingError) return e.message;
  if (e instanceof ProvisioningError) {
    if (e.stop === "unsupported") return "This light cannot be paired with OpenClapper.";
    return e.stop === "silent" ? `The light stopped answering. ${AGAIN}` : `Pairing failed. ${AGAIN}`;
  }
  // The server's answer (ApiError, not imported: this file runs in the tests): the light did nothing wrong.
  if (e instanceof Error && "status" in e && "body" in e) return "Pairing failed: the server did not store the light. Check the connection, then try again.";
  // The light is in the network already; only the second half is missing, and that can be repeated.
  if (stage === "reconnect" || stage === "configure") return "The light is paired, but not set up yet. Keep it on and close to the phone, then run setup again.";
  return `Pairing failed. ${AGAIN}`;
}
