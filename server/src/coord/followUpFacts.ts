// L3 adapter, context Coordination (C5): the follow-up's gatherer (Overlord W2 follow-up plan `docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-follow-up.md`, Task 4, spec §5.4). It reads every open request that has a follow-up clock, and for each one the inputs of
// `followUp.ts`'s two deciders: the owner coordinator's live word, the request's linked runs and their newest acts, their stall
// observations, and the latest movement. It decides nothing: `followUpStreak` and `followUpDue` (L1) rule on what it hands over.
//
// ONE INPUT, ONE TRY. Each input is read in a `try` of its own, so a read that throws is THAT input's `unmeasured`, with its reason,
// and never another's: the owner inputs are independent, and `followUpDue` skips an unmeasured one by name instead of reading it as
// false. An absent live row is `unmeasured` too, never alive (a coordinator the fleet does not show has not been measured dead).
//
// The ports are declared here, by their consumer. `CoordStore` is named only as a type, for its readers. The time is an argument of
// every caller of these functions; nothing here reads a clock.
import type { Rung } from '../../../shared/overlord-ladder.js';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { REQUEST_MOVE_FIELDS, isRequestMove, isRequestState } from '../../../shared/overlordRequests.js';
import type { FollowUpFacts, FollowUpLinkedRun, FollowUpRead, StreakFacts } from './followUp.js';
import type { RequestMoveRow, RequestRow } from './overlordRequestStore.js';
import { parseStallDetail } from './stall.js';
import type { CoordStore } from './store.js';

/** What the gatherer reads: the store's four run readers, and the request store's two (`openRequests`, `movesOf`, bound to the
 *  coordination database by the lane's port). `runsForRequest` is request ids A's reader (another programme's run that carries the
 *  same id is not read); `runLastActAt` is the store's act rule (F7); `runEvents` is read only for stall observations. */
export type FollowUpReadPort = Pick<CoordStore, 'runsForRequest' | 'runLastActAt' | 'runEvents' | 'programmeCoordinator'> & {
  openRequests(): readonly RequestRow[];
  movesOf(id: number): readonly RequestMoveRow[];
};
/** A session's live word from the fleet read model (`idle`, `busy`, `shell`, `dead`, ...), or why it could not be read. */
export type LiveWordPort = (sessionId: string) => { readonly kind: 'measured'; readonly word: string } | { readonly kind: 'unmeasured'; readonly why: string };

/** One stall observation of a linked run: the run, the observation's rung key (its arm and rung, never its epoch) and when. */
export interface StallObservation { readonly runId: number; readonly rung: string; readonly at: number }

/** One request with everything the lane asks of the deciders. `due` lacks the three facts the lane fills after the streak's stamps:
 *  `nudges` and `followUpAt` (the stamped ones) and `stallRepeated` (read from `stalls` since the stamped movement mark). */
export interface FollowUpGathered {
  readonly row: RequestRow;
  readonly streak: StreakFacts;
  readonly stalls: FollowUpRead<readonly StallObservation[]>;
  readonly due: Omit<FollowUpFacts, 'nudges' | 'followUpAt' | 'stallRepeated'>;
}

/** The reasons an input is unmeasured here, in words (the lane's log never repeats a store's message). */
const WHY = {
  noOwner: 'the request has no owner',
  noCoordinator: 'the owner has no coordinator',
} as const;

const unmeasured = <T>(why: string): FollowUpRead<T> => ({ kind: 'unmeasured', why });

/** One read in its own `try`: the value, or the thrown reason as that input's `unmeasured`. */
function attempt<T>(read: () => T): FollowUpRead<T> {
  try { return { kind: 'measured', value: read() }; } catch (e) { return unmeasured(e instanceof Error ? e.message : String(e)); }
}

const isTerminalRun = (state: string): boolean => (TERMINAL_RUN_STATES as readonly string[]).includes(state);

/** A move is movement when it changes the state, or may change the owner (a move that may set `owner`: a route, a re-relay or a
 *  route elsewhere), by any actor. A self-loop that sets neither (`counter`, `answer-recorded`) is not (FU6, F6). */
const isMovementMove = (m: RequestMoveRow): boolean =>
  m.fromState !== m.toState || (isRequestMove(m.move) && REQUEST_MOVE_FIELDS[m.move].includes('owner'));

