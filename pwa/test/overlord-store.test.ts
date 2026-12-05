// The console's one reader of the Overlord (Overlord W1 home, Task 2): its cadence, its failure contract and "no Overlord read
// without the word". The store decides nothing; `nextReadState` (L1) is pinned here too.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ConsentAnswer } from '../../shared/overlord-consent';
import type { DesignationView } from '../../shared/overlord-designation';
import type { LadderWire } from '../../shared/overlord-ladder';
import type { ReadinessWire } from '../../shared/overlord-readiness';
import { ApiError, ApiTimeout } from '../src/lib/api';
import { nextReadState, readFailed } from '../src/overlord/readOutcome';
import type { ReadState } from '../src/overlord/readState';
import {
  createOverlordStore, OVERLORD_POLL_MS, useConsent, useConsentHome, useHome, useHomeSettled, useOverlordStore, type OverlordReads,
} from '../src/stores/overlord';

const AT = 1_700_000_000_000;
const ROW: DesignationView = {
  bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
};
const LADDER = { ok: true, operatorRung: 'chat' } as unknown as LadderWire;
const READY: ReadinessWire = { word: 'ready', since: AT - 60_000, why: null, until: null, questionsGo: 'operator', restartable: false, strandCause: null };

interface Calls { caps: number; designation: number; ladder: number; readiness: number }
function fakeReads(over: Partial<OverlordReads> = {}): { reads: OverlordReads; calls: Calls } {
  const calls: Calls = { caps: 0, designation: 0, ladder: 0, readiness: 0 };
  return {
    calls,
    reads: {
      caps: async () => { calls.caps += 1; return over.caps ? over.caps() : { caps: ['overlord-v1'] }; },
      designation: async () => { calls.designation += 1; return over.designation ? over.designation() : { designation: ROW }; },
      ladder: async () => { calls.ladder += 1; return over.ladder ? over.ladder() : LADDER; },
      readiness: async () => { calls.readiness += 1; return over.readiness ? over.readiness() : READY; },
    },
  };
}
const settle = async (): Promise<void> => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('nextReadState (the failure contract, ruled F11)', () => {
  const answered: ReadState<number> = { state: 'answered', value: 1, at: AT };
  it('a value is answered at its time; an older server\'s 404 is absent', () => {
    expect(nextReadState({ state: 'loading' }, { kind: 'value', value: 2 }, AT)).toEqual({ state: 'answered', value: 2, at: AT });
    expect(nextReadState(answered, { kind: 'absent' }, AT)).toEqual({ state: 'absent' });
  });
  it('a failure before any answer is unmeasured, after one it is stale with the last value', () => {
    expect(nextReadState({ state: 'loading' }, { kind: 'failed', error: 'HTTP 503' }, AT)).toEqual({ state: 'unmeasured', error: 'HTTP 503' });
    expect(nextReadState({ state: 'absent' }, { kind: 'failed', error: 'x' }, AT)).toEqual({ state: 'unmeasured', error: 'x' });
    expect(nextReadState(answered, { kind: 'failed', error: 'timeout' }, AT + 5)).toEqual({ state: 'stale', value: 1, at: AT, error: 'timeout' });
    expect(nextReadState({ state: 'stale', value: 1, at: AT, error: 'a' }, { kind: 'failed', error: 'b' }, AT + 5))
      .toEqual({ state: 'stale', value: 1, at: AT, error: 'b' });
  });
});

describe('readFailed (the poll reads a failed read again, review 3319 F2)', () => {
  it('unmeasured and stale are failures; an answer, an absence and a read in flight are not', () => {
    expect(readFailed({ state: 'unmeasured', error: 'HTTP 503' })).toBe(true);
    expect(readFailed({ state: 'stale', value: ['overlord-v1'], at: AT, error: 'timeout' })).toBe(true);
    expect(readFailed({ state: 'answered', value: [], at: AT })).toBe(false);
    expect(readFailed({ state: 'absent' })).toBe(false);
    expect(readFailed({ state: 'loading' })).toBe(false);
  });
});

