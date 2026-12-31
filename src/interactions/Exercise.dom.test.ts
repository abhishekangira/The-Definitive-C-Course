// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ExerciseMeta, TestsSpec } from '../content-model/types';
import type { ExerciseEntry } from '../content-runtime/release';
import { emptyProgress, replaceProgress } from '../progress/store';
import type { RunRequest, RunSummary, useCRun } from '../runtime/useCRun';
import { Exercise } from './Exercise';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = vi.hoisted(() => ({
  exercises: {} as Record<string, ExerciseEntry>,
  files: {} as Record<string, string>,
  run: vi.fn(async (_request: RunRequest): Promise<RunSummary> => ({
    compile: { ok: true, diagnostics: [], raw: '', ms: 0 }, stdout: '', stderr: '',
  })),
}));

vi.mock('../content-runtime/course', () => ({
  exercises: fixture.exercises,
  folderFiles: async () => fixture.files,
  isSupportFile: () => false,
  starterOf: (files: Record<string, string>) => files['starter.c'],
}));
vi.mock('../lesson/LessonContext', () => ({ useCardDone: () => () => {} }));
vi.mock('../components/CodeEditor', () => ({ CodeEditor: () => null }));
vi.mock('../components/Terminal', () => ({ Terminal: () => null }));
vi.mock('../tutor/TutorPanel', () => ({ ExerciseTutor: () => null }));
vi.mock('./exec-browser', () => ({ browserExec: undefined }));
vi.mock('../runtime/useCRun', () => ({
  useCRun: () => ({
    run: fixture.run, phase: 'idle', diagnostics: [], rawDiagnostics: '', segments: [], result: null,
    stop: () => {}, sendInput: () => {}, sendEOF: () => {}, reset: () => {},
  } satisfies ReturnType<typeof useCRun>),
}));

const id = 'echo';
const starter = 'int main(void) { return 0; }';
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  fixture.run.mockClear();
  replaceProgress(emptyProgress());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function show(options: Partial<ExerciseMeta> = {}, guardrail?: boolean) {
  fixture.exercises[id] = {
    id, moduleId: 'test', folder: `exercises/${id}`,
    meta: { id, kind: 'ct', title: 'Echo arguments', prompt: 'Print the arguments.', runsIn: 'browser', hints: ['one', 'two', 'three'], variants: [], ...options },
  };
  const spec: TestsSpec = { version: 1, sources: ['echo.c'], tests: [], guardrail };
  fixture.files = { 'starter.c': starter, 'tests.json': JSON.stringify(spec) };
  await act(async () => root.render(createElement(Exercise, { id })));
}

function run() {
  const button = [...host.querySelectorAll('button')].find(button => button.textContent === 'Run')!;
  return act(async () => { button.click(); });
}

it('shows the arguments with their label and help, and sends the current words and guardrail on Run', async () => {
  await show({ sampleArgs: ['3', 'hi'] }, true);
  const field = host.querySelector('input')!;
  expect(field.labels?.[0].textContent).toBe('Command-line arguments');
  expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toContain('quote marks are not interpreted');
  expect(field.value).toBe('3 hi');
  expect(host.textContent).toContain('./echo 3 hi');
  await run();
  expect(fixture.run).toHaveBeenLastCalledWith({
    files: { 'echo.c': starter }, sources: ['echo.c'], stdin: undefined, args: ['3', 'hi'], guardrail: true,
  });

  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, ' 4   bye ');
  await act(async () => { field.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(host.textContent).toContain('./echo 4 bye');
  await run();
  expect(fixture.run).toHaveBeenLastCalledWith(expect.objectContaining({ args: ['4', 'bye'], guardrail: true }));
});

it('shows an empty field when sampleArgs is an empty list', async () => {
  await show({ sampleArgs: [] });
  expect(host.querySelector('input')?.value).toBe('');
  expect(host.textContent).toContain('./echo');
  await run();
  expect(fixture.run).toHaveBeenLastCalledWith(expect.objectContaining({ args: [] }));
});

it('omits the arguments field when sampleArgs is absent and still uses the guardrail', async () => {
  await show({}, true);
  expect(host.querySelector('input')).toBeNull();
  await run();
  expect(fixture.run).toHaveBeenLastCalledWith(expect.objectContaining({ args: undefined, guardrail: true }));
});
