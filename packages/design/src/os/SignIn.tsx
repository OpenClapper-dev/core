import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Button } from "../actions/Button";
import { PasswordInput } from "../forms/PasswordInput";
import { TextInput } from "../forms/TextInput";
import { FormField } from "../layout/FormField";
import { BootPanel, type BootPanelProps } from "./BootPanel";

/** The sign-in boot screen. `notice`: what signing in answered, above the fields; `links`: registering, a new password. */
export interface SignInProps extends Omit<BootPanelProps, "onSubmit" | "children" | "sub" | "wide"> {
  /** What is wrong with the email and the password. */
  error?: ComponentChildren;
  loading?: boolean;
  onSubmit?: (v: { email: string; password: string }) => void;
}

export function SignIn({ error, loading, onSubmit, ...rest }: SignInProps) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  return (
    <BootPanel sub="Sign in to the Studio" onSubmit={() => onSubmit?.({ email, password: pw })} {...rest}>
      <FormField label="Email" htmlFor="oc-signin-email"><TextInput id="oc-signin-email" type="email" autoComplete="username" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="oc-signin-pw" error={error}><PasswordInput id="oc-signin-pw" autoComplete="current-password" invalid={!!error} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Button variant="primary" type="submit" loading={loading}>Sign in</Button>
    </BootPanel>
  );
}