describe('the Overlord store', () => {
  it('reads the caps, then the designation and the ladder, at start', async () => {
    const { reads, calls } = fakeReads();
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    expect(calls).toEqual({ caps: 1, designation: 1, ladder: 1, readiness: 1 });
    expect(store.getState().caps).toEqual({ state: 'answered', value: ['overlord-v1'], at: AT });
    expect(store.getState().designation).toEqual({ state: 'answered', value: ROW, at: AT });
    expect(store.getState().ladder).toEqual({ state: 'answered', value: LADDER, at: AT });
    stop();
  });

  it('makes no Overlord read while the caps lack the word', async () => {
    const { reads, calls } = fakeReads({ caps: async () => ({ caps: ['continuity-v1'] }) });
    const store = createOverlordStore({ reads });
    const stop = store.getState().start();
    await settle();
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS * 3);
    await store.getState().refresh();
    expect(calls).toEqual({ caps: 1, designation: 0, ladder: 0, readiness: 0 });
    expect(store.getState().designation).toEqual({ state: 'loading' });
    stop();
  });

  it('reads an older server\'s /health with no caps as no word, an answer and not a failure', async () => {
    const { reads, calls } = fakeReads({ caps: async () => ({}) });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    expect(store.getState().caps).toEqual({ state: 'answered', value: [], at: AT });
    expect(calls.designation).toBe(0);
    stop();
  });

  it('polls the designation and the ladder every 60 s while visible, and not while hidden', async () => {
    const { reads, calls } = fakeReads();
    const store = createOverlordStore({ reads });
    const stop = store.getState().start();
    await settle();
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS);
    expect(calls).toEqual({ caps: 1, designation: 2, ladder: 2, readiness: 2 });
    visibility = 'hidden';
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS * 2);
    expect(calls).toEqual({ caps: 1, designation: 2, ladder: 2, readiness: 2 });
    stop();
  });

  // Review 3319 F2: one failed read of the caps at start hid the Overlord until a reload or a refocus. The visible tick reads
  // the caps again while their last read failed (`readFailed`), on the same timer; an answer without the word is not a failure.
  it('a failed first read of the caps is read again on the next visible tick, and the Overlord reads follow, with no reload or refocus', async () => {
    let capsCalls = 0;
    const { reads, calls } = fakeReads({
      caps: async () => { capsCalls += 1; if (capsCalls === 1) throw new ApiError(503, { error: 'unavailable' }); return { caps: ['overlord-v1'] }; },
    });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    expect(store.getState().caps).toEqual({ state: 'unmeasured', error: 'HTTP 503' });
    expect(calls).toEqual({ caps: 1, designation: 0, ladder: 0, readiness: 0 });
    expect(vi.getTimerCount(), 'one timer: the poll').toBe(1);
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS);
    await settle();
    expect(store.getState().caps).toEqual({ state: 'answered', value: ['overlord-v1'], at: AT });
    expect(calls).toEqual({ caps: 2, designation: 1, ladder: 1, readiness: 1 });
    expect(store.getState().designation).toEqual({ state: 'answered', value: ROW, at: AT });
    // Answered, the caps leave the tick: it reads the designation and the ladder only.
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS);
    expect(calls).toEqual({ caps: 2, designation: 2, ladder: 2, readiness: 2 });
    expect(vi.getTimerCount(), 'still one timer').toBe(1);
    stop();
  });

  it('a caps read that keeps failing is read again on every visible tick, never while hidden', async () => {
    const { reads, calls } = fakeReads({ caps: async () => { throw new ApiTimeout('/health', 20_000); } });
    const store = createOverlordStore({ reads });
    const stop = store.getState().start();
    await settle();
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS * 2);
    expect(calls).toEqual({ caps: 3, designation: 0, ladder: 0, readiness: 0 });
    expect(store.getState().caps).toEqual({ state: 'unmeasured', error: 'timeout' });
    visibility = 'hidden';
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS * 3);
    expect(calls.caps, 'a hidden page does not poll').toBe(3);
    stop();
  });

  it('a caps read that failed after an answer (stale) keeps its words and is read again on the next tick', async () => {
    let fail = false;
    const { reads, calls } = fakeReads({ caps: async () => { if (fail) throw new ApiError(502, {}); return { caps: ['overlord-v1'] }; } });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    fail = true;
    await store.getState().readAll();
    expect(store.getState().caps).toEqual({ state: 'stale', value: ['overlord-v1'], at: AT, error: 'HTTP 502' });
    fail = false;
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS);
    await settle();
    expect(calls.caps).toBe(3);
    expect(store.getState().caps).toEqual({ state: 'answered', value: ['overlord-v1'], at: AT });
    stop();
  });

  it('re-reads everything, the caps included, when the page comes back to the front', async () => {
    const { reads, calls } = fakeReads();
    const store = createOverlordStore({ reads });
    const stop = store.getState().start();
    await settle();
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(calls).toEqual({ caps: 2, designation: 2, ladder: 2, readiness: 2 });
    stop();
  });

  it('reads at once after a door (refresh), and stops polling at the last stop', async () => {
    const { reads, calls } = fakeReads();
    const store = createOverlordStore({ reads });
    const a = store.getState().start();
    const b = store.getState().start();
    await settle();
    await store.getState().refresh();
    expect(calls).toEqual({ caps: 1, designation: 2, ladder: 2, readiness: 2 });
    a();
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS);
    expect(calls.designation).toBe(3);
    b();
    await vi.advanceTimersByTimeAsync(OVERLORD_POLL_MS * 2);
    expect(calls.designation).toBe(3);
  });

  it('an older server (404, absent) is absent; a 401, a 503, a timeout and a network failure are unmeasured', async () => {
    const absent = fakeReads({ designation: async () => ({ absent: true }), ladder: async () => ({ absent: true }) });
    const s1 = createOverlordStore({ reads: absent.reads });
    const stop1 = s1.getState().start();
    await settle();
    expect(s1.getState().designation).toEqual({ state: 'absent' });
    expect(s1.getState().ladder).toEqual({ state: 'absent' });
    stop1();
    for (const [err, words] of [
      [new ApiError(401, { error: 'unauthenticated' }), 'HTTP 401'],
      [new ApiError(503, { error: 'unavailable' }), 'HTTP 503'],
      [new ApiTimeout('/api/overlord/designation', 20_000), 'timeout'],
      [new TypeError('Failed to fetch'), 'Failed to fetch'],
    ] as const) {
      const failing = fakeReads({ designation: async () => { throw err; } });
      const s = createOverlordStore({ reads: failing.reads });
      const stop = s.getState().start();
      await settle();
      expect(s.getState().designation, words).toEqual({ state: 'unmeasured', error: words });
      stop();
    }
  });

  it('a 2xx body without the read\'s own field is a failure, never a row read as nothing', async () => {
    const odd = fakeReads({ designation: async () => ({}) as never, ladder: async () => ({ ok: true }) as never });
    const store = createOverlordStore({ reads: odd.reads });
    const stop = store.getState().start();
    await settle();
    expect(store.getState().designation).toEqual({ state: 'unmeasured', error: 'unreadable answer' });
    expect(store.getState().ladder).toEqual({ state: 'unmeasured', error: 'unreadable answer' });
    stop();
  });

  it('reads the readiness word with the designation and the ladder: an answer, an older server\'s 404, a 503 and an unreadable body', async () => {
    const { reads } = fakeReads();
    const s1 = createOverlordStore({ reads, now: () => AT });
    const stop1 = s1.getState().start();
    await settle();
    expect(s1.getState().readiness).toEqual({ state: 'answered', value: READY, at: AT });
    stop1();
    const absent = createOverlordStore({ reads: fakeReads({ readiness: async () => ({ absent: true }) }).reads });
    const stop2 = absent.getState().start();
    await settle();
    expect(absent.getState().readiness).toEqual({ state: 'absent' });
    stop2();
    const down = createOverlordStore({ reads: fakeReads({ readiness: async () => { throw new ApiError(503, { error: 'unavailable' }); } }).reads });
    const stop3 = down.getState().start();
    await settle();
    expect(down.getState().readiness).toEqual({ state: 'unmeasured', error: 'HTTP 503' });
    stop3();
    const odd = createOverlordStore({ reads: fakeReads({ readiness: async () => ({ ok: true }) as never }).reads });
    const stop4 = odd.getState().start();
    await settle();
    expect(odd.getState().readiness).toEqual({ state: 'unmeasured', error: 'unreadable answer' });
    stop4();
  });

  it('makes no readiness read without the word', async () => {
    const { reads, calls } = fakeReads({ caps: async () => ({ caps: [] }) });
    const store = createOverlordStore({ reads });
    const stop = store.getState().start();
    await settle();
    expect(calls.readiness).toBe(0);
    expect(store.getState().readiness).toEqual({ state: 'loading' });
    stop();
  });

  it('a failure after an answer is stale, with its last value', async () => {
    let fail = false;
    const { reads } = fakeReads({ designation: async () => { if (fail) throw new ApiError(503, {}); return { designation: ROW }; } });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    fail = true;
    await store.getState().refresh();
    expect(store.getState().designation).toEqual({ state: 'stale', value: ROW, at: AT, error: 'HTTP 503' });
    stop();
  });

  it('a late answer of an earlier call never overwrites a later one', async () => {
    const answers: Array<(v: { designation: DesignationView | null }) => void> = [];
    const { reads } = fakeReads({ designation: () => new Promise((r) => { answers.push(r); }) });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    void store.getState().refresh();
    await settle();
    answers[1]!({ designation: null });
    await settle();
    answers[0]!({ designation: ROW });
    await settle();
    expect(store.getState().designation).toEqual({ state: 'answered', value: null, at: AT });
    stop();
  });
});

