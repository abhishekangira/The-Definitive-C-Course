// MD: fill in a memory diagram at one moment of a program (stack frames, values, pointer arrows).
// The answers come from the gdb trace of the sample (x86-64 Linux), so they are real.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TraceFile, TraceValue, TraceVar } from '../content-model/types';
import { traceFor } from '../content-runtime/course';
import { CodeListing } from '../components/CodeListing';
import { useCardDone } from '../lesson/LessonContext';
import { nestedSample } from './nested';
import { formatValue, findVar, splitCell } from '../visualizers/trace-format';
import { correctAnswer, digitNote, matches, pickStep } from './memory-answers';
import { Mark } from '../components/Icon';
import styles from './Interaction.module.css';
import ms from './MemoryDiagram.module.css';

export function MemoryDiagram({ sample, children, line, occurrence, step: stepIndex, ask, prompt, onResult }: {
  sample?: string;
  children?: ReactNode;
  /** Diagram the moment this line is about to run (first occurrence unless `occurrence` is given). */
  line?: number;
  occurrence?: number;
  step?: number;
  /** Cells to fill, as "function.variable" (innermost frame of that function) or "variable". */
  ask: string[];
  prompt?: string;
  /** Quiz mode: reports whether the first check was fully correct. */
  onResult?: (correct: boolean) => void;
}) {
  const nested = nestedSample(children);
  const id = nested?.id ?? sample ?? '';
  const [trace, setTrace] = useState<TraceFile | null | undefined>(undefined);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(0);
  const markDone = useCardDone();
  useEffect(() => { void traceFor(id).then(setTrace); }, [id]);

  const step = useMemo(() => (trace ? pickStep(trace, line, occurrence, stepIndex) : undefined), [trace, line, occurrence, stepIndex]);
  const targets = useMemo(() => {
    if (!step) return [];
    const names = new Set<string>(['NULL']);
    step.stack.forEach(f => f.vars.forEach(v => names.add(v.name)));
    step.globals.forEach(v => names.add(v.name));
    step.heap.forEach(h => names.add(`heap #${h.id}`));
    return [...names];
  }, [step]);

  if (trace === undefined) return <div className={styles.box}>Loading…</div>;
  if (!trace || !step) return <p className={styles.warn} role="alert">No trace for <code>{id}</code> at that line yet (run <code>npm run trace</code>).</p>;

  const cells = ask.map(path => ({ path, hit: findVar(step, path) }));
  const allRight = cells.every(c => c.hit && matches(c.hit.v, answers[c.path] ?? ''));
  const reveal = checked >= 2 && !allRight;
  const notes = checked > 0 ? [...new Set(cells.flatMap(c => (c.hit && digitNote(c.hit.v, answers[c.path] ?? '')) || []))] : [];

  // The input (or "points to" choice) of one asked cell, with its verdict once checked.
  const field = (path: string, func: string, v: TraceVar) => (
    <span className={ms.input}>
      {v.value.t === 'ptr' ? (
        <select aria-label={`${func}: ${v.name} points to`} value={answers[path] ?? ''} onChange={e => setAnswers(a => ({ ...a, [path]: e.target.value }))}>
          <option value="">points to…</option>
          {targets.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      ) : (
        <input aria-label={`${func}: value of ${v.name}`} value={answers[path] ?? ''} onChange={e => setAnswers(a => ({ ...a, [path]: e.target.value }))} size={v.name.endsWith(']') ? 3 : 8} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      )}
      {checked > 0 && <span role="img" aria-label={matches(v, answers[path] ?? '') ? 'correct' : 'incorrect'}> <Mark ok={matches(v, answers[path] ?? '')} /></span>}
      {reveal && !matches(v, answers[path] ?? '') && <span className={ms.reveal}> answer: {correctAnswer(v)}</span>}
    </span>
  );

  // An array with an asked element: rows of cells with the index above each, one row per first index.
  const elements = (value: TraceValue, name: string, func: string, v: TraceVar, asked: Map<string, string>): ReactNode => {
    if (value.t !== 'array') return null;
    if (value.elems[0]?.t === 'array') return value.elems.map((row, i) => <div key={i}>{elements(row, `${name}[${i}]`, func, v, asked)}</div>);
    return (
      <div className={ms.row} data-row="">
        {value.elems.map((elem, i) => {
          const cell = `${name}[${i}]`;
          const path = asked.get(cell);
          return (
            <div key={i} className={ms.element}>
              <code className={ms.index}>{cell.slice(v.name.length)}</code>
              {path ? field(path, func, { ...v, name: cell, value: elem }) : <code className={ms.value}>{formatValue(elem)}</code>}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className={styles.box} data-interaction="memory-diagram" data-sample={id} data-step={trace.steps.indexOf(step)}>
      <div className={styles.kicker}>Fill in the memory diagram</div>
      <p className={styles.prompt}>{prompt ?? <>Line <strong>{step.line}</strong> is about to run. Fill in the missing cells.</>}</p>
      <div className={ms.layout}>
        <CodeListing code={trace.source} current={step.line} label="Program" />
        <div className={ms.stack} aria-label="Stack (newest frame on top)">
          {[...step.stack].map((f, idx) => ({ f, idx })).reverse().map(({ f, idx }) => (
            <div key={idx} className={ms.frame}>
              <div className={ms.frameName}>{f.func}()</div>
              {f.vars.map(v => {
                const here = cells.filter(c => c.hit && c.hit.frameIndex === idx && splitCell(c.hit.v.name)?.name === v.name);
                const whole = here.find(c => c.hit!.v.name === v.name)?.path;
                // Asked elements, keyed by their canonical name (`a[02]` in `ask` is the cell `a[2]`).
                const asked = new Map(here.map(c => { const s = splitCell(c.hit!.v.name)!; return [s.name + s.index.map(i => `[${i}]`).join(''), c.path]; }));
                return (
                  <div key={v.name} className={ms.cell}>
                    <code className={ms.name}>{v.type} {v.name}</code>
                    {whole ? field(whole, f.func, v)
                      : asked.size ? <div className={ms.array}>{elements(v.value, v.name, f.func, v, asked)}</div>
                      : <code className={ms.value}>{v.declared === false ? '(not yet set)' : formatValue(v.value)}</code>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.actions}>
        <button type="button" className="btn btn-primary" onClick={() => { if (checked === 0) onResult?.(allRight); setChecked(c => c + 1); markDone(); }}>Check</button>
        {checked > 0 && <span className={allRight ? styles.goodText : styles.badText} role="status">{allRight ? <><Mark ok /> All correct.</> : reveal ? 'Here are the answers. Compare them with yours.' : 'Some cells are wrong. Look again and check once more.'}</span>}
      </div>
      {notes.map(n => <p key={n} className={styles.badText} data-digit-note="">{n}</p>)}
      <p className={styles.muted}>Values recorded by running the program on x86-64 Linux.</p>
    </div>
  );
}
