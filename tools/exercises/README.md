# tools/exercises: `npm run verify:exercises` and `npm run exercises:expect`

PLAN §3.3: every reference solution passes, every starter fails at least one test, every variant is
checked the same way. A single command, no flags needed:

```
npm run verify:exercises [-- --module m01] [--only cash] [--content-root dir] [--cc gcc] [--verbose] [--json]
```

Exit status 1 if any exercise, variant or project has a problem. `--only` matches an exercise id (which
includes its variants) or a project id (`mario-more` or `project/mario-more`).

## Folder model (the same as the app's)

```
content/modules/<module>/
  exercises/<id>/                  exercise.yaml  starter.c  solution.c  tests.json  tests/...
  exercises/<id>/variants/<n>/     a folder of its own: exercise.yaml  starter.c  solution.c  tests.json  tests/...
  project/<id>/                    exercise.yaml  check.json  Makefile  README.md  tests/  starter/  solution/
```

Ids are `<id>`, `<id>/variants/<n>` and `project/<id>`, and `exercise.yaml` must declare exactly that `id`.
**A variant inherits nothing from its parent**: the app loads a variant's folder alone, so a variant that
needs a harness keeps its own `tests/`. Its learner file is its own `tests.json` `sources[0]`.

## What is checked

- `exercise.yaml`: required fields (`id kind title prompt runsIn hints variants`), `kind` in `ct fb pa lt`,
  **exactly three non-empty hints**, `variants` is a list of folder names (quote numeric ones: `'1'`), `file`
  equals `tests.json`'s first source, LT and native rules (`lt` runs native, `pa` runs in the browser). Unknown
  keys are warnings with a "did you mean" for the usual typos (`runs-in`, `hint`).
- `tests.json` / `check.json` (`validateTestsSpec`): names, one of `run`/`unit`/`make`/`scan`/`file` per test, harness files exist,
  negative tests supply stdin and assert on output, make and file tests and `analysis: true` only for native exercises
  (check.mjs runs them; the browser runner skips them with the reason, and a skip is never a pass).
- Listed variants exist, and unlisted variant folders are warned about. A variant has `variants: []`, runs where its
  exercise runs, and passes the same checks.
- **Browser exercises (CT, FB)**: `runsIn: browser` runs the browser toolchain in Node
  (`tools/shared/wasm-node.ts`, same flags and runtime as the app) through `src/testing/runner.ts`. The runner is
  given exactly what the app gives it besides the learner's file: `.c`/`.h` files (not `starter`/`solution`) and
  `tests/*` of the folder (`browserSupportFiles`). The solution must pass every test; the starter must fail at least one.
- **Parsons (PA)**: see below.
- **Native exercises (LT) and projects**: the starter and the reference solution are zipped exactly as the app
  builds the download, then `check.mjs --json` is run on each with the local compiler (gcc + ASan here). The solution
  must pass everything and print a completion token that `verifyCode()` accepts; the starter must fail at least one
  check and print a progress code that verifies. Projects whose `exercise.yaml` says `runsIn: browser` (M1, M2) are
  additionally run in the browser toolchain, with only the first source from `starter/` and `solution/`.

## Arguments for Run

For a browser CT or FB exercise that uses command-line arguments, add `sampleArgs: ["3", "hi"]` to
`exercise.yaml`. Quote numbers so YAML reads them as strings. The field splits on whitespace, so each
sample argument must be a non-empty string without whitespace. Use `sampleArgs: []` to show an
empty field. Each variant sets its own sample arguments.

The field feeds **Run**. Test cases still get their own `run.args`. Use sample arguments (and
`sampleStdin`, when needed) that make the reference solution exit with status 0. The lesson
click-through checks that exit status. The browser sets `argv[0]` to `main`, and Run uses the same
`guardrail` setting as the tests.

## Parsons exercises

