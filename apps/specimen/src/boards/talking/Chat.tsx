// Rows 3 and 4 of the board: the Chat app in the Studio (#744). A window with the conversations in a panel at the left
// (this project's, the groups, the direct messages, the threads one takes part in) and one conversation in the middle.
// It works: pick a conversation, search, write, react, tick. Nothing is saved.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppFrame, AppWindow, Badge, Button, Checkbox, Chip, Confirm, Dialog, EmptyState, FormField, Highlight, Icon, List, ListRow, SearchInput, Segmented, Spinner, TextInput, cx, typeColor, typeGlyph, type CommandMenu, type DockLayout, type MenuItemData } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { ACCOUNTS, CONVERSATIONS, ELSEWHERE, ME, OTHER_PROJECT, PROJECT, WORKSPACE, account, conversation, first, picture, thing, type Conversation, type Notify } from "./data";
import { AT, CHAT, CHAT_COLOR, Face, FileArt, Over, THREADS, Win, head, sep } from "./kit";
import { Day, Message, NewMark, SystemLine, type Msg } from "./Message";
import { FileRef, Mention, RichField, Ticks } from "./Rich";
import { SHOT_THREADS, ThreadsPanel } from "./Threads";

const m = (id: string, by: string, at: string, body: ComponentChildren, more: Partial<Msg> = {}): Msg => ({ id, by, at, body, ...more });
type Item = { day: string } | { sys: ComponentChildren; icon?: "user" | "logout" } | { mark: true } | Msg;
/** The project's conversation. */
const HARBOUR: Item[] = [
  { day: "Monday, 28 December" },
  { sys: "Priya Nair joined the project" },
  m("h1", "anna", "09:12", <p>Welcome, Priya! The look of the pier night is on <FileRef id="look" />.</p>, { reactions: [["👍", ["jonas", "tom", "ida"]], ["🎬", ["lena"]]] }),
  m("h2", "priya", "09:20", <p>Thanks. I read <FileRef id="plan" /> and put two questions on it.</p>),
  { day: "Yesterday" },
  m("h3", "tom", "16:02", <><p>Before the recce on Monday:</p><Ticks items={[{ text: "Ask the harbour office for the permit", by: "lena", at: "yesterday, 16:20" }, { text: <>Book the generator for <FileRef id="s12a" /></>, by: "anna", at: "yesterday, 17:05" }, { text: "Mark the lamp posts on the plan" }, { text: "Send the call sheet" }]} /></>),
  m("h4", "lena", "16:30", <p>The east side at low tide.</p>, { pictures: [215, 200, 180, 250, 30] }),
  m("h5", "lena", "16:31", <p>Parking is behind the shed: <FileRef id="pier4" /></p>, { more: true }),
  m("h6", "emre", "17:05", <p>The dolly track is booked for both nights.</p>),
  m("h7", "mira", "17:20", null, { deleted: "own" }),
  { sys: "Emre Demir left the project", icon: "logout" },
  { day: "Today" },
  m("h8", "jonas", "14:10", <p>The lamp in <FileRef id="lamp" /> burns out at 21:00.</p>, { edited: true }),
  { mark: true },
  m("h9", "jonas", "14:12", <p><Mention id="ida" /> can we move <FileRef id="s12a" /> to the blue hour?</p>, { more: true, mention: true }),
  m("h10", "tom", "14:15", <p>Then 12B goes first.</p>, { reply: { by: "jonas", text: "can we move 12A Arrival at the pier to the blue hour?" } }),
  m("h11", "lena", "14:16", <p>The harbour closes the pier at 22:00, so that works for them.</p>, { reactions: [["👍", ["ida"]]] }),
];
const DIRECT: Item[] = [
  { day: "Today" },
  m("d1", "jonas", "14:18", <p>Do you have a minute for the crane?</p>),
  m("d2", "ida", "14:19", <p>In ten. Send me what you have.</p>),
  { mark: true },
  m("d3", "jonas", "14:20", <p>Look at the lamp in this one</p>, { pictures: [215] }),
  m("d4", "jonas", "14:20", <p><FileRef id="plan" /> has the positions.</p>, { more: true }),
];
const GROUP: Item[] = [
  { sys: "Ida Marek made the group" }, { sys: "Ida Marek added Jonas Brandt, Mira Sol and Priya Nair" },
  { day: "Today" },
  m("g1", "priya", "13:05", <p>Is the 35 back?</p>),
  m("g2", "mira", "13:40", <p>The 35 is back from service.</p>, { reactions: [["✅", ["priya"]]] }),
];
const EMRE: Item[] = [{ day: "Saturday, 19 December" }, m("e1", "ida", "10:02", <p>Did the rental confirm?</p>), m("e2", "emre", "10:30", <p>The dolly track is booked.</p>)];
const ITEMS: Record<string, Item[]> = { harbour: HARBOUR, "dm-jonas": DIRECT, camera: GROUP, "dm-emre": EMRE };

