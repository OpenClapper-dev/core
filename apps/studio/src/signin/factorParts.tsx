/** What signing in and Settings › Security both show of a second factor (#544): the key of an authenticator app, the recovery codes, and what a wrong code says. */
import { useEffect, useState } from "preact/hooks";
import { Button, Checkbox, QrCode, Spinner } from "@openclapper/design";
import { inWords } from "@openclapper/model";
import { ApiError, startApp, type AppKey } from "../api";
import { toast } from "../hosts";
import { copyText, download } from "../pages";

/** The server's reason of a refusal, "" for none. */
export const reasonOf = (e: unknown): string => (e instanceof ApiError && typeof e.body.reason === "string" ? e.body.reason : "");
export const secondsOf = (e: unknown): number => (e instanceof ApiError && typeof e.body.retry_after === "number" ? e.body.retry_after : 60);
/** What stands under the field after a code was refused. `by`: where it came from. */
export function wrongCode(e: unknown, by: "mail" | "app" | "recovery"): string {
  const reason = reasonOf(e), left = e instanceof ApiError ? Number(e.body.left) : 0;
  if (reason === "limit") return `Too many tries. Try again ${inWords(secondsOf(e))}.`;
  if (reason === "tries") return "Too many wrong codes. Send a new one.";
  if (reason === "expired") return by === "mail" ? "This code is too old. Send a new one." : "This took too long. Start again.";
  if (reason !== "code") return (e as Error).message;
  if (by === "recovery") return "Not a recovery code of this account, or used before.";
  return by === "app" ? "Not the right code. Wait for the next one and try again." : `Not the right code. ${left} ${left === 1 ? "try" : "tries"} left.`;
}

const copy = (text: string, said: string) => void copyText(text).then(() => toast(said), () => toast("The browser did not let it be copied", { tone: "warning" }));

/** A new key for an authenticator app, asked for once per place. */
export function useAppKey(at: "step" | "security"): { app: AppKey | null; error: unknown } {
  const [app, setApp] = useState<AppKey | null>(null), [error, setError] = useState<unknown>(null);
  useEffect(() => { startApp(at).then(setApp, setError); }, [at]);
  return { app, error };
}
export const AppQr = ({ app }: { app: AppKey | null }) => (app ? <QrCode text={app.uri} label="QR code with the key for an authenticator app" /> : <span className="st-qrwait"><Spinner /></span>);
/** The key to type where nothing can be scanned. */
export const AppSecret = ({ app }: { app: AppKey | null }) => <div className="st-secret"><code>{app?.key.match(/.{1,4}/g)!.join(" ") ?? "…"}</code><Button size="sm" variant="quiet" icon="copy" label="Copy the key" disabled={!app} onClick={() => copy(app!.key, "Key copied")} /></div>;

/** The recovery codes, the one time they are shown. `onKept`: whether the person says they have them. */
export function RecoveryCodes({ codes, kept, onKept }: { codes: string[]; kept: boolean; onKept: (v: boolean) => void }) {
  const text = codes.join("\n");
  const save = () => { const url = URL.createObjectURL(new Blob([`OpenClapper recovery codes, ${location.host}\nEach signs in once, in place of a code.\n\n${text}\n`], { type: "text/plain" })); download(url, "openclapper-recovery-codes.txt"); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
  return (
    <>
      <p className="st-note">Shown this once. Each signs in once, in place of a code. Keep them where you keep passwords, not in your mailbox.</p>
      <ul className="st-codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <span className="st-inline"><Button icon="copy" onClick={() => copy(text, "Recovery codes copied")}>Copy</Button><Button icon="download" onClick={save}>Download</Button></span>
      <Checkbox checked={kept} onChange={onKept}>I have kept them</Checkbox>
    </>
  );
}
