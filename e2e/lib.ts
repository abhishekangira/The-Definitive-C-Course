// Helpers for the click-through: load generated answers from disk and complete each interaction
// type the way a learner would, using only verified data (samples, traces, tests, reference solutions).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { ModuleMeta, SampleResult, SamplesFile, SessionsFile, TraceFile } from '../src/content-model/types';
import { transcriptTabs } from '../src/components/transcript-tabs';
import { firstUserFrame, STAGE_LABEL, type Stage } from '../src/interactions/report-questions';
import { callStack, sessionOrder, spSteps } from '../src/interactions/quiz-answers';
import { nativeFor, normOutput } from '../src/interactions/platform';
import { findVar } from '../src/visualizers/trace-format';
import { correctAnswer } from '../src/interactions/memory-answers';
import { binary, floatDrillBits, floatText, hex, parseNumber, toBits, type Width } from '../src/visualizers/numbers';
import { plannedTests } from '../src/testing/runner';
import { assertTestsSpec } from '../src/testing/spec';
import { encodeCompletionToken, encodeProgressCode, verifyCode } from '../src/testing/token';

export const ROOT = process.cwd();
const RUN_TIMEOUT = Number(process.env.E2E_RUN_TIMEOUT ?? 180_000);

export interface QuizItemYaml {
  id: string; type: string; code?: string; choices?: string[]; answer?: number; exercise?: string; items?: string[];
  sample?: string; line?: number; session?: string; step?: number; stage?: Stage;
}
export interface ModuleInfo {
  id: string;
  /** The folder that holds content/ and src/generated/: the repo, or a fixture app (e2e/fixtures/sessions). */
  base: string;
  dir: string;
  /** True for a module course.yaml does not release: the app opens it only through `?preview=<id>` (src/content-runtime/release.ts). */
  preview: boolean;
  meta: ModuleMeta;
  samples: SamplesFile;
  /** src/generated/sessions/<id>.json (tools/verify's native sessions), or null when the module has none. */
  sessions: SessionsFile | null;
  lessons: Array<{ stem: string; id: string; title: string }>;
  quiz: (kind: 'retrieval' | 'checkpoint') => QuizItemYaml[];
}

const read = (p: string, base = ROOT) => readFileSync(join(base, p), 'utf8');

interface CourseEntry { id: string; dir: string; available: boolean }
const courseEntries = (base = ROOT): CourseEntry[] => (parse(read('content/course.yaml', base)) as { modules: CourseEntry[] }).modules;

function loadModule(m: CourseEntry, base = ROOT): ModuleInfo {
  const read2 = (p: string) => read(p, base);
  const dir = `content/modules/${m.dir}`;
  const meta = parse(read2(`${dir}/module.yaml`)) as ModuleMeta;
  // A draft (or a fixture app with no samples) has no generated samples until its first sample exists.
  const samplesFile = `src/generated/samples/${m.id}.json`;
  const samples = (m.available && base === ROOT) || existsSync(join(base, samplesFile))
    ? JSON.parse(read2(samplesFile)) as SamplesFile
    : { module: m.id, generatedBy: '', samples: {} } satisfies SamplesFile;
  const sessionsFile = `src/generated/sessions/${m.id}.json`;
  const sessions = existsSync(join(base, sessionsFile)) ? JSON.parse(read2(sessionsFile)) as SessionsFile : null;
  const lessons = meta.lessons.map(stem => {
    const fm = parse(read2(`${dir}/lessons/${stem}.mdx`).split(/^---$/m)[1]) as { id: string; title: string };
    return { stem, id: fm.id, title: fm.title };
  });
  const quiz = (kind: 'retrieval' | 'checkpoint') => {
    const p = `${dir}/quizzes/${kind}.yaml`;
    return existsSync(join(base, p)) ? (parse(read2(p)) as QuizItemYaml[]) : [];
  };
  return { id: m.id, base, dir, preview: !m.available, meta, samples, sessions, lessons, quiz };
}

/** Ids of the modules course.yaml does not release (`available: false`), whether or not they have a folder yet. */
export const unreleasedModuleIds = (): string[] => courseEntries().filter(m => !m.available).map(m => m.id);

/** The released modules (course.yaml `available: true`). */
export function availableModules(): ModuleInfo[] {
  return courseEntries().filter(m => m.available).map(m => loadModule(m));
}

/**
 * The modules the click-through covers: every released module, or with `E2E_MODULE=mNN` just that one. That one may be
 * unreleased (a draft on disk): the spec then opens it through the preview switch, which `ModuleInfo.preview` tells it.
 */