/** The threads on files one takes part in or is mentioned in, as Chat lists them. */
const MY_THREADS: { file: string; text: string; by: string; at: string; unread?: number; mention?: boolean; project?: string }[] = [
  { file: "s12a", text: "Can we move this to the blue hour?", by: "jonas", at: "14:02", unread: 2, mention: true },
  { file: "plan", text: "This 18K blocks the crane's way.", by: "priya", at: "30 Dec", unread: 1 },
  { file: "look", text: "Too green on the second row?", by: "anna", at: "29 Dec" },
  { file: "pier4", text: "Who has the key of the gate?", by: "lena", at: "27 Dec" },
];
/** Messages a search finds, beside the conversations. */
const HITS: { conv: string; by: string; at: string; text: string }[] = [
  { conv: "harbour", by: "lena", at: "Today", text: "The harbour closes the pier at 22:00, so that works for them." },
  { conv: "harbour", by: "tom", at: "Yesterday", text: "Ask the harbour office for the permit" },
  { conv: "dm-lena", by: "lena", at: "21 Dec", text: "The harbour master wants the plates by Friday." },
];

const convIcon = (c: Conversation, size: "sm" | "md" = "md") => (c.kind === "direct" ? <Face id={c.members.find((x) => x !== ME)!} size={size} /> : <span className={cx("tk-convicon", size === "sm" && "tk-convicon--sm")}><Icon name={c.kind === "group" ? "users" : "reel"} size={size === "sm" ? 12 : 16} /></span>);
const Unread = ({ c }: { c: Pick<Conversation, "unread" | "mention" | "notify"> }) => <>{c.notify === "none" && <Icon name="bell-off" size={12} className="tk-quiet" label="Not told about this conversation" />}{c.unread ? <Badge tone="accent" icon={c.mention ? AT : undefined} count={!c.mention}>{c.unread}</Badge> : null}</>;
/** One conversation in the list: who or what, the last message, when, and what is not read. */
function Row({ c, selected, q = "", onClick, note }: { c: Conversation; selected?: boolean; q?: string; onClick?: () => void; note?: string }) {
  return (
    <ListRow className={cx("tk-conv", c.unread && "is-unread")} selected={selected} leading={convIcon(c)} onClick={onClick} trailing={<span className="tk-conv__end"><span className="tk-quiet tk-num">{c.last.at}</span><Unread c={c} /></span>}>
      <span className="tk-conv__main"><span className="tk-conv__name"><Highlight text={c.name} query={q} />{note && <span className="tk-quiet"> · {note}</span>}</span>
        <span className="tk-conv__last">{c.last.by && c.kind !== "direct" ? `${first(c.last.by)}: ` : c.last.by === ME ? "You: " : ""}{c.last.text}</span></span>
    </ListRow>
  );
}

