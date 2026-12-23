// @vitest-environment jsdom
// QuizRunner mounted for real (react-dom + jsdom) with sp and session-backed ce/order items, on generated data only:
// tools/verify's stored output for the m97 fixture sessions and tools/trace's add-frames trace. Each grading path
// (sp line, ce kind, ce stage, order) marks a wrong answer wrong. Replaced: the quiz loader (to hand it these items and
// files), the progress store, the code editor and the exercise runner (no exercise items here).
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SamplesFile, SessionsFile, TraceFile } from '../../content-model/types';
import type { QuizItem } from '../../content-runtime/course';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8');
const m97 = JSON.parse(read('tools/verify/fixtures/generated/sessions/m97.json')) as SessionsFile;
const trace = JSON.parse(read('src/generated/traces/add-frames.json')) as TraceFile;
const m02 = JSON.parse(read('src/generated/samples/m02.json')) as SamplesFile;
let items: QuizItem[] = [];
vi.mock('../../content-runtime/course', () => ({
  quizFor: () => items, samplesFor: async () => m02, sessionsFor: async () => m97,
  traceFor: async (id: string) => (id === 'add-frames' ? trace : null),
}));
vi.mock('../../progress/store', async orig => ({ ...await orig<typeof import('../../progress/store')>(), update: () => {}, noteActivity: () => {}, useProgress: () => ({ quizzes: {} }) }));
vi.mock('../../interactions/Exercise', () => ({ Exercise: () => null }));
vi.mock('../../components/CodeEditor', () => ({ CodeEditor: ({ value }: { value: string }) => createElement('pre', null, value), preloadCodeEditor: () => {} }));
const { QuizRunner } = await import('./QuizRunner');

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const render = async (...list: QuizItem[]) => { items = list; await act(async () => root.render(createElement(QuizRunner, { moduleId: 'm97', kind: 'checkpoint' }))); };
const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click(); });
const submit = () => click(host.querySelector('button[type="submit"]'));
const verdict = () => host.querySelector('[role="status"] strong')?.textContent;
const srcLine = (text: string) => trace.source.split('\n').findIndex(l => l.includes(text)) + 1;
const lineButton = (n: number) => host.querySelector(`ol[aria-label^="Program"] li:nth-child(${n}) button`);

const sp: QuizItem = { id: 'q-sp', type: 'sp', prompt: 'The program is paused.', sample: 'add-frames', line: srcLine('int result = add(x, y);'), explain: 'step goes into add.' };
const ce: QuizItem = { id: 'q-ce', type: 'ce', prompt: 'Read the report.', session: 'link-undefined', step: 2, stage: 'link', choices: ['A function is declared but never defined', 'A semicolon is missing'], answer: 0, explain: 'x' };
const MAKE = m97.sessions.make.runs['linux-gcc']!.map(s => s.cmd);
const order: QuizItem = { id: 'q-order', type: 'order', prompt: 'Put the commands in the order the session runs them.', session: 'make', items: MAKE, explain: 'x' };

/** Puts the order list into `want` with the Move up buttons (as a keyboard user would). */
function arrange(want: string[]) {
  for (let i = 0; i < want.length; i++) {
    let at = [...host.querySelectorAll('ol li code')].map(c => c.textContent).indexOf(want[i]);
    while (at > i) { click(host.querySelector(`button[aria-label="Move up: ${want[i]}"]`)); at--; }
  }
}

