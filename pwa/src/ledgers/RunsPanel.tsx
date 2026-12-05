// The Runs & claims tab's Runs panel (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3). Ring L4: it draws the rows
// `runsTable.ts` ordered and the facts `runRowFacts` decided, with the words of `runsClaimsWords.ts`; it decides nothing.
//
// A TABLE THAT NEVER SCROLLS SIDEWAYS. At a wide panel the rows are a grid under one header row; narrower, each row stacks its
// cells, each with a small label. Every cell wraps, so no width scrolls sideways.
//
// EVERY FACT TODAY'S ROW DREW STAYS. The facts that are not columns sit on the row's notes line, each through its existing reader
// (`branchCommitsNote`, `workerSeenNote`, `dispatchWindow`, `resumeNote`, `childReclaimChip`, `runWarnings`, the spawn, graph and
// unmeasured chips, a stuck run's `stuckLine`), with the exact time of the last activity for touch. A stuck row keeps Abandon on
// the row (the coordinator's ruling 4), beside the run link; the run's page keeps Abandon, Reclaim and Keep.
//
// FINISHED. Closed runs fold below, 20 rows drawn at a time; Show more draws 20 more, and reads `find`'s next page when the drawn
// rows reach the end of what is held. A failed read keeps today's sentence and its Try again, under Finished.
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, cn, useNow } from '@overlord/ui';
import { graphReadCount, unmeasuredFields, type FleetSession, type RunHit, type RunSummary } from '../../../shared/api';
import { AbandonSheet, abandonChildOf } from '../fleet/AbandonSheet';
import { GraphChip, LastSpawnChip, UnmeasuredChip } from '../fleet/chips';
import { closedLine } from '../fleet/closeWords';
import { formatElapsed } from '../fleet/formatReset';
import { runWhen } from '../fleet/runDetailWords';
import { coordinatorPresence } from '../fleet/presence';
import {
  DISPATCH_GLYPH, DISPATCH_STALLED_WORDS, FINISHED_FOLD, anyDispatchPending, branchCommitsNote, childReclaimChip, childReclaimTitle,
  coordinatorOf, dispatchStalledTitle, dispatchWindow, resumeNote, runWarnings, workerOf, workerSeenNote,
} from '../fleet/runWords';
import { inAppClick } from '../fleet/settingsText';
import { spawnVerdictChip } from '../fleet/spawnWords';
import { stuckLine } from '../fleet/stuckWords';
import { COPY_FAILED } from '../fleet/TroubleCard';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { runPath } from '../lib/routes';
import { isStuckRun } from '../screens/StuckBand';
import type { ClosedRead } from './ProgrammeRuns';
import { runRowFacts, runsTableOf, type RowFacts, type RunTicket, type SuiteRead, type TableRow } from './runsTable';
import {
  ABSENT, CLOSED_FAILED, CLOSED_TIP_TITLE, COPIED_WORD, COPY_WORD, HANDOFF_TITLE, NO_HANDOFF, NO_RUN_OPEN, NO_TICKET_TITLE,
  RUNS_HEADING, RUN_COLUMNS, TRY_AGAIN, agoWords, copyLabel, finishedHeading, handoffWords, openRunLabel, reviewsWords, showMoreWords,
} from './runsClaimsWords';
import { useRunSuites, type ReadRunSignals, type SuiteWant } from './useRunSuites';
import { exactWhen } from './workTreeWords';

/** A cell with its small label: shown when the row stacks (the header row names the columns once the panel is wide), and said
 *  to a screen reader at every width. */
function Cell({ col, label, title, children }: { col: string; label: string; title?: string | null; children: ReactNode }): ReactNode {
  return (
    <span className="prc-cell" data-col={col}>
      <span className="prc-label" aria-hidden="true">{label}</span>
      <span className="sr-only">{`${label}: `}</span>
      <span className="prc-value" title={title ?? undefined}>{children}</span>
    </span>
  );
}

