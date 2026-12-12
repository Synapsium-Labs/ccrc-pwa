// L4 delivery, context C3 (Session Conversation): the renewal act's acts (Overlord spec §3.3.11 H12 and H13, §3.6 H2; W1a
// renewal act Task 4). `runRenewalActs` takes the acts a live generations pass planned (`generationsPass`'s `planned`) and
// carries them out through the `SessionHost` port, the system mail, the ledger and the store. It decides nothing: which
// acts a step asks for is `actsOfStep`'s, which try a `renew` is owed is `renewOwed`'s, and what `renew`'s answer means is
// `renewAnswerEvent`'s (all `renewalFeed.ts`, L1); what that answer does to the generation is `generationStep`'s.
//
// It is called ONLY while `continuity` is live: in shadow the pass records its steps and plans nothing (the caller's
// `continuity` check and the pass's `live` are the same read). Its store writes are the lane's own, made between the pass and
// the next one, on rows re-read after each await, so the lane stays the one synchronous writer of `continuity_generations`.
//
// RENEW IS IDEMPOTENT ON (generation, try). Before any retry (try 2 on) the receipt's second half is read: a start recorded
// since the generation's own start ends the retry (the next pass's start batch mints the next generation from it). Then
// the call is claimed in `continuity_renew_calls` BEFORE it is made, so neither a second pass nor a restart can make it again
// (slug renew-calls-claimed-first); a claim that was already taken is skipped. The checkpoint is sealed just before the call,
// with the handover note if one arrived (slug checkpoint-sealed-at-renew). The answer is recorded on the claim and fed to the
// machine as one event; a `renew` that step asks for is NOT made here: it is owed on the next pass, after its receipt read.
//
// THE CALL'S TURNS (wave 360, after the roll's D-7541 and D-7552). The claim and the seal run in one turn of the coordination
// serialiser and then the session's queue (`RenewTurns.locked`); that turn re-reads nothing, so they can land on a row a door
// ended while the act waited for the serialiser. The call runs in a turn of its own: on the session's queue only, or on the
// serialiser too for a role `renewCallHoldsSerialiser` (L1) names, the Overlord. In that same turn, just before the call, the
// generation row and this episode's claim rows are read again (`preCallVerdict`, L1); nothing else is (the roll's re-ask
// reads the session's own state, this one does not: a send between the turns is left to ccd's `session-busy`). A held call
// is not made: its claim is answered `refused` (`heldCallAnswer`, L1), and the try is fed to the machine as a ccd refusal
// is when `heldCallFeeds` says so, keyed to the held try, so a generation that ended or moved to another try is left alone.
// So a door on the serialiser no longer waits for a coordinator's call, up to the runner's 300 s.
//
// Every other act is single-shot: the first prompt and the card re-nudge are one `deliver` each (a refusal is logged, and
// `carded`'s nudge point gives a second chance; the first prompt re-reads its generation first and is typed only while that
// generation is still the live `carded` one, and not after the designation's own start typed it, wave 357), the handover ask and the spot-probe notice are system mail that the mail
// store keeps from being queued twice while one is outstanding (the start round's notice too, which is also sent once a round
// in this process, its memo), and the degraded item is raised once per stay: the
// lane plans it on every pass while the generation stays degraded and no item stands for this stay (review 2149 F3), and it
// is raised only while `renewalItemStanding` (L1) still answers none: no item for the generation was raised in this stay, in
// any state, and none of an earlier stay is still open or was closed during this one. So an item the operator ticked or
// dismissed, or the coordinator withdrew, is not raised again until the generation degrades anew, across restarts too
// (wave 352: the memo below is this process's alone, so before it a restart raised the answered item again). A generation
// the item cannot be raised for (no claimed programme, a role with none) is logged once per generation in this process.
import type { CoordStore } from '../coord/store.js';
import type { ItemReachOf } from '../coord/pushOutboxStore.js';
import { newestClaimedWorkRuns } from '../coord/bindingReads.js';
import { assembleCheckpoint, CHECKPOINT_RULINGS_MAX } from './checkpoint.js';
import { genExpectOf, genViewOf, type GenRow } from './continuityStore.js';
import { generationStep, type GenEvent } from './generationMachine.js';
import type { ActTarget, PlannedAct } from './generationsLane.js';
import {
  FIRST_PROMPT_OF_ROLE, RENEWAL_HANDOVER_SUBJECT, RENEWAL_ITEM_HOME, RENEWAL_MAIL_OF_ROLE, SPOT_PROBE_SUBJECT, actsOfStep, answerActs, handoverInRenewal,
  itemAboutOf, itemStandsWords, itemsToSettle, renewAnswerEvent, renewalItemPrefix, renewalItemProgramme, renewalItemStanding, type ItemAbout, type RenewalAct,
  type SealWindow,
} from './renewalFeed.js';
import {
  heldCallAnswer, heldCallFeeds, preCallVerdict, refusedBeforeCallEvent, renewCallHoldsSerialiser, type BeforeRenewAnswer, type HeldCall,
} from './renewalPreCall.js';
import type { RenewResult, SessionHost } from './sessionHost.js';
import type { AttemptAction, DesignationRead, SettleFact } from '../../../shared/overlord-designation.js';