export function clickThroughModules(only: string | undefined = process.env.E2E_MODULE): ModuleInfo[] {
  if (!only) return availableModules();
  const entry = courseEntries().find(m => m.id === only);
  if (!entry || !existsSync(join(ROOT, 'content', 'modules', entry.dir, 'module.yaml'))) throw new Error(`E2E_MODULE=${only} matches no module with a content/modules/<dir>/module.yaml`);
  return [loadModule(entry)];
}

/** A module of a fixture app (a folder with its own content/course.yaml and src/generated/, such as e2e/fixtures/sessions). */
export function fixtureModule(base: string, id: string): ModuleInfo {
  const entry = courseEntries(base).find(m => m.id === id);
  if (!entry) throw new Error(`${base}/content/course.yaml has no module ${id}`);
  return loadModule(entry, base);
}

/** The base URL that opens a draft: the app's own address plus `?preview=<id>`, which relative `goto('#/…')` calls keep. */
export const previewBase = (baseURL: string | undefined, mod: ModuleInfo): string => `${baseURL ?? ''}?preview=${mod.id}`;

/** The course title on the map's h1 (content/course.yaml), so the map is told apart from any other page. */
export function courseTitle(): string {
  return (parse(read('content/course.yaml')) as { title: string }).title;
}

export function trace(id: string): TraceFile {
  return JSON.parse(read(`src/generated/traces/${id}.json`)) as TraceFile;
}

/** Reference solution for an exercise key ("cash", "cash/variants/1") or project ("project/mario-more"). */
export function solutionOf(mod: ModuleInfo, key: string): string {
  if (key.startsWith('project/')) {
    const folder = `${mod.dir}/${key}/solution`;
    const files = readdirSync(join(ROOT, folder));
    return read(`${folder}/${files[0]}`);
  }
  return read(`${mod.dir}/exercises/${key}/solution.c`);
}

export function starterOf(mod: ModuleInfo, key: string): string {
  return read(`${mod.dir}/exercises/${key}/starter.c`);
}

function sample(mod: ModuleInfo, id: string | null): SampleResult {
  const s = id ? mod.samples.samples[id] : undefined;
  if (!s) throw new Error(`no generated sample "${id}" in ${mod.id}`);
  return s;
}

const outcomeKey = (o: string) => (o.startsWith('exit:') ? (o === 'exit:0' ? 'runs' : 'runtime-error') : o);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Replace the text of a CodeMirror editor and check it took the text verbatim. */
export async function setEditor(page: Page, scope: Locator, code: string): Promise<void> {
  const editor = scope.locator('.cm-content[contenteditable="true"]').first();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
  const text = await editor.evaluate(el => Array.from(el.querySelectorAll('.cm-line')).map(l => l.textContent ?? '').join('\n'));
  expect(text.replace(/​/g, '').trimEnd()).toBe(code.trimEnd());
}

/** Waits until a compile/run started from `scope` has finished (exit status, crash, or diagnostics only). */
async function waitForRun(scope: Locator): Promise<void> {
  await expect(scope.getByText(/^(Program exited with status|Program crashed|Stopped)/).or(scope.locator('[data-diagnostics]')).first()).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(scope.getByText('compiling…')).toHaveCount(0, { timeout: RUN_TIMEOUT });
  await expect(scope.getByText('running', { exact: true })).toHaveCount(0, { timeout: RUN_TIMEOUT });
}

async function terminalStdout(scope: Locator): Promise<string> {
  return (await scope.locator('[role=log] [data-kind="out"]').allTextContents()).join('');
}

export async function completePredict(mod: ModuleInfo, box: Locator): Promise<void> {
  const id = await box.getAttribute('data-sample');
  const s = sample(mod, id);
  const kind = s.meta.predict ?? 'output';
  const nativeOnly = s.meta.target === 'native';
  if (kind === 'none') {
    await box.getByRole('button', { name: 'Run', exact: true }).click();
  } else {
    if (kind === 'output') await box.locator('textarea').first().fill(normOutput(s.answer.stdout));
    if (kind === 'choice') {
      const want = normOutput(s.answer.stdout).trim();
      const idx = (s.meta.choices ?? []).findIndex(c => c.trim() === want);
      expect(idx, `${id}: verified output must be one of the choices`).toBeGreaterThanOrEqual(0);
      await box.locator('input[type=radio]').nth(idx).check();
    }
    if (kind === 'outcome') await box.locator(`input[type=radio][value="${outcomeKey(s.answer.outcome)}"]`).check();
    await box.getByRole('button', { name: 'Lock in my prediction' }).click();
    await box.getByRole('button', { name: nativeOnly ? 'Reveal the result' : 'Run', exact: true }).click();
  }
  if (!nativeOnly) {
    await waitForRun(box);
    // The real browser compiler must reproduce the output verified in Node.
    if (!/%p/.test(s.code) && s.results['wasm32-clang22']?.compile.ok) {
      expect(normOutput(await terminalStdout(box)), `${id}: browser output`).toBe(normOutput(s.results['wasm32-clang22'].run?.stdout ?? ''));
    }
  }
  if (kind !== 'none') await expect(box.getByText('Your prediction was right.', { exact: true })).toBeVisible();
  await dismissPerfectLesson(box.page());
  if (s.flagged && s.meta.predict64 && s.meta.predict64 !== 'none') {
    const native = nativeFor(s, undefined);
    await box.locator('textarea').last().fill(normOutput(native.run?.stdout ?? ''));
    await box.getByRole('button', { name: 'Check my 64-bit prediction' }).click();
    await expect(box.getByText('Right for 64-bit too.', { exact: true })).toBeVisible();
    await dismissPerfectLesson(box.page());
  }
}

