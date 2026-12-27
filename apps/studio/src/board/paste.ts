// What comes in from the clipboard or from outside the browser window onto a board (#590): pure, so it is tested alone.

/** What the browser's `DataTransfer` offers: a paste and a drop alike. */
export interface Incoming { files: readonly { type: string }[]; /** Its texts by type. */ text: (type: string) => string }

const LINK = /^https?:\/\/\S+$/i, IMAGE = /\.(png|jpe?g|webp|gif|avif|bmp|svg|heic)([?#]\S*)?$/i;
/** Whether there is only the link of an image and not the image: the text is one, or the page's piece that was copied is a lone picture. */
export function onlyImageLink(d: Incoming): boolean {
  if (d.files.length) return false;
  const text = (d.text("text/uri-list").split(/\r?\n/).find((l) => l && !l.startsWith("#")) ?? d.text("text/plain")).trim();
  if (LINK.test(text) && IMAGE.test(text)) return true;
  const html = d.text("text/html");
  return /<img\b/i.test(html) && !html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "").trim();
}

/** Names for pasted images, which have none: "Pasted image 3", the next free numbers. */
export function pastedNames(taken: readonly string[], n: number): string[] {
  let k = Math.max(0, ...taken.map((t) => Number(/^Pasted image (\d+)$/.exec(t)?.[1] ?? 0)));
  return Array.from({ length: n }, () => `Pasted image ${++k}`);
}

/** Pictures the browser can read but the server does not store as they are: they become a PNG, an animation its first frame. */
export const isRedrawn = (type: string) => /^image\/(gif|avif|bmp|x-ms-bmp|x-icon|vnd\.microsoft\.icon)$/i.test(type);
