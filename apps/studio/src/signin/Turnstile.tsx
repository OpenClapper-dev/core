/**
 * Cloudflare's Turnstile on a form (#749), where the installation has its keys: the widget is drawn by Cloudflare's own
 * script, loaded only then and only from there (developers.cloudflare.com/turnstile/get-started/client-side-rendering).
 */
import { useEffect, useRef } from "preact/hooks";
import { viewOf } from "@openclapper/design";
import { shownTheme } from "../theme";

interface Api { render(el: HTMLElement, o: Record<string, unknown>): string | undefined; remove(id: string): void }
type WithApi = Window & { turnstile?: Api };
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<Api> | null = null;
function load(view: WithApi): Promise<Api> {
  return (loading ??= new Promise<Api>((resolve, reject) => {
    const script = view.document.createElement("script");
    const fail = () => { loading = null; script.remove(); reject(new Error("Turnstile did not load")); };
    script.src = SCRIPT;
    script.onload = () => (view.turnstile ? resolve(view.turnstile) : fail());
    script.onerror = fail;
    view.document.head.append(script);
  }));
}

/** `onToken`: what the form sends; null while there is none, "" when there will be none. A token works once: a new `key` after each request. */
export function Turnstile({ siteKey, action, onToken }: { siteKey: string; action: "register" | "forgot"; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null), say = useRef(onToken);
  say.current = onToken;
  useEffect(() => {
    let id: string | undefined, api: Api | undefined, gone = false;
    load(viewOf(box.current!) as WithApi).then((a) => {
      if (gone) return;
      api = a;
      id = a.render(box.current!, { sitekey: siteKey, action, theme: shownTheme(), callback: (t: string) => say.current(t), "expired-callback": () => say.current(null), "error-callback": () => { say.current(""); return true; } });
    }, () => { if (!gone) say.current(""); });
    return () => { gone = true; if (id) api?.remove(id); };
  }, [siteKey, action]);
  return <div ref={box} className="st-turnstile" />;
}