describe('the start consent rides on the designation read (auto-start PR 4)', () => {
  const CONSENT: ConsentAnswer = { read: { word: 'unconfirmed', why: 'never' }, proposal: null, startsWith: null };
  const ON_CONSENT: ConsentAnswer = {
    read: { word: 'on', values: { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [] }, tryAgainPending: false },
    proposal: null, startsWith: null,
  };
  it('keeps the consent of the answer; an answer without one is not served', async () => {
    const withIt = createOverlordStore({ reads: fakeReads({ designation: async () => ({ designation: null, consent: CONSENT }) }).reads, now: () => AT });
    const stop1 = withIt.getState().start();
    await settle();
    expect(withIt.getState().consent).toEqual(CONSENT);
    stop1();
    const older = createOverlordStore({ reads: fakeReads().reads, now: () => AT });
    const stop2 = older.getState().start();
    await settle();
    expect(older.getState().consent).toBeUndefined();
    expect(older.getState().designation).toEqual({ state: 'answered', value: ROW, at: AT });
    stop2();
  });
  it('is not served before any answer', () => {
    expect(createOverlordStore({ reads: fakeReads().reads }).getState().consent).toBeUndefined();
    expect(createOverlordStore({ reads: fakeReads().reads }).getState().consentRefused).toBeNull();
  });
  it('a refusal auth-off is kept apart from the consent: set by that refusal alone, cleared by an answer (review 5093 C2, D-9441)', async () => {
    let refusal: ApiError | null = new ApiError(501, { ok: false, error: 'auth-off' });
    const { reads } = fakeReads({ designation: async () => { if (refusal !== null) throw refusal; return { designation: null, consent: CONSENT }; } });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    expect(store.getState().consentRefused).toBe('auth-off');
    expect(store.getState().consent).toBeUndefined();
    expect(store.getState().designation.state).toBe('unmeasured');
    refusal = null;
    await store.getState().refresh();
    expect(store.getState().consentRefused).toBeNull();
    expect(store.getState().consent).toEqual(CONSENT);
    refusal = new ApiError(503, { ok: false, error: 'unavailable' });
    await store.getState().refresh();
    expect(store.getState().consentRefused, 'another refusal is not auth-off').toBeNull();
    expect(store.getState().consent).toEqual(CONSENT);
    stop();
  });
  it('an older server\'s 404 (absent) clears it', async () => {
    let absent = false;
    const { reads } = fakeReads({ designation: async () => (absent ? { absent: true } : { designation: null, consent: CONSENT }) });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    expect(store.getState().consent).toEqual(CONSENT);
    absent = true;
    await store.getState().refresh();
    expect(store.getState().consent).toBeUndefined();
    stop();
  });
  it('a failed read keeps the last value, as the designation keeps its own', async () => {
    let fail = false;
    const { reads } = fakeReads({ designation: async () => { if (fail) throw new ApiError(503, {}); return { designation: null, consent: CONSENT }; } });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    fail = true;
    await store.getState().refresh();
    expect(store.getState().designation.state).toBe('stale');
    expect(store.getState().consent).toEqual(CONSENT);
    stop();
  });
  it('an unreadable answer (no designation field) keeps the last value too', async () => {
    let odd = false;
    const { reads } = fakeReads({ designation: async () => (odd ? ({ consent: undefined } as never) : { designation: null, consent: CONSENT }) });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    odd = true;
    await store.getState().refresh();
    expect(store.getState().consent).toEqual(CONSENT);
    stop();
  });
  it('a later answer replaces it; a late answer of an earlier call never does', async () => {
    const answers: Array<(v: { designation: DesignationView | null; consent?: ConsentAnswer }) => void> = [];
    const { reads } = fakeReads({ designation: () => new Promise((r) => { answers.push(r); }) });
    const store = createOverlordStore({ reads, now: () => AT });
    const stop = store.getState().start();
    await settle();
    void store.getState().refresh();
    await settle();
    answers[1]!({ designation: null, consent: ON_CONSENT });
    await settle();
    answers[0]!({ designation: null, consent: CONSENT });
    await settle();
    expect(store.getState().consent).toEqual(ON_CONSENT);
    stop();
  });
});