/** The celebration stays open until closed (Close or Esc), and it is modal, so close it before touching the lesson again. */
export async function dismissPerfectLesson(page: Page, timeout = 500): Promise<void> {
  const overlay = page.getByRole('dialog', { name: 'Perfect lesson!', exact: true });
  const appeared = await overlay.waitFor({ state: 'visible', timeout }).then(() => true, () => false);
  if (appeared) { await page.keyboard.press('Escape'); await expect(overlay).toBeHidden(); }
}

/** Authored multiple choice: answer, read which option the page marks correct, and answer again. */
async function answerAuthoredChoice(box: Locator, submit: string, scope: Locator = box, scored = false): Promise<void> {
  await scope.locator('input[type=radio]').first().check();
  await box.getByRole('button', { name: submit, exact: true }).click();
  // A lesson question is a scored item: a right first answer to the last one opens the perfect-lesson dialog.
  if (scored) { await expect(box.locator('[role="status"]')).toBeVisible(); await dismissPerfectLesson(box.page(), 300); }
  await scope.locator('[data-correct="true"] input[type=radio]').check();
  await box.getByRole('button', { name: /^(Check|Check again)$/ }).click();
  await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
}

export async function completeChoice(box: Locator): Promise<void> {
  await answerAuthoredChoice(box, 'Check', box, true);
}

/** The code of a fence by id: its generated sample, or (in a fixture app with no samples file) the lesson fence itself. */
function fenceCode(mod: ModuleInfo, id: string): string {
  const s = mod.samples.samples[id];
  if (s) return s.code;
  for (const l of mod.lessons) {
    const m = new RegExp('^```c id=' + escapeRe(id) + '(?: [^\\n]*)?\\n([\\s\\S]*?)^```$', 'm').exec(read(`${mod.dir}/lessons/${l.stem}.mdx`, mod.base));
    if (m) return m[1];
  }
  throw new Error(`${mod.id}: no fence with id ${id}`);
}

/**
 * A CompilerError that reads a stored native report: the line is the report's first user frame in the generated
 * sessions file (as the app computes it, so a report that names no line of the session's files fails here), and the fix
 * is the nested fixed fence, checked by the real browser compiler.
 */
async function completeSessionCompilerError(page: Page, mod: ModuleInfo, box: Locator, id: string): Promise<void> {
  const result = mod.sessions?.sessions[id];
  expect(result, `${mod.id}: session ${id} is in src/generated/sessions/${mod.id}.json`).toBeTruthy();
  const step = (await box.getAttribute('data-step'))!;
  const tabs = transcriptTabs(result!, step === 'last' ? 'last' : Number(step)).tabs;
  const frame = firstUserFrame(tabs[0]?.steps ?? [], result!.sources);
  if (await box.locator('label[data-line]').count()) {
    expect(frame, `${id}: the report names a line of the session's files`).toBeTruthy();
    await expect(box.locator('fieldset legend code').first()).toHaveText(frame!.file);
    await box.locator(`label[data-line="${frame!.line}"]`).click();
  }
  // The kind and stage answers are authored: pick any option, Check, then pick the ones it marks right.
  const form = box.locator('form');
  for (const group of await form.locator('fieldset').all()) await group.locator('input[type=radio]').first().check();
  await form.getByRole('button', { name: 'Check', exact: true }).click();
  // The first Check saves the line, kind and stage first answers together (perfect lessons), so the verdict shows now.
  if (await box.locator('label[data-line]').count()) await expect(box.locator('[data-line-right="true"]')).toBeVisible();
  // A right first answer can open the celebration.
  await dismissPerfectLesson(page, 300);
  for (const group of await form.locator('fieldset').all()) await group.locator('[data-correct="true"] input[type=radio]').check();
  await form.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
  // A right first answer to the lesson's last scored item opens the celebration; the fix step needs the page back.
  await dismissPerfectLesson(page, 300);
  const fixButton = box.getByRole('button', { name: 'Compile and check' });
  if (await fixButton.count()) {
    const fixed = await box.getAttribute('data-fixed');
    expect(fixed, `${id}: a CompilerError with a fix nests the fixed version`).toBeTruthy();
    await setEditor(page, box, fenceCode(mod, fixed!));
    await fixButton.click();
    await expect(box.getByText(/^\s*Fixed: it compiles cleanly/)).toBeVisible({ timeout: RUN_TIMEOUT });
    await box.getByRole('button', { name: 'Continue' }).click();
  }
}