// The three stacks, read from the trace here without quiz-answers.ts: paused at the call, one step later (inside add),
// and where `next` stops (the printf line, back in main).
const stackAt = (i: number) => [...trace.steps[i].stack].reverse();
const iNow = trace.steps.findIndex(s => s.line === srcLine('int result = add(x, y);'));
const STACK = { step: stackAt(iNow + 1), before: stackAt(iNow), next: stackAt(trace.steps.findIndex(s => s.line === srcLine('printf'))) };
const bt = (frames: Array<{ func: string; line: number }>) => frames.map((f, i) => `#${i} ${f.func}, line ${f.line}`).join('');
const stackOption = (which: keyof typeof STACK) => [...host.querySelectorAll('[data-question="stack"] label')].find(l => l.textContent!.startsWith(bt(STACK[which])));
const answerSp = (line: number, stack: keyof typeof STACK) => { click(lineButton(line)); click(stackOption(stack)!.querySelector('input')); submit(); };

describe('QuizRunner sp items', () => {
  it('asks both parts the same way CompilerError asks its questions: a fieldset with a numbered legend, the same class', async () => {
    await render(sp, ce);
    const spBox = host.querySelector('[data-quiz-item="q-sp"]')!;
    const parts = [spBox.querySelector('[data-question="line"]')!, spBox.querySelector('[data-question="stack"]')!];
    for (const p of parts) {
      expect(p.tagName).toBe('FIELDSET');
      expect(p.firstElementChild!.tagName).toBe('LEGEND');
    }
    expect(parts.map(p => p.firstElementChild!.textContent!.slice(0, 3))).toEqual(['1. ', '2. ']);
    // The program to click is inside part 1, so its legend names the group of line buttons.
    expect(parts[0].querySelector('ol[aria-label^="Program"] button')).not.toBeNull();
    const ceQuestions = [...host.querySelectorAll('[data-quiz-item="q-ce"] fieldset')];
    expect(ceQuestions.length).toBeGreaterThan(1);
    expect(new Set([...parts, ...ceQuestions].map(f => f.className)).size).toBe(1);
  });

  it('shows the paused line and its call stack, and asks two numbered parts: the next line and the stack', async () => {
    await render(sp);
    expect(host.querySelector('[aria-current="step"]')!.textContent).toContain('int result = add(x, y);');
    expect(host.textContent).toContain(`Paused before line ${srcLine('int result = add(x, y);')}`);
    expect(host.querySelector('[data-question="line"] legend')!.textContent).toBe('1. After one step, which line is about to run? Click it in the program.');
    expect(host.querySelector('[data-question="stack"] legend')!.textContent).toBe('2. After that step, what does bt show?');
    expect(host.querySelector('[data-question="stack"] ol, [data-question="stack"] ul')).toBeNull(); // no Markdown list numbers
    // Three options, all from the trace, and none marked before submitting.
    expect([...host.querySelectorAll('[data-question="stack"] label')].map(l => l.textContent).sort()).toEqual([bt(STACK.step), bt(STACK.before), bt(STACK.next)].sort());
    expect(host.querySelector('[data-stack]')).toBeNull();
    expect(host.querySelector('button[type="submit"]')!.hasAttribute('disabled')).toBe(true);
    click(lineButton(STACK.step[0].line));
    expect(host.querySelector('button[type="submit"]')!.hasAttribute('disabled')).toBe(true); // both parts needed
  });

  it('is right only with the right line and the stack after step', async () => {
    await render(sp);
    answerSp(STACK.step[0].line, 'step');
    expect(verdict()).toContain('Correct.');
    expect(host.querySelector('[data-line-right]')!.getAttribute('data-line-right')).toBe('true');
    expect(host.querySelector('[data-stack-right]')!.getAttribute('data-stack-right')).toBe('true');
  });

  it('marks a wrong line wrong: `step` does not go over the call', async () => {
    await render(sp);
    answerSp(srcLine('printf'), 'step');
    expect(verdict()).toContain('Not quite.');
    expect(lineButton(srcLine('printf'))).toBeNull(); // locked: lines are no longer buttons
    expect(host.querySelector('ol[aria-label^="Program"] li[class*="wrong"]')!.textContent).toContain('printf');
    expect(host.querySelector('[data-line-right]')!.getAttribute('data-line-right')).toBe('false');
  });

  for (const wrong of ['next', 'before'] as const) {
    it(`marks a wrong stack wrong (the stack ${wrong === 'next' ? 'after next' : 'before the step'}), with the right line`, async () => {
      await render(sp);
      answerSp(STACK.step[0].line, wrong);
      expect(verdict()).toContain('Not quite.');
      expect(host.querySelector('[data-line-right]')!.getAttribute('data-line-right')).toBe('true');
      expect(host.querySelector('[data-stack-right]')!.getAttribute('data-stack-right')).toBe('false');
      expect(stackOption(wrong)!.getAttribute('data-stack')).toBe('wrong');
      expect(stackOption('step')!.getAttribute('data-stack')).toBe('right');
    });
  }

  it('cannot ask about a line that calls nothing: the three stacks would not all differ', async () => {
    await render({ ...sp, line: srcLine('int x = 3;') });
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('calls no function');
    expect(host.querySelector('[data-question="stack"]')).toBeNull();
  });
});

