// P3, Toolchain Lab: each of the four seeded bugs fails exactly its own checks (issue #95). The fixtures are the split
// project with no bug fixed (fixed-none) and with one bug fixed (fixed-1…4); they are never shipped. check.mjs runs them
// with gcc, its analyser and, where installed, valgrind.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestResult } from '../../src/testing/runner';
import { projectZipEntries } from '../../src/testing/project-zip';
import { buildCheck, LEARNC_H, ROOT } from '../check/build.mjs';
import { readProjectSource, writeFiles } from '../check/src/project-files';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.join(ROOT, 'content/modules/m03-going-native/project/toolchain-lab');

/** The checks that see each bug, by the bug's report number. */
const BUG_CHECKS: Record<number, string[]> = {
  1: ['no memory errors or leaks'],
  2: ['static analysis'],
  3: ['Visa, 16 digits', 'Mastercard, 16 digits'],
  4: ['Visa, 13 digits', 'Amex, 15 digits'],
};

let tmp: string;
let checkMjs: string;
beforeAll(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'toolchain-lab-'));
  checkMjs = readFileSync((await buildCheck({ outfile: path.join(tmp, 'check.mjs') })).outfile, 'utf8');
}, 60_000);
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** The solution's project folder (Makefile, header, filled-in diagnosis.md) with a mutant's two sources. */
function run(mutant: string) {
  const src = readProjectSource(PROJECT, { variant: 'solution' });
  const dir = path.join(tmp, mutant);
  const sources = Object.fromEntries(['main.c', 'luhn.c'].map(f => [f, readFileSync(path.join(HERE, 'fixtures/toolchain-lab-mutants', mutant, f), 'utf8')]));
  writeFiles(dir, projectZipEntries({
    id: 'toolchain-lab', title: src.title, spec: src.spec, files: { ...src.files, ...sources }, checkMjs, learncH: readFileSync(LEARNC_H, 'utf8'),
  }));
  const r = spawnSync(process.execPath, ['check.mjs', '--json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CC: 'gcc' } });
  const report = JSON.parse(r.stdout) as { bits: string; results: TestResult[] };
  return { bits: report.bits, failed: report.results.filter(t => t.status !== 'pass').map(t => t.name) };
}

describe('Toolchain Lab mutants: each bug fails exactly its own checks', () => {
  const all = [1, 2, 3, 4];
  // Bits, in check.json order: compile, 7 I/O, 3 make, 4 diagnosis sections, memory, static analysis.
  const cases: Array<[string, number[], string]> = [
    ['fixed-none', all, '10000111111111100'],
    ['fixed-1', [2, 3, 4], '10000111111111110'],
    ['fixed-2', [1, 3, 4], '10000111111111101'],
    ['fixed-3', [1, 2, 4], '11100111111111100'],
    ['fixed-4', [1, 2, 3], '10011111111111100'],
  ];
  it.each(cases)('%s', (mutant, left, bits) => {
    const r = run(mutant);
    expect(r.failed.sort()).toEqual(left.flatMap(k => BUG_CHECKS[k]).sort());
    expect(r.bits).toBe(bits);
  }, 120_000);
});

describe('Toolchain Lab: what a learner can get wrong', () => {
  it('the starter fails every check until the program is split, and the empty diagnosis.md fails', () => {
    const src = readProjectSource(PROJECT, { variant: 'starter' });
    const dir = path.join(tmp, 'starter');
    writeFiles(dir, projectZipEntries({ id: 'toolchain-lab', spec: src.spec, files: src.files, checkMjs, learncH: readFileSync(LEARNC_H, 'utf8') }));
    const r = spawnSync(process.execPath, ['check.mjs', '--json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CC: 'gcc' } });
    expect((JSON.parse(r.stdout) as { bits: string }).bits).toBe('0'.repeat(17));
    const diagnosis = src.spec.tests.filter(t => 'file' in t) as Array<{ file: { expect: { matches: string } } }>;
    expect(diagnosis).toHaveLength(4);
    for (const t of diagnosis) expect(new RegExp(t.file.expect.matches).test(src.files['diagnosis.md'])).toBe(false);
  }, 120_000);

  it('check.mjs does not print where the bugs are while diagnosis.md is blank', () => {
    const src = readProjectSource(PROJECT, { variant: 'solution' });
    const dir = path.join(tmp, 'blank-diagnosis');
    const sources = Object.fromEntries(['main.c', 'luhn.c'].map(f => [f, readFileSync(path.join(HERE, 'fixtures/toolchain-lab-mutants/fixed-none', f), 'utf8')]));
    const blank = readProjectSource(PROJECT, { variant: 'starter' }).files['diagnosis.md'];
    writeFiles(dir, projectZipEntries({
      id: 'toolchain-lab', spec: src.spec, files: { ...src.files, ...sources, 'diagnosis.md': blank }, checkMjs, learncH: readFileSync(LEARNC_H, 'utf8'),
    }));
    const r = spawnSync(process.execPath, ['check.mjs'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CC: 'gcc', NO_COLOR: '1' } });
    const from = r.stdout.indexOf('diagnosis.md: report 1');
    const diagnosis = r.stdout.slice(from, r.stdout.indexOf('no memory errors or leaks'));
    expect(from).toBeGreaterThan(-1);
    expect(diagnosis.match(/diagnosis\.md doesn't have what this check looks for/g)).toHaveLength(4);
    expect(diagnosis).not.toMatch(/card_key|count_digits|luhn_valid/);
  }, 120_000);
});
