// Row 6 of the board: Chat and a file's threads on the phone and the tablet (#744). On the design system's phone
// parts; the phone app's own are React Native (`apps/mobile/src/ui`). Android's keyboard, its notification and its
// question about notifications are Android's and only marked. The lists and the field work; nothing is sent.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Badge, Banner, BottomSheet, BottomTabs, Button, HeaderAction, Icon, List, ListRow, Screen, ScreenHeader, SearchInput, Select, Shutter, Switch, TouchButton, cx, type IconName } from "@openclapper/design";
import { CONVERSATIONS, ME, PROJECT, conversation, first, picture, thing } from "./data";
import { AT, CHAT, CLIP, HASH, Keyboard, Platform, THREADS, TICKS } from "./kit";
import { Conversations, Talk, type TalkProps } from "./Chat";
import { Message, type Msg } from "./Message";
import { FilePicker, FileRef, PeoplePicker, RichField } from "./Rich";
import { SHOT_THREADS, ThreadsPanel, type PanelProps } from "./Threads";

const TABS: { id: string; label: string; icon: IconName }[] = [{ id: "camera", label: "Camera", icon: "camera" }, { id: "files", label: "Files", icon: "folder" }, { id: "list", label: "Shot list", icon: "list" }, { id: "chat", label: "Chat", icon: CHAT }, { id: "settings", label: "Settings", icon: "settings" }];
/** The tab bar with what is not read on the Chat tab. */
const Tabs = ({ value = "chat", side, n = 6 }: { value?: string; side?: boolean; n?: number }) => <div className={cx("tk-m-tabs", side && "tk-m-tabs--side")}><BottomTabs value={value} tabs={TABS} side={side} />{n > 0 && <span className="tk-unread tk-m-tabs__n">{n}</span>}</div>;
const Wrap = ({ children, over }: { children: ComponentChildren; over?: ComponentChildren }) => <div className="tk-m-wrap">{children}{over}</div>;

/** The Chat tab: the list of conversations. `ask`: the card that offers notifications, the first time the tab is opened. */
export const mList = ({ where = "project", ask, q }: { where?: "project" | "home"; ask?: boolean; q?: string } = {}) => function ChatTab() {
  const [asking, setAsking] = useState(!!ask);
  return (
    <Wrap><Screen header={<ScreenHeader title="Chat" subtitle={where === "home" ? "Home" : PROJECT} actions={<HeaderAction icon="plus" label="New direct message or group" />} />} footer={<Tabs />}>
      {asking && <div className="tk-m-card"><Icon name="bell" size={24} /><strong>Get told when somebody writes to you</strong><span>Android asks whether OpenClapper may show notifications.</span>
        <div><TouchButton variant="primary" onClick={() => setAsking(false)}>Turn on</TouchButton><TouchButton variant="quiet" onClick={() => setAsking(false)}>Not now</TouchButton></div></div>}
      <Conversations where={where} q={q} selected="" />
    </Screen></Wrap>
  );
};

/** One conversation, one step in. `keys`: Android's keyboard is up. `offline`: no connection. */
export const mTalk = ({ keys, offline, sheet, ...talk }: TalkProps & { keys?: boolean; offline?: boolean; sheet?: "@" | "#" | "attach" } = {}) => function Conversation() {
  const c = conversation(talk.conv ?? "harbour");
  return (
    <Wrap over={sheet === "@" ? <BottomSheet title="Mention somebody" onClose={() => {}}><SearchInput size="lg" value="" placeholder="Names, positions" /><PeoplePicker /></BottomSheet>
      : sheet === "#" ? <BottomSheet title="Refer to a file" onClose={() => {}}><SearchInput size="lg" value="pier" placeholder="Words of its label" /><FilePicker q="pier" /></BottomSheet>
      : sheet === "attach" ? <BottomSheet title="Add to the message" onClose={() => {}}><List>
        <ListRow size="touch" icon="camera" chevron>Take a photo</ListRow>
        <ListRow size="touch" icon="image" chevron>Pictures of this phone</ListRow>
        <ListRow size="touch" icon="folder" chevron>A file of {PROJECT}</ListRow>
        <ListRow size="touch" icon={TICKS}>Tick boxes</ListRow>
      </List></BottomSheet> : null}>
      <Screen scroll={false} header={<ScreenHeader title={c.name} subtitle={c.kind === "direct" ? undefined : `${c.members.length} members`} onBack={() => {}} actions={<HeaderAction icon={c.notify === "none" ? "bell-off" : "bell"} label="What you are told about" />} />} footer={keys ? <Keyboard /> : undefined}>
        <div className="tk-m-talk">
          {offline && <Banner tone="warning" icon="wifi-off" title="No connection">What you write is sent when it is back.</Banner>}
          <Talk touch {...talk} />
        </div>
      </Screen>
    </Wrap>
  );
};

