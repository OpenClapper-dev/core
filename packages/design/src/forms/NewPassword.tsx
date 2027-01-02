import type { ComponentChildren } from "preact";
import { FormField } from "../layout/FormField";
import { PasswordInput } from "./PasswordInput";

/**
 * A new password, typed twice: wherever one is set (registering, after "Forgot password?", in Settings), so that a slip
 * of the finger locks nobody out. `id`: of the first field; the second's is `<id>-again`.
 */
export interface NewPasswordProps {
  id: string;
  label?: string;
  value: string;
  again: string;
  onValue: (v: string) => void;
  onAgain: (v: string) => void;
  /** What the server refused about it. */
  error?: ComponentChildren;
  disabled?: boolean;
}
const SHORTEST = 10;
/** Whether the two can be sent. */
export const newPasswordReady = (value: string, again: string) => value.length >= SHORTEST && value === again;

export function NewPassword({ id, label = "New password", value, again, onValue, onAgain, error, disabled }: NewPasswordProps) {
  const wrong = value !== "" && value.length < SHORTEST ? `Too short: at least ${SHORTEST} characters.` : error, differs = again !== "" && again !== value;
  return (
    <>
      <FormField label={label} htmlFor={id} hint={`At least ${SHORTEST} characters.`} error={wrong}><PasswordInput id={id} autoComplete="new-password" value={value} disabled={disabled} invalid={!!wrong} onInput={(e) => onValue(e.currentTarget.value)} /></FormField>
      <FormField label={`${label} again`} htmlFor={`${id}-again`} error={differs ? "Not the same as above." : undefined}><PasswordInput id={`${id}-again`} autoComplete="new-password" value={again} disabled={disabled} invalid={differs} onInput={(e) => onAgain(e.currentTarget.value)} /></FormField>
    </>
  );
}
