// The programme page's run reads and the header's run facts (the runs rebuild, Task 19, D-8075; spec 2026-11-04 §8.5, §9.5,
// A55). L4: it reads the fleet store, `GET /api/programmes` and `GET /api/runs/find`, and navigates; the words are
// `runWords.ts`'s, `stuckWords.ts`'s and `ProgrammeCard.tsx`'s. The Runs section that lived here is the Runs & claims tab's
// Runs panel since desktop polish wave 235 (`RunsPanel.tsx`), which draws `useProgrammeRuns`' open and closed runs.
//
// THE HEADER IS A SUPERSET OF THE CARD (D-5545): every element the board's card draws (lamp and word, the one needs-you
// marker, the context line), plus the coordinator and its word, the four wave counts and the pending-close line per reason.
// Closed runs are read through `find`, a page of 50 at a time; a failed read is the Finished fold's alone (o13).
//
// RESUME SITS ONCE, ON THE HEAD (F25), never on a row, and `resumeShown` decides it: the server's verdict on the coordinator,
// with a programme that has no open run counted (D-1146). It needs a run to act on: the newest open run, else the newest
// closed one the closed read returned, so an all-terminal programme offers it once that read has answered.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { FleetSession, ProgrammeRow, RunHit, RunSummary } from '../../../shared/api';
import { coordinatorPresence } from '../fleet/presence';
import { ResumeSheet } from '../fleet/ResumeSheet';
import { resumeHeirs } from '../fleet/resumeHeirs';
import { coordinatorFactWord } from '../fleet/runDetailWords';
import { coordinatorOf, pendingCloseLine, resumeShown } from '../fleet/runWords';
import { motionState } from '../fleet/programmeBoxes';
import { inAppClick } from '../fleet/settingsText';
import { cardWord } from '../fleet/stuckWords';
import { api } from '../lib/api';
import { sessionPath, waitingPath } from '../lib/routes';
import { openRunsOf } from './ledgerWords';
import { GLYPH, cardLine, everyOpenRunStuck } from '../screens/ProgrammeCard';
import { openCards, usePrograms, type CardProgramme, type ProgrammesReader } from '../screens/usePrograms';
import type { FindReader } from '../screens/useRunList';

const readClosed: FindReader = (q) => api.findRuns(q);

/** One page of `find`'s closed runs (desktop polish wave 235: the Finished fold pages by `find`'s `next` cursor). */
export const CLOSED_PAGE = 50;
type Cursor = { beforeAt: number; beforeId: number };
/** The closed runs read so far: not answered, failed, or the runs held with the cursor of the next page (null at the end) and
 *  whether that next page is being read or failed. */
export type ClosedRead =
  | { kind: 'loading' }
  | { kind: 'ok'; runs: readonly RunHit[]; next: Cursor | null; more: 'idle' | 'reading' | 'failed' }
  | { kind: 'failed' };

const cursorOf = (next: unknown): Cursor | null =>
  typeof next === 'object' && next !== null && Number.isFinite((next as Cursor).beforeAt) && Number.isFinite((next as Cursor).beforeId)
    ? { beforeAt: (next as Cursor).beforeAt, beforeId: (next as Cursor).beforeId } : null;

/** The programme's closed runs from `find`, a page of 50 at a time: the first page on arrival and when `key` moves (a run left
 *  the live frame), the next one on `more()`. A re-read keeps the last answer on screen until the new one lands; a failed first
 *  read keeps nothing it cannot draw and says so; a failed next page keeps the pages held and says so beside Show more. */
