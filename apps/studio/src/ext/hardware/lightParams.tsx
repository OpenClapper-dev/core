// Which parameters of a light model show at all (#426, moved here from Flows by #709): in Devices, View › Light
// parameters…; Flows' Customize links to it. Kept with the account, so the phone follows.
import "./hardware.css";
import { Checkbox, Dialog } from "@openclapper/design";
import { lightModels, modelName, modelOf, modelParams, PARAM_LABELS, toggleParam } from "@openclapper/ext-hardware";
import { openDialog } from "../../hosts";
import { getPrefs, setPrefs, usePrefs } from "../../prefs";

function LightParams({ first }: { first: readonly string[] }) {
  const hidden = usePrefs().lightParamsHidden;
  return (
    <div className="hw-params">
      <p className="hw-note">What shows of each light model: on its cards in Devices, in the keyframes and locks of every flow, here and on your phones and tablets. A light keeps what it is set to, and what plays does not change.</p>
      {lightModels(first).map((id) => (
        <section key={id}>
          <strong>{modelName(modelOf(id)!)}</strong>
          <div className="hw-params__grid">
            {modelParams(id).map((p) => <Checkbox key={p} checked={!hidden[id]?.includes(p)} onChange={() => setPrefs({ lightParamsHidden: toggleParam(getPrefs().lightParamsHidden, id, p) })}>{PARAM_LABELS[p]}</Checkbox>)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Opens the dialog; `first`: the models listed first (a flow's, or those the account has). */
export const openLightParams = (first: readonly string[]) => openDialog((close) => <Dialog fixed title="Light parameters" onClose={close}><LightParams first={first} /></Dialog>);
