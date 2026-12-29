// Byte Viewer helpers (V2): the bytes of an integer in memory order, the ASCII column of a hexdump line, and the
// UTF-8 bytes of one code point. Pure TypeScript.
import { mask, type Width } from './numbers';

export type Endian = 'little' | 'big';

/** The bytes of an unsigned `width`-bit pattern in memory order (index 0 is the lowest address). */
export function toBytes(bits: bigint, width: Width, endian: Endian): number[] {
  const n = width / 8;
  const b = bits & mask(width);
  const big = Array.from({ length: n }, (_, k) => Number((b >> BigInt(8 * (n - 1 - k))) & 0xFFn));
  return endian === 'big' ? big : big.reverse();
}

/** Printable ASCII as itself, every other byte as a dot (the right-hand column of a hexdump). */
export function asciiColumn(bytes: number[]): string {
  return bytes.map(b => (b >= 0x20 && b <= 0x7E ? String.fromCharCode(b) : '.')).join('');
}

export const hexByte = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');
export const binByte = (b: number) => b.toString(2).padStart(8, '0');

/** The UTF-8 encoding of a code point (U+0000 to U+10FFFF, not a surrogate); null when it is not a scalar value. */
export function utf8Bytes(codePoint: number): number[] | null {
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10FFFF || (codePoint >= 0xD800 && codePoint <= 0xDFFF)) return null;
  if (codePoint < 0x80) return [codePoint];
  if (codePoint < 0x800) return [0xC0 | (codePoint >> 6), 0x80 | (codePoint & 0x3F)];
  if (codePoint < 0x10000) return [0xE0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3F), 0x80 | (codePoint & 0x3F)];
  return [0xF0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3F), 0x80 | ((codePoint >> 6) & 0x3F), 0x80 | (codePoint & 0x3F)];
}

/** The first code point of typed text, or a "U+20AC" / "0x20AC" code; null when there is none. */
export function parseCodePoint(text: string): number | null {
  const t = text.trim();
  const m = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(t);
  if (m) return parseInt(m[1], 16);
  const first = t.codePointAt(0);
  return first === undefined ? null : first;
}

export interface TextCell { index: number; byte: number; kind: 'text' | 'nul' | 'unused'; char: string; group?: { char: string; bytes: number; first: boolean } }
export interface TextLayout { cells: TextCell[]; length: number; size: number; needed: number; fits: boolean }

const ESCAPES: Record<number, string> = { 9: '\\t', 10: '\\n', 13: '\\r' };

/** The bytes of `char s[size] = "text";`: the UTF-8 bytes, the NUL, then zeros. Never more than `size` cells. */
export function textLayout(text: string, size?: number): TextLayout {
  const encoder = new TextEncoder();
  const chars = [...text].map(char => ({ char, bytes: [...encoder.encode(char)] }));
  const stored: Omit<TextCell, 'index' | 'kind'>[] = chars.flatMap(({ char, bytes }) => bytes.map((byte, i) => bytes.length === 1
    ? { byte, char: byte >= 0x20 && byte <= 0x7E ? char : ESCAPES[byte] ?? '' }
    : { byte, char: '', group: { char, bytes: bytes.length, first: i === 0 } }));
  const needed = stored.length + 1;
  const capacity = size ?? needed;
  const firstNul = stored.findIndex(c => c.byte === 0);
  const length = firstNul === -1 ? stored.length : firstNul;
  const cells = Array.from({ length: capacity }, (_, index): TextCell => {
    const c = stored[index] ?? { byte: 0, char: '' };
    // `stored.length` is the NUL the initializer adds. A NUL typed inside the text does not end what gets stored.
    const kind = index > stored.length ? 'unused' : c.byte === 0 ? 'nul' : 'text';
    return { ...c, index, kind, char: c.byte === 0 ? (kind === 'nul' ? '\\0' : '') : c.char };
  });
  return { cells, length, size: capacity, needed, fits: needed <= capacity };
}

const C_ESCAPES: Record<string, string> = { '"': '\\"', '\\': '\\\\', '\t': '\\t', '\n': '\\n', '\r': '\\r' };

/** The text as a C string literal. Other control characters are three octal digits, so a digit after one stays a digit. */
export function cLiteral(text: string): string {
  const body = [...text].map(ch => C_ESCAPES[ch] ?? (ch < ' ' || ch === '\x7F' ? `\\${ch.charCodeAt(0).toString(8).padStart(3, '0')}` : ch)).join('');
  return `"${body.replace(/\?(?=\?)/g, '?\\')}"`; // no trigraphs
}

export interface ArrayCell { index: number; offset: number; row?: number; col?: number }

/** Where each element of an array starts, in bytes from the array's start; with `cols`, its row and column too. */
export function arrayLayout(count: number, elementSize: number, cols?: number): ArrayCell[] {
  return Array.from({ length: count }, (_, index) => ({
    index, offset: index * elementSize,
    ...(cols ? { row: Math.floor(index / cols), col: index % cols } : {}),
  }));
}
