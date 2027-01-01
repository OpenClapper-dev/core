// A screenplay from a file on the computer (Fountain, or plain text) becomes a script, and a summary says what came of it.
import { Button, Dialog, Icon, PropertyList, PropertyRow, PropertySection } from "@openclapper/design";
import { CHANGED, CHANGED_LABELS, checkFile, countTypes, emptyScript, fileType, MAX_FILE_NAME, readFountain, SCRIPT_ELEMENTS, SCRIPT_LABELS, type Body, type Imported } from "@openclapper/model";
import type { FileRec, Root } from "../api";
import * as store from "../files";
import { openDialog, toast, toastError } from "../hosts";

export const SCRIPT_FILES = ".fountain,.spmd,.txt,text/plain";
export const isScriptFile = (f: File) => /\.(?:fountain|spmd|txt)$/i.test(f.name) || f.type === "text/plain";
const MOST_BYTES = 5 * 1024 * 1024;

/** The text of a file: UTF-8, else as older programs on Windows wrote it. */
async function textOf(file: File): Promise<string> {
  const bytes = await file.arrayBuffer(), head = new Uint8Array(bytes.slice(0, 2));
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** Makes a script of each file, in `container` (left out: in Scripts; null: at the top level); the summary offers to open it (`open`). */
export async function importScripts(root: Root, files: Iterable<File>, container: string | null | undefined, open: (f: FileRec) => void) {
  const made: { file: FileRec; read: Imported }[] = [];
  for (const file of files) {
    try {
      if (file.size > MOST_BYTES) throw new Error(`${file.name} is larger than 5 MB`);
      const read = readFountain(await textOf(file));
      if (!read.elements.length) throw new Error(`${file.name} has no text`);
      const body = { ...(Object.keys(read.title).length ? { title: read.title } : {}), elements: read.elements.length ? read.elements : emptyScript().elements } as unknown as Body;
      const wrong = checkFile(fileType("script")!, body, 1, []);
      if (!wrong.ok) throw new Error(`${file.name}: ${wrong.error}`);
      const name = (read.title.title || file.name.replace(/\.[a-z0-9]+$/i, "")).trim().slice(0, MAX_FILE_NAME) || "Script";
      made.push({ file: await store.create(root, "script", { name, container, body }), read });
    } catch (e) { toastError(e); }
  }
  if (made.length === 1) openDialog((close) => <Summary {...made[0]} close={close} open={open} />);
  else if (made.length) toast(`${made.length} scripts imported`, { tone: "success" });
}

function Summary({ file, read, close, open }: { file: FileRec; read: Imported; close: () => void; open: (f: FileRec) => void }) {
  const n = countTypes(read.elements), changed = CHANGED.filter((k) => read.changed[k]);
  return (
    <Dialog fixed title={`“${file.name}” imported`} onClose={close} footer={<><Button onClick={close}>Close</Button><Button variant="primary" onClick={() => { close(); open(file); }}>Open</Button></>}>
      <PropertyList>
        <PropertySection title="Read as" icon="script">{SCRIPT_ELEMENTS.filter((t) => n[t]).map((t) => <PropertyRow key={t} label={SCRIPT_LABELS[t]} value={String(n[t])} />)}</PropertySection>
      </PropertyList>
      {changed.length > 0 && <div className="sc-changed"><strong><Icon name="info" size={14} /> Different from the file</strong><ul>{changed.map((k) => <li key={k}>{read.changed[k]} {read.changed[k] === 1 ? "time" : "times"}: {CHANGED_LABELS[k]}</li>)}</ul></div>}
    </Dialog>
  );
}
