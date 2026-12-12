// The renewal act's L1 deciders, their oracles and their mutant sets (Overlord W1a renewal act, Task 4; the floors rule is
// D-8217's): `renewalPermit`, `renewalFeed`, `renewAnswerEvent`, `renewOwed`, `actsOfStep`, `renewalItemStanding`,
// `renewalHoldsMail` and `cardReadEventOf` (`renewalFeed.ts`), `overlordFirst` (`renewalOrder.ts`), `drainVerdict`
// (`renewalDrain.ts`) and `compactRefusal` (`compactOwner.ts`); and one act's re-check, `raiseDegraded` (`renewalActs.ts`, wave
// 352's fix round 1), run on a real store. Each set's cases are written ONCE here: `continuity-renewal-feed.test.ts` runs every
// one of them against the real modules (the raise cases since wave 354), and `mutation-floors.test.ts` runs them against each
// textual mutant.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { GENERATION_STATES, RENEWAL_LANE_PERIOD_MS, type GenerationState } from '../../../shared/continuity.js';
import { ITEM_STATES, OPEN_ITEM_STATES, type ItemState } from '../../../shared/ledgers.js';
import type { HibernateLive, HibernateMark, HibernateRow } from '../../src/coord/hibernate.js';
import type { RenewKind, RenewResult, SessionHost } from '../../src/continuity/sessionHost.js';
import { openCoordDb } from '../../src/coord/db.js';
import { CoordStore } from '../../src/coord/store.js';
import { mkTmp } from '../tmpHelpers.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/continuity');
type FeedModule = typeof import('../../src/continuity/renewalFeed.js');
type OrderModule = typeof import('../../src/continuity/renewalOrder.js');
type DrainModule = typeof import('../../src/continuity/renewalDrain.js');
type CompactModule = typeof import('../../src/continuity/compactOwner.js');
type ActsModule = typeof import('../../src/continuity/renewalActs.js');

// ------------------------------------------------------------------------------------------------------------ overlordFirst

export function overlordFirstCases(m: OrderModule): Record<string, SuiteCase> {
  return {
    'a coordinator renews only while the Overlord is active or has no live generation': () => {
      for (const s of GENERATION_STATES) expect(m.overlordFirst(s), s).toBe(s === 'active');
      expect(m.overlordFirst('none')).toBe(true);
      expect(m.overlordFirst('unmeasured')).toBe(false);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ renewalPermit

const SOFT_START = { start: true } as const;
const SOFT_WAIT = { start: false, waitFor: 'no-break' } as const;

export function permitCases(m: FeedModule): Record<string, SuiteCase> {
  // `why` and `resumedLongFed` (wave 357): a hard-cap due, with nothing fed this pass, which the resumed-long bound never holds.
  const base = { isCoordinator: true, cls: 'hard' as const, why: 'hard-cap' as const, resumedLongFed: 0, canRenew: true, roleChanged: false,
    holdOff: false, overlord: 'none' as const, soft: SOFT_WAIT };
  return {
    'a hard trigger starts whatever the soft answer, and keeps its class': () => {
      expect(m.renewalPermit(base)).toEqual({ feed: true, cls: 'hard' });
    },
    'without hibernate-fresh nothing starts, before any other wait': () => {
      expect(m.renewalPermit({ ...base, canRenew: false, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'a coordinator waits for the Overlord, hard included; an unmeasured Overlord waits too': () => {
      expect(m.renewalPermit({ ...base, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, overlord: 'unmeasured' })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, overlord: 'active' })).toEqual({ feed: true, cls: 'hard' });
    },
    'a session that is not a coordinator never waits for the Overlord': () => {
      expect(m.renewalPermit({ ...base, isCoordinator: false, overlord: 'draining' })).toEqual({ feed: true, cls: 'hard' });
    },
    'a soft trigger takes the soft answer: its wait, or a start': () => {
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: SOFT_WAIT })).toEqual({ feed: false, waitFor: 'no-break' });
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: { start: false, waitFor: 'unmeasured' } })).toEqual({ feed: false, waitFor: 'unmeasured' });
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: SOFT_START })).toEqual({ feed: true, cls: 'soft' });
    },
    'a hold-off that stands holds a hard trigger too, after the host and before the Overlord (review 2149 F1)': () => {
      expect(m.renewalPermit({ ...base, holdOff: true })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, cls: 'soft', soft: SOFT_START })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, canRenew: false })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'a coordinator whose role no longer reads as one waits, before the hold-off (review 2149 F12)': () => {
      expect(m.renewalPermit({ ...base, roleChanged: true })).toEqual({ feed: false, waitFor: 'role-changed' });
      expect(m.renewalPermit({ ...base, roleChanged: true, holdOff: true })).toEqual({ feed: false, waitFor: 'role-changed' });
      expect(m.renewalPermit({ ...base, roleChanged: true, canRenew: false })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'holdOffStands: a hold-off stands until the generation\'s age reaches its end': () => {
      expect(m.holdOffStands({ generationAgeObservedMs: 9, holdOffUntilObservedMs: 10 })).toBe(true);
      expect(m.holdOffStands({ generationAgeObservedMs: 10, holdOffUntilObservedMs: 10 })).toBe(false);
      expect(m.holdOffStands({ generationAgeObservedMs: 0, holdOffUntilObservedMs: null })).toBe(false);
    },
    'the Overlord wait comes before the soft answer': () => {
      expect(m.renewalPermit({ ...base, cls: 'soft', overlord: 'carded', soft: SOFT_START })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, cls: 'soft', overlord: 'carded', soft: SOFT_WAIT })).toEqual({ feed: false, waitFor: 'overlord-first' });
    },
  };
}

// ------------------------------------------------------------------------------------------------------------- renewalFeed

const T0 = 1_000_000;
const feed = (m: FeedModule, over: Partial<Parameters<FeedModule['renewalFeed']>[0]>) => m.renewalFeed({
  state: 'active', deadlineAt: null, now: T0, due: null, drained: false, handoverAt: null, renudged: false, unansweredClaimAt: null,
  disarmed: false, ...over,
});

