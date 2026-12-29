// V2 Byte Viewer (minimal): the bytes of a value in memory order, hexdump style (offset, hex bytes, ASCII column),
// with a little/big-endian switch; in UTF-8 mode, the bytes of one code point; in text mode, a string in its buffer;
// in array mode, the elements of a 1D or 2D array and their offsets. Neutral: a card never ends with it.
import { useId, useState } from 'react';
import { arrayLayout, asciiColumn, binByte, cLiteral, hexByte, parseCodePoint, textLayout, toBytes, utf8Bytes, type ArrayCell, type Endian, type TextCell } from './bytes';
import { hex, limits, parseNumber, toBits, type Width } from './numbers';
import styles from './ByteViewer.module.css';

export interface ByteViewerProps {
  value?: number | string;
  width?: Width;
  endian?: Endian;
  mode?: 'int' | 'utf8' | 'text' | 'array';
  /** UTF-8 mode: the starting text (its first code point is shown). Text mode: the starting string. */
  text?: string;
  /** Text mode: the buffer's capacity in bytes. Without it the buffer is just big enough for the text and its NUL. */
  size?: number;
  /** Array mode: the elements, in memory order. Write a `long long` beyond 2^53 as a string, or it is rounded. */
  values?: (number | string)[];
  /** Array mode: the element type. These have the same size in the browser and on every 64-bit target. */
  type?: ElementType;
  /** Array mode: draw a two-dimensional array with this many columns. */
  cols?: number;
  /** Hide the input and the width select (a fixed picture, such as the sizes strip). */
  fixed?: boolean;
}

const ELEMENT_WIDTH = { char: 8, short: 16, int: 32, 'long long': 64 } as const;
type ElementType = keyof typeof ELEMENT_WIDTH;

export function ByteViewer({ mode = 'int', ...p }: ByteViewerProps) {
  if (mode === 'text') return <TextBytes text={p.text ?? 'hello'} size={p.size} fixed={p.fixed} />;
  if (mode === 'array') return <ArrayBytes values={p.values ?? []} type={p.type ?? 'int'} cols={p.cols} />;
  return mode === 'utf8' ? <Utf8Bytes text={p.text ?? '€'} fixed={p.fixed} /> : <IntBytes {...p} />;
}