describe('QuizRunner ce items with a session', () => {
  it('shows the stored report of the step in platform tabs', async () => {
    await render(ce);
    expect([...host.querySelectorAll('[role="tab"]')].map(t => t.textContent)).toEqual(['Linux/WSL · gcc 13 · ld', 'Linux/WSL · clang 22 · ld']);
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toContain(m97.sessions['link-undefined'].runs['linux-gcc']![1].stderr.split('\n')[0]);
    expect(host.querySelector('[role="tabpanel"]')!.textContent).not.toContain('nm main.o');
  });

  const answer = async (kind: number, stage: string) => {
    await render(ce);
    click(host.querySelectorAll('input[name="q-ce"]')[kind]);
    click([...host.querySelectorAll('input[name="q-ce-stage"]')].find(i => i.parentElement!.textContent === stage));
    submit();
  };
  it('is right with the right kind and stage', async () => { await answer(0, 'Link'); expect(verdict()).toContain('Correct.'); });
  it('marks a wrong kind wrong', async () => { await answer(1, 'Link'); expect(verdict()).toContain('Not quite.'); });
  it('marks a wrong stage wrong, and says which stage failed', async () => {
    await answer(0, 'Compile');
    expect(verdict()).toContain('Not quite.');
    expect(host.querySelector('[data-stage-right]')!.getAttribute('data-stage-right')).toBe('false');
    expect(host.querySelector('[data-stage-right]')!.textContent).toContain('Link');
  });
  it('keeps the options and the answer when the platform tab changes', async () => {
    await render(ce);
    const options = () => [...host.querySelectorAll('fieldset label')].map(l => l.textContent);
    const before = options();
    click(host.querySelectorAll('[role="tab"]')[1]);
    expect(options()).toEqual(before);
    click(host.querySelectorAll('input[name="q-ce"]')[0]);
    click([...host.querySelectorAll('input[name="q-ce-stage"]')].find(i => i.parentElement!.textContent === 'Link'));
    submit();
    expect(verdict()).toContain('Correct.');
  });
});

describe('QuizRunner order items with a session', () => {
  it('grades against the stored run\'s commands, then shows the run', async () => {
    await render(order);
    expect(host.querySelector('[role="tabpanel"]')).toBeNull(); // the run would give the order away
    arrange(MAKE);
    submit();
    expect(verdict()).toContain('Correct.');
    expect([...host.querySelectorAll('[data-place-right]')].map(l => l.getAttribute('data-place-right'))).toEqual(MAKE.map(() => 'true'));
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toContain('make -f spaces.mk');
  });

  it('marks a swapped order wrong, and each misplaced command', async () => {
    await render(order);
    arrange([MAKE[1], MAKE[0], ...MAKE.slice(2)]);
    submit();
    expect(verdict()).toContain('Not quite.');
    expect([...host.querySelectorAll('[data-place-right]')].map(l => l.getAttribute('data-place-right'))).toEqual(['false', 'false', 'true', 'true']);
  });

  it('is graded against the stored run, not the YAML items: a stale item list cannot pass', async () => {
    await render({ ...order, items: [MAKE[1], MAKE[0], ...MAKE.slice(2)] });
    arrange([MAKE[1], MAKE[0], ...MAKE.slice(2)]);
    submit();
    expect(verdict()).toContain('Not quite.');
  });
});