/** The renewal item's title (`renewalItemPrefix` and the reason). */
export const degradedItemTitle = (sessionId: string, n: number, why: string, about?: ItemAbout): string =>
  `${renewalItemPrefix(sessionId, n, about)}: ${why}`;

/** The store members the acts reach, declared by this consumer. */
export type RenewalActsCoord = Pick<CoordStore, 'liveGenerations' | 'stepGeneration' | 'setHoldOff' | 'claimRenewCall'
  | 'answerRenewCall' | 'renewCallsOf' | 'putCheckpoint' | 'liveNotes' | 'handoverOf' | 'checkpointedEntryOf' | 'renewEpisodeBefore' | 'rulingRowsOf' | 'itemsTitledFrom' | 'raiseItem'
  | 'moveItem' | 'bindingRunsOf' | 'run'>;

/** The renew act's turns (wave 360), declared by this consumer: the wiring builds them from the coordination serialiser and the
 *  session's queue, and decides nothing (which role's call keeps the serialiser is `renewCallHoldsSerialiser`'s). */
export interface RenewTurns {
  /** The serialiser, then the session's queue: the claim and the seal. */
  locked<T>(sessionId: string, fn: () => Promise<T>): Promise<T>;
  /** The session's queue, behind the serialiser when `holdSerialiser`: the pre-call re-read and the call, in one turn. */
  call<T>(sessionId: string, holdSerialiser: boolean, fn: () => Promise<T>): Promise<T>;
}

export interface RenewalActsDeps {
  readonly coord: RenewalActsCoord;
  readonly host: SessionHost;
  /** Queue one system mail from the operator's role to a session; false when it was not queued (one is outstanding). */
  readonly mail: (toId: string, subject: string, body: string) => boolean;
  readonly now: () => number;
  readonly log: (line: string) => void;
  /** What this process already did once, kept by the caller across passes: an item raised for a generation's stay in its
   *  state, and a generation logged as having no programme to raise one on. A memo, never a decision's durable state. */
  readonly memo?: Set<string>;
  /** Write the session's `precompact` route field (the renewal hand-offs, Task 6), through `CCD_ARGV.routeSet`. Absent: the
   *  field is not written, and the act is skipped and logged. */
  readonly routePrecompact?: (sessionId: string, value: 'refuse' | 'allow') => Promise<PrecompactWrite>;
  /** The write-set step before each `renew` of the Overlord (designation B, plan Task 10): the route record's class, set and
   *  ordered list written again from the designation. Asked before the call is claimed; `ok: false` claims nothing and makes no
   *  call, and (wave 361) the try is fed to the machine keyed to that try (`refusedBeforeCallEvent`): a lasting refusal degrades
   *  the generation once, a passing one goes back as a ccd refusal does. Never asked for another role. Absent: no step (a test,
   *  a box with no designation). */
  readonly beforeRenew?: (t: ActTarget) => Promise<BeforeRenewAnswer>;
  /** Did the designation's own Create or Restart type the Overlord's first prompt into this generation within its pending window
   *  (wave 357, fix B and fix round 1, F3; `overlordStartSteps.ts#recordFirstPrompts`)? Then the mint's first prompt is not typed
   *  again. Absent: never (a test, a box with no designation). */
  readonly designationPrompted?: (sessionId: string, genId: number) => boolean;
  /** The renew act's turns (the header). Absent: each step runs as it is, in the same order (a test with no serialiser). */
  readonly turns?: RenewTurns;
}

