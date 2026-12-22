// The "put these lines in order" list, shared by the quiz `order` item (QuizRunner) and the lesson's <Order>.
import { Icon, Mark } from '../components/Icon';
import styles from '../app/pages/Pages.module.css';

export function OrderList({ order, accepted, locked, code, onChange }: {
  order: string[];
  /** The right order: after `locked`, each row says whether it is in its place. */
  accepted: readonly string[];
  locked: boolean;
  /** Rows are commands: show them as code. */
  code: boolean;
  onChange: (next: (order: string[]) => string[]) => void;
}) {
  const swap = (i: number, j: number) => onChange(x => { const n = [...x]; [n[j], n[i]] = [n[i], n[j]]; return n; });
  // Keyed by the line, so a moved row keeps its focused button; a move to the end that disables the button hands focus
  // to the other one, so a keyboard user is not dropped to the top of the page.
  return (
    <ol className={styles.orderList}>
      {order.map((o, i) => (
        <li key={o} data-place-right={locked ? String(o === accepted[i]) : undefined}>
          <span>{locked && <><Mark ok={o === accepted[i]} /><span className="visually-hidden">{o === accepted[i] ? 'Right place: ' : 'Wrong place: '}</span></>}{code ? <code>{o}</code> : o}</span>
          <span>
            <button type="button" className="btn btn-sm btn-ghost" disabled={locked || i === 0} aria-label={`Move up: ${o}`} onClick={e => { if (i === 1) (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus(); swap(i, i - 1); }}><Icon name="arrow-up" /></button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={locked || i === order.length - 1} aria-label={`Move down: ${o}`} onClick={e => { if (i === order.length - 2) (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); swap(i, i + 1); }}><Icon name="arrow-down" /></button>
          </span>
        </li>
      ))}
    </ol>
  );
}
