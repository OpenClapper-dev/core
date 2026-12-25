import type { JSX } from "preact";
import { cx } from "../util";
import { readLines, useCommit } from "./useCommit";

interface PlainProps extends JSX.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

/** Multi-line text. */
export interface TextAreaProps extends PlainProps {
  /** The field saves, as a TextInput with `onCommit` does; Enter is a new line, so only leaving it commits. */
  onCommit?: (text: string) => unknown;
}

export function TextArea({ onCommit, ...rest }: TextAreaProps) {
  return onCommit ? <CommitArea onCommit={onCommit} {...rest} /> : <PlainArea {...rest} />;
}

function CommitArea({ value, onCommit, ...rest }: PlainProps & { onCommit: (text: string) => unknown }) {
  const c = useCommit({ value: String(value ?? ""), onCommit, read: readLines(!!rest.required), multiline: true });
  return <PlainArea {...rest} {...c.field} />;
}

function PlainArea({ invalid, className, rows = 3, ...rest }: PlainProps) {
  return <textarea className={cx("oc-textarea", invalid && "is-invalid", className)} rows={rows} aria-invalid={invalid || undefined} {...rest} />;
}