export function feedCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'active: a permitted due is fed; nothing else is': () => {
      expect(feed(m, { due: { cls: 'soft' } })).toEqual([{ kind: 'due', cls: 'soft' }]);
      expect(feed(m, { drained: true, handoverAt: T0 - 1 })).toEqual([]);
    },
    'degraded: only a hard due is fed': () => {
      expect(feed(m, { state: 'degraded', due: { cls: 'hard' } })).toEqual([{ kind: 'due', cls: 'hard' }]);
      expect(feed(m, { state: 'degraded', due: { cls: 'soft' } })).toEqual([]);
    },
    'a due is fed only from rest': () => {
      for (const s of GENERATION_STATES.filter((x) => x !== 'active' && x !== 'degraded')) {
        expect(feed(m, { state: s, due: { cls: 'hard' } }).some((e) => e.kind === 'due'), s).toBe(false);
      }
    },
    'draining: drained is fed when measured, then the deadline when it has passed': () => {
      expect(feed(m, { state: 'draining', deadlineAt: T0 + 1, drained: true })).toEqual([{ kind: 'drained' }]);
      expect(feed(m, { state: 'draining', deadlineAt: T0 + 1, drained: false })).toEqual([]);
      // Drained is measured now: at or after the deadline it is too late, and the deadline is fed alone.
      expect(feed(m, { state: 'draining', deadlineAt: T0, drained: true })).toEqual([{ kind: 'deadline' }]);
    },
    'checkpointed: a handover written before the deadline is fed before it (m6); one written at or after it is not': () => {
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 6, drained: true })).toEqual([{ kind: 'handover' }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 5, drained: true })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, handoverAt: T0 - 1, drained: true })).toEqual([{ kind: 'handover' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, drained: true })).toEqual([]);
    },
    'checkpointed: a note written while the session is not drained (the turn the ask started) waits; the deadline still clears (wave 357, H)': () => {
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, handoverAt: T0 - 1, drained: false })).toEqual([]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 6, drained: false })).toEqual([{ kind: 'deadline' }]);
    },
    'carded: nudge-due once its nudge point (the deadline less the lane period) has passed, never twice': () => {
      const deadlineAt = T0 + RENEWAL_LANE_PERIOD_MS;
      expect(feed(m, { state: 'carded', deadlineAt })).toEqual([{ kind: 'nudge-due' }]);
      expect(feed(m, { state: 'carded', deadlineAt: deadlineAt + 1 })).toEqual([]);
      expect(feed(m, { state: 'carded', deadlineAt, renudged: true })).toEqual([]);
      // At or after the deadline no nudge is fed: the card is not asked of a generation that degrades now (review 2149 F15).
      expect(feed(m, { state: 'carded', deadlineAt: T0 })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'carded', deadlineAt: T0 + 1 })).toEqual([{ kind: 'nudge-due' }]);
      expect(m.nudgeAtOf(deadlineAt)).toBe(T0);
    },
    'clearing: a try claimed and never answered is fed as after the first half at the deadline, before it (review 2149 F6)': () => {
      expect(feed(m, { state: 'clearing', deadlineAt: T0, unansweredClaimAt: T0 - 50 })).toEqual([{ kind: 'host-failed', afterEnd: true }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0 + 1, unansweredClaimAt: T0 - 50 })).toEqual([]);
      expect(feed(m, { state: 'carded', deadlineAt: T0 + RENEWAL_LANE_PERIOD_MS + 1, unansweredClaimAt: T0 - 50 })).toEqual([]);
    },
    'wave 356: at the clearing deadline, a process that ran a lane period before the episode began is fed host-kept, after every answer and before the deadline': () => {
      const ep = T0 - 90_000;
      const asleepNever = { kind: 'measured', value: null } as const;
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: ep - RENEWAL_LANE_PERIOD_MS, episodeFrom: ep, hibernatedAt: asleepNever }))
        .toEqual([{ kind: 'host-kept' }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, unansweredClaimAt: T0 - 50, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever }))
        .toEqual([{ kind: 'host-failed', afterEnd: true }, { kind: 'host-kept' }, { kind: 'deadline' }]);
      // Not before the deadline, never in another state, and never on a process a lane period young, unmeasured or unread.
      expect(feed(m, { state: 'clearing', deadlineAt: T0 + 1, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([]);
      for (const s of GENERATION_STATES.filter((x) => x !== 'clearing')) {
        expect(feed(m, { state: s, deadlineAt: T0, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever }).some((e) => e.kind === 'host-kept'), s).toBe(false);
      }
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: ep - RENEWAL_LANE_PERIOD_MS + 1, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: null, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: 1, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
    },
    'wave 356 fix round 1 (F1): a hibernated marker from the episode means ccd stopped the roll part-way, so a kept process is not fed host-kept': () => {
      const ep = T0 - 90_000;
      const old = ep - 3_600_000;
      const at = (value: number | null) => ({ kind: 'measured', value }) as const;
      // A marker written in the episode (or within the clock margin before it): the roll began, so the item is raised.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep + 20_000) })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep) })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep - RENEWAL_LANE_PERIOD_MS) })).toEqual([{ kind: 'deadline' }]);
      // An unmeasured marker proves nothing, as an unmeasured process start does; an unread one (absent) feeds nothing either.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: { kind: 'unmeasured', why: 'no registry row' } }))
        .toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep })).toEqual([{ kind: 'deadline' }]);
      // Control: a marker from before the episode (beyond the margin) is an earlier sleep, and the kept process is fed host-kept.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep - RENEWAL_LANE_PERIOD_MS - 1) }))
        .toEqual([{ kind: 'host-kept' }, { kind: 'deadline' }]);
    },
    'wave 356: a late proof plans the settle with its proof in words, and nothing else does': () => {
      const proof = { kind: 'late-proof', readAt: Date.UTC(2026, 11, 8, 18, 55, 32), passedAt: Date.UTC(2026, 11, 8, 18, 56, 10) } as const;
      expect(m.actsOfStep(['settle-item'], 'degraded', proof)).toEqual([{ kind: 'settle-item',
        why: 'The server proved the session itself after the renewal degraded: its conversation read its current card by 2026-12-08T18:55:32.000Z and passed a start round at 2026-12-08T18:56:10.000Z, so it is working again.' }]);
      expect(m.actsOfStep(['settle-item'], 'degraded', { kind: 'deadline' })).toEqual([]);
    },
    'wave 356: itemsToSettle takes the stay\'s degraded items still open, and no other': () => {
      const p = m.renewalItemPrefix('s-a', 3);
      const it = (title: string, state: ItemState) => ({ title, state, raisedAt: T0, closedAt: null });
      const items = [it(`${p}: x`, 'open'), it(`${p}: y`, 'checking'), it(`${p}: z`, 'done'), it(`${p}: w`, 'dismissed'),
        it(`${p}: v`, 'withdrawn'), it(`${m.renewalItemPrefix('s-a', 3, 'kill-failed')}: u`, 'open'), it(`${m.renewalItemPrefix('s-a', 4)}: t`, 'open')];
      expect(m.itemsToSettle(items, p)).toEqual([items[0]]);
    },
    'a disarmed live walk is fed disarmed alone in every renewing state, and nothing at rest (review 2149 F13)': () => {
      for (const s of GENERATION_STATES) {
        const renewing = ['draining', 'checkpointed', 'clearing', 'carded', 'probing'].includes(s);
        expect(feed(m, { state: s, deadlineAt: renewing ? T0 : null, drained: true, disarmed: true, due: { cls: 'hard' } }), s)
          .toEqual(renewing ? [{ kind: 'disarmed' }] : s === 'active' || s === 'degraded' ? [{ kind: 'due', cls: 'hard' }] : []);
      }
    },
    'every state with a deadline gets one when it has passed, and only then': () => {
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(feed(m, { state: s, deadlineAt: T0 }).at(-1), s).toEqual({ kind: 'deadline' });
        expect(feed(m, { state: s, deadlineAt: T0 + 1 }).some((e) => e.kind === 'deadline'), s).toBe(false);
      }
    },
    'a handover counts for the walk only when written since checkpointed began, and for a seal only from the walk\'s stored entry': () => {
      expect(m.handoverSince(T0, T0)).toBe(T0);
      expect(m.handoverSince(T0 - 1, T0)).toBeNull();
      expect(m.handoverSince(null, T0)).toBeNull();
      // Wave 358: the seal's window opens at the walk's stored entry into checkpointed, a note at the entry itself included, and
      // it has no end, so a late deadline beat never drops a note of this walk.
      expect(m.handoverInRenewal(T0, { kind: 'entry', at: T0 })).toBe(true);
      expect(m.handoverInRenewal(T0 - 1, { kind: 'entry', at: T0 })).toBe(false);
      expect(m.handoverInRenewal(T0 + 3_600_000, { kind: 'entry', at: T0 })).toBe(true);
      // With no stored entry, wave 357 fix round 1's episode form (F2): the window opens after the newest earlier episode.
      expect(m.handoverInRenewal(T0 + 1, { kind: 'episode', earlier: T0 })).toBe(true);
      expect(m.handoverInRenewal(T0, { kind: 'episode', earlier: T0 })).toBe(false);
      expect(m.handoverInRenewal(T0 - 3_600_000, { kind: 'episode', earlier: null })).toBe(true);
    },
    'beforeDeadline: strictly before, and a state with no deadline takes every fact': () => {
      expect(m.beforeDeadline(T0 - 1, T0)).toBe(true);
      expect(m.beforeDeadline(T0, T0)).toBe(false);
      expect(m.beforeDeadline(T0 + 1, null)).toBe(true);
    },
  };
}

