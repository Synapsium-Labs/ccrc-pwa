// Collaboration 6.1 A, the produced clock (plan 2026-12-05-overlord-collab-produced-clock, task 4): the L1 decision in
// `coord/producedClock.ts`, as pure inputs. One case for each row of spec 6.5 A, then the gate, the false-ring predicate
// and the two feed notices. Nothing here touches a clock, a file or a store.
import { describe, it, expect } from 'vitest';
import {
  PRODUCED_RING_KEYS_MAX, producedConsulted, producedFalseRing, producedMail, producedNotices, producedRingKeys, producedStart,
  producedWouldRing, type ProducedTip,
} from '../src/coord/producedClock.js';
import {
  stallBackoff, stallFacts, stallMarkView, stallR1QuietFrom, STALL_CHECK_PREFIX, STALL_REPLY_PREFIX, STALL_SENDER, STALL_WAIT_PREFIX,
} from '../src/coord/stall.js';
import type {
  StallArming, StallInput, StallMailRow, StallNotice, StallRunRow, StallVerdict, StallWorker, TurnMark, TurnMarkRead,
} from '../src/coord/stall.js';

const MIN = 60_000;
const H = 3_600_000;
const NOW = Date.parse('2026-12-05T12:00:00Z');
const WORKER = 'demo-worker';
const COORD = 'demo-calm-mesa';
const DISPATCHED = NOW - 10 * H;
const W2_LIVE: StallArming = { disabled: false, live: true, escalate: true, w2Live: true };
const WAVE1: StallArming = { disabled: false, live: true, escalate: true };
/** The stall watch's marker ladder in shadow: `stall-watch-w2-live` without `stall-watch-live`, so a quiet r1 is recorded,
 *  never sent. */
const SHADOW_W2: StallArming = { disabled: false, live: false, escalate: false, w2Live: true };

const run = (over: Partial<StallRunRow> = {}, id = WORKER): StallRunRow => ({
  id: 67, kind: 'work', state: 'working', sessionId: id, claimedBy: COORD, dispatchedAt: DISPATCHED,
  program: 'demo-program', wave: 9, waveOf: 9, project: 'demo', workspace: 'demo-ws', ...over,
});
const idleSince = (since: number, word = 'idle'): Extract<StallWorker, { present: true }> => ({
  present: true, unmeasured: false, lifecycle: 'running', limits: { five: 12, seven: 34 }, dialogPending: false,
  stranded: false, swapBlocked: false, live: { ok: true, word, since }, hookAsk: { kind: 'none' },
  askRow: { kind: 'none' }, autoContinueHeldAt: null,
});
/** A turn marker: a `done` Stop at `stopAt` that states `producedAt`. */
const markOf = (stopAt: number | null, over: Partial<TurnMark> = {}): TurnMark => ({
  crons: null, sessionId: 'uuid-1', state: 'done', event: 'Stop', at: stopAt ?? NOW - H, turnAt: (stopAt ?? NOW - H) - 20 * MIN,
  stopAt, bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], graceUntil: null,
  producedAt: 'none', ...over,
});
const mail = (id: number, fromId: string, toId: string, subject: string, at: number, kind = 'status', runId: number | null = 67): StallMailRow =>
  ({ id, at, runId, fromId, toId, kind, subject });

