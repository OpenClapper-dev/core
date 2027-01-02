// Row 5 of the board: how one is told (#744). The count on Chat's button in the taskbar, a notification of the
// browser (its box is the browser's own and only marked), the settings, and what a mention in a thread does.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Badge, Banner, Button, List, ListRow, Select, SettingsGroup, SettingsLayout, Switch, Taskbar, TaskbarButton, TaskbarClock, Toast, cx, typeColor, typeGlyph, AppIcon } from "@openclapper/design";
import { PROJECT, conversation, thing } from "./data";
import { AT, CHAT, ChatIcon, Col, Cols, FileArt, Platform, THREADS, Win } from "./kit";
import { Conversations } from "./Chat";
import { SHOT_THREADS, ThreadsPanel } from "./Threads";

/** Chat's icon with what is not read: a number for what one is told about, a dot for the rest. */
export const Unread = ({ n, dot, size = 20 }: { n?: number; dot?: boolean; size?: number }) => <span className="tk-badged"><ChatIcon size={size} />{n ? <span className="tk-unread">{n > 99 ? "99+" : n}</span> : dot ? <span className="tk-unread tk-unread--dot" /> : null}</span>;
const file = (type: string, size = 20) => <AppIcon kind={type === "files" ? "app" : "file"} glyph={type === "files" ? "folder" : typeGlyph(type)} color={typeColor(type === "files" ? "folder" : type)} size={size} />;

function Bar({ says, n, dot, open }: { says: ComponentChildren; n?: number; dot?: boolean; open?: boolean }) {
  return (
    <div className="tk-bar"><p className="tk-says">{says}</p>
      <div className="tk-bar__desk"><Taskbar onLauncher={() => {}} onTask={() => {}}
        pinned={[{ id: "files", title: "Files", icon: file("files") }, ...(open ? [] : [{ id: "chat", title: n ? `Chat · ${n} not read` : "Chat", icon: <Unread n={n} dot={dot} /> }])]}
        tasks={[{ id: "shot", title: "12A · Arrival at the pier", icon: file("shot"), state: "active" as const }, ...(open ? [{ id: "chatw", title: "Chat", icon: <Unread n={n} dot={dot} />, state: "running" as const }] : [])]}>
        <TaskbarButton icon="search" label="Search" /><TaskbarClock>14:21</TaskbarClock>
      </Taskbar></div>
    </div>
  );
}
/** The taskbar with Chat's count, in the states it has. */
export function Bars() {
  return (
    <div className="tk-stage">
      <Bar n={6} says="Chat is pinned and closed. Six messages one is told about are not read." />
      <Bar n={6} open says="Chat is open in a window behind the shot: the count is on its button." />
      <Bar n={128} says="More than 99." />
      <Bar dot says="Only conversations one is not told about have something new: a dot, no number." />
      <Bar says="Everything is read." />
      <Platform by="The browser's tab" icon="world">“(6) {PROJECT} · OpenClapper”: the count stands before the title while the Studio is not in front.</Platform>
    </div>
  );
}

