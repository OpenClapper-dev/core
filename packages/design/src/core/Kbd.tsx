import { Fragment, type JSX } from "preact";
import { cx } from "../util";

/** The standard look of a keyboard-shortcut hint, in menus, tooltips and search fields. */
export interface KbdProps extends JSX.HTMLAttributes<HTMLElement> {
  /** "Ctrl + K" (alternatives after " / ") or ["Ctrl", "K"]: a key cap for each part, a plus between them. */
  keys: string | string[];
}

export function Kbd({ keys, className, ...rest }: KbdProps) {
  const ways = Array.isArray(keys) ? [keys] : keys.split(" / ").map((way) => way.split(" + "));
  return <kbd className={cx("oc-kbd", className)} {...rest}>{ways.map((way, w) => way.map((k, i) => <Fragment key={`${w}.${i}`}>{i > 0 ? " + " : w > 0 && " / "}<span className="oc-kbd__key">{k}</span></Fragment>))}</kbd>;
}