interface Over {
  readonly mail?: readonly StallMailRow[]; readonly arming?: StallArming; readonly mark?: TurnMarkRead;
  readonly worker?: StallWorker; readonly activation?: StallInput['activation']; readonly dispatchedAt?: number | null;
  readonly workerId?: string; readonly notices?: readonly StallNotice[];
}
const STOP = NOW - 3 * H;
const input = (o: Over = {}): StallInput => {
  const primary = run({ dispatchedAt: o.dispatchedAt === undefined ? DISPATCHED : o.dispatchedAt }, o.workerId ?? WORKER);
  const mark: TurnMarkRead = o.mark ?? { ok: true, ...markOf(STOP, { producedAt: 'none' }) };
  return {
    subject: { primary, runs: [primary] }, worker: o.worker ?? idleSince(STOP), mail: o.mail ?? [], notices: o.notices ?? [],
    arming: o.arming ?? W2_LIVE, coordinationPaused: false, coordinator: null, activation: o.activation ?? { kind: 'none' },
    w2: { mark, hook: { ok: false, reason: 'absent' }, deliveries: [], absentSince: null, deadSince: null, markUnreadableSince: null },
  };
};
const SEEN = (at: number): ProducedTip => ({ kind: 'seen', at });
/** The produced start for an input, from its own marker and view. */
const startOf = (i: StallInput, tip: ProducedTip = SEEN(0), markOver: Partial<TurnMark> = {}): number | 'unmeasured' => {
  const mark = markOf(STOP, markOver);
  return producedStart(i, mark, stallMarkView(mark, i.worker.present === true ? i.worker.live : { ok: false, reason: 'unmeasured' }), tip);
};
const todayStart = (i: StallInput): number => stallR1QuietFrom(i, stallFacts(i));

