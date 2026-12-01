# Hardware

The Hardware extension ([extensions](extensions.md)), rebuild step B9 ([#381](https://github.com/OpenClapper-dev/core/issues/381)); the model is [08 · Extensions](../rewrite/08-extensions.md), the design [U6](../rewrite/ux-6-devices.md). Lights, a battery, a camera and a video transmitter join the account's device registry beside its phones and tablets; the phone pairs them and holds their connections, the Studio and the phone control them.

The drivers and protocols are unchanged from the first app: [lights](lights.md) (NEEWER, Aputure mesh, the battery), [cameras](cameras.md) (Blackmagic), [live picture](live-picture.md) (Hollyland).

## The catalogue (`packages/ext-hardware/src/catalogue.ts`)

Brand → model → type. Each model declares what it exposes, as data, so the Studio and the phone draw the same controls (owner's decision 2026-11-24):

| Model | Type | Reached | Controls | State | Feeds | Relations |
| --- | --- | --- | --- | --- | --- | --- |
| Aputure MC | Light | Bluetooth Mesh (the phone's network) | Power, intensity, white 3200–6500 K, colour, 10 effects with options (9 built in, Fade in), Lightning's strike and Fade in's start again, dimming curve | Charge, time left, voltage, on external power | | Its own battery |
| NEEWER FS230B | Light (COB) | Bluetooth | Power, intensity, white 2700–6500 K, 12 effects with options, dimming curve, smooth changes | | | Runs on a socket or a battery |
| NEEWER FS300B | Light (COB) | Bluetooth | As the FS230B, plus green/magenta | | | Runs on a socket or a battery |
| NEEWER PS099S | Battery | Bluetooth | | Charge, time left (estimated), voltage, current, output, feeding a load | | Powers one light |
| Blackmagic Pocket Cinema Camera 6K | Camera | Bluetooth | Record; exposure; white balance; lens; image and codec; monitoring per output; colour correction; audio; tally (every control of the first app's panel) | Recording, timecode, protocol, every reported parameter, the incoming log | | |
| Hollyland Mars 400S Pro | Video transmitter | The phone joins its Wi-Fi | | Picture running | Picture, **on the phone only** | |

The account can hide a light model's parameters (power, intensity, white, G/M, colour, effect, dimming curve) from its cards and panel, in the Studio and on the phone: Flows → Customize ([flows](flows.md), #426). Hidden controls only disappear; nothing is sent.

A control is one of: switch, range, choice (a list or segments), number, text, button; three are drawn by hand on each client because they are more than one value: a light's colour, its effects with their options, and the camera's monitoring per output. Each control binds to the device's live state and to a command (`controlValue`, `controlCommand`), shared so both clients send the same: a light's white keeps its green/magenta, a camera parameter keeps the other values it carries (white balance with tint), switches on a bit field flip one bit. A light's colour is a swatch with hue and saturation; the swatch opens a **colour field** (hue across, saturation up; `HueSatField` in the design system and the phone's `src/ui`) to pick it by eye (#426); both draw the colour with `hsiCss`, the hue mixed with white.

A part limited to where it works (`where: "phone"`) is shown only there; the transmitter's state shows everywhere.

## Devices (`packages/ext-hardware/src/device.ts`)

A piece of hardware is a **device file of the account home** (hardware follows its owner) whose kind is a hardware type; the extension registers the kinds with the rules for their bodies (`registerDeviceKind`). It replaces the first app's workspace "fixtures"; nothing of them is carried over (pair again).

| Body | Meaning |
| --- | --- |
| `kind` | light, battery, camera, transmitter: the model's type |
| `model` | The catalogue model's id |
| `address` | Its Bluetooth address; null for the transmitter |
| `mesh` | `{ network, unicast, elements }` once paired into the phone's mesh (Aputure), else null |
| `poweredBy` | The battery a COB light runs on; null: a socket |
| `asleep` | The phone does not connect to it until woken |

The general file route renames a device and puts it to sleep; it keeps the kind, model, address, mesh place and battery as stored (`guarded`), which only the extension's routes set, because they keep rules across devices: one battery powers one light, one unicast address per network. A battery that is binned leaves its light pointing at it; the light shows as on a socket.

## Mesh networks

The phone provisions Aputure lights into a Bluetooth Mesh network of its own; the keys stay on the phone. The extension's own table `hw_mesh_networks` (per account) keeps the network's counters, which phone sends in it (`holder`: one at a time, or sequence numbers repeat and lights drop them), the sequence floor, and a **key backup** the phone sealed with a passphrase (scrypt + AES-GCM, `keySeal.ts`), which the server cannot read. Which lights listen to which group address (#426, #518: the groups the flows in use declare, so that their lights get one message, [lights](lights.md)) is kept on the phone only: the phone can make it again from the lights.

## The phone link channel `hardware` (`packages/ext-hardware/src/protocol.ts`)

The core's phone link carries the channel unread. Requests (to the proxy phone): `command { device, command, together? }` (`together`, #518: the lights of a flow's declared group that get this same command now, the device among them; only then may one mesh message reach them), `hello`, `sync`, `reconnect { device? }` (without `device`: Reconnect all; with it, #519: only the connection that serves that device), `scan { on }`, `provision { device, fresh? }`; the phone checks each (`parseHardwareRequest`). Reports: `state { phone, proxy, devices }` (link, telemetry and light state per device), `scan.state`, `provision.state`. A change made on one client holds back the device's reports for 1.5 s, so a slider does not jump back.

## Passive mode (`packages/ext-hardware/src/passive.ts`, #426)

On set the lights stay rigged and connected; whatever nothing holds goes dark to save their batteries. The proxy phone decides it for every awake light from what each client tells it it holds (a **claim** on the `hardware` channel: `{ type: "claim", client, hand, flows: [{ devices, passive, groups? }] }` (`groups`, #518: the device sets of the flow's declared groups, which the proxy makes while the flow is held), sent on every change and again every 4 s while it holds anything; a client silent for 11 s is forgotten):

- **A flow** holds the lights of its tracks (assigned, not muted) while it is Live in an open editor, plays, or runs on the device. Switched to **Passive** (the moon in its bar, Studio and device) it puts them to 0 instead, whatever else holds them, Keep on included.
- **Hand control** holds every light while the **Hardware tab** (phone, in front) or the **Devices app** (Studio, open) is: lights answer their cards.
- **Keep on** (a switch on a light's card; on the phone also on its screen; `keepOn` in the device's body, saved for every client) holds the light by itself.
- Anything else is **passive**: the proxy sets intensity 0 (and again once it connects), and remembers what it showed by hand; held by hand again (the tab or app opened, Keep on switched on) it gets that intensity back. A command for a light kept dark sets nothing that lights it (its intensity is kept for later).

The proxy waits 6 s after it starts for the claims before it puts anything to 0. Each light's state carries how it is held (`hold`: flow, hand, flowOff, passive).

## Remotes (`packages/ext-hardware/src/remote.ts`, #426)

A **remote** is a remote control the owner builds from chosen controls of their devices, to have at hand beside something else: on the tablet beside a flow, the camera's record, ISO, shutter angle, white balance and false colour while setting the exposure; or a light that is not in the flow.

- **A file of the account home** (type `remote`, like the devices and the camera layouts; body version 1): `{ panes: [{ id, device, title?, items }] }`, at most 6 panes of 40 items. A pane is one device (`device`: its id, null until picked) with a heading (absent: the device's name) and its items in order. An item is `{ control, only? }` (a control of the device's catalogue model, by its id, once per pane; for a choice, `only` lists the option values the remote offers, e.g. ISO 100 and 1250 of the camera's list: picked under the control's options button in the editor, absent: all; up to four show as buttons, more as a list, `remoteControl`) or `{ tool, outputs }`: one of a camera's monitoring tools (`zebra`, `focus-assist`, `false-colour`, `status`, `guides`: the rows of the outputs table) as **one switch** for the outputs picked (`lcd`, `hdmi`; at least one). A third kind of item is a **group**, `{ pick: [switch, …], label? }` (1 to 8 switches, each a `{ control }` that is a switch or a `{ tool, outputs }`): switches that exclude each other as one control, a button each and **Off**; picking one switches the others off (`pickCommands`: the others off, then the one picked; bits of one parameter, like the camera's grid thirds / cross / centre dot, go as one message). A control or tool is on a pane once, alone or in a group; in the editor **Add a group of switches…** starts one, its **Add…** takes another (one on the pane alone moves in). A fourth kind is an **off button**, `{ off: [member, …], label }` (1 to 20 members, a label of 1 to 30 characters): a member is a switch, or `{ group }`, a group of the pane as a whole by its `id` (given to the group when it is first named; whatever the group holds then, `offSwitches`). One press switches all of them off (`offCommands`; a "Clean feed" for focus assist, false colour, the status overlay and the grid) and keeps which were on (`switchesOn`); the button then shows as pressed, and **a second press brings those back** (`onCommands`). Best effort: what is switched meanwhile is not followed, a tool never set from the app counts as off, and what was on is kept per client (the Studio tab; on the device across restarts). Its switches may also be on the pane themselves; a tool takes the outputs it has on the pane. In the editor **Add an off button…** starts one (the pane's groups first), its **Add…** takes more; a group shows as one pill, and a group taken off the pane goes from the button too. Any item may be `half: true`: half the pane's width, so two such in a row share it and a pane takes less room (in the editor a pane is laid out as on the remote, and a control is dragged by its grip: onto the left or right half of another, the two share that row; onto a row's top or bottom edge, it takes a row of its own; ½ on a control switches it alone). Checked for shape (`remoteError`); which controls the device's model has is the client's to resolve, so a device changed or gone does not break the file (an unknown control is left out).
- **A tool's switch** (`toolValue`, `toolCommands`): on when the tool is on on every output picked; unknown until switched from here (the camera does not report its tools); switching sends one message per output and keeps that output's other tools.
- **The Studio's Remotes app** (`RemotesApp.tsx`, an app of the extension): the list with **New remote**; the remote's panes (pick the device, a heading, **Add a control…** by group, for a camera **Add a monitoring tool…** with its outputs ticked, order and split rows by dragging, take off, **Add a pane**, move and remove panes); and **the remote, live** beside them (`RemoteView.tsx`): it works from the Studio too. Saved half a second after a change.
- **On the device** (`remotes.ts`, `ui/Remote.tsx`): the remotes are kept on the device (read with every sync and when the list opens). `RemoteView` is a general part; Flows shows it ([flows](flows.md)).
- **Passive mode**: the devices on a remote that is open (in the Studio's app, on the device) are held by hand (`hands` in the claim), so a light on it that no flow drives answers its slider.

## In the Studio (`apps/studio/src/ext/hardware/`)

The Devices app is the core's (`apps/studio/src/apps/DevicesApp.tsx`); the extension registers how its kinds show (`registerDeviceView` in `apps/studio/src/devices.ts`) and its phone app as a tab a phone can take (`registerPhoneTab`). With the extension off, its devices are left out and a line says how many need it.

- **Cards** (`DeviceCard` of the design system): the type's icon and colour, name and model, the connection as a coloured mark (`ConnectionMark`), the charge as a bar (`BatteryBar`; a COB light shows the battery it runs on), and the first group of controls ready to use; a camera shows its timecode; a battery what it powers; the transmitter that its picture is on the phone only. The "…" menu: Open, **Reconnect** (#519, below), Sleep or Wake, Remove.
- **A device's panel** (a click on its name): every control by group (the camera's Lens, Image and codec, Colour correction, Audio and Tally start folded, as before), its readings, for the camera every reported parameter and the incoming log, a mesh light's pairing with its steps, what it runs on (a socket or a battery; a battery taken from another light says so), rename, sleep, remove.
- **Reconnect one device** (#519; the card's menu, the panel beside the connection, the table's connection cell; while a device holds the connections and it is awake; `reconnectScope`): a NEEWER light, a battery, a camera or a mesh light not paired yet has a Bluetooth connection of its own, which alone is dropped and made again (`hub.reconnect`), the others stay. The Aputure MC of one mesh network share one connection, so on one of them it reads "Reconnect the Aputure mesh (all N lights)" and reconnects that network's link: all its lights, nothing else. Unlike Reconnect all, the lights' groups are kept (each connection confirms them again as it comes up). Not for a device on Wi-Fi.
- **Table**: name, type, model, connection, battery, and the power source or what it powers (for a phone: its camera layout).
- **Toolbar**: which device holds the connections, as a list of the connected phones and tablets (#426): picking one asks it to hold them (`proxy.ask`; the app has to be open there), the one holding them lets go; "Let go of the connections" asks it to stop; Reconnect all, **Add a device**: what the proxy phone finds (likely model first) beside the catalogue of supported hardware; the transmitter is added from the catalogue. After adding, the phone is told to read the list again, and an Aputure light is paired.
- **Commands** go on the link's `hardware` channel; slider drags are thinned to one command per device and op every 60 ms (the last value always goes). A value set here shows at once and wins over the device's reports for 1.5 s.

## On the phone (`apps/mobile/src/ext/hardware/`)

The app **Hardware** (a tab like any other while the project has the extension on):

- **The proxy switch** "This phone holds the connections" (one phone at a time, #426: switching it on tells the others, `proxy.take`, and one that held them lets go with a notice): while on (and the app in front, screen kept awake; Android stops Bluetooth in the background), the phone holds every awake device and runs what comes on the `hardware` channel, from the Studio, the account's other phones, and its own screens. It reports every device at most every 200 ms. Its subtitle says how many Studio tabs are attached. A phone with the switch off controls through the phone that has it on, like the Studio.
- **Table or cards** (kept on the phone): a row per device with its type as a coloured tag, its connection as a coloured mark, its charge as a bar (a COB light shows the battery it runs on); a card shows the first controls ready to use. A tap opens the device. Each row and card has a **Reconnect** button (#519, as in the Studio: the device alone, or a mesh light's whole network, said in its label; also on a device's screen) while a device holds the connections, and a **Sleep / Wake** button (moon / sun; also on the cards over the camera); an asleep device is dimmed, reads "Asleep · not connecting", and its card hides its controls.
- **Sleep now** (#426): Sleep and Wake take effect at once on this phone, also offline. The change goes into the phone's device list first, so the proxy drops the device from its lease and closes a link only asleep devices used right away (`hub.release`, no 2 s grace; a mesh link stays open while an awake light of its network uses it). The change is kept as unsent (`hardware.sleepEdits.v1`) and sent with the general file route when the server answers (at once, else with the next sync, which sends it before taking the server's list); until then a sync keeps this phone's value. Once sent, the proxy (this phone or another) syncs. A device gone on the server drops the change. Nothing is sent to the light itself. When another phone is the proxy, it sees the change only once it reached the server.
- **A device's screen**: every control of its model by group, drawn from the catalogue (switches, sliders, choices, numbers, text, buttons; the colour, the effects with their options, the camera's outputs), its reported values (for the camera every parameter and the incoming log), a mesh light's pairing (Pair with OpenClapper, Run setup again, Pair again after a reset), what it runs on or powers, sleep and wake, rename, remove. A transmitter's screen shows its **picture** (`ui/Picture.tsx` on the native `modules/video-link`, Android only).
- **Add a device**: the proxy phone scans for 10 s; the list shows what it found, likely models first; pick the model, name it. An Aputure light is then paired into the phone's network (needs a connection: its address is stored as it is paired). The transmitter is added from the catalogue, without a scan.
- **Key backup** (header): the recovery passphrase (at least 12 characters) and per network: backed up, in use on another phone (take it back), not on this phone (restore with the passphrase).
- **Keys as a file** (#516, on the Key backup screen; `keyFile.ts`, `bt/keyFileFormat.ts`): **Export keys** shares one text (JSON, format `openclapper-mesh-keys` version 1) with every mesh network this installation holds: its keys, each light's device key, its counters (IV index, next address, how far the sequence numbers are counted) and its lights as devices (id, name, model, Bluetooth address, place in the mesh). **Import** (a file, or pasted) checks it whole, stores the keys, counts on from 16 384 above the file's count, creates or takes over the network on this account's server and adds the lights as devices under the same ids (one already there under the same Bluetooth address is kept and gets the file's place), drops the lights' groups and reconnects. It is for using the same lights from another installation (production, staging, a local build) without pairing them again, across servers, where the sealed backup cannot go. **Not protected**: whoever has the text controls the lights. **One installation at a time**: a light ignores every sequence number at or below the last it saw, and each installation counts for itself, so the one that used the lights last must export and the next must import, every time; one left behind shows its lights connected but they do not react until it imports a newer file. Flows, batteries and "Runs on" are not in the file.
- **Pull down to refresh** (#525): the list reads the mesh networks and the devices again and asks the proxy (this phone or another) for its state and to read its list again.
- **Sync** (a step after the upload queue): mesh networks, then the devices, then the sealed keys of anything paired offline.

Kept from the first app (`hub.ts`, `bt/hubCore.ts`): one connection attempt at a time, only to devices seen advertising (a presence scan runs while one is missing), retries after 1, 2, 5, 15, 30 s, links closed in the background and reopened in front, Reconnect all.

## The camera control

A camera layout can place **Hardware** (`registerCameraControl`). On the phone it opens the device cards over the camera (`ui/CameraSheet.tsx`): set a light or start the camera's recording without leaving it; a card opens the device's full screen. When no phone holds the connections, this one does while the sheet is open.

## On the server

Routes in `apps/worker/src/ext/hardware/routes.ts` ([api](../api.md), "Hardware"); table `hw_mesh_networks` (in the baseline migration).
