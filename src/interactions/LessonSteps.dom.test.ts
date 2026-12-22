// @vitest-environment jsdom
// <StepPredict> and <Order> mounted for real in a lesson (progress store, card context, perfect-lesson stats), on
// generated data only: tools/trace's add-frames trace and tools/verify's stored m97 sessions.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lessonAnswerIds } from '../../tools/mdx/remark-course';
import type { SessionsFile, TraceFile } from '../content-model/types';
import { Card, LessonProvider } from '../lesson/LessonContext';
import { lessonPredictionStats, lessonQuiz } from '../progress/perfect';
import { emptyProgress, getProgress, replaceProgress } from '../progress/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8');
const m97 = JSON.parse(read('tools/verify/fixtures/generated/sessions/m97.json')) as SessionsFile;
const trace = JSON.parse(read('src/generated/traces/add-frames.json')) as TraceFile;
vi.mock('../content-runtime/course', () => ({ traceFor: async (id: string) => (id === 'add-frames' ? trace : null) }));
const { StepPredict } = await import('./StepPredict');
const { Order } = await import('./Order');

const LINE = trace.source.split('\n').findIndex(l => l.includes('int result = add(x, y);')) + 1;
const iNow = trace.steps.findIndex(s => s.line === LINE);
const NEXT_LINE = trace.steps[iNow + 1].line;
const bt = (i: number) => [...trace.steps[i].stack].reverse().map((f, k) => `#${k} ${f.func}, line ${f.line}`).join('');
const GDB = ['break w.c:6', 'run < in.txt', 'print n', 'next', 'print total', 'bt', 'delete', 'continue'];
const MAKE = m97.sessions.make.runs['linux-gcc']!.map(s => s.cmd);

/** The test lesson: the ids come from its MDX the way the `?frontmatter` loader reads them. */
const MDX = `<StepPredict sample="add-frames" line={${LINE}} />\n\n<Order session="gdb" step={2} items={["a","b"]} />\n`;
const [SP, ORDER] = lessonAnswerIds(MDX);
const stats = () => lessonPredictionStats(null, 'stem', getProgress(), lessonQuiz({ id: 'l', answers: [SP, ORDER] }));

let host: HTMLDivElement;
let root: Root;
const shown = vi.fn();
beforeEach(() => { replaceProgress(emptyProgress()); shown.mockClear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const render = async (...children: React.ReactNode[]) => {
  const card = createElement(Card, { index: 0, gated: true, total: 1, children });
  await act(async () => root.render(createElement(LessonProvider, { lessonId: 'l', moduleId: 'm97', samples: null, sessions: m97, onPredictionShown: shown, children: card })));
};
const sp = () => createElement(StepPredict, { key: 'sp', sample: 'add-frames', line: LINE, aid: SP });
const order = (step?: number) => createElement(Order, { key: 'o', session: step ? 'gdb' : 'make', step, items: step ? GDB : MAKE, aid: ORDER });
const box = (kind: 'step-predict' | 'order') => host.querySelector(`[data-interaction="${kind}"]`)!;
const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click(); });
const button = (scope: Element, name: string) => [...scope.querySelectorAll('button')].find(b => b.textContent === name);
const verdict = (scope: Element) => scope.querySelector('[role="status"] strong')?.textContent?.trim();
const answerSp = (line: number, stack: number) => {
  const b = box('step-predict');
  click(b.querySelector(`ol[aria-label^="Program"] li:nth-child(${line}) button`));
  click([...b.querySelectorAll('[data-question="stack"] label')].find(l => l.textContent!.startsWith(bt(stack)))!.querySelector('input'));
  click(button(b, 'Submit answer'));
};
const shownRows = () => [...box('order').querySelector('ol')!.querySelectorAll(':scope > li > span:first-child code')].map(c => c.textContent!);
const answerOrder = (want: string[]) => {
  for (let i = 0; i < want.length; i++) {
    for (let at = shownRows().indexOf(want[i]); at > i; at--) click(box('order').querySelector(`button[aria-label="Move up: ${want[i]}"]`));
  }
  expect(shownRows()).toEqual(want);
  click(button(box('order'), 'Submit answer'));
};
const swapped = (list: string[]) => [list[1], list[0], ...list.slice(2)];
const card = () => getProgress().cards.l ?? [];

