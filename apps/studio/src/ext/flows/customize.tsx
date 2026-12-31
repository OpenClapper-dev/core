// What every keyframe's panel shows (docs/features/flows.md, #426). Kept with the account, so the phone follows. Which
// parameters a light model shows at all is set in Devices (../hardware/lightParams.tsx).
import { Button, Checkbox } from "@openclapper/design";
import { LIGHT_PARAMS, PARAM_LABELS, type LightParam } from "@openclapper/ext-hardware";
import { KEYFRAME_FIELDS, NO_HIDES, type KeyframeField, type PanelHides } from "@openclapper/ext-flows";
import { setPrefs, usePrefs } from "../../prefs";
import { openLightParams } from "../hardware/lightParams";

const FIELD_LABELS: Record<KeyframeField, string> = { at: "At (time)", marginBefore: "Margin before", marginAfter: "Margin after", ...PARAM_LABELS };

/** What a keyframe panel of a track of this model leaves out, by the account's preferences. */
export function usePanelHides(): (model: string) => PanelHides {
  const p = usePrefs();
  // Stored as plain ids (core code knows no extension types); checked by the server against the same lists.
  return (model) => ({ params: (p.lightParamsHidden?.[model] ?? NO_HIDES.params) as readonly LightParam[], fields: (p.keyframeFieldsHidden ?? NO_HIDES.fields) as readonly KeyframeField[] });
}

/** The account's choices, as checkboxes (checked: shown). `models`: this flow's, first in the light parameters it links to. */
export function Customize({ models }: { models: readonly string[] }) {
  const fields = usePrefs().keyframeFieldsHidden ?? [];
  const toggle = (f: KeyframeField) => setPrefs({ keyframeFieldsHidden: fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f] });
  return (
    <div className="hw-params">
      <p className="hw-note">What a keyframe's panel shows, in every flow, here and on your phones and tablets. A value left out stays as it is; drag the keyframe to change it.</p>
      <div className="hw-params__grid">
        {[...KEYFRAME_FIELDS, ...LIGHT_PARAMS].map((f) => <Checkbox key={f} checked={!fields.includes(f)} onChange={() => toggle(f)}>{FIELD_LABELS[f]}</Checkbox>)}
      </div>
      <p className="hw-note">What a light model shows at all, on its cards too, is set in Devices: <Button size="sm" variant="quiet" icon="sliders" onClick={() => openLightParams(models)}>Light parameters…</Button></p>
    </div>
  );
}
