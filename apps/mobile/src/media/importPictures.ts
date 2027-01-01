import * as DocumentPicker from "expo-document-picker";
import { log } from "../log";
import { toast } from "../ui";
import { addImports } from "./pipeline";

/** Asks for pictures of the phone and puts them into the place one is in, in a folder or collection, or else in Photos. */
export async function importPictures(place: string, container?: string) {
  try {
    const r = await DocumentPicker.getDocumentAsync({ type: ["image/*"], multiple: true, copyToCacheDirectory: true });
    if (r.canceled || !r.assets.length) return;
    toast(`Importing ${r.assets.length}…`, "neutral");
    const { added, failed } = await addImports(place, r.assets, container);
    const where = container ? "" : " into Photos";
    toast(failed.length ? `${added} imported${where}; ${failed.length} could not be read` : `${added} imported${where}`, failed.length ? "danger" : "ok");
  } catch (e) { log("warn", "import picker failed", e); toast("The pictures could not be imported", "danger"); }
}
