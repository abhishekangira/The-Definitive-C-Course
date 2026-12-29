import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { generateTrace } from '../../tools/trace/trace';
import { serialiseTrace } from '../../tools/trace/run-traces';
import type { TraceVar } from '../content-model/types';
import { correctAnswer, digitNote, matches } from './memory-answers';

const fixture = (name: string) => path.join(process.cwd(), 'src/interactions/fixtures', name);
const hasGdb = spawnSync('gdb', ['--version']).status === 0 && process.platform === 'linux' && process.arch === 'x64';

const char = (c: string): TraceVar => ({ name: 'c', type: 'char', addr: '', size: 1, value: { t: 'char', v: c.charCodeAt(0) } });

describe('char answers', () => {
  it('takes a letter as its code, plain or in single quotes', () => {
    for (const given of ['72', 'H', "'H'", ' H ']) expect(matches(char('H'), given), given).toBe(true);
    for (const given of ['h', '73', '"H"', '']) expect(matches(char('H'), given), given).toBe(false);
    expect(correctAnswer(char('H'))).toBe('72');
  });

  it('takes the NUL as 0, \\0 or \'\\0\'', () => {
    for (const given of ['0', '\\0', "'\\0'"]) expect(matches(char('\0'), given), given).toBe(true);
    for (const given of ["'0'", '', 'NUL']) expect(matches(char('\0'), given), given).toBe(false);
  });

  it('reads an unquoted digit as a code, never as the digit character', () => {
    for (const [c, code] of [['0', '48'], ['7', '55']]) {
      expect(matches(char(c), code)).toBe(true);
      expect(matches(char(c), `'${c}'`)).toBe(true);
      expect(matches(char(c), c)).toBe(false);
      expect(digitNote(char(c), c)).toBe(`${c} was read as the code ${c}. For the character, write '${c}'.`);
      expect(digitNote(char(c), `'${c}'`)).toBeUndefined();
    }
    // The code 7 (the bell) is right as a plain 7, and a wrong digit for a letter gets no note.
    expect(matches(char('\x07'), '7')).toBe(true);
    expect(digitNote(char('\x07'), '7')).toBeUndefined();
    expect(digitNote(char('H'), '7')).toBeUndefined();
  });
});

describe.skipIf(!hasGdb)('fixtures/md-arrays.trace.json', () => {
  const work = mkdtempSync(path.join(tmpdir(), 'tdcc-md-fixture-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('is what tools/trace records for md-arrays.c', () => {
    const { trace } = generateTrace({ id: 'md-arrays', code: readFileSync(fixture('md-arrays.c'), 'utf8') }, { workDir: work });
    expect(serialiseTrace(trace)).toBe(readFileSync(fixture('md-arrays.trace.json'), 'utf8'));
  }, 60_000);
});
