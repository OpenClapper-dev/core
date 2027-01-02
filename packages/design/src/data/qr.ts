/**
 * A QR code from text, by hand (#544: the key of an authenticator app): ISO/IEC 18004, byte mode, error correction M, the
 * smallest version that holds it, the mask with the least penalty. No dependency, since it is this one use; checked
 * against another implementation's output (qr.test.ts).
 */

/** Per version 1 to 40, level M: the error correction bytes of a block, and the blocks. */
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

/** The bits of a version that hold data and error correction. */
function roomOf(version: number): number {
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) { const a = Math.floor(version / 7) + 2; n -= (25 * a - 10) * a - 55; if (version >= 7) n -= 36; }
  return n;
}
const dataBytes = (v: number) => Math.floor(roomOf(v) / 8) - ECC[v - 1] * BLOCKS[v - 1];

/** Multiplying in the field of the Reed-Solomon code. */
function times(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z & 255;
}
function correction(data: number[], size: number): number[] {
  const divisor: number[] = Array.from({ length: size }, (_, i) => (i === size - 1 ? 1 : 0));
  for (let i = 0, root = 1; i < size; i++, root = times(root, 2)) for (let j = 0; j < size; j++) divisor[j] = times(divisor[j], root) ^ (divisor[j + 1] ?? 0);
  const rest = Array.from({ length: size }, () => 0);
  for (const b of data) { const f = b ^ rest.shift()!; rest.push(0); for (let i = 0; i < size; i++) rest[i] ^= times(divisor[i], f); }
  return rest;
}

/** The bytes to draw: the text with its mode, length and padding, in blocks with their correction, woven into each other. */
function codewords(text: Uint8Array, version: number): number[] {
  const bits: number[] = [], put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }, room = dataBytes(version) * 8;
  put(4, 4); put(text.length, version < 10 ? 8 : 16);
  for (const b of text) put(b, 8);
  put(0, Math.min(4, room - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));
  for (let pad = 0xec; data.length < room / 8; pad ^= 0xec ^ 0x11) data.push(pad);
  const all = Math.floor(roomOf(version) / 8), count = BLOCKS[version - 1], size = ECC[version - 1], short = count - (all % count), length = Math.floor(all / count) - size;
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < count; i++) { const n = length + (i < short ? 0 : 1); blocks.push(data.slice(at, at + n)); at += n; }
  const checks = blocks.map((b) => correction(b, size)), out: number[] = [];
  for (let i = 0; i <= length; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < size; i++) for (const c of checks) out.push(c[i]);
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
/** Long runs, blocks, what looks like a corner mark, and too much of one shade: the less, the easier to read. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0, dark = 0;
  const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) { if (i < n && line[i] === line[i - 1]) run++; else { if (run >= 5) score += run - 2; run = 1; } }
    const s = line.map((d) => (d ? "1" : "0")).join("");
    for (const p of ["10111010000", "00001011101"]) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) score += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y][x]) dark++; if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) score += 3; }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

/** The modules, row by row, true for a dark one, without the light margin; null: longer than any QR code holds. */
export function qrModules(text: string, mask?: number): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 40 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(version) * 8) version++;
  if (version > 40) return null;
  const n = version * 4 + 17, dark = Array.from({ length: n }, () => Array.from({ length: n }, () => false)), fixed = Array.from({ length: n }, () => Array.from({ length: n }, () => false));
  const set = (x: number, y: number, on: boolean) => { dark[y][x] = on; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
    if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
  }
  if (version > 1) {
    const count = Math.floor(version / 7) + 2, gap = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2, at = [6, ...Array.from({ length: count - 1 }, (_, i) => n - 7 - (count - 2 - i) * gap)];
    for (const cx of at) for (const cy of at) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) { const on = ((bits >>> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
  }
  /** Level M is 00, so the format is the mask alone. */
  const format = (to: boolean[][], k: number) => {
    let rest = k;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((k << 10) | rest) ^ 0x5412, on = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i < 15; i++) {
      if (i < 6) to[i][8] = on(i); else if (i < 8) to[i + 1][8] = on(i); else if (i === 8) to[8][7] = on(i); else to[8][14 - i] = on(i);
      if (i < 8) to[8][n - 1 - i] = on(i); else to[n - 15 + i][8] = on(i);
    }
    to[n - 8][8] = true;
  };
  for (let i = 0; i < 9; i++) { fixed[i][8] = true; fixed[8][i] = true; if (i < 8) { fixed[8][n - 1 - i] = true; fixed[n - 1 - i][8] = true; } }

  const words = codewords(bytes, version);
  for (let right = n - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let up = 0; up < n; up++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - up : up;
      if (!fixed[y][x] && i < words.length * 8) { dark[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const masked = (k: number) => { const m = dark.map((row, y) => row.map((d, x) => (fixed[y][x] ? d : d !== MASKS[k](x, y)))); format(m, k); return m; };
  if (mask !== undefined) return masked(mask);
  return MASKS.map((_, k) => masked(k)).reduce((best, m) => (penalty(m) < penalty(best) ? m : best));
}