describe('producedStart: what restarts the clock', () => {
  it('a nudge, then plumbing only: the produced start does not move, today\'s does', () => {
    const before = input();
    const nudge = mail(10, COORD, WORKER, 'nudge: status?', NOW - 90 * MIN, 'nudge');
    const after = input({ mail: [nudge] });
    expect(startOf(after)).toBe(startOf(before));
    expect(startOf(after)).toBe(DISPATCHED);
    expect(todayStart(after)).toBe(NOW - 90 * MIN);
  });
  it('a nudge, then the worker\'s mail: restarts at that mail', () => {
    const i = input({ mail: [mail(10, COORD, WORKER, 'nudge', NOW - 90 * MIN, 'nudge'), mail(11, WORKER, COORD, 'progress', NOW - 80 * MIN)] });
    expect(startOf(i)).toBe(NOW - 80 * MIN);
  });
  it('a re stall-check: working reply restarts nothing, and the back-off still counts it', () => {
    const i = input({ mail: [
      mail(10, STALL_SENDER, WORKER, `${STALL_CHECK_PREFIX} quiet`, NOW - 90 * MIN, 'status'),
      mail(11, WORKER, COORD, `${STALL_REPLY_PREFIX} working`, NOW - 80 * MIN),
    ] });
    expect(startOf(i)).toBe(DISPATCHED);
    expect(producedMail(i)).toBeNull();
    expect(stallBackoff(i).streak).toBe(1);
  });
  it('a watch notice that would otherwise be the newest is skipped, whoever the worker is called', () => {
    // A worker id equal to the notice sender is the one input where only the exclusion tells the two apart.
    const i = input({ workerId: STALL_SENDER, mail: [
      mail(10, STALL_SENDER, STALL_SENDER, `${STALL_CHECK_PREFIX} quiet`, NOW - 90 * MIN, 'status'),
      mail(9, STALL_SENDER, COORD, 'progress', NOW - 100 * MIN),
    ] });
    expect(producedMail(i)?.id).toBe(9);
  });
  it('the newest quiet r1 floors the start, so a check answered only by a working reply waits one back-off from it (F2)', () => {
    const checkAt = NOW - 90 * MIN;
    const i = input({
      mail: [
        mail(10, STALL_SENDER, WORKER, `${STALL_CHECK_PREFIX} quiet`, checkAt, 'status'),
        mail(11, WORKER, COORD, `${STALL_REPLY_PREFIX} working`, NOW - 80 * MIN),
      ],
      notices: [
        { mode: 'live', arm: 'quiet', rung: 1, key: DISPATCHED, at: checkAt - 3 * H },
        { mode: 'live', arm: 'quiet', rung: 1, key: DISPATCHED + 1, at: checkAt },
      ],
    });
    expect(startOf(i)).toBe(checkAt);
    // only the quiet arm's first rung is a check of this clock: a later rung or another arm's row floors nothing
    const other = input({ notices: [
      { mode: 'live', arm: 'quiet', rung: 2, key: DISPATCHED, at: NOW - 30 * MIN },
      { mode: 'live', arm: 'coord-ball', rung: 1, key: DISPATCHED, at: NOW - 20 * MIN },
    ] });
    expect(startOf(other)).toBe(DISPATCHED);
  });
  it('the floor counts an r1 only as rungDoneAt does: a shadow row while the rung is still shadow (F8), never once the watch is armed (F6)', () => {
    const checkAt = NOW - 90 * MIN;
    const notices: StallNotice[] = [{ mode: 'shadow', arm: 'quiet', rung: 1, key: DISPATCHED, at: checkAt }];
    // the stall watch in shadow (no `stall-watch-live`): the shadow r1 stands, so it floors the start
    expect(startOf(input({ arming: SHADOW_W2, notices }))).toBe(checkAt);
    // armed since: today's clock sends the pending r1 at once (D-3572), so the shadow row floors nothing
    expect(startOf(input({ arming: W2_LIVE, notices }))).toBe(DISPATCHED);
    // a live row floors in both
    const liveRow: StallNotice[] = [{ ...notices[0]!, mode: 'live' }];
    expect(startOf(input({ arming: SHADOW_W2, notices: liveRow }))).toBe(checkAt);
    expect(startOf(input({ arming: W2_LIVE, notices: liveRow }))).toBe(checkAt);
  });
  it('a fix round restarts at the transition', () => {
    const i = input({ activation: { kind: 'reactivated', at: NOW - 70 * MIN } });
    expect(startOf(i)).toBe(NOW - 70 * MIN);
  });
  it('the tip moved: restarts at the row\'s time', () => {
    expect(startOf(input(), SEEN(NOW - 60 * MIN))).toBe(NOW - 60 * MIN);
  });
  it('a work turn then a plumbing turn: the marker\'s producedAt holds the work turn', () => {
    expect(startOf(input(), SEEN(0), { producedAt: NOW - 5 * H })).toBe(NOW - 5 * H);
  });
  it('dispatchedAt alone decides when every other term is earlier or absent', () => {
    const i = input({ mail: [mail(10, WORKER, COORD, 'old', DISPATCHED - H)], activation: { kind: 'reactivated', at: DISPATCHED - 2 * H } });
    expect(startOf(i, SEEN(DISPATCHED - 3 * H), { producedAt: 'none' })).toBe(DISPATCHED);
    expect(startOf(i, SEEN(DISPATCHED - 3 * H), { producedAt: DISPATCHED - 4 * H })).toBe(DISPATCHED);
  });
  it('the marker\'s three conditions: an epoch is a term, none is no term, absent is unmeasured', () => {
    expect(startOf(input(), SEEN(0), { producedAt: NOW - 2 * H })).toBe(NOW - 2 * H);
    expect(startOf(input(), SEEN(0), { producedAt: 'none' })).toBe(DISPATCHED);
    const { producedAt: _p, ...older } = markOf(STOP);
    const i = input();
    expect(producedStart(i, older, stallMarkView(older, idleSince(STOP).live), SEEN(0))).toBe('unmeasured');
  });
  it('an unmeasured tip, or a null dispatchedAt, is unmeasured and never a zero', () => {
    expect(startOf(input(), { kind: 'unmeasured' })).toBe('unmeasured');
    expect(startOf(input({ dispatchedAt: null }))).toBe('unmeasured');
  });
  it('an interrupted turn restarts at the view\'s stopAt', () => {
    const live = idleSince(NOW - 30 * MIN);
    const i = input({ worker: live });
    const mark = markOf(null, { state: 'working', at: NOW - 2 * H, producedAt: 'none' });
    const view = stallMarkView(mark, live.live);
    expect(view.interrupted).toBe(true);
    expect(producedStart(i, mark, view, SEEN(0))).toBe(NOW - 30 * MIN);
  });
  it.each([
    ['a coordinator\'s nudge', mail(10, COORD, WORKER, 'nudge: status?', NOW - 40 * MIN, 'nudge')],
    ['a landing notice', mail(11, STALL_SENDER, WORKER, 'landing: your turn', NOW - 40 * MIN, 'notice')],
    ['a brief', mail(12, COORD, WORKER, 'brief: wave 9', NOW - 40 * MIN, 'brief')],
  ])('%s alone: the produced start is unchanged and today\'s start moves', (_n, m) => {
    const i = input({ mail: [m] });
    expect(startOf(i)).toBe(DISPATCHED);
    expect(todayStart(i)).toBe(NOW - 40 * MIN);
  });
});

