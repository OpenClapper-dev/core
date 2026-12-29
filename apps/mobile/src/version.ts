import Constants from "expo-constants";

const commit = (Constants.expoConfig?.extra as { commit?: string } | undefined)?.commit;

/** The version alone, as the server says its own (`GET /api/ping`): the two are compared (release.ts). */
export const APP_RELEASE = Constants.expoConfig?.version ?? "";
/** This build's own package id: its page in Google Play. */
export const PACKAGE = Constants.expoConfig?.android?.package ?? "";

/** The product version and the commit this build was made from (app.config.ts), for the Settings footer and the debug log. */
export const APP_VERSION = `${Constants.expoConfig?.version ?? "?"}${commit ? ` (${commit})` : ""}`;
