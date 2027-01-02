// Rows 7 and 8 of the board: who sees what, and the pages of text (#744): every default with the setting that
// changes it, what phases 10 and 11 add, what was looked up with where, and the questions only the owner can answer.
import type { ComponentChildren } from "preact";
import { PROJECT, WORKSPACE } from "./data";
import { Later, Page, Rec, Src, Veto, Win } from "./kit";
import { ChatApp } from "./Chat";

const WHO: [string, ComponentChildren, ComponentChildren, ComponentChildren, ComponentChildren][] = [
  ["The project's conversation", "Reads and writes, reacts, ticks.", "The same.", <>The same, and deletes anybody's message: “Deleted by an admin of the project.”</>, <>Gone from their list at once, on every device. What they wrote stays, under their name with “No longer in this project”; a line says that they left.</>],
  ["Threads on a file", <>Starts threads, replies, ticks, resolves and reopens, on every file they can open. <strong>Commenting is not editing.</strong></>, "The same.", "The same, and deletes anybody's comment.", "Gone with the project. Their comments stay."],
  ["Tick boxes in a description", "Reads them: the description is part of the file.", "Ticks.", "Ticks.", "–"],
  ["Groups", "Member like anybody: a role in a project says nothing about a group.", "The same.", "The same. Nobody deletes another member's message in a group.", <>Unchanged: a group is the workspace's. <strong>Removed from the workspace:</strong> out of every group of it.</>],
  ["Direct messages", "With anybody of the workspace.", "The same.", "The same. Nobody else reads them, no admin either.", <>Unchanged. <strong>Removed from the workspace:</strong> the conversation closes for both; who stays still reads it, nobody writes.</>],
  ["A file referred to in a text", "Shows to who can open it; to anybody else as “A file you cannot open”, with nothing about it.", "The same.", "The same.", "–"],
  ["Being told", "By their settings.", "The same.", "The same.", "Nothing more about the project. A phone that signs out is told nothing."],
];
/** Who sees and does what, by role. */
export function Who() {
  return (
    <Page>
      <h3>Who sees what</h3>
      <p>Only accounts take part. A conversation is a file, so the rule is the one of files: who can open the project reads its conversation and the threads on its files.</p>
      <table className="tk-who"><thead><tr><th /><th>A viewer</th><th>An editor</th><th>An admin of the project</th><th>Somebody removed from the project</th></tr></thead>
        <tbody>{WHO.map(([topic, ...cells]) => <tr key={topic}><th>{topic}</th>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
      <p><strong>The administrator of the installation</strong> sees none of it: the admin plane counts (frame admin) and shows no name of a conversation, no member and no text. An administrator who is also a member of a workspace reads in the Studio what every member reads there.</p>
    </Page>
  );
}

/** A direct message with somebody who is no longer in the workspace. */
export function Lost() {
  return <Win title="Chat"><ChatApp conv="dm-emre" closed={<>Emre Demir is no longer in {WORKSPACE}. What was written stays to read; nobody writes here.</>} /></Win>;
}

const TILES: [string, string, string][] = [["Conversations", "14", "3 of projects, 4 groups, 7 direct"], ["Messages", "2 318", "212 in the last 7 days"], ["Comments in threads", "640", "on 122 files"], ["Pictures in chat", "1.2 GB", "418 pictures"], ["Phones told by push", "6", "of 9 registered"], ["Push sent, last 7 days", "1 904", "12 refused by Google"]];
/** What the admin plane shows of all this: numbers. */
export function AdminPlane() {
  return (
    <div className="tk-adm">
      <h3>Talking <Veto /></h3>
      <div className="tk-adm__tiles">{TILES.map(([label, value, says]) => <div key={label} className="tk-adm__tile"><span>{label}</span><strong>{value}</strong><small>{says}</small></div>)}</div>
      <p>The admin plane has no list of conversations, no names, no members and no text, and no way to open one. “Refused by Google” counts phones whose registration ended; they are told again after the app was opened.</p>
    </div>
  );
}

const DEFAULTS: [string, ComponentChildren, ComponentChildren][] = [
  ["The field", <>One for chat, threads, comments and descriptions: bold, italic, strikethrough, code, a link, a quote, bulleted and numbered lists, tick boxes, people behind @, files behind #. No headings, tables, colours or pictures inside the text. A message or a comment takes 10 000 letters; the count shows from nine tenths on.</>, "A constant."],
  ["Its buttons and keys", <>A row of buttons under the text. The keys are a new scope “text” of the shortcut table (frame field-formats); Ctrl + K stays the Studio's search, so a link has Ctrl + Shift + K. Typed signs do the same (“- ”, “1. ”, “[] ”, “&gt; ”).</>, "Settings › Chat: “Formatting buttons under the field”. Settings › Shortcuts lists the keys."],
  ["Which key sends", <>Enter sends, Shift + Enter makes a new line, Ctrl + Enter always sends; in a list Enter makes the next line. On the phone Enter makes a new line and the button sends.</>, "Settings › Chat: Enter “Sends the message” or “Makes a new line”."],
  ["Mentions", <>@ lists who reaches the place the text stands in: the project's members in its conversation and in threads, the members in a group. Who does not is listed below, off. @everyone in a project's conversation and a group. A mention stays a name when the person leaves.</>, "None."],
  ["References to files", <># lists the place's files, those used last first, narrowed by type; a pasted link of a file and a file dragged in become one too. Kept by the file's id: the text shows the label of now. In the recycle bin it is struck through and its card restores it; deleted for good it is “Missing file”; without access “A file you cannot open”. The file's Properties list where it is mentioned.</>, "None."],
  ["The hover card", <>After a third of a second: the picture, the label with its state, type and folder, four main properties. A click on the reference opens the file.</>, "None."],
  ["Tick boxes", <>Whoever can write where the list stands ticks and unticks: everybody in chat and threads, editors in a description. Who and when shows on a ticked box. Nobody is told about a tick.</>, "None."],
  ["Threads on a file", <>Several per file, each a comment with replies, open or resolved, one list per file. A dock panel “Threads”, in the tabs of Properties, in every window that shows a file; a line in Properties; a column in Files; on the phone the speech bubble in a file's header.</>, "Panels (hide it), View › Columns in Files."],
  ["Who comments", <>Everybody who can open the file: starts, replies, reacts, ticks, resolves and reopens, a viewer too. One's own comment is edited and deleted; an admin of the project deletes anybody's (question 3). A deleted comment with replies leaves “This message was deleted.”</>, "None."],
  ["Threads are not in the file", <>No lock is needed, they are not in the file's picture and a copy of the file starts without them. In the recycle bin a file keeps them; deleted for good, they go with it.</>, "None."],
  ["Conversations", <>One per project, made with it, for everybody who can open it; nobody leaves it, the bell quiets it. Groups: anybody of a workspace makes one, every member adds people, anybody leaves; empty, it goes. Direct messages: two people of one workspace.</>, "None."],
  ["Messages", <>By day, and by author within five minutes. A reply quotes what it answers, in the same list: no threads inside chat, since files have those. Reactions: six at hand, any emoji behind the plus. One's own message is edited (“Edited”) and deleted at any time.</>, "None."],
  ["Read state", <>Per conversation and account: read once the conversation is in front and at its end. A line “New” where it begins. Nobody sees who read what.</>, "None."],
  ["Who is writing", <>Shown to the others while one types.</>, "Settings › Chat: “Show the others that I am writing”."],
  ["Pictures", <>Up to 10 per message, 20 MB each. They stay with the conversation and are not project photos; a picture's menu has “Save to the project…”. They count in the workspace's storage.</>, "Constants."],
  ["History and search", <>Kept until deleted. 50 messages load at a time. The search looks at the names of conversations and at every message one can read, on the server.</>, "None."],
  ["What one is told about", <>A project's conversation: mentions. Groups and direct messages: every message. Threads: those one takes part in, and mentions. A conversation can say otherwise behind its bell.</>, "Settings › Notifications, the same for every device."],
  ["In the taskbar", <>A number on Chat's button for what one is told about, a dot for the rest, and the number before the browser tab's title.</>, "Settings › Taskbar, “Its count”."],
  ["In the browser", <>Asked once, with a line in Chat, then Chrome's own question. Only while the Studio is open in a tab and not in front; one box per conversation; a click opens it. With the Studio in front, a notice in its corner.</>, "Settings › Notifications: on or off, the notice, a sound (off)."],
  ["On the phone", <>Push through Firebase. Asked the first time the Chat tab is opened, never at the start of the app. One notification per conversation; a tap opens it. The phone registers with its device file and is dropped when it signs out.</>, "Settings › Notifications on the phone; the installation's Firebase settings come from its environment."],
  ["Written without a connection", <>A message goes through the outbox: it shows at once with “Waiting for a connection” and is sent in order. One the server refuses says “Not sent”, with Send again and Delete. The last 200 messages of each conversation are kept to read offline.</>, "A constant."],
  ["The phone's tab", <>Chat is a tab, in every place; a new device has it.</>, "Settings › Tabs on the device."],
  ["Icon and colour", <>Chat: two speech bubbles, in the shot lists' violet, since all fifteen colours are taken. Threads: the speech bubble the sketch's comments have.</>, "None."],
  ["Words", <>conversation, message, direct message, group, thread, comment, reply, mention, resolved and reopen go into the glossary. “message” is on the list of developer words today: it stays banned for what the program sends, and is the word for what people write.</>, "None."],
  ["Several people at once (#775)", <>Messages and comments are rows of their own, so nothing is merged. A tick changes its own box. An edit replaces the text of one's own message whole.</>, "None."],
];
/** What was set without asking, each with the setting that would change it. */
export function Defaults() {
  return (
    <Page>
      <h3>Defaults and settings <Veto /></h3>
      <p>Everything here stands unless you say no. Where somebody could want it otherwise, the setting is named; “None” means one way only, “A constant” a number in the code.</p>
      <table><thead><tr><th>Topic</th><th>Default</th><th>Setting</th></tr></thead><tbody>{DEFAULTS.map(([topic, is, setting]) => <tr key={topic}><th>{topic}</th><td>{is}</td><td>{setting}</td></tr>)}</tbody></table>
    </Page>
  );
}

/** What the later phases add to these parts, and what is left out of this round. */
export function LaterOn() {
  return (
    <Page>
      <h3>Later</h3>
      <p>The parts of this board are built so that these plug in without another shape.</p>
      <div className="tk-cols" style={{ "--tk-cols": 3 }}>
        <section className="tk-col"><h4>Phase 10 · Comments inside a file (#776) <Later /></h4><ul>
          <li><strong>A thread gets a spot.</strong> The same thread with an anchor its app defines: a stretch of a script's text, a point, region or object of a board or sketch, a time of a timeline.</li>
          <li><strong>The same list.</strong> Threads on a spot carry their pin's number; a click goes to the spot (frame threads-sketch).</li>
          <li><strong>The sketch's comments move</strong> out of the sketch's body into threads, so a viewer can write them and no lock is needed.</li>
        </ul></section>
        <section className="tk-col"><h4>Phase 11 · Tasks (#753) <Later>Phase 11</Later></h4><ul>
          <li><strong>“Make a task”</strong> in the menu of a message and of a comment (drawn off today), and on a line of a tick-box list.</li>
          <li><strong>A task has a thread</strong>: the same panel. Its description is the same field.</li>
          <li><strong>A task referred to in a text</strong> shows its status as its state, as a shot shows its ID.</li>
        </ul></section>
        <section className="tk-col"><h4>Not in this round</h4><ul>
          <li>Notifications of the computer while the Studio is closed (a service worker and web push).</li>
          <li>Reply and “Mark as read” inside Android's notification; quiet hours.</li>
          <li>UnifiedPush for self-hosters without Google.</li>
          <li>Voice messages (#635), the assistant as a member (#541), what the app itself reports (“3 photos added”), meeting notes (#747).</li>
          <li>Pinned messages, forwarding, who read what.</li>
        </ul></section>
      </div>
    </Page>
  );
}

const EXPO_FCM = "https://docs.expo.dev/push-notifications/sending-notifications-custom/", EXPO_SDK = "https://docs.expo.dev/versions/latest/sdk/notifications/", EXPO_CRED = "https://docs.expo.dev/push-notifications/fcm-credentials/";
const FCM_SEND = "https://firebase.google.com/docs/cloud-messaging/send/v1-api", FCM_TOKENS = "https://firebase.google.com/docs/cloud-messaging/manage-tokens", FCM_PRIO = "https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-priority";
const ANDROID = "https://developer.android.com/develop/ui/views/notifications/notification-permission", MDN = "https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API/Using_the_Notifications_API";
const LOOKUPS: { title: string; found: ComponentChildren; so: ComponentChildren }[] = [
  { title: "The phone's address for push", found: <>For FCM without Expo's push service the app asks for “the native device token” with <code>getDevicePushTokenAsync</code>, not <code>getExpoPushTokenAsync</code>, which needs an Expo project id (<Src href={EXPO_FCM}>Expo, Send notifications with FCM and APNs</Src>, <Src href={EXPO_SDK}>Expo, Notifications</Src>).</>, so: "The app sends this token to the installation's server with its device registration, at sign-in and at every sync. No Expo account, as the builds have none." },
  { title: "What the app's build needs", found: <><code>google-services.json</code> from the Firebase console, named in the app's configuration as <code>android.googleServicesFile</code>; it “contains public-facing identifiers” and may be committed. The plugin's settings (icon, colour, default channel) “are build-time settings” (<Src href={EXPO_CRED}>Expo, FCM credentials</Src>, <Src href={EXPO_SDK}>Expo, Notifications</Src>).</>, so: "A native module and a file per installation: a new development build, and the file comes from the deployment's environment at build time, not from this repository." },
  { title: "Android's question", found: <>From Android 13 (API 33) notifications need the permission <code>POST_NOTIFICATIONS</code>; on a new install they “are off by default”; an app that targets 13 “has complete control over when the permission dialog is displayed”; a dialog swiped away changes nothing. Recommended: wait, and ask “in context”, from something the person did (<Src href={ANDROID}>Android, Notification runtime permission</Src>). In Expo the question “will not appear until at least one notification channel is created”, and the channel comes before the token (<Src href={EXPO_SDK}>Expo, Notifications</Src>).</>, so: "Asked from the card in the Chat tab, after “Turn on” (frames phone-ask, phone-ask-android). Refused, Settings says so and leads to Android's settings (frame phone-settings-off)." },
  { title: "A tap, and a closed app", found: <>A tap is read with <code>addNotificationResponseReceivedListener</code> or <code>useLastNotificationResponse</code>. A background task runs for a message with only <code>data</code>; “the OS may decide not to deliver the notification to your app in some cases” (<Src href={EXPO_SDK}>Expo, Notifications</Src>).</>, so: "The server sends a notification with a title and a text, which Android shows by itself, and the conversation's id as data for the tap. Nothing depends on the app running in the background." },
  { title: "Sending from the server", found: <><code>POST https://fcm.googleapis.com/v1/projects/&lt;id&gt;/messages:send</code> with <code>Authorization: Bearer</code> and “a short-lived OAuth 2.0 access token derived from a service account”, scope <code>https://www.googleapis.com/auth/firebase.messaging</code>; the body is <code>{"{ message: { token, notification: { title, body }, data } }"}</code> (<Src href={FCM_SEND}>Firebase, Send a message using the FCM HTTP v1 API</Src>).</>, so: "The Worker signs the service account's key itself, with the platform's own cryptography, and keeps the access token until it ends: no new dependency. Two settings from the environment: the Firebase project and the service account's key as a secret." },
  { title: "A phone that is gone", found: <>Keep each token with the time it was last sent in. A registration is stale after a month without a connection; on Android it “is expired” after 270 days. <code>UNREGISTERED</code> (404), and <code>INVALID_ARGUMENT</code> (400) for a valid message, mean the token “will never again be valid” (<Src href={FCM_TOKENS}>Firebase, Manage FCM registration tokens</Src>).</>, so: "The token is a field of the device's file with its time. On such an answer the server forgets it; the app sends it again when it is opened." },
  { title: "How fast it arrives", found: <>Normal priority: “for backgrounded apps, delivery may be delayed”. High: FCM “attempts to deliver high priority messages immediately even if the device is in Doze mode”; they “are for time-sensitive, user-visible content” (<Src href={FCM_PRIO}>Firebase, Set message priority</Src>).</>, so: "Every push here shows a notification, so it is sent with high priority." },
  { title: "Notifications in Chrome", found: <>Only in a secure context. <code>Notification.requestPermission()</code> only “in response to a user gesture”; the answer is default, granted or denied. A <code>tag</code> makes a new notification take the place of the one with the same tag. A click by default moves “the focus to the viewport of the notification's related browsing context” (<Src href={MDN}>MDN, Using the Notifications API</Src>, <Src href="https://developer.mozilla.org/en-US/docs/Web/API/Notification/click_event">MDN, click event</Src>).</>, so: "The Studio asks from a button (frame browser-note). The tag is the conversation's id. A click brings the tab to the front and the Studio opens the conversation." },
  { title: "Not found", found: <>Whether the path without Expo's service needs anything of an Expo account: the pages read do not say. How long the access token lasts: the page says only that it is renewed. What a notification of the computer needs while no tab is open (a service worker and the Push API): not read.</>, so: "The first two are checked in the build. The third is left out of this round." },
];
/** What was read before drawing, with where, and what the board made of it; and what the owner has to bring. */
export function Lookups() {
  return (
    <Page>
      <h3>Looked up</h3>
      <p>Read on 2 January 2027. Left: what the page says. Right: what the board does with it.</p>
      <table><thead><tr><th>Topic</th><th>Found</th><th>So</th></tr></thead><tbody>{LOOKUPS.map((l) => <tr key={l.title}><th>{l.title}</th><td>{l.found}</td><td>{l.so}</td></tr>)}</tbody></table>
      <h4>What this needs from you</h4>
      <ul className="tk-points">
        <li><strong>A Firebase project</strong> per installation (production, staging), each with an Android app of that installation's package name.</li>
        <li><strong>Its <code>google-services.json</code></strong> in the deployment's environment, for “Build phone app”.</li>
        <li><strong>A service account's key</strong> of that project as a secret of the server's environment.</li>
        <li><strong>A new development build</strong>: the notifications module is native.</li>
      </ul>
    </Page>
  );
}

const QUESTIONS: { q: string; why: ComponentChildren; options: [string, ComponentChildren, boolean?][] }[] = [
  { q: "1 · Two people who share two workspaces: one direct conversation, or one in each?", why: <>Decided: direct messages and groups belong to the workspace. Most installations have one workspace; where two people share two, that rule gives them two conversations.</>, options: [
    ["A · One in each workspace", <>As decided. The list names the workspace where one has several. Leaving a workspace closes the conversation there, and its pictures count in that workspace's storage.</>, true],
    ["B · One per pair in the installation", <>One conversation whatever they share. It belongs to no workspace: whose storage it counts in, and what happens once they share none, need rules of their own.</>],
  ] },
  { q: "2 · What does a push show? It passes through Google.", why: <>Firebase delivers the notification, so its title and text go through Google's service. The text of a message is what makes a notification useful on a lock screen.</>, options: [
    ["A · Who wrote, and the first words", <>120 letters at most. Each account can choose “Only who wrote” (frame notify-settings), and an installation can set that for everybody from its environment.</>, true],
    ["B · Only who wrote, for everybody", <>“Jonas Brandt · {PROJECT}”, no text. Nothing of what was written leaves the installation; one opens the app to read.</>],
    ["C · The phone fetches the text itself", <>The push carries only ids and the app asks the server. Nothing readable passes Google, but Android may hold such a message back, and it is more to build.</>],
  ] },
  { q: "3 · Who deletes somebody else's message?", why: <>Everybody deletes their own. A project needs a way to take something away that should not stand there.</>, options: [
    ["A · An admin of the project", <>In the project's conversation and in the threads on its files; it says “Deleted by an admin of the project.” In a group and a direct message nobody but the author.</>, true],
    ["B · Nobody", <>Only the author, everywhere. Simplest; an unwanted message stays until its author removes it.</>],
    ["C · Also who made a group, in it", <>As A, and a group has an owner. One more role to explain and to hand on when the owner leaves.</>],
  ] },
];
/** What only the owner can say. */
export function Questions() {
  return (
    <Page>
      <h3>Open questions</h3>
      <p>Three. Everything else is a default in the frame “defaults”.</p>
      <div className="tk-cols" style={{ "--tk-cols": 3 }}>
        {QUESTIONS.map(({ q, why, options }) => (
          <section key={q} className="tk-col">
            <h4>{q}</h4>
            <p>{why}</p>
            <ul className="tk-options">{options.map(([name, says, rec]) => <li key={name} className={rec ? "is-pick" : undefined}><strong>{name}</strong>{rec && <Rec />}<br /><span>{says}</span></li>)}</ul>
          </section>
        ))}
      </div>
    </Page>
  );
}