export interface ListProps { where?: "project" | "home"; selected?: string; q?: string; onPick?: (id: string) => void; /** Only the threads on files, where a frame is about them. */ only?: "threads" }
/** The list of conversations. In a project: its conversation first. At Home: the direct messages and groups, then every project's. */
export function Conversations({ where = "project", selected, q: q0 = "", onPick, only }: ListProps) {
  const [q, setQ] = useState(q0);
  const of = (kind: string) => CONVERSATIONS.filter((c) => c.kind === kind && matchesSearch(q, [c.name]));
  const section = (label: string, list: Conversation[], more?: ComponentChildren) => !only && (list.length > 0 || more) && <><li className="tk-pick__label tk-conv__label"><span>{label}</span>{more}</li>{list.map((c) => <Row key={c.id} c={c} q={q} selected={selected === c.id} onClick={() => onPick?.(c.id)} />)}</>;
  const hits = q ? HITS.filter((h) => matchesSearch(q, [h.text])) : [];
  const add = (label: string) => <Button size="sm" variant="quiet" icon="plus" label={label} title={label} />;
  return (
    <div className="tk-convs">
      {!only && <div className="tk-convs__search"><SearchInput size="sm" value={q} onChange={setQ} placeholder="Conversations and messages" /></div>}
      <List aria-label="Conversations">
        {where === "project" && section("This project", of("project"))}
        {where === "home" && section("Direct messages", of("direct"), !q && add("New direct message"))}
        {section(where === "home" ? `Groups · ${WORKSPACE}` : "Groups", of("group"), !q && add("New group"))}
        {where === "project" && section("Direct messages", of("direct"), !q && add("New direct message"))}
        {where === "home" && section("Projects", [{ ...conversation("harbour"), of: PROJECT }, ...ELSEWHERE].filter((c) => matchesSearch(q, [c.name])))}
        {!q && <>
          <li className="tk-pick__label tk-conv__label"><span>Threads on files</span><Badge tone="accent" count>3</Badge></li>
          {MY_THREADS.slice(0, where === "home" ? 2 : 3).map((t) => { const f = thing(t.file); return (
            <ListRow key={t.file} className={cx("tk-conv", t.unread && "is-unread")} selected={selected === `thread:${t.file}`} leading={<FileArt t={f} size={24} />} onClick={() => onPick?.("threads")}
              trailing={<span className="tk-conv__end"><span className="tk-quiet tk-num">{t.at}</span><Unread c={t} /></span>}>
              <span className="tk-conv__main"><span className="tk-conv__name">{f.state && <span className="tk-ref__state">{f.state}</span>}{f.label}{where === "home" && <span className="tk-quiet"> · {PROJECT}</span>}</span><span className="tk-conv__last">{first(t.by)}: {t.text}</span></span>
            </ListRow>
          ); })}
          <ListRow className="tk-conv__all" icon={THREADS} selected={selected === "threads"} onClick={() => onPick?.("threads")} chevron>All threads you take part in</ListRow>
        </>}
        {q && hits.length > 0 && <>
          <li className="tk-pick__label tk-conv__label"><span>Messages</span><span className="tk-quiet">{hits.length}</span></li>
          {hits.map((h) => <ListRow key={h.text} className="tk-conv" leading={<Face id={h.by} size="sm" />} trailing={<span className="tk-quiet tk-num">{h.at}</span>}>
            <span className="tk-conv__main"><span className="tk-conv__name">{account(h.by).name}<span className="tk-quiet"> in {conversation(h.conv).name}</span></span><span className="tk-conv__last"><Highlight text={h.text} query={q} /></span></span>
          </ListRow>)}
        </>}
        {q && !hits.length && !CONVERSATIONS.some((c) => matchesSearch(q, [c.name])) && <li className="tk-threads__none">Nothing found</li>}
      </List>
    </div>
  );
}
/** The list alone, as its panel. */
export const list = (p: ListProps) => function ListPanel() { const [sel, setSel] = useState(p.selected); return <div className="tk-panel"><Conversations {...p} selected={sel} onPick={setSel} /></div>; };

const NOTIFY: [Notify, string][] = [["all", "Every message"], ["mentions", "Mentions of you"], ["none", "Nothing"]];
/** The menu behind a conversation's bell. */
export const notifyMenu = (value: Notify): MenuItemData[] => [head("Tell me about"), ...NOTIFY.map(([id, label]) => ({ id, label, checked: value === id, radio: true })), sep, { id: "settings", label: "Notification settings…", icon: "settings" }];

