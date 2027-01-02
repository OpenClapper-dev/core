/**
 * The addresses of the pages before one is signed in (#749), and how long something takes, in words. The links of the
 * mails lead to two of them; the token stands behind the #, so it is in no request and in no Referer.
 */
export type Entry = { page: "register" } | { page: "forgot" } | { page: "confirm" | "reset"; token: string };

/** The page a hash addresses, or null: none of them (the desktop's own, routeBridge.ts). */
export function entryOf(hash: string): Entry | null {
  const [page, token = ""] = hash.replace(/^#\/?/, "").split("/");
  if (page === "register" || page === "forgot") return { page };
  return page === "confirm" || page === "reset" ? { page, token } : null;
}
/** Seconds as m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** "in 15 minutes", "in 3 hours"; rounded up, so that trying again then works. */
export function inWords(seconds: number): string {
  const minutes = Math.ceil(seconds / 60), hours = Math.ceil(seconds / 3600);
  return minutes < 90 ? `in ${minutes} minute${minutes === 1 ? "" : "s"}` : `in ${hours} hours`;
}