/** The hand-off commit's Copy: "Copied" said in a status only once the clipboard took it, the failure sentence otherwise. */
function CopySha({ runId, sha }: { runId: number; sha: string }): ReactNode {
  const [said, setSaid] = useState<string>('');
  const onCopy = (): void => {
    // `navigator.clipboard` is absent outside a secure context, whatever the DOM types say.
    const clip = (navigator as { clipboard?: Clipboard }).clipboard;
    if (clip === undefined) { setSaid(COPY_FAILED); return; }
    clip.writeText(sha).then(() => setSaid(COPIED_WORD), () => setSaid(COPY_FAILED));
  };
  return (
    <>
      <Button variant="ghost" size="fit" className="prc-copy" aria-label={copyLabel(runId)} onClick={onCopy}>{COPY_WORD}</Button>
      <span className="prc-copied" role="status">{said}</span>
    </>
  );
}

function Tickets({ tickets, epicHref }: { tickets: readonly RunTicket[]; epicHref: (key: string) => string }): ReactNode {
  if (tickets.length === 0) return <span title={NO_TICKET_TITLE}>{ABSENT}</span>;
  return (
    <>
      {tickets.map((t) => (t.epic === null
        ? <span key={t.key} className="prc-ticket">{t.key}</span>
        : <a key={t.key} className={cn(GHOST_ANCHOR, 'prc-link prc-ticket')} href={epicHref(t.epic)} onClick={inAppClick(epicHref(t.epic))}>{t.key}</a>))}
    </>
  );
}

/** A warning on the notes line, in the attention ink. */
const WARN_NOTE = 'prc-note prc-warn';

/** A read that failed, said with its Try again; the Claims panel's failed read says it the same way. */
export function FailedLine({ text, onRetry }: { text: string; onRetry: () => void }): ReactNode {
  return (
    <p className="prc-failed" role="alert">
      {text}{' '}
      <Button variant="ghost" size="fit" className="prc-retry" onClick={onRetry}>{TRY_AGAIN}</Button>
    </p>
  );
}

/** The notes line: today's row facts that are not columns, each through its existing reader. A closed row keeps the line today's
 *  closed row drew (`closedLine`: who closed it, when the word does not say, and the date). */
function Notes({ row, session, nowMs, quietMs, facts }: {
  row: TableRow['row']; session: FleetSession | null; nowMs: number; quietMs: number | null; facts: RowFacts;
}): ReactNode {
  if (!row.live) {
    const line = typeof row.run.closedAt === 'number' ? closedLine(row.run, runWhen) : '';
    return <div className="prc-notes">{line !== '' && <span className="prc-note prc-closed-line">{line}</span>}</div>;
  }
  const run = row.run;
  const exact = facts.last === null ? null : <span className="prc-note">{`${RUN_COLUMNS.last}: `}<time dateTime={new Date(facts.last).toISOString()}>{exactWhen(facts.last)}</time></span>;
  const nowSec = Math.floor(nowMs / 1000);
  const commits = branchCommitsNote(run, session);
  const seen = workerSeenNote(run, nowMs, quietMs, session);
  const spawn = dispatchWindow(run, nowMs);
  const resume = resumeNote(run, nowSec);
  const reclaim = childReclaimChip(run);
  const warnings = runWarnings(run, nowMs);
  const stuck = isStuckRun(run) ? stuckLine(run, nowMs) : null;
  return (
    <div className="prc-notes">
      {stuck !== null && <span className="prc-note prc-stuck-line">{stuck}</span>}
      {commits !== null && <span className="prc-note prc-commits" title={commits.title}>{commits.word}</span>}
      {seen !== null && <span className="prc-note prc-seen" data-quiet={String(seen.quiet)} title={seen.title}>{seen.word}</span>}
      {(spawn.phase === 'in-flight' || spawn.phase === 'stalled') && (
        <span className="prc-note prc-dispatch" data-phase={spawn.phase}
          title={spawn.phase === 'stalled' ? dispatchStalledTitle(spawn.elapsedMs) : undefined}>
          <span aria-hidden="true">{DISPATCH_GLYPH[spawn.phase]}</span>
          {spawn.phase === 'stalled' ? ` ${DISPATCH_STALLED_WORDS}` : <>{' dispatching… '}{formatElapsed(spawn.elapsedMs)}</>}
        </span>
      )}
      {resume !== null && <span className="prc-note prc-resumed" data-cleared={String(resume.cleared)} title={resume.title}>{resume.word}</span>}
      {reclaim !== null && (
        <span className="prc-note prc-child-reclaim" data-child-reclaim={reclaim.word} title={childReclaimTitle(reclaim, nowSec)}>
          <span aria-hidden="true">{reclaim.glyph}</span>{` ${reclaim.label}`}
        </span>
      )}
      {reclaim !== null && reclaim.line !== null && <span className={WARN_NOTE}>{reclaim.line}</span>}
      <LastSpawnChip chip={session === null ? null : spawnVerdictChip(session)} />
      <GraphChip reads={session === null ? null : graphReadCount(session)} gated={null} />
      <UnmeasuredChip fields={session === null ? [] : unmeasuredFields(session)} />
      {warnings.map((w) => (
        <span key={w.word} className={WARN_NOTE} title={w.title}><span aria-hidden="true">{w.glyph}</span>{` ${w.word}`}</span>
      ))}
      {exact}
    </div>
  );
}

