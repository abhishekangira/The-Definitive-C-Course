// @vitest-environment jsdom
// MemoryDiagram on arrays, mounted for real, with tools/trace's trace of fixtures/md-arrays.c (kept current by
// memory-answers.test.ts). Only the trace loader is replaced.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TraceFile } from '../content-model/types';
import { findVar } from '../visualizers/trace-format';
import { correctAnswer } from './memory-answers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const trace = JSON.parse(readFileSync(path.join(process.cwd(), 'src/interactions/fixtures/md-arrays.trace.json'), 'utf8')) as TraceFile;
vi.mock('../content-runtime/course', () => ({ traceFor: async () => trace }));
const { MemoryDiagram } = await import('./MemoryDiagram');

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const LINE = 5; // inside show(), called from main
const ASK = ['main.a[1]', 'main.a[2]', 'main.word[0]', 'main.word[2]', 'main.word[3]', 'main.g[0][2]', 'main.g[1][0]', 'show.a[1]'];
const render = async (ask = ASK) => { await act(async () => root.render(createElement(MemoryDiagram, { sample: 'md-arrays', line: LINE, ask }))); };

const input = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
function type(el: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  act(() => { el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const check = () => act(() => { [...host.querySelectorAll('button')].find(b => b.textContent === 'Check')!.click(); });
const verdict = () => host.querySelector('[role="status"]')?.textContent;
const markOf = (label: string) => input(label).parentElement!.querySelector('[role="img"]')!.getAttribute('aria-label');
const right: Record<string, string> = {
  'main: value of a[1]': '20', 'main: value of a[2]': '30', 'main: value of word[0]': 'H', 'main: value of word[2]': "'7'",
  'main: value of word[3]': '\\0', 'main: value of g[0][2]': '3', 'main: value of g[1][0]': '4', 'show: value of a[1]': '99',
};
const fill = (over: Record<string, string> = {}) => { for (const [label, v] of Object.entries({ ...right, ...over })) type(input(label), v); };

describe('MemoryDiagram on arrays', () => {
  it('draws rows of cells with the index above each, asking only the asked ones', async () => {
    await render();
    const inputs = [...host.querySelectorAll('input')].map(i => i.getAttribute('aria-label'));
    expect(inputs.sort()).toEqual(Object.keys(right).sort());
    const rowOf = (label: string) => input(label).closest('[data-row]')!;
    expect([...rowOf('main: value of a[1]').children].map(c => c.textContent)).toEqual(['[0]10', '[1]', '[2]']);
    // Two dimensions: one row per first index.
    expect([...rowOf('main: value of g[1][0]').children].map(c => c.textContent)).toEqual(['[1][0]', '[1][1]5', '[1][2]6']);
    expect(rowOf('main: value of g[0][2]')).not.toBe(rowOf('main: value of g[1][0]'));
  });

  it('accepts right answers for int, char and 2 by 3 cells', async () => {
    await render();
    fill();
    check();
    expect(verdict()).toContain('All correct.');
  });

  it('marks a wrong cell and shows the answers after the second wrong check', async () => {
    await render();
    fill({ 'main: value of g[1][0]': '1' });
    check();
    expect(markOf('main: value of g[1][0]')).toBe('incorrect');
    expect(markOf('main: value of g[0][2]')).toBe('correct');
    expect(verdict()).toContain('Some cells are wrong');
    expect(host.textContent).not.toContain('answer:');
    check();
    expect(input('main: value of g[1][0]').parentElement!.textContent).toContain('answer: 4');
    expect(host.textContent!.match(/answer:/g)).toHaveLength(1);
  });

  it('says why a digit typed without quotes is wrong for a digit character', async () => {
    await render();
    fill({ 'main: value of word[2]': '7' });
    expect(host.querySelector('[data-digit-note]')).toBeNull();
    check();
    expect(markOf('main: value of word[2]')).toBe('incorrect');
    expect(host.querySelector('[data-digit-note]')!.textContent).toBe("7 was read as the code 7. For the character, write '7'.");
    type(input('main: value of word[2]'), '55');
    expect(host.querySelector('[data-digit-note]')).toBeNull();
    expect(verdict()).toContain('All correct.');
  });

  it('is completed the way e2e/lib.ts does it: from each input label, findVar and correctAnswer', async () => {
    await render();
    const step = trace.steps.find(s => s.line === LINE)!;
    const inputs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label*=": value of "]')];
    expect(inputs).toHaveLength(ASK.length);
    for (const el of inputs) {
      const [func, name] = el.getAttribute('aria-label')!.split(': value of ');
      const hit = findVar(step, `${func}.${name}`);
      expect(hit, `${func}.${name}`).toBeTruthy();
      type(el, correctAnswer(hit!.v));
    }
    check();
    expect(verdict()).toContain('All correct.');
  });
});