const OFFLINE: Msg[] = [
  { id: "o1", by: "jonas", at: "14:12", body: <p>Can we move <FileRef id="s12a" /> to the blue hour?</p> },
  { id: "o2", by: ME, at: "14:31", body: <p>Yes. I am at the pier now, the lamp is off until nine.</p>, state: "waiting" },
  { id: "o3", by: ME, at: "14:31", body: <p>Picture follows.</p>, pictures: [215], state: "waiting", more: true },
];
/** Written without a connection: it waits in the outbox and is sent in order; and a message the server refused. */
export const mQueued = ({ failed }: { failed?: boolean } = {}) => function Queued() {
  const c = conversation("harbour");
  return (
    <Wrap><Screen scroll={false} header={<ScreenHeader title={c.name} subtitle={`${c.members.length} members`} onBack={() => {}} />}>
      <div className="tk-m-talk">
        {!failed && <Banner tone="warning" icon="wifi-off" title="No connection">What you write is sent when it is back.</Banner>}
        <div className="tk-talk tk-talk--touch"><div className="tk-talk__list">
          {OFFLINE.slice(0, failed ? 1 : 3).map((m) => <Message key={m.id} m={m} touch />)}
          {failed && <><Message m={{ ...OFFLINE[1], state: undefined }} touch /><Message m={{ id: "o4", by: ME, at: "14:33", body: <p>See <FileRef id="wide" /> for the angle.</p>, state: "failed", more: true }} touch /></>}
        </div><div className="tk-talk__foot"><RichField placeholder={`Write to ${c.name}`} bar="touch" attach /></div></div>
      </div>
    </Screen></Wrap>
  );
};

/** The camera, opened from a message: the photo goes into the message and stays with the conversation. */
export function MCamera() {
  return (
    <Wrap><div className="tk-m-cam"><img src={picture(215)} alt="" />
      <div className="tk-m-cam__top"><button type="button" className="oc-m-btn" aria-label="Back"><Icon name="arrow-left" size={24} /></button><span><strong>Photo for {PROJECT}</strong><span>Goes into the message, not among the project's photos</span></span></div>
      <div className="tk-m-cam__foot"><Shutter /></div>
    </div></Wrap>
  );
}

