/**
 * Whether the app and the server are on the same release: the rules, apart from the phone so they can be tested
 * (net.ts asks the server and keeps what it said, shell/VersionGate.tsx shows it; docs/features/offline.md).
 */

/** The server's release, when it is another one than the app's. */
export interface OtherRelease { server: string }
/** What a server without a version is called. */
const UNKNOWN = "unknown";

/** Reads the answer of `GET /api/ping`: null when it is on exactly the app's version. */
export function otherRelease(ping: unknown, app: string): OtherRelease | null {
  const v = (ping as { version?: unknown } | null)?.version, server = typeof v === "string" && v ? v : UNKNOWN;
  return server === app ? null : { server };
}
/** What was seen before, for this app: one that was updated to the server's version since is no longer another release. */
export const stillOther = (seen: OtherRelease | null, app: string): OtherRelease | null => (seen && seen.server !== app ? seen : null);

const parts = (v: string) => (/^\d+\.\d+\.\d+/.exec(v)?.[0] ?? "").split(".").map(Number);
/** Which of the two is behind; null when their versions do not say. */
export function behind(server: string, app: string): "app" | "server" | null {
  const s = parts(server), a = parts(app);
  if (s.length !== 3 || a.length !== 3) return null;
  const i = s.findIndex((n, k) => n !== a[k]);
  return i < 0 ? null : s[i] > a[i] ? "app" : "server";
}