export async function completeCompilerError(page: Page, mod: ModuleInfo, box: Locator): Promise<void> {
  const session = await box.getAttribute('data-session');
  if (session) return completeSessionCompilerError(page, mod, box, session);
  const id = await box.getAttribute('data-sample');
  const s = sample(mod, id);
  const first = s.results['wasm32-clang22']?.compile.diagnostics.find(d => d.severity !== 'note');
  expect(first, `${id}: needs a browser diagnostic`).toBeTruthy();
  await box.locator(`label[data-line="${first!.line}"]`).click();
  // The questions are scored on their first answer now, so the first Check can open the perfect-lesson dialog.
  await answerAuthoredChoice(box, 'Check', box.locator('form'), true);
  // The line verdict is shown (and its first answer saved) with the kind on that first Check, never on selection.
  await expect(box.getByText('Yes: the file:line:col prefix says so.', { exact: true })).toBeVisible();
  const fixButton = box.getByRole('button', { name: 'Compile and check' });
  if (await fixButton.count()) {
    const fixed = sample(mod, `${id}-fixed`);
    await setEditor(page, box, fixed.code);
    await fixButton.click();
    await expect(box.getByText(/^\s*Fixed: it compiles cleanly/)).toBeVisible({ timeout: RUN_TIMEOUT });
    await box.getByRole('button', { name: 'Continue' }).click();
  }
}

export async function completeMemoryDiagram(box: Locator): Promise<void> {
  const id = (await box.getAttribute('data-sample'))!;
  const step = trace(id).steps[Number(await box.getAttribute('data-step'))];
  for (const input of await box.locator('input[aria-label*=": value of "]').all()) {
    const [func, name] = (await input.getAttribute('aria-label'))!.split(': value of ');
    const hit = findVar(step, `${func}.${name}`);
    expect(hit, `${id}: ${func}.${name} in the trace`).toBeTruthy();
    await input.fill(correctAnswer(hit!.v));
  }
  for (const select of await box.locator('select[aria-label$=" points to"]').all()) {
    const [func, rest] = (await select.getAttribute('aria-label'))!.split(': ');
    const hit = findVar(step, `${func}.${rest.replace(/ points to$/, '')}`);
    await select.selectOption(correctAnswer(hit!.v));
  }
  await box.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(box.getByText('All correct.', { exact: true })).toBeVisible();
}

export async function completeStepper(box: Locator): Promise<void> {
  const id = (await box.getAttribute('data-sample'))!;
  const steps = trace(id).steps;
  const stepButton = box.getByRole('button', { name: 'Step', exact: true });
  for (let guard = 0; guard < steps.length + 5; guard++) {
    if (await box.getByText('which line runs next?').isVisible()) {
      const counter = (await box.getByText(/^Step \d+ of \d+/).textContent())!;
      const current = Number(/^Step (\d+)/.exec(counter)![1]); // 1-based, so steps[current] is the next step
      await box.getByRole('button', { name: new RegExp(`^Line ${steps[current].line}:`) }).click();
      await expect(box.getByText(/^\s*Right\./)).toBeVisible();
    }
    if (await stepButton.isDisabled()) break;
    await stepButton.click();
  }
  await expect(box.getByText(new RegExp(`^Step ${steps.length} of ${steps.length}`))).toBeVisible();
}

export async function completeNumberDrill(box: Locator): Promise<void> {
  const width = Number(await box.getAttribute('data-width')) as Width;
  const to = await box.getAttribute('data-to');
  const raw = (await box.getAttribute('data-value'))!;
  if ((await box.getAttribute('data-kind')) === 'float') {
    // A float drill: the value is "0x..." text to decode, or a number to encode (same helpers as the app).
    const fbits = floatDrillBits(raw.startsWith('0x') ? raw : Number(raw));
    await box.locator('input').first().fill(to === 'hex' ? hex(fbits, 32) : floatText(fbits, 32));
    await box.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
    return;
  }
  const bits = toBits(parseNumber(raw)!, width);
  const answer = to === 'bin' ? binary(bits, width) : to === 'hex' ? hex(bits, width) : bits.toString();
  await box.locator('input').first().fill(answer);
  await box.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
}