/** "Send to chat" from a file's menu, and the choice of the conversation. */
export const mSend = ({ step = "menu" }: { step?: "menu" | "pick" } = {}) => function SendTo() {
  const t = thing("lamp");
  return (
    <Wrap over={step === "menu" ? <BottomSheet title={t.label} onClose={() => {}}><List>
      <ListRow size="touch" icon="edit">Rename</ListRow><ListRow size="touch" icon={CHAT} selected>Send to chat…</ListRow><ListRow size="touch" icon={THREADS} meta="2 open">Threads</ListRow><ListRow size="touch" icon="folder">Move…</ListRow><ListRow size="touch" icon="trash">Delete</ListRow>
    </List></BottomSheet> : <BottomSheet title={`Send “${t.label}” to`} onClose={() => {}}>
      <List>{CONVERSATIONS.slice(0, 5).map((c, i) => <ListRow key={c.id} size="touch" selected={i === 0} icon={c.kind === "direct" ? "user" : c.kind === "group" ? "users" : "reel"} meta={c.kind === "project" ? "This project" : c.kind === "group" ? "Group" : undefined}>{c.name}</ListRow>)}</List>
      <RichField placeholder="Say something about it" bar="none" initial="" sendLabel="Send" />
    </BottomSheet>}>
      <Screen header={<ScreenHeader title={t.label} subtitle="Photo" onBack={() => {}} actions={<><HeaderAction icon={THREADS} label="Threads, 2 open" /><HeaderAction icon="more-vertical" label="More" /></>} />}>
        <img className="tk-m-photo" src={picture(t.hue!)} alt="" />
        <List>{t.facts?.map(([k, v]) => <ListRow key={k} size="touch" meta={v}>{k}</ListRow>)}</List>
      </Screen>
    </Wrap>
  );
};

/** A file's page: the speech bubble in its header leads to its threads, and a row counts them. */
export function MFile() {
  const t = thing("s12a");
  return (
    <Wrap><Screen header={<ScreenHeader title={`${t.state} · ${t.label}`} subtitle="Shot" onBack={() => {}} actions={<><span className="tk-m-action"><HeaderAction icon={THREADS} label="Threads, 3 open" /><span className="tk-unread">3</span></span><HeaderAction icon="more-vertical" label="More" /></>} />} footer={<Tabs value="files" />}>
      <img className="tk-m-photo" src={picture(t.hue!)} alt="" />
      <List>
        {t.facts?.map(([k, v]) => <ListRow key={k} size="touch" meta={v}>{k}</ListRow>)}
        <ListRow size="touch" icon={THREADS} chevron trailing={<Badge tone="accent" icon={AT}>You</Badge>} meta="3 open">Threads</ListRow>
      </List>
    </Screen></Wrap>
  );
}
/** The threads of a file, a page over it. */
export const mThreads = (p: Partial<PanelProps> = {}) => function MThreads() {
  const t = thing("s12a");
  return <Wrap><Screen scroll={false} header={<ScreenHeader title="Threads" subtitle={`${t.state} · ${t.label}`} onBack={() => {}} />}><div className="tk-m-threads"><ThreadsPanel of={t} threads={SHOT_THREADS} {...p} /></div></Screen></Wrap>;
};

/** A push notification, as the place where Android draws it, and what a tap opens. */
export function MPush() {
  return (
    <Wrap><div className="tk-m-lock">
      <span className="tk-m-lock__time">14:12</span>
      <Platform by="Android's notification" className="tk-platform--note"><span><b>Jonas Brandt · {PROJECT}</b><br />@Ida Marek can we move 12A Arrival at the pier to the blue hour?</span></Platform>
      <Platform by="Android's notification" className="tk-platform--note"><span><b>Priya Nair · Lighting plan, pier</b><br />Moved it two metres to the shed.</span></Platform>
      <ul className="tk-points">
        <li><strong>A tap</strong> opens the app at the conversation, or at the file's threads, in the place it belongs to.</li>
        <li><strong>One per conversation</strong>: its messages pile up in it, as Android shows a conversation.</li>
        <li><strong>Read elsewhere</strong>, in the Studio or on the tablet, it goes away here.</li>
        <li><strong>Signed out</strong>, the phone gets none.</li>
      </ul>
    </div></Wrap>
  );
}

