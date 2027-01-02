/** What the pages before one is signed in share (#749, #544): the panel, where they lead, what a refusal says, a wait that counts down. */
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Banner, BootPanel, Link, type BootPanelProps } from "@openclapper/design";
import { inWords } from "@openclapper/model";
import { ApiError, fetchSignInOptions, type SignInOptions } from "../api";
import { envOf, useInstance } from "../instance";
import { main } from "../pages";

export const Page = (p: BootPanelProps) => <BootPanel env={envOf(useInstance())} {...p} />;
/** Leaves for another of these pages; said also where the address is that already, since a used link gave up its own. */
export const go = (hash: string) => { if (main.location.hash === hash) main.dispatchEvent(new HashChangeEvent("hashchange")); else main.location.hash = hash; };
export const ToSignIn = () => <Link href="#/" onClick={(e) => { e.preventDefault(); go("#/"); }}>Sign in</Link>;
/** Takes the token of a link out of the address, once it was used. */
export const forgetToken = () => main.history.replaceState(main.history.state, "", `${main.location.pathname}${main.location.search}#/`);

/** What this installation offers here; null while it is asked, nothing of it when it cannot be. */
export function useOptions(): SignInOptions | null {
  const [o, set] = useState<SignInOptions | null>(null);
  useEffect(() => { fetchSignInOptions().then(set, () => set({ registration: false, reset: false, turnstile: null, privacy: null, passkeys: null })); }, []);
  return o;
}

export const Limit = ({ seconds }: { seconds: number }) => <Banner tone="danger" title="Too many tries">Try again {inWords(seconds)}.</Banner>;
export const Spent = () => <Banner tone="warning" title="No more mails to this address today">Look in the spam folder, or try again tomorrow.</Banner>;
/** What a refusal of the public routes says above the form (docs/api.md); a text that is not one of theirs as it is. */
export function refusal(e: unknown): ComponentChildren {
  const b = e instanceof ApiError ? e.body : {}, seconds = typeof b.retry_after === "number" ? b.retry_after : 60;
  if (b.reason === "limit" || b.reason === "wait") return <Limit seconds={seconds} />;
  if (b.reason === "spent") return <Spent />;
  if (b.reason === "person") return <Banner tone="warning" title="Could not check that you are a person">Reload the page and try again.</Banner>;
  if (b.reason === "closed") return <Banner tone="warning" icon="hourglass" title="Registration is closed for the moment">Too many people wait for approval. Try again in a few days.</Banner>;
  return <Banner tone="danger" title="That did not work">{(e as Error).message}</Banner>;
}

/** The seconds left of a wait, counted down by the clock, so that a page in the background is right when one comes back. */
export function useLeft(wait: number): [number, (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + wait * 1000), [, tick] = useState(0), left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  useEffect(() => { if (left <= 0) return; const t = main.setTimeout(() => tick((n) => n + 1), 1000); return () => main.clearTimeout(t); });
  return [left, (seconds) => setUntil(Date.now() + seconds * 1000)];
}

