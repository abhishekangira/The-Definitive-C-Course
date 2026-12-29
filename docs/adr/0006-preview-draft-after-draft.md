# 0006: A previewed draft skips earlier drafts, not earlier released modules

Status: Accepted (2026-12-29, PR #PRNUM)

Replaces one rule of [0004](0004-unreleased-modules.md), the last sentence of its point 2: "the earlier modules must be complete". The rest of 0004 still stands.

## Context
Under that rule a draft that came after another draft could not be opened. `?preview=m04` stayed locked while Module 3 was a draft, because the earlier draft was not in the registry. `?preview=m03,m04` put both in, but then Module 4 waited until Module 3 was completed.

## Decision
A module named in `?preview=` needs every **released** module before it to be complete, and skips each earlier draft that the URL does not name. An earlier draft that the URL does name is open, so it must be complete like any other module. Nothing else opens: without `?preview=` the rule is as before, and a draft the URL does not name stays closed. "Up next" passes over closed modules, so it offers the previewed draft too.

## Evidence
- `isModuleUnlocked` (`src/progress/gating.ts`) and `nextStep` (`src/progress/next.ts`), added in PR #175 for issue #161.
- `src/progress/gating.preview.test.ts` covers the previewed draft, the released modules before it and the modules that stay closed. `e2e/unreleased-modules.spec.ts` runs it over a fixture course with one released module and two drafts, "Up next" included.

## Consequences
- A reviewer can open the draft being built without finishing, or also naming, the drafts before it.
- A preview of a later draft does not show that the module unlocks after the one before it; that order applies from release.
