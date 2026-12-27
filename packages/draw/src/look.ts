import type { Look } from "@openclapper/model";

export const NO_LOOK: Look = { exposure: 0, contrast: 0, saturation: 0 };
/** A photo's look as a CSS (and 2D canvas) filter; undefined when it changes nothing. */
export const lookFilter = (l: Look | undefined) => (l && (l.exposure || l.contrast || l.saturation) ? `brightness(${Math.pow(2, l.exposure).toFixed(3)}) contrast(${(1 + l.contrast).toFixed(2)}) saturate(${(1 + l.saturation).toFixed(2)})` : undefined);