export interface TalkProps {
  conv?: string;
  /** Nothing was written yet. */
  empty?: boolean;
  /** Earlier messages are loading; `start`: the first message is in sight. */
  older?: boolean; start?: boolean;
  /** Who is writing. */
  typing?: string[];
  /** Pictures wait in the field. */
  staged?: boolean;
  /** Poses of one message. */
  hover?: string; picking?: string; menu?: string;
  /** The reader scrolled up while messages came in. */
  below?: number;
  /** The menu behind the bell is open. */
  bell?: boolean;
  touch?: boolean;
  /** Who looks. */
  me?: string;
  /** Nobody writes here any more, and why. */
  closed?: ComponentChildren;
  onMembers?: () => void;
}
/** One conversation: its head, the messages by day, and the field. */
export function Talk({ conv = "harbour", empty, older, start, typing, staged, hover, picking, menu, below, bell, touch, closed, onMembers }: TalkProps) {
  const c = conversation(conv), [sent, setSent] = useState<Msg[]>([]), scroller = useRef<HTMLDivElement>(null);
  // The newest message is in sight, as when a conversation is opened; scrolled up where the frame is about what lies above.
  useLayoutEffect(() => { const el = scroller.current!; el.scrollTop = older || start ? 0 : below ? Math.max(0, el.scrollHeight - el.clientHeight - 260) : el.scrollHeight; }, [sent.length]);
  const items = empty ? [] : ITEMS[conv] ?? [];
  const people = c.kind === "direct" ? account(c.members.find((x) => x !== ME)!).job : `${c.members.length} members`;
  return (
    <div className={cx("tk-talk", touch && "tk-talk--touch")}>
      {!touch && <div className="tk-talk__head">{convIcon(c)}<span className="tk-talk__name"><strong>{c.name}</strong><span className="tk-quiet">{c.kind === "project" ? `Everybody of the project · ${people}` : c.kind === "group" ? `Group of ${WORKSPACE} · ${people}` : people}</span></span>
        <span className="tk-room" />
        <Button size="sm" variant="quiet" icon={c.notify === "none" ? "bell-off" : "bell"} label="What you are told about" title="What you are told about" selected={bell} />
        {c.kind !== "direct" && <Button size="sm" variant="quiet" icon="users" label="Members" title="Members" onClick={onMembers} />}
        {bell && <Over right={44} y={44} items={notifyMenu(c.kind === "project" ? "mentions" : c.notify ?? "all")} />}
      </div>}
      <div className="tk-talk__list" ref={scroller}>
        {older && <div className="tk-talk__older"><Spinner label="Loading earlier messages" /><span>Loading earlier messages</span></div>}
        {start && <div className="tk-talk__start">{convIcon(c)}<strong>{c.name}</strong><span className="tk-quiet">{c.kind === "project" ? `The conversation of everybody who can open ${PROJECT}. It began on 2 Nov 2026.` : c.kind === "group" ? "Ida Marek made this group on 14 Dec 2026." : `Only you and ${first(c.members.find((x) => x !== ME)!)} read this.`}</span></div>}
        {empty && <EmptyState icon={CHAT} title="Nothing written yet">{c.kind === "project" ? `Everybody who can open ${PROJECT} reads what is written here.` : c.kind === "group" ? "The members of the group read what is written here." : `Only you and ${first(c.members.find((x) => x !== ME)!)} read what is written here.`}</EmptyState>}
        {items.map((it, i) => ("day" in it ? <Day key={i}>{it.day}</Day> : "sys" in it ? <SystemLine key={i} icon={it.icon}>{it.sys}</SystemLine> : "mark" in it ? <NewMark key={i} />
          : <Message key={it.id} m={{ ...it, hover: hover === it.id, picking: picking === it.id, menu: menu === it.id }} touch={touch} />))}
        {sent.map((s) => <Message key={s.id} m={s} touch={touch} />)}
        {below ? <button type="button" className="tk-talk__below"><Icon name="arrow-down" size={12} />{below} new {below === 1 ? "message" : "messages"}</button> : null}
      </div>
      <div className="tk-talk__foot">
        <div className="tk-talk__typing" aria-live="polite">{typing?.length ? <><span className="tk-typing"><i /><i /><i /></span>{typing.map(first).join(" and ")} {typing.length === 1 ? "is" : "are"} writing</> : null}</div>
        {closed ? <p className="tk-talk__closed"><Icon name="lock" size={16} /><span>{closed}</span></p>
          : <RichField placeholder={c.kind === "direct" ? `Write to ${first(c.members.find((x) => x !== ME)!)}` : `Write to ${c.name}`} attach bar={touch ? "touch" : "full"}
            staged={staged && <>{[215, 200].map((h) => <span key={h} className="tk-stagedpic"><img src={picture(h)} alt="" /><button type="button" aria-label="Remove the picture"><Icon name="close" size={12} /></button></span>)}<span className="tk-stagedpic tk-stagedpic--load"><Spinner label="Reading the picture" /></span></>}
            onSend={(html) => setSent((l) => [...l, { id: `s${l.length}`, by: ME, at: "Just now", html, more: l.length > 0 }])} />}
      </div>
    </div>
  );
}