describe('producedConsulted: the one gate', () => {
  const yes = (o: Over = {}): boolean => { const i = input(o); return producedConsulted(i, stallFacts(i)); };
  it('is true where the marker ladder decides r1 and the ball is the worker\'s', () => {
    expect(yes()).toBe(true);
  });
  it('is false for wave 1\'s ladder', () => {
    expect(yes({ arming: WAVE1 })).toBe(false);
  });
  it('is false for a working view', () => {
    expect(yes({ mark: { ok: true, ...markOf(null, { state: 'working', at: NOW - 10 * MIN }) }, worker: idleSince(NOW - 90 * MIN, 'working') })).toBe(false);
  });
  it('is false for a view with no stopAt', () => {
    expect(yes({ mark: { ok: true, ...markOf(null) } })).toBe(false);
  });
  it.each(['foreign', 'stale', 'malformed', 'absent', 'unmeasured'] as const)('is false for a %s marker', (reason) => {
    expect(yes({ mark: { ok: false, reason } })).toBe(false);
  });
  it('is false when the ball is the coordinator\'s', () => {
    expect(yes({ mail: [mail(10, WORKER, COORD, 'which way?', NOW - 2 * H, 'question')] })).toBe(false);
  });
});

describe('producedFalseRing: each condition alone flips it', () => {
  const base = { ringed: true, r1Sent: false, producedFrom: NOW - 10 * MIN, quietMs: 30 * MIN, now: NOW } as const;
  it('holds when the line stands, r1 is not sent and the produced clock is not due', () => {
    expect(producedFalseRing(base)).toBe(true);
  });
  it('no line, no false ring', () => {
    expect(producedFalseRing({ ...base, ringed: false })).toBe(false);
  });
  it('an r1 already sent is no false ring', () => {
    expect(producedFalseRing({ ...base, r1Sent: true })).toBe(false);
  });
  it('a produced clock already due is no false ring, at the boundary too', () => {
    expect(producedFalseRing({ ...base, producedFrom: NOW - 31 * MIN })).toBe(false);
    expect(producedFalseRing({ ...base, producedFrom: NOW - 30 * MIN })).toBe(false);
    expect(producedFalseRing({ ...base, producedFrom: NOW - 30 * MIN + 1 })).toBe(true);
  });
});

describe('producedWouldRing: the produced verdict is a quiet r1 and today\'s is not', () => {
  const r1: StallVerdict = { act: 'notify', arm: 'quiet', rung: 1, key: 1, to: 'worker' };
  const none: StallVerdict = { act: 'none' };
  const hold: StallVerdict = { act: 'hold', why: 'unmeasured' };
  const capR1: StallVerdict = { act: 'notify', arm: 'limit-cap', rung: 1, key: 1, to: 'operator' };
  const r2: StallVerdict = { act: 'notify', arm: 'quiet', rung: 2, key: 1, to: 'coordinator', coordinatorId: 'c' };
  it('rings when only the produced clock is due', () => {
    expect(producedWouldRing(none, r1)).toBe(true);
    expect(producedWouldRing(hold, r1)).toBe(true);
  });
  it('no line when both are due, or when the produced verdict is not a quiet r1', () => {
    expect(producedWouldRing(r1, r1)).toBe(false);
    expect(producedWouldRing(none, none)).toBe(false);
    expect(producedWouldRing(none, capR1)).toBe(false);
    expect(producedWouldRing(none, r2)).toBe(false);
  });
});

