// Every Makefile a learner or a session runs must work with GNU make 3.81, the `make` macOS ships (content/AGENTS.md).
// This rule reads the text: it cannot prove a Makefile works on 3.81, it rejects the newer constructs issue #94 lists.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { FileReporter } from './messages';

export const MAKEFILE_NAME = /^(GNU)?[Mm]akefile$|\.mk$/;

/** Constructs newer than make 3.81, matched against lines make itself parses (not recipes, which the shell runs). */
const PARSED: ReadonlyArray<[string, RegExp]> = [
  ['.RECIPEPREFIX (3.82)', /^\s*(?:override\s+|export\s+)*\.RECIPEPREFIX\b/],
  ['::= assignment (4.0)', /^(?:[^=#]*:(?!:?:?=))?\s*(?:(?:override|export|private)\s+)*[\w.-]+\s*:::?=/],
  ['!= assignment (4.0)', /^(?:[^=#]*:)?\s*(?:(?:override|export|private)\s+)*[\w.-]+\s*!=/],
  ['undefine (3.82)', /^\s*(?:override\s+)?undefine\s/],
  ['private (3.82)', /^(?:[^=]*:)?\s*(?:(?:override|export)\s+)*private\s+[\w.-]+\s*[:+?]?=/],
  ['.ONESHELL (3.82)', /^\.ONESHELL\s*:/],
  ['grouped targets &: (4.3)', /^[^#=]*&:/],
];

/** `$(file ...)` is expanded by make wherever it appears, recipes included. */
const EXPANDED: ReadonlyArray<[string, RegExp]> = [['$(file …) (4.0)', /(?<!\$)\$[({]file\s/]];

export function make381Problems(text: string): Array<{ line: number; construct: string }> {
  const out: Array<{ line: number; construct: string }> = [];
  text.split('\n').forEach((raw, i) => {
    const recipe = raw.startsWith('\t');
    // A comment starts at an unescaped #; in a recipe the # belongs to the shell.
    const line = recipe ? raw : raw.replace(/(?<!\\)#.*$/, '');
    for (const [construct, re] of recipe ? EXPANDED : [...PARSED, ...EXPANDED]) {
      if (re.test(line)) out.push({ line: i + 1, construct });
    }
  });
  return out;
}

/** Checks every Makefile under a module folder. */
export function checkMakefiles(moduleDir: string, report: (file: string) => FileReporter): void {
  for (const rel of (readdirSync(moduleDir, { recursive: true }) as string[]).sort()) {
    if (!MAKEFILE_NAME.test(path.basename(rel))) continue;
    const file = path.join(moduleDir, rel);
    for (const p of make381Problems(readFileSync(file, 'utf8'))) {
      report(file).error(p.line, 'make-3.81', `${p.construct} needs a newer make than 3.81, the one macOS ships: write it another way`);
    }
  }
}