describe('QuizRunner order items with step', () => {
  const GDB = ['break w.c:6', 'run < in.txt', 'print n', 'next', 'print total', 'bt', 'delete', 'continue'];
  const debug: QuizItem = { id: 'q-gdb', type: 'order', prompt: 'Order the gdb commands.', session: 'gdb', step: 2, items: GDB, explain: 'x' };

  it('grades that step\'s debugger commands, and then shows only that step', async () => {
    await render(debug);
    arrange(GDB);
    submit();
    expect(verdict()).toContain('Correct.');
    const transcript = host.querySelector('[data-transcript="gdb"]')!.textContent!;
    expect(transcript).toContain('Breakpoint 1');
    expect(transcript.match(/exit status/g)).toHaveLength(1);
    expect(transcript).not.toContain('-o prog w.c');
  });
});

describe('QuizRunner predict items about both platforms', () => {
  // sizes-table is flagged: its stored browser output and x86-64 Linux output differ (`long` and pointers).
  const sizes = m02.samples['sizes-table'];
  const browser = sizes.answer.stdout;
  const linux = sizes.results['linux-x86_64-gcc13']!.run!.stdout;
  const both: QuizItem = { id: 'q-both', type: 'predict', prompt: 'What does it print?', sample: 'sizes-table', explain: 'x' };
  const boxes = () => [...host.querySelectorAll('textarea')];
  const labels = () => boxes().map(b => b.closest('label')!.querySelector('span')!.textContent);
  const type = (i: number, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(boxes()[i], value);
    boxes()[i].dispatchEvent(new Event('input', { bubbles: true }));
  });
  const disabled = () => host.querySelector('button[type="submit"]')!.hasAttribute('disabled');
  const answer = async (first: string, second: string) => { await render(both); type(0, first); type(1, second); submit(); };

  it('has two labelled fields and needs both before Submit', async () => {
    expect(linux).not.toBe(browser);
    await render(both);
    expect(labels()).toEqual(['What exactly does it print in the browser?', sizes.meta.predict64]);
    expect(disabled()).toBe(true);
    type(0, browser);
    expect(disabled()).toBe(true);
    type(0, ''); type(1, linux);
    expect(disabled()).toBe(true);
    type(0, browser);
    expect(disabled()).toBe(false);
  });

  it('is right with both outputs right', async () => {
    await answer(browser, linux);
    expect(verdict()).toContain('Correct.');
    expect(host.textContent).not.toContain('it prints:');
  });

  it('marks only the browser output right as wrong, and shows both outputs', async () => {
    await answer(browser, browser);
    expect(verdict()).toContain('Not quite.');
    const shown = [...host.querySelectorAll('p')].filter(p => p.textContent!.includes('it prints:')).map(p => p.textContent);
    expect(shown).toEqual([`In the browser it prints: ${browser.trimEnd()}`, `On a 64-bit machine it prints: ${linux.trimEnd()}`]);
  });

  it('marks only the 64-bit output right as wrong', async () => {
    await answer(linux, linux);
    expect(verdict()).toContain('Not quite.');
  });

  it('keeps one field and the old label without a 64-bit question', async () => {
    const plain = Object.entries(m02.samples).find(([, s]) => !s.flagged && s.meta.predict === 'output')!;
    await render({ ...both, sample: plain[0] });
    expect(labels()).toEqual(['What exactly does it print?']);
    type(0, plain[1].answer.stdout);
    submit();
    expect(verdict()).toContain('Correct.');
  });
});
