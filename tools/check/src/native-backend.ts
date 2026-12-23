// ExecBackend for the learner's own machine (check.mjs): their compiler, their make, and the memory
// tools their platform has. Bundled into dist-tools/check.mjs, so: Node 18+, node: imports only.
//
// Memory checks (PLAN §4.1-4.2):
//   Linux / WSL  ASan + UBSan, with LeakSanitizer (part of ASan) for leaks
//   macOS        ASan + UBSan with detect_leaks=0 (Apple's runtime has no LSan) + `leaks --atExit` on a plain build
//   no sanitizer runtime (e.g. clang without compiler-rt): valgrind on a plain build, when installed
import { spawn, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Diagnostic } from '../../../src/content-model/types';
import { parseDiagnostics } from '../../../src/runtime/compile-core';
import { decodeBytes } from '../../../src/testing/compare';
import type { AnalysisOutcome, CompileOptions, CompileOutcome, ExecBackend, ExecOutcome, ExecRunOptions, MakeOptions, MakeOutcome } from '../../../src/testing/exec';
import { parseLeaksReport, parseSanitizerReport, parseValgrindReport, type MemoryIssue } from '../../../src/testing/memory';
import { analyserArgs, parseAnalyser, parseValgrindUninitialised, type AnalyserKind } from './analysis';

export const STRICT_FLAGS = ['-std=c17', '-Wall', '-Wextra', '-pedantic', '-g', '-O0'];
export const SANITIZE_FLAGS = ['-fsanitize=address,undefined', '-fno-omit-frame-pointer', '-fno-sanitize-recover=all'];
const UBSAN_FLAGS = ['-fsanitize=undefined', '-fno-sanitize-recover=all'];
const LIBS = ['-lm'];
/** Exit codes we give the sanitizers, so their reports are never mistaken for the program's own status. */
const ASAN_EXIT = 86;
const UBSAN_EXIT = 87;
const VALGRIND_EXIT = 99;
const MAX_OUTPUT = 16 << 20;

/**
 * The environment for the compiler (and for `make`, which runs it). parseDiagnostics() and the link-error explanations read
 * English text: the words "warning" and "error", ASCII quotes. In another locale gcc and clang translate or re-quote them, the
 * compile check would see no warnings, and the learner's progress code would differ from the browser's. The learner's program
 * keeps the learner's own environment.
 */
const compilerEnv = (): NodeJS.ProcessEnv => ({ ...process.env, LC_ALL: 'C' });

export interface Compiler {
  cc: string;
  /** First line of `cc --version`, e.g. "gcc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0". */
  version: string;
  /** What `cc` really is ("cc" is gcc on Ubuntu and Apple clang on macOS). */
  kind: 'gcc' | 'clang' | 'Apple clang' | 'unknown';
  apple: boolean;
}

export interface Capabilities {
  /** ASan+UBSan binaries build and run. */
  sanitizers: boolean;
  /** LeakSanitizer actually reports leaks (Linux; can fail in containers without ptrace). */
  lsan: boolean;
  valgrind: boolean;
  /** macOS leaks(1). */
  leaks: boolean;
}

export interface NativeArtifact {
  exe: string;
  mode: 'plain' | 'asan' | 'valgrind';
  /** A plain build of the same sources, for `leaks` or valgrind leak checks next to ASan. */
  plainExe?: string;
  /** A memory check was asked for, but this machine has no tool for it. */
  memoryUnavailable?: boolean;
}

export interface NativeOptions {
  /** The project folder: sources are compiled from here and programs run here. */
  dir: string;
  /** Preferred compiler (--cc), tried before $CC, cc, clang, gcc. */
  cc?: string;
  /** Platform override, for testing the macOS paths on Linux (CHECK_PLATFORM). */
  platform?: string;
  /** Learner file names, used to pick the right frames from memory reports. */
  learnerFiles?: string[];
  /** Keep the build folder (--keep). */
  keep?: boolean;
  /** Pretend there is no sanitizer runtime (CHECK_NO_SANITIZERS), to test the valgrind path. */
  noSanitizers?: boolean;
  /** Replaces the time limits of `leaks` and valgrind (CHECK_TOOL_TIMEOUT_MS), to test a tool that never finishes. */
  toolTimeoutMs?: number;
}