it('the test lesson has two scored ids', () => {
  expect([SP, ORDER]).toEqual([`sp/add-frames/${LINE}`, 'order/gdb/2']);
});

describe('<StepPredict>', () => {
  it('grades a right answer, saves it, finishes the card and reports it', async () => {
    await render(sp());
    expect(box('step-predict').textContent).toContain(`Paused before line ${LINE}`);
    answerSp(NEXT_LINE, iNow + 1);
    expect(verdict(box('step-predict'))).toBe('Correct.');
    expect(getProgress().compilerErrors[`l#${SP}`].correct).toBe(true);
    expect(card()).toEqual([0]);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it('grades a wrong stack as wrong, and a right retry does not change the first answer', async () => {
    await render(sp());
    answerSp(NEXT_LINE, iNow);
    expect(verdict(box('step-predict'))).toBe('Not quite.');
    await act(async () => { button(box('step-predict'), 'Try again')!.click(); });
    answerSp(NEXT_LINE, iNow + 1);
    expect(verdict(box('step-predict'))).toBe('Correct.');
    expect(getProgress().compilerErrors[`l#${SP}`].correct).toBe(false);
    expect(shown).not.toHaveBeenCalled();
  });
});

describe.each([['without step', undefined, MAKE], ['with step', 2, GDB]] as const)('<Order> %s', (_name, step, want) => {
  it('grades the stored order right, saves it and then shows the transcript', async () => {
    await render(order(step));
    expect(box('order').querySelector('[data-transcript]')).toBeNull();
    answerOrder([...want]);
    expect(verdict(box('order'))).toBe('Correct.');
    expect(getProgress().compilerErrors[`l#${ORDER}`].correct).toBe(true);
    const transcript = box('order').querySelector('[data-transcript]')!.textContent!;
    expect(transcript).toContain(step ? 'Breakpoint 1' : want[0]);
    // With `step`, only that step: not the compile command before it, and one exit status.
    expect(transcript.match(/exit status/g)).toHaveLength(step ? 1 : want.length);
    if (step) expect(transcript).not.toContain('-o prog w.c');
    expect(card()).toEqual([0]);
  });

  it('grades a swapped order wrong, and a right retry does not change the first answer', async () => {
    await render(order(step));
    answerOrder(swapped([...want]));
    expect(verdict(box('order'))).toBe('Not quite.');
    click(button(box('order'), 'Try again'));
    answerOrder([...want]);
    expect(verdict(box('order'))).toBe('Correct.');
    expect(getProgress().compilerErrors[`l#${ORDER}`].correct).toBe(false);
  });
});

it('lessons can use both tags: mdxComponents has them', async () => {
  const { mdxComponents } = await vi.importActual<typeof import('../content-runtime/mdx-components')>('../content-runtime/mdx-components');
  expect(mdxComponents).toMatchObject({ StepPredict: expect.any(Function), Order: expect.any(Function) });
});

describe('perfect lessons', () => {
  it('one <Order> and one <StepPredict> right first time is perfect', async () => {
    await render(sp(), order(2));
    answerSp(NEXT_LINE, iNow + 1);
    expect(stats().perfect).toBe(false);
    answerOrder(GDB);
    expect(stats()).toMatchObject({ right: 2, total: 2, predictions: 1, questions: 1, perfect: true });
  });

  it('one wrong first answer makes it not perfect', async () => {
    await render(sp(), order(2));
    answerSp(NEXT_LINE, iNow + 1);
    answerOrder(swapped(GDB));
    expect(stats()).toMatchObject({ right: 1, total: 2, answered: 2, perfect: false });
  });
});
