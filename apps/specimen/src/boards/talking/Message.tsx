// One message, as chat and a file's threads both draw it (#744): who, when, the text, what it answers, its pictures
// and reactions, and what one does with it. A comment of a thread is the same thing without "Reply".
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Button, Icon, Menu, cx, type MenuItemData } from "@openclapper/design";
import { EMOJI, ME, account, first, picture } from "./data";
import { Face, REPLY, SMILE, sep } from "./kit";
import { Rich } from "./Rich";

export interface Msg {
  id: string; by: string; at: string;
  body?: ComponentChildren;
  /** What the field of a frame sent, as the browser's editing kept it. */
  html?: string;
  edited?: boolean;
  /** Deleted by who wrote it, or by an admin of the project. */
  deleted?: "own" | "admin";
  /** The message it answers, quoted above it. */
  reply?: { by: string; text: string };
  /** Each reaction with who gave it. */
  reactions?: [string, string[]][];
  /** Pictures sent with it, by the hue of their stand-in. */
  pictures?: number[];
  /** On the phone: written without a connection and not sent yet, or refused. */
  state?: "waiting" | "failed";
  /** Follows a message of the same person within a few minutes: no face and name again. */
  more?: boolean;
  /** Poses: the pointer is on it; the reactions to choose from are open; its menu is open. */
  hover?: boolean; picking?: boolean; menu?: boolean;
  /** Mentions the reader: marked at its side. */
  mention?: boolean;
}

/** What one does with a message: one's own can be edited and deleted; an admin of the project deletes anybody's. */
export const messageMenu = (own: boolean, admin: boolean, thread?: boolean): MenuItemData[] => [
  ...(thread ? [] : [{ id: "reply", label: "Reply", icon: REPLY }]),
  { id: "copy", label: "Copy text", icon: "copy" }, { id: "link", label: "Copy link", icon: "link" },
  { id: "task", label: "Make a task", icon: "check", disabled: true, title: "Comes with Tasks (phase 11)" },
  ...(own ? [sep, { id: "edit", label: "Edit", icon: "edit" } as MenuItemData] : []),
  ...(own || admin ? [...(own ? [] : [sep]), { id: "delete", label: "Delete", icon: "trash", danger: true } as MenuItemData] : []),
];

/** A line between the messages of two days. */
export const Day = ({ children }: { children: ComponentChildren }) => <div className="tk-day" role="separator"><span>{children}</span></div>;
/** What the app says in a conversation: somebody joined, left, the group got another name. */
export const SystemLine = ({ icon = "user", children }: { icon?: "user" | "users" | "edit" | "logout"; children: ComponentChildren }) => <div className="tk-sys"><Icon name={icon} size={12} /><span>{children}</span></div>;
/** Where the messages one has not read begin. */
export const NewMark = () => <div className="tk-new" role="separator"><span>New</span></div>;

export function Message({ m, thread, touch, admin = true }: { m: Msg; thread?: boolean; touch?: boolean; admin?: boolean }) {
  const a = account(m.by), own = m.by === ME;
  const [reactions, setReactions] = useState(m.reactions ?? []), [picking, setPicking] = useState(!!m.picking);
  const react = (e: string) => {
    setPicking(false);
    setReactions((l) => {
      const at = l.find(([x]) => x === e);
      if (!at) return [...l, [e, [ME]]];
      const who = at[1].includes(ME) ? at[1].filter((x) => x !== ME) : [...at[1], ME];
      return who.length ? l.map((x) => (x === at ? [e, who] as [string, string[]] : x)) : l.filter((x) => x !== at);
    });
  };
  return (
    <div className={cx("tk-msg", m.more && "tk-msg--more", m.hover && "is-hover", m.mention && "is-mention", m.state === "failed" && "is-failed")}>
      <div className="tk-msg__face">{!m.more && <Face id={m.by} />}</div>
      <div className="tk-msg__main">
        {!m.more && <div className="tk-msg__head"><strong>{a.name}</strong>{a.left && <span className="tk-quiet">No longer in this project</span>}<span className="tk-quiet tk-num">{m.at}</span>{m.edited && !m.deleted && <span className="tk-quiet">Edited</span>}</div>}
        {m.reply && !m.deleted && <div className="tk-msg__quote"><Icon name={REPLY} size={12} /><strong>{first(m.reply.by)}</strong><span>{m.reply.text}</span></div>}
        {m.deleted ? <p className="tk-msg__gone">{m.deleted === "own" ? "This message was deleted." : "Deleted by an admin of the project."}</p>
          : m.html ? <div className="tk-rich" dangerouslySetInnerHTML={{ __html: m.html }} /> : m.body && <Rich>{m.body}</Rich>}
        {m.pictures && !m.deleted && <div className={cx("tk-pics", m.pictures.length === 1 && "tk-pics--one")}>{m.pictures.slice(0, 4).map((h, i) => <button key={h} type="button" className="tk-pic" aria-label={`Picture ${i + 1}`}><img src={picture(h)} alt="" />{i === 3 && m.pictures!.length > 4 && <span>+{m.pictures!.length - 4}</span>}</button>)}</div>}
        {reactions.length > 0 && !m.deleted && <div className="tk-reacts">
          {reactions.map(([e, who]) => <button key={e} type="button" className={cx("tk-react", who.includes(ME) && "is-mine")} title={who.map((w) => (w === ME ? "You" : account(w).name)).join(", ")} onClick={() => react(e)}><span>{e}</span><span className="tk-num">{who.length}</span></button>)}
          <button type="button" className="tk-react tk-react--add" aria-label="React" title="React" onClick={() => setPicking(!picking)}><Icon name={SMILE} size={14} /></button>
        </div>}
        {m.state === "waiting" && <div className="tk-msg__state"><Icon name="clock" size={12} />Waiting for a connection</div>}
        {m.state === "failed" && <div className="tk-msg__state is-failed"><Icon name="warning" size={12} />Not sent<button type="button" className="tk-linkbtn">Send again</button><button type="button" className="tk-linkbtn">Delete</button></div>}
        {picking && <div className="tk-emoji" role="menu">{EMOJI.map((e) => <button key={e} type="button" role="menuitem" onClick={() => react(e)}>{e}</button>)}<button type="button" role="menuitem" aria-label="More reactions" title="More reactions"><Icon name="plus" size={14} /></button></div>}
      </div>
      {!m.deleted && !m.state && !touch && <div className="tk-msg__acts">
        <Button variant="quiet" size="sm" icon={SMILE} label="React" title="React" onClick={() => setPicking(!picking)} />
        {!thread && <Button variant="quiet" size="sm" icon={REPLY} label="Reply" title="Reply" />}
        <Button variant="quiet" size="sm" icon="more" label="More" title="More" />
      </div>}
      {m.menu && <div className="tk-msg__menu"><Menu items={messageMenu(own, admin, thread)} /></div>}
    </div>
  );
}