// --------------------------------------------------------------------------------------------- renewAnswerEvent / renewOwed

const ANSWERS: Record<RenewKind, RenewResult> = {
  started: { kind: 'started' }, refused: { kind: 'refused', reason: 'busy' }, 'kill-failed': { kind: 'kill-failed' },
  'capability-missing': { kind: 'capability-missing' }, 'wake-failed': { kind: 'wake-failed' },
  'wake-unrestored': { kind: 'wake-unrestored' }, unproven: { kind: 'unproven' }, unreachable: { kind: 'unreachable', detail: 'x' },
};

export function answerCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'each renew answer lands on its side of the receipt\'s first half; unknown and unproven count as after it': () => {
      expect(Object.fromEntries(Object.entries(ANSWERS).map(([k, r]) => [k, m.renewAnswerEvent(r)]))).toEqual({
        started: { kind: 'host-ended' },
        refused: { kind: 'host-failed', afterEnd: false }, 'kill-failed': { kind: 'host-failed', afterEnd: false },
        'capability-missing': { kind: 'host-failed', afterEnd: false },
        'wake-failed': { kind: 'host-gave-up' }, 'wake-unrestored': { kind: 'host-failed', afterEnd: true },
        unproven: { kind: 'host-failed', afterEnd: true }, unreachable: { kind: 'host-failed', afterEnd: true },
      });
    },
    'a clearing generation owes its current try once, and nothing outside clearing': () => {
      expect(m.renewOwed('clearing', 1, [])).toBe(1);
      expect(m.renewOwed('clearing', 1, [1])).toBeNull();
      expect(m.renewOwed('clearing', 2, [1])).toBe(2);
      expect(m.renewOwed('clearing', 0, [])).toBeNull();
      for (const s of GENERATION_STATES.filter((x) => x !== 'clearing')) expect(m.renewOwed(s, 1, []), s).toBeNull();
    },
    'a step\'s acts: the checkpoint, the ask, the nudge, the hold-off and the item; never a renew, a hold or a mint': () => {
      expect(m.actsOfStep(['hold-deliveries', 'release-deliveries', 'start-probes', 'mint-next', 'end-this', 'renew'], 'clearing', { kind: 'deadline' })).toEqual([]);
      expect(m.actsOfStep(['assemble-checkpoint', 'ask-handover'], 'draining', { kind: 'drained' }))
        .toEqual([{ kind: 'assemble-checkpoint' }, { kind: 'ask-handover' }]);
      expect(m.actsOfStep(['release-deliveries', 'set-hold-off'], 'clearing', { kind: 'host-failed', afterEnd: false })).toEqual([{ kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['renudge-card', 'start-probes'], 'probing', { kind: 'probes', passed: false })).toEqual([{ kind: 'renudge-card' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'carded', { kind: 'deadline' }))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('carded', { kind: 'deadline' }) }, { kind: 'set-hold-off' }]);
    },
    'every step into degraded sets the hold-off too; the item follows the renewal\'s last answer (review 2149 F1, F5)': () => {
      const refused = { kind: 'host-failed', afterEnd: false } as const;
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', refused))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', refused) }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', { kind: 'host-gave-up' }))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', { kind: 'host-gave-up' }) }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', { kind: 'deadline' }, 'unproven'))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', { kind: 'deadline' }), about: 'unproven' }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'set-hold-off'], 'draining', { kind: 'deadline' })).toEqual([{ kind: 'set-hold-off' }]);
      // Wave 361: a refusal before the call degrades with its own words, which step refused and its detail.
      const lasting = { kind: 'refused-before-call', lasting: true, why: 'the set write was refused: route exited 2' } as const;
      expect(m.degradeWhy('clearing', lasting)).toBe('the set write was refused: route exited 2');
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', lasting))
        .toEqual([{ kind: 'raise-item', why: 'the set write was refused: route exited 2', refused: true }, { kind: 'set-hold-off' }]);
      // Review 5778 F3: only a refusal before the call marks its item `refused`, so only it reads the refusal how lines.
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'probing', { kind: 'probes', passed: false } as const))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('probing', { kind: 'probes', passed: false } as const) }, { kind: 'set-hold-off' }]);
    },
    'exit 6 raises its own item whatever the step; no other answer does (review 2149 F4)': () => {
      for (const [k, r] of Object.entries(ANSWERS)) {
        expect(m.answerActs(r), k).toEqual(k === 'kill-failed' ? [{ kind: 'raise-item', why: expect.any(String), about: 'kill-failed' }] : []);
      }
    },
    'a degraded generation re-plans its item on every pass while none stands on its programme; no other state does (review 2149 F3)': () => {
      for (const s of GENERATION_STATES) {
        expect(m.standingActs(s, 'none'), s).toEqual(s === 'degraded' ? [{ kind: 'raise-item', why: expect.any(String) }] : []);
      }
      expect(m.standingActs('degraded', 'stands')).toEqual([]);
      expect(m.standingActs('degraded', 'no-programme')).toEqual([]);
      expect(m.renewalItemPrefix('a', 2)).toBe('Renewal of a (generation 2) degraded');
      expect(m.renewalItemPrefix('a', 2, 'kill-failed')).toBe('Renewal of a (generation 2) stopped its unit');
    },
    'an item raised in this stay stands in every state; one of an earlier stay while it waits, or once closed in this stay (wave 352)': () => {
      const p = m.renewalItemPrefix('a', 2);
      const waits = (s: ItemState): boolean => OPEN_ITEM_STATES.includes(s);
      // A waiting item has no close time; a closed one (done, dismissed, withdrawn) was closed at `closedAt`.
      const item = (state: ItemState, raisedAt: number, closedAt: number, title = `${p}: why`) =>
        ({ title, state, raisedAt, closedAt: waits(state) ? null : closedAt });
      const STAY = 1_000;
      for (const s of ITEM_STATES) {
        // Raised in this stay, at its entry or after it: the item stands, whatever its state.
        expect(m.renewalItemStanding([item(s, STAY, STAY + 1)], p, STAY), `${s} at the entry`).toBe(true);
        expect(m.renewalItemStanding([item(s, STAY + 5, STAY + 6)], p, STAY), `${s} after it`).toBe(true);
        // Raised at the entry and closed by a wall clock that stepped back before the stay (review 5412 F7): its raise time
        // still makes it this stay's, so the close time is not the only clause that can hold it.
        expect(m.renewalItemStanding([item(s, STAY, STAY - 1)], p, STAY), `${s} at the entry, closed before it by the clock`).toBe(true);
        // Raised in an earlier stay and closed before this one began: it stands only while it still waits on the operator.
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY - 1)], p, STAY), `${s} earlier`).toBe(waits(s));
        // Raised in an earlier stay and closed during this one, at its entry or after it: the answer covers this stay (fix round 1, F1).
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY)], p, STAY), `${s} earlier, closed at the entry`).toBe(true);
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY + 5)], p, STAY), `${s} earlier, closed in the stay`).toBe(true);
      }
      // No item, or only items of another generation, another session or the exit-6 item: none stands (review 2149 F3).
      expect(m.renewalItemStanding([], p, STAY)).toBe(false);
      expect(m.renewalItemStanding([item('done', STAY, STAY + 1, `${m.renewalItemPrefix('a', 3)}: why`)], p, STAY)).toBe(false);
      expect(m.renewalItemStanding([item('open', STAY, STAY, `${m.renewalItemPrefix('a', 2, 'kill-failed')}: why`)], p, STAY)).toBe(false);
      expect(m.renewalItemStanding([item('open', STAY, STAY, 'Something else')], p, STAY)).toBe(false);
    },
    'the item\'s words are true for each answer (review 2149 F5): asleep on 4, nothing proven on 5, the old conversation on 7': () => {
      expect(m.itemStandsWords('wake-failed')).toMatch(/sleep/);
      expect(m.itemStandsWords('wake-unrestored')).toMatch(/no conversation running/);
      expect(m.itemStandsWords('unproven')).toMatch(/old conversation/);
      expect(m.itemStandsWords('kill-failed')).toMatch(/unsupervised/);
      expect(m.itemStandsWords(undefined)).toMatch(/current conversation/);
      for (const a of ['wake-failed', 'wake-unrestored', 'unproven', 'unreachable', 'kill-failed']) expect(m.itemAboutOf(a), a).toBe(a);
      for (const a of ['started', 'refused', 'capability-missing', null]) expect(m.itemAboutOf(a), String(a)).toBeUndefined();
    },
    'the degraded item says why, by the state left and the event': () => {
      expect(m.degradeWhy('probing', { kind: 'probes', passed: false })).toMatch(/second probe round failed/);
      expect(m.degradeWhy('clearing', { kind: 'deadline' })).toMatch(/clearing deadline/);
      expect(m.degradeWhy('carded', { kind: 'deadline' })).toMatch(/card/);
      expect(m.degradeWhy('clearing', { kind: 'host-gave-up' })).toMatch(/could not wake/);
      expect(m.degradeWhy('carded', { kind: 'disarmed' })).toMatch(/switched off/);
    },
  };
}

