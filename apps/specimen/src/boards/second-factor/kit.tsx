// Small parts every frame of the board uses (#544): the people and the installation of its story, the field a code is
// typed into, the place where the browser or Android draws its own dialog, a page of text and the marks of a default.
import type { ComponentChildren, ComponentType } from "preact";
import { Badge, BootPanel, Icon, Link, TextInput, cx, type BootPanelProps, type IconName } from "@openclapper/design";
import "./second-factor.css";

/** The people and the installation of the board's story. */
export const MIRA = { name: "Mira Okafor", email: "mira@example.com", masked: "m•••@example.com" } as const;
export const HOST = "studio.example.org", ADMIN_HOST = "admin.example.org", OPERATOR = "operator@example.org", FROM = "OpenClapper <no-reply@example.org>";
export const TODAY = "2 Jan 2027";

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
/** Marks something nobody was asked about: it stands unless the owner says no. */
export const Veto = () => <Badge icon="undo">Default · veto</Badge>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("sf-page", className)}>{children}</div>;
/** The same frame in the other theme, whatever the board's switch says. */
export const themed = (Inner: ComponentType, theme: "light" | "dark") => function Themed() { return <div className="sf-themed" data-theme={theme}><Inner /></div>; };

/** The boot screen's panel, as every page before one is signed in stands on it. */
export const Boot = (p: BootPanelProps) => <BootPanel {...p} />;
/** A link that goes to another page of the sign-in: drawn only, it leads nowhere on the board. */
export const Go = ({ children, onClick }: { children: ComponentChildren; onClick?: () => void }) => <Link role="button" tabIndex={0} onClick={onClick}>{children}</Link>;
/** A link to what was read, opening beside the board. */
export const Src = ({ href, children }: { href: string; children: ComponentChildren }) => <Link href={href} external>{children}</Link>;

/** Seconds as m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The field a code is typed into: one field, digits, which the browser and the phone's keyboard can fill from the mail
 * or the message (`one-time-code`). `words`: a recovery code, letters and digits in three groups.
 */
export function CodeInput({ id, value, onValue, invalid, disabled, words }: { id: string; value: string; onValue: (v: string) => void; invalid?: boolean; disabled?: boolean; words?: boolean }) {
  return <TextInput id={id} className={cx("sf-code", words && "sf-code--words")} inputMode={words ? "text" : "numeric"} autoComplete={words ? "off" : "one-time-code"} autoCapitalize="characters" spellcheck={false}
    maxLength={words ? 17 : 7} placeholder={words ? "XXXXX-XXXXX-XXXXX" : "000 000"} value={value} invalid={invalid} disabled={disabled} onInput={(e) => onValue(e.currentTarget.value)} />;
}

/**
 * Where the browser, the system or Android draws its own dialog. What it looks like is theirs and differs by browser,
 * system and password manager, so the board only marks the place and says what is asked there.
 */
export function Platform({ by, asks, icon = "key", sheet }: { by: string; asks: ComponentChildren; icon?: IconName; sheet?: boolean }) {
  return (
    <div className={cx("sf-platform", sheet && "sf-platform--sheet")} role="img" aria-label={by}>
      <div className="sf-platform__box"><Icon name={icon} size={24} /><strong>{by}</strong><span>{asks}</span><small>Drawn by it, not by OpenClapper</small></div>
    </div>
  );
}

/** One of the three corner marks of a QR code. */
const Eye = ({ x, y }: { x: number; y: number }) => <><rect x={x} y={y} width={7} height={7} fill="currentColor" /><rect x={x + 1} y={y + 1} width={5} height={5} fill="var(--sf-qr-ground)" /><rect x={x + 2} y={y + 2} width={3} height={3} fill="currentColor" /></>;
/**
 * A pattern that stands for the QR code of an authenticator's key. It is drawn, not a code: nothing scans it. Dark on
 * light in both themes, as a code must be to be read.
 */
export function QrPlaceholder({ size = 148 }: { size?: number }) {
  const n = 29, cells: [number, number][] = [];
  const eye = (x: number, y: number) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!eye(x, y) && ((x * 73 + y * 151 + x * y * 7 + ((x ^ y) * 13)) % 7 < 3)) cells.push([x, y]);
  return (
    <span className="sf-qrlight" data-theme="light"><svg className="sf-qr" width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR code">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="var(--sf-qr-ground)" />
      {cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" />)}
      <Eye x={0} y={0} /><Eye x={n - 7} y={0} /><Eye x={0} y={n - 7} />
    </svg></span>
  );
}
