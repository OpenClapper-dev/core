import { flowBodyOf, type FlowBody } from "@openclapper/ext-flows";
import type { FileRec } from "../../api";

/** The flow as this code reads it, upgraded from the version it was saved at (a stored body is upgraded on its next save). */
export const bodyOf = (f: Pick<FileRec, "body" | "body_version">): FlowBody => flowBodyOf(f.body, f.body_version);
