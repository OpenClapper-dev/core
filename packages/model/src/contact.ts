/**
 * Phone numbers and e-mail addresses as property values (#743): checked loosely, since a number is written the way its
 * owner writes it, and kept as written; only the link that calls is brought into one form.
 */
export const MAX_PHONE = 40;
export const MAX_EMAIL = 254;

/** A number somebody can call: digits with what people put between them, a plus only in front. */
export const isPhone = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_PHONE && /^\+?[\d\s()/.\-–]+$/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 3;
/** Something before and after one @, without spaces: whether mail arrives there only a mail says. */
export const isEmail = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_EMAIL && /^[^\s@<>",;:]+@[^\s@<>",;:]+$/.test(v);

/** The link that calls a number: its digits only. The "(0)" some write behind a country's code is not dialled. */
export function telLink(phone: string): string {
  const t = phone.trim(), abroad = t.startsWith("+");
  return `tel:${abroad ? "+" : ""}${(abroad ? t.replace(/\(0\)/, "") : t).replace(/\D/g, "")}`;
}
/** The link that writes to an address. */
export const mailLink = (email: string): string => `mailto:${email.trim().split("@").map(encodeURIComponent).join("@")}`;
/** The link a value of one of the two field types opens. */
export const contactLink = (field: "phone" | "email", v: string): string => (field === "phone" ? telLink(v) : mailLink(v));