interface Proc {
  status: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  missing: boolean;
  /** The command exists but could not be started (EACCES, ENOEXEC, ...): the error code. ENOENT is `missing`. */
  startError?: string;
  outputLimit: boolean;
}

export function sh(cmd: string, args: string[], opts: { cwd?: string; input?: string; timeout?: number; env?: NodeJS.ProcessEnv } = {}): Proc {
  const r: SpawnSyncReturns<Buffer> = spawnSync(cmd, args, {
    cwd: opts.cwd, input: opts.input ?? '', timeout: opts.timeout, env: opts.env, killSignal: 'SIGKILL', maxBuffer: MAX_OUTPUT, windowsHide: true,
  });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  return {
    status: r.status,
    signal: r.signal,
    stdout: r.stdout ? decodeBytes(r.stdout) : '',
    stderr: r.stderr ? decodeBytes(r.stderr) : '',
    timedOut: code === 'ETIMEDOUT',
    missing: code === 'ENOENT',
    ...(code && !['ENOENT', 'ETIMEDOUT', 'ENOBUFS'].includes(code) ? { startError: code } : {}),
    outputLimit: code === 'ENOBUFS',
  };
}

/**
 * Process groups started by shGroup() that are still running. Their leaders run in their own session (`detached`), so
 * Ctrl+C or closing the terminal doesn't reach them: while any is live, SIGINT, SIGTERM and SIGHUP SIGKILL every group
 * and then re-raise the signal, so check.mjs (and `make`) still end the way they would have.
 */
const liveGroups = new Set<number>();
const FORWARDED = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
function onSignal(sig: NodeJS.Signals) {
  for (const pid of liveGroups) { try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } }
  liveGroups.clear();
  for (const s of FORWARDED) process.removeListener(s, onSignal);
  process.kill(process.pid, sig);
}
function trackGroup(pid: number) {
  if (liveGroups.size === 0) for (const s of FORWARDED) process.on(s, onSignal);
  liveGroups.add(pid);
}
function untrackGroup(pid: number) {
  if (!liveGroups.delete(pid) || liveGroups.size > 0) return;
  for (const s of FORWARDED) process.removeListener(s, onSignal);
}

/**
 * Like sh(), for the memory tools (`leaks`, valgrind). On POSIX the command leads its own process group, which is
 * SIGKILLed at the timeout and as soon as the leader exits; reading the pipes stops 2 s after it exits. Without this a
 * process the tool leaves behind keeps the pipes open, so every call lasts until the timeout and the leftover outlives
 * check.mjs (issue #101; the same fix as tools/verify/proc.ts, which check.mjs can't import).
 */
export function shGroup(cmd: string, args: string[], opts: { cwd?: string; input?: string; timeout: number; env?: NodeJS.ProcessEnv }): Promise<Proc> {
  if (process.platform === 'win32') return Promise.resolve(sh(cmd, args, opts));
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let bytes = 0;
    let timedOut = false;
    let outputLimit = false;
    let done = false;
    if (child.pid !== undefined) trackGroup(child.pid);
    const killGroup = () => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* the group is already gone */ } };
    const finish = (p: Partial<Proc>) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (child.pid !== undefined) untrackGroup(child.pid);
      resolve({ status: null, signal: null, stdout: decodeBytes(Buffer.concat(out)), stderr: decodeBytes(Buffer.concat(err)), timedOut, missing: false, outputLimit, ...p });
    };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, opts.timeout);
    const take = (into: Buffer[]) => (b: Buffer) => {
      bytes += b.length;
      if (bytes > MAX_OUTPUT) { outputLimit = true; killGroup(); return; }
      into.push(b);
    };
    child.stdout.on('data', take(out));
    child.stderr.on('data', take(err));
    // The tool finished when the leader exits: the timer stops here, not after the pipes drain (up to 2 s more).
    child.on('exit', () => { clearTimeout(timer); killGroup(); setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, 2000).unref(); });
    child.on('error', e => {
      const code = (e as NodeJS.ErrnoException).code ?? 'unknown error';
      finish(code === 'ENOENT' ? { missing: true } : { startError: code });
    });
    child.on('close', (status, signal) => finish({ status, signal }));
    child.stdin.on('error', () => {}); // the tool may exit without reading its input
    child.stdin.end(opts.input ?? '');
  });
}