/** Android's own question, after "Turn on". */
export function MAsk() {
  return (
    <Wrap over={<div className="tk-m-scrim"><Platform by="Android's question" icon="bell">“Allow OpenClapper to send you notifications?” with Allow and Don't allow. Android 13 and later; before that nothing is asked.</Platform></div>}>
      <Screen header={<ScreenHeader title="Chat" subtitle={PROJECT} />} footer={<Tabs />}><Conversations selected="" /></Screen>
    </Wrap>
  );
}

const TELL = [{ value: "all", label: "Every message" }, { value: "mentions", label: "Mentions of you" }, { value: "none", label: "Nothing" }];
/** Settings › Notifications on the phone. `denied`: Android said no. */
export const mSettings = ({ denied }: { denied?: boolean } = {}) => function MSettings() {
  const [on, setOn] = useState(!denied), [tell, setTell] = useState<Record<string, string>>({ project: "mentions", group: "all", direct: "all", threads: "part" });
  const row = (k: string, label: string, options = TELL) => <div className="tk-setline"><strong>{label}</strong><Select aria-label={label} value={tell[k]} onChange={(v) => setTell((t) => ({ ...t, [k]: v }))} options={options} /></div>;
  return (
    <Wrap><Screen padded header={<ScreenHeader title="Notifications" subtitle="Settings" onBack={() => {}} />}>
      {denied ? <Banner tone="warning" icon="bell-off" title="Android does not let OpenClapper show notifications" action={<Button size="sm">Open Android's settings</Button>}>Allow them there to be told on this phone.</Banner>
        : <div className="tk-setline"><span><strong>On this phone</strong><span className="tk-quiet">Also while the app is closed.</span></span><Switch checked={on} onChange={setOn} aria-label="On this phone" /></div>}
      <p className="tk-m-label">Tell me about</p>
      {row("project", "A project's conversation")}{row("group", "Groups")}{row("direct", "Direct messages")}
      {row("threads", "Threads on files", [{ value: "part", label: "Those I take part in" }, { value: "mentions", label: "Mentions of you" }, { value: "none", label: "Nothing" }])}
      <p className="tk-m-hint">The same for every device of your account. A conversation can say otherwise, behind its bell.</p>
    </Screen></Wrap>
  );
};

/** The tablet: the tabs at the side, the list and the conversation beside each other. */
export function Tablet() {
  const [conv, setConv] = useState("harbour"), c = conversation(conv === "threads" ? "harbour" : conv);
  return (
    <div className="tk-m-tablet">
      <Tabs side />
      <Screen className="tk-m-tablet__list" header={<ScreenHeader title="Chat" subtitle={PROJECT} actions={<HeaderAction icon="plus" label="New direct message or group" />} />}><Conversations selected={conv} onPick={setConv} /></Screen>
      <Screen scroll={false} header={<ScreenHeader title={c.name} subtitle={c.kind === "direct" ? undefined : `${c.members.length} members`} actions={<><HeaderAction icon="users" label="Members" /><HeaderAction icon="bell" label="What you are told about" /></>} />}>
        <div className="tk-m-talk"><Talk key={c.id} touch conv={c.id} typing={c.id === "harbour" ? ["lena"] : undefined} /></div>
      </Screen>
    </div>
  );
}

/** The field on the phone: what its bar has, and what is behind the plus. */
export function MField() {
  return (
    <Wrap><Screen padded header={<ScreenHeader title="The field on the phone" />}>
      <p className="tk-m-hint">Bold, italic, a list and tick boxes stand in the bar; @ and # open a sheet; the paper clip has the camera, pictures and files. Enter makes a new line, the button sends.</p>
      <RichField placeholder={`Write to ${first("jonas")}`} bar="touch" attach initial="<p>The lamp is <b>off</b> until nine.</p>" />
      <p className="tk-m-label">What the bar leaves out</p>
      <List>{[["Strikethrough, code, a quote, a numbered list, a link", "Typed as in the Studio, or written there"], ["The hover card", "A long press on a reference shows it as a sheet"], ["Keys", "A keyboard that is plugged in has the Studio's"]].map(([a, b]) => <ListRow key={a} size="touch" className="tk-m-two" icon={a === "Keys" ? "keyboard" : a === "The hover card" ? HASH : CLIP}><span className="tk-conv__main"><span>{a}</span><span className="tk-quiet">{b}</span></span></ListRow>)}</List>
    </Screen></Wrap>
  );
}
