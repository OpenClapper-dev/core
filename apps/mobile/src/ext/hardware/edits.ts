import type { HardwareBody } from "@openclapper/ext-hardware";

/**
 * The switches of a device that take effect on this phone at once and reach the server when it answers (Sleep #426,
 * Keep on #629): the rules, apart from the phone so they can be tested. An edit holds only what was changed here.
 */
export interface DeviceEdit { asleep?: boolean; keepOn?: boolean }
/** What this phone changed and has not sent yet, by device id. */
export type DeviceEdits = Record<string, DeviceEdit>;

/** The waiting changes with one more: the last value of a switch counts, the device's other switch stays waiting. */
export const withEdit = (all: DeviceEdits, id: string, change: DeviceEdit): DeviceEdits => ({ ...all, [id]: { ...all[id], ...change } });

/** A device's body with a waiting change over it (the same body when it changes nothing); Keep on off is stored as absent. */
export function applyEdit(body: HardwareBody, edit: DeviceEdit | undefined): HardwareBody {
  const asleep = edit?.asleep ?? body.asleep, keepOn = edit?.keepOn ?? !!body.keepOn;
  if (asleep === body.asleep && keepOn === !!body.keepOn) return body;
  const { keepOn: _was, ...rest } = body;
  return { ...rest, asleep, ...(keepOn ? { keepOn: true } : {}) };
}

/** The waiting changes once `sent` was answered: a switch changed again on the way stays waiting. */
export function settled(all: DeviceEdits, id: string, sent: DeviceEdit): DeviceEdits {
  const { [id]: mine, ...others } = all;
  const left = Object.fromEntries(Object.entries(mine ?? {}).filter(([k, v]) => sent[k as keyof DeviceEdit] !== v));
  return Object.keys(left).length ? { ...others, [id]: left } : others;
}

/** What the phone says when the server refuses a change (`gone`: the device was deleted meanwhile). */
export function refusedText(name: string, edit: DeviceEdit, gone: boolean): string {
  const what = [edit.keepOn !== undefined && "Keep on", edit.asleep !== undefined && (edit.asleep ? "Sleep" : "Wake")].filter(Boolean).join(" and ");
  return gone ? `${name} is gone: ${what} not saved` : `${what} not saved for ${name}, it is set back. Try again.`;
}