export async function completeExercise(page: Page, mod: ModuleInfo, box: Locator, opts: { viewHint?: boolean } = {}): Promise<void> {
  const key = (await box.getAttribute('data-exercise'))!;
  // A project done on the learner's machine (module 3 on) has no editor: its codes are pasted, as in an LT.
  if (await box.getAttribute('data-interaction') === 'lt') return completeLocalTask(page, mod, box);
  if (opts.viewHint) {
    await box.getByRole('button', { name: 'Stuck? Show a hint' }).click();
    await expect(box.getByText('Hint 1 · Nudge')).toBeVisible();
  }
  await setEditor(page, box, solutionOf(mod, key));
  if (await box.getByLabel('Command-line arguments', { exact: true }).count()) {
    await box.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(box.getByText('Program exited with status 0.', { exact: true })).toBeVisible({ timeout: RUN_TIMEOUT });
  }
  await box.getByRole('button', { name: 'Check my code' }).click();
  await expect(box.getByText(/^(\d+) of \1 checks passed\.$/)).toBeVisible({ timeout: RUN_TIMEOUT });
}

export async function completeParsons(mod: ModuleInfo, box: Locator): Promise<void> {
  const key = (await box.getAttribute('data-exercise'))!;
  for (const line of solutionOf(mod, key).split('\n').filter(l => l.trim() !== '')) {
    await box.getByRole('button', { name: `Add line: ${line.trim()}`, exact: true }).first().click();
  }
  await box.getByRole('button', { name: 'Compile and test my program' }).click();
  await expect(box.getByText(/^(\d+) of \1 checks passed\.$/)).toBeVisible({ timeout: RUN_TIMEOUT });
}

/** The checks check.mjs plans for an LT exercise or project (one character per check in a progress code). */
function ltCheckCount(mod: ModuleInfo, id: string): number {
  const [parent, , variant] = id.split('/');
  const rel = parent === 'project' ? `${mod.dir}/${id}/check.json`
    : variant ? `${mod.dir}/exercises/${parent}/variants/${variant}/tests.json` : `${mod.dir}/exercises/${parent}/tests.json`;
  return plannedTests(assertTestsSpec(JSON.parse(read(rel, mod.base)))).length;
}

/**
 * An LT card, done the way the learner's `make test` would report it, with codes made by the app's own token module and the
 * learner seed the page stored (the preview's own document while a draft is previewed). First a completion token made with
 * another seed, which must be rejected: that is what fails when LocalTask stops verifying. Then two progress codes for two
 * different sources (the solution gate counts distinct `src` hashes), then the completion token.
 */
export async function completeLocalTask(page: Page, mod: ModuleInfo, box: Locator): Promise<void> {
  const id = (await box.getAttribute('data-exercise'))!;
  const seed = (await progressJson(page, mod.preview)).seed as string;
  expect(seed, 'the page stored a learner seed').toMatch(/^[0-9a-f]{16}$/);
  const input = box.getByRole('textbox', { name: /^(Variant code|Code) printed by check\.mjs for / });
  const submit = box.getByRole('button', { name: /^Submit (variant )?code for / });
  const status = box.locator(':scope > [role=status]');
  const paste = async (code: string) => { await input.fill(code); await submit.click(); };

  const other = seed.replace(/^./, c => (c === '0' ? '1' : '0'));
  const forged = await encodeCompletionToken({ exercise: id }, other);
  const rejected = await verifyCode(forged, seed, { exercise: id });
  expect(rejected.ok, 'a token made with another seed fails verifyCode').toBe(false);
  await paste(forged);
  await expect(status).toHaveText(rejected.ok ? '' : rejected.message);
  await expect(box.getByText('Done', { exact: true })).toHaveCount(0);

  // A checkpoint's LT is assessed: no hints and no solution, so the completion token is all there is to paste.
  if (await box.locator('xpath=ancestor::*[@data-quiz-item]').count()) {
    await expect(box.getByRole('button', { name: 'Stuck? Show a hint' })).toHaveCount(0);
    await paste(await encodeCompletionToken({ exercise: id }, seed));
    await expect(status).toHaveText('Completion token accepted: all checks passed on your machine.');
    await expect(box.getByRole('button', { name: 'Skip (counts as wrong)' })).toBeDisabled();
    return;
  }

  // The solution gate also wants all three hints (a variant has two and never a solution).
  // A project shows its three hints too, but no reference solution.
  const variant = id.includes('/variants/');
  const project = id.startsWith('project/');
  await box.getByRole('button', { name: 'Stuck? Show a hint' }).click();
  await box.getByRole('button', { name: 'Show hint 2 (concept)' }).click();
  if (!variant) await box.getByRole('button', { name: 'Show hint 3 (partial code)' }).click();
  const total = ltCheckCount(mod, id);
  const bits = '1'.padEnd(total, '0');
  for (const [run, src] of [[1, 'aaaaaaaa'], [2, 'bbbbbbbb']] as const) {
    await paste(await encodeProgressCode({ exercise: id, bits, run, src }, seed));
    // One source is not enough; the second, different one unlocks the solution.
    const next = run === 2 && !variant && !project ? 'The reference solution is now available.' : 'Keep going and paste the final token.';
    await expect(status).toHaveText(`Progress code accepted (1 of ${total} checks passing). ${next}`);
  }
  await paste(await encodeCompletionToken({ exercise: id }, seed));
  await expect(status).toHaveText('Completion token accepted: all checks passed on your machine.');
  await expect(box.getByText('Done', { exact: true })).toBeVisible();
}

