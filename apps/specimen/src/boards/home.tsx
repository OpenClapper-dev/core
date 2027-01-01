// Phase 2 of the round #756, to decide on (#748): the account's Home as a desktop of its own beside a project's, the
// boundary between the two, and access per project. The parts are in `home/`. Nothing in the Studio, the phone or the
// Worker changes here. Default folders are drawn with candidate B of #746 (the board `folders-tasks`), not chosen yet.
import { defineBoard } from "../board";
import { Carries, CopyDone, CopyMenu, CopyPick, presets } from "./home/Copy";
import { Admin, Grants, Member, MemberLooks, Offers } from "./home/Gate";
import { Layouts, Reached, Ways } from "./home/Hardware";
import { themed } from "./home/kit";
import { camera, files, frame, gate } from "./home/Phone";
import { Added, Arrived, First, home, menu, picker, project } from "./home/Places";
import { AccessRules, Before, InHome, InProject, ProjectMembers, WorkspaceMembers, Yours, extensions } from "./home/Settings";
import { LENAS } from "./home/data";
import { Cues, Matrix, Switching } from "./home/Where";

const DESK = { w: 1280, h: 900 }, SMALL = { w: 960, h: 600 }, PICK = { w: 620, h: 560 }, SET = { w: 940, h: 640 }, WIDE = { w: 1100, h: 900 }, WIN = { w: 1000, h: 640 };

