import { bytes } from "./crypto.ts";

/**
 * Access layer (Mesh Profile 1.0.1 §3.7, §4.3): opcodes and the configuration messages the
 * phone needs to set a provisioned light up (#212). Light control itself is the Telink 0x26
 * message (#213), a one-byte opcode like AppKey Add.
 */
export const OP = {
  APPKEY_ADD: 0x00,
  COMPOSITION_DATA_STATUS: 0x02,
  APPKEY_STATUS: 0x8003,
  COMPOSITION_DATA_GET: 0x8008,
  GENERIC_LEVEL_SET_UNACK: 0x8207,
  GENERIC_LEVEL_STATUS: 0x8208,
  LIGHTNESS_GET: 0x824b,
  LIGHTNESS_SET_UNACK: 0x824d,
  LIGHTNESS_STATUS: 0x824e,
  MODEL_SUB_ADD: 0x801b,
  MODEL_SUB_DELETE: 0x801c,
  MODEL_SUB_DELETE_ALL: 0x801d,
  MODEL_SUB_STATUS: 0x801f,
  MODEL_APP_BIND: 0x803d,
  MODEL_APP_STATUS: 0x803e,
  TELINK: 0x26,
} as const;

/** 1-byte opcodes are below 0x7f; 2-byte ones start with 0b10; vendor opcodes (0b11) are 3 bytes. */
export function encodeOpcode(op: number): number[] {
  if (op < 0x7f) return [op];
  if (op >= 0x8000 && op <= 0xbfff) return [op >> 8, op & 0xff];
  throw new Error(`opcode 0x${op.toString(16)} not supported`);
}

export const accessPdu = (op: number, params: Uint8Array | number[] = []) => bytes(encodeOpcode(op), params);

export interface Access { opcode: number; params: Uint8Array }

/** Vendor opcodes come back as op << 16 | company (as on the air: opcode byte, then the company id). */
export function parseAccess(pdu: Uint8Array): Access | null {
  if (!pdu.length) return null;
  const top = pdu[0] >> 6;
  if (top < 2) return pdu[0] === 0x7f ? null : { opcode: pdu[0], params: pdu.subarray(1) };
  if (top === 2) return pdu.length >= 2 ? { opcode: (pdu[0] << 8) | pdu[1], params: pdu.subarray(2) } : null;
  return pdu.length >= 3 ? { opcode: (pdu[0] << 16) | (pdu[1] << 8) | pdu[2], params: pdu.subarray(3) } : null;
}

const le16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
const rd16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);

/** Two 12-bit key indexes in three bytes, NetKey index first (§4.3.1.1). */
export const packKeyIndexes = (netKeyIndex: number, appKeyIndex: number) => {
  const v = (netKeyIndex & 0xfff) | ((appKeyIndex & 0xfff) << 12);
  return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff];
};

export const appKeyAdd = (netKeyIndex: number, appKeyIndex: number, appKey: Uint8Array) => accessPdu(OP.APPKEY_ADD, bytes(packKeyIndexes(netKeyIndex, appKeyIndex), appKey));
export const compositionDataGet = (page = 0) => accessPdu(OP.COMPOSITION_DATA_GET, [page]);

/** A model: SIG ones by 16-bit id, vendor ones with their company id. */
export type ModelId = { sig: number } | { company: number; model: number };

export const modelAppBind = (elementAddress: number, appKeyIndex: number, m: ModelId) =>
  accessPdu(OP.MODEL_APP_BIND, bytes(le16(elementAddress), le16(appKeyIndex), "sig" in m ? le16(m.sig) : [...le16(m.company), ...le16(m.model)]));

export interface Composition {
  cid: number; pid: number; vid: number; crpl: number; features: number;
  elements: { location: number; models: ModelId[] }[];
}

/** Composition Data page 0 (after the page byte). */
export function parseComposition(d: Uint8Array): Composition | null {
  if (d.length < 10) return null;
  const c: Composition = { cid: rd16(d, 0), pid: rd16(d, 2), vid: rd16(d, 4), crpl: rd16(d, 6), features: rd16(d, 8), elements: [] };
  let o = 10;
  while (o + 4 <= d.length) {
    const location = rd16(d, o), numS = d[o + 2], numV = d[o + 3];
    o += 4;
    if (o + numS * 2 + numV * 4 > d.length) return null;
    const models: ModelId[] = [];
    for (let i = 0; i < numS; i++, o += 2) models.push({ sig: rd16(d, o) });
    for (let i = 0; i < numV; i++, o += 4) models.push({ company: rd16(d, o), model: rd16(d, o + 2) });
    c.elements.push({ location, models });
  }
  return c;
}

