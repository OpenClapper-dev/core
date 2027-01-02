import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Button } from "../actions/Button";
import { PasswordInput } from "../forms/PasswordInput";
import { TextInput } from "../forms/TextInput";
import { FormField } from "../layout/FormField";
import { BootOr, BootPanel, type BootPanelProps } from "./BootPanel";

/** The sign-in boot screen. `notice`: what signing in answered, above the fields; `links`: registering, a new password. */
export interface SignInProps extends Omit<BootPanelProps, "onSubmit" | "children" | "sub" | "wide"> {
  /** What is wrong with the email and the password. */
  error?: ComponentChildren;
  loading?: boolean;
  onSubmit?: (v: { email: string; password: string }) => void;
  /** A passkey in place of both, where the browser can: `first` puts its button before the form, in a browser that made one. The browser may also offer passkeys under the email field by itself. */
  passkey?: { onUse: () => void; first?: boolean; loading?: boolean };
}

export function SignIn({ error, loading, onSubmit, passkey, ...rest }: SignInProps) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const key = passkey && <Button variant={passkey.first ? "primary" : "secondary"} icon="key" loading={passkey.loading} disabled={loading} onClick={passkey.onUse}>Sign in with a passkey</Button>;
  return (
    <BootPanel sub="Sign in to the Studio" onSubmit={() => onSubmit?.({ email, password: pw })} {...rest}>
      {passkey?.first && <>{key}<BootOr /></>}
      <FormField label="Email" htmlFor="oc-signin-email"><TextInput id="oc-signin-email" type="email" autoComplete={passkey ? "username webauthn" : "username"} value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="oc-signin-pw" error={error}><PasswordInput id="oc-signin-pw" autoComplete="current-password" invalid={!!error} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Button variant={passkey?.first ? "secondary" : "primary"} type="submit" loading={loading}>Sign in</Button>
      {passkey && !passkey.first && <><BootOr />{key}</>}
    </BootPanel>
  );
}
