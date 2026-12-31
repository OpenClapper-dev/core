import { View } from "react-native";
import { LIGHT_PARAMS, PARAM_LABELS, type LightParam } from "@openclapper/ext-hardware";
import { KEYFRAME_FIELDS, NO_HIDES, type KeyframeField, type PanelHides } from "@openclapper/ext-flows";
import { setPrefs, usePrefs } from "../../../prefs";
import { Button, Hint, makeStyles, Toggle } from "../../../ui";

const FIELD_LABELS: Record<KeyframeField, string> = { at: "At (time)", marginBefore: "Margin before", marginAfter: "Margin after", ...PARAM_LABELS };

/** What a keyframe sheet of a track of this model leaves out, by the account's preferences (#426). */
export function usePanelHides(): (model: string) => PanelHides {
  const p = usePrefs();
  // Stored as plain ids (core code knows no extension types); checked by the server against the same lists.
  return (model) => ({ params: (p.lightParamsHidden?.[model] ?? NO_HIDES.params) as readonly LightParam[], fields: (p.keyframeFieldsHidden ?? NO_HIDES.fields) as readonly KeyframeField[] });
}

/**
 * What every keyframe's sheet shows (docs/features/flows.md, #426), the Studio's Customize. On: shown. Kept with the
 * account, so the Studio and every other device follow. What a light model shows at all is a setting of Hardware (#709).
 */
export function Customize({ onLightParams }: { onLightParams: () => void }) {
  const s = useStyles();
  const fields = usePrefs().keyframeFieldsHidden ?? [];
  const toggle = (f: KeyframeField) => setPrefs({ keyframeFieldsHidden: fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f] });
  return (
    <View style={s.wrap}>
      <Hint>What a keyframe's sheet shows, in every flow, here and in the Studio. A value left out stays as it is; drag the keyframe to change it.</Hint>
      {[...KEYFRAME_FIELDS, ...LIGHT_PARAMS].map((f) => <Toggle key={f} label={FIELD_LABELS[f]} value={!fields.includes(f)} onChange={() => toggle(f)} />)}
      <Hint>What a light model shows at all, on its cards too, is a setting of Hardware:</Hint>
      <Button kind="secondary" icon="sliders" label="Light parameters" onPress={onLightParams} />
    </View>
  );
}

const useStyles = makeStyles(() => ({ wrap: { gap: 10, paddingBottom: 8 } }));