function useClosedWaves(slug: string, key: string, read: FindReader): { read: ClosedRead; retry: () => void; more: () => void } {
  const [state, setState] = useState<{ slug: string; read: ClosedRead }>({ slug, read: { kind: 'loading' } });
  const [attempt, setAttempt] = useState(0);
  const current = useRef(state);
  current.current = state;
  const epoch = useRef(0);
  useEffect(() => {
    let live = true;
    const mine = ++epoch.current;
    read({ program: slug, scope: 'closed', limit: CLOSED_PAGE }).then(
      (a) => {
        if (!live || mine !== epoch.current) return;
        setState({ slug, read: Array.isArray(a.runs) ? { kind: 'ok', runs: a.runs, next: cursorOf(a.next), more: 'idle' } : { kind: 'failed' } });
      },
      () => { if (live && mine === epoch.current) setState({ slug, read: { kind: 'failed' } }); },
    );
    return () => { live = false; };
  }, [slug, key, attempt, read]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const more = useCallback(() => {
    const held = current.current;
    if (held.slug !== slug || held.read.kind !== 'ok' || held.read.next === null || held.read.more === 'reading') return;
    const { next } = held.read;
    const mine = epoch.current;
    const land = (r: (prev: Extract<ClosedRead, { kind: 'ok' }>) => ClosedRead): void => {
      if (mine !== epoch.current) return;
      setState((s) => (s.slug === slug && s.read.kind === 'ok' ? { slug, read: r(s.read) } : s));
    };
    land((p) => ({ ...p, more: 'reading' }));
    read({ program: slug, scope: 'closed', limit: CLOSED_PAGE, beforeAt: next.beforeAt, beforeId: next.beforeId }).then(
      (a) => land((p) => {
        if (!Array.isArray(a.runs)) return { ...p, more: 'failed' };
        const have = new Set(p.runs.map((r) => r.id));
        return { kind: 'ok', runs: [...p.runs, ...a.runs.filter((r) => !have.has(r.id))], next: cursorOf(a.next), more: 'idle' };
      }),
      () => land((p) => ({ ...p, more: 'failed' })),
    );
  }, [slug, read]);
  return { read: state.slug === slug ? state.read : { kind: 'loading' }, retry, more };
}

/** The injectable readers of the page's two run reads (a test's). */
export interface ProgrammeRunsReaders { programmes?: ProgrammesReader; find?: FindReader }

export interface ProgrammeRunsView {
  /** The programme's open runs, as the live frame has them. */
  readonly open: readonly RunSummary[];
  /** The card the header repeats, or null for a programme with no open run. */
  readonly card: CardProgramme | null;
  /** The programme's row from `GET /api/programmes`, or the one counted from the open runs; null when there is neither. */
  readonly row: ProgrammeRow | null;
  /** Every row `GET /api/programmes` answered (the header's picker), or null before it answers or when it failed. */
  readonly rows: readonly ProgrammeRow[] | null;
  /** Whether `GET /api/programmes` has answered in any way (a list, an older server or a failure), so a null `rows` or `row`
   *  can be told from one not heard yet. It turns true in the render that delivers the rows, and a Refresh does not reset it
   *  (the key documents panel, desktop polish wave 239 fix round 1). */
  readonly programmesAnswered: boolean;
  readonly closed: ClosedRead;
  readonly retryClosed: () => void;
  /** Reads the next page of closed runs, when there is one and none is being read. */
  readonly moreClosed: () => void;
  /** Re-reads what a close or a hand-over changed. */
  readonly reload: () => void;
}

const NONE: readonly RunSummary[] = [];

export function useProgrammeRuns(
  slug: string, live: readonly RunSummary[] | null, readers: ProgrammeRunsReaders = {},
): ProgrammeRunsView {
  const open = useMemo(() => openRunsOf(slug, live ?? NONE), [live, slug]);
  const programmes = usePrograms({
    ...(readers.programmes === undefined ? {} : { read: readers.programmes }), live: live ?? NONE, seen: live !== null,
  });
  const closedKey = open.map((r) => r.id).join(',');
  const closed = useClosedWaves(slug, closedKey, readers.find ?? readClosed);
  const card = open.length === 0 ? null : openCards(open, programmes.answer)[0] ?? null;
  const row = card?.row ?? (programmes.answer?.programmes ?? []).find((p) => p.slug === slug) ?? null;
  const { reload: reloadProgrammes } = programmes;
  const { retry: retryClosed, more: moreClosed } = closed;
  const reload = useCallback(() => { void reloadProgrammes(); retryClosed(); }, [reloadProgrammes, retryClosed]);
  return {
    open, card, row, rows: programmes.answer?.programmes ?? null, programmesAnswered: programmes.state !== 'loading', closed: closed.read,
    retryClosed, moreClosed, reload,
  };
}

/** The newest run the page can act on for the head's Resume: the newest open run, else the newest closed one read. */
function newestRun(view: ProgrammeRunsView): Pick<RunSummary, 'id' | 'program' | 'programTitle' | 'wave' | 'claimedBy' | 'project'> | null {
  const open = [...view.open].sort((a, b) => b.id - a.id)[0];
  if (open !== undefined) return open;
  if (view.closed.kind !== 'ok') return null;
  const closed = [...view.closed.runs].sort((a, b) => b.id - a.id)[0];
  return closed ?? null;
}

/** The head's run facts: the card's elements, the coordinator, the wave counts, a pending-close line per reason, and Resume. */
export function ProgrammeHeadFacts({ view, sessions, fleetFrameSeen, runsHeard, needs, quietMs, paused, nowMs, onResume }: {
  view: ProgrammeRunsView; sessions: readonly FleetSession[]; fleetFrameSeen: boolean; runsHeard: boolean;
  /** The one needs-you source's count for this programme, 0 for none. */
  needs: number; quietMs: number | null; paused: boolean; nowMs: number; onResume: () => void;
}): ReactNode {
  const { row, card, open } = view;
  if (row === null) return null;
  const byId = new Map(sessions.map((s) => [s.id, s] as const));
  const claimant = coordinatorOf({ claimedBy: row.claimedBy }, byId);
  const presence = coordinatorPresence(row.claimedBy, claimant, fleetFrameSeen);
  const word = card === null ? null : cardWord(motionState(row.lastMoveAt, nowMs, quietMs, paused), everyOpenRunStuck(card.open));
  const line = card === null ? '' : cardLine(card, nowMs);
  const coordinatorWord = row.claimedBy === null ? null : coordinatorFactWord(row.coordinatorGone, presence);
  const pending = (row.pendingClose ?? []).map((p) => ({ reason: p.reason, text: pendingCloseLine(p, nowMs) }));
  const target = newestRun(view);
  const resume = target !== null && row.claimedBy !== null
    && resumeShown({ state: open.length > 0 ? 'working' : 'done', ...(row.coordinatorGone === undefined ? {} : { coordinatorGone: row.coordinatorGone }) },
      presence, runsHeard ? open.length > 0 : null);
  const w = row.waves;
  const counts = [`${w.working} working`, `${w.waiting} waiting`, `${w.queued} queued`, `${w.done} done`, ...(w.failed > 0 ? [`${w.failed} failed`] : [])];
  return (
    <div className="pv-facts" data-testid="programme-facts">
      {word !== null && (
        <p className="pv-lamp"><span aria-hidden="true">{GLYPH[word]}</span> <span className="pv-word" data-word={word}>{word}</span></p>
      )}
      {needs > 0 && (
        <a className="pv-marker" href={waitingPath(row.slug)} onClick={inAppClick(waitingPath(row.slug))}>needs you · {needs}</a>
      )}
      {line !== '' && <p className="pv-line">{line}</p>}
      <p className="pv-counts">{counts.join(' · ')}</p>
      {row.claimedBy !== null && (
        <p className="pv-coordinator">
          {'Coordinator: '}
          {claimant === null
            ? <span>{row.claimedBy}</span>
            : <a className="pv-coordinator-link" href={sessionPath(row.claimedBy)} onClick={inAppClick(sessionPath(row.claimedBy))}>{row.claimedBy}</a>}
          {coordinatorWord !== null && <span className="pv-coordinator-word">{` · ${coordinatorWord}`}</span>}
        </p>
      )}
      {pending.map((p) => <p key={p.reason} className="pv-pending" data-reason={p.reason}>{p.text}</p>)}
      {/* "Resume coordinator" since desktop polish wave 234: the header's lifecycle door has a Resume of its own (the programme's). */}
      {resume && <Button variant="ghost" className="pv-resume" aria-label={`Resume the coordinator of programme ${row.slug}`} onClick={onResume}>Resume coordinator</Button>}
    </div>
  );
}

/** The Resume sheet the head opens, for the newest run the page can act on. */
export function HeadResumeSheet({ open, onClose, view, sessions, fleetFrameSeen, title, project }: {
  open: boolean; onClose: () => void; view: ProgrammeRunsView; sessions: readonly FleetSession[]; fleetFrameSeen: boolean;
  title: string; project: string | null;
}): ReactNode {
  const target = open ? newestRun(view) : null;
  const claimedBy = view.row?.claimedBy ?? target?.claimedBy ?? null;
  const run = target === null ? null : { ...target, programTitle: title, claimedBy };
  // The programme's home project when a run names one, else the project of the run the sheet acts on.
  const heirsProject = project ?? target?.project ?? null;
  return (
    <ResumeSheet run={run} heirs={heirsProject === null ? [] : resumeHeirs(sessions, heirsProject, claimedBy, fleetFrameSeen)}
      onClose={onClose} onDone={view.reload} />
  );
}

// The Runs section moved to the Runs & claims tab's Runs panel (`RunsPanel.tsx`, desktop polish wave 235): a table with the
// reviews nested, the Finished fold paged through `useClosedWaves`' `more`, and Abandon still on a stuck row.