/** A lesson's <StepPredict>: the same two answers as a quiz sp item, from the trace. */
export async function completeStepPredict(box: Locator): Promise<void> {
  const id = (await box.getAttribute('data-sample'))!;
  await answerSp(box, id, Number(await box.getAttribute('data-line')));
  await box.getByRole('button', { name: 'Submit answer' }).click();
  await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
  await dismissPerfectLesson(box.page(), 300);
}

async function answerSp(box: Locator, sampleId: string, line: number): Promise<void> {
  // The line one gdb `step` later, from the trace (src/interactions/quiz-answers.ts).
  const at = spSteps(trace(sampleId), line);
  expect(at, `${sampleId}: the trace has a step after line ${line}`).not.toBeNull();
  await box.getByRole('button', { name: new RegExp(`^Line ${at!.next.line}: `) }).click();
  // Part 2: the call stack after that step (the trace's next step), out of three.
  await spStackRadio(box, callStack(at!.next)).check();
}

function sessionKey(mod: ModuleInfo, id: string, step: number | undefined): string[] {
  const result = mod.sessions?.sessions[id];
  expect(result, `${mod.id}: session ${id} is in src/generated/sessions/${mod.id}.json`).toBeTruthy();
  const key = sessionOrder(result!, step);
  if ('problem' in key) throw new Error(key.problem);
  return key.order;
}

/** A lesson's <Order>: the stored run is the answer key, as for a quiz order item. */
export async function completeOrder(mod: ModuleInfo, box: Locator): Promise<void> {
  const step = await box.getAttribute('data-step');
  await arrangeOrder(box, sessionKey(mod, (await box.getAttribute('data-session'))!, step === null ? undefined : Number(step)));
  await box.getByRole('button', { name: 'Submit answer' }).click();
  await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
  await dismissPerfectLesson(box.page(), 300);
}

export async function completeInteraction(page: Page, mod: ModuleInfo, box: Locator): Promise<void> {
  const kind = await box.getAttribute('data-interaction');
  await box.scrollIntoViewIfNeeded();
  switch (kind) {
    case 'predict': return completePredict(mod, box);
    case 'choice': return completeChoice(box);
    case 'compiler-error': return completeCompilerError(page, mod, box);
    case 'memory-diagram': return completeMemoryDiagram(box);
    case 'stepper': return completeStepper(box);
    case 'step-predict': return completeStepPredict(box);
    case 'order': return completeOrder(mod, box);
    case 'number-drill': return completeNumberDrill(box);
    case 'ct': case 'fb': return completeExercise(page, mod, box);
    case 'parsons': return completeParsons(mod, box);
    case 'lt': return completeLocalTask(page, mod, box);
    default: throw new Error(`no e2e handler for interaction "${kind}"`);
  }
}

/**
 * Opens a lesson and completes its cards, as a learner must, until one contains `selector`, and returns that card without
 * touching what it asks. Cards before it are completed, so heavy interactions cost the same as in `completeLesson`.
 */
export async function reachCard(page: Page, mod: ModuleInfo, stem: string, selector: string): Promise<Locator> {
  await page.goto(`#/m/${mod.id}/${stem}`);
  for (let i = 0; i < 30; i++) {
    const card = page.locator(`section[data-card="${i}"]`);
    await expect(card, `card ${i + 1} of ${stem} appears`).toBeVisible();
    await expect(card.locator('[data-loading="true"]')).toHaveCount(0);
    if (await card.locator(selector).count()) return card;
    await expect(topLevel(card).first(), `card ${i + 1} of ${stem} has its interaction`).toBeVisible();
    for (const box of await topLevel(card).all()) await completeInteraction(page, mod, box);
  }
  throw new Error(`${stem}: no card contains ${selector}`);
}

/** Interactions that are not nested inside another interaction. */
export const topLevel = (scope: Locator) => scope.locator('[data-interaction]:not([data-interaction] [data-interaction])');