export default defineBoard({
  name: "Home beside a project",
  issue: 748,
  rows: [
    {
      heading: "1 · Two places, one shell",
      note: <>
        <p><strong>Home</strong> is the account's own desktop: the same windows, taskbar, launcher and Files as a project's. What differs is what the place offers. Left Home, right the project “Ruinenlust”, each with its launcher open, its desktop icons and its Files.</p>
        <p><strong>Which place one is in: the place button</strong>, at the start of the taskbar beside the launcher, with the place's glyph and name (today's project button, moved from the right end, with Home in it). Recommended alone: it is always in sight, also under a maximised window, and it is the way to another place. The frame “Telling the places apart” has two stronger candidates beside it.</p>
        <p><strong>Files shows the place one is in, and nothing of the other</strong> (today a project's Files has the home's tree under the project's). In a project one is in the project.</p>
        <p><strong>Would be settings:</strong> a desktop picture per place; “Show Home in a project's Files” (off).</p>
      </>,
      frames: [
        { id: "home", title: "Home", size: DESK, Component: home() },
        { id: "project", title: "A project", size: DESK, Component: project() },
        { id: "home-set", title: "Home · Set", size: DESK, Component: themed(home(), "dark") },
        { id: "project-set", title: "A project · Set", size: DESK, Component: themed(project(), "dark") },
      ],
    },
    {
      heading: "What lives where",
      note: <>
        <p>As decided on 2027-01-01. A lock marks what only an account with the grant “Flows and hardware” sees (row 4); “New at home” marks a file type that is the project's alone today.</p>
        <p><strong>Home's glyph</strong> is a switch on the second frame, and the whole board follows it. Recommended: <strong>the house</strong>, which says “Home” without its word. It is the Set's glyph today, so a set would get another one (a building on this board). The other candidate is the person, which Files draws the home's tree with today and which the account button has too.</p>
      </>,
      frames: [
        { id: "where", title: "Apps and file types by place", size: { w: 1900, h: 640 }, Component: Matrix },
        { id: "cue", title: "Telling the places apart · Home's glyph", size: { w: 1900, h: 440 }, Component: Cues },
      ],
    },
    {
      heading: "2 · Moving between them",
      note: <>
        <p><strong>The place button's menu</strong> has Home, the projects one reaches, New project and All projects (a page of Home's Settings). Search lists the places as it lists projects today.</p>
        <p><strong>Each place keeps its own desktops and windows</strong> (recommended). That is what happens between projects today: the switch puts one desktop away and brings the other back as it was left, extra OS windows close and reopen with their desktop, and an app with something not saved asks first.</p>
        <p><strong>A window of a home file does not stay open in a project.</strong> What a project needs of the account (remotes, devices, camera layouts, one's own settings) it offers itself, marked “From your Home” (rows 3 and 5).</p>
        <p><strong>Would be a setting:</strong> “When the Studio starts: the place used last · Home · ask”. With “ask”, the third frame is the first screen.</p>
      </>,
      frames: [
        { id: "switch-menu", title: "The place button's menu", size: SMALL, Component: menu() },
        { id: "switch-arrived", title: "In Home: its own windows are back", size: SMALL, Component: Arrived },
        { id: "switch-picker", title: "The places as a screen (“ask”)", size: PICK, Component: picker() },
        { id: "switch-rules", title: "What a switch does", size: { w: 1400, h: 750 }, Component: Switching },
      ],
    },
    {
      heading: "3 · Hardware, reached from a project",
      note: <>
        <p>Devices and remotes are the account's and live in Home; a flow is the project's, names those devices, and is worked on with a remote beside it.</p>
        <p><strong>Recommended: A.</strong> A project's launcher has a group <strong>From your Home</strong>: Camera layouts and Devices for everyone, Remotes while the project has Hardware on. They open as ordinary windows of the project's desktop (snapped beside the flow, pinned to its taskbar) and carry the mark of Home in their title bar, on their launcher icon and on a flow's track. It is what the Studio does today, said out loud: an app names the places that offer it and whose files it shows.</p>
        <p><strong>Camera layouts: the same way.</strong> The phone's camera uses them in every place, and Devices leads to them.</p>
        <p><strong>Would be a setting:</strong> none. A remote docked inside the flow's window (C) can be added to A later.</p>
      </>,
      frames: [
        { id: "hw-project", title: "A · A remote beside a flow, in the project", size: DESK, Component: Reached },
        { id: "hw-ways", title: "The three ways", size: { w: 1900, h: 575 }, Component: Ways },
        { id: "hw-layouts", title: "Camera layouts, from a project without the grant", size: DESK, Component: Layouts },
      ],
    },
    {
      heading: "4 · The feature gate per account",
      note: <>
        <p><strong>One grant, “Flows and hardware”</strong> (recommended), set on the account in the admin plane: a column of the accounts and a switch in the account's dialog. Flows needs Hardware and remotes are part of it, so three switches could only be set wrongly.</p>
        <p><strong>A project's Settings › Extensions</strong> exists only for an account with the grant; whoever made the project switches there. For anybody else the page is not in the list.</p>
        <p><strong>A member without the grant in a project with Flows on: the flows are not there</strong> (recommended), as decided (“nobody else ever sees them”) and as with an extension that is off: no Flows app, no folder Flows, no lights on compositions, everything else as always. The other answer, flows to look at, is the last frame: it shows tracks of devices the person does not have and a feature they cannot use.</p>
        <p><strong>Would be a setting:</strong> none; splitting the grant later only adds switches.</p>
      </>,
      frames: [
        { id: "gate-admin", title: "The admin plane: an account's grant", size: { w: 1240, h: 700 }, Component: Admin },
        { id: "gate-grants", title: "One grant or three · where it is asked", size: { w: 1240, h: 700 }, Component: Grants },
        { id: "gate-ext", title: "Extensions: granted, and the project is theirs", size: SET, Component: extensions("creator") },
        { id: "gate-ext-granted", title: "Granted, someone else's project", size: SET, Component: extensions("granted") },
        { id: "gate-ext-other", title: "Anybody else: no such page", size: SET, Component: extensions("other") },
        { id: "gate-offers", title: "What each place offers", size: { w: 1620, h: 680 }, Component: Offers },
        { id: "gate-member", title: "A project with Flows on, seen by two people", size: { w: 1900, h: 820 }, Component: Member },
        { id: "gate-member-looks", title: "The other answer: look only", size: { w: 900, h: 420 }, Component: MemberLooks },
      ],
    },
    {
      heading: "5 · Settings, split by scope",
      note: <>
        <p><strong>In a project, Settings has the project's pages</strong> (with Members, row 6) and one entry <strong>Your settings</strong>. <strong>In Home</strong> it has You, the workspaces, and All projects, which is also where the place menu's “All projects…” leads.</p>
        <p><strong>“Your settings” opens Home's Settings as a window here</strong> (recommended), marked “From your Home” like a remote: changing the theme or a shortcut should not cost the project's desktop. The other way, going to Home for it, is what the place button does anyway.</p>
        <p><strong>Would be a setting:</strong> none.</p>
      </>,
      frames: [
        { id: "set-before", title: "Today: four scopes in one window", size: SET, Component: Before },
        { id: "set-project", title: "After, in a project", size: SET, Component: InProject },
        { id: "set-home", title: "After, in Home", size: SET, Component: InHome },
        { id: "set-yours", title: "Your settings, opened from a project", size: { w: 1100, h: 700 }, Component: Yours },
      ],
    },
    {
      heading: "6 · Access per project",
      note: <>
        <p>The workspace stays the organisation: its people, each with a role that holds in every project of it. <strong>A project's Members page</strong> lists them with the role they have here, which can be set to another one or to “No access to this project”, and it adds someone from outside to this project alone. <strong>The workspace's page</strong> shows where a project says otherwise.</p>
        <p><strong>Roles as today</strong> (viewer, editor, admin, owner), in today's words; no fifth role and no owner per project. Owners and admins of the workspace are not narrowed by a project, since they manage its members.</p>
        <p><strong>Someone who reaches two of five projects</strong> sees two, in the picker and in the place menu; the others answer as if they did not exist, as another workspace's projects do today.</p>
        <p><strong>Would be a setting:</strong> per workspace “New members reach every project” (on); off, a member reaches only the projects they are added to.</p>
      </>,
      frames: [
        { id: "acc-project", title: "The project's Members", size: WIDE, Component: ProjectMembers },
        { id: "acc-workspace", title: "The workspace's Members", size: WIDE, Component: WorkspaceMembers },
        { id: "acc-picker", title: "Lena Ortiz reaches two of five", size: PICK, Component: picker({ reach: LENAS, as: "Lena Ortiz" }) },
        { id: "acc-rules", title: "The rules · the Team list, later", size: { w: 1400, h: 470 }, Component: AccessRules },
      ],
    },
    {
      heading: "7 · Optics presets in both places",
      note: <>
        <p>The Optics presets app lists <strong>the presets of the place one is in</strong>, and a new one goes there. No library and no sharing: a preset of one's own gets into a project by “Copy to a project…”.</p>
        <p><strong>The phone's frame picker in a project has two groups</strong>, “This project's” and “Yours”; in Home only one's own. <strong>Recommended: a photo taken in a project with one of “Yours” copies that preset into the project</strong> (once; it then stands under “This project's” too), so the frame on the photo means something to everyone there and the project stays whole when people change.</p>
        <p><strong>Would be a setting:</strong> the order of the two groups.</p>
      </>,
      frames: [
        { id: "opt-home", title: "Optics presets in Home", size: WIN, Component: presets("home") },
        { id: "opt-project", title: "Optics presets in a project", size: WIN, Component: presets("project") },
        { id: "opt-phone", title: "The camera's frame picker, in a project", size: "phone", device: true, Component: frame("project") },
        { id: "opt-phone-home", title: "The same in Home", size: "phone", device: true, Component: frame("home") },
      ],
    },
    {
      heading: "8 · From Home into a project",
      note: <>
        <p><strong>“Copy to a project…”</strong> on a home file (its menu, File in its app): pick a project one may change, the copy lands in its type's default folder, and the toast leads to it. The file stays at home; the copy is detached.</p>
        <p><strong>Would be a setting:</strong> none. Keeping a note of where a copy came from, to offer “Update from Home”, is left out on purpose: no libraries.</p>
      </>,
      frames: [
        { id: "copy-menu", title: "A home file's menu", size: WIN, Component: CopyMenu },
        { id: "copy-pick", title: "Which project", size: { w: 700, h: 620 }, Component: CopyPick },
        { id: "copy-done", title: "Copied", size: WIN, Component: CopyDone },
        { id: "copy-carries", title: "What the copy carries", size: { w: 1400, h: 480 }, Component: Carries },
      ],
    },
    {
      heading: "9 · The phone and the tablet",
      note: <>
        <p><strong>Home is a place in the same list as the projects</strong>, first in it. <strong>The tabs follow the place:</strong> this phone was given Camera, Files, Shots and Shot list; in Home the two that are a project's wait, as a tab of an extension that is off does today. The place stands in every header and on the camera, where a tap changes it.</p>
        <p><strong>The camera works in Home</strong> (photos are in both places): what is taken goes to Home › Photos.</p>
        <p><strong>Would be settings:</strong> Devices › a phone: “In Home, show other tabs” (its own choice of tabs for Home).</p>
      </>,
      frames: [
        { id: "ph-gate", title: "The places", size: "phone", device: true, Component: gate() },
        { id: "ph-home", title: "Files in Home: three tabs", size: "phone", device: true, Component: files("home") },
        { id: "ph-project", title: "Files in a project: five", size: "phone", device: true, Component: files("project") },
        { id: "ph-camera-home", title: "The camera in Home", size: "phone", device: true, Component: camera("home") },
        { id: "ph-camera", title: "The camera in a project", size: "phone", device: true, Component: camera("project") },
        { id: "tab-gate", title: "The tablet: the places", size: "tablet", device: true, Component: gate() },
      ],
    },
    {
      heading: "10 · The first run",
      note: <>
        <p><strong>A new account lands in Home</strong> (recommended), not on a picker with an empty list: there is something to do at once, and Home says in one place what it is and how a project starts. Nobody registers or is invited by mail yet (#749): one is added by an admin of a project or of a workspace, and the project then shows by itself.</p>
        <p><strong>Would be a setting:</strong> none.</p>
      </>,
      frames: [
        { id: "first-home", title: "A new account: Home", size: SMALL, Component: First },
        { id: "first-added", title: "Added to a project meanwhile", size: SMALL, Component: Added },
        { id: "first-phone", title: "The phone, a new account", size: "phone", device: true, Component: gate({ first: true }) },
      ],
    },
  ],
});
