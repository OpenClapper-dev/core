import { Linking } from "react-native";
import { contactLink } from "@openclapper/model";
import { log } from "../log";
import { toast } from "../ui";

/** Opens the dialler with a number, or the mail app with an address; nothing is called or sent by itself. A tablet without either says so. */
export async function reachOut(field: "phone" | "email", value: string): Promise<void> {
  try { await Linking.openURL(contactLink(field, value)); } catch (e) {
    log("debug", `opening ${field} failed`, e);
    toast(field === "phone" ? `No app on this device calls ${value}` : `No app on this device writes to ${value}`, "neutral");
  }
}