`solution.c` is the canonical program: **one block per non-blank line**, in order. `exercise.yaml` adds:

```yaml
parsons:
  distractors:                 # extra wrong lines mixed into the pool (must not be lines of the solution)
    - "int tmp = a;"
  indent: false                # true: learners also indent the lines
  accepted:                    # OPTIONAL: other valid orderings; each is a block of lines (any indentation)
    - |
      int y = 2;
      int x = 1;
```

`accepted` is optional and defaults to "the canonical order only". Every accepted ordering must be a reordering of
`solution.c`'s lines (same multiset, trimmed); it is rebuilt from solution.c's own lines, compiled and tested.
`starter.c` may be absent for PA (the app scrambles solution.c with the learner's seed). When it is present it must
be a scramble of the solution plus distractors, and it **must not** pass the tests: the learner would start with a
program that already works. If the scramble passes because the tests accept another valid order, scramble it into a
failing order and list the valid order in `accepted` (documented and compiled), or tighten the tests. The app itself accepts
any program that passes the tests, so `accepted` is documentation plus a CI guarantee, not a runtime allow-list.
(`ExerciseMeta.parsons` in `src/content-model/types.ts` does not declare `accepted` yet.)

## Generating expectations: `npm run exercises:expect`

AGENTS.md: every expected output is produced by running code, never typed. `tests.json` (projects: `check.json`) is
therefore **generated** from the reference solution and a hand-written case list:

```
npm run exercises:expect [-- --module m01] [--only cash] [--content-root dir] [--cc gcc] [--check]
```

Next to each `tests.json` (and each variant's, and each project's `check.json`) keep a `cases.yaml`:

```yaml
sources: [cash.c]          # optional; default: `file` in exercise.yaml
warnings: error            # optional; default: error
memory: true               # optional: tests.json gets the memory check (check.mjs runs ASan+UBSan+LSan, or Valgrind)
guardrail: true            # optional, copied to tests.json: the tests also run with UBSan checks (browser and check.mjs)
cases:
  - name: "41 cents"
    stdin: "41\n"          # optional, default ""; use double quotes for escapes
    args: ["--flag"]       # optional
    hint: "Keep asking while the amount is not greater than 0."   # optional; or `hints` (below), not both
    timeoutMs: 2000        # optional, copied to tests.json
tests:                     # optional: hand-written tests, see below
  - name: "rotate() is right for every letter"
    unit: { harness: tests/test_rotate.c }
```

A case can check error messages. Both reference builds (plain and sanitizer) must print every string on stderr,
and only the strings are written to `expect.stderr.contains`, never the full stderr. Only `contains` is accepted.

```yaml
  - name: "no arguments: usage on stderr, exit 2"
    stderr: { contains: ["Usage"] }
```

A case can give progressive hints in place of one `hint`:

```yaml
    hints: ["Look at `argc` first.", "Which number is it without arguments?", "`if (argc != 3) { … return 2; }`"]
```

`guardrail: true` (top level) makes the tests fail on undefined behaviour that UBSan catches. It applies to browser
and native exercises and projects: the browser runner uses its guardrail runtime, and `check.mjs` adds the UBSan flags
when the compiler has them.

```yaml
guardrail: true
```

`tests:` (top level) holds hand-written `unit`, `make`, `scan` and `file` tests. They are appended after the
generated ones, unchanged and in order. A `run` test is refused there: write it as a case. Names are unique across
both lists, and an unknown key (a typo such as `hnit`) is refused. At least one case is still required.

```yaml
tests:
  - name: "rotate() is right for every letter and k from -60 to 60"
    unit: { harness: tests/test_rotate.c }
    hint: "What does `%` give for a negative number?"
```

For every folder the tool builds the reference (`solution.c`; projects: `solution/<source>`) with
`gcc -std=c17 -Wall -Wextra -pedantic -Werror -I src/runtime/c` and again with `-fsanitize=address,undefined`
(LeakSanitizer on), runs every case on both builds and writes
`{version: 1, sources, warnings, guardrail?, memory?, tests[{name, run, expect: {stdout, stderr?, exit}, hint? | hints?}]}`
with the real stdout and exit code, then the hand-written `tests`. The combined file must pass `validateTestsSpec`
(no unknown keys, harness files exist, `make` and `file` tests only in native exercises). It **rejects** a solution that does not build warning-free, reports an ASan, UBSan or leak error,
behaves differently under the sanitizers, never prints an expected stderr string, or times out; nothing is written for a rejected folder.
`--check` writes nothing and exits 1 when a file would change (use it to prove the committed files are current).
Output is deterministic: run it twice and `git status` stays clean.

**Operator-restricted exercises (`scan` tests).** A hand-written `tests.json` may hold `{ "name": "...", "scan": { "function": "bit_and", "allow": ["~", "|"], "maxOps": 4 } }`
next to `unit` tests (`src/testing/scan.ts`; rules in `tools/check/README.md`). The verifier needs nothing extra: the reference solution must pass the scan, and the
starter must fail some check. A folder with no `cases.yaml` is skipped by `exercises:expect`.
The scan rejects the ways to hide code from it: digraphs and trigraphs (`%:` is a `#`), a backslash-newline, a second definition of the scanned
function, and casts in the body (`(void)x;` is allowed: it narrows nothing). Report forging: a `unit` test reports through plain `@@PASS`
lines on stdout (`src/testing/harness.ts`) and the learner's file is compiled with it, so a file that may define anything at file scope can
redefine `printf` (or `putchar`, `fflush`, ...) or run a constructor and forge the report, with escapes such as `\x40` hiding the `@`. For that reason
a scan exercise sets `"exclusive": [<puzzle functions>]`: the file may then hold only `#include <stdint.h>`, definitions of those functions
and `main` (with plain integer types), and no string or character literal anywhere, so there is nothing at file scope to redefine. Every
puzzle body is still scanned by its own test. What remains: this protects only exercises that set `exclusive` (today only bitlab-lite); the harness itself still trusts stdout, so any future `unit` exercise without `exclusive` is
forgeable, and a per-run token in the report lines (a change to `harness.ts` and `check.h`) is the real fix.
The implicit conversion to the return type (`uint8_t`) truncates like a mask and the scan cannot see it; bitlab-lite's puzzle text says so.

Scope: single-file sources. Cases cover stdin, args, stdout, stderr strings and the exit code; other test kinds are
written by hand under `tests:`. A folder with more than one source, or with hand-written tests only, has a
hand-written `tests.json`/`check.json` and no `cases.yaml`: `exercises:expect` skips it (reports it as skipped, exit 0)
so it does not break `--check` in CI. A mistyped `--only` or `--module` that matches nothing exits 1.
Tests: `expect.test.ts`, fixtures in `fixtures/expect/`.

## Files

| File | Role |
|---|---|
| `cli.ts` | the command line |
| `expect.ts`, `expect-cli.ts` | `npm run exercises:expect`: `cases.yaml` + reference solution → `tests.json` |
| `discover.ts` | finds modules, exercises, variants and projects |
| `validate.ts` | `exercise.yaml` schema |
| `parsons.ts` | accepted orderings and the scramble check |
| `verify.ts` | the checks above (`verifyAll()`) |
| `wasm-backend.ts`, `wasm-run-worker.ts` | `ExecBackend` for the browser toolchain in Node; programs run in a worker thread so a timeout can kill them |
| `toolchain-lab.test.ts` | P3's mutants (`fixtures/toolchain-lab-mutants/`): each seeded bug fails exactly its own checks |
| `fixtures/` | one CT with a variant, an FB, a PA with a variant, an LT with a variant, a project (`npx vitest run tools/exercises`); `fixtures/expect/` has the `exercises:expect` fixtures |
