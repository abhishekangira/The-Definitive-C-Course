// The first answer of a <StepPredict> or <Order> (perfect lessons): saved once in `progress.compilerErrors`, the
// document's record of first right-or-wrong answers, so merge, export and import already carry it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCardDone, useLesson, usePredictionShown } from '../lesson/LessonContext';
import { compilerErrorKey, update } from '../progress/store';

/** `aid` is the question's id from remark-course (`lessonAnswerIds`). Call the result with each graded answer. */
export function useFirstAnswer(aid: string | undefined) {
  const lesson = useLesson();
  const markDone = useCardDone();
  const scored = usePredictionShown();
  const box = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState(0);
  // The latest reporter in a ref, so only a new tick reports: a new identity must not replay an old one.
  const report = useRef(scored);
  report.current = scored;
  // After the verdict is in the DOM, so a perfect-lesson check sees this answer saved.
  useEffect(() => { if (tick && box.current) report.current?.(box.current); }, [tick]);
  const submit = useCallback((correct: boolean) => {
    let newlyRight = false;
    if (lesson && aid) {
      const key = compilerErrorKey(lesson.lessonId, aid);
      // Only the first answer counts: a retry never rewrites it.
      update(p => {
        if (Object.hasOwn(p.compilerErrors, key)) return;
        p.compilerErrors[key] = { correct, at: new Date().toISOString() };
        newlyRight = correct;
      });
    }
    markDone();
    if (newlyRight) setTick(t => t + 1);
  }, [lesson, aid, markDone]);
  return { box, submit };
}
