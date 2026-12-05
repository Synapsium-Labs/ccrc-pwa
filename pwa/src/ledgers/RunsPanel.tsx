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
// rows reach the end of what is held. A failed read keeps today's sentence and its Try again, under Finished. Show more is never
// disabled, so it keeps the focus while a page reads; its status says what each press added (review 5045 F5).
//
// THREE FACTS ARE NOT DRAWN ON THE ROW, deliberately (review 5045; placed exactly in review 5053): the dispatch age and the
// workspace in the row's title are on the run's page, one tap away on the row's link. A stuck run's "holds a workspace" or
// "holds a session" marker was the stuck band's own row (`StuckRow`); it stays on the Runs screen's stuck band, and the run's
// page draws the facts it is made from, the workspace and the worker.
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
import {
  runRowFacts, runsTableOf, type RowFacts, type RunTicket, type RunTickets, type SuiteRead, type TableRow, type TicketWhy,
} from './runsTable';
import {
  ABANDON_WORD, ABSENT, CLOSED_FAILED, CLOSED_TIP_TITLE, COPIED_WORD, COPY_WORD, DISPATCHING_WORD, HANDOFF_TITLE, NO_HANDOFF,
  NO_RUN_OPEN, NO_TICKET_TITLE, READING_MORE, RUNS_HEADING, RUN_COLUMNS, TRY_AGAIN, WORK_KIND_WORD, abandonLabel, agoWords,
  copyLabel, finishedHeading, handoffWords, moreShownWords, openRunLabel, reviewsWords, showMoreWords,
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

/** How long "Copied" stays in its status before the status is emptied again, so the next Copy is said again (review 5045 F6). */
export const SAID_HOLD_MS = 3_000;

/** The hand-off commit's Copy: "Copied" said in a status only once the clipboard took it, the failure sentence otherwise. A press
 *  empties the status first, and "Copied" is emptied after `SAID_HOLD_MS`, so each Copy's outcome is said again. */
function CopySha({ runId, sha }: { runId: number; sha: string }): ReactNode {
  const [said, setSaid] = useState<string>('');
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (hold.current !== null) clearTimeout(hold.current); }, []);
  const copied = (): void => {
    setSaid(COPIED_WORD);
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = setTimeout(() => { hold.current = null; setSaid(''); }, SAID_HOLD_MS);
  };
  const onCopy = (): void => {
    setSaid('');
    // `navigator.clipboard` is absent outside a secure context, whatever the DOM types say.
    const clip = (navigator as { clipboard?: Clipboard }).clipboard;
    if (clip === undefined) { setSaid(COPY_FAILED); return; }
    clip.writeText(sha).then(copied, () => setSaid(COPY_FAILED));
  };
  return (
    <>
      <Button variant="ghost" size="fit" className="prc-copy" aria-label={copyLabel(runId)} onClick={onCopy}>{COPY_WORD}</Button>
      <span className="prc-copied" role="status">{said}</span>
    </>
  );
}

