import { FORMATS, PRIMES, opticsTangents } from "@openclapper/fov-math";
import { presetError, focalsOf, offers } from "@openclapper/model";

// In isolation keep just enough of a Studio file to reopen the same framing.
// Never serialize its unrelated content, permissions or project metadata.
export function readPreset(file) {
  const b = file?.body ?? file;
  if (!b || typeof b !== "object") throw Error("Choose an optics preset");
  const error = presetError(b);
  if (error) throw Error(error);
  const {
    format,
    formatName,
    multiplier,
    squeeze,
    delivery,
    archived,
    lenses: l,
  } = b;
  const lenses =
    l.kind === "zoom"
      ? { kind: l.kind, from: l.from, to: l.to }
      : { kind: l.kind, primes: [...l.primes] };
  return {
    name:
      typeof file.name === "string"
        ? file.name.slice(0, 100)
        : formatName || "Custom optics",
    ...(typeof file.id === "string" ? { id: file.id.slice(0, 100) } : {}),
    body: {
      format: [...format],
      formatName,
      multiplier,
      squeeze,
      delivery,
      archived,
      lenses,
    },
  };
}
export const formats = FORMATS.map(({ name, w, h }) =>
  readPreset({
    format: [w, h],
    formatName: name,
    multiplier: 1,
    squeeze: 1,
    delivery: null,
    lenses: { kind: "primes", primes: PRIMES },
    archived: false,
  }),
);

export function framing(preset, lens) {
  const b = preset.body;
  if (!Number.isInteger(lens) || !offers(b.lenses, lens))
    throw Error("Lens unavailable in this preset");
  const { h, v } = opticsTangents({ ...b, focal: lens });
  const aspect = b.delivery ?? h / v;
  if (aspect < 0.2 || aspect > 5)
    throw Error("Choose a delivery aspect between 0.2 and 5");
  // Equivalent gate at the nominal focal length. Crop inside the desqueezed image.
  return { preset, lens, width: 2 * lens * Math.min(h, v * aspect), aspect };
}
export function applyPreset(cam, file) {
  const preset = readPreset(file);
  if (preset.body.archived) throw Error("This preset is archived");
  const lens = focalsOf(preset.body.lenses).reduce((a, b) =>
    Math.abs(cam.lens - a) <= Math.abs(cam.lens - b) ? a : b,
  );
  Object.assign(cam, framing(preset, lens));
}
export function focusModel(cam) {
  const b = cam.preset?.body;
  const multiplier = b?.multiplier ?? 1;
  const f = cam.lens * multiplier;
  const gate = (cam.width * multiplier) / cam.aspect;
  const distance = cam.focus * 1000;
  if (distance <= f)
    throw Error("Focus distance must exceed the effective focal length");
  // Thin lens, distances in mm. CoC = cropped image diagonal / 1500.
  const coc = Math.hypot(gate, (gate * cam.aspect) / (b?.squeeze ?? 1)) / 1500;
  const blur = (f * f) / (cam.aperture * (distance - f));
  const ratio = coc / blur;
  return {
    near: cam.focus / (1 + ratio),
    far: ratio >= 1 ? Infinity : cam.focus / (1 - ratio),
    blur: blur / gate,
    coc,
  };
}
