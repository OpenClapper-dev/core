import { cx } from "../util";
import { TextInput, type TextInputProps } from "./TextInput";

/**
 * The field a code is typed into: wide digits, filled by the browser from a mail or a message (`one-time-code`). `words`: a
 * recovery code, letters and digits in three groups. What is typed is handed on as it is; spaces and hyphens do not matter.
 */
export interface CodeInputProps extends Pick<TextInputProps, "id" | "invalid" | "disabled" | "autoFocus"> { value: string; onValue: (v: string) => void; words?: boolean }

export function CodeInput({ value, onValue, words, ...rest }: CodeInputProps) {
  return <TextInput className={cx("oc-code", words && "oc-code--words")} inputMode={words ? "text" : "numeric"} autoComplete={words ? "off" : "one-time-code"} autoCapitalize="characters" spellcheck={false}
    maxLength={words ? 17 : 7} placeholder={words ? "XXXXX-XXXXX-XXXXX" : "000 000"} value={value} onInput={(e) => onValue(e.currentTarget.value)} {...rest} />;
}
/** Whether as much is typed as the code has. */
export const codeReady = (value: string, words?: boolean) => value.replace(/[\s-]/g, "").length === (words ? 15 : 6);