const CONFIG_SERVER = 0x0000, CONFIG_CLIENT = 0x0001;

/**
 * Every model to bind the AppKey to: all of them except the configuration models, which only take
 * the device key. The lights' 0x26 messages reach a vendor model, so binding everything is the
 * safe choice (MeshDeck and the Telink SDK do the same).
 */
export function bindTargets(c: Composition, primary: number): { element: number; model: ModelId }[] {
  return c.elements.flatMap((e, i) => e.models
    .filter((m) => !("sig" in m && (m.sig === CONFIG_SERVER || m.sig === CONFIG_CLIENT)))
    .map((model) => ({ element: primary + i, model })));
}

/** Status of AppKey Add / Model App Bind / a subscription change: 0 = success (§4.3.5). */
export const statusOf = (a: Access) => (a.opcode === OP.APPKEY_STATUS || a.opcode === OP.MODEL_APP_STATUS || a.opcode === OP.MODEL_SUB_STATUS ? a.params[0] : null);

/**
 * Group addresses (§3.4.2.4) and a model's subscription list (§4.3.2.19 on, #426): a light acts on a message to a
 * group address once one of its models subscribes to it, so one message reaches several lights at the same moment.
 * The maker's app (Sidus Link 2.0.50) subscribes the generic on/off server, and the light lightness server when it
 * sits on another element; the Telink light command (0x26) to that address then reaches the light.
 */
export const GENERIC_ONOFF_SERVER = 0x1000, LIGHT_LIGHTNESS_SERVER = 0x1300;
export const isGroupAddress = (a: number) => a >= 0xc000 && a <= 0xfeff;
const modelBytes = (m: ModelId) => ("sig" in m ? le16(m.sig) : [...le16(m.company), ...le16(m.model)]);

export const modelSubscriptionAdd = (elementAddress: number, address: number, m: ModelId) =>
  accessPdu(OP.MODEL_SUB_ADD, bytes(le16(elementAddress), le16(address), modelBytes(m)));
export const modelSubscriptionDelete = (elementAddress: number, address: number, m: ModelId) =>
  accessPdu(OP.MODEL_SUB_DELETE, bytes(le16(elementAddress), le16(address), modelBytes(m)));
/** Empties the model's list: what the light listens to is then only what the phone adds from here on. */
export const modelSubscriptionDeleteAll = (elementAddress: number, m: ModelId) =>
  accessPdu(OP.MODEL_SUB_DELETE_ALL, bytes(le16(elementAddress), modelBytes(m)));

/**
 * A transition time (Mesh Model §3.1.3): 6 bits of steps and 2 bits of step length (0.1 s, 1 s, 10 s, 10 min), the
 * shortest step length that holds `ms`, rounded to a step. Up to 6.2 s in tenths, up to 62 s in seconds.
 */
export function transitionTime(ms: number): number {
  const units = [100, 1000, 10_000, 600_000];
  for (let r = 0; r < units.length; r++) {
    const steps = Math.round(ms / units[r]);
    if (steps <= 62) return (r << 6) | steps;
  }
  return (3 << 6) | 62;
}

/**
 * Standard lightness changes with a transition (#426, a test on the MC): Light Lightness Set Unacknowledged (§6.3.1.3,
 * lightness 0–65535) or Generic Level Set Unacknowledged (§3.2.2.3, level −32768–32767), each with a transaction id
 * (a repeat with the same one within 6 s counts as the same message), the transition time and no delay.
 */
export function lightnessSet(level: number, tid: number, ms: number) {
  const v = Math.round(Math.min(1, Math.max(0, level)) * 0xffff);
  return accessPdu(OP.LIGHTNESS_SET_UNACK, [...le16(v), tid & 0xff, transitionTime(ms), 0]);
}
export function genericLevelSet(level: number, tid: number, ms: number) {
  const v = Math.round(Math.min(1, Math.max(0, level)) * 0xffff) - 0x8000;
  return accessPdu(OP.GENERIC_LEVEL_SET_UNACK, [...le16(v & 0xffff), tid & 0xff, transitionTime(ms), 0]);
}
export const lightnessGet = () => accessPdu(OP.LIGHTNESS_GET);

/** The configuration statuses the phone acts on (§4.3.5). */
export const CONFIG_STATUS = { SUCCESS: 0x00, INVALID_MODEL: 0x02, INSUFFICIENT_RESOURCES: 0x05 } as const;