function coordinatorDeadOf(row: RequestRow, read: FollowUpReadPort, live: LiveWordPort): FollowUpRead<boolean> {
  // A request with no owner reads nothing here: `followUpDue` never asks for this input before it asks `not-routed`.
  if (row.owner === null || row.state === 'received' || row.state === 'declined') return unmeasured(WHY.noOwner);
  const owner = row.owner;
  const coordinator = attempt(() => read.programmeCoordinator(owner));
  if (coordinator.kind === 'unmeasured') return coordinator;
  if (coordinator.value === null) return unmeasured(WHY.noCoordinator);
  const id = coordinator.value;
  const word = attempt(() => live(id));
  if (word.kind === 'unmeasured') return word;
  return word.value.kind === 'unmeasured' ? unmeasured(word.value.why) : { kind: 'measured', value: word.value.word === 'dead' };
}

/** Every request with a follow-up clock, with the decider inputs of each. A failed `openRequests` throws to the lane (the pass is
 *  skipped); a row whose stored state this build cannot name is skipped, since the deciders take a `RequestState`. */
export function followUpFactsOf(read: FollowUpReadPort, live: LiveWordPort, rung: FollowUpRead<Rung>, laneCadenceMs: number): readonly FollowUpGathered[] {
  const gathered: FollowUpGathered[] = [];
  for (const row of read.openRequests()) {
    if (row.followUpAt === null || !isRequestState(row.state)) continue;
    const state = row.state;
    const owner = row.owner;
    const linkedRuns = owner === null ? unmeasured<readonly FollowUpLinkedRun[]>(WHY.noOwner)
      : attempt(() => read.runsForRequest(row.id, owner).map((run): FollowUpLinkedRun => ({
        open: !isTerminalRun(run.state), lastActAt: read.runLastActAt(run.id) ?? run.openedAt })));
    const stalls = owner === null ? unmeasured<readonly StallObservation[]>(WHY.noOwner)
      : attempt(() => read.runsForRequest(row.id, owner).flatMap((run) => read.runEvents(run.id).flatMap((e) => {
        const n = parseStallDetail(e.detail);
        return n === null ? [] : [{ runId: run.id, rung: `${n.arm}:${n.rung}`, at: e.at }];
      })));
    // The latest movement: a state- or owner-changing move of this request by any actor, or a linked run's newest ACT (the act rule,
    // never a raw event, never the opening time), so a stall rung the watch records never resets the streak it escalates.
    const movement = attempt((): number | null => {
      let latest: number | null = null;
      const seen = (at: number | null): void => { if (at !== null && (latest === null || at > latest)) latest = at; };
      for (const m of read.movesOf(row.id)) if (isMovementMove(m)) seen(m.at);
      if (owner !== null) for (const run of read.runsForRequest(row.id, owner)) seen(read.runLastActAt(run.id));
      return latest;
    });
    gathered.push({
      row,
      streak: { state, followUpAt: row.followUpAt, movedAt: row.movedAt, movement, newsAt: row.lastNewsAt, newsSeenAt: row.newsSeenAt,
        newsResets: row.newsResets },
      stalls,
      due: { state, rung, rungUnmeasuredSince: row.rungUnmeasuredSince, laneCadenceMs, coordinatorDead: coordinatorDeadOf(row, read, live),
        linkedRuns },
    });
  }
  return gathered;
}

/** Whether one stall rung was recorded twice for one linked run after `since` (the streak's movement mark; null counts them all):
 *  `followUpDue`'s `stallRepeated`. An unmeasured read stays unmeasured. */
export function stallRepeatedSince(stalls: FollowUpRead<readonly StallObservation[]>, since: number | null): FollowUpRead<boolean> {
  if (stalls.kind === 'unmeasured') return stalls;
  const counts = new Map<string, number>();
  for (const s of stalls.value) {
    if (since !== null && s.at <= since) continue;
    const key = `${s.runId} ${s.rung}`;
    const n = (counts.get(key) ?? 0) + 1;
    if (n >= 2) return { kind: 'measured', value: true };
    counts.set(key, n);
  }
  return { kind: 'measured', value: false };
}
