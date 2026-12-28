// Gating rules (PLAN.md §2.5), as pure functions of progress + content.
import { course, modules, quizFor } from '../content-runtime/course';
import { previewed } from '../content-runtime/preview';
import type { ProgressV1, ExerciseProgress } from './store';

export const CHECKPOINT_PASS = 0.8;

export const quizKey = (moduleId: string, kind: 'retrieval' | 'checkpoint') => `${moduleId}:${kind}`;

export function lessonIdOf(moduleId: string, stem: string): string {
  return modules[moduleId]?.lessons.find(l => l.stem === stem)?.frontmatter.id ?? `${moduleId}:${stem}`;
}

export function isLessonComplete(p: ProgressV1, lessonId: string): boolean {
  return Boolean(p.lessons[lessonId]);
}

/** Mastered = passed without viewing the solution, or passed the assigned variant afterwards. */
export function isMastered(e: ExerciseProgress | undefined): boolean {
  return Boolean(e && (e.mastered || (e.passed && !e.solutionViewed)));
}

export interface ModuleStatus {
  retrievalDone: boolean;
  lessonsDone: number;
  lessonsTotal: number;
  checkpointPassed: boolean;
  projectPassed: boolean;
  outstandingVariants: string[];
  complete: boolean;
}

export function moduleStatus(p: ProgressV1, moduleId: string): ModuleStatus {
  const m = modules[moduleId];
  if (!m) return { retrievalDone: false, lessonsDone: 0, lessonsTotal: 0, checkpointPassed: false, projectPassed: false, outstandingVariants: [], complete: false };
  const retrievalDone = quizFor(moduleId, 'retrieval').length === 0 || Boolean(p.quizzes[quizKey(moduleId, 'retrieval')]);
  const lessonsDone = m.lessons.filter(l => isLessonComplete(p, l.frontmatter.id)).length;
  const checkpointPassed = Boolean(p.quizzes[quizKey(moduleId, 'checkpoint')]?.passed);
  const projectPassed = Boolean(p.projects[m.meta.project]?.passed);
  const outstandingVariants = m.meta.coreExercises.filter(id => {
    const e = p.exercises[id];
    return e?.solutionViewed && !isMastered(e);
  });
  return {
    retrievalDone,
    lessonsDone,
    lessonsTotal: m.lessons.length,
    checkpointPassed,
    projectPassed,
    outstandingVariants,
    complete: checkpointPassed && projectPassed && outstandingVariants.length === 0,
  };
}

/**
 * A module is unlocked when every earlier module is complete. A module the app does not open (unbuilt, or on disk but not
 * released: content-runtime/release.ts) is not in `modules`, so it is never unlocked and keeps every later module locked,
 * except one named in `?preview=`: that one skips earlier drafts, but still needs every released module before it.
 */
export function isModuleUnlocked(p: ProgressV1, moduleId: string): boolean {
  for (const entry of course.modules) {
    if (entry.id === moduleId) return Boolean(modules[moduleId]);
    if (!modules[entry.id]) { // an earlier module is not open (unbuilt, or not released)
      if (previewed.includes(moduleId)) continue; // a previewed draft may come after another draft
      return false;
    }
    if (!moduleStatus(p, entry.id).complete) return false;
  }
  return false;
}

export function isCheckpointUnlocked(p: ProgressV1, moduleId: string): boolean {
  const s = moduleStatus(p, moduleId);
  return s.retrievalDone && s.lessonsDone === s.lessonsTotal;
}

export interface SolutionGate { unlocked: boolean; reason?: string }

/**
 * What a substantive attempt is. Browser exercises count a changed program that was tested.
 * Local tasks count a distinct source hash (`src`), not a distinct code string: check.mjs
 * bumps `run` on every full run. The thresholds are the same.
 */
export type SolutionAttempts = 'editor' | 'codes';

/** Solution unlock (PLAN §2.5): H3 viewed AND (≥2 substantive attempts OR ≥1 attempt + 20 min active). A variant never unlocks. */
export function solutionGate(e: ExerciseProgress, isVariant: boolean, attempts: SolutionAttempts = 'editor'): SolutionGate {
  if (isVariant) return { unlocked: false, reason: 'Variants are solved without a solution, so the skill counts as yours.' };
  if (e.hintsViewed < 3) return { unlocked: false, reason: 'Open all three hints first.' };
  const minutes = e.activeMs / 60000;
  if (e.substantive >= 2 || (e.substantive >= 1 && minutes >= 20)) return { unlocked: true };
  if (e.substantive === 0) {
    return {
      unlocked: false,
      reason: attempts === 'codes'
        ? 'Make a real attempt first: paste a progress code from make test.'
        : 'Make a real attempt first: change the code and run the tests.',
    };
  }
  const next = attempts === 'codes' ? 'One more progress code from a changed program' : 'One more changed attempt';
  // A local task never adds activeMs. Time already stored can still unlock above; the lock text must not promise minutes.
  if (attempts === 'codes') return { unlocked: false, reason: `${next} unlocks the solution.` };
  const left = Math.ceil(20 - minutes);
  const unit = left === 1 ? 'minute' : 'minutes';
  return { unlocked: false, reason: `${next} (or ${left} more ${unit} of work) unlocks the solution.` };
}