const NO_SUITES: ReadonlyMap<number, SuiteRead> = new Map();
const NO_HITS: readonly RunHit[] = [];

/** One row, memoised: a row is drawn again only when its own run, its own suite or the clock moves, so a suite read that settles,
 *  or a Show more, never draws the other rows again (measured: each Show more redrew every drawn row once per settled read). */
const Row = memo(function Row({ entry, nowMs, quietMs, sessions, tickets, suite, epicHref, onAbandon }: {
  entry: TableRow; nowMs: number; quietMs: number | null; sessions: ReadonlyMap<string, FleetSession>;
  tickets: ReadonlyMap<number, readonly RunTicket[]>; suite: SuiteRead | undefined;
  epicHref: (key: string) => string; onAbandon: (run: RunSummary) => void;
}): ReactNode {
  const suites = suite === undefined ? NO_SUITES : new Map([[entry.row.run.id, suite]]);
  const f = runRowFacts(entry.row, { tickets, suites, now: nowMs });
  const run = entry.row.live ? entry.row.run : null;
  const session = run === null ? null : workerOf(run, sessions);
  const href = runPath(f.id);
  return (
    <li className="prc-row" data-run={f.id} data-nested={String(entry.nested)} data-live={String(entry.row.live)}>
      <div className="prc-cells">
        <Cell col="run" label={RUN_COLUMNS.run}>
          <a className={cn(GHOST_ANCHOR, 'prc-link prc-run-link')} href={href} onClick={inAppClick(href)} aria-label={openRunLabel(f.id)}>{`#${f.id}`}</a>
          {entry.reviewsAlone !== null
            ? <a className={cn(GHOST_ANCHOR, 'prc-link prc-reviews')} href={runPath(entry.reviewsAlone)} onClick={inAppClick(runPath(entry.reviewsAlone))}>{reviewsWords(entry.reviewsAlone)}</a>
            : <span className="prc-kind">{f.kindWord ?? 'work'}</span>}
          <span className="prc-wave">{f.wave}</span>
          {f.name !== null && <span className="prc-name">{f.name}</span>}
        </Cell>
        <Cell col="ticket" label={RUN_COLUMNS.ticket}><Tickets tickets={f.tickets} epicHref={epicHref} /></Cell>
        <Cell col="project" label={RUN_COLUMNS.project}>
          <span className="prc-project">{f.project}</span>
          {f.crossing !== null && <span className="prc-crossing" title={f.crossing.title}><span aria-hidden="true">{f.crossing.glyph}</span>{` ${f.crossing.word}`}</span>}
        </Cell>
        <Cell col="state" label={RUN_COLUMNS.state}>
          <span className="pw-pill" data-tone={f.state.tone}>{f.state.word}</span>
          {f.wait !== null && (f.blockedBy === null
            ? <span className="prc-wait">{f.wait}</span>
            : <a className={cn(GHOST_ANCHOR, 'prc-link prc-wait')} href={runPath(f.blockedBy)} onClick={inAppClick(runPath(f.blockedBy))}>{f.wait}</a>)}
        </Cell>
        <Cell col="tip" label={RUN_COLUMNS.tip} title={f.tip.kind === 'closed' ? CLOSED_TIP_TITLE : HANDOFF_TITLE}>
          {f.tip.kind === 'handoff'
            ? <><span className="prc-sha">{handoffWords(f.tip.sha)}</span><CopySha runId={f.id} sha={f.tip.sha} /></>
            : <span className="prc-sha">{f.tip.kind === 'none' ? NO_HANDOFF : ABSENT}</span>}
          {f.branch !== null && <span className="prc-branch">{f.branch}</span>}
        </Cell>
        <Cell col="suite" label={RUN_COLUMNS.suite} title={f.suite.title}>
          {f.suite.text === null ? <span className="prc-dim">{ABSENT}</span> : <span className="prc-suite" data-suite={f.suite.text}>{f.suite.text}</span>}
        </Cell>
        <Cell col="rounds" label={RUN_COLUMNS.rounds} title={f.rounds.title}>{f.rounds.text}</Cell>
        <Cell col="items" label={RUN_COLUMNS.items} title={f.items.title}>{f.items.text}</Cell>
        <Cell col="last" label={RUN_COLUMNS.last} title={f.last === null ? null : exactWhen(f.last)}>{agoWords(f.last, nowMs)}</Cell>
      </div>
      <Notes row={entry.row} session={session} nowMs={nowMs} quietMs={quietMs} facts={f} />
      {run !== null && isStuckRun(run) && (
        <Button variant="danger-ghost" size="fit" className="prc-abandon" aria-label={`Abandon run ${run.id}`} onClick={() => onAbandon(run)}>Abandon</Button>
      )}
    </li>
  );
});