// --------------------------------------------------------------------------------------------------------- renewalHoldsMail

export function holdsMailCases(m: FeedModule): Record<string, SuiteCase> {
  const peer = { fromId: 'lane-a-project-a', subject: 'hello' };
  const ask = { fromId: 'operator', subject: m.RENEWAL_HANDOVER_SUBJECT };
  return {
    'deliveries are held from draining to probing, and released at rest': () => {
      for (const s of GENERATION_STATES) {
        expect(m.renewalHoldsMail(s, peer), s).toBe(['draining', 'checkpointed', 'clearing', 'carded', 'probing'].includes(s));
      }
      expect(m.renewalHoldsMail(undefined, peer)).toBe(false);
    },
    'the handover ask passes the gate; the same subject from anyone else does not; an unread origin is held': () => {
      expect(m.renewalHoldsMail('checkpointed', ask)).toBe(false);
      expect(m.renewalHoldsMail('checkpointed', { fromId: 'coordinator', subject: m.RENEWAL_HANDOVER_SUBJECT })).toBe(true);
      expect(m.renewalHoldsMail('checkpointed', { fromId: 'operator', subject: 'stall-check' })).toBe(true);
      expect(m.renewalHoldsMail('checkpointed', null)).toBe(true);
    },
    'the handover ask passes only while the note is asked for: draining and checkpointed (review 2149 F10)': () => {
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(m.renewalHoldsMail(s, ask), s).toBe(s !== 'draining' && s !== 'checkpointed');
      }
    },
    'the probe notice passes only in probing, where its start round waits; the same subject from anyone else does not (wave 350)': () => {
      const notice = { fromId: 'operator', subject: m.SPOT_PROBE_SUBJECT };
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(m.renewalHoldsMail(s, notice), s).toBe(s !== 'probing');
      }
      expect(m.renewalHoldsMail('probing', { fromId: 'lane-a-project-a', subject: m.SPOT_PROBE_SUBJECT })).toBe(true);
      expect(m.renewalHoldsMail('probing', ask)).toBe(true);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------- drainVerdict

const NOW = 50_000_000;
const ROW: HibernateRow = {
  id: 'lane-a-project-a', status: 'idle', archivedAt: null, bucket: 'idle', held: null, unmeasured: [], statusUnmeasured: false,
  dialogPending: false, background: null, subagents: null, stranded: null, swapBlocked: null, substrate: null,
};
const MARK: Extract<HibernateMark, { ok: true }> = { ok: true, state: 'done', bg: 0, crons: 0, turnAt: NOW - 2_000, stopAt: NOW - 1_000, restartAt: null };
const LIVE = (word = 'idle', mark: HibernateMark = MARK): HibernateLive => ({ kind: 'read', word: { ok: true, word }, mark });

export function drainCases(m: DrainModule): Record<string, SuiteCase> {
  return {
    'a finished turn of an idle pane is drained at once: no quiet window': () => {
      expect(m.drainVerdict(ROW, LIVE(), NOW)).toEqual({ held: false });
    },
    'the facts a renewal sets aside do not hold: a done badge, a programme hold': () => {
      expect(m.drainVerdict({ ...ROW, bucket: 'done', held: 'program:a wave:1/2' }, LIVE(), NOW)).toEqual({ held: false });
    },
    'the facts it keeps hold: a running turn, a menu, background work, subagents, scheduled work, an unfinished marker': () => {
      expect(m.drainVerdict(ROW, LIVE('busy'), NOW)).toEqual({ held: true, reason: 'live-word' });
      expect(m.drainVerdict({ ...ROW, dialogPending: true }, LIVE(), NOW)).toMatchObject({ held: true });
      expect(m.drainVerdict({ ...ROW, background: 'shell' } as unknown as HibernateRow, LIVE(), NOW)).toEqual({ held: true, reason: 'background' });
      expect(m.drainVerdict({ ...ROW, subagents: [{ id: 'x' }] } as unknown as HibernateRow, LIVE(), NOW)).toEqual({ held: true, reason: 'roster' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, crons: 1 }), NOW)).toEqual({ held: true, reason: 'scheduled' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, bg: 1 }), NOW)).toEqual({ held: true, reason: 'marker-background' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, state: 'working' }), NOW)).toEqual({ held: true, reason: 'marker' });
    },
    'an unread live state and an unmeasured pane hold, never drain': () => {
      expect(m.drainVerdict(ROW, { kind: 'unread' }, NOW)).toEqual({ held: true, reason: 'unmeasured' });
      expect(m.drainVerdict(ROW, { kind: 'read', word: { ok: false, reason: 'unmeasured' }, mark: MARK }, NOW)).toEqual({ held: true, reason: 'unmeasured' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ok: false, reason: 'unreadable' }), NOW)).toEqual({ held: true, reason: 'marker' });
    },
  };
}

