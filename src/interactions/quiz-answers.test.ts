// The answer keys of sp and session-backed order items, on generated data only: tools/verify's stored output for the
// m97 fixture sessions and tools/trace's gdb trace of add-frames. Each has a wrong answer that must be marked wrong.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { SessionsFile, TraceFile } from '../content-model/types';
import { callStack, sameOrder, sessionOrder, spStackOptions, spSteps, shellWords } from './quiz-answers';

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8');
const m97 = JSON.parse(read('tools/verify/fixtures/generated/sessions/m97.json')) as SessionsFile;
const trace = JSON.parse(read('src/generated/traces/add-frames.json')) as TraceFile;
const runs = (id: string) => (parseYaml(read(`tools/verify/fixtures/content/modules/m97-sessions/sessions/${id}/session.yaml`)) as { steps: { all: Array<{ run: string }> } }).steps.all.map(s => s.run);

describe('sp: the line one gdb step later, from the trace', () => {
  const line = (text: string) => trace.source.split('\n').findIndex(l => l.includes(text)) + 1;

  it('steps into a call: paused at the call, the next line is the callee\'s first', () => {
    const at = spSteps(trace, line('int result = add(x, y);'))!;
    expect(at.next.line).toBe(line('int sum = a + b;'));
    expect(at.next.line).not.toBe(line('printf'));     // the wrong answer "step goes over the call" (that is `next`)
    expect(callStack(at.now)).toEqual([{ func: 'main', line: at.now.line }]);
    expect(callStack(at.next).map(f => f.func)).toEqual(['add', 'main']);
  });

  it('returns to the caller after the callee\'s closing brace', () => {
    expect(spSteps(trace, line('return sum;'))!.next.line).toBe(line('return sum;') + 1);
    const close = spSteps(trace, line('return sum;') + 1)!;
    expect(close.next.line).toBe(line('printf'));
    expect(callStack(close.next).map(f => f.func)).toEqual(['main']);
  });

  it('has no answer after the last step, or for a line that never runs', () => {
    expect(spSteps(trace, trace.steps.at(-1)!.line)).toBeNull();
    expect(spSteps(trace, 1)).toBeNull();
  });
});

describe('sp, part 2: the call stack after the step, and two wrong stacks, all from the trace', () => {
  const line = (text: string) => trace.source.split('\n').findIndex(l => l.includes(text)) + 1;
  const funcs = (frames: Array<{ func: string; line: number }>) => frames.map(f => `${f.func}:${f.line}`);

  it('at a call: after step (inside the callee), before the step, and after next (the call run to its end)', () => {
    const options = spStackOptions(trace, line('int result = add(x, y);'))!;
    expect(Object.fromEntries(options.map(o => [o.key, funcs(o.frames)]))).toEqual({
      step: [`add:${line('int sum = a + b;')}`, `main:${line('int result = add(x, y);')}`],
      before: [`main:${line('int result = add(x, y);')}`],
      next: [`main:${line('printf')}`],
    });
  });

  it('`next` inside a function stays in it; after the last line of main nothing is left to ask', () => {
    expect(spSteps(trace, line('int sum = a + b;'))!.over!.line).toBe(line('return sum;'));
    expect(spSteps(trace, trace.steps.at(-1)!.line)).toBeNull();
  });

  it('has no question where the stacks would not all differ: no call to step into, or the end of a function', () => {
    expect(spStackOptions(trace, line('int x = 3;'))).toBeNull();          // step and next both stop at the next line
    expect(spStackOptions(trace, line('return sum;') + 1)).toBeNull();     // `}` of add: both return to main
    expect(spStackOptions(trace, trace.steps.at(-1)!.line)).toBeNull();     // nothing runs after the last step
  });
});

describe('order with a session: the stored commands are the answer key', () => {
  it('is the session\'s steps, in order, as the session.yaml lists them', () => {
    const key = sessionOrder(m97.sessions.make);
    expect(key).toEqual({ order: runs('make') });
  });

  it('marks a swapped order wrong, and the stored order right', () => {
    const { order } = sessionOrder(m97.sessions.make) as { order: string[] };
    expect(sameOrder(order, order)).toBe(true);
    expect(sameOrder([order[1], order[0], ...order.slice(2)], order)).toBe(false);
    expect(sameOrder(order.slice(0, -1), order)).toBe(false);
  });

  it('is no key when the stored platforms ran different commands, or nothing is stored', () => {
    const make = m97.sessions.make;
    const swapped = { ...make, runs: { ...make.runs, 'linux-clang': [...make.runs['linux-clang']!].reverse() } };
    expect(sessionOrder(swapped)).toEqual({ problem: 'session "make" runs different commands on linux-clang and linux-gcc' });
    expect(sessionOrder({ ...make, runs: {} })).toEqual({ problem: 'session "make" has no stored run' });
  });
});

describe('debugger commands of a stored step (order with step)', () => {
  const m97 = JSON.parse(readFileSync(path.join(process.cwd(), 'tools/verify/fixtures/generated/sessions/m97.json'), 'utf8')) as SessionsFile;
  const GDB = ['break w.c:6', 'run < in.txt', 'print n', 'next', 'print total', 'bt', 'delete', 'continue'];
  const LLDB = ['breakpoint set -f w.c -l 6', 'process launch -i in.txt', 'frame variable n', 'next', 'frame variable total', 'bt', 'breakpoint delete -f', 'continue'];

  it('gives the -ex commands of the m97 gdb step and the -o commands of the lldb step, and nothing else', () => {
    expect(sessionOrder(m97.sessions.gdb, 2)).toEqual({ order: GDB });
    expect(sessionOrder(m97.sessions.lldb, 2)).toEqual({ order: LLDB });
  });

  it('refuses a step that runs no debugger, and a step no platform has', () => {
    expect(sessionOrder(m97.sessions.gdb, 1)).toEqual({ problem: expect.stringContaining('step 1 is not a debugger step') });
    expect(sessionOrder(m97.sessions.gdb, 9)).toEqual({ problem: expect.stringContaining('no stored run with a step 9') });
  });

  it('splits words as a shell does: quotes, escapes and joined parts', () => {
    expect(shellWords(`a 'two  words' "say \\"hi\\" \\n" back\\ slash x'y z'w ''`)).toEqual(['a', 'two  words', 'say "hi" \\n', 'back slash', 'xy zw', '']);
    expect(shellWords(`gdb -ex \\\n'break 6' "a\\\nb" c\\\nd`)).toEqual(['gdb', '-ex', 'break 6', 'ab', 'cd']);
  });
});
