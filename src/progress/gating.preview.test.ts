import { describe, expect, it, vi } from 'vitest';
import { emptyProgress, type ProgressV1 } from './store';

// A page opened with ?preview=m04 while m03 is still a draft: m01, m02 and m05 are released, m03 and m04 are not.
vi.mock('../content-runtime/preview', () => ({ previewed: ['m04'] }));
vi.mock('../content-runtime/course', async () => {
  const { buildRegistry } = await import('../content-runtime/release');
  const ids = ['m01', 'm02', 'm03', 'm04', 'm05'];
  const manifest = ids.map(id => ({ id, dir: id, available: id === 'm01' || id === 'm02' || id === 'm05' }));
  const metas = Object.fromEntries(ids.map(id => [`/content/modules/${id}/module.yaml`, { id, project: `p-${id}`, coreExercises: [], lessons: [] }]));
  return { course: { modules: manifest }, modules: buildRegistry(manifest, metas, {}, ['m04']), quizFor: () => [] };
});
const { isModuleUnlocked } = await import('./gating');

const at = '2026-01-01T00:00:00.000Z';
const done = (...ids: string[]): ProgressV1 => ({
  ...emptyProgress(), seed: '0123456789abcdef', createdAt: at,
  quizzes: Object.fromEntries(ids.map(id => [`${id}:checkpoint`, { score: 1, total: 1, passed: true, at, answers: {} }])),
  projects: Object.fromEntries(ids.map(id => [`p-${id}`, { passed: true, at }])),
});

describe('isModuleUnlocked while a draft that follows another draft is previewed', () => {
  it('opens the previewed draft when every released module before it is complete', () => {
    expect(isModuleUnlocked(done('m01', 'm02'), 'm04')).toBe(true);
  });
  it('still needs the released modules before it', () => {
    expect(isModuleUnlocked(done('m01'), 'm04')).toBe(false);
  });
  it('opens nothing else: not the draft in between, and not a module after the previewed one', () => {
    expect(isModuleUnlocked(done('m01', 'm02'), 'm03')).toBe(false);
    expect(isModuleUnlocked(done('m01', 'm02', 'm04'), 'm05')).toBe(false);
  });
});
