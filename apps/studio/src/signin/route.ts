/**
 * The addresses of the pages before one is signed in (#749). The links of the
 * mails lead to two of them, and the phone app opens one (`open`, #544); the token stands behind the #, so it is in no request and in no Referer.
 */
export type Entry = { page: "register" } | { page: "forgot" } | { page: "confirm" | "reset" | "open"; token: string };

/** The page a hash addresses, or null: none of them (the desktop's own, routeBridge.ts). */
export function entryOf(hash: string): Entry | null {
  const [page, token = ""] = hash.replace(/^#\/?/, "").split("/");
  if (page === "register" || page === "forgot") return { page };
  return page === "confirm" || page === "reset" || page === "open" ? { page, token } : null;
}
/** Seconds as m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
