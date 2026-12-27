import * as DocumentPicker from "expo-document-picker";
import { log } from "../log";
import { toast } from "../ui";
import { addImports } from "./pipeline";

/** Asks for pictures of the phone and puts them into the project, in a folder or collection (null: the top level). */
export async function importPictures(project: string, container: string | null) {
  try {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/*"], multiple: true, copyToCacheDirectory: true });
    if (r.canceled || !r.assets.length) return;
    toast(`Importing ${r.assets.length}…`, "neutral");
    const { added, failed } = await addImports(project, r.assets, container);
    toast(failed.length ? `${added} imported; ${failed.length} could not be read` : `${added} imported`, failed.length ? "danger" : "ok");
  } catch (e) { log("warn", "import picker failed", e); toast("The pictures could not be imported", "danger"); }
}
