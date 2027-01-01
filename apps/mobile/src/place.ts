/**
 * Where one works (#748, docs/features/home.md): a project, by its id, or the account's own Home. Pure, so the queue's
 * and the library's rules about it can be tested (`place.test.ts`).
 */
export const HOME = "home";
export const isHome = (place: string | null | undefined) => place === HOME;

export type Root = { project_id: string } | { home: true };
export const rootAt = (place: string): Root => (isHome(place) ? { home: true } : { project_id: place });
/** The place something with a root lies in. */
export const placeOf = (r: { project_id?: string | null; home?: true }): string => r.project_id ?? HOME;
/** What the phone keeps about a place goes by this: a project is the same for whoever is signed in, a home is one account's. */
export const keyAt = (place: string, user: string | null): string => (isHome(place) ? `${HOME}.${user ?? "none"}` : place);

/**
 * Whether something made here for a place belongs to who is signed in now. In a home it waits for the account it was made
 * with and is nobody else's; what was made before anyone signed in goes to whoever does.
 */
export const isOwn = (x: { home?: true; user?: string | null }, user: string | null): boolean => !x.home || !x.user || x.user === user;

/** Types of a home that have pages and stores of their own on the phone: not among the files one browses there. */
export const APART: readonly string[] = ["preferences", "device", "layout", "remote"];
