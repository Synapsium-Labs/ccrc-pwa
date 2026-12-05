// The Claims panel's read (desktop polish wave 235; plan 2026-12-05 §4). Ring L4: a hook over the one poll primitive (`usePoll`),
// which asks `GET /api/claims?project=<p>` for each project of this programme's runs, every 30 s as the Hot files strip does,
// again when the projects change, and on `reload` (Refresh, a Break). It decides nothing: `claimsPanel.ts#readClaimsAnswers`
// reads the answers and `programmeClaimsOf` picks the programme's rows.
import { useEffect, useRef, useState } from 'react';
import type { ClaimsListAnswer } from '../../../shared/api';
import { CLAIMS_POLL_MS } from '../fleet/HotFilesStrip';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { readClaimsAnswers } from './claimsPanel';

/** Reads one project's claims (`api.projectClaims`); a test passes its own. */
export type ReadProjectClaims = (project: string, signal?: AbortSignal) => Promise<ClaimsListAnswer>;
const readProjectClaims: ReadProjectClaims = (project, signal) => api.projectClaims(project, signal === undefined ? undefined : { signal });

/** Not answered yet, refused or unreadable, or the answers. Never `[]` for a read that failed. */
export type ClaimsRead = 'reading' | 'failed' | readonly ClaimsListAnswer[];

export function useProgrammeClaims(projects: readonly string[], read: ReadProjectClaims = readProjectClaims): { claims: ClaimsRead; reload: () => void } {
  const [claims, setClaims] = useState<ClaimsRead>('reading');
  const key = projects.join('\n');
  const poll = usePoll({
    pollMs: CLAIMS_POLL_MS,
    request: (signal) => Promise.all(projects.map((p) => read(p, signal))),
    onOutcome: (outcome) => setClaims(outcome.ok ? readClaimsAnswers(outcome.raw) ?? 'failed' : 'failed'),
    refetchOnVisible: false,
  });
  const { reload } = poll;
  // A new project set (a run of another project appeared, or a Finished page brought one) is read at once; the poll's own first
  // read covers the first set.
  const asked = useRef(key);
  useEffect(() => {
    if (asked.current === key) return;
    asked.current = key;
    reload();
  }, [key, reload]);
  return { claims, reload: () => { reload(); } };
}