// ----------------------------------------------------------------------------------------------------------- compactRefusal

export function compactCases(m: CompactModule): Record<string, SuiteCase> {
  return {
    'compact is refused while continuity and launch-profile are both live, with the reason; any other field passes': () => {
      const rows = (...on: string[]) => (lane: string): boolean => on.includes(lane);
      expect(m.compactRefusal('compact', rows('continuity', 'launch-profile'))).toBe(m.COMPACT_OWNED_DETAIL);
      for (const f of ['class', 'effort', 'subagent', 'workflow', 'browser']) expect(m.compactRefusal(f, rows('continuity', 'launch-profile')), f).toBeNull();
    },
    'one row in shadow, or both, and the doors write compact as before (review 2149 F11)': () => {
      const rows = (...on: string[]) => (lane: string): boolean => on.includes(lane);
      expect(m.compactRefusal('compact', rows('continuity'))).toBeNull();
      expect(m.compactRefusal('compact', rows('launch-profile'))).toBeNull();
      expect(m.compactRefusal('compact', rows())).toBeNull();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------- cardReadEventOf

/** A `carded` generation's card read as the lane feeds it, and as the probe door's `carded` window reads it (wave 351 F2; the
 *  mutant set is wave 354's, A6). */
export function cardReadEventCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'no read is no event': () => {
      expect(m.cardReadEventOf(null, T0)).toBeNull();
      expect(m.cardReadEventOf(null, null)).toBeNull();
    },
    'a read before the deadline is fed, matching only when it was of the current card': () => {
      expect(m.cardReadEventOf({ at: T0 - 1, current: true }, T0)).toEqual({ kind: 'card-read', hashMatches: true });
      expect(m.cardReadEventOf({ at: T0 - 1, current: false }, T0)).toEqual({ kind: 'card-read', hashMatches: false });
    },
    'a read at or after the deadline is not fed (m6), current or not': () => {
      for (const at of [T0, T0 + 1]) {
        expect(m.cardReadEventOf({ at, current: true }, T0), String(at)).toBeNull();
        expect(m.cardReadEventOf({ at, current: false }, T0), String(at)).toBeNull();
      }
    },
    'a state with no deadline takes every read': () => {
      expect(m.cardReadEventOf({ at: T0 + 1, current: true }, null)).toEqual({ kind: 'card-read', hashMatches: true });
      expect(m.cardReadEventOf({ at: T0 + 1, current: false }, null)).toEqual({ kind: 'card-read', hashMatches: false });
    },
  };
}

// ------------------------------------------------------------------------------------------------------ hibernatedReadingOf

/** The registry row's hibernated marker as the generations lane's gather reads it (wave 356 fix round 2, F1 and F2): measured
 *  only when the row's read of the marker was measured, so a roll ccd stopped part-way is never read as "no marker". */
export function hibernatedReadingCases(m: FeedModule): Record<string, SuiteCase> {
  const clean = { hibernatedAt: null, lifecycleUnmeasured: [] } as const;
  return {
    'no registry row is unmeasured': () => {
      expect(m.hibernatedReadingOf(undefined)).toEqual({ kind: 'unmeasured', why: 'no registry row' });
    },
    'a stop stamp that did not read is unmeasured, whatever time the row carries': () => {
      expect(m.hibernatedReadingOf({ ...clean, lifecycleUnmeasured: ['stopped'] })).toEqual({ kind: 'unmeasured', why: 'stop stamp unreadable' });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: ['started', 'stopped'] }).kind).toBe('unmeasured');
    },
    'a listed marker that did not read, with no stop stamp, is unmeasured, never "no marker" (F1)': () => {
      expect(m.hibernatedReadingOf({ ...clean, plainFieldUnreadable: true }))
        .toEqual({ kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: [], plainFieldUnreadable: true }).kind).toBe('unmeasured');
    },
    'a listed marker with a time is measured with that time': () => {
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: [] })).toEqual({ kind: 'measured', value: T0 });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: ['started'] })).toEqual({ kind: 'measured', value: T0 });
    },
    'no marker is a measured null': () => {
      expect(m.hibernatedReadingOf(clean)).toEqual({ kind: 'measured', value: null });
    },
  };
}

// ------------------------------------------------------------------------------------------- raiseDegraded's own re-check

const ACT_COORD = 'lane-a-project-a';

/** The act's re-check before it raises (fix round 1 of wave 352, F2): an item answered between the lane's plan and the act
 *  stands, and a process with no memo of the raise (a restart) asks the store. Each case runs the act on its own store, one
 *  programme whose work run the coordinator claims, and gives each run of the act a fresh memo, as a restarted server has. */
export function raiseActCases(m: ActsModule): Record<string, SuiteCase> {
  const STAY = 5_000;
  const target = { genId: 1, identity: ACT_COORD, sessionId: ACT_COORD, role: 'coordinator' as const, n: 1, startId: 1, cls: 'hard' as const, episode: STAY };
  const setUp = () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-raise-act-'), '.ccrc', 'coord.db')));
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ACT_COORD);
    // No live generation row: the act takes the target's episode as the stay.
    const run = (now: number) => m.runRenewalActs({ coord: s, host: {} as SessionHost, mail: () => true, now: () => now, log: () => {}, memo: new Set() },
      [{ target, act: { kind: 'raise-item', why: 'its renewal did not complete' } }]);
    const items = () => s.db.prepare('SELECT state FROM operator_items ORDER BY id').all();
    return { s, run, items };
  };
  return {
    'with no item for the stay, the act raises one (control)': async () => {
      const f = setUp();
      expect((await f.run(STAY + 1)).raised).toBe(1);
      expect(f.items()).toEqual([{ state: 'open' }]);
    },
    'a raise planned before the stay\'s item was answered raises no second one, with no memo of the first': async () => {
      const f = setUp();
      await f.run(STAY + 1);
      const id = (f.s.db.prepare('SELECT id FROM operator_items').get() as { id: number }).id;
      expect(f.s.moveItem(id, 'dismiss', 'operator', {}, STAY + 2, { programmeHasOpenRun: false }).ok).toBe(true);
      expect((await f.run(STAY + 3)).raised).toBe(0);
      expect(f.items()).toEqual([{ state: 'dismissed' }]);
    },
  };
}