/** The members of a conversation, as the panel at the right. */
export function Members({ conv }: { conv: string }) {
  const c = conversation(conv);
  return (
    <div className="tk-members">
      {c.kind === "project" ? <p className="tk-says">Everybody who can open {PROJECT}. Who that is, is set in Settings › Members.</p>
        : <div className="tk-members__acts"><Button size="sm" icon="plus">Add people</Button><Button size="sm" variant="quiet" icon="edit">Rename</Button></div>}
      <List aria-label="Members">{c.members.map((id) => { const a = account(id); return <ListRow key={id} className="tk-conv" leading={<Face id={id} />}><span className="tk-conv__main"><span className="tk-conv__name">{a.name}{id === ME && <span className="tk-quiet"> · You</span>}</span><span className="tk-conv__last">{a.role === "none" && c.kind === "group" ? `${a.job} · Not in ${PROJECT}` : a.job}</span></span></ListRow>; })}</List>
      {c.kind === "group" && <div className="tk-members__leave"><Button size="sm" variant="quiet" icon="logout">Leave the group</Button></div>}
    </div>
  );
}

/** The dialog of a new direct message: one person of the workspace. */
function NewDirect() {
  const [q, setQ] = useState("");
  const list = ACCOUNTS.filter((a) => a.id !== ME && !a.left && matchesSearch(q, [a.name, a.job]));
  return (
    <Dialog title="New direct message" className="tk-dialog" onClose={() => {}} footer={<Button>Cancel</Button>}>
      <SearchInput value={q} onChange={setQ} placeholder={`People of ${WORKSPACE}`} />
      <List aria-label="People">{list.map((a, i) => <ListRow key={a.id} size="lg" cursor={i === 0} leading={<Face id={a.id} size="sm" />} meta={CONVERSATIONS.some((c) => c.kind === "direct" && c.members.includes(a.id)) ? "Goes on where you left off" : a.role === "none" ? `Not in ${PROJECT}` : a.job}><Highlight text={a.name} query={q} /></ListRow>)}</List>
      {!list.length && <p className="tk-threads__none">Nobody found</p>}
    </Dialog>
  );
}
/** The dialog of a new group: its name, and members from the workspace or this project. */
function NewGroup() {
  const [name, setName] = useState("Lighting"), [among, setAmong] = useState("project"), [q, setQ] = useState(""), [who, setWho] = useState(["jonas", "priya"]);
  const list = ACCOUNTS.filter((a) => a.id !== ME && !a.left && (among === "all" || a.role !== "none") && matchesSearch(q, [a.name, a.job]));
  const flip = (id: string) => setWho((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]));
  return (
    <Dialog title="New group" className="tk-dialog" onClose={() => {}} footer={<><Button>Cancel</Button><Button variant="primary" disabled={!name.trim() || !who.length}>Create</Button></>}>
      <FormField label="Name" htmlFor="tk-group"><TextInput id="tk-group" value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
      <div className="tk-chosen"><span className="tk-quiet">Members</span><Chip icon="user" disabled>You</Chip>{who.map((id) => <Chip key={id} onRemove={() => flip(id)}>{account(id).name}</Chip>)}</div>
      <div className="tk-dialog__tools"><Segmented label="Among" value={among} onChange={setAmong} options={[{ value: "project", label: PROJECT }, { value: "all", label: WORKSPACE }]} /><SearchInput size="sm" value={q} onChange={setQ} placeholder="Names, positions" /></div>
      <List aria-label="People">{list.map((a) => <ListRow key={a.id} size="lg" leading={<Checkbox checked={who.includes(a.id)} onChange={() => flip(a.id)} aria-label={a.name} />} meta={a.role === "none" ? `Not in ${PROJECT}` : a.job} onClick={() => flip(a.id)}><span className="tk-name"><Face id={a.id} size="sm" /><Highlight text={a.name} query={q} /></span></ListRow>)}</List>
    </Dialog>
  );
}

