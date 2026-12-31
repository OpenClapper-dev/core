import { Text, View } from "react-native";
import { lightModels, modelName, modelOf, modelParams, PARAM_LABELS, toggleParam } from "@openclapper/ext-hardware";
import { getPrefs, setPrefs, usePrefs } from "../../../prefs";
import { Hint, makeStyles, Toggle, type } from "../../../ui";

/**
 * Which parameters of a light model show at all (#426, #709), the Studio's Light parameters in Devices: in Hardware
 * settings, and linked from Flows' Customize. Kept with the account. `first`: the models listed first.
 */
export function LightParams({ first }: { first: readonly string[] }) {
  const s = useStyles();
  const hidden = usePrefs().lightParamsHidden;
  return (
    <View style={s.wrap}>
      <Hint>What shows of each light model: on its cards in Hardware, in the keyframes and locks of every flow, here and in the Studio. A light keeps what it is set to, and what plays does not change.</Hint>
      {lightModels(first).map((id) => (
        <View key={id} style={s.group}>
          <Text style={s.label}>{modelName(modelOf(id)!)}</Text>
          {modelParams(id).map((p) => <Toggle key={p} label={PARAM_LABELS[p]} value={!hidden[id]?.includes(p)} onChange={() => setPrefs({ lightParamsHidden: toggleParam(getPrefs().lightParamsHidden, id, p) })} />)}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 10, paddingBottom: 8 },
  group: { gap: 6, marginTop: 8 },
  label: { ...type("label", "semibold"), color: c.text },
}));
