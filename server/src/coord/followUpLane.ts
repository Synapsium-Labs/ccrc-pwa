// L4 delivery, context Coordination (C5): the follow-up lane (Overlord W2 follow-up plan `docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-follow-up.md`, Task 5, spec §5.4). One pass a minute (the `followUps` row of `LANE_SCHEDULE`): it asks `followUpFactsOf` for each
// open request's inputs, `followUpStreak` for the streak's stamps and `followUpDue` for the action, and acts on the answer through the
// request store's two writers: `recordFollowUpInTx` (the bookkeeping: a follow-up, a stamp, a re-time) and `planRequestMoveInTx` then
// `applyRequestMoveInTx` (the server's move to `needs-you`, with no act). DECIDE IN L1, ACT IN L4: this file compares no request state
// and no rung itself; every branch is on what a decider answered.
//
// WHAT IT NEVER DOES: send mail, push the operator, write an act row or raise an item (index question 28: before W3 a move to
// `needs-you` is the whole act). The Overlord's `nudge-owner` is its own act through the relay door; it reads `nudges` and never
// writes it. EACH ROW IS ONE TRANSACTION of its own. Every bookkeeping write re-checks the row as it was read (`followUpAt`,
// `nudges`, `revision`), so a row a door moved meanwhile is left for the next pass, a refused or stale write is that row's alone, and
// a pass a restart repeats writes once. The move to `needs-you` re-checks the revision only (`planRequestMoveInTx` takes one
// `expectRevision`). That is enough today: one pass gathers and acts in one synchronous call, with no `await` between the read and
// the write, so nothing else writes the row in between (review 4305 F7). A log line carries ids, words and counts, never a
// request's text.
//
// The pass's `now` is an argument (the caller reads `Clock.wall()` once); nothing here reads a clock.
import type { DatabaseSync } from 'node:sqlite';
import type { Rung } from '../../../shared/overlord-ladder.js';
import {
  followUpDue, followUpStreak, nextFollowUpAt, rungStampFrom, spreadAfterBoot, type FollowUpFacts, type FollowUpRead, type StreakStamps,
} from './followUp.js';
import {
  followUpFactsOf, stallRepeatedSince, type FollowUpGathered, type FollowUpReadPort, type LiveWordPort,
} from './followUpFacts.js';
import type { LadderRead } from './overlordLadderRead.js';
import {
  applyRequestMoveInTx, movesOf, openRequests, planRequestMoveInTx, recordFollowUpInTx, type FollowUpWrite, type RequestRow,
} from './overlordRequestStore.js';
import { isRequestState } from '../../../shared/overlordRequests.js';
import type { CoordStore } from './store.js';
import { tx } from './tx.js';

/** What the lane runs on: the coordination database (its transactions), the gatherer's readers and the Overlord's effective rung. */
export interface FollowUpLanePort {
  readonly db: DatabaseSync;
  readonly read: FollowUpReadPort;
  /** The Overlord's effective rung, read once per pass: measured, or why the ladder could not be read. */
  rung(): FollowUpRead<Rung>;
}

/** The server's actor id on the moves this lane writes (a request move row names its actor). */
const FOLLOW_UP_ACTOR_ID = 'server';

/** The port over the one coordination store: its readers, `db` for the transactions, and the composed ladder read the root already
 *  builds (`ladderRead`'s answer: `measured` with the effective rung, or `unmeasured` with a reason). */
export function followUpLanePortOf(i: { readonly coord: Pick<CoordStore, 'db' | 'runsForRequest' | 'runLastActAt' | 'runEvents' | 'programmeCoordinator'>;
  readonly ladder: () => LadderRead }): FollowUpLanePort {
  const { coord } = i;
  return {
    db: coord.db,
    read: {
      runsForRequest: (id, program) => coord.runsForRequest(id, program), runLastActAt: (id) => coord.runLastActAt(id),
      runEvents: (id) => coord.runEvents(id), programmeCoordinator: (program) => coord.programmeCoordinator(program),
      openRequests: () => openRequests(coord.db), movesOf: (id) => movesOf(coord.db, id),
    },
    rung: () => {
      try {
        const r = i.ladder();
        return r.kind === 'measured' ? { kind: 'measured', value: r.effective.rung } : { kind: 'unmeasured', why: r.why };
      } catch (e) { return { kind: 'unmeasured', why: e instanceof Error ? e.message : String(e) }; }
    },
  };
}

type FollowUpSet = { -readonly [K in keyof FollowUpWrite['set']]: FollowUpWrite['set'][K] };

/** The streak's stamps that differ from the row, as the columns to write: a reset's `nudges` 0, the movement mark, the news mark, the
 *  news count and a clock pushed later. Nothing that already stands. */
function stampDiff(row: RequestRow, stamps: StreakStamps): FollowUpSet {
  const set: FollowUpSet = {};
  if (stamps.nudgesReset && row.nudges !== 0) set.nudges = 0;
  if (stamps.movedAt !== null && stamps.movedAt !== row.movedAt) set.movedAt = stamps.movedAt;
  if (stamps.newsSeenAt !== null && stamps.newsSeenAt !== row.newsSeenAt) set.newsSeenAt = stamps.newsSeenAt;
  if (stamps.newsResets !== row.newsResets) set.newsResets = stamps.newsResets;
  if (stamps.followUpAt !== null && stamps.followUpAt !== row.followUpAt) set.followUpAt = stamps.followUpAt;
  return set;
}

