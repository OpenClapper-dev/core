/** Whether an answer is the server's own: the rules, apart from the phone so they can be tested (net.ts asks, api.ts reads answers with them). */
export interface Answer { redirected?: boolean; url?: string; type: string | null }

/** A web page instead of the API: a Wi-Fi login page, or a login proxy in front of the server. Neither is the server, and neither means the session is gone. */
export const isWebPage = (a: Answer, api: string): boolean => !!a.redirected || (a.type ?? "").includes("text/html") || (!!a.url && !a.url.startsWith(api));

/** Whether this is what `GET /api/ping` answers: anything else on the way may say 200 too. */
export function isPing(a: Answer & { ok: boolean; body: unknown }, api: string): boolean {
  return a.ok && !isWebPage(a, api) && typeof a.body === "object" && a.body !== null && (a.body as { ok?: unknown }).ok === true;
}

/** How long the server may have been silent before it is asked again while everything seems fine. */
export const QUIET_MS = 45_000;
/** How long it may go without being asked although it answers other requests: only the question tells that it is on another release now. */
export const RELEASE_MS = 60_000;
/** Whether to ask now: always while it could not be reached, else once nothing was heard, or it was not asked, for a while. */
export const askNow = (online: boolean, heardAt: number, askedAt: number, now: number): boolean => !online || now - heardAt >= QUIET_MS || now - askedAt >= RELEASE_MS;
