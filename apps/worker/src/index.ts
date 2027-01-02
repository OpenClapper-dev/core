/**
 * OpenClapper API Worker.
 * Every request except signing in needs a user: a session from the auth provider
 * (`@openclapper/auth-provider`, first-party.ts by default). The routes are in routes.ts.
 */
import { shutFor } from "@openclapper/model";
import { hiddenAmong } from "./gate.ts";
import { MAX_NAMED, rootChanged } from "./live.ts";
import { provider } from "@openclapper/auth-provider";
import { HttpError, json, type MailEnv, type PhoneEnv } from "@openclapper/service-kit";
import { purgeExpired } from "./files.ts";
import type { Identity } from "./authn/provider.ts";
import { purgeLimits } from "./authn/limits.ts";
import { purgeExpiredSessions } from "./authn/sessions.ts";
import { purgeTokens } from "./authn/tokens.ts";
import { purgeSteps } from "./authn/factors.ts";
import { assetLinks } from "./authn/place.ts";
import type { SecretsEnv } from "./authn/secrets.ts";
import type { TurnstileEnv } from "./authn/turnstile.ts";
import { purgeRegistrations, tellOperator } from "./authn/waiting.ts";
import { isPublic, publicRouter, router } from "./routes.ts";
import { snapshotStorage } from "./storage-stats.ts";
import { loadTenant, type Tenant } from "./tenancy.ts";

/** What mail (packages/service-kit, mail.ts), Turnstile, authenticator apps (authn/secrets.ts) and passkeys in the phone app (authn/place.ts) need is optional: without it, what depends on it is off (#749, #544). */
export interface Env extends MailEnv, TurnstileEnv, SecretsEnv, PhoneEnv {
  DB: D1Database;
  SHOTS_BUCKET: R2Bucket;
  /** Live layout preview rooms, one per user (preview.ts, issue #50). */
  PREVIEW: DurableObjectNamespace<import("./link.ts").PreviewRoom>;
  LIVE: DurableObjectNamespace<import("./live.ts").LiveRoom>;
  /** PBKDF2 iterations for new password hashes (password.ts); default and maximum 100 000. */
  PBKDF2_ITERATIONS?: string;
  /** Which instance this is when it is not production ("staging"): shown by the Studio so the two are never mixed up. */
  INSTANCE_LABEL?: string;
  /** Where the sign-up form's link "Privacy" leads; unset, there is none. */
  PRIVACY_URL?: string;
}

export { PreviewRoom } from "./link.ts";
export { LiveRoom } from "./live.ts";

export interface Ctx {
  request: Request;
  env: Env;
  url: URL;
  identity: Identity;
  tenant: Tenant;
  /** The roots this request may change, noted by the access checks (tenancy.ts `touch`). */
  touched?: Set<string>;
  /**
   * The files a write changed, when it changed nothing but their own records (files.ts `changedOnly`): the root's
   * room then names them, and its watchers read those files instead of the whole root (#599).
   */
  only?: Set<string>;
}

/** A session, everywhere: local development signs in too (dev@localhost, `make init`), so it behaves like production. */
const identify = (request: Request, env: Env): Promise<Identity | null> => provider.identify(request, env);

/**
 * CSRF guard on top of SameSite=Lax: a change sent by another site's page (the browser says so in
 * Sec-Fetch-Site) is refused when it would ride on the Studio's cookie. A bearer token cannot be
 * sent by a foreign page, so the phone's requests (which carry no such header anyway) pass.
 */
function crossSiteWithCookie(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  if (request.headers.get("Authorization")?.startsWith("Bearer ")) return false;
  return request.headers.get("Sec-Fetch-Site") === "cross-site";
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    try {
      // Read by Google for Android, without a user (#544).
      if (url.pathname === "/.well-known/assetlinks.json") { const links = assetLinks(env); return links ? json(links) : json({ error: "not found" }, 404); }
      if (crossSiteWithCookie(request)) throw new HttpError(403, "cross-site request refused");
      if (isPublic(url.pathname)) return await publicRouter.handle(request.method, url.pathname, { request, env, url, waitUntil: (work) => ctx.waitUntil(work) });
      const identity = await identify(request, env);
      if (!identity) { const reason = await provider.whyNot?.(request, env); return json({ error: "unauthorized", ...(reason ? { reason } : {}) }, 401); }
      if (request.method !== "GET" && request.method !== "HEAD") {
        // Adding photos is its own capability: a provider may allow changes and still refuse more storage.
        const capability = request.method === "PUT" && url.pathname.startsWith("/api/photos/") ? "upload" : "write";
        if (!(await provider.allow(identity, capability, env))) throw new HttpError(403, "not allowed for this account");
      }
      const tenant = await loadTenant(env, identity.userId);
      const touched = new Set<string>(), only = new Set<string>();
      const res = await router.handle(request.method, url.pathname, { request, env, url, identity, tenant, touched, only });
      // A write that went through: the roots it changed hear it, so open clients read them again (#426). Taking or
      // renewing an edit lock is not a change of the files. A write that named the files it changed (one root's, a
      // few) is told with them (#599).
      if (request.method !== "GET" && request.method !== "HEAD" && res.status < 400 && touched.size && !url.pathname.endsWith("/lock")) {
        const files = touched.size === 1 && only.size > 0 && only.size <= MAX_NAMED ? [...only] : null;
        // Those that are not there for everybody are said to be, so the room names them only to who sees them.
        const quiet = files ? await hiddenAmong(env, files, shutFor([])) : [];
        await Promise.all([...touched].map((root) => rootChanged(env, root, files, quiet)));
      }
      return res;
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("unhandled", err);
      return json({ error: "internal error" }, 500);
    }
  },
  /**
   * Hourly (wrangler.jsonc triggers): tell the operator who registered since the last mail. Once a day, at 3 UTC: empty
   * what has been in the recycle bin for 30 days, drop expired sessions, links and registrations, snapshot storage for
   * the admin board. One trigger for both, since an account has few. Each job on its own: one failing never stops the others.
   */
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(tellOperator(env, null).catch((err) => console.error("registration notice failed", err)));
    if (new Date(event.scheduledTime).getUTCHours() !== 3) return;
    ctx.waitUntil(purgeRegistrations(env).then((n) => console.log(`registrations: deleted ${n} unconfirmed or rejected`)));
    ctx.waitUntil(Promise.all([purgeTokens(env), purgeLimits(env), purgeSteps(env)]));
    ctx.waitUntil(purgeExpired(env).then((n) => console.log(`recycle bin: purged ${n} file(s)`)));
    ctx.waitUntil(purgeExpiredSessions(env).then((n) => console.log(`sessions: purged ${n} expired`)));
    ctx.waitUntil(snapshotStorage(env).then(
      (s) => console.log(`storage: ${s.day} ${s.bytes} bytes in ${s.objects} objects, ${s.workspaces} workspace(s)`),
      (err) => console.error("storage snapshot failed", err),
    ));
  },
} satisfies ExportedHandler<Env>;