/** Wave 356: the late proof's settle act, on a real store. */
export function settleActCases(m: ActsModule): Record<string, SuiteCase> {
  const N = 2;
  const target = { genId: 1, identity: ACT_COORD, sessionId: ACT_COORD, role: 'coordinator' as const, n: N, startId: 1, cls: null, episode: 5_000 };
  const WHY = 'proved late';
  const setUp = () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-settle-act-'), '.ccrc', 'coord.db')));
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ACT_COORD);
    const raise = (title: string) => s.raiseItem({ program: 'prog-a', runId: null, raisedBy: ACT_COORD, kind: 'do', title, why: 'w', how: ['h'],
      options: null, neededBy: 'soon', soonLabel: 'renewal', secretSlot: null, operatorClass: 'O5' }, 5_000, 'ccrc');
    const logs: string[] = [];
    const run = (role: 'coordinator' | 'overlord' = 'coordinator') => m.runRenewalActs({ coord: s, host: {} as SessionHost, mail: () => true,
      now: () => 9_000, log: (line: string) => { logs.push(line); }, memo: new Set() }, [{ target: { ...target, role }, act: { kind: 'settle-item', why: WHY } }]);
    const rows = () => s.db.prepare('SELECT state FROM operator_items ORDER BY id').all();
    return { s, raise, run, rows, logs };
  };
  const DEGRADED = `Renewal of ${ACT_COORD} (generation ${N}) degraded: x`;
  const UNIT = `Renewal of ${ACT_COORD} (generation ${N}) stopped its unit: x`;
  return {
    'an open degraded item is settled by the server, once, with the proof as its note': async () => {
      const f = setUp();
      f.raise(DEGRADED);
      expect((await f.run()).settled).toBe(1);
      expect((await f.run()).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'done' }]);
      expect(f.s.db.prepare("SELECT act, actor, note FROM operator_item_events WHERE act = 'settle'").all()).toEqual([{ act: 'settle', actor: 'ccrc', note: WHY }]);
    },
    'an item the operator ticked is left checking': async () => {
      const f = setUp();
      const id = f.raise(DEGRADED);
      expect(f.s.moveItem(id, 'tick', 'operator', { answer: null }, 6_000, { programmeHasOpenRun: true }).ok).toBe(true);
      expect((await f.run()).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'checking' }]);
    },
    'exit 6\'s item and another generation\'s item are left open': async () => {
      const f = setUp();
      f.raise(UNIT);
      f.raise(`Renewal of ${ACT_COORD} (generation ${N + 1}) degraded: x`);
      expect((await f.run()).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'open' }, { state: 'open' }]);
    },
    'a role with no programme settles nothing': async () => {
      const f = setUp();
      f.raise(DEGRADED);
      expect((await f.run('overlord')).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'open' }]);
    },
    'a settle that finds no open item says so, naming the programme and the prefix (fix round 1, m2)': async () => {
      const f = setUp();
      f.raise(UNIT);
      expect((await f.run()).settled).toBe(0);
      const said = f.logs.filter((l) => l.includes('holds no open item titled'));
      expect(said, f.logs.join('\n')).toHaveLength(1);
      expect(said[0]).toContain('programme prog-a');
      expect(said[0]).toContain(`"Renewal of ${ACT_COORD} (generation ${N}) degraded`);
    },
  };
}

// --------------------------------------------------------------------------------------------------------------- the sets

const FEED_TS = path.join(SRC, 'renewalFeed.ts');
const allFeed = (m: FeedModule): Record<string, SuiteCase> =>
  ({ ...permitCases(m), ...feedCases(m), ...answerCases(m), ...holdsMailCases(m) });

const PERMIT_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'P1 the host unchecked', old: "  if (!i.canRenew) return { feed: false, waitFor: 'capability-missing' };\n", new: '' },
    { id: 'P2 a hard coordinator skips the Overlord', old: "if (i.isCoordinator && !overlordFirst(i.overlord))", new: "if (i.isCoordinator && i.cls === 'soft' && !overlordFirst(i.overlord))" },
    { id: 'P3 a hard trigger takes the soft answer', old: "if (i.cls === 'soft' && !i.soft.start)", new: 'if (!i.soft.start)' },
    { id: 'P4 the soft answer before the Overlord', old: "  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };\n  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };",
      new: "  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };\n  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };" },
    { id: 'P5 a hard trigger ignores the hold-off', old: "  if (i.holdOff) return { feed: false, waitFor: 'hold-off' };\n", new: '' },
    { id: 'P6 the role not re-read', old: "  if (i.roleChanged) return { feed: false, waitFor: 'role-changed' };\n", new: '' },
    { id: 'P7 a hold-off that ended still stands', old: 't.generationAgeObservedMs < t.holdOffUntilObservedMs', new: 't.generationAgeObservedMs <= t.holdOffUntilObservedMs' },
  ],
  suite: allFeed,
};