/** A notification of the browser, and the question that comes before the first one. */
export function BrowserNote() {
  return (
    <div className="tk-stage"><Cols n={2}>
      <Col title="Asked once, in Chat, when the first message arrives">
        <p className="tk-says">The Studio asks with a line of its own; Chrome's question follows the button.</p>
        <Banner tone="info" icon="bell" title="Show a notification when somebody writes to you?" action={<><Button size="sm" variant="primary">Turn on</Button><Button size="sm" variant="quiet">Not now</Button></>}>On this computer, while the Studio is open in a tab.</Banner>
        <Platform by="Chrome's question" icon="world">“studio.example.org wants to show notifications”, with Allow and Block, under the address bar.</Platform>
        <p className="tk-says">Blocked there, the Studio cannot ask again and says where to allow it:</p>
        <Banner tone="warning" icon="bell-off" title="Chrome blocks notifications for this address">Allow them in the site settings, behind the icon before the address.</Banner>
      </Col>
      <Col title="A message arrives while the Studio is not in front">
        <p className="tk-says">One box per conversation: a newer message takes the place of the one before.</p>
        <Platform by="Chrome's notification" className="tk-platform--note"><span><b>Jonas Brandt · {PROJECT}</b><br />@Ida Marek can we move 12A Arrival at the pier to the blue hour?</span></Platform>
        <ul className="tk-points">
          <li><strong>A click</strong> brings the Studio's tab to the front and opens the conversation at that message.</li>
          <li><strong>A thread</strong> is named by its file: “Jonas Brandt · 12A Arrival at the pier”. A click opens the file with its Threads panel.</li>
          <li><strong>None</strong> while one looks at that conversation, and none for what one wrote oneself.</li>
          <li><strong>With the Studio closed</strong> nothing is shown on the computer: the phone is told.</li>
        </ul>
        <p className="tk-says">While the Studio is in front and the conversation is not, a notice in its corner:</p>
        <Toast action={{ label: "Open" }} onDismiss={() => {}}><strong>Jonas Brandt</strong> mentioned you in {PROJECT}</Toast>
      </Col>
    </Cols></div>
  );
}

const TELL = [{ value: "all", label: "Every message" }, { value: "mentions", label: "Mentions of you" }, { value: "none", label: "Nothing" }];
const Line = ({ label, says, children }: { label: string; says?: string; children: ComponentChildren }) => <div className="tk-setline"><span><strong>{label}</strong>{says && <span className="tk-quiet">{says}</span>}</span>{children}</div>;
/** Settings › Notifications. `browser`: what Chrome said to the question. */
export const notifySettings = ({ browser = "granted" }: { browser?: "granted" | "default" | "denied" } = {}) => function NotifySettings() {
  const [tell, setTell] = useState<Record<string, string>>({ project: "mentions", group: "all", direct: "all", threads: "part" }), [on, setOn] = useState(browser === "granted"), [sound, setSound] = useState(false), [toast, setToast] = useState(true), [show, setShow] = useState("text");
  const pick = (k: string) => (v: string) => setTell((t) => ({ ...t, [k]: v }));
  return (
    <Win title="Your settings"><SettingsLayout title="Notifications" value="notify"
      sections={[{ label: "You", items: [{ id: "look", label: "Appearance", icon: "palette" }, { id: "files", label: "Files", icon: "folder" }, { id: "taskbar", label: "Taskbar", icon: "taskbar" }, { id: "chat", label: "Chat", icon: CHAT }, { id: "notify", label: "Notifications", icon: "bell" }, { id: "account", label: "Account", icon: "user" }, { id: "security", label: "Security", icon: "lock" }, { id: "keys", label: "Shortcuts", icon: "keyboard" }] }]}>
      <SettingsGroup title="Tell me about">
        <Line label="A project's conversation"><Select aria-label="A project's conversation" value={tell.project} onChange={pick("project")} options={TELL} /></Line>
        <Line label="Groups"><Select aria-label="Groups" value={tell.group} onChange={pick("group")} options={TELL} /></Line>
        <Line label="Direct messages"><Select aria-label="Direct messages" value={tell.direct} onChange={pick("direct")} options={TELL} /></Line>
        <Line label="Threads on files"><Select aria-label="Threads on files" value={tell.threads} onChange={pick("threads")} options={[{ value: "part", label: "Those I take part in, and mentions" }, { value: "mentions", label: "Mentions of you" }, { value: "none", label: "Nothing" }]} /></Line>
        <Line label="Conversations that say otherwise" says="Set behind a conversation's bell.">{null}</Line>
        <List aria-label="Conversations that say otherwise"><ListRow size="lg" icon="users" meta="Nothing" trailing={<Button size="sm" variant="quiet">As above</Button>}>{conversation("production").name}</ListRow></List>
      </SettingsGroup>
      <SettingsGroup title="In this browser">
        {browser === "denied" ? <Banner tone="warning" icon="bell-off" title="Chrome blocks notifications for this address">Allow them in the site settings, behind the icon before the address.</Banner>
          : <Line label="Show a notification" says={browser === "default" && !on ? "Chrome asks once whether it may." : "While the Studio is open in a tab and not in front."}><Switch checked={on} onChange={setOn} aria-label="Show a notification" /></Line>}
        <Line label="A notice in the Studio's corner" says="While the Studio is in front and the conversation is not."><Switch checked={toast} onChange={setToast} aria-label="A notice in the Studio's corner" /></Line>
        <Line label="Play a sound"><Switch checked={sound} onChange={setSound} aria-label="Play a sound" /></Line>
        <Line label="The count on Chat's button" says="Settings › Taskbar has it with the other counts."><Badge icon="taskbar">In the corner</Badge></Line>
      </SettingsGroup>
      <SettingsGroup title="On your phones and tablets">
        <List aria-label="Your phones and tablets">
          <ListRow size="lg" icon="mobile" meta="Told since 2 Jan 2027" trailing={<Badge tone="success" icon="check">On</Badge>}>Pixel 8</ListRow>
          <ListRow size="lg" icon="tablet" meta="Allow it in Android's settings of the app" trailing={<Badge tone="warning" icon="bell-off">Off on the tablet</Badge>}>Galaxy Tab S9</ListRow>
        </List>
        <Line label="A notification shows" says="It passes through Google's service on its way to the phone."><Select aria-label="A notification shows" value={show} onChange={setShow} options={[{ value: "text", label: "Who wrote, and the first words" }, { value: "who", label: "Only who wrote" }]} /></Line>
      </SettingsGroup>
    </SettingsLayout></Win>
  );
};