const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
/**
 * A line valgrind prints about itself (a broken install, a program it can't start), never about the program, whose
 * reports start with `==PID==`. Case-insensitive: the core also prints `Valgrind: FATAL: ...` lines (the strings in
 * memcheck-amd64-linux 3.24). In valgrind mode the program's own stderr shares the stream, so a learner line that
 * starts with `valgrind: ` also fails the check as "not checked": the safe direction (a false fail, never a false pass).
 * The program's stdout and a `valgrind` later in a line don't match (pinned by check.test.ts, issue #108).
 */
const VALGRIND_OWN_ERROR = /^valgrind: /im;

/**
 * Why a memory tool gave no result, or undefined when it did. The message says what was not checked, and is followed
 * by at most the last 5 lines of the tool's stderr. `ownError` (valgrind only) matches a line the tool prints about
 * its own failure, which means it never ran the program.
 */
function toolFailure(tool: string, p: Proc, limitMs: number, unchecked: string, noSummary = false, ownError?: RegExp): string | undefined {
  const why = p.missing ? `${tool} was not found`
    : p.startError ? `${tool} could not be started (${p.startError})`
    : p.timedOut ? `${tool} did not finish within ${seconds(limitMs)}`
    : p.outputLimit ? `${tool} printed more than ${MAX_OUTPUT >> 20} MB and was stopped`
    : noSummary ? `${tool} ${p.signal ? `was killed by ${p.signal}` : `exited with status ${p.status}`} without its summary line`
    : ownError?.test(p.stderr) ? `${tool} reported an error of its own (${p.signal ? `killed by ${p.signal}` : `exit status ${p.status}`})`
    : undefined;
  if (!why) return undefined;
  const tail = p.stderr.split('\n').map(l => l.trimEnd()).filter(Boolean).slice(-5);
  return [`${why}, so ${unchecked} were not checked`, ...tail].join('\n');
}

/** Finds a working C compiler: preferred, $CC, cc, clang, gcc. */
export function findCompiler(preferred?: string, env: NodeJS.ProcessEnv = process.env): Compiler | undefined {
  const seen = new Set<string>();
  for (const cc of [preferred, env.CC, 'cc', 'clang', 'gcc']) {
    if (!cc || seen.has(cc)) continue;
    seen.add(cc);
    const r = sh(cc, ['--version'], { timeout: 10_000 });
    if (r.status === 0) {
      const text = r.stdout || r.stderr;
      const version = text.split('\n')[0].trim();
      const apple = /Apple (clang|LLVM)/.test(text);
      const kind = apple ? 'Apple clang' : /clang/i.test(text) ? 'clang' : /Free Software Foundation|\bgcc\b|GCC/.test(text) ? 'gcc' : 'unknown';
      return { cc, version, kind, apple };
    }
  }
  return undefined;
}

/** Short display name: "gcc 13.3.0", "clang 22.1.8", "Apple clang 15.0.0". */
export function shortCompilerName(c: Compiler): string {
  const v = /(\d+\.\d+(?:\.\d+)?)(?!.*\d+\.\d+)/.exec(c.version.replace(/\(.*?\)/g, ''))?.[1] ?? '';
  const kind = c.kind === 'unknown' ? c.cc : c.kind;
  return v ? `${kind} ${v}` : c.version;
}

export class NativeBackend implements ExecBackend<NativeArtifact> {
  readonly name: string;
  readonly combinedMemoryBuild = false;
  readonly memoryHint: string;
  readonly compiler: Compiler;
  readonly platform: string;
  private readonly work: string;
  private readonly dir: string;
  private caps?: Capabilities;
  private builds = 0;

