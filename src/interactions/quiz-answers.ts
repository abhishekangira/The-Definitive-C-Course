// The answers of the quiz items that read generated data rather than an authored answer, shared by QuizRunner, its
// tests, content-lint and the e2e click-through: `sp` from the gdb trace (tools/trace), `order` with `session` from
// the stored native session (tools/verify). Never from a value typed into the quiz YAML.
import type { SessionResult, TraceFile, TraceStep } from '../content-model/types';
import { pickStep } from './memory-answers';

/**
 * sp: the moment the item pauses at (`line`, its first occurrence), the state one gdb `step` later (`next`: the trace
 * is recorded with `step`, so it is the trace's next step), and where gdb's `next` would have stopped instead (`over`:
 * `next` runs a call to its end, so it is the first later step whose stack is no deeper than now's; none when the
 * program ends first).
 */
export function spSteps(trace: TraceFile, line: number): { now: TraceStep; next: TraceStep; over?: TraceStep } | null {
  const now = pickStep(trace, line);
  const i = now ? trace.steps.indexOf(now) : -1;
  const next = now && trace.steps[i + 1];
  if (!now || !next) return null;
  return { now, next, over: trace.steps.slice(i + 1).find(s => s.stack.length <= now.stack.length) };
}

export type SpStackKey = 'step' | 'before' | 'next';
export type Frames = Array<{ func: string; line: number }>;
const framesKey = (f: Frames) => f.map(x => `${x.func}:${x.line}`).join(' ');

/**
 * sp's second part, "the call stack after the step": the right stack and two wrong ones, all from the trace: the stack
 * before the step, and the stack had the learner typed `next`. `null` when two of them are the same (a line with no
 * call to step into, or the end of a function): there is no question to ask (lint `quiz-schema` reports it).
 */
export function spStackOptions(trace: TraceFile, line: number): Array<{ key: SpStackKey; frames: Frames }> | null {
  const at = spSteps(trace, line);
  if (!at?.over) return null;
  const options = [
    { key: 'step' as const, frames: callStack(at.next) },
    { key: 'before' as const, frames: callStack(at.now) },
    { key: 'next' as const, frames: callStack(at.over) },
  ];
  return new Set(options.map(o => framesKey(o.frames))).size === options.length ? options : null;
}

/** The call stack at a trace step, innermost frame first (as gdb's `bt` lists it). */
export const callStack = (step: TraceStep): Frames => [...step.stack].reverse().map(f => ({ func: f.func, line: f.line }));

/**
 * A shell command's words: split on blanks, with '…' taken literally, \ escaping the next character, and "…" where \
 * escapes only " \ $ and `. Nothing is expanded: `$CC` stays as written.
 */
export function shellWords(cmd: string): string[] {
  const words: string[] = [];
  // A backslash before a newline joins the two lines, except inside '…'.
  const part = /\\\n|\s+|'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)|([^\s'"\\]+)|(.)/gs;
  let word: string | null = null;
  for (const [all, single, double, escaped, plain, stray] of cmd.matchAll(part)) {
    if (all === '\\\n') continue;
    if (/^\s/.test(all)) { if (word !== null) words.push(word); word = null; continue; }
    word = (word ?? '') + (single ?? double?.replace(/\\\n/g, '').replace(/\\(["\\$`])/g, '$1') ?? escaped ?? plain ?? stray);
  }
  if (word !== null) words.push(word);
  return words;
}

/** The flag that hands each debugger one command: gdb's `-ex`, lldb's `-o`. Nothing else (`-iex`, `-x`, `-k`) is an item. */
const COMMAND_FLAG: Record<string, string> = { gdb: '-ex', lldb: '-o' };
export const isDebugger = (as: string | undefined): as is 'gdb' | 'lldb' => as === 'gdb' || as === 'lldb';

/** The debugger commands a gdb or lldb batch step runs, in order. */
export function debuggerCommands(cmd: string, as: 'gdb' | 'lldb'): string[] {
  const words = shellWords(cmd);
  return words.flatMap((w, i) => (words[i - 1] === COMMAND_FLAG[as] ? [w] : []));
}

/**
 * The commands one platform is ordering: every step's command, or with `step` (1-based, in the platform's own list) that
 * gdb or lldb step's debugger commands. `null` when the platform's list is shorter than `step`.
 */
export function orderCommands(steps: ReadonlyArray<{ cmd: string; as?: string }>, step?: number): { commands: string[] } | { problem: string } | null {
  if (step === undefined) return { commands: steps.map(s => s.cmd) };
  const one = steps[step - 1];
  if (!one) return null;
  if (!isDebugger(one.as)) return { problem: `step ${step} is not a debugger step (it needs \`as: gdb\` or \`as: lldb\`)` };
  return { commands: debuggerCommands(one.cmd, one.as) };
}

/**
 * order with `session`: the commands the session runs (or, with `step`, one debugger step's commands), in order. Every
 * stored platform must run the same commands, or there is no one right order; then the platforms that disagree are named.
 */
export function sessionOrder(result: SessionResult, step?: number): { order: string[] } | { problem: string } {
  const lists: Array<[string, string[]]> = [];
  for (const [platform, steps] of Object.entries(result.runs)) {
    if (!steps?.length) continue;
    const got = orderCommands(steps, step);
    if (!got) continue;
    if ('problem' in got) return { problem: `session "${result.id}" ${got.problem} on ${platform}` };
    lists.push([platform, got.commands]);
  }
  if (!lists.length) return { problem: `session "${result.id}" has no stored run${step === undefined ? '' : ` with a step ${step}`}` };
  const [first, ...rest] = lists;
  const other = rest.find(([, cmds]) => cmds.join('\n') !== first[1].join('\n'));
  if (other) return { problem: `session "${result.id}" runs different commands on ${first[0]} and ${other[0]}` };
  return first[1].length ? { order: first[1] } : { problem: `session "${result.id}" step ${step} passes no debugger command` };
}

export const sameOrder = (given: readonly string[], want: readonly string[]): boolean => given.length === want.length && given.every((x, i) => x === want[i]);
