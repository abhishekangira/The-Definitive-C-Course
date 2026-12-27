// The `macos-data` rule: a released module shows a macOS tab or a [both] panel only when the macOS result is stored.
// Both come from the Targets workflow on main (tools/verify merges them into src/generated), so this reads those files.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { SamplesFile, SessionsFile } from '../../src/content-model/types';
import { missingMacosRuns } from '../verify/macos-sessions';
import type { SiteCtx } from './context';
import type { Collector } from './messages';

const MACOS = 'macos-arm64-appleclang';
const RERUN = 'on a pull request, run the Targets workflow on the PR branch and commit its macOS artifact (tools/content-lint/README.md)';

function readGenerated<T>(file: string, id: string, rep: Collector): T | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch (e) {
    rep.at(file, id).error(1, 'macos-data', `not valid JSON (${(e as Error).message}); regenerate it with npm run verify`);
    return undefined;
  }
}

/** Every `available: true` module of course.yaml; a draft may still be waiting for its macOS results. */
export function checkMacosData(site: SiteCtx, rep: Collector): void {
  const released = new Set((site.course?.modules ?? []).filter(e => e.available === true).map(e => e.id));
  for (const { id } of site.modules.filter(m => released.has(m.id))) {
    const sessionsFile = path.join(site.sessionsRoot, `${id}.json`);
    const sessions = readGenerated<SessionsFile>(sessionsFile, id, rep);
    if (sessions) {
      for (const s of missingMacosRuns(sessions)) {
        rep.at(sessionsFile, id).error(1, 'macos-data', `session "${s}" has macOS steps but no stored macOS run: ${RERUN}`);
      }
    }
    const samplesFile = path.join(site.samplesRoot, `${id}.json`);
    const samples = readGenerated<SamplesFile>(samplesFile, id, rep);
    for (const s of Object.values(samples?.samples ?? {})) {
      if (s.flagged && !s.results[MACOS]) {
        rep.at(samplesFile, id).error(1, 'macos-data', `sample "${s.id}" shows a browser and a machine result, but has no stored macOS result: ${RERUN}`);
      }
    }
  }
}
