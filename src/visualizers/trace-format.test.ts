// findVar on a real trace (tools/trace's output, kept current by interactions/memory-answers.test.ts).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TraceFile } from '../content-model/types';
import { findVar, formatValue, splitCell } from './trace-format';

const trace = JSON.parse(readFileSync(path.join(process.cwd(), 'src/interactions/fixtures/md-arrays.trace.json'), 'utf8')) as TraceFile;
/** Paused inside show(), called from main: both frames have an `a`. */
const inShow = trace.steps.find(s => s.func === 'show' && s.line === 5)!;
const show = (p: string) => { const hit = findVar(inShow, p); return hit && formatValue(hit.v.value); };

describe('splitCell', () => {
  it('splits a name from its indexes and refuses anything else', () => {
    expect(splitCell('a')).toEqual({ name: 'a', index: [] });
    expect(splitCell('g[1][0]')).toEqual({ name: 'g', index: [1, 0] });
    for (const bad of ['a[', 'a[x]', 'a[-1]', 'a[1]x', '2a']) expect(splitCell(bad), bad).toBeNull();
  });
});

describe('findVar on array elements', () => {
  it('finds an element in one and two dimensions, as a variable of its own', () => {
    expect(findVar(inShow, 'main.a[2]')).toMatchObject({ frameIndex: 0, v: { name: 'a[2]', value: { t: 'int', v: 30 } } });
    expect(findVar(inShow, 'main.g[1][0]')!.v).toMatchObject({ name: 'g[1][0]', value: { v: 4 } });
    expect(show('main.word[0]')).toBe("72 'H'");
    expect(show('main.word[3]')).toBe("0 '\\0'");
  });

  it('finds nothing out of range or with an index on a variable that is not an array', () => {
    for (const p of ['main.a[3]', 'main.g[2][0]', 'main.g[0][3]', 'main.a[0][0]', 'main.n[0]', 'main.nothing[0]']) expect(findVar(inShow, p), p).toBeNull();
  });

  it('picks the frame by name, and the innermost one without a name', () => {
    expect(show('main.a[0]')).toBe('10');
    expect(show('show.a[0]')).toBe('20');
    expect(findVar(inShow, 'a[1]')).toMatchObject({ frameIndex: 1, v: { value: { v: 99 } } });
  });

  it('finds no element in an array whose declaration has not run', () => {
    expect(findVar(inShow, 'main.late')).not.toBeNull();
    expect(findVar(inShow, 'main.late[0]')).toBeNull();
  });
});
