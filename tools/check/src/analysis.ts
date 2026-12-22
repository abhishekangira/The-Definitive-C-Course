// The "static analysis" check (spec.analysis): uses of uninitialised values, which ASan and UBSan do not see.
// The compiler's own analyser reads the sources (gcc -fanalyzer, or clang --analyze on clang and Apple clang), and on Linux
// valgrind also watches the I/O tests' runs. Only uninitialised-value findings fail; the analyser's other findings are notes.
// Both analysers work one source file at a time: a value left unset in one file and read in another is not seen by them.

export type AnalyserKind = 'gcc' | 'clang';

export interface AnalyserFindings {
  uninitialised: string[];
  notes: string[];
}

/**
 * gcc's warning is named on the command line because gcc 11 accepts -fanalyzer but cannot report uninitialised values:
 * it rejects the name, and so counts as having no analyser. gcc 12 is the first that has it.
 */
export function analyserArgs(kind: AnalyserKind, source: string, object: string): string[] {
  return kind === 'gcc'
    ? ['-std=c17', '-fanalyzer', '-Wanalyzer-use-of-uninitialized-value', '-fdiagnostics-color=never', '-c', source, '-o', object]
    : ['--analyze', '-std=c17', '--analyzer-output', 'text', '-fno-color-diagnostics', source, '-o', object];
}

/**
 * The analyser's findings, matched by the id in brackets and never by the message, whose words change between versions:
 * gcc `[-Wanalyzer-use-of-uninitialized-value]`, clang `[core.uninitialized.<name>]`.
 */
export function parseAnalyser(kind: AnalyserKind, output: string): AnalyserFindings {
  const found: AnalyserFindings = { uninitialised: [], notes: [] };
  for (const line of output.split('\n')) {
    const m = /^(.+?):(\d+):\d+: warning: (.*) \[([\w.-]+)\]\s*$/.exec(line);
    if (!m) continue;
    const [, file, lineNo, message, id] = m;
    // Clang's checker ids have dots (core.DivideZero); its ordinary warnings are flags (-Wunused-value).
    if (kind === 'gcc' ? !id.startsWith('-Wanalyzer-') : !id.includes('.')) continue;
    const uninit = kind === 'gcc' ? id === '-Wanalyzer-use-of-uninitialized-value' : id.startsWith('core.uninitialized.');
    const text = `${file}:${lineNo}: ${message.replace(/ \[CWE-\d+\]$/, '')} [${id}]`;
    const list = uninit ? found.uninitialised : found.notes;
    if (!list.includes(text)) list.push(text);
  }
  return found;
}

/**
 * Valgrind's uninitialised-value reports, each with the first frame in one of the learner's files. Its other errors
 * (invalid reads, leaks) belong to the memory check.
 */
export function parseValgrindUninitialised(stderr: string, learnerFiles: string[]): string[] {
  const found: string[] = [];
  for (const block of stderr.split(/^==\d+== *$/m)) {
    const head = /^==\d+== (Conditional jump or move depends on uninitialised value\(s\)|Use of uninitialised value.*|Syscall param .*uninitialised byte\(s\))$/m.exec(block);
    if (!head) continue;
    // Only the frames of the use: what follows "Uninitialised value was created by" says where it came from.
    const use = block.slice(head.index).split(/Uninitialised value was created by/)[0];
    const frame = [...use.matchAll(/\(([^()]+):(\d+)\)/g)].find(f => learnerFiles.includes(f[1]));
    const text = frame ? `${frame[1]}:${frame[2]}: ${head[1]}` : head[1];
    if (!found.includes(text)) found.push(text);
  }
  return found;
}
