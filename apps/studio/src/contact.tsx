// A phone number or an e-mail address wherever the Studio shows one (#743): a link, answered by whatever the system calls
// or writes with. A click on it is not one on the row it stands in.
import { Link, Button } from "@openclapper/design";
import { contactLink } from "@openclapper/model";
import type { ComponentChildren } from "preact";

type Field = "phone" | "email";
const quiet = (e: Event) => e.stopPropagation();
export const ContactLink = ({ field, value, children }: { field: Field; value: string; children?: ComponentChildren }) => (
  <Link href={contactLink(field, value)} title={field === "phone" ? `Call ${value}` : `Write to ${value}`} onClick={quiet} onDblClick={quiet} onPointerDown={quiet}>{children ?? value}</Link>
);
/** The same beside the field it is edited in. */
export const ContactButton = ({ field, value }: { field: Field; value: string }) => (
  <Button size="sm" variant="quiet" icon={field === "phone" ? "phone" : "mail"} label={field === "phone" ? `Call ${value}` : `Write to ${value}`}
    onClick={(e) => { const at = (e.currentTarget as HTMLElement).ownerDocument.defaultView!; at.location.href = contactLink(field, value); }} />
);
