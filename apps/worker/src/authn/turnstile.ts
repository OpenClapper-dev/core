/**
 * Cloudflare Turnstile on the forms anybody can send (#749), when the installation has both of its keys. The server asks
 * Siteverify about the token of the widget: single use, five minutes, at most 2048 characters
 * (developers.cloudflare.com/turnstile/get-started/server-side-validation). No clear yes is a no.
 */
import { appUrl, isLocal, type MailEnv } from "@openclapper/service-kit";

export interface TurnstileEnv extends Pick<MailEnv, "APP_URL"> { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string }
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The key the widget is drawn with; null: no Turnstile here. */
export const siteKey = (env: TurnstileEnv): string | null => (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : null);

/** Whether the request passed, for the form (`action`) it was solved in; always, where the installation has no Turnstile. */
export async function passed(env: TurnstileEnv, request: Request, token: unknown, action: "register" | "forgot"): Promise<boolean> {
  if (!siteKey(env)) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const ip = request.headers.get("CF-Connecting-IP");
    const res = await fetch(SITEVERIFY, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, ...(ip ? { remoteip: ip } : {}) }) });
    if (!res.ok) throw new Error(`siteverify ${res.status}`);
    const r = (await res.json()) as { success?: boolean; hostname?: string; action?: string; "error-codes"?: string[] };
    const asked = new URL(request.url).hostname;
    // Cloudflare's testing keys answer with a hostname of their own and no action.
    const ours = isLocal(env, asked) || (r.action === action && (r.hostname === appUrl(env, asked)?.hostname || r.hostname === asked));
    if (r.success !== true || !ours) console.warn(`turnstile: refused (${r["error-codes"]?.join(", ") || "another page's token"})`);
    return r.success === true && ours;
  } catch (e) {
    console.error(`turnstile: ${(e as Error).message}`);
    return false;
  }
}