const Header = (): ReactNode => (
  <div className="prc-header" aria-hidden="true">
    {(Object.keys(RUN_COLUMNS) as (keyof typeof RUN_COLUMNS)[]).map((k) => <span key={k} data-col={k}>{RUN_COLUMNS[k]}</span>)}
  </div>
);

export interface RunsPanelProps {
  open: readonly RunSummary[];
  closed: ClosedRead;
  retryClosed: () => void;
  moreClosed: () => void;
  sessions: readonly FleetSession[];
  fleetFrameSeen: boolean;
  runsHeard: boolean;
  quietMs: number | null;
  tickets: ReadonlyMap<number, readonly RunTicket[]>;
  epicHref: (key: string) => string;
  /** Moves on Refresh, so every suite is read again. */
  epoch: number;
  onReload: () => void;
  readSignals?: ReadRunSignals;
}

export function RunsPanel({
  open, closed, retryClosed, moreClosed, sessions, fleetFrameSeen, runsHeard, quietMs, tickets, epicHref, epoch, onReload, readSignals,
}: RunsPanelProps): ReactNode {
  const nowMs = useNow(anyDispatchPending(open) ? 1_000 : 30_000);
  const closedRuns = closed.kind === 'ok' ? closed.runs : NO_HITS;
  const table = useMemo(() => runsTableOf(open, closedRuns), [open, closedRuns]);
  const [finishedOpen, setFinishedOpen] = useState<boolean | null>(null);
  const isOpen = finishedOpen ?? table.finishedStartsOpen;
  const [shown, setShown] = useState(FINISHED_FOLD);
  const drawnFinished = isOpen ? table.finished.slice(0, shown) : [];
  const [target, setTarget] = useState<RunSummary | null>(null);
  const byId = useMemo(() => new Map(sessions.map((s) => [s.id, s] as const)), [sessions]);
  const keep = useRef(onReload);
  keep.current = onReload;
  const foldId = useId();

  // The suite of each drawn work run: live ones keyed by their state and hand-off, Finished ones once drawn; Refresh re-reads all.
  const wanted: SuiteWant[] = [
    ...table.live.filter((e) => e.row.run.kind !== 'review')
      .map((e) => ({ id: e.row.run.id, key: `${e.row.run.state}:${e.row.live ? e.row.run.handoffCommit ?? '' : ''}#${epoch}` })),
    ...drawnFinished.filter((e) => e.row.run.kind !== 'review').map((e) => ({ id: e.row.run.id, key: `closed#${epoch}` })),
  ];
  const suites = useRunSuites(wanted, readSignals);

  // The next page is read when the drawn rows reach the end of what is held.
  const held = closed.kind === 'ok' ? closed : null;
  useEffect(() => {
    if (isOpen && held !== null && held.next !== null && held.more === 'idle' && shown >= table.finished.length) moreClosed();
  }, [isOpen, held, shown, table.finished.length, moreClosed]);

  const targetWorker = target === null ? undefined : workerOf(target, byId) ?? undefined;
  const targetPresence = target === null ? 'unknown' : coordinatorPresence(target.claimedBy, coordinatorOf(target, byId), fleetFrameSeen);
  const row = (e: TableRow): ReactNode => (
    <Row key={e.row.run.id} entry={e} nowMs={nowMs} quietMs={quietMs} sessions={byId} tickets={tickets} suite={suites.get(e.row.run.id)}
      epicHref={epicHref} onAbandon={setTarget} />
  );
  const finishedCount = held === null ? 0 : held.runs.length;
  return (
    <section className="pv-card prc-runs" aria-label={RUNS_HEADING} data-testid="programme-runs">
      <h2 className="pv-h">{RUNS_HEADING}</h2>
      {table.live.length === 0
        ? (runsHeard ? <p className="pv-none">{NO_RUN_OPEN}</p> : null)
        : <><Header /><ul className="prc-rows">{table.live.map(row)}</ul></>}
      {(closed.kind === 'failed' || (held !== null && held.runs.length > 0)) && (
        <div className="prc-finished">
          <Button variant="ghost" size="fit" className="prc-fold" aria-expanded={isOpen} aria-controls={isOpen ? foldId : undefined}
            onClick={() => setFinishedOpen(!isOpen)}>
            {closed.kind === 'failed' ? finishedHeading(0, false) : finishedHeading(finishedCount, held?.next != null)}
          </Button>
          {isOpen && (
            <div id={foldId} className="prc-fold-body">
              {closed.kind === 'failed'
                ? <FailedLine text={CLOSED_FAILED} onRetry={retryClosed} />
                : (
                  <>
                    <Header />
                    <ul className="prc-rows">{drawnFinished.map(row)}</ul>
                    {held !== null && held.more === 'failed' && <FailedLine text={CLOSED_FAILED} onRetry={moreClosed} />}
                    {(shown < table.finished.length || (held !== null && held.next !== null)) && (
                      <Button variant="ghost" size="fit" className="prc-more" disabled={held?.more === 'reading' && shown >= table.finished.length}
                        onClick={() => setShown((n) => n + FINISHED_FOLD)}>{showMoreWords(FINISHED_FOLD)}</Button>
                    )}
                  </>
                )}
            </div>
          )}
        </div>
      )}
      <AbandonSheet run={target} workspaceChild={abandonChildOf(targetWorker)} coordinatorPresence={targetPresence}
        onClose={() => setTarget(null)} onDone={() => keep.current()} />
    </section>
  );
}