  constructor(compiler: Compiler, private readonly opts: NativeOptions) {
    this.compiler = compiler;
    this.name = shortCompilerName(compiler);
    this.dir = path.resolve(opts.dir);
    this.platform = opts.platform ?? process.platform;
    this.work = mkdtempSync(path.join(tmpdir(), 'check-'));
    this.memoryHint = this.platform === 'darwin'
      ? 'See the full report yourself: build with -fsanitize=address,undefined -g and run it, then run `leaks --atExit -- ./program` for leaks.'
      : 'See the full report yourself: build with -fsanitize=address,undefined -g and run it (or run the plain build under valgrind --leak-check=full).';
  }

  /** Deletes the build folder (unless --keep). */
  dispose(): void {
    if (!this.opts.keep) rmSync(this.work, { recursive: true, force: true });
  }

  get workDir(): string { return this.work; }

  private sanitizerEnv(): NodeJS.ProcessEnv {
    const leaks = this.platform === 'linux' && this.capabilities().lsan ? 1 : 0;
    return {
      ...process.env,
      ASAN_OPTIONS: `detect_leaks=${leaks}:abort_on_error=0:exitcode=${ASAN_EXIT}:color=never`,
      UBSAN_OPTIONS: `print_stacktrace=1:halt_on_error=1:exitcode=${UBSAN_EXIT}:color=never`,
      MallocNanoZone: '0', // silences a known macOS ASan warning
    };
  }

  /** Probes once (lazily) what this machine can do. */
  capabilities(): Capabilities {
    if (this.caps) return this.caps;
    const has = (cmd: string, args: string[]) => !sh(cmd, args, { timeout: 10_000 }).missing;
    let sanitizers = false;
    let lsan = false;
    if (!this.opts.noSanitizers) {
      const probe = path.join(this.work, 'probe.c');
      writeFileSync(probe, '#include <stdlib.h>\nint main(void) { void *p = malloc(7); return p == 0; }\n');
      const exe = path.join(this.work, 'probe');
      const b = sh(this.compiler.cc, [...SANITIZE_FLAGS, probe, '-o', exe], { timeout: 60_000, env: compilerEnv() });
      if (b.status === 0) {
        const quiet = { ...process.env, ASAN_OPTIONS: 'detect_leaks=0', MallocNanoZone: '0' };
        sanitizers = sh(exe, [], { env: quiet, timeout: 20_000 }).status === 0;
        if (sanitizers && this.platform === 'linux') {
          const r = sh(exe, [], { env: { ...process.env, ASAN_OPTIONS: 'detect_leaks=1' }, timeout: 20_000 });
          lsan = /LeakSanitizer: detected memory leaks/.test(r.stderr);
        }
      }
    }
    this.caps = {
      sanitizers,
      lsan,
      valgrind: this.platform === 'linux' && has('valgrind', ['--version']),
      leaks: this.platform === 'darwin' && has('leaks', ['--help']),
    };
    return this.caps;
  }

