import { Image } from "react-native";
import { useCanCall } from "../api";
import { isOfflineMode } from "../net";
import { HOME_ENTRY, projects } from "../projects";
import { isOwn, placeOf } from "../place";
import { signedInUserId } from "../auth";
import { discard, flush, isStranded, queue, queuedName, queuedUri, retry, sendHome, useQueueCounts } from "../media/queue";
import { stateOf } from "../media/steps";
import { Block, Button, confirm, Header, Hint, Icon, ListRow, Screen, toast, useTheme } from "../ui";
import { addSetupPage, addSetupRow, openSetup } from "./Setup";

/**
 * The Settings' Uploads page (docs/rewrite/03-capture.md, "Upload queue"): what is not on the server yet,
 * photo by photo, with Retry and Delete for a stuck one.
 */
const STATE = { waiting: "Waiting to upload", preview: "Preview sent, the original waits", stuck: "Stuck: the server refused it" } as const;

function UploadsPage({ back }: { back: () => void }) {
  const { c } = useTheme();
  const q = queue.use();
  const names = [HOME_ENTRY, ...projects.use()], user = signedInUserId();
  /** Where it goes; what waits for another account's home, or for a project one is not in any more, says so. */
  const where = (x: (typeof q)[number]) => (!isOwn({ home: x.meta.home, user: x.user }, user) ? "another account's Home" : names.find((p) => p.id === placeOf(x.meta))?.name ?? "a project you are not in");
  const counts = useQueueCounts(), online = useCanCall();
  return (
    <Screen header={<Header title="Uploads" sub={isOfflineMode() ? "Offline mode: nothing is sent" : counts.waiting ? `${counts.waiting} waiting` : "All sent"} onBack={back} />}
      footer={counts.waiting > counts.stuck ? <Button style={{ flex: 1 }} icon="refresh" label={online ? "Send now" : "Sending needs a connection"} disabled={!online} onPress={() => void flush()} /> : undefined}>
      {q.map((x) => {
        const st = stateOf(x);
        const uri = queuedUri(x);
        return (
          <ListRow key={x.id} title={queuedName(x)}
            meta={`${STATE[st]}${x.error && st === "stuck" ? `: ${x.error}` : ""} · ${where(x)}`}
            trailing={st === "stuck" || isStranded(x) ? (
              <>
                {user && isStranded(x) && <Button kind="secondary" label="To Home" onPress={() => { sendHome(x.id); toast("It goes to your Home"); }} />}
                <Button kind="secondary" label="Retry" onPress={() => retry(x.id)} />
                <Button kind="ghost" label="Delete" onPress={() => void confirm({ title: "Delete this photo?", body: "It is not on the server: it is deleted from this device for good.", confirmLabel: "Delete", danger: true, icon: "trash" }).then((ok) => { if (ok === true) { discard(x.id); toast("Deleted", "neutral"); } })} />
              </>
            ) : uri ? <Image source={{ uri }} style={{ width: 44, height: 44, borderRadius: 6 }} /> : <Icon name={st === "preview" ? "cloud-upload" : "clock"} color={c.textDim} />}
          />
        );
      })}
      {!q.length && <Block><Hint>Everything is on the server.</Hint></Block>}
      <Block><Hint>A photo stays on this device until the server has it.</Hint></Block>
    </Screen>
  );
}

addSetupRow({ id: "uploads", icon: "cloud-upload", label: "Uploads", useMeta: () => { const q = queue.use(); const stuck = q.filter((x) => x.stuck).length; return stuck ? `${stuck} stuck, ${q.length} waiting` : q.length ? `${q.length} waiting` : "All sent"; }, open: () => openSetup("uploads") });
addSetupPage("uploads", (back) => <UploadsPage back={back} />);