/** The deadline sweep's port (designation B, plan Task 7), declared by its consumer: the composition root builds it from the
 *  settle step (`settleLoads`, `settleFactOf`), the designation store's `failPending` and the one owed-stop drain, each on the
 *  coordination serialiser. `facts` is the read the lane's decider takes; the three acts are what it can answer. */
export interface OverlordAttemptPort {
  facts(): Promise<{ readonly read: DesignationRead; readonly settle: SettleFact }>;
  /** The settle step again, from the pending body's stored report; answers what the settle did. */
  resettle(sessionId: string, startId: number): Promise<{ readonly act: string }>;
  /** `failPending(id, outcome, at, true)`, then the drain; `changed` is false when it was no longer pending. */
  expire(sessionId: string, outcome: Extract<AttemptAction, { kind: 'expire' }>['outcome']): Promise<{ readonly changed: boolean }>;
  /** The owed-stop drain over these ids. */
  drain(ids: readonly string[]): Promise<{ readonly stopped: readonly string[]; readonly owed: readonly string[] }>;
}

/** The watcher's one port into the designation (designation B): the attempt port, and the write-set step bound as `beforeRenew`. */
export type OverlordLanePort = OverlordAttemptPort & {
  beforeRenew(sessionId: string): Promise<BeforeRenewAnswer>;
  /** The start lane's pass (`coord/overlordStartPass.ts#startPassOf`; auto-start PR 2 Task 9 recorded only, PR 3 Task 8 acts): it
   *  records the pass and starts, rebinds, restarts or arms under the start consent. `itemReach` is the watcher's item reach, so the
   *  item its stop raises pushes once. Absent: no pass (a test port, a server with no consent store wired). */
  readonly startPass?: (itemReach?: ItemReachOf) => Promise<unknown>;
  /** The designation's own first prompts (wave 357, fix B), as `RenewalActsDeps.designationPrompted` reads them. Absent: none. */
  readonly designationPrompted?: (sessionId: string, genId: number) => boolean;
};

/** Run the start lane's pass once a generations sweep, after the attempt action, with the watcher's item reach. A pass that throws
 *  is logged in one line and never thrown, so the sweep goes on. */
