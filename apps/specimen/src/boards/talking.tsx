// Phases 8 and 9 of the round #756, to decide on (#744): the shared base for talking (one rich-text field with inline
// references to files, mentions and tick boxes; threads on every file) and Chat (a conversation per project, groups,
// direct messages; the Studio's app, the phone's tab, how one is told). The parts are in `talking/`. Nothing in the
// Studio, the phone, the model or the Workers changes here.
import type { ComponentType } from "preact";
import { defineBoard } from "../board";
import { Beside, Where, chat, list } from "./talking/Chat";
import { Cards, Dropped, Formats, Longest, Pasted, Refs, Sending, TickLists, field } from "./talking/Field";
import { scope } from "./talking/kit";
import { AdminPlane, Defaults, LaterOn, Lookups, Lost, Questions, Who } from "./talking/Notes";
import { Bars, BrowserNote, MentionFlow, notifySettings } from "./talking/Notify";
import { MAsk, MCamera, MField, MFile, MPush, Tablet, mList, mQueued, mSend, mSettings, mTalk, mThreads } from "./talking/Phone";
import { FilesWindow, MANY, Menus, SHOT_THREADS, SketchWindow, panel, shotWindow } from "./talking/Threads";
import { thing } from "./talking/data";

/** Every frame draws the glyphs the set lacks; `d`: the same in Set, whatever the board's switch says. */
const f = (c: ComponentType) => scope(c), d = (c: ComponentType) => scope(c, "dark");
const FIELD = { w: 620, h: 360 }, PANEL = { w: 420, h: 760 }, WIN = { w: 1180, h: 760 }, DESK = { w: 1280, h: 800 }, LIST = { w: 360, h: 760 };
const shot = thing("s12a");

