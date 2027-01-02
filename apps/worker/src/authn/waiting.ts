/**
 * The installation's settings for registration as the app Worker reads them (the operator sets them in the admin plane),
 * the mail that tells the operator who waits, and the end of registrations nobody confirmed or that were rejected (#749).
 */
import { readRegistration, REGISTRATION, REGISTRATION_KEY, type RegistrationSettings } from "@openclapper/model";
import { mails, post, postOf, type Asked, type MailEnv } from "@openclapper/service-kit";
import { until } from "./tokens.ts";

type WaitingEnv = MailEnv & { DB: D1Database };
/** When the operator was last told, in `admin_settings` beside the settings. */
const NOTICED = "registration_noticed";
/** Where the operator's board is: the admin plane writes it down with the settings, since only it knows. */
const ADMIN_URL = "admin_url";

const setting = (env: WaitingEnv, key: string) => env.DB.prepare("SELECT value FROM admin_settings WHERE key = ?1").bind(key).first<{ value: string }>().then((r) => r?.value ?? null);
export const registration = async (env: WaitingEnv): Promise<RegistrationSettings> => readRegistration(await setting(env, REGISTRATION_KEY));

/**
 * Tells the operator who waits, if they want that and someone came since the last mail: at most one an hour, so this runs
 * when an address is confirmed and every hour (`asked` is null then: there is no request). Who claims the hour sends; a mail that fails gives it back.
 */
export async function tellOperator(env: WaitingEnv, asked: Asked): Promise<boolean> {
  const by = postOf(env, asked), { notify, notify_to } = await registration(env);
  if (!by || !notify || !notify_to) return false;
  const last = (await setting(env, NOTICED)) ?? "", now = until(0);
  if (last > until(-REGISTRATION.noticeEvery)) return false;
  const { results: list } = await env.DB.prepare("SELECT email, name, confirmed_at FROM users WHERE status = 'pending' ORDER BY confirmed_at").all<{ email: string; name: string | null; confirmed_at: string }>();
  if (!list.some((p) => p.confirmed_at > last)) return false;
  const claim = await env.DB.prepare("INSERT INTO admin_settings (key, value, updated_at) VALUES (?1, ?2, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE value = ?3").bind(NOTICED, now, last).run();
  if (!claim.meta.changes) return false;
  if (await post(by, mails.waiting(by, notify_to, list, (await setting(env, ADMIN_URL)) ?? ""))) return true;
  await env.DB.prepare("UPDATE admin_settings SET value = ?2 WHERE key = ?1 AND value = ?3").bind(NOTICED, last, now).run();
  return false;
}

/** Daily cron: accounts nobody confirmed for 7 days, and rejected ones after 30, go for good; the audit trail keeps what the operator did, without the address. */
export async function purgeRegistrations(env: WaitingEnv): Promise<number> {
  const rejected = until(-REGISTRATION.keepRejected);
  const done = await env.DB.batch([
    env.DB.prepare("UPDATE admin_audit SET target_email = NULL WHERE target_user_id IN (SELECT id FROM users WHERE status = 'rejected' AND rejected_at <= ?1)").bind(rejected),
    env.DB.prepare("DELETE FROM users WHERE (status = 'rejected' AND rejected_at <= ?1) OR (status = 'unconfirmed' AND created_at <= ?2)").bind(rejected, until(-REGISTRATION.keepUnconfirmed)),
  ]);
  return done[1].meta.changes ?? 0;
}