/** Opens every live stage tab and every stored native view tab of each V7 PipelineExplorer in `card`. */
export async function visitPipelineExplorers(card: Locator): Promise<void> {
  for (const explorer of await card.locator('[aria-label="Pipeline explorer"]').all()) {
    await explorer.scrollIntoViewIfNeeded();
    const stageTabs = explorer.locator('[role="tablist"][aria-label="Compilation stage"] [role="tab"]');
    const stageCount = await stageTabs.count();
    for (let i = 0; i < stageCount; i++) {
      const tab = stageTabs.nth(i);
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(explorer.getByText('Running clang…')).toHaveCount(0, { timeout: RUN_TIMEOUT });
      const panel = explorer.locator('[role="tabpanel"]').first();
      await expect(panel.locator('[data-diagnostics], [role="region"]').first()).toBeVisible({ timeout: RUN_TIMEOUT });
    }
    const native = explorer.locator('[data-native]');
    if (await native.count()) {
      const viewTabs = native.locator('[role="tablist"][aria-label="Native view"] [role="tab"]');
      const viewCount = await viewTabs.count();
      for (let i = 0; i < viewCount; i++) {
        const tab = viewTabs.nth(i);
        await tab.click();
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(native.locator('[role="tabpanel"]').first()).toBeVisible();
      }
    }
  }
}

export async function completeLesson(page: Page, mod: ModuleInfo, stem: string): Promise<void> {
  await page.goto(`#/m/${mod.id}/${stem}`);
  const first = page.locator('section[data-card="0"]');
  await expect(first).toBeVisible();
  const total = Number(/of (\d+)$/.exec((await first.getAttribute('aria-label'))!)![1]);
  for (let i = 0; i < total; i++) {
    const card = page.locator(`section[data-card="${i}"]`);
    await expect(card, `card ${i + 1} of ${total} appears`).toBeVisible();
    // `.all()` does not wait: on a slow runner the card's section can be visible before its interaction is in the DOM,
    // the loop then finds no boxes, skips the card and times out waiting for the next one (CI run 38870988443).
    // Every card except the last (non-gated) one ends in an interaction, so wait for it.
    if (i < total - 1) await expect(topLevel(card).first(), `card ${i + 1} of ${total} has its interaction`).toBeVisible();
    // Heavy interactions are lazy chunks: wait for their loading placeholders (data-loading) to go before looking for them.
    await expect(card.locator('[data-loading="true"]'), `card ${i + 1} finished loading`).toHaveCount(0);
    await visitPipelineExplorers(card);
    for (const box of await topLevel(card).all()) await completeInteraction(page, mod, box);
  }
}

export async function answerQuiz(page: Page, mod: ModuleInfo, kind: 'retrieval' | 'checkpoint'): Promise<void> {
  for (const item of mod.quiz(kind)) {
    const box = page.locator(`[data-quiz-item="${item.id}"]`);
    await box.scrollIntoViewIfNeeded();
    const inner = topLevel(box);
    if (await inner.count()) { await completeInteraction(page, mod, inner.first()); continue; }
    const s = item.code ? sample(mod, item.id) : undefined;
    if (item.type === 'predict') {
      await box.locator('textarea').first().fill(normOutput(s!.answer.stdout));
      // A flagged sample with a 64-bit question has a second field, graded against the stored x86-64 Linux run.
      if (s!.flagged && s!.meta.predict64 && s!.meta.predict64 !== 'none') {
        await box.locator('textarea').last().fill(normOutput(nativeFor(s!, undefined).run?.stdout ?? ''));
      }
    } else if (item.type === 'outcome') {
      const label = { 'compile-error': "It doesn't compile", 'runtime-error': 'It compiles, then crashes or stops with an error', runs: 'It runs and exits normally' }[outcomeKey(s!.answer.outcome)]!;
      await box.getByLabel(label).check();
    } else if (item.type === 'choice' || item.type === 'ce') {
      const idx = item.answer ?? (item.choices ?? []).findIndex(c => c.trim() === normOutput(s!.answer.stdout).trim());
      expect(idx, `${item.id}: answer resolves`).toBeGreaterThanOrEqual(0);
      await box.locator('input[type=radio]').nth(idx).check();
      if (item.stage) await box.locator('[data-question="stage"]').getByRole('radio', { name: STAGE_LABEL[item.stage], exact: true }).check();
    } else if (item.type === 'sp') {
      await answerSp(box, item.sample!, item.line!);
    } else if (item.type === 'order') {
      // With a session the stored run's commands are the answer key; without one, the YAML lists the right order.
      await arrangeOrder(box, item.session ? sessionKey(mod, item.session, item.step) : item.items!);
    } else throw new Error(`no e2e handler for quiz item type ${item.type}`);
    await box.getByRole('button', { name: 'Submit answer' }).click();
    await expect(box.getByText('Correct.', { exact: true })).toBeVisible();
  }
}

/** An sp item's stack option showing exactly `frames` ("#0 add, line 4#1 main, line 11" as text). */
export function spStackRadio(box: Locator, frames: Array<{ func: string; line: number }>): Locator {
  const text = frames.map((f, i) => `#${i} ${f.func}, line ${f.line}`).join('');
  return box.locator('[data-question="stack"] label').filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).getByRole('radio');
}