const FEED_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    // Wave 356 moved the deadline's push below the clearing re-measure, so the deadline is put first by `unshift`.
    { id: 'F1 the deadline fed first', old: "  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push({ kind: 'deadline' });",
      new: "  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.unshift({ kind: 'deadline' });" },
    { id: 'F2 a late fact fed', old: 'const events = stamped.filter((s) => beforeDeadline(s.at, f.deadlineAt))', new: 'const events = stamped.filter(() => true)' },
    { id: 'F3 the boundary inclusive', old: 'return deadlineAt === null || at < deadlineAt;', new: 'return deadlineAt === null || at <= deadlineAt;' },
    { id: 'F4 a soft due from degraded', old: "(f.state === 'degraded' && f.due.cls === 'hard')", new: "f.state === 'degraded'" },
    { id: 'F5 the nudge every pass', old: "if (f.state === 'carded' && !f.renudged && f.deadlineAt !== null", new: "if (f.state === 'carded' && f.deadlineAt !== null" },
    { id: 'F6 the nudge point at the deadline', old: 'return deadlineAt - RENEWAL_LANE_PERIOD_MS;', new: 'return deadlineAt;' },
    { id: 'F7 the deadline one tick late', old: 'if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push', new: 'if (f.deadlineAt !== null && f.now > f.deadlineAt) events.push' },
    { id: 'F8 drained outside draining', old: "if (f.state === 'draining' && f.drained)", new: 'if (f.drained)' },
    { id: 'F9 an earlier renewal\'s handover counts', old: 'return handoverAt !== null && handoverAt >= checkpointedSince ? handoverAt : null;', new: 'return handoverAt;' },
    { id: 'F10 the seal takes any note', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return true;' },
    { id: 'F12 a nudge at the deadline', old: ' && f.now < f.deadlineAt) {', new: ') {' },
    { id: 'F13 an unanswered try read as before the first half', old: "event: { kind: 'host-failed', afterEnd: true } });", new: "event: { kind: 'host-failed', afterEnd: false } });" },
    { id: 'F14 an unanswered try ignored', old: "  if (f.state === 'clearing' && f.unansweredClaimAt !== null", new: "  if (false && f.state === 'clearing' && f.unansweredClaimAt !== null" },
    { id: 'F15 a disarmed walk walks on', old: "  if (f.disarmed && RENEWING_STATES.has(f.state)) return [{ kind: 'disarmed' }];\n", new: '' },
    // Wave 356, cause B: the clearing deadline's re-measure.
    { id: 'F16 the re-measure dropped', old: "events.push({ kind: 'host-kept' });", new: '' },
    { id: 'F17 no margin on the process start', old: 'processStartedAt <= episodeFrom - RENEWAL_LANE_PERIOD_MS', new: 'processStartedAt <= episodeFrom' },
    { id: 'F18 an unmeasured process read as kept', old: "return typeof processStartedAt === 'number' && episodeFrom !== undefined &&", new: "return processStartedAt == null || episodeFrom !== undefined &&" },
    { id: 'F19 the re-measure before the deadline', old: "if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(", new: "if (f.state === 'clearing' && processKept(" },
    // Wave 356 fix round 1 (F1): a hibernated marker from the episode keeps the degrade.
    { id: 'F21 the hibernated marker ignored', old: " && hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null || hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS)", new: '' },
    { id: 'F22 an unmeasured marker read as none', old: "hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null ||", new: "(hibernatedAt?.kind !== 'measured' || hibernatedAt.value === null ||" },
    { id: 'F23 no margin on the marker', old: 'hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS', new: 'hibernatedAt.value < episodeFrom' },
    { id: 'F20 the re-measure in every state', old: "if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(", new: "if (f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(" },
    // Wave 357 fix round 1 (F2): the seal's window opens at the newest earlier renewal episode.
    { id: 'F11 the seal window takes a note of the earlier episode itself', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return window.earlier === null || handoverAt >= window.earlier;' },
    { id: 'F24 no earlier renewal seals no note', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return window.earlier !== null && handoverAt > window.earlier;' },
    // Wave 358: the stored entry opens the window when there is one.
    { id: 'F25 a note at the stored entry itself refused', old: "if (window.kind === 'entry') return handoverAt >= window.at;", new: "if (window.kind === 'entry') return handoverAt > window.at;" },
    { id: 'F26 the stored entry ignored: any note', old: "if (window.kind === 'entry') return handoverAt >= window.at;", new: "if (window.kind === 'entry') return true;" },
  ],
  suite: allFeed,
};

const ANSWER_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'A1 unreachable read as before the first half', old: "case 'wake-unrestored': case 'unproven': case 'unreachable': return { kind: 'host-failed', afterEnd: true };",
      new: "case 'unreachable': return { kind: 'host-failed', afterEnd: false };\n    case 'wake-unrestored': case 'unproven': return { kind: 'host-failed', afterEnd: true };" },
    { id: 'A2 unproven read as before', old: "case 'wake-unrestored': case 'unproven': case 'unreachable':", new: "case 'unproven': return { kind: 'host-failed', afterEnd: false };\n    case 'wake-unrestored': case 'unreachable':" },
    { id: 'A4 wake-failed retried', old: "case 'wake-failed': return { kind: 'host-gave-up' };", new: "case 'wake-failed': return { kind: 'host-failed', afterEnd: true };" },
    { id: 'A5 exit 6 raises no item', old: "return answer.kind === 'kill-failed' ? [", new: "return answer.kind === 'never' as string ? [" },
    { id: 'A6 the degraded item not re-planned', old: "return state === 'degraded' && item === 'none' ? [", new: "return state === 'never' as string && item === 'none' ? [" },
    { id: 'A8 re-planned over an open item', old: "return state === 'degraded' && item === 'none' ? [", new: "return state === 'degraded' && item !== 'no-programme' ? [" },
    // Wave 352: an answered item stands for its stay. A9 is main's reading on the states (main also left out a held item,
    // which the lane's case (b2) pins, since this decider is never told whether an item is held).
    { id: 'A9 only an open item stands', old: '(i.raisedAt >= stay || OPEN_ITEM_STATES.includes(i.state) || (i.closedAt !== null && i.closedAt >= stay))', new: 'OPEN_ITEM_STATES.includes(i.state)' },
    { id: 'A10 an earlier stay\'s open item no longer stands', old: ' || OPEN_ITEM_STATES.includes(i.state) ||', new: ' ||' },
    { id: 'A11 an item of any title stands', old: 'i.title.startsWith(prefix)\n    && ', new: '' },
    { id: 'A12 an item raised at the entry is an earlier stay\'s', old: 'i.raisedAt >= stay ||', new: 'i.raisedAt > stay ||' },
    // Fix round 1 of wave 352 (F1): an answer given while the stay lasts covers it.
    { id: 'A13 an answer in a later stay does not cover it', old: ' || (i.closedAt !== null && i.closedAt >= stay)', new: '' },
    { id: 'A14 an answer at the stay\'s entry is an earlier stay\'s', old: 'i.closedAt >= stay', new: 'i.closedAt > stay' },
    { id: 'A7 every item says the session works on', old: '  switch (about) {\n', new: '  switch (undefined as ItemAbout | undefined) {\n' },
    { id: 'A3 a kill failure read as after', old: "case 'refused': case 'kill-failed': case 'capability-missing':", new: "case 'kill-failed': return { kind: 'host-failed', afterEnd: true };\n    case 'refused': case 'capability-missing':" },
    { id: 'O1 a claimed try owed again', old: 'return claimedTries.includes(attempts) ? null : attempts;', new: 'return attempts;' },
    { id: 'O2 owed outside clearing', old: "if (state !== 'clearing' || attempts < 1) return null;", new: 'if (attempts < 1) return null;' },
    { id: 'S1 a renew run straight off a step', old: "if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off') out.push({ kind: a });",
      new: "if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off') out.push({ kind: a });\n    else if (a === 'renew') out.push({ kind: 'renew', try: 1 });" },
    { id: 'S2 the hold-off dropped', old: "a === 'renudge-card' || a === 'set-hold-off')", new: "a === 'renudge-card')" },
    { id: 'S3 a degraded generation sets no hold-off', old: "  if (actions.includes('raise-item') && !actions.includes('set-hold-off'))", new: "  if (false && actions.includes('raise-item') && !actions.includes('set-hold-off'))" },
    // Wave 356, the late proof's settle.
    { id: 'S5 the settle ignores the item\'s state', old: "i.title.startsWith(prefix) && i.state === 'open'", new: 'i.title.startsWith(prefix)' },
    { id: 'S6 the settle takes any title', old: "i.title.startsWith(prefix) && i.state === 'open'", new: "i.state === 'open'" },
    { id: 'S7 the settle not planned', old: "    else if (a === 'settle-item' && event.kind === 'late-proof') out.push", new: '    else if (false) out.push' },
    { id: 'S4 the item forgets the last answer', old: "...(about === undefined ? {} : { about })", new: '...({})' },
    // Review 5778 F3: a refusal's item is marked, and no other item is.
    { id: 'S8 a refusal\'s item unmarked', old: "about, event.kind === 'refused-before-call'));", new: 'about, false));' },
    { id: 'S9 every item marked a refusal', old: "about, event.kind === 'refused-before-call'));", new: 'about, true));' },
  ],
  suite: allFeed,
};

const HOLDS_MAIL_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'H1 the handover ask held', old: '  if (HANDOVER_STATES.has(state) && origin.subject === RENEWAL_HANDOVER_SUBJECT) return false;\n', new: '' },
    { id: 'H2 any sender\'s notice passes', old: "  if (origin === null || origin.fromId !== 'operator') return true;", new: '  if (origin === null) return true;' },
    { id: 'H3 an unread origin passes', old: "  if (origin === null || origin.fromId !== 'operator') return true;", new: "  if (origin === null) return false;\n  if (origin.fromId !== 'operator') return true;" },
    { id: 'H5 the handover ask passes in every renewing state', old: '  if (HANDOVER_STATES.has(state) && origin.subject', new: '  if (origin.subject' },
    { id: 'H4 probing released early', old: "'clearing', 'carded', 'probing']);", new: "'clearing', 'carded']);" },
    // Wave 350, the start probe race: the probe notice passes in `probing` only.
    { id: 'H6 the probe notice held in probing', old: "  return !(state === 'probing' && origin.subject === SPOT_PROBE_SUBJECT);", new: '  return true;' },
    { id: 'H7 the probe notice passes in every renewing state', old: "!(state === 'probing' && origin.subject", new: '!(origin.subject' },
  ],
  suite: allFeed,
};

