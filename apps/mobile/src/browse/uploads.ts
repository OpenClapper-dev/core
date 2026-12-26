/** How a photo still on the phone is described, by where it stands in the queue. */
export const UPLOAD_STATE = { waiting: "waiting to upload", preview: "preview sent, the original waits", stuck: "stuck: the server refused it" } as const;
