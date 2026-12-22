// <Order session step items>: the quiz `order` item with a session, inside a lesson. The stored run is the answer key:
// its commands, or with `step` the -ex/-o commands of that gdb/lldb step. Scored on its first answer.
import { useState } from 'react';
import { Mark } from '../components/Icon';
import { MiniMarkdown } from '../components/MiniMarkdown';
import { TranscriptPane } from '../components/Transcript';
import { useSessions } from '../lesson/LessonContext';
import { seededShuffle } from './hash';
import { OrderList } from './OrderList';
import { sameOrder, sessionOrder } from './quiz-answers';
import { useFirstAnswer } from './useFirstAnswer';
import styles from './Interaction.module.css';

export function Order({ session, step, items, prompt = 'Put the commands in the order the session runs them.', explain, aid }: {
  session: string;
  step?: number | string;
  /** The commands, listed in any order in the file's rendering: they are shuffled. */
  items: string[];
  prompt?: string;
  explain?: string;
  /** Added by remark-course: the id the first answer is saved under. */
  aid?: string;
}) {
  const sessions = useSessions();
  const { box, submit } = useFirstAnswer(aid);
  const [order, setOrder] = useState(() => seededShuffle(items, aid ?? session));
  const [result, setResult] = useState<boolean>();
  const stepNo = step === undefined ? undefined : Number(step);
  const stored = sessions?.sessions[session];
  const key = stored && sessionOrder(stored, stepNo);
  if (!key || 'problem' in key) {
    return <p className={styles.warn} role="alert">{key ? key.problem : <>The stored run of session <code>{session}</code> hasn&apos;t been generated (run <code>npm run verify</code>).</>}</p>;
  }
  const locked = result !== undefined;
  return (
    <div ref={box} tabIndex={-1} className={styles.box} data-interaction="order" data-session={session} data-step={stepNo}>
      <div className={styles.kicker}>Put them in order</div>
      <MiniMarkdown text={prompt} />
      <form className={styles.predict} onSubmit={e => {
        e.preventDefault();
        if (locked) return;
        const correct = sameOrder(order, key.order);
        setResult(correct);
        submit(correct);
      }}>
        <OrderList order={order} accepted={key.order} locked={locked} code onChange={setOrder} />
        {!locked && <div className={styles.actions}><button type="submit" className="btn btn-primary">Submit answer</button></div>}
      </form>
      {locked && (
        <>
          <div className={result ? styles.good : styles.bad} role="status">
            <strong><Mark ok={result} /> {result ? 'Correct.' : 'Not quite.'}</strong> {explain && <MiniMarkdown text={explain} />}
          </div>
          <p className={styles.muted}>The stored run, in its order:</p>
          <TranscriptPane file={sessions} id={session} step={stepNo} />
          {!result && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResult(undefined)}>Try again</button>}
        </>
      )}
    </div>
  );
}