  /**
   * Files that differ from the project folder (generated harnesses, check.h) are written to the build
   * folder; everything else is compiled in place, so diagnostics name the learner's own files.
   */
  private place(files: Record<string, string>): Set<string> {
    const generated = new Set<string>();
    for (const [rel, text] of Object.entries(files)) {
      const onDisk = path.join(this.dir, rel);
      if (existsSync(onDisk) && readFileSync(onDisk, 'utf8') === text) continue;
      const dest = path.join(this.work, rel);
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, text);
      generated.add(rel);
    }
    return generated;
  }

  private build(sources: string[], generated: Set<string>, flags: string[], out: string) {
    const srcArgs = sources.map(s => (generated.has(s) ? path.join(this.work, s) : s));
    const args = ['-fdiagnostics-color=never', ...STRICT_FLAGS, ...flags, `-I${this.work}`, `-I${this.dir}`, ...srcArgs, '-o', out, ...LIBS];
    const r = sh(this.compiler.cc, args, { cwd: this.dir, timeout: 120_000, env: compilerEnv() });
    // Show generated files by their logical names, not their temporary paths.
    const raw = (r.stderr + r.stdout).split(this.work + path.sep).join('');
    return { ok: r.status === 0, raw, diagnostics: parseDiagnostics(raw) as Diagnostic[] };
  }

  async compile(files: Record<string, string>, sources: string[], o: CompileOptions): Promise<CompileOutcome<NativeArtifact>> {
    const generated = this.place(files);
    const n = ++this.builds;
    const exe = path.join(this.work, `${o.purpose ?? 'program'}-${n}`);
    const caps = o.leakcheck || o.guardrail ? this.capabilities() : undefined;
    const extra = [...(o.extraFlags ?? [])];
    let mode: NativeArtifact['mode'] = 'plain';
    if (o.leakcheck && caps?.sanitizers) { extra.push(...SANITIZE_FLAGS); mode = 'asan'; }
    else if (o.leakcheck && caps?.valgrind) mode = 'valgrind';
    else if (o.guardrail && caps?.sanitizers) extra.push(...UBSAN_FLAGS);

    const main = this.build(sources, generated, extra, exe);
    if (!main.ok) return { ok: false, raw: main.raw, diagnostics: main.diagnostics };
    const artifact: NativeArtifact = { exe, mode, memoryUnavailable: o.leakcheck && mode === 'plain' };
    // Leak checking next to ASan: macOS `leaks`, or valgrind where LeakSanitizer does not work.
    if (mode === 'asan' && caps && ((this.platform === 'darwin' && caps.leaks) || (this.platform === 'linux' && !caps.lsan && caps.valgrind))) {
      const plain = this.build(sources, generated, o.extraFlags ?? [], `${exe}-plain`);
      if (plain.ok) artifact.plainExe = `${exe}-plain`;
    }
    return { ok: true, raw: main.raw, diagnostics: main.diagnostics, artifact };
  }

  async run(a: NativeArtifact, o: ExecRunOptions): Promise<ExecOutcome> {
    const learner = this.opts.learnerFiles ?? [];
    const base = (p: Proc): ExecOutcome => ({
      stdout: p.stdout, stderr: p.stderr, exit: p.signal || p.timedOut ? null : p.status,
      signal: p.timedOut ? null : p.signal, timedOut: p.timedOut, outputLimit: p.outputLimit,
    });

    if (a.mode === 'valgrind') {
      const limit = this.opts.toolTimeoutMs ?? Math.max(o.timeoutMs * 4, 20_000);
      const r = await shGroup('valgrind', ['-q', `--error-exitcode=${VALGRIND_EXIT}`, '--leak-check=full', '--errors-for-leak-kinds=definite,indirect',
        '--show-leak-kinds=definite,indirect', a.exe, ...(o.args ?? [])], { cwd: this.dir, input: o.stdin, timeout: limit });
      const memoryError = toolFailure('valgrind', r, limit, 'memory errors and leaks', false, VALGRIND_OWN_ERROR);
      return { ...base(r), memory: parseValgrindReport(r.stderr, learner), memoryTools: ['valgrind'], leaksChecked: true, ...(memoryError ? { memoryError } : {}) };
    }

    if (a.mode === 'asan') {
      const caps = this.capabilities();
      const r = sh(a.exe, o.args ?? [], { cwd: this.dir, input: o.stdin, timeout: o.timeoutMs, env: this.sanitizerEnv() });
      const memory: MemoryIssue[] = parseSanitizerReport(r.stderr, learner);
      const tools = ['AddressSanitizer', 'UBSan'];
      let leaksChecked = this.platform === 'linux' && caps.lsan;
      if (leaksChecked) tools.push('LeakSanitizer');
      // A crashed or timed-out run has no meaningful leak report.
      const finished = !r.timedOut && !r.signal && r.status !== ASAN_EXIT && r.status !== UBSAN_EXIT;
      let memoryError = r.timedOut
        ? `the program did not finish within ${seconds(o.timeoutMs)} under AddressSanitizer, so memory errors and leaks were not checked` : undefined;
      if (a.plainExe && this.platform === 'darwin') {
        tools.push('leaks');
        leaksChecked = true;
        if (finished) {
          const limit = this.opts.toolTimeoutMs ?? Math.max(o.timeoutMs * 4, 30_000);
          const l = await shGroup('leaks', ['--atExit', '--', a.plainExe, ...(o.args ?? [])],
            { cwd: this.dir, input: o.stdin, timeout: limit, env: { ...process.env, MallocStackLogging: '1' } });
          const found = l.timedOut || l.missing || l.startError || l.outputLimit ? undefined : parseLeaksReport(l.stdout, learner);
          if (found) memory.push(...found);
          else memoryError ??= toolFailure('leaks', l, limit, 'leaks', true);
        }
      } else if (a.plainExe) {
        tools.push('valgrind (leaks)');
        leaksChecked = true;
        if (finished) {
          const limit = this.opts.toolTimeoutMs ?? Math.max(o.timeoutMs * 4, 20_000);
          const v = await shGroup('valgrind', ['-q', '--leak-check=full', '--errors-for-leak-kinds=definite,indirect', '--show-leak-kinds=definite,indirect',
            a.plainExe, ...(o.args ?? [])], { cwd: this.dir, input: o.stdin, timeout: limit });
          memory.push(...parseValgrindReport(v.stderr, learner).filter(i => i.kind === 'leak'));
          memoryError ??= toolFailure('valgrind', v, limit, 'leaks', false, VALGRIND_OWN_ERROR);
        }
      }
      return { ...base(r), memory, memoryTools: tools, leaksChecked, ...(memoryError ? { memoryError } : {}) };
    }

    const r = sh(a.exe, o.args ?? [], { cwd: this.dir, input: o.stdin, timeout: o.timeoutMs, env: this.sanitizerEnv() });
    if (a.memoryUnavailable) {
      const how = this.platform === 'darwin' ? 'install the Xcode Command Line Tools (xcode-select --install)' : 'install valgrind (sudo apt install valgrind), or use gcc, whose sanitizers ship with build-essential';
      return { ...base(r), memoryUnavailable: `no memory checker works with ${this.name} on this machine: ${how}` };
    }
    return base(r);
  }

  async make(target: string, o: MakeOptions): Promise<MakeOutcome> {
    const env = { ...compilerEnv(), CC: this.compiler.cc };
    const r = sh('make', [target], { cwd: this.dir, timeout: o.timeoutMs, env });
    const output = r.stdout + r.stderr;
    if (r.missing) return { ok: false, exit: null, output, missing: true };
    if (r.timedOut) return { ok: false, exit: null, output, timedOut: true };
    if (r.status !== 0) return { ok: false, exit: r.status, output };
    const notRebuilt: string[] = [];
    for (const f of o.expectRebuild ?? []) {
      const p = path.join(this.dir, f);
      if (!existsSync(p)) return { ok: false, exit: null, output: `${output}\n${f} does not exist, so the rebuild check cannot run` };
      const { atime, mtime } = statSync(p);
      try {
        // Make the file newer than anything make built (mtime granularity can be a whole second).
        utimesSync(p, atime, new Date(Date.now() + 2000));
        const q = sh('make', ['-q', target], { cwd: this.dir, timeout: o.timeoutMs, env });
        if (q.status === 0) notRebuilt.push(f); // 0 = "up to date": the Makefile does not depend on f
      } finally {
        utimesSync(p, atime, mtime);
      }
    }
    return { ok: true, exit: 0, output, notRebuilt };
  }

  async analyze(sources: string[], runs: ExecRunOptions[]): Promise<AnalysisOutcome> {
    const out: AnalysisOutcome = { tools: [], uninitialised: [], notes: [] };
    this.runAnalyser(sources, out);
    if (this.capabilities().valgrind) await this.analyseRuns(sources, runs, out);
    if (!out.tools.length && !out.error) {
      const valgrind = this.capabilities().valgrind ? 'there is no I/O test for valgrind to watch' : 'valgrind is not installed';
      out.unavailable = `no analyser is available: ${this.name} cannot report uninitialised values itself (gcc 12 or newer, or clang), and ${valgrind}`;
    }
    return out;
  }

  /** gcc -fanalyzer or clang --analyze, one source file at a time. A compiler without one leaves `out.tools` as it was. */
  private runAnalyser(sources: string[], out: AnalysisOutcome): void {
    if (this.compiler.kind === 'unknown') return;
    const kind: AnalyserKind = this.compiler.kind === 'gcc' ? 'gcc' : 'clang';
    const tool = kind === 'gcc' ? 'gcc -fanalyzer' : 'clang --analyze';
    const limit = this.opts.toolTimeoutMs ?? 120_000;
    for (const [n, source] of sources.entries()) {
      const args = [`-I${this.dir}`, ...analyserArgs(kind, source, path.join(this.work, `analysis-${n}.o`))];
      const r = sh(this.compiler.cc, args, { cwd: this.dir, timeout: limit, env: compilerEnv() });
      // A compiler too old to have the analyser rejects the option itself.
      if (r.status !== 0 && /unrecognized (command[- ]line )?option|unknown argument/i.test(r.stderr)) return;
      if (r.status !== 0) {
        out.error = toolFailure(tool, r, limit, 'uninitialised values') ?? [`${tool} failed (exit status ${r.status}), so uninitialised values were not checked`,
          ...r.stderr.split('\n').filter(Boolean).slice(-5)].join('\n');
        return;
      }
      const found = parseAnalyser(kind, r.stderr);
      out.uninitialised.push(...found.uninitialised);
      out.notes.push(...found.notes);
    }
    out.tools.push(tool);
  }

  /** valgrind over a plain build, once for each I/O test's input: it sees what the analyser cannot follow across files. */
  private async analyseRuns(sources: string[], runs: ExecRunOptions[], out: AnalysisOutcome): Promise<void> {
    if (!runs.length) return;
    const exe = path.join(this.work, 'analysis-program');
    if (!this.build(sources, new Set(), [], exe).ok) {
      out.error ??= 'the program did not build for valgrind, so uninitialised values were not checked';
      return;
    }
    for (const o of runs) {
      const limit = this.opts.toolTimeoutMs ?? Math.max(o.timeoutMs * 4, 20_000);
      // The report goes to its own file: on stderr a program's unfinished line would run into its first line. No -q, which
      // would leave out "Process terminating" for a program that aborts.
      const log = path.join(this.work, `valgrind-${++this.builds}.log`);
      const r = await shGroup('valgrind', [`--error-exitcode=${VALGRIND_EXIT}`, '--leak-check=no', '--track-origins=yes', `--log-file=${log}`, exe, ...(o.args ?? [])],
        { cwd: this.dir, input: o.stdin, timeout: limit });
      const report = existsSync(log) ? readFileSync(log, 'utf8') : undefined;
      for (const u of parseValgrindUninitialised(report ?? '', this.opts.learnerFiles ?? sources)) if (!out.uninitialised.includes(u)) out.uninitialised.push(u);
      // valgrind's own errors stay on stderr when it cannot start, and go to the log once it runs.
      const failure = toolFailure('valgrind', { ...r, stderr: `${r.stderr}\n${report ?? ''}` }, limit, 'uninitialised values', false, VALGRIND_OWN_ERROR)
        ?? (report === undefined ? 'valgrind wrote no report, so uninitialised values were not checked' : undefined)
        // A program that crashes takes valgrind down with its signal, and the report says so; any other death is the tool's.
        ?? (r.signal && !report?.includes('Process terminating with default action of signal') ? `valgrind was killed by ${r.signal}, so uninitialised values were not checked` : undefined);
      // Stop at the first run without a result: every later one would wait as long.
      if (failure) { out.error ??= failure; return; }
    }
    out.tools.push('valgrind');
  }
}
