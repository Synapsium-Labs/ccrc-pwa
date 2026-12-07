// The programme screen's Runs & claims tab (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05). Ring L4: it mounts the
// tab's reads only while the tab is shown (the screen draws it only then) and composes the Runs panel, the Claims panel and, at
// its foot, the screen's Stored secrets section (its `children`). It decides nothing: the order, the facts and the claims that
// belong are `runsTable.ts`' and `claimsTable.ts`'.
//
// MAIL IS NOT HERE. The coordinator moved the Mail panel and its read to a wave of its own (plan §5 and §10); this tab draws no
// Mail panel and no placeholder for it.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useNow } from '@overlord/ui';
import type { FleetSession, RunHit } from '../../../shared/api';
import { ClaimsPanel, type BreakClaim, type ClaimsView } from './ClaimsPanel';
import { programmeClaimsOf } from './claimsTable';
import type { ProgrammeRunsView } from './ProgrammeRuns';
import { RunsPanel } from './RunsPanel';
import { runTicketsOf } from './runsTable';
import { useProgrammeClaims, type ReadProjectClaims } from './useProgrammeClaims';
import type { ReadRunSignals } from './useRunSuites';
import type { WorkMapRead } from './workRead';
import './programmeWork.css';
import './programmeRuns.css';

const NO_HITS: readonly RunHit[] = [];

/** The tab's injectable reads and its one write (a test's). */
export interface RunsClaimsReaders { claims?: ReadProjectClaims; signals?: ReadRunSignals; breakClaim?: BreakClaim }

export function RunsClaimsTab({ view, work, sessions, fleetFrameSeen, runsHeard, quietMs, epicHref, epoch, readers = {}, children }: {
  view: ProgrammeRunsView; work: WorkMapRead; sessions: readonly FleetSession[]; fleetFrameSeen: boolean; runsHeard: boolean;
  quietMs: number | null; epicHref: (key: string) => string;
  /** Moves on Refresh: the claims and every suite are read again. */
  epoch: number;
  readers?: RunsClaimsReaders;
  /** The Stored secrets section, at the tab's foot. */
  children?: ReactNode;
}): ReactNode {
  const now = useNow(30_000);
  const closedRuns = view.closed.kind === 'ok' ? view.closed.runs : NO_HITS;
  const projects = useMemo(
    () => [...new Set([...view.open.map((r) => r.project), ...closedRuns.map((r) => r.project)])].sort(),
    [view.open, closedRuns],
  );
  const runIds = useMemo(() => new Set([...view.open.map((r) => r.id), ...closedRuns.map((r) => r.id)]), [view.open, closedRuns]);
  const claimsRead = useProgrammeClaims(projects, readers.claims);
  const { reload: reloadClaims } = claimsRead;
  const asked = useRef(epoch);
  useEffect(() => {
    if (asked.current === epoch) return;
    asked.current = epoch;
    reloadClaims();
  }, [epoch, reloadClaims]);
  // Until the runs are heard the tab knows no project to read and no run to keep claims for, so it says nothing yet, as the Runs
  // panel does, rather than "no claims" (review 5045).
  const claims: ClaimsView = !runsHeard ? 'reading'
    : typeof claimsRead.claims === 'string' ? claimsRead.claims : programmeClaimsOf(claimsRead.claims, runIds, now);
  const tickets = useMemo(() => runTicketsOf(work), [work]);
  const sessionIds = useMemo(() => new Set(sessions.map((s) => s.id)), [sessions]);
  return (
    <div className="prc-tab">
      <RunsPanel open={view.open} closed={view.closed} retryClosed={view.retryClosed} moreClosed={view.moreClosed} sessions={sessions}
        fleetFrameSeen={fleetFrameSeen} runsHeard={runsHeard} quietMs={quietMs} tickets={tickets} epicHref={epicHref} epoch={epoch}
        onReload={view.reload} {...(readers.signals === undefined ? {} : { readSignals: readers.signals })} />
      <ClaimsPanel claims={claims} sessionIds={sessionIds} onReload={reloadClaims}
        {...(readers.breakClaim === undefined ? {} : { call: readers.breakClaim })} />
      {children}
    </div>
  );
}