/** Every thread on a file one takes part in or is mentioned in: the middle of Chat while "Threads on files" is chosen. */
function AllThreads() {
  const [which, setWhich] = useState("mine");
  const list = MY_THREADS.filter((t) => which === "mine" || t.mention);
  return (
    <div className="tk-all">
      <div className="tk-talk__head"><span className="tk-convicon"><Icon name={THREADS} size={16} /></span><span className="tk-talk__name"><strong>Threads on files</strong><span className="tk-quiet">A click opens the file with its Threads panel</span></span><span className="tk-room" />
        <Segmented label="Which" value={which} onChange={setWhich} options={[{ value: "mine", label: "You take part" }, { value: "mention", label: "Mention you" }]} /></div>
      <div className="tk-all__list">{list.map((t) => { const f = thing(t.file); return (
        <button key={t.file} type="button" className={cx("tk-thread", t.unread && "is-unread")}>
          <span className="tk-thread__head"><FileArt t={f} size={24} /><strong>{f.state && <span className="tk-ref__state">{f.state}</span>}{f.label}</strong><span className="tk-quiet">{f.where}</span><span className="tk-room" />{t.mention && <Badge tone="accent" icon={AT}>You</Badge>}{t.unread && <span className="tk-dot" />}</span>
          <span className="tk-thread__text">{t.text}</span>
          <span className="tk-thread__foot">{first(t.by)}, {t.at}{t.unread && <strong> · {t.unread} new</strong>}</span>
        </button>
      ); })}</div>
    </div>
  );
}

const MENUS = (c: Conversation): CommandMenu[] => [
  { id: "file", label: "File", entries: [{ id: "dm", label: "New direct message…", icon: "user", button: { text: "Direct message" } }, { id: "group", label: "New group…", icon: "users", button: { text: "Group" } }] },
  { id: "edit", label: "Edit", entries: [{ id: "find", label: "Find in the conversation", icon: "search" }] },
  { id: "view", label: "View", entries: [{ id: "members", label: "Members", icon: "users" }] },
  { id: "conv", label: "Conversation", entries: [
    { id: "tell", label: "Tell me about", icon: "bell", value: c.notify ?? (c.kind === "project" ? "mentions" : "all"), pick: () => {}, options: NOTIFY.map(([value, label]) => ({ value, label })), button: false },
    { id: "read", label: "Mark as read", icon: "check" },
    ...(c.kind === "group" ? ["-" as const, { id: "rename", label: "Rename the group…", icon: "edit" as const }, { id: "leave", label: "Leave the group…", icon: "logout" as const }] : []),
  ] },
];
export interface ChatProps extends TalkProps {
  where?: "project" | "home"; q?: string;
  /** The Members panel is open. */
  members?: boolean;
  dialog?: "dm" | "group" | "leave";
  /** "Threads on files" is chosen. */
  threads?: boolean;
  /** Inside another frame: the window's place on a desktop. */
  at?: { left: number; top: number; width: number; height: number };
}
/** The Chat app's window. */
export function ChatApp({ where = "project", q, members, dialog, threads, conv: conv0 = "harbour", ...talk }: ChatProps) {
  const [conv, setConv] = useState(threads ? "threads" : conv0);
  const [layout, setLayout] = useState<DockLayout>({ left: { tabs: ["list"] }, right: { tabs: ["members"], collapsed: !members } });
  const c = conv === "threads" ? null : conversation(conv);
  const unread = CONVERSATIONS.reduce((n, x) => n + (x.unread ?? 0), 0);
  return (
    <AppFrame slate={{ kind: "app", glyph: CHAT, color: CHAT_COLOR }} name="Chat" menus={MENUS(c ?? conversation("harbour"))} toolbar={{ first: ["dm", "group"], choice: {}, onChange: () => {} }}
      status={<>{CONVERSATIONS.length} conversations · {unread} not read{where === "home" ? ` · ${WORKSPACE}` : ""}</>}
      dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout({ left: { tabs: ["list"] }, right: { tabs: ["members"], collapsed: true } }), zoneSizes: { left: 320, right: 280 }, panels: [
        { id: "list", title: "Conversations", icon: CHAT, body: <Conversations where={where} q={q} selected={conv} onPick={setConv} /> },
        ...(c && c.kind !== "direct" ? [{ id: "members", title: "Members", icon: "users" as const, body: <Members conv={c.id} /> }] : []),
      ] }}>
      {c ? <Talk key={conv} conv={conv} {...(conv === conv0 ? talk : {})} /> : <AllThreads />}
      {dialog === "dm" && <NewDirect />}
      {dialog === "group" && <NewGroup />}
      {dialog === "leave" && <Confirm title="Leave “Camera”?" message="You no longer read what is written there. What you wrote stays. A member can add you again." confirmLabel="Leave" danger onCancel={() => {}} onConfirm={() => {}} />}
    </AppFrame>
  );
}
/** The Chat app filling a frame. */
export const chat = (p: ChatProps = {}) => function ChatWindow() { return <Win title="Chat"><ChatApp {...p} /></Win>; };

