// A progression under the pointer on a shot's card (#570, docs/features/shots.md, "The thumbnail"): the stage at the time
// the pointer stands for. Its pictures are asked for only now, small ones, and until they are there the card stays as it is.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { lengthOf, tracksOf } from "@openclapper/model";
import type { FileRec } from "../api";
import { load } from "../drawn";
import { imagesOf, type World } from "./shown";
import { StageView } from "./StageView";
import { clock } from "./time";

function Scrubbed({ f, world, at, rest }: { f: FileRec; world: World; /** 0 at the card's left edge, 1 at its right. */ at: number; rest: ComponentChildren }) {
  const body = useMemo(() => tracksOf(f.body), [f.body]), [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    void Promise.all(imagesOf(body, world).map(load)).then(() => { if (on) setReady(true); });
    return () => { on = false; };
  }, [body, world]);
  return ready ? <span className="sh-box sh-cover"><StageView body={body} t={at * lengthOf(body)} world={world} small /></span> : <>{rest}</>;
}

/** What a card shows of a progression as the pointer moves across it, for `FileCard`'s `scrub`. `rest`: the card's own picture. */
export const scrubOf = (f: FileRec, world: World, rest: ComponentChildren) => ({
  at: (k: number) => <Scrubbed f={f} world={world} at={k} rest={rest} />,
  says: (k: number) => clock(k * lengthOf(tracksOf(f.body))),
});
