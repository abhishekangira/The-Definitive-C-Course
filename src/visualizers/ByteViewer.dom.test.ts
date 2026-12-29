// @vitest-environment jsdom
// The text and array modes of the Byte Viewer, mounted for real. The int and utf8 modes are in views.test.ts.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ByteViewer } from './ByteViewer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = (el: Parameters<Root['render']>[0]) => act(() => root.render(el));
const read = (key: string) => host.querySelector(`[data-read="${key}"]`)!.textContent;
const all = (selector: string) => [...host.querySelectorAll(selector)];
function type(value: string) {
  const input = host.querySelector('input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  act(() => { input.dispatchEvent(new Event('input', { bubbles: true })); });
}

describe('ByteViewer mode="text"', () => {
  it('updates the length and size as the text is edited', () => {
    render(createElement(ByteViewer, { mode: 'text', text: 'hi' }));
    expect([read('length'), read('size')]).toEqual(['2', '3']);
    type('é!');
    expect([read('length'), read('size')]).toEqual(['3', '4']);
    expect(all('[data-cell]').map(c => c.getAttribute('data-kind'))).toEqual(['text', 'text', 'text', 'nul']);
    expect(host.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('é, 2 bytes');
  });
  it('shows a message, and no cells, when the text does not fit', () => {
    render(createElement(ByteViewer, { mode: 'text', text: 'cat', size: 5 }));
    expect(all('[data-cell]')).toHaveLength(5);
    expect(host.textContent).toContain('char s[5] = "cat";');
    type('hello');
    expect(host.querySelector('[role="status"]')!.textContent).toContain('needs 6 bytes');
    expect([read('length'), read('size')]).toEqual(['5', '5']);
    expect(all('[data-cell]')).toHaveLength(0);
  });
  it('shows the characters after a NUL inside the text, with a valid C literal', () => {
    render(createElement(ByteViewer, { mode: 'text', text: 'ab\0cd', size: 9 }));
    expect(all('[data-kind="text"]').map(c => c.getAttribute('data-cell'))).toEqual(['0', '1', '3', '4']);
    expect(all('[data-kind="unused"]')).toHaveLength(3);
    expect(host.textContent).toContain('char s[9] = "ab\\000cd";');
    expect(host.textContent).toContain('after the closing \\0');
  });
  it('has no input when fixed', () => {
    render(createElement(ByteViewer, { mode: 'text', text: 'cat', fixed: true }));
    expect(all('input')).toHaveLength(0);
  });
});

describe('ByteViewer mode="array"', () => {
  const pressed = () => all('[aria-pressed="true"]').map(b => [b.closest('[data-layout]')!.getAttribute('data-layout'), b.getAttribute('data-cell')]);
  const select = (selector: string) => act(() => { host.querySelector<HTMLButtonElement>(selector)!.click(); });

  it('marks [1][0] as element 3 in memory order, and shows its bytes', () => {
    render(createElement(ByteViewer, { mode: 'array', values: [1, 2, 3, 258, 5, 6], type: 'int', cols: 3 }));
    select('[data-layout="rows"] [data-cell="3"]');
    expect(host.querySelector('[data-layout="rows"] [data-cell="3"]')!.textContent).toContain('[1][0]');
    expect(pressed()).toEqual([['rows', '3'], ['memory', '3']]);
    expect(read('offset')).toBe('12');
    expect(all('[data-byte]').map(c => c.getAttribute('data-byte'))).toEqual(['02', '01', '00', '00']);
    expect(host.textContent).not.toContain('address');
  });
  it('keeps every digit of a long long written as a string', () => {
    render(createElement(ByteViewer, { mode: 'array', type: 'long long', values: ['9223372036854775807'] }));
    expect(host.querySelector('[data-cell="0"]')!.textContent).toContain('9223372036854775807');
    expect(all('[data-byte]').map(c => c.getAttribute('data-byte'))).toEqual(['FF', 'FF', 'FF', 'FF', 'FF', 'FF', 'FF', '7F']);
  });
  it('draws a one-dimensional array once, with offsets in steps of the element size', () => {
    render(createElement(ByteViewer, { mode: 'array', values: [10, -1], type: 'short' }));
    expect(all('[data-layout]').map(e => e.getAttribute('data-layout'))).toEqual(['memory']);
    select('[data-cell="1"]');
    expect(read('offset')).toBe('2');
    expect(all('[data-byte]').map(c => c.getAttribute('data-byte'))).toEqual(['FF', 'FF']);
  });
});