function Dump({ bytes, caption }: { bytes: number[]; caption: string }) {
  return (
    <table className={styles.dump}>
      <caption className="visually-hidden">{caption}</caption>
      <thead><tr><th scope="col">Offset</th><th scope="col">Bytes</th><th scope="col">ASCII</th></tr></thead>
      <tbody>
        {Array.from({ length: Math.ceil(bytes.length / 8) }, (_, row) => {
          const line = bytes.slice(row * 8, row * 8 + 8);
          return (
            <tr key={row}>
              <td><code>{(row * 8).toString(16).padStart(8, '0')}</code></td>
              <td><code data-read="bytes">{line.map(hexByte).join(' ')}</code></td>
              <td><code data-read="ascii">{asciiColumn(line)}</code></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Strip({ bytes, label, at = i => `address +${i}`, name = 'The bytes, lowest address first' }: { bytes: number[]; label: (i: number) => string | undefined; at?: (i: number) => string; name?: string }) {
  return (
    <ol className={styles.strip} aria-label={name}>
      {bytes.map((b, i) => (
        <li key={i} className={styles.cell} data-byte={hexByte(b)}>
          <span className={styles.addr}>{at(i)}</span>
          <span className={styles.hexv}>{hexByte(b)}</span>
          <span className={styles.binv}>{binByte(b)}</span>
          {label(i) && <span className={styles.tag}>{label(i)}</span>}
        </li>
      ))}
    </ol>
  );
}

function IntBytes({ value = 0x12345678, width = 32, endian = 'little', fixed }: ByteViewerProps) {
  const [w, setW] = useState<Width>(width);
  const [order, setOrder] = useState<Endian>(endian);
  const [text, setText] = useState(typeof value === 'string' ? value : String(value));
  const [bits, setBits] = useState<bigint>(toBits(typeof value === 'string' ? (parseNumber(value) ?? 0n) : BigInt(value), width));
  const [note, setNote] = useState('');
  const id = useId();
  const setFromText = (t: string) => {
    setText(t);
    const v = parseNumber(t);
    if (v === null) { setNote('Enter a decimal, 0x… hex or 0b… binary number.'); return; }
    const [lo] = limits(w, true);
    const [, hi] = limits(w, false);
    setNote(v < lo || v > hi ? `Out of range for ${w} bits (${lo} … ${hi}); it wraps to the bits shown.` : '');
    setBits(toBits(v, w));
  };
  const bytes = toBytes(bits, w, order);
  const n = bytes.length;
  const tag = (i: number) => (n === 1 ? undefined : (order === 'little' ? i === 0 : i === n - 1) ? 'least significant' : (order === 'little' ? i === n - 1 : i === 0) ? 'most significant' : undefined);
  return (
    <div className={styles.box} data-view="bytes" aria-label="Byte viewer">
      <div className={styles.head}>
        <span className={styles.title}>Byte viewer</span>
        {!fixed && <label>Width <select value={w} onChange={e => { const nw = Number(e.target.value) as Width; setW(nw); setBits(b => toBits(b, nw)); }}>{[8, 16, 32, 64].map(x => <option key={x} value={x}>{x} bits</option>)}</select></label>}
        <div role="group" aria-label="Byte order" className={styles.switch}>
          {(['little', 'big'] as const).map(o => (
            <button key={o} type="button" className={`btn ${order === o ? 'btn-primary' : ''}`} aria-pressed={order === o} onClick={() => setOrder(o)}>{o === 'little' ? 'Little-endian' : 'Big-endian'}</button>
          ))}
        </div>
      </div>
      {!fixed && (
        <label className={styles.entry} htmlFor={`${id}-v`}>Type a number:
          <input id={`${id}-v`} value={text} onChange={e => setFromText(e.target.value)} spellCheck={false} />
        </label>
      )}
      {note && <p className={styles.note} role="status">{note}</p>}
      <p className={styles.value}>The {w}-bit value <code data-read="value">{hex(bits, w)}</code> is stored as:</p>
      <Strip bytes={bytes} label={tag} />
      <Dump bytes={bytes} caption={`The ${n} bytes of ${hex(bits, w)} in ${order}-endian order`} />
    </div>
  );
}

function Utf8Bytes({ text: initial, fixed }: { text: string; fixed?: boolean }) {
  const [text, setText] = useState(initial);
  const id = useId();
  const cp = parseCodePoint(text);
  const bytes = cp === null ? null : utf8Bytes(cp);
  return (
    <div className={styles.box} data-view="utf8" aria-label="UTF-8 byte viewer">
      <div className={styles.head}><span className={styles.title}>UTF-8 bytes</span></div>
      {!fixed && (
        <label className={styles.entry} htmlFor={`${id}-v`}>Type one character (or a code such as U+20AC):
          <input id={`${id}-v`} value={text} onChange={e => setText(e.target.value)} spellCheck={false} />
        </label>
      )}
      {cp === null || bytes === null ? (
        <p className={styles.note} role="status">{cp === null ? 'Type a character to see its bytes.' : 'That is not a character UTF-8 can encode (surrogates and values above U+10FFFF are not).'}</p>
      ) : (
        <>
          <p className={styles.value}>Code point <code data-read="codepoint">U+{cp.toString(16).toUpperCase().padStart(4, '0')}</code> ({cp}) takes <strong data-read="count">{bytes.length}</strong> {bytes.length === 1 ? 'byte' : 'bytes'}:</p>
          <Strip bytes={bytes} label={i => (bytes.length === 1 ? 'starts with 0: ASCII' : i === 0 ? `starts with ${'1'.repeat(bytes.length)}0: ${bytes.length} bytes` : 'starts with 10: continuation')} />
          <Dump bytes={bytes} caption={`The UTF-8 bytes of U+${cp.toString(16).toUpperCase()}`} />
        </>
      )}
    </div>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? 'byte' : 'bytes'}`;

/** Consecutive cells of one multi-byte character, so they can be drawn as one group. */
function groupCells(cells: TextCell[]): TextCell[][] {
  const groups: TextCell[][] = [];
  for (const c of cells) {
    if (c.group && !c.group.first) groups.at(-1)!.push(c);
    else groups.push([c]);
  }
  return groups;
}

function TextByte({ cell }: { cell: TextCell }) {
  const { index, byte, kind, char, group } = cell;
  const what = kind === 'nul' ? 'the NUL terminator, \\0' : kind === 'unused' ? 'unused' : group ? `part of ${group.char}` : char === ' ' ? 'a space' : char ? `character ${char}` : 'not printable';
  return (
    <div className={`${styles.cell} ${styles.textCell} ${kind === 'nul' ? styles.nul : kind === 'unused' ? styles.unused : ''}`} data-cell={index} data-kind={kind}>
      <span className="visually-hidden">Index {index}, byte {hexByte(byte)}, {what}</span>
      <span className={styles.addr} aria-hidden="true">[{index}]</span>
      <span className={styles.hexv} aria-hidden="true">{hexByte(byte)}</span>
      <span className={styles.char} aria-hidden="true">{kind === 'unused' ? 'unused' : char === ' ' ? 'space' : char || '\u00a0'}</span>
    </div>
  );
}

function TextBytes({ text: initial, size, fixed }: { text: string; size?: number; fixed?: boolean }) {
  const [text, setText] = useState(initial);
  const id = useId();
  const layout = textLayout(text, size);
  return (
    <div className={styles.box} data-view="text" aria-label="String byte viewer">
      <div className={styles.head}><span className={styles.title}>String bytes</span></div>
      {!fixed && (
        <label className={styles.entry} htmlFor={`${id}-v`}>Type some text:
          <input id={`${id}-v`} value={text} maxLength={64} onChange={e => setText(e.target.value)} spellCheck={false} />
        </label>
      )}
      <p className={styles.value}>
        Length <strong data-read="length">{layout.length}</strong> (the bytes before the first <code>\0</code>). Buffer size <strong data-read="size">{layout.size}</strong> {layout.size === 1 ? 'byte' : 'bytes'}.
      </p>
      {!layout.fits ? (
        <p className={styles.note} role="status">This text needs {plural(layout.needed)} with its <code>\0</code>, but the buffer has {plural(layout.size)}. It does not fit.</p>
      ) : (
        <>
          <div className={styles.scroll} tabIndex={0} role="region" aria-label="The bytes of the buffer">
            <ol className={styles.line}>
              {groupCells(layout.cells).map(cells => {
                const { index, group } = cells[0];
                return (
                  <li key={index}>
                    {group ? (
                      <div className={styles.group} role="group" aria-label={`${group.char}, ${plural(group.bytes)}`}>
                        <span className={styles.groupName} aria-hidden="true">{group.char}, {plural(group.bytes)}</span>
                        <div className={styles.line}>{cells.map(c => <TextByte key={c.index} cell={c} />)}</div>
                      </div>
                    ) : <TextByte cell={cells[0]} />}
                  </li>
                );
              })}
            </ol>
          </div>
          {layout.size > layout.needed && <p className={styles.caption}>The bytes after the closing <code>\0</code> are unused and hold <code>00</code>: <code>char s[{layout.size}] = {cLiteral(text)};</code> fills every byte the text does not need with zero.</p>}
        </>
      )}
    </div>
  );
}

const place = (c: ArrayCell) => (c.row === undefined ? `[${c.index}]` : `[${c.row}][${c.col}]`);

function wholeNumber(v: number | string): bigint {
  const n = typeof v === 'string' ? parseNumber(v) : BigInt(v);
  if (n === null) throw new Error(`ByteViewer: "${v}" is not a whole number`);
  return n;
}

/** Scrolls element `index` into sight inside each of its own boxes (both views), without moving the page. */
function reveal(root: Element, index: number) {
  for (const el of root.querySelectorAll(`[data-cell="${index}"]`)) {
    const box = el.closest('[role="region"]')!;
    const outer = box.getBoundingClientRect();
    const inner = el.getBoundingClientRect();
    if (inner.left < outer.left) box.scrollLeft -= outer.left - inner.left + 4;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right + 4;
  }
}

function ArrayBytes({ values, type, cols }: { values: (number | string)[]; type: ElementType; cols?: number }) {
  const width = ELEMENT_WIDTH[type];
  const elementSize = width / 8;
  const cells = arrayLayout(values.length, elementSize, cols);
  const [selected, setSelected] = useState(0);
  const cell: ArrayCell | undefined = cells[selected];
  const bits = values.map(v => toBits(wholeNumber(v), width));
  const shown = bits.map(b => String(BigInt.asIntN(width, b)));
  const element = (c: ArrayCell, name: string) => (
    <button type="button" className={`${styles.cell} ${styles.element}`} data-cell={c.index} aria-pressed={c.index === selected}
      aria-label={`Element ${name}, offset ${c.offset}, value ${shown[c.index]}`}
      onClick={e => { setSelected(c.index); reveal(e.currentTarget.closest('[data-view="array"]')!, c.index); }}>
      <span className={styles.addr}>{name}</span>
      <span className={styles.hexv}>{shown[c.index]}</span>
      <span className={`${styles.addr} ${styles.offset}`}>offset {c.offset}</span>
    </button>
  );
  const rows = cols ? Array.from({ length: Math.ceil(cells.length / cols) }, (_, r) => cells.slice(r * cols, (r + 1) * cols)) : [];
  return (
    <div className={styles.box} data-view="array" aria-label="Array byte viewer">
      <div className={styles.head}><span className={styles.title}>Array bytes: {type}, {plural(elementSize)} each</span></div>
      <div className={styles.views}>
        {cols && (
          <figure className={styles.figure} data-layout="rows">
            <figcaption>As rows and columns</figcaption>
            <div className={styles.scroll} tabIndex={0} role="region" aria-label="The array as rows and columns">
              <div className={styles.rows}>
                {rows.map((row, r) => <div key={r} className={styles.line}>{row.map(c => <div key={c.index}>{element(c, place(c))}</div>)}</div>)}
              </div>
            </div>
          </figure>
        )}
        <figure className={styles.figure} data-layout="memory">
          <figcaption>In memory order</figcaption>
          <div className={styles.scroll} tabIndex={0} role="region" aria-label="The array in memory order">
            <ol className={styles.line}>
              {cells.map(c => (
                <li key={c.index} className={styles.slot}>
                  {cols && <span className={styles.addr}>{c.col === 0 ? `row ${c.row}` : '\u00a0'}</span>}
                  {element(c, `[${c.index}]`)}
                </li>
              ))}
            </ol>
          </div>
        </figure>
      </div>
      {cell && (
        <>
          <p className={styles.value}>
            Element <code>{place(cell)}</code> starts at offset <strong data-read="offset">{cell.offset}</strong> ({cell.index} × {plural(elementSize)}). Its bytes, little-endian:
          </p>
          <Strip bytes={toBytes(bits[cell.index], width, 'little')} label={() => undefined} at={i => `offset ${cell.offset + i}`} name={`The bytes of element ${place(cell)}, in memory order`} />
        </>
      )}
    </div>
  );
}