const Step = ({ n, title, children }: { n: number; title: string; children: ComponentChildren }) => <section className="tk-col tk-step"><h4><span className="tk-pin">{n}</span>{title}</h4>{children}</section>;
/** What a mention in a thread on a file does, in the order one meets it. */
export function MentionFlow() {
  const shot = thing("s12a");
  return (
    <div className="tk-stage"><div className="tk-cols" style={{ "--tk-cols": 4 }}>
      <Step n={1} title="One is told">
        <p className="tk-says">As for a mention in chat: the browser's notification or the notice, and the push on the phone. Whatever “Threads on files” is set to, except “Nothing”.</p>
        <Toast action={{ label: "Open" }}><strong>Jonas Brandt</strong> mentioned you in a thread on {shot.state} {shot.label}</Toast>
      </Step>
      <Step n={2} title="Chat counts it">
        <p className="tk-says">The thread stands under “Threads on files”, with the sign of a mention.</p>
        <div className={cx("tk-panel", "tk-panel--short")}><Conversations selected="thread:s12a" only="threads" /></div>
      </Step>
      <Step n={3} title="The file shows it">
        <p className="tk-says">In Files, on the tab of its Threads panel and in its Properties.</p>
        <div className="tk-mini"><span className="tk-name"><FileArt t={shot} size={24} /><span className="tk-ref__state">{shot.state}</span>{shot.label}</span><span className="tk-count-cell is-unread"><Badge tone="accent" icon={AT}>You</Badge><span className="tk-dot" /></span></div>
        <div className="tk-mini"><span className="tk-name"><Badge icon={THREADS}>Threads · 3</Badge></span><span className="tk-dot" /></div>
      </Step>
      <Step n={4} title="A click opens the thread">
        <p className="tk-says">The file's window comes to the front, the thread open at the comment. Read, it no longer counts.</p>
        <div className={cx("tk-panel", "tk-panel--short")}><ThreadsPanel of={shot} threads={SHOT_THREADS} open="t1" /></div>
      </Step>
    </div></div>
  );
}