describe('the consent hooks pass it to the home (auto-start PR 4)', () => {
  const unconfirmed: ConsentAnswer = { read: { word: 'unconfirmed', why: 'never' }, proposal: null, startsWith: null };
  const WORD: ReadState<readonly string[]> = { state: 'answered', value: ['overlord-v1'], at: AT };
  const RUNG: ReadState<LadderWire> = { state: 'answered', value: { operatorRung: 'chat' } as unknown as LadderWire, at: AT };
  afterEach(() => { useOverlordStore.setState({ caps: { state: 'loading' }, designation: { state: 'loading' }, ladder: { state: 'loading' }, consent: undefined }); });

  it('useConsent is the raw answer; useConsentHome is its home word; not served by default', () => {
    expect(renderHook(() => useConsent()).result.current).toBeUndefined();
    expect(renderHook(() => useConsentHome()).result.current).toBe('not-served');
    act(() => useOverlordStore.setState({ consent: unconfirmed }));
    expect(renderHook(() => useConsent()).result.current).toEqual(unconfirmed);
    expect(renderHook(() => useConsentHome()).result.current).toBe('on');
  });
  it('useHome is the Throne Room for the consent on with nothing bound, and the Fleet without it', () => {
    act(() => useOverlordStore.setState({ caps: WORD, designation: { state: 'answered', value: null, at: AT }, ladder: RUNG }));
    expect(renderHook(() => useHome()).result.current).toEqual({ place: 'fleet', why: 'none' });
    act(() => useOverlordStore.setState({ consent: unconfirmed }));
    expect(renderHook(() => useHome()).result.current).toEqual({ place: 'overlord', why: 'start-consent' });
  });
  it('useHomeSettled waits for the ladder under the consent on, with nothing bound', () => {
    act(() => useOverlordStore.setState({ caps: WORD, designation: { state: 'answered', value: null, at: AT }, ladder: { state: 'loading' } }));
    expect(renderHook(() => useHomeSettled()).result.current).toBe(true);
    act(() => useOverlordStore.setState({ consent: unconfirmed }));
    expect(renderHook(() => useHomeSettled()).result.current).toBe(false);
  });
});