/** Puts an order item's list into `want` with the keyboard: focus a "Move up" button and press Enter. */
export async function arrangeOrder(box: Locator, want: readonly string[]): Promise<void> {
  // The first list is the order list (an <Order> after Submit also shows a transcript).
  const shown = () => box.locator('ol').first().locator(':scope > li > span:first-child').allTextContents();
  for (let i = 0; i < want.length; i++) {
    for (let at = (await shown()).indexOf(want[i]); at > i; at--) {
      await box.getByRole('button', { name: `Move up: ${want[i]}`, exact: true }).focus();
      await box.page().keyboard.press('Enter');
    }
  }
  expect(await shown()).toEqual([...want]);
}

export async function expectAccessible(page: Page, what: string): Promise<void> {
  // A card fades in when it appears; axe measured contrast mid-fade on a slow runner (a false color-contrast failure on the
  // last card of m02 lesson 1). Wait for the finite animations and transitions to end before measuring.
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => undefined))));
  // @axe-core/playwright bundles its own playwright-core types, so the Page types are nominally different.
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')})`), `axe on ${what}`).toEqual([]);
}

/** The same check at phone width, where code boxes and tables overflow and must be reachable by keyboard. */
export async function expectAccessibleOnPhone(page: Page, what: string): Promise<void> {
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page, `${what} at 390px`);
  await page.setViewportSize(desktop);
}

/** The progress document in localStorage. While a draft is previewed the app writes its own document, so ask for that one. */
export async function progressJson(page: Page, preview = false): Promise<Record<string, any>> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), preview ? 'tdcc:v1:progress-preview' : 'tdcc:v1:progress');
}

/**
 * Progress in which every module before `mod` (in course.yaml order) is complete: its retrieval quiz done, its
 * checkpoint passed and its project passed, which is what `isModuleUnlocked` (src/progress/gating.ts) asks for.
 * Module ids and project ids come from the content, never from a hand-kept list. `undefined` for the first module.
 */
export function priorModulesProgress(mod: ModuleInfo): Record<string, unknown> | undefined {
  const order = courseEntries().map(m => m.id);
  const earlier = availableModules().filter(m => order.indexOf(m.id) < order.indexOf(mod.id));
  if (!earlier.length) return undefined;
  return completeProgress(earlier);
}

/** Progress in which every module in `done` is complete (its retrieval quiz done, checkpoint and project passed). */
export function completeProgress(done: ModuleInfo[]): Record<string, unknown> {
  const at = new Date().toISOString();
  const quizzes: Record<string, unknown> = {};
  const projects: Record<string, unknown> = {};
  for (const m of done) {
    quizzes[`${m.id}:retrieval`] = { score: 1, total: 1, passed: true, at, answers: {} };
    quizzes[`${m.id}:checkpoint`] = { score: 1, total: 1, passed: true, at, answers: {} };
    projects[m.meta.project] = { passed: true, at };
  }
  return { version: 1, seed: '00e2e00e2e00e2e0', createdAt: at, settings: {}, cards: {}, lessons: {}, samples: {}, exercises: {}, quizzes, projects, streak: { days: [], longest: 0 } };
}

/**
 * Unlocks `mod` in a fresh browser context by writing the progress document of its predecessors into localStorage before
 * the first page script runs. Does nothing for the first module. The script only writes when no progress exists yet, so
 * the learner's own progress in the test is never overwritten on a reload.
 */
export async function seedPriorModules(context: BrowserContext, mod: ModuleInfo): Promise<void> {
  const doc = priorModulesProgress(mod);
  if (!doc) return;
  await context.addInitScript(([key, json]) => {
    try { if (!localStorage.getItem(key)) localStorage.setItem(key, json); } catch { /* an opaque frame (a blocked embed) has no storage */ }
  }, ['tdcc:v1:progress', JSON.stringify(doc)] as const);
}

/** A problem-set exercise that has variants (the hint, solution and variant test needs one); `hello-world` is skipped. */
export function exerciseWithVariants(mod: ModuleInfo): string {
  const id = mod.meta.problemSet.find(x => x !== 'hello-world' && existsSync(join(ROOT, mod.dir, 'exercises', x, 'variants')));
  if (!id) throw new Error(`${mod.id}: no problem-set exercise has variants`);
  return id;
}

export { escapeRe };

/** Where each line's code text starts (its left edge in CSS px), in a <CodeListing>, line 1 first. */
export async function codeStartXs(listing: Locator): Promise<number[]> {
  return listing.locator(':scope > li code').evaluateAll(els => els.map(e => e.getBoundingClientRect().left));
}
