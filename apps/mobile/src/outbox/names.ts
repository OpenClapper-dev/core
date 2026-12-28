/** What files are called that are not the project's (devices), for the words of a change: whoever keeps them says it. */
const known: ((id: string) => string | undefined)[] = [];
export const addNames = (nameOf: (id: string) => string | undefined) => { known.push(nameOf); };
export function homeName(id: string): string | undefined { for (const k of known) { const n = k(id); if (n) return n; } return undefined; }