const ORDER_SET: MutantSet<OrderModule> = {
  modulePath: path.join(SRC, 'renewalOrder.ts'),
  mutants: [
    { id: 'R1 an unmeasured Overlord lets a coordinator renew', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'none' || overlord === 'active' || overlord === 'unmeasured';" },
    { id: 'R2 a degraded Overlord lets a coordinator renew', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'none' || overlord === 'active' || overlord === 'degraded';" },
    { id: 'R3 no Overlord holds every coordinator', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'active';" },
  ],
  suite: overlordFirstCases,
};

const DRAIN_SET: MutantSet<DrainModule> = {
  modulePath: path.join(SRC, 'renewalDrain.ts'),
  mutants: [
    { id: 'D1 the done badge holds', old: "row: { ...row, bucket: 'idle', held: null },", new: "row: { ...row, held: null }," },
    { id: 'D2 a programme hold holds', old: "row: { ...row, bucket: 'idle', held: null },", new: "row: { ...row, bucket: 'idle' }," },
    { id: 'D3 a quiet window of an hour', old: '  }, now, 0);', new: '  }, now, 3_600_000);' },
    { id: 'D4 measure read as drained', old: "  if (v.act === 'hibernate') return { held: false };", new: "  if (v.act !== 'hold') return { held: false };" },
  ],
  suite: drainCases,
};

const COMPACT_SET: MutantSet<CompactModule> = {
  modulePath: path.join(SRC, 'compactOwner.ts'),
  mutants: [
    { id: 'C1 refused in shadow too', old: "return field === 'compact' && live(CONTINUITY_LANE) && live(LAUNCH_PROFILE_LANE)", new: "return field === 'compact'" },
    { id: 'C2 never refused', old: "return field === 'compact' && live(CONTINUITY_LANE) && live(LAUNCH_PROFILE_LANE) ? COMPACT_OWNED_DETAIL : null;", new: 'return null;' },
    { id: 'C3 continuity alone refuses', old: ' && live(LAUNCH_PROFILE_LANE)', new: '' },
    { id: 'C4 launch-profile alone refuses', old: ' && live(CONTINUITY_LANE)', new: '' },
  ],
  suite: compactCases,
};

const CARD_READ_EVENT_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'K1 the deadline dropped', old: '  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;', new: '  if (read === null) return null;' },
    { id: 'K2 current ignored', old: "return { kind: 'card-read', hashMatches: read.current };", new: "return { kind: 'card-read', hashMatches: true };" },
    { id: 'K3 current inverted', old: "return { kind: 'card-read', hashMatches: read.current };", new: "return { kind: 'card-read', hashMatches: !read.current };" },
    { id: 'K4 a read at the deadline fed', old: '  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;', new: '  if (read === null || !beforeDeadline(read.at - 1, deadlineAt)) return null;' },
  ],
  suite: cardReadEventCases,
};

const RAISE_ACT_SET: MutantSet<ActsModule> = {
  modulePath: path.join(SRC, 'renewalActs.ts'),
  mutants: [
    { id: 'R1 the act raises without asking the store', old: 'if (renewalItemStanding(', new: 'if (false && renewalItemStanding(' },
    // Wave 356: a second decider of standing beside `renewalItemStanding` (the settle's open-only rule read as standing).
    { id: 'R2 a second decider of standing', old: 'if (renewalItemStanding(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix, stay))',
      new: 'if (itemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix).length > 0)' },
  ],
  suite: raiseActCases,
};

const SETTLE_ACT_SET: MutantSet<ActsModule> = {
  modulePath: path.join(SRC, 'renewalActs.ts'),
  mutants: [
    { id: 'D1 exit 6\'s item settled too', old: '  const prefix = renewalItemPrefix(t.sessionId, t.n);\n  const now = deps.now();\n  for (const item of itemsToSettle(',
      new: '  const prefix = `Renewal of ${t.sessionId} (generation ${t.n}) `;\n  const now = deps.now();\n  for (const item of itemsToSettle(' },
    { id: 'D2 the settle ignores the item\'s state', old: 'for (const item of itemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix)) {',
      new: 'for (const item of deps.coord.itemsTitledFrom(program, t.sessionId, prefix)) {' },
    { id: 'D3 the settle in the coordinator\'s name', old: "moveItem(item.id, 'settle', 'ccrc',", new: "moveItem(item.id, 'withdraw', 'coordinator'," },
    { id: 'D4 the proof dropped from the note', old: "{ note: a.why }, now, { programmeHasOpenRun: true });\n    if (res.ok) { r.settled", new: "{ note: null }, now, { programmeHasOpenRun: true });\n    if (res.ok) { r.settled" },
    { id: 'D5 the settle never taken', old: "    case 'settle-item': return settleDegraded(deps, t, a, r, say);\n", new: "    case 'settle-item': return;\n" },
    // Fix round 1 (m2), committed in fix round 2 (F3): the empty settle's log line.
    { id: 'M2 the empty settle says nothing', old: '  if (found === 0) say(', new: '  if (false) say(' },
  ],
  suite: settleActCases,
};

// Wave 356 fix round 2 (F1, F2): each unmeasured arm of the marker's reading.
const HIBERNATED_READING_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'H1 no registry row read as no marker', old: "if (row === undefined) return { kind: 'unmeasured', why: 'no registry row' };",
      new: "if (row === undefined) return { kind: 'measured', value: null };" },
    { id: 'H2 an unreadable stop stamp ignored', old: "  if (row.lifecycleUnmeasured.includes('stopped')) return { kind: 'unmeasured', why: 'stop stamp unreadable' };\n", new: '' },
    { id: 'H3 an unreadable marker read as no marker', old: "  if (row.plainFieldUnreadable === true) return { kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' };\n", new: '' },
  ],
  suite: hibernatedReadingCases,
};

export const RENEWAL_ACT_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/continuity/renewalFeed.ts#renewalPermit': PERMIT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewalFeed': FEED_SET as MutantSet<never>,
  'server/src/continuity/renewalActs.ts#settleDegraded': SETTLE_ACT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewAnswerEvent': ANSWER_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewalHoldsMail': HOLDS_MAIL_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#cardReadEventOf': CARD_READ_EVENT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#hibernatedReadingOf': HIBERNATED_READING_SET as MutantSet<never>,
  'server/src/continuity/renewalOrder.ts#overlordFirst': ORDER_SET as MutantSet<never>,
  'server/src/continuity/renewalDrain.ts#drainVerdict': DRAIN_SET as MutantSet<never>,
  'server/src/continuity/compactOwner.ts#compactRefusal': COMPACT_SET as MutantSet<never>,
  'server/src/continuity/renewalActs.ts#raiseDegraded': RAISE_ACT_SET as MutantSet<never>,
};