function Tickets({ tickets, why, epicHref }: { tickets: readonly RunTicket[]; why: TicketWhy; epicHref: (key: string) => string }): ReactNode {
  if (tickets.length === 0) return <span title={NO_TICKET_TITLE[why]}>{ABSENT}</span>;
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
          {spawn.phase === 'stalled' ? ` ${DISPATCH_STALLED_WORDS}` : <>{` ${DISPATCHING_WORD} `}{formatElapsed(spawn.elapsedMs)}</>}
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

interface RowProps {
  entry: TableRow; nowMs: number; quietMs: number | null; sessions: ReadonlyMap<string, FleetSession>;
  tickets: ReadonlyMap<number, readonly RunTicket[]>; ticketWhy: TicketWhy; suite: SuiteRead | undefined;
  epicHref: (key: string) => string; onAbandon: (run: RunSummary) => void;
}

/** The props a closed row never reads: the fleet's sessions and the stall clock (its notes line is the closed line) and Abandon
 *  (a closed run has none). */
const CLOSED_ROW_UNREAD: ReadonlySet<keyof RowProps> = new Set<keyof RowProps>(['sessions', 'quietMs', 'onAbandon']);

/** The same entry: the same run in the same place. The table is built again whenever the open runs move, so its entries are new
 *  objects; the run they hold is the read's own and keeps its identity. */
const sameEntry = (a: TableRow, b: TableRow): boolean =>
  a.row.live === b.row.live && a.row.run === b.row.run && a.nested === b.nested && a.reviewsAlone === b.reviewsAlone;

/** Whether a row would draw the same: every prop it reads the same but the clock, and the clock only where the row reads it. A
 *  live row reads it throughout (its waits, its notes), so a tick draws it again; a closed row reads it only in its "ago" words, so
 *  a tick draws it again only when those move (review 5045 F3). Every comparison is of identity, never of contents. */
function drawsTheSame(a: RowProps, b: RowProps): boolean {
  const closed = !b.entry.row.live;
  for (const k of Object.keys(b) as (keyof RowProps)[]) {
    if (k === 'nowMs' || (closed && CLOSED_ROW_UNREAD.has(k))) continue;
    if (k === 'entry' ? !sameEntry(a.entry, b.entry) : a[k] !== b[k]) return false;
  }
  if (a.nowMs === b.nowMs) return true;
  const row = b.entry.row;
  return !row.live && agoWords(row.run.closedAt, a.nowMs) === agoWords(row.run.closedAt, b.nowMs);
}

/** One row, memoised (`drawsTheSame`): a row is drawn again when its own run or its place (nested, or standing alone with its
 *  reviews link) moves, when its own suite moves, when the clock moves words it reads, or when the shared ticket map is a new one.
 *  So a suite read that settles, a Show more or a tick never draws the other rows again. On the screen, a fleet frame, a runs
 *  frame that moves none of this programme's runs, and the screen's own clock draw no unchanged Finished row again: the work read
 *  keeps one value per answer (`useWorkRead`), so the ticket map keeps its identity. A new plan answer is a new map, compared by
 *  identity, so it draws every drawn row once, even one whose own tickets did not move; a runs frame that moves one of this
 *  programme's runs reads the plan again, so it can do the same. Guarded by render-count cases, the panel's (Show more, the
 *  clock) and the screen's (frames, the clock and a new plan read, with a plan read in), and by the cases that move one run or
 *  one place with every other input held (review 5061 R3-P1, R3-P2). */
const Row = memo(function Row({ entry, nowMs, quietMs, sessions, tickets, ticketWhy, suite, epicHref, onAbandon }: RowProps): ReactNode {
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
            : <span className="prc-kind">{f.kindWord ?? WORK_KIND_WORD}</span>}
          <span className="prc-wave">{f.wave}</span>
          {f.name !== null && <span className="prc-name">{f.name}</span>}
        </Cell>
        <Cell col="ticket" label={RUN_COLUMNS.ticket}><Tickets tickets={f.tickets} why={ticketWhy} epicHref={epicHref} /></Cell>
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
        <Button variant="danger-ghost" size="fit" className="prc-abandon" aria-label={abandonLabel(run.id)} onClick={() => onAbandon(run)}>{ABANDON_WORD}</Button>
      )}
    </li>
  );
}, drawsTheSame);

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
  /** Each run's tickets from the plan read, and why a run with none has none (`runTicketsOf`). */
  tickets: RunTickets;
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

  // SHOW MORE KEEPS THE FOCUS (review 5045 F5). It is never disabled: while a press waits on the next page it says so (`aria-busy`
  // and its status) and a further press waits with it. Once the press's rows are drawn its status says how many it added, and when
  // that press drew the last rows, so the button has left, the focus goes to the first new row's link, never to the page.
  //
  // EACH PRESS IS SAID AGAIN (review 5053 F1). The status is one polite region that never moves; each thing it says is a fresh node,
  // keyed by its own number (the door's live region in `ConnectSheet.tsx` does the same), so a press that adds as many rows as the
  // last one is still a change a screen reader announces. A press that draws nothing is never counted (review 5053 A1, A3).
  //
  // A PAGE THAT FAILS DROPS ONLY THE UNFILLED PART OF A PRESS (review 5061 R3-F1). A press can draw rows already held and ask for
  // the next page in the same act (50 held, 40 drawn: it draws 10 and asks for 10 more). If that page fails, the rows the press drew
  // stay drawn and their count is said; the part it could not fill is dropped, so Try again's page draws nothing until the next
  // press. A press that drew nothing before its page failed, as when every held row was already drawn, empties the reading status
  // with no count (the failed page's own alert says it). A fold closed while a press waits draws nothing and says nothing. While the
  // next page has failed with nothing more held, a press does nothing; Try again reads it.
  const moreToCome = held !== null && (shown < table.finished.length || held.next !== null);
  const waitingOnPage = isOpen && held !== null && held.next !== null && held.more !== 'failed' && shown > table.finished.length;
  const [moreSaid, setMoreSaid] = useState<{ readonly n: number; readonly text: string } | null>(null);
  const saidCount = useRef(0);
  const sayMore = (text: string | null): void => setMoreSaid(text === null ? null : { n: ++saidCount.current, text });
  const pressedAt = useRef<number | null>(null);
  const finishedList = useRef<HTMLUListElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const drawnCount = drawnFinished.length;
  const heldCount = table.finished.length;
  const pageFailed = held?.more === 'failed';
  useEffect(() => {
    const from = pressedAt.current;
    if (from === null) return;
    if (waitingOnPage) { setMoreSaid((s) => (s?.text === READING_MORE ? s : { n: ++saidCount.current, text: READING_MORE })); return; }
    pressedAt.current = null;
    if (pageFailed || !isOpen) {
      setShown((n) => Math.min(n, Math.max(FINISHED_FOLD, heldCount)));
      // The rows a press drew from what was held before its page failed stay drawn, and are said (review 5061 R3-F1).
      const drew = isOpen ? drawnCount - from : 0;
      sayMore(drew > 0 ? moreShownWords(drew) : null);
      return;
    }
    const added = drawnCount - from;
    sayMore(added > 0 ? moreShownWords(added) : null);
    const active = document.activeElement;
    if (moreButton.current === null && (active === null || active === document.body || !active.isConnected)) {
      finishedList.current?.querySelectorAll<HTMLElement>(':scope > li.prc-row')[from]?.querySelector<HTMLElement>('.prc-run-link')
        ?.focus();
    }
  }, [waitingOnPage, pageFailed, isOpen, drawnCount, heldCount]);
  const pressMore = (): void => {
    if (waitingOnPage || (pageFailed && shown >= heldCount)) return;
    pressedAt.current = drawnCount;
    setShown((n) => n + FINISHED_FOLD);
  };

  const targetWorker = target === null ? undefined : workerOf(target, byId) ?? undefined;
  const targetPresence = target === null ? 'unknown' : coordinatorPresence(target.claimedBy, coordinatorOf(target, byId), fleetFrameSeen);
  const row = (e: TableRow): ReactNode => (
    <Row key={e.row.run.id} entry={e} nowMs={nowMs} quietMs={quietMs} sessions={byId} tickets={tickets.byRun} ticketWhy={tickets.why}
      suite={suites.get(e.row.run.id)} epicHref={epicHref} onAbandon={setTarget} />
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
                    <ul className="prc-rows" ref={finishedList}>{drawnFinished.map(row)}</ul>
                    {held !== null && held.more === 'failed' && <FailedLine text={CLOSED_FAILED} onRetry={moreClosed} />}
                    {moreToCome && (
                      <Button ref={moreButton} variant="ghost" size="fit" className="prc-more" aria-busy={waitingOnPage}
                        onClick={pressMore}>{showMoreWords(FINISHED_FOLD)}</Button>
                    )}
                  </>
                )}
            </div>
          )}
          <p className="prc-more-said" role="status">{moreSaid !== null && <span key={moreSaid.n}>{moreSaid.text}</span>}</p>
        </div>
      )}
      <AbandonSheet run={target} workspaceChild={abandonChildOf(targetWorker)} coordinatorPresence={targetPresence}
        onClose={() => setTarget(null)} onDone={() => keep.current()} />
    </section>
  );
}