describe('producedRingKeys: the episodes a would-ring line may stand on (F1)', () => {
  it('the current key, then the key before each of the worker\'s own mails, newest first, distinct', () => {
    const i = input({ mail: [
      mail(10, WORKER, COORD, 'progress', NOW - 3 * H),
      mail(11, COORD, WORKER, 'nudge', NOW - 2 * H, 'nudge'),
      mail(12, WORKER, COORD, 'progress', NOW - H),
    ] });
    expect(producedRingKeys(i)).toEqual([NOW - H, NOW - 3 * H, DISPATCHED]);
    expect(producedRingKeys(input())).toEqual([DISPATCHED]);
  });
  it('walks back every move of the key: a coordinator\'s wait mail and a re-activation as well as the worker\'s mail (F7)', () => {
    const i = input({
      mail: [
        mail(10, WORKER, COORD, 'progress', NOW - 3 * H),
        mail(11, COORD, WORKER, `${STALL_WAIT_PREFIX} hold until the base lands`, NOW - 2 * H, 'answer'),
      ],
      activation: { kind: 'reactivated', at: NOW - H },
    });
    expect(stallFacts(i).episodeKeyMs).toBe(NOW - H);
    expect(producedRingKeys(i)).toEqual([NOW - H, NOW - 2 * H, NOW - 3 * H, DISPATCHED]);
    // a wait mail from someone who is not the coordinator moves nothing, so it offers no key of its own
    const stray = input({ mail: [mail(12, 'demo-other', WORKER, `${STALL_WAIT_PREFIX} not mine`, NOW - 30 * MIN, 'answer')] });
    expect(producedRingKeys(stray)).toEqual([DISPATCHED]);
  });
  it('offers at most PRODUCED_RING_KEYS_MAX keys', () => {
    const many = Array.from({ length: 20 }, (_, n) => mail(100 + n, WORKER, COORD, 'progress', NOW - (20 - n) * MIN));
    expect(producedRingKeys(input({ mail: many }))).toHaveLength(PRODUCED_RING_KEYS_MAX);
  });
});

describe('producedNotices: ids, times and spans only', () => {
  const r = run({ program: 'demo-program' });
  const n = producedNotices(r, 1_800_000_000_000, NOW, 95 * MIN);
  it('keys each line by the run and the episode key', () => {
    expect(n.wouldRing.dedupeKey).toBe('stall-produced:67:1800000000000');
    expect(n.falseRing.dedupeKey).toBe('stall-produced-false:67:1800000000000');
  });
  it('names the run and a time, and never a subject or a command', () => {
    for (const t of [n.wouldRing, n.falseRing]) {
      expect(t.title).toContain('67');
      expect(t.body).toContain('2026-12-05T12:00Z');
      expect(`${t.title} ${t.body}`).not.toMatch(/stall-check|nudge|\$\(|`/);
    }
  });
  it('the would-ring line names the lead; the false-ring line names none, because its pass cannot measure it (F9)', () => {
    expect(n.wouldRing.body).toContain('1h 35m sooner');
    expect(n.falseRing.body).not.toContain('1h 35m');
    expect(n.falseRing.body).not.toContain('sooner than today');
  });
  it('the two lines differ', () => {
    expect(n.wouldRing.title).not.toBe(n.falseRing.title);
  });
  it('an unprintable id prints as the stall watch prints it, never as NaN', () => {
    const odd = producedNotices(run({ id: Number.NaN }), 1, NOW, 0);
    expect(odd.wouldRing.title).not.toContain('NaN');
  });
});