export default defineBoard({
  name: "Talking: the field, threads, Chat",
  issue: 744,
  rows: [
    {
      heading: "1 · The rich-text field",
      note: <>
        <p><strong>Decided:</strong> one field for chat, threads, comments and descriptions: bold, italic, strikethrough, code, a quote, lists, links, tick boxes, people behind @, files behind #, by a pasted link or a file dragged in. A reference is kept by the file's id.</p>
        <p><strong>The field works</strong> in every frame: type, select words and press a button or its key, type @ or #, tick a box, rest on a reference. It stands on the browser's own editing here; the build gives it a model of its own.</p>
        <p><strong>Would be settings:</strong> whether Enter sends, and whether the buttons show (frame field-send).</p>
      </>,
      frames: [
        { id: "field-empty", title: "Empty", size: FIELD, Component: f(field({ says: "Its placeholder names where the text goes." })) },
        { id: "field-typing", title: "Typing", size: FIELD, Component: f(field({ initial: "<p>The pier works for the night, but the lamp</p>", focus: true, hint: true })) },
        { id: "field-formats", title: "Every format, and its key", size: { w: 1180, h: 620 }, Component: f(Formats) },
        { id: "field-formats-set", title: "The same · Set", size: { w: 1180, h: 620 }, Component: d(Formats) },
        { id: "field-ticks", title: "A tick-box list", size: { w: 1280, h: 420 }, Component: f(TickLists) },
        { id: "field-mention", title: "@: the people of the project", size: { w: 620, h: 560 }, Component: f(field({ initial: "<p>Can you look at this, @</p>", picker: { kind: "@" } })) },
        { id: "field-mention-search", title: "@ with letters typed", size: { w: 620, h: 560 }, Component: f(field({ initial: "<p>Can you look at this, @cam</p>", picker: { kind: "@", q: "cam" } })) },
        { id: "field-mention-none", title: "@: somebody without access", size: { w: 620, h: 560 }, Component: f(field({ initial: "<p>Ask @clara</p>", picker: { kind: "@", q: "clara" } })) },
        { id: "field-file", title: "#: the files used last", size: { w: 620, h: 640 }, Component: f(field({ initial: "<p>The lamp in #</p>", picker: { kind: "#" } })) },
        { id: "field-file-search", title: "# with words typed", size: { w: 620, h: 640 }, Component: f(field({ initial: "<p>The lamp in #pier</p>", picker: { kind: "#", q: "pier", cursor: 1 } })) },
        { id: "field-file-type", title: "# narrowed to a type", size: { w: 620, h: 640 }, Component: f(field({ initial: "<p>We start with #</p>", picker: { kind: "#", type: "shot" } })) },
        { id: "field-paste", title: "A pasted link of a file", size: { w: 1180, h: 420 }, Component: f(Pasted) },
        { id: "field-drop", title: "A file dragged in", size: { w: 1180, h: 520 }, Component: f(Dropped) },
        { id: "refs", title: "The reference, by type and state", size: { w: 1180, h: 640 }, Component: f(Refs) },
        { id: "refs-set", title: "The same · Set", size: { w: 1180, h: 640 }, Component: d(Refs) },
        { id: "ref-cards", title: "The hover card", size: { w: 1400, h: 720 }, Component: f(Cards) },
        { id: "field-max", title: "At its longest", size: { w: 1180, h: 520 }, Component: f(Longest) },
        { id: "field-send", title: "Which key sends, and the setting", size: { w: 1180, h: 420 }, Component: f(Sending) },
      ],
    },
    {
      heading: "2 · Threads on a file",
      note: <>
        <p><strong>Decided:</strong> several threads per file, each a comment with replies, open or resolved, one list per file, kept outside the file: no lock, and a viewer comments.</p>
        <p><strong>Proposed:</strong> a dock panel <strong>Threads</strong> in the tabs of Properties, in every window that shows a file; a line in Properties and a column in Files count them. The panel works: open a thread, reply, resolve, reopen, start one.</p>
        <p><strong>Phase 10</strong> gives a thread a spot in the file; the last frame shows the sketch's comments of today as such threads.</p>
      </>,
      frames: [
        { id: "threads-window", title: "A shot's window, Threads in front", size: WIN, Component: f(shotWindow()) },
        { id: "threads-properties", title: "The same, Properties in front: the count", size: WIN, Component: f(shotWindow({ front: "info" })) },
        { id: "threads-files", title: "Files: a column, and the line in Properties", size: WIN, Component: f(FilesWindow) },
        { id: "threads-list", title: "The list: open, not read, a mention", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS })) },
        { id: "threads-list-set", title: "The same · Set", size: PANEL, Component: d(panel({ of: shot, threads: SHOT_THREADS })) },
        { id: "thread-open", title: "A thread, open: it mentions you", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, open: "t1" })) },
        { id: "thread-ticks", title: "A reply with tick boxes, from a viewer's question", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, open: "t2" })) },
        { id: "thread-new", title: "Starting a thread", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, starting: true })) },
        { id: "threads-resolved", title: "Resolved", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, tab: "resolved" })) },
        { id: "thread-reopen", title: "A resolved thread, open: Reopen", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, tab: "resolved", open: "t4" })) },
        { id: "thread-menu", title: "A comment's menu", size: { w: 1000, h: 380 }, Component: f(Menus) },
        { id: "thread-edited", title: "An edited comment; deleting asks", size: PANEL, Component: f(panel({ of: shot, threads: SHOT_THREADS, open: "t3", asks: true })) },
        { id: "threads-viewer", title: "On a shot one only reads", size: WIN, Component: f(shotWindow({ reads: true, open: "t2" })) },
        { id: "threads-empty", title: "No thread yet", size: PANEL, Component: f(panel({ of: shot, threads: [] })) },
        { id: "threads-many", title: "Many threads: the search", size: PANEL, Component: f(panel({ of: shot, threads: MANY })) },
        { id: "threads-search", title: "Many threads, searched", size: PANEL, Component: f(panel({ of: shot, threads: MANY, q: "lamp" })) },
        { id: "threads-sketch", title: "Phase 10: the sketch's comments in the same list", size: WIN, Component: f(SketchWindow) },
      ],
    },
    {
      heading: "3 · The Chat app in the Studio",
      note: <>
        <p><strong>Decided:</strong> one conversation per project, direct messages and named groups; a conversation is a file, its messages are rows of their own; replies, reactions, editing and deleting one's own message, read state per conversation; a picture sent stays with the conversation.</p>
        <p><strong>Proposed:</strong> a window with the conversations as a panel at the left and Members as one at the right. A reply quotes what it answers, in the same list. <strong>Threads on files</strong> one takes part in stand in the list too; a click opens the file with its Threads panel (the last frame).</p>
        <p>The window works: pick a conversation, search, write, react, tick.</p>
      </>,
      frames: [
        { id: "chat", title: "The project's conversation", size: DESK, Component: f(chat({ typing: ["lena"] })) },
        { id: "chat-set", title: "The same · Set", size: DESK, Component: d(chat({ typing: ["lena"] })) },
        { id: "chat-hover", title: "The pointer on a message: React, Reply, More", size: DESK, Component: f(chat({ hover: "h8", picking: "h8" })) },
        { id: "chat-menu", title: "One's own message: its menu", size: DESK, Component: f(chat({ conv: "dm-jonas", menu: "d2" })) },
        { id: "chat-attach", title: "Pictures wait in the field; two people write", size: DESK, Component: f(chat({ staged: true, typing: ["lena", "tom"] })) },
        { id: "chat-new", title: "Scrolled up while messages came in", size: DESK, Component: f(chat({ below: 3 })) },
        { id: "chat-older", title: "Earlier messages load", size: DESK, Component: f(chat({ older: true })) },
        { id: "chat-start", title: "A direct message, from its beginning", size: DESK, Component: f(chat({ conv: "dm-jonas", start: true })) },
        { id: "chat-empty", title: "Nothing written yet", size: DESK, Component: f(chat({ conv: "dm-lena", empty: true })) },
        { id: "chat-search", title: "The search: conversations and messages", size: DESK, Component: f(chat({ q: "harbour" })) },
        { id: "chat-dm-new", title: "New direct message", size: DESK, Component: f(chat({ dialog: "dm" })) },
        { id: "chat-group-new", title: "New group", size: DESK, Component: f(chat({ dialog: "group" })) },
        { id: "chat-group", title: "A group, its members", size: DESK, Component: f(chat({ conv: "camera", members: true, start: true })) },
        { id: "chat-leave", title: "Leaving a group asks", size: DESK, Component: f(chat({ conv: "camera", members: true, dialog: "leave" })) },
        { id: "chat-bell", title: "What one is told about, per conversation", size: DESK, Component: f(chat({ bell: true })) },
        { id: "chat-threads", title: "Threads on files, listed in Chat", size: DESK, Component: f(chat({ threads: true })) },
        { id: "chat-thread-open", title: "A thread opened from Chat: beside its file", size: { w: 1800, h: 880 }, Component: f(Beside) },
      ],
    },
    {
      heading: "4 · Chat at Home and in a project",
      note: <p><strong>Decided:</strong> direct messages and groups belong to the workspace and show at Home and in every project. <strong>Proposed:</strong> in a project its conversation stands first; at Home the direct messages do, and every project's conversation is listed as the way there.</p>,
      frames: [
        { id: "where-project", title: "The list in a project", size: LIST, Component: f(list({ where: "project", selected: "harbour" })) },
        { id: "where-home", title: "The list at Home", size: LIST, Component: f(list({ where: "home", selected: "dm-jonas" })) },
        { id: "where-home-window", title: "Chat at Home", size: DESK, Component: f(chat({ where: "home", conv: "dm-jonas", start: true })) },
        { id: "where-table", title: "What the list shows, by place", size: { w: 1280, h: 520 }, Component: Where },
      ],
    },
    {
      heading: "5 · How one is told",
      note: <>
        <p><strong>Decided:</strong> a count in the Studio's taskbar and on the phone's tab, notifications of the browser in the Studio, push on the phone through Firebase.</p>
        <p>The dashed boxes are where the browser draws its own: what it looks like is the browser's. <strong>Would be settings:</strong> what one is told about by kind of conversation and per conversation, the notification, the notice, a sound.</p>
      </>,
      frames: [
        { id: "taskbar", title: "The count in the taskbar", size: { w: 1100, h: 680 }, Component: f(Bars) },
        { id: "browser-note", title: "The browser's notification, and the question before it", size: { w: 1280, h: 640 }, Component: f(BrowserNote) },
        { id: "notify-settings", title: "Settings › Notifications", size: { w: 1280, h: 980 }, Component: f(notifySettings()) },
        { id: "notify-settings-set", title: "The same · Set, Chrome not asked yet", size: { w: 1280, h: 980 }, Component: d(notifySettings({ browser: "default" })) },
        { id: "notify-blocked", title: "Chrome blocks them", size: { w: 1280, h: 980 }, Component: f(notifySettings({ browser: "denied" })) },
        { id: "notify-mention", title: "What a mention in a thread does", size: { w: 1600, h: 720 }, Component: f(MentionFlow) },
      ],
    },
    {
      heading: "6 · The phone and the tablet",
      note: <>
        <p><strong>Proposed:</strong> Chat is a tab with its count. A conversation is one step in; its field stands above the keyboard with four formats, @ and # as sheets, and the paper clip for the camera, pictures and files. A file's menu has “Send to chat…”, and its header the speech bubble that leads to its threads.</p>
        <p>What is written without a connection goes through the outbox. Android's keyboard, its notification and its question are Android's and only marked.</p>
      </>,
      frames: [
        { id: "phone-list", title: "The Chat tab", size: "phone", device: true, Component: f(mList()) },
        { id: "phone-list-set", title: "The same · Set", size: "phone", device: true, Component: d(mList()) },
        { id: "phone-home", title: "The Chat tab at Home", size: "phone", device: true, Component: f(mList({ where: "home" })) },
        { id: "phone-talk", title: "A conversation", size: "phone", device: true, Component: f(mTalk({ typing: ["lena"] })) },
        { id: "phone-keys", title: "Writing: the field above the keyboard", size: "phone", device: true, Component: f(mTalk({ conv: "dm-jonas", keys: true })) },
        { id: "phone-field", title: "The field on the phone", size: "phone", device: true, Component: f(MField) },
        { id: "phone-mention", title: "@ as a sheet", size: "phone", device: true, Component: f(mTalk({ conv: "dm-jonas", sheet: "@" })) },
        { id: "phone-file", title: "# as a sheet", size: "phone", device: true, Component: f(mTalk({ conv: "dm-jonas", sheet: "#" })) },
        { id: "phone-attach", title: "The paper clip", size: "phone", device: true, Component: f(mTalk({ conv: "dm-jonas", sheet: "attach" })) },
        { id: "phone-camera", title: "The camera, straight into a message", size: "phone", device: true, Component: f(MCamera) },
        { id: "phone-offline", title: "Written without a connection", size: "phone", device: true, Component: f(mQueued()) },
        { id: "phone-failed", title: "Sent later, and one refused", size: "phone", device: true, Component: f(mQueued({ failed: true })) },
        { id: "phone-send", title: "A file's menu: Send to chat…", size: "phone", device: true, Component: f(mSend()) },
        { id: "phone-send-pick", title: "Which conversation", size: "phone", device: true, Component: f(mSend({ step: "pick" })) },
        { id: "phone-file-page", title: "A file's page: the way to its threads", size: "phone", device: true, Component: f(MFile) },
        { id: "phone-threads", title: "A file's threads", size: "phone", device: true, Component: f(mThreads()) },
        { id: "phone-thread", title: "A thread, open", size: "phone", device: true, Component: f(mThreads({ open: "t1" })) },
        { id: "phone-ask", title: "The first time in Chat: the offer", size: "phone", device: true, Component: f(mList({ ask: true })) },
        { id: "phone-ask-android", title: "Android's question", size: "phone", device: true, Component: f(MAsk) },
        { id: "phone-push", title: "A push notification, and what a tap opens", size: "phone", device: true, Component: f(MPush) },
        { id: "phone-settings", title: "Settings › Notifications", size: "phone", device: true, Component: f(mSettings()) },
        { id: "phone-settings-off", title: "Android said no", size: "phone", device: true, Component: f(mSettings({ denied: true })) },
        { id: "tablet", title: "The tablet: list and conversation", size: "tablet", device: true, Component: f(Tablet) },
      ],
    },
    {
      heading: "7 · Who sees what",
      note: <p><strong>Decided:</strong> accounts only; viewers may comment. <strong>Proposed:</strong> the table, what a direct message is once the other person left the workspace, and that the installation's administrator sees numbers only.</p>,
      frames: [
        { id: "who", title: "By role", size: { w: 1400, h: 540 }, Component: Who },
        { id: "who-viewer", title: "A viewer of the shot comments", size: WIN, Component: f(shotWindow({ reads: true, starting: true })) },
        { id: "who-left", title: "Somebody who left: their messages stay", size: DESK, Component: f(chat()) },
        { id: "who-dm-lost", title: "A direct message with somebody who is no longer in the workspace", size: DESK, Component: f(Lost) },
        { id: "admin", title: "The admin plane: numbers only", size: { w: 1100, h: 460 }, Component: AdminPlane },
      ],
    },
    {
      heading: "8 · Defaults, later, looked up, questions",
      note: <p>What was set without asking, each with the setting that changes it; what phases 10 and 11 add to these parts; what was read about Firebase, Android's permission and Chrome's notifications, with where; and the three questions a setting cannot answer.</p>,
      frames: [
        { id: "defaults", title: "Defaults and settings", size: { w: 1400, h: 1420 }, Component: Defaults },
        { id: "later", title: "Later", size: { w: 1400, h: 560 }, Component: LaterOn },
        { id: "lookups", title: "Looked up, with where", size: { w: 1400, h: 960 }, Component: Lookups },
        { id: "questions", title: "Open questions", size: { w: 1400, h: 500 }, Component: Questions },
      ],
    },
  ],
});
