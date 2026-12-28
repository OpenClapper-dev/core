# Offline (phone and tablet)

What the app does without a connection to the server.

## Is the server there? (`src/net.ts`)

A phone with Wi-Fi or mobile data may still not reach the server: a login page of a hotel, a network without internet, a server that is down. So the app asks the server itself (`checkServer`: `GET /api/ping`, no session needed, 5 s to answer; only the server's own answer counts, a web page in its place does not, `reach.ts`, tested).

- It asks at start, when the app comes to the front, when the phone link drops, and every 15 s while the server is away (once nothing was heard for 45 s while it is there), only with the app in front.
- Every request says it too: an answer means reached, a failed one away. A request that takes longer than 10 s goes on only while the server answers a question beside it, so nothing hangs on a dead network.
- `canCall()` is false while the server is away, `useCanCall()` the same for a component: controls that need a connection follow it at once. Pulling a list down asks the server anew (`reach()`).
- When the server is back, the sync runs.
- **Offline mode** (Settings › Offline) makes no request at all, not even this one.
