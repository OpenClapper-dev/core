/** The phone app as the installation's settings name it (#544): what its passkeys need. The app Worker uses it, the admin board says whether it is set. */
export interface PhoneEnv {
  /** The app's package names and the SHA-256 fingerprints of the certificates that sign it, several separated by commas; both or nothing. */
  ANDROID_PACKAGE?: string;
  ANDROID_CERT_SHA256?: string;
}
const list = (v: string | undefined) => (v ?? "").split(/[\s,;]+/).filter(Boolean);
/** Null: one of them is missing or cannot be read. Fingerprints come back as "AA:BB:…". */
export function phoneApp(env: PhoneEnv): { packages: string[]; certificates: string[] } | null {
  const packages = list(env.ANDROID_PACKAGE), certificates = list(env.ANDROID_CERT_SHA256).map((c) => c.replaceAll(":", "").toUpperCase());
  const good = packages.length > 0 && certificates.length > 0 && packages.every((p) => /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(p)) && certificates.every((c) => /^[0-9A-F]{64}$/.test(c));
  return good ? { packages, certificates: certificates.map((c) => c.match(/../g)!.join(":")) } : null;
}
