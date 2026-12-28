// A composition drawn into the box it stands in: the same objects the drawing module shows, live, so every place follows
// its original at once. The box gives the size; nothing in it takes the pointer.
import { useId, useMemo } from "preact/hooks";
import { cx, Icon } from "@openclapper/design";
import { ObjectView, toEdit } from "@openclapper/draw";
import { inView, type Drawing } from "@openclapper/model";
import "./composition.css";

/** A place whose composition is not there. */
export const Missing = ({ label }: { label: string }) => <span className="cp-gone"><span><Icon name="warning" /><strong>{label}</strong></span></span>;

/** `d` null: it is missing. An empty one is a dashed box, so it can be found. */
export function DrawingArt({ d, label, className }: { d: Drawing | null; /** What is said where it is missing. */ label: string; className?: string }) {
  // A drawing shown twice on a page has the same arrowheads twice: each gets ids of its own.
  const own = useId(), parts = useMemo(() => (d?.box ? inView(d, d.box).map((o) => ({ ...toEdit(o), id: `${own}${o.id}` })) : []), [d, own]);
  if (!d) return <Missing label={label} />;
  if (!d.box) return <span className="cp-none"><Icon name="composition" /></span>;
  const vh = (1000 * d.box[3]) / d.box[2];
  return <span className={cx("cp-art", className)}>{parts.map((o) => <ObjectView key={o.id} o={o} vh={vh} own={o.kind === "file" ? <Missing label="Missing file" /> : undefined} />)}</span>;
}
/** A composition by itself, whole in the room there is: beside an instance's form, in a dialog. */
export function DrawingPicture({ d, label }: { d: Drawing | null; label: string }) {
  return <span className="cp-pic"><span style={{ "--shape": d?.box ? d.box[2] / d.box[3] : 4 / 3 }}><DrawingArt d={d} label={label} /></span></span>;
}
