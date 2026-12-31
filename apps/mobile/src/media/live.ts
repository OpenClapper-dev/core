import { useEffect } from "react";
import { useCanCall } from "../api";
import { followRoot } from "../liveRoot";
import { useProject } from "../projects";
import { loadLibrary, rereadFile } from "./library";

/**
 * Follows what others change in the project while a screen is in front that two people work on at once (a shot list: one
 * marks on set, one plans in the Studio). The files the root's socket names are read again; without names the library
 * is. Only while the app is in front, and not on every screen: it costs a connection, and the other tabs load when they
 * are opened.
 */
export function useLiveProject(on: boolean) {
  const id = useProject()?.id, online = useCanCall();
  useEffect(() => {
    if (!on || !id || !online) return;
    return followRoot(`project_id=${id}`, (files) => { if (!files) void loadLibrary(); else for (const x of files) void rereadFile(x); }).stop;
  }, [on, id, online]);
}