/** A thread opened from Chat: the file's window comes to the front beside it, its Threads panel open on that thread. */
export function Beside() {
  const file = thing("s12a"), [layout, setLayout] = useState<DockLayout>({ right: { tabs: ["threads"] } });
  const win = { resizable: false, onClose: () => {}, onMinimize: () => {}, onMaximize: () => {} };
  return (
    <div className="tk-desk">
      <AppWindow title="Chat" {...win} style={{ left: 24, top: 24, width: 780, height: 780 }}><ChatApp threads /></AppWindow>
      <AppWindow title={`${file.state} · ${file.label}`} focused {...win} style={{ left: 792, top: 64, width: 990, height: 780 }}>
        <AppFrame slate={{ kind: "file", glyph: typeGlyph("shot"), color: typeColor("shot") }} name={`${file.state} · ${file.label}`} menus={[{ id: "view", label: "View", entries: [{ id: "threads", label: "Threads", icon: THREADS, button: { text: "Threads" } }] }]}
          toolbar={{ first: ["threads"], choice: {}, onChange: () => {} }} status={<>4 photos · 3 open threads</>}
          dock={{ layout, onLayoutChange: setLayout, onReset: () => {}, zoneSizes: { right: 400 }, panels: [{ id: "threads", title: "Threads · 3", icon: THREADS, body: <ThreadsPanel of={file} threads={SHOT_THREADS} open="t1" /> }] }}>
          <div className="tk-content"><img className="tk-content__cover" src={picture(215)} alt="" /></div>
        </AppFrame>
      </AppWindow>
    </div>
  );
}

/** What the list of conversations shows at Home and in a project. */
export function Where() {
  return (
    <div className="tk-page">
      <h3>What the list shows, by place</h3>
      <table><thead><tr><th>In the list</th><th>In {PROJECT}</th><th>At Home</th></tr></thead><tbody>
        <tr><th>The project's conversation</th><td>First, alone under “This project”.</td><td>Every project one reaches, under “Projects”. A click goes to that project and opens its conversation there.</td></tr>
        <tr><th>Groups</th><td>Every group one is a member of, whoever else of the group reaches this project.</td><td>The same groups, named with their workspace.</td></tr>
        <tr><th>Direct messages</th><td>All of them, the same as at Home.</td><td>First: at Home they are what Chat is for.</td></tr>
        <tr><th>Threads on files</th><td>Those of this project's files.</td><td>Those of every project, each named with its project; a click goes there.</td></tr>
        <tr><th>The count on Chat's button</th><td>What is not read here: this project's conversation, groups, direct messages, this project's threads.</td><td>Groups, direct messages. Each project's own count stands in the menu of the place button.</td></tr>
        <tr><th>A file referred to with #</th><td>This project's files.</td><td>In a group or a direct message: one's own Home files cannot be referred to, since nobody else opens them. A file of a project shows to who reaches it, and as “A file you cannot open” to the others.</td></tr>
      </tbody></table>
      <p>{OTHER_PROJECT} is another project of the same workspace. A group or a direct message is the workspace's, so it is one conversation, whichever project one writes from.</p>
    </div>
  );
}
