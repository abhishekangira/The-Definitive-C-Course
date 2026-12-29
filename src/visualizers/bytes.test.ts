// The oracles are independent of bytes.ts: TextEncoder for UTF-8, and a real C program (run through the browser
// toolchain in Node) for the bytes of a uint32_t in both orders (the big-endian order is built in C with shifts).
import { beforeAll, describe, expect, it } from 'vitest';
import { compileWasm, runWasm } from '../../tools/shared/wasm-node';
import { arrayLayout, asciiColumn, cLiteral, hexByte, parseCodePoint, textLayout, toBytes, utf8Bytes } from './bytes';

const C = `#include <stdint.h>
#include <stdio.h>
#include <string.h>

static void show(uint64_t v, unsigned width) {
  unsigned char mem[8];
  unsigned n = width / 8;
  if (width == 8) { uint8_t x = (uint8_t)v; memcpy(mem, &x, 1); }
  if (width == 16) { uint16_t x = (uint16_t)v; memcpy(mem, &x, 2); }
  if (width == 32) { uint32_t x = (uint32_t)v; memcpy(mem, &x, 4); }
  if (width == 64) { uint64_t x = v; memcpy(mem, &x, 8); }
  printf("%u %llu little", width, (unsigned long long)v);
  for (unsigned i = 0; i < n; i++) printf(" %02X", (unsigned)mem[i]);
  printf("\\n%u %llu big", width, (unsigned long long)v);
  for (unsigned i = 0; i < n; i++) printf(" %02X", (unsigned)((v >> (8 * (n - 1 - i))) & 0xFF));
  printf("\\n");
}

int main(void) {
  show(0x41, 8);
  show(0x1234, 16);
  show(0x12345678u, 32);
  show(0xDEADBEEFu, 32);
  show(0x0123456789ABCDEFull, 64);
  return 0;
}
`;

describe('toBytes agrees with the bytes C stores and with C shifts', () => {
  let lines: string[][] = [];
  beforeAll(async () => {
    const out = await compileWasm({ files: { 'main.c': C }, sources: ['main.c'] });
    if (!out.ok || !out.wasm) throw new Error(out.raw);
    lines = (await runWasm(out.wasm)).stdout.trim().split('\n').map(l => l.split(' '));
  }, 120_000);

  it('matches every line C printed, in both orders and all four widths', () => {
    expect(lines).toHaveLength(10);
    for (const [w, v, endian, ...bytes] of lines) {
      expect(toBytes(BigInt(v), Number(w) as 8, endian as 'little').map(hexByte), `${w}-bit ${v} ${endian}`).toEqual(bytes);
    }
  });
});

describe('utf8Bytes agrees with TextEncoder', () => {
  const samples = [0x41, 0x7F, 0x80, 0xE9, 0x7FF, 0x800, 0x20AC, 0x4E2D, 0xFFFF, 0x10000, 0x1F600, 0x10FFFF];
  it('encodes every boundary of the four lengths', () => {
    for (const cp of samples) {
      expect(utf8Bytes(cp), `U+${cp.toString(16)}`).toEqual([...new TextEncoder().encode(String.fromCodePoint(cp))]);
    }
  });
  it('rejects surrogates and out-of-range values', () => {
    for (const cp of [0xD800, 0xDFFF, 0x110000, -1, 1.5]) expect(utf8Bytes(cp)).toBeNull();
  });
});

describe('asciiColumn and parseCodePoint', () => {
  it('shows printable bytes and dots (checked against the character codes of known text)', () => {
    expect(asciiColumn([...new TextEncoder().encode('Hi!')])).toBe('Hi!');
    expect(asciiColumn([0x00, 0x1F, 0x7F, 0x80, 0xFF])).toBe('.....');
    expect(asciiColumn([0x20, 0x7E])).toBe(' ~');
  });
  it('reads a typed character or a code', () => {
    expect(parseCodePoint('€')).toBe(0x20AC);
    expect(parseCodePoint('😀 and more')).toBe(0x1F600);
    expect(parseCodePoint('U+20AC')).toBe(0x20AC);
    expect(parseCodePoint('0x41')).toBe(0x41);
    expect(parseCodePoint('  ')).toBeNull();
  });
});

describe('textLayout', () => {
  const bytes = (text: string, size?: number) => textLayout(text, size).cells.map(c => hexByte(c.byte)).join(' ');
  it('stores the text and its NUL', () => {
    expect(bytes('hello')).toBe('68 65 6C 6C 6F 00');
    expect(textLayout('hello')).toMatchObject({ length: 5, size: 6, needed: 6, fits: true });
    expect(textLayout('hello').cells.map(c => c.char).join('')).toBe('hello\\0');
    expect(bytes('')).toBe('00');
    expect(textLayout('')).toMatchObject({ length: 0, size: 1 });
  });
  it('groups the bytes of one character', () => {
    expect(bytes('é')).toBe('C3 A9 00');
    const l = textLayout('é');
    expect(l).toMatchObject({ length: 2, size: 3 });
    expect(l.cells.map(c => c.group)).toEqual([{ char: 'é', bytes: 2, first: true }, { char: 'é', bytes: 2, first: false }, undefined]);
  });
  it('fills the rest of a bigger buffer with unused zeros', () => {
    expect(bytes('cat', 8)).toBe('63 61 74 00 00 00 00 00');
    expect(textLayout('cat', 8)).toMatchObject({ length: 3, size: 8 });
    expect(textLayout('cat', 8).cells.map(c => c.kind)).toEqual(['text', 'text', 'text', 'nul', 'unused', 'unused', 'unused', 'unused']);
  });
  it('keeps the characters after a NUL inside the text, and only pads after the closing one', () => {
    const l = textLayout('ab\0cd', 9);
    expect(l.cells.map(c => c.kind)).toEqual(['text', 'text', 'nul', 'text', 'text', 'nul', 'unused', 'unused', 'unused']);
    expect(l.cells.map(c => c.char)).toEqual(['a', 'b', '\\0', 'c', 'd', '\\0', '', '', '']);
    expect(l.length).toBe(2);
  });
  it('writes a C literal', () => {
    expect(cLiteral('ab\0' + '12')).toBe('"ab\\00012"');
    expect(cLiteral('a"b\\c\n\x01')).toBe('"a\\"b\\\\c\\n\\001"');
    expect(cLiteral('??=é')).toBe('"?\\?=é"');
  });
  it('says when the text does not fit, and stays inside the buffer', () => {
    const l = textLayout('hello', 5);
    expect(l).toMatchObject({ size: 5, needed: 6, fits: false });
    expect(l.cells).toHaveLength(5);
  });
});

describe('arrayLayout', () => {
  it('puts element i at i times the element size', () => {
    expect(arrayLayout(5, 4).map(c => c.offset)).toEqual([0, 4, 8, 12, 16]);
    expect(arrayLayout(5, 4)[1]).toEqual({ index: 1, offset: 4 });
  });
  it('starts row 1 right after row 0', () => {
    const cells = arrayLayout(6, 4, 3);
    expect(cells.map(c => c.offset)).toEqual([0, 4, 8, 12, 16, 20]);
    expect(cells[3]).toEqual({ index: 3, offset: 12, row: 1, col: 0 });
  });
});