export interface PassInput {
  readonly port: FollowUpLanePort;
  readonly live: LiveWordPort;
  readonly laneCadenceMs: number;
  readonly now: number;
  /** One log line: ids, words and counts. */
  readonly warn: (line: string) => void;
}

/** One request's one transaction. Answers nothing: a refusal is logged, and the row is left for the next pass. */
function actOnRow(p: PassInput, g: FollowUpGathered): void {
  const { db } = p.port;
  const row = g.row;
  const stamps = followUpStreak(g.streak);
  const nudges = stamps.nudgesReset ? 0 : row.nudges;
  // The unreadable ladder's stamp this pass starts from: the decider's rule (F4, F6), and the one the decider then reads.
  const since = rungStampFrom({ rung: g.due.rung, stamp: row.rungUnmeasuredSince, streakReset: stamps.nudgesReset });
  const facts: FollowUpFacts = {
    ...g.due, nudges, followUpAt: stamps.followUpAt, rungUnmeasuredSince: since, stallRepeated: stallRepeatedSince(g.stalls, stamps.movedAt),
  };
  const action = followUpDue(facts, p.now);
  const expect = { followUpAt: row.followUpAt, nudges: row.nudges, revision: row.revision };
  const record = (set: FollowUpSet): void => {
    const done = recordFollowUpInTx(db, { id: row.id, expect, set });
    if (!done.ok) p.warn(`ccrc-server: follow-up of request ${row.id} not recorded (${done.why})`);
  };
  tx(db, () => {
    if (action.kind === 'follow-up') {
      const set: FollowUpSet = { ...stampDiff(row, stamps), nudges: nudges + 1, followedUpAt: p.now, followUpReason: action.reason,
        newsResets: stamps.newsResets };
      const next = nextFollowUpAt(g.due.state, p.now);
      if (next !== null) set.followUpAt = next;
      if (since !== row.rungUnmeasuredSince) set.rungUnmeasuredSince = since;
      record(set);
    } else if (action.kind === 'needs-you') {
      const plan = planRequestMoveInTx(db, { id: row.id, move: 'needs-you', actor: 'server', actorId: FOLLOW_UP_ACTOR_ID, at: p.now,
        expectRevision: row.revision, reason: action.reason, promiseAt: null, set: {} });
      if (!plan.ok) { p.warn(`ccrc-server: follow-up of request ${row.id} not moved (${plan.why})`); return; }
      applyRequestMoveInTx(db, plan.plan, null);
    } else if (action.kind === 'hold') {
      const set = stampDiff(row, stamps);
      const stamp = action.stampSince ?? since;
      if (stamp !== row.rungUnmeasuredSince) set.rungUnmeasuredSince = stamp;
      if (Object.keys(set).length > 0) record(set);
    } else {
      const set = stampDiff(row, stamps);
      if (since !== row.rungUnmeasuredSince) set.rungUnmeasuredSince = since;
      if (Object.keys(set).length > 0) record(set);
    }
  });
}

/** One pass: the rung is read once, every open request with a clock is gathered, and each is acted on in a transaction of its own.
 *  A failed gather throws to the lane's catch (the pass is skipped); a row that throws is that row's alone. */
export function runFollowUpPass(p: PassInput): void {
  const gathered = followUpFactsOf(p.port.read, p.live, p.port.rung(), p.laneCadenceMs);
  for (const g of gathered) {
    try { actOnRow(p, g); } catch { p.warn(`ccrc-server: follow-up of request ${g.row.id} failed and was left for the next pass`); }
  }
}

/** One watcher's runner (FU9; review 4305 F5): the boot pass once, then the pass, on each tick. The boot is marked done only after
 *  its pass returns, so a boot pass whose read throws runs again on the next tick, and no pass runs before it has. */
export function followUpRunner(): (p: PassInput) => void {
  let booted = false;
  return (p) => {
    if (!booted) { runFollowUpBootPass({ port: p.port, bootAt: p.now, warn: p.warn }); booted = true; }
    runFollowUpPass(p);
  };
}

/** FU9, after a server gap: every request whose follow-up came due by the boot is re-timed, spread after it; one not yet due keeps its
 *  time. The re-time is no follow-up: `nudges` stays. One transaction a row, each write expecting the row as read. */
export function runFollowUpBootPass(p: { readonly port: FollowUpLanePort; readonly bootAt: number; readonly warn: (line: string) => void }): void {
  const rows = p.port.read.openRequests().filter((r) => r.followUpAt !== null && isRequestState(r.state));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const timed = spreadAfterBoot(rows.map((r) => ({ id: r.id, followUpAt: r.followUpAt! })), p.bootAt);
  for (const t of timed) {
    const row = byId.get(t.id)!;
    try {
      tx(p.port.db, () => {
        const done = recordFollowUpInTx(p.port.db, { id: row.id, expect: { followUpAt: row.followUpAt, nudges: row.nudges, revision: row.revision },
          set: { followUpAt: t.followUpAt } });
        if (!done.ok) p.warn(`ccrc-server: boot re-time of request ${row.id} not recorded (${done.why})`);
      });
    } catch { p.warn(`ccrc-server: boot re-time of request ${row.id} failed`); }
  }
}
