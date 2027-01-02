import { useMemo } from "preact/hooks";
import { qrModules } from "./qr";

/** A text as a QR code. Dark on light in both themes, as it must be to be read; `label` says what it holds, since nobody hears the text. */
export interface QrCodeProps { text: string; label: string; size?: number }

export function QrCode({ text, label, size = 168 }: QrCodeProps) {
  const m = useMemo(() => qrModules(text), [text]);
  if (!m) return null;
  // Four modules of light around it belong to the code.
  const n = m.length + 8, d = m.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
  return <span className="oc-qr" data-theme="light"><svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label={label}><rect className="oc-qr__ground" width={n} height={n} /><path d={d} /></svg></span>;
}
