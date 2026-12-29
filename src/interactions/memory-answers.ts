// Answer logic for memory diagrams, shared by the component and the e2e click-through.
import type { TraceFile, TraceStep, TraceVar } from '../content-model/types';
import { formatValue } from '../visualizers/trace-format';

export function pickStep(trace: TraceFile, line?: number, occurrence = 1, step?: number): TraceStep | undefined {
  if (step !== undefined) return trace.steps[step];
  if (line === undefined) return trace.steps[trace.steps.length - 1];
  return trace.steps.filter(s => s.line === line)[occurrence - 1];
}

export function correctAnswer(v: TraceVar): string {
  if (v.value.t === 'ptr') {
    if (v.value.v === '0x0' || v.value.v === '0') return 'NULL';
    const r = v.value.ref;
    if (!r) return '?';
    return r.kind === 'heap' || r.kind === 'freed' ? `heap #${r.id}` : `${r.name}`;
  }
  if (v.value.t === 'char' && typeof v.value.v === 'number') return String(v.value.v);
  return formatValue(v.value);
}

export function matches(v: TraceVar, given: string): boolean {
  const g = given.trim().replace(/\s+/g, ' ');
  const want = correctAnswer(v);
  if (v.value.t === 'char' && typeof v.value.v === 'number') {
    if (g === want) return true;
    // The NUL has no printable form: its escape is typed as two characters.
    if (v.value.v === 0) return g === '\\0' || g === "'\\0'";
    const ch = String.fromCharCode(v.value.v);
    // A digit typed without quotes is always a code: `7` means the code 7, not the character '7' (code 55).
    return g === `'${ch}'` || (g === ch && !/^\d$/.test(ch));
  }
  if (v.value.t === 'float') return Number(g) === Number(v.value.v);
  return g === want;
}

/** What to say when a `char` cell holds a digit character and the learner typed that digit without quotes. */
export function digitNote(v: TraceVar, given: string): string | undefined {
  if (v.value.t !== 'char' || typeof v.value.v !== 'number') return undefined;
  const g = given.trim();
  if (!/^\d$/.test(g) || String.fromCharCode(v.value.v) !== g || matches(v, g)) return undefined;
  return `${g} was read as the code ${g}. For the character, write '${g}'.`;
}
