/** "1 clip", "3 clips": a number is never shown with the wrong form of its word. */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