export async function runOverlordStartPass(port: Pick<OverlordLanePort, 'startPass'>, log: (line: string) => void, itemReach?: ItemReachOf): Promise<void> {
  if (port.startPass === undefined) return;
  try {
    await port.startPass(itemReach);
  } catch (e) {
    log(`ccrc-server: overlord start lane: the pass failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Run the pass's one attempt action through the port, live only (the caller's `pass.live`), and log what it did, so each retry
 *  of a lost or stale settle is in the log (sandbox B's carried constraint). A port that throws is logged, never thrown. */
export async function runOverlordAttempt(port: OverlordAttemptPort, a: AttemptAction, log: (line: string) => void): Promise<void> {
  try {
    switch (a.kind) {
      case 'none': return;
      case 'resettle': {
        const r = await port.resettle(a.sessionId, a.startId);
        log(`ccrc-server: overlord attempt: settled ${a.sessionId} again from start ${a.startId}: ${r.act}`);
        return;
      }
      case 'expire': {
        const r = await port.expire(a.sessionId, a.outcome);
        log(`ccrc-server: overlord attempt: ${a.sessionId} ${r.changed ? 'failed' : 'was no longer pending at'} its deadline (${a.outcome})`);
        return;
      }
      case 'drain': {
        const r = await port.drain(a.ids);
        if (r.owed.length > 0) log(`ccrc-server: overlord attempt: ${r.owed.join(', ')} still owed a stop`);
        return;
      }
      default: { const never: never = a; return never; }
    }
  } catch (e) {
    log(`ccrc-server: overlord attempt: ${a.kind} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** `routePrecompact`'s answers: written, refused by ccd, no answer, or a ccd with no `route` verb. */
export type PrecompactWrite =
  | { readonly kind: 'written' } | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'unreachable'; readonly detail: string } | { readonly kind: 'capability-missing' };

/** What one run of the acts did, by act. */
export interface ActsResult {
  readonly renewed: number; readonly delivered: number; readonly mailed: number; readonly raised: number;
  /** Renewal items settled by a late proof (wave 356). */
  readonly settled: number;
  readonly skipped: number; readonly failed: number;
}

/** Take every planned act, in order. Each act's failure is logged and counted; it never stops the others. */
export async function runRenewalActs(deps: RenewalActsDeps, planned: readonly PlannedAct[]): Promise<ActsResult> {
  const r = { renewed: 0, delivered: 0, mailed: 0, raised: 0, settled: 0, skipped: 0, failed: 0 };
  for (const p of planned) await actOnce(deps, p.target, p.act, r);
  return r;
}

/** One act whose failure is logged and counted, so it never stops the acts after it (a step's hold-off after its item). */
async function actOnce(deps: RenewalActsDeps, t: ActTarget, a: RenewalAct, r: Counts): Promise<void> {
  try {
    await act(deps, t, a, r);
  } catch (e) {
    r.failed += 1;
    deps.log(`ccrc-server: renewal: ${a.kind} for ${t.sessionId} n=${t.n} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

type Counts = { renewed: number; delivered: number; mailed: number; raised: number; settled: number; skipped: number; failed: number };

async function act(deps: RenewalActsDeps, t: ActTarget, a: RenewalAct, r: Counts): Promise<void> {
  const say = (line: string): void => deps.log(`ccrc-server: renewal: ${t.sessionId} n=${t.n}: ${line}`);
  switch (a.kind) {
    case 'renew': return renew(deps, t, a.try, r, say);
    case 'first-prompt': case 'renudge-card': {
      // Wave 357, fix B: the first prompt is typed only into the generation that is still the identity's live carded one
      // (a later start may have ended it since the pass planned it), and never after the designation's own Create or Restart
      // typed it into the same session (X4).
      if (a.kind === 'first-prompt') {
        const now = reread(deps, t.genId);
        if (now.kind === 'unread') { r.failed += 1; say(`the first prompt was not typed: the generation could not be read (${now.detail})`); return; }
        if (now.kind === 'gone' || now.g.state !== 'carded') { r.skipped += 1; say('the first prompt was not typed: the generation is no longer the live carded one'); return; }
        if (deps.designationPrompted?.(t.sessionId, t.genId) === true) { r.skipped += 1; say('the first prompt was not typed: the designation\'s own start sent it'); return; }
      }
      const d = await deps.host.deliver(t.sessionId, FIRST_PROMPT_OF_ROLE[t.role]);
      if (d.kind === 'sent') r.delivered += 1;
      else { r.failed += 1; say(`the ${a.kind} was not delivered (${d.kind === 'refused' ? d.reason : d.detail})`); }
      return;
    }
    case 'ask-handover': return mailOnce(deps, t, RENEWAL_HANDOVER_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].handover, r, say);
    case 'spot-probe': return mailOnce(deps, t, SPOT_PROBE_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].spotProbe, r, say);
    // The start probe race (wave 350): the lane plans it on every pass while the round stands unanswered (`startNoticeOf`), so
    // it is taken once a round in this process; one still outstanding says the same, so that round is not mailed later either.
    // The round is remembered only once the mail call returns, as `raiseDegraded` remembers its item: a write that throws is
    // logged failed and the next pass tries again (review 5311 F3).
    case 'start-probe': {
      const key = `start-probe:${t.genId}:${a.roundId}`;
      if (deps.memo?.has(key) === true) { r.skipped += 1; return; }
      mailOnce(deps, t, SPOT_PROBE_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].spotProbe, r, say);
      deps.memo?.add(key);
      return;
    }
    case 'assemble-checkpoint': {
      const line = sealLine(seal(deps, t), '');
      if (line !== null) { r.failed += 1; say(line); }
      return;
    }
    case 'raise-item': return raiseDegraded(deps, t, a, r, say);
    case 'settle-item': return settleDegraded(deps, t, a, r, say);
    case 'set-hold-off': {
      const now = reread(deps, t.genId);
      if (now.kind === 'unread') { r.failed += 1; say(`the hold-off could not be set: the generation could not be read (${now.detail})`); return; }
      if (now.kind === 'gone') { r.failed += 1; say('the hold-off could not be set: the generation is no longer live'); return; }
      if (!deps.coord.setHoldOff(now.g.id, genExpectOf(now.g)).changed) { r.failed += 1; say('the hold-off could not be set'); }
      return;
    }
    case 'precompact-field': {
      if (deps.routePrecompact === undefined) { r.skipped += 1; say('the precompact field was not written: no route writer'); return; }
      const w = await deps.routePrecompact(t.sessionId, a.value);
      if (w.kind !== 'written') {
        r.failed += 1;
        say(`precompact=${a.value} was not written (${w.kind}${'reason' in w ? `: ${w.reason}` : 'detail' in w ? `: ${w.detail}` : ''})`);
      }
      return;
    }
    default: { const never: never = a; return never; }
  }
}

/** The generation as it stands now: `live`, `gone` when it is no longer live, or `unread` when the store could not be read, which
 *  says nothing about the generation (wave 357 fix round 1, F4: one null for both put a false cause on an unreadable store). */
type Reread = { readonly kind: 'live'; readonly g: GenRow } | { readonly kind: 'gone' } | { readonly kind: 'unread'; readonly detail: string };
function reread(deps: RenewalActsDeps, genId: number): Reread {
  const rows = deps.coord.liveGenerations();
  if (!rows.ok) return { kind: 'unread', detail: rows.detail };
  const g = rows.rows.find((x) => x.id === genId);
  return g === undefined ? { kind: 'gone' } : { kind: 'live', g };
}

async function renew(deps: RenewalActsDeps, t: ActTarget, tryN: number, r: Counts, say: (l: string) => void): Promise<void> {
  if (tryN > 1) {
    const receipt = await deps.host.receipt(t.sessionId, t.startId);
    if (receipt.kind === 'started') { r.skipped += 1; say(`try ${tryN} not made: start ${receipt.startId} is recorded`); return; }
    if (receipt.kind === 'unreadable') { r.skipped += 1; say(`try ${tryN} waits: the receipt could not be read (${receipt.detail})`); return; }
  }
  // Designation B (Task 10): the Overlord's route record is written again before the call is claimed; a refusal claims nothing.
  // Wave 361: the refused try is fed to the machine, keyed to that try as a held call is, so it never waits out the clearing
  // deadline and asks for another handover: a lasting refusal degrades once (its item carries the refusal's words), a passing
  // one goes back as a ccd refusal does.
  if (t.role === 'overlord' && deps.beforeRenew !== undefined) {
    const w = await deps.beforeRenew(t);
    if (!w.ok) {
      r.failed += 1;
      say(`try ${tryN} not made: ${w.step} refused before it${w.lasting ? ', lasting' : ''} (${w.detail})`);
      await feedEvent(deps, t, tryN, refusedBeforeCallEvent(w), undefined, r, say);
      return;
    }
  }
  const key = { generationId: t.genId, episode: t.episode, try: tryN };
  const turns = deps.turns;
  // 1. The claim and the seal, on the serialiser and the session's queue (the header).
  const claim = await (turns === undefined ? claimAndSeal(deps, t, key, say) : turns.locked(t.sessionId, async () => claimAndSeal(deps, t, key, say)));
  if (!claim.ok) { r.failed += 1; say(`try ${tryN} not made: its claim could not be written`); return; }
  if (!claim.claimed) { r.skipped += 1; return; }
  // 2. The generation and the claim read again, then the call, in ONE turn of the session's queue (behind the serialiser only
  // for the role that keeps it), so whatever ran on either between the claim and here is seen beside the call.
  const callTurn = async (): Promise<{ readonly called: true; readonly answer: RenewResult } | { readonly called: false; readonly held: HeldCall }> => {
    const v = preCallVerdict({ ...t, try: tryN }, reread(deps, t.genId), deps.coord.renewCallsOf(t.genId, t.episode));
    if (!v.go) return { called: false, held: v };
    return { called: true, answer: await deps.host.renew(t.sessionId, t.n) };
  };
  const turn = await (turns === undefined ? callTurn() : turns.call(t.sessionId, renewCallHoldsSerialiser(t.role), callTurn));
  if (!turn.called) {
    // Held (fix round 1, F1, F4, F5): the claim answered `refused`, then the try fed as a ccd refusal is, when the rule says so.
    // One count for the act: failed when a read or a write failed on the way, else skipped.
    say(`try ${tryN} not made: ${turn.held.detail}`);
    const answer = heldCallAnswer(turn.held);
    const written = deps.coord.answerRenewCall(key, answer.kind);
    if (!written.ok) say(`try ${tryN}'s claim could not be answered: it stays unanswered, and its deadline reads it as a lost answer`);
    const fed = heldCallFeeds(turn.held) ? await feedAnswer(deps, t, tryN, answer, r, say) : 'not-fed';
    if (turn.held.why === 'unread' || !written.ok || fed === 'unread' || fed === 'unwritten') r.failed += 1; else r.skipped += 1;
    return;
  }
  const answer = turn.answer;
  const written = deps.coord.answerRenewCall(key, answer.kind);
  if (!written.ok) say(`try ${tryN}'s answer (${answer.kind}) could not be recorded on its claim`);
  if (answer.kind === 'started') r.renewed += 1; else say(`try ${tryN}: ${answer.kind}${'reason' in answer ? ` (${answer.reason})` : 'detail' in answer ? ` (${answer.detail})` : ''}`);
  for (const extra of answerActs(answer)) await actOnce(deps, t, extra, r);
  if (await feedAnswer(deps, t, tryN, answer, r, say) === 'unread') r.failed += 1;
}

/** What feeding a try's answer did: fed; or not, because the generation could not be read, it moved on from the try, the
 *  machine took no step, or the step was not written. */
type Fed = 'fed' | 'unread' | 'moved' | 'unchanged' | 'unwritten';

/** Feed a try's answer to the machine, keyed to that try: the generation is read again, and only the same live try
 *  (`clearing`, the episode and the try) takes the answer's event. */
function feedAnswer(deps: RenewalActsDeps, t: ActTarget, tryN: number, answer: RenewResult, r: Counts, say: (l: string) => void): Promise<Fed> {
  return feedEvent(deps, t, tryN, renewAnswerEvent(answer), itemAboutOf(answer.kind), r, say);
}

/** Feed one event of a try to the machine, keyed to that try (`feedAnswer`'s rule, and wave 361's refusal before the call). */
async function feedEvent(deps: RenewalActsDeps, t: ActTarget, tryN: number, event: GenEvent, about: ItemAbout | undefined, r: Counts,
  say: (l: string) => void): Promise<Fed> {
  const now = reread(deps, t.genId);
  if (now.kind === 'unread') { say(`try ${tryN}'s answer was not fed: the generation could not be read (${now.detail})`); return 'unread'; }
  const g = now.kind === 'live' ? now.g : null;
  if (g === null || g.state !== 'clearing' || g.enteredAt !== t.episode || g.attempts !== tryN) { say(`try ${tryN}'s answer was not fed: the generation moved on`); return 'moved'; }
  const step = generationStep(genViewOf(g, true), event);
  if (!step.changed) return 'unchanged';
  if (!deps.coord.stepGeneration(g.id, genExpectOf(g), step.next, true, deps.now()).changed) { say(`try ${tryN}'s answer was not written`); return 'unwritten'; }
  // The step's own acts (the release, the hold-off, the item); a retry's `renew` is owed on the next pass.
  for (const next of actsOfStep(step.actions, g.state, event, about)) await actOnce(deps, t, next, r);
  return 'fed';
}

/** The claim, and the seal once the claim is this call's: the renew act's first turn. Synchronous store work. */
function claimAndSeal(deps: RenewalActsDeps, t: ActTarget, key: { generationId: number; episode: number; try: number }, say: (l: string) => void):
  ReturnType<RenewalActsCoord['claimRenewCall']> {
  const claim = deps.coord.claimRenewCall(key, deps.now());
  if (!claim.ok || !claim.claimed) return claim;
  const sealedLine = sealLine(seal(deps, t), ' before the renewal');
  if (sealedLine !== null) say(sealedLine);
  return claim;
}

/** What a seal did: stored the checkpoint; stored nothing because its window could not be read (`window-unread`, with the
 *  read's own detail: review 5622 F3, so a failed read is never reported as a failed write); or stored nothing for any other
 *  reason (`not-stored`: the write, or one of the three older reads, the notes, the handover note and the rulings, whose
 *  failures still fold into this, a carry of wave 358's note). */
type Sealed = { readonly kind: 'stored' } | { readonly kind: 'window-unread'; readonly detail: string } | { readonly kind: 'not-stored' };

/** Seal this generation's checkpoint (the lane is its one writer): the identity's live notes, this generation's handover
 *  note if one arrived, and for a coordinator its newest rulings. */
function seal(deps: RenewalActsDeps, t: ActTarget): Sealed {
  const notes = deps.coord.liveNotes(t.sessionId); // notes are keyed by session id (review 2349 F2)
  const handover = deps.coord.handoverOf(t.genId);
  const rulings = t.role === 'coordinator' ? deps.coord.rulingRowsOf(t.sessionId, CHECKPOINT_RULINGS_MAX) : { ok: true as const, rulings: [] };
  const window = sealWindow(deps, t);
  if (!window.ok) return { kind: 'window-unread', detail: window.detail };
  if (!notes.ok || !handover.ok || !rulings.ok) return { kind: 'not-stored' };
  const h = handover.handover !== null && handoverInRenewal(handover.handover.at, window.window) ? handover.handover : null;
  const cp = assembleCheckpoint({
    role: t.role, trigger: t.cls ?? 'hard',
    notes: notes.notes.map((n) => ({ id: n.id, at: n.at, kind: n.kind, key: n.key, waitsOn: n.waitsOn, next: n.next })),
    handover: h === null ? null : { n: h.n, dropped: h.dropped, note: h.note },
    rulings: rulings.rulings,
  });
  return deps.coord.putCheckpoint({ ...cp, generationId: t.genId, at: deps.now() }).ok ? { kind: 'stored' } : { kind: 'not-stored' };
}

/** The seal's log line when it stored nothing (`when` places it: '' at the step into checkpointed, ' before the renewal' in a
 *  renew), or null when it stored the checkpoint. */
function sealLine(s: Sealed, when: string): string | null {
  if (s.kind === 'stored') return null;
  return s.kind === 'window-unread'
    ? `the checkpoint was not sealed${when}: its window could not be read (${s.detail})`
    : `the checkpoint could not be stored${when}`;
}

/** The seal's window (wave 358): the walk's stored entry into `checkpointed`. A generation that entered it before migration 170
 *  stored none (`at: null`), and only then is the episode read, so an in-flight walk is judged as wave 357 judged it. */
function sealWindow(deps: RenewalActsDeps, t: ActTarget): { ok: true; window: SealWindow } | { ok: false; detail: string } {
  const entry = deps.coord.checkpointedEntryOf(t.genId);
  if (!entry.ok) return entry;
  if (entry.at !== null) return { ok: true, window: { kind: 'entry', at: entry.at } };
  const earlier = deps.coord.renewEpisodeBefore(t.genId, t.episode);
  return earlier.ok ? { ok: true, window: { kind: 'episode', earlier: earlier.episode } } : earlier;
}

function mailOnce(deps: RenewalActsDeps, t: ActTarget, subject: string, body: string, r: Counts, say: (l: string) => void): void {
  if (deps.mail(t.sessionId, subject, body)) r.mailed += 1;
  else { r.skipped += 1; say(`the ${subject} mail was not queued: one is outstanding`); }
}

/** Wave 356: a degraded generation that proved itself late settles its renewal item while the item is still open
 *  (`itemsToSettle`, L1): the server's `settle` (ccrc, to done), whose note is the proof. The item is looked up on the programme
 *  of the coordinator's newest claimed work run at the settle, the rule the raise and the standing check use; a claim that moved
 *  to another programme since the raise finds no item there, which is logged with the programme and the prefix (fix round 1,
 *  m2). `settle` by ccrc takes `open` and `checking` (the ledgers' move table), so it is `itemsToSettle`, open items only, that
 *  leaves a ticked item alone; the read and the move run back to back with no await between them, so nothing answers the item
 *  in between. The move is `moveItem`'s, the one writer. An item already answered or closed, and exit 6's item, are left as
 *  they are. A lost settle is not retried (F2): a crash between the step and this act, an unreadable run read, a moved claim
 *  or a refused move leaves an active generation with its item open, which one tap closes. */
function settleDegraded(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'settle-item' }>, r: Counts, say: (l: string) => void): void {
  if (RENEWAL_ITEM_HOME[t.role] === null) { r.skipped += 1; return; }
  const program = itemProgrammeOf(deps, t);
  if (program === undefined) { r.skipped += 1; say('it proved itself late; it claims no programme that could be read, so no item was settled'); return; }
  let found = 0;
  const prefix = renewalItemPrefix(t.sessionId, t.n);
  const now = deps.now();
  for (const item of itemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix)) {
    found += 1;
    const res = deps.coord.moveItem(item.id, 'settle', 'ccrc', { note: a.why }, now, { programmeHasOpenRun: true });
    if (res.ok) { r.settled += 1; say(`it proved itself late, so item ${item.id} was settled`); }
    else { r.skipped += 1; say(`it proved itself late; item ${item.id} was not settled (${res.why})`); }
  }
  if (found === 0) say(`it proved itself late; programme ${program} holds no open item titled "${prefix}…", so nothing was settled`);
}

/** The programme the role's renewal item lives on (`renewalItemProgramme`, L1): a coordinator's newest claimed work run's, read
 *  only for that home; the Overlord's items programme. The one reader the raise, the settle and the lane's standing all use. */
export function itemProgrammeOf(deps: { readonly coord: Pick<RenewalActsCoord, 'bindingRunsOf' | 'run'> }, t: Pick<ActTarget, 'role' | 'identity'>): string | undefined {
  return renewalItemProgramme(t.role, () => {
    const runs = newestClaimedWorkRuns(deps.coord, t.identity);
    return runs.ok ? runs.runs[0]?.program : undefined;
  });
}

/** One item of each kind per stay of a degraded generation, on the role's item programme (slug degraded-item-on-the-programme): an item
 *  that stands for the stay (`renewalItemStanding`), or one this process raised for it, is not raised again (the header). */
function raiseDegraded(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'raise-item' }>, r: Counts, say: (l: string) => void): void {
  // The stay is the generation's entry into the state it holds now (a degrade written by this run's `renew` included). A
  // generation gone or unread falls back to the target's episode alike: the stay only keys the memo, and the store check below
  // asks the item rows themselves (F4: this caller takes both the same on purpose).
  const held = reread(deps, t.genId);
  const stay = held.kind === 'live' ? held.g.enteredAt : t.episode;
  const raisedKey = `raised:${t.genId}:${stay}:${a.about === 'kill-failed' ? 'unit' : 'degraded'}`;
  if (deps.memo?.has(raisedKey) === true) { r.skipped += 1; return; }
  const once = (line: string): void => {
    const k = `none:${t.genId}`;
    if (deps.memo?.has(k) === true) return;
    deps.memo?.add(k);
    say(line);
  };
  const home = RENEWAL_ITEM_HOME[t.role];
  if (home === null) { r.skipped += 1; once(`${a.why}; no programme to raise an item on for role ${t.role}`); return; }
  const program = itemProgrammeOf(deps, t);
  if (program === undefined) { r.skipped += 1; once(`${a.why}; it claims no programme that could be read, so no item was raised`); return; }
  const now = deps.now();
  const prefix = renewalItemPrefix(t.sessionId, t.n, a.about);
  if (renewalItemStanding(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix, stay)) { r.skipped += 1; return; }
  deps.coord.raiseItem({
    program, runId: null, raisedBy: t.sessionId, kind: 'do', title: degradedItemTitle(t.sessionId, t.n, a.why, a.about),
    why: `The renewal of ${t.sessionId} did not complete (${a.why}). ${itemStandsWords(a.about)}`,
    how: [...home.how],
    options: null, neededBy: 'soon', soonLabel: home.soonLabel, secretSlot: null,
    // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class; whether the session works is a
    // fact only the operator can check.
    operatorClass: 'O5',
  }, now, 'ccrc');
  deps.memo?.add(raisedKey);
  r.raised += 1;
}