describe('the ladder calls are numbered as they are issued (home C, carried 4d)', () => {
  it('ladderSeq is the number of the call that answered; a failed call moves the issued count, never ladderSeq', async () => {
    let fail = false;
    const { reads } = fakeReads({ ladder: async () => { if (fail) throw new ApiError(503, { ok: false, error: 'unavailable' }); return LADDER; } });
    const store = createOverlordStore({ reads, now: () => AT });
    expect(store.getState().ladderSeq).toBe(0);
    expect(store.getState().ladderIssued()).toBe(0);
    await store.getState().readAll();
    expect(store.getState().ladderIssued()).toBe(1);
    expect(store.getState().ladderSeq).toBe(1);
    fail = true;
    await store.getState().refresh();
    expect(store.getState().ladder.state).toBe('stale');
    expect(store.getState().ladderIssued()).toBe(2);
    expect(store.getState().ladderSeq).toBe(1);
    fail = false;
    await store.getState().refresh();
    expect(store.getState().ladderSeq).toBe(3);
  });

  it('a call issued before another is never numbered above it, whichever answers first', async () => {
    const resolvers: ((v: LadderWire) => void)[] = [];
    const { reads } = fakeReads({ ladder: () => new Promise<LadderWire>((r) => { resolvers.push(r); }) });
    const store = createOverlordStore({ reads, now: () => AT });
    void store.getState().readAll();
    await settle();
    void store.getState().refresh();
    void store.getState().refresh();
    await settle();
    expect(resolvers).toHaveLength(3);
    expect(store.getState().ladderIssued()).toBe(3);
    resolvers[2]!(LADDER);
    await settle();
    expect(store.getState().ladderSeq).toBe(3);
    resolvers[1]!(LADDER);
    resolvers[0]!(LADDER);
    await settle();
    // The earlier calls' late answers never overwrite the later one's, so the number stays the later call's.
    expect(store.getState().ladderSeq).toBe(3);
  });
});
