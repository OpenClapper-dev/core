/**
 * What is registered by name (file types, extensions, device kinds, the parts of a composition): a name belongs to one
 * definition, a second one is a programming error and throws, in every build and in the tests.
 *
 * One case is none: on the phone's development server a changed module runs again in the running app, and so does what
 * imports it (Fast Refresh; #802). It then registers its definitions anew, as other objects. So a module that registers
 * something calls `registersHere` before it does; what it registered counts as left from the moment it is run again, and
 * only that may be replaced. The Studio's server reloads the page for these packages instead (`apps/studio/vite.config.ts`).
 */

/** A module as Metro hands it to its code (`module`), with `hot` on the development server only. */
export interface RunModule { hot?: { dispose(before: () => void): void } }

/** The definitions of a module that has been run again since. */
const left = new WeakSet<object>();
/** What the module running now has registered: modules run one after the other, each after what it imports. */
let here: object[] = [];

/** Says that the module running now registers something. `m`: its own `module`, where there is one. */
export function registersHere(m: RunModule | undefined): void {
  const mine: object[] = here = [];
  m?.hot?.dispose(() => { for (const x of mine) left.add(x); });
}

/** Adds a definition under its name. The very same object again is fine; another one throws (`what`: what it is, for the message). */
export function addOnce<T extends object>(to: Map<string, T>, name: string, entry: T, what: string): void {
  const have = to.get(name);
  if (have && have !== entry && !left.has(have)) throw new Error(`${what} "${name}" is registered twice`);
  to.set(name, entry);
  here.push(entry);
}
