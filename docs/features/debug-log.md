# Debug log (phone)

For bugs that only show on the phone. Settings › **Debug log** → "Record a detailed log", reproduce the bug, then **Share log**. It uses the Android share sheet: copy it, send it to yourself, or paste it into a chat with an AI agent. **Clear** empties it after a confirm (which offers "Share first"). The Settings hub row shows whether it records and how many entries it holds.

## What is recorded (`apps/mobile/src/log.ts`)

Only while it is on (off by default, `settings.loggingEnabled`, turned on at launch in `App.tsx`):
- every API call: method, path, status, duration; network errors (`api.ts`)
- queue events: queued, upload ok/failed with attempt count, missing files, discards (`uploads.ts`)
- rejected project/location syncs (`namedSync.ts`)
- captures (lens, rig, GPS accuracy, sequence/direct), GPS watch failures, draft discards, sequence start/photo/end, offline day saves
- a video transmitter's picture: its state, and every 5 s fps, Mbit/s, decode time, packets lost and frames dropped (packets, NAL units and the decoder's state before the first frame); the screen shows only the state (#538)
- why a pairing failed, in the protocol's words (`mesh: provisioning failed`, `proxy: pairing failed`); the screen says what to do (#538)
- `console.warn` / `console.error`, and uncaught JS errors (the global handler flushes the log before a fatal crash)

No photos, no passwords and no tokens. Photo metadata ids appear.

The newest 3000 entries are kept in `Documents/openclapper-log.jsonl`, written at most every 1.5 s, so they survive a crash or restart.

## Shared text

The shared text starts with a header: export time, phone model, API host, active project, signed-in email, the pending queue (shot ids, attempts, last errors) and all settings. Then one line per entry: `ISO-time LEVEL event {json}`.

To log something new: `log("info" | "warn" | "error" | "debug", "event name", data?)`. `Error` objects are flattened automatically, also as a field of `data` (`{ device, error }`).
