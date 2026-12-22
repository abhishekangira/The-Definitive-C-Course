// <StepPredict sample line>: the quiz `sp` item inside a lesson. Where does one gdb `step` go, and what is the call
// stack then? Both answers come from the sample's trace (SpItem). Scored on its first answer.
import { useState } from 'react';
import { SpItem } from '../app/pages/QuizItems';
import { Mark } from '../components/Icon';
import { MiniMarkdown } from '../components/MiniMarkdown';
import { useFirstAnswer } from './useFirstAnswer';
import styles from './Interaction.module.css';

export function StepPredict({ sample, line, prompt = 'Predict what one `step` does here.', explain, aid }: {
  sample: string;
  /** The source line the debugger is paused before; it must call a function. */
  line: number | string;
  prompt?: string;
  explain?: string;
  /** Added by remark-course: the id the first answer is saved under. */
  aid?: string;
}) {
  const { box, submit } = useFirstAnswer(aid);
  const [result, setResult] = useState<{ correct: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const item = { id: `${sample}-line-${line}`, type: 'sp' as const, prompt, sample, line: Number(line), explain };
  // "Try again" is part of the feedback, so it sits inside the item's box.
  const feedback = result && (
    <>
      <div className={result.correct ? styles.good : styles.bad} role="status">
        <strong><Mark ok={result.correct} /> {result.correct ? 'Correct.' : 'Not quite.'}</strong> {explain && <MiniMarkdown text={explain} />}
      </div>
      {!result.correct && <div className={styles.actions}><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setResult(undefined); setAttempt(a => a + 1); }}>Try again</button></div>}
    </>
  );
  return (
    <div ref={box} tabIndex={-1} data-interaction="step-predict" data-sample={sample} data-line={line}>
      <SpItem key={attempt} item={item} head={<div className={styles.kicker}>Predict the step</div>} feedback={feedback} result={result}
        onResult={r => { setResult(r); submit(r.correct); }} />
    </div>
  );
}
