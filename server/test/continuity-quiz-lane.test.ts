// Overlord W1a, the replay quiz piece (plan `w1a-replay-quiz.md` Task 4; spec §3.3.9 C52; W0-28 ruled B), as run 4809 changed it
// ("you should be able to run and get replay quiz results without me"): the weekly quiz lane never asks the operator to run the
// quiz. It raises one item a week only when the unattended run's last tick of the week stopped on a word that physically blocks
// it (`QUIZ_BLOCKED_WORDS`), the item naming what blocks it, and it settles every open quiz item raised before the newest
// confirmed run. It raises nothing while the record path is absent (ask 434, slug quiz-item-waits-for-the-record-path). The
// rules are L1 (`quiz.ts`: `quizBlockedItemText`, `quizItemsToSettle`, `quizLaneVerdict`; the week, `time/rules.ts#utcIsoWeek`);
// the lane (`quizLane.ts`) reads, settles and raises.
import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import {
  QUIZ_BLOCKED_WORDS, QUIZ_ITEM_PROGRAMME, QUIZ_RECORD_READY, QUIZ_SETUP_ACTS, QUIZ_UNATTENDED_GRACE_DAYS, isQuizBlockedWord, isQuizItemTitle,
  quizBlockedItemText, quizBlockedTitle, quizItemsToSettle, quizLaneVerdict, type QuizBlockedWord, type QuizConfirmedRun, type QuizLaneFacts,
} from '../src/continuity/quiz.js';
import { utcIsoWeek } from '../src/time/rules.js';
import { runQuizLane, type QuizLanePort } from '../src/continuity/quizLane.js';
import { insertQuizRun, quizLanePortOf, ruleQuizRun, writeQuizStatus } from '../src/continuity/quizStore.js';
import type { LaneArmQuizTick } from '../../shared/lane-arm.js';
import { ITEM_STEPS_MAX, ITEM_TEXT_MAX, ITEM_TITLE_MAX } from '../../shared/ledgers.js';
import { mkTmp } from './tmpHelpers.js';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { seedRoster, testDeps, withFakeClock } from './helpers.js';
import { loadConfig } from '../src/config.js';
import { parsedFile } from './scan/symbols.js';
import { nameWrites } from './scan/parse.js';
import { fakeTime } from './fakeTime.js';
import { quietAtTestEnd } from './laneQuiet.js';   // D-8140: nothing a watcher fires outlives its test
import { W1A_ARM_ROWS } from '../src/continuity/quiz.js';
import { LANE_ARM_MARKER } from '../../shared/lane-arm.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');
const MON = Date.UTC(2026, 10, 16, 0, 0, 0);       // Monday 2026-11-16, ISO week 2026-W47 (UTC)
const DAY = 86_400_000;
const W47 = '2026-W47';
const W46 = '2026-W46';
const BLOCKED_WORDS = Object.keys(QUIZ_BLOCKED_WORDS) as QuizBlockedWord[];

const tickOf = (over: Partial<LaneArmQuizTick> = {}): LaneArmQuizTick => ({
  week: W47, act: 'tick', outcome: 'waiting', word: 'no-room', detail: 'every account is at 95%', account: null, at: MON + 3 * DAY, ...over,
});
/** A tick as the runner writes a latched setup refusal: no week of its own, a setup act, `refused`, this week's time. */
const setupTickOf = (over: Partial<LaneArmQuizTick> = {}): LaneArmQuizTick => tickOf({
  week: null, act: 'headless', outcome: 'refused', word: 'history-store-absent', detail: 'no history store', at: MON + 3 * DAY, ...over,
});
const facts = (over: Partial<QuizLaneFacts> = {}): QuizLaneFacts => ({
  recordReady: true, now: MON + 4 * DAY, week: utcIsoWeek(MON + DAY), recordedAts: { ok: true, value: [] }, pendingWaits: { ok: true, value: false },
  baseline: { ok: true, exists: false }, itemRaised: { ok: true, value: false }, status: { ok: true, value: tickOf() }, ...over,
});
const blockedFacts = (over: Partial<QuizLaneFacts> = {}): QuizLaneFacts => facts(over);
const raisedItem = (v: ReturnType<typeof quizLaneVerdict>) => {
  if (v.kind !== 'raise') throw new Error(`expected a raise, got ${JSON.stringify(v)}`);
  return v.item;
};

describe('utcIsoWeek: the ISO week, in UTC (slug quiz-week-is-utc)', () => {
  it('names the week and its Monday start', () => {
    expect(utcIsoWeek(MON)).toEqual({ key: '2026-W47', start: MON });
    expect(utcIsoWeek(MON + 7 * DAY - 1)).toEqual({ key: '2026-W47', start: MON });
    expect(utcIsoWeek(MON - 1)).toEqual({ key: '2026-W46', start: MON - 7 * DAY });
  });

  it('crosses a year by the ISO rule', () => {
    expect(utcIsoWeek(Date.UTC(2027, 0, 1, 12)).key).toBe('2026-W53');
    expect(utcIsoWeek(Date.UTC(2027, 0, 4)).key).toBe('2027-W01');
    expect(utcIsoWeek(Date.UTC(2026, 0, 1)).key).toBe('2026-W01');
  });
});

describe('quizLaneVerdict (L1)', () => {
  it('raises nothing while the record path is absent, whatever else holds', () => {
    expect(quizLaneVerdict(facts({ recordReady: false }))).toEqual({ kind: 'hold', why: 'record-path-absent' });
  });

  it('a blocked word of this week raises the blocked item, titled by quizBlockedTitle', () => {
    const v = quizLaneVerdict(blockedFacts());
    expect(v).toEqual({ kind: 'raise', item: quizBlockedItemText(W47, { word: 'no-room', detail: 'every account is at 95%', setup: false }, false, false) });
    expect(raisedItem(v).title).toBe(quizBlockedTitle(W47));
    expect(quizBlockedTitle(W47)).toBe('The weekly replay quiz is blocked (2026-W47)');
  });

  it('each of the four blocked words raises, and the table holds exactly those four', () => {
    expect(BLOCKED_WORDS.sort()).toEqual(['history-store-absent', 'no-account-admitted', 'no-room', 'store-unreadable']);
    for (const word of BLOCKED_WORDS) {
      const v = quizLaneVerdict(facts({ status: { ok: true, value: tickOf({ word }) } }));
      expect(v.kind, word).toBe('raise');
      expect(raisedItem(v).why, word).toContain(QUIZ_BLOCKED_WORDS[word]);
    }
  });

  it('a word that is not a block holds not-blocked: the runner retries those itself', () => {
    for (const word of ['pilot-failed', 'budget-exhausted', 'interrupted', 'some-future-word', null]) {
      expect(quizLaneVerdict(facts({ status: { ok: true, value: tickOf({ word }) } })), String(word)).toEqual({ kind: 'hold', why: 'not-blocked' });
    }
    expect(isQuizBlockedWord(null)).toBe(false);
    expect(isQuizBlockedWord('toString')).toBe(false);   // an inherited property is not a word
  });

  it('a blocked word on last week\'s tick holds not-blocked', () => {
    expect(quizLaneVerdict(facts({ status: { ok: true, value: tickOf({ week: W46 }) } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
    expect(quizLaneVerdict(facts({ status: { ok: true, value: tickOf({ week: null }) } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
  });

  // F2: the runner's setup acts post a tick with no week, and latch history-store-absent (headless) and a setup-time
  // no-account-admitted (setup) for the rest of that ISO week; they must be reachable.
  it('a latched headless refusal (history-store-absent, no week) of this week raises, saying this week is closed', () => {
    const v = quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf() } }));
    const item = raisedItem(v);
    expect(item).toEqual(quizBlockedItemText(W47, { word: 'history-store-absent', detail: 'no history store', setup: true }, false, false));
    expect(item.why).toContain(QUIZ_BLOCKED_WORDS['history-store-absent']);
    expect(item.why).toMatch(/this week is closed/);
  });

  it('a setup-time no-account-admitted refusal (act setup, no week) of this week raises, saying this week is closed', () => {
    const v = quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ act: 'setup', word: 'no-account-admitted', detail: null }) } }));
    expect(raisedItem(v).why).toMatch(/this week is closed/);
    expect(raisedItem(v).why).toContain(QUIZ_BLOCKED_WORDS['no-account-admitted']);
  });

  // the runner latches a setup act's refusal only (setup_refused); a waiting one (no-room before the setup has an account) is
  // retried every tick, so its item never says the week is closed
  it('a waiting setup tick (no-room at setup, no week) raises with the retry words, never that this week is closed', () => {
    const v = quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ act: 'setup', outcome: 'waiting', word: 'no-room', detail: null }) } }));
    const item = raisedItem(v);
    expect(item).toEqual(quizBlockedItemText(W47, { word: 'no-room', detail: null, setup: false }, false, false));
    expect(item.why).toMatch(/retries every six hours on its own/);
    expect(item.why).not.toMatch(/this week is closed/);
  });

  it('QUIZ_SETUP_ACTS is the runner\'s five setup acts, frozen; each one raises', () => {
    expect([...QUIZ_SETUP_ACTS]).toEqual(['setup', 'source', 'freeze', 'marker', 'headless']);
    expect(Object.isFrozen(QUIZ_SETUP_ACTS)).toBe(true);
    for (const act of QUIZ_SETUP_ACTS) {
      expect(quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ act }) } })).kind, act).toBe('raise');
    }
  });

  it('a setup tick counts only inside this week: its first ms counts, the ms before and the next week\'s first do not', () => {
    const at = (t: number) => quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ at: t }) } }));
    expect(at(MON).kind).toBe('raise');
    expect(at(MON - 1)).toEqual({ kind: 'hold', why: 'not-blocked' });
    expect(at(MON + 7 * DAY - 1).kind).toBe('raise');
    expect(at(MON + 7 * DAY)).toEqual({ kind: 'hold', why: 'not-blocked' });
  });

  it('a setup tick from last week, a week-null tick of another act, and a week-keyed tick of another week hold not-blocked', () => {
    expect(quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ at: MON - 3 * DAY }) } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
    expect(quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ act: 'arms' }) } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
    expect(quizLaneVerdict(facts({ status: { ok: true, value: setupTickOf({ week: W46 }) } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
  });

  it('a week-keyed tick of this week is not a setup tick, whatever its act', () => {
    const item = raisedItem(quizLaneVerdict(facts({ status: { ok: true, value: tickOf({ act: 'setup' }) } })));
    expect(item.why).not.toMatch(/this week is closed/);
    expect(item).toEqual(quizBlockedItemText(W47, { word: 'no-room', detail: 'every account is at 95%', setup: false }, false, false));
  });

  it('no tick yet holds not-blocked', () => {
    expect(quizLaneVerdict(facts({ status: { ok: true, value: null } }))).toEqual({ kind: 'hold', why: 'not-blocked' });
  });

  it('a status read that failed is unmeasured, never folded into not-blocked or a raise', () => {
    expect(quizLaneVerdict(facts({ status: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
  });

  it('the order of the holds: recorded, then grace, then not-blocked, then raised', () => {
    const notBlocked = { status: { ok: true, value: null } } as const;
    const raised = { itemRaised: { ok: true, value: true } } as const;
    const recorded = { recordedAts: { ok: true, value: [MON + 1] } } as const;
    const early = { now: MON + QUIZ_UNATTENDED_GRACE_DAYS * DAY - 1 } as const;
    expect(quizLaneVerdict(facts({ ...recorded, ...early, ...notBlocked, ...raised }))).toEqual({ kind: 'hold', why: 'recorded' });
    expect(quizLaneVerdict(facts({ ...early, ...notBlocked, ...raised }))).toEqual({ kind: 'hold', why: 'unattended-grace' });
    expect(quizLaneVerdict(facts({ ...notBlocked, ...raised }))).toEqual({ kind: 'hold', why: 'not-blocked' });
    expect(quizLaneVerdict(facts({ ...raised }))).toEqual({ kind: 'hold', why: 'raised' });
    expect(quizLaneVerdict(facts())).toMatchObject({ kind: 'raise' });
  });

  it('none when a run was recorded this week; a run recorded last week does not count', () => {
    expect(quizLaneVerdict(facts({ recordedAts: { ok: true, value: [MON + 3_600_000] } }))).toEqual({ kind: 'hold', why: 'recorded' });
    expect(quizLaneVerdict(facts({ recordedAts: { ok: true, value: [MON - 1] } }))).toMatchObject({ kind: 'raise' });
  });

  it('none when this week\'s item was already raised, in any state', () => {
    expect(quizLaneVerdict(facts({ itemRaised: { ok: true, value: true } }))).toEqual({ kind: 'hold', why: 'raised' });
  });

  it('a read that failed raises nothing (unmeasured), never folded into a raise', () => {
    expect(quizLaneVerdict(facts({ recordedAts: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    expect(quizLaneVerdict(facts({ baseline: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    expect(quizLaneVerdict(facts({ itemRaised: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    expect(quizLaneVerdict(facts({ pendingWaits: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
  });
});

describe('the unattended run\'s grace (run 3212)', () => {
  it(`holds the item until ${QUIZ_UNATTENDED_GRACE_DAYS} days into the week, then raises it`, () => {
    expect(quizLaneVerdict(facts({ now: MON + QUIZ_UNATTENDED_GRACE_DAYS * DAY - 1 }))).toEqual({ kind: 'hold', why: 'unattended-grace' });
    expect(quizLaneVerdict(facts({ now: MON + QUIZ_UNATTENDED_GRACE_DAYS * DAY }))).toMatchObject({ kind: 'raise' });
    expect(QUIZ_UNATTENDED_GRACE_DAYS).toBe(3);
  });
  it('a confirmed run still holds the week first, and a failed read still logs', () => {
    expect(quizLaneVerdict(facts({ now: MON + DAY, recordedAts: { ok: true, value: [MON + 1] } }))).toEqual({ kind: 'hold', why: 'recorded' });
    expect(quizLaneVerdict(facts({ now: MON + DAY, baseline: { ok: false, detail: 'x' } }))).toEqual({ kind: 'hold', why: 'unmeasured' });
  });
});

describe('the blocked item says what blocks the run, never that the operator should run it', () => {
  const FORBIDDEN = [/run it by hand/i, /To run it/, /ccrc quiz-record/, /history-quiz-single\.mjs/];
  for (const word of BLOCKED_WORDS) {
    for (const [baseline, waits] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      it(`${word}: fits the item's bounds and asks for no hand run (baseline recorded: ${String(baseline)}, a run waits: ${String(waits)})`, () => {
        const t = quizBlockedItemText(W47, { word, detail: 'the runner\'s detail', setup: false }, baseline, waits);
        expect(t.title).toBe(quizBlockedTitle(W47));
        expect(t.title.length).toBeLessThanOrEqual(ITEM_TITLE_MAX);
        expect(t.why.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
        expect(t.how.length).toBeLessThanOrEqual(ITEM_STEPS_MAX);
        for (const step of t.how) expect(step.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
        const all = [t.title, t.why, ...t.how].join('\n');
        expect(t.why).toContain(QUIZ_BLOCKED_WORDS[word]);               // the reason the word stands for
        expect(t.why).toContain('(the runner\'s detail)');               // the tick's detail
        expect(t.why).toContain('ccd-quiz-weekly.timer');
        expect(t.why).toMatch(/on its own/);
        for (const re of FORBIDDEN) expect(all).not.toMatch(re);
        expect(t.how.join('\n')).toMatch(/closes itself once a run is confirmed/);
        expect(t.how.some((h) => /waiting for your Confirm or Discard/.test(h))).toBe(waits);
        expect(t.why).toContain(baseline ? 'The baseline is recorded' : 'No baseline is recorded yet');
      });
    }
  }

  it('a tick with no detail leaves no empty parentheses', () => {
    const t = quizBlockedItemText(W47, { word: 'history-store-absent', detail: null, setup: false }, false);
    expect(t.why).toContain(`${QUIZ_BLOCKED_WORDS['history-store-absent']}.`);
    expect(t.why).not.toContain('()');
    const s = quizBlockedItemText(W47, { word: 'history-store-absent', detail: null, setup: true }, false);
    expect(s.why).toContain(`${QUIZ_BLOCKED_WORDS['history-store-absent']}.`);
    expect(s.why).not.toContain('()');
  });

  // F2 wording: a setup tick closes the week; nothing then retries or resumes it.
  for (const word of BLOCKED_WORDS) {
    for (const [baseline, waits] of [[false, false], [true, true]] as const) {
      it(`${word}, a setup tick: this week is closed, the next starts by itself; no retry or resume promised (baseline ${String(baseline)}, waits ${String(waits)})`, () => {
        const t = quizBlockedItemText(W47, { word, detail: 'the runner\'s detail', setup: true }, baseline, waits);
        expect(t.title).toBe(quizBlockedTitle(W47));
        expect(t.why.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
        expect(t.how.length).toBeLessThanOrEqual(ITEM_STEPS_MAX);
        for (const step of t.how) expect(step.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
        const all = [t.title, t.why, ...t.how].join('\n');
        for (const re of FORBIDDEN) expect(all).not.toMatch(re);
        expect(t.why).toContain(QUIZ_BLOCKED_WORDS[word]);
        expect(t.why).toContain('(the runner\'s detail)');
        expect(t.why).toContain('ccd-quiz-weekly.timer');
        expect(t.why).toMatch(/setup stopped on this for the rest of this ISO week/);
        expect(t.why).toMatch(/this week is closed/);
        expect(t.why).toMatch(/next week starts by itself once this clears/);
        expect(t.why).toMatch(/nothing else waits on you/);
        expect(t.why).not.toMatch(/retries every six hours/);
        expect(t.why).not.toMatch(/resumes by itself/);
        expect(t.how.join('\n')).toMatch(/closes itself once a run is confirmed or the week ends/);
        expect(t.why).toContain(baseline ? 'The baseline is recorded' : 'No baseline is recorded yet');
      });
    }
  }

  it('no-room says it retries on its own, a started week stays on its account, an unstarted week may start on another; no imperative to switch a lane on', () => {
    const t = quizBlockedItemText(W47, { word: 'no-room', detail: null, setup: false }, false);
    expect(t.why).toMatch(/retries every six hours on its own/);
    expect(t.why).toMatch(/already started stays on its own account and resumes when that account has room it can measure/);
    expect(t.why).toMatch(/has not started yet starts on any account the quiz may use that has room and admits it/);
    const how = t.how.join('\n');
    expect(how).not.toContain('To clear it sooner, switch on');
    expect(how).toMatch(/account the week runs on has room again, on a fresh limits reading/);
    expect(how).toMatch(/not started yet can also start on another account the quiz may use \(an upstream or generated lane, not hidden, switched on\)/);
  });

  // fix round 2, F3 (call 3181): each reason is true on every path the runner posts it on, so the reasons are pinned as text
  it('the no-room and no-account-admitted reasons name every path that posts them', () => {
    expect(QUIZ_BLOCKED_WORDS['no-room']).toBe('the account this week\'s run needs has no weekly room it can measure; before a week '
      + 'starts, none of the accounts the quiz may use has, or each one with room refused it');
    expect(QUIZ_BLOCKED_WORDS['no-account-admitted']).toBe('the roster cannot be read, or no roster account is eligible for the quiz '
      + '(an upstream or generated lane, not hidden, switched on) and admits it');
  });

  it('no-account-admitted retries every six hours on its own and goes on once the roster reads and an account is eligible and admits the run', () => {
    const t = quizBlockedItemText(W47, { word: 'no-account-admitted', detail: null, setup: false }, false);
    expect(t.why).toMatch(/retries every six hours on its own and goes on once the roster reads and one account on it is eligible and admits the run/);
    expect(t.how.join('\n')).toMatch(/clears when the roster reads and one account on it is eligible/);
  });

  for (const word of ['store-unreadable', 'history-store-absent'] as const) {
    // fix round 2, F2 (call 3181): no retry promised; at most one fresh attempt, and a spent week stays closed
    it(`${word}: at most one fresh attempt a week, a spent week stays closed, the next week starts by itself; no retry or resume promised`, () => {
      const t = quizBlockedItemText(W47, { word, detail: null, setup: false }, false);
      expect(t.why).toMatch(/The run opens at most one fresh attempt a week on its own: after an attempt that stopped before it ran anything, or when a new build or release changes what it runs\. /);
      expect(t.why).toMatch(/Once that is spent, this week stays closed\. /);
      expect(t.why).toMatch(/next week starts by itself once the store reads again/);
      expect(t.why).not.toMatch(/tries once more/);
      expect(t.why).not.toMatch(/resumes by itself/);
      expect(t.why).not.toMatch(/retries every six hours/);
    });
  }
});

describe('isQuizItemTitle: the new title and the two older ones', () => {
  it('matches the blocked title and both "run this week\'s quiz" titles, and nothing else', () => {
    expect(isQuizItemTitle(quizBlockedTitle(W47))).toBe(true);
    expect(isQuizItemTitle(`Run this week's replay quiz (${W47})`)).toBe(true);
    expect(isQuizItemTitle(`Run this week's replay quiz: the baseline (${W47})`)).toBe(true);
    expect(isQuizItemTitle('Something else (2026-W47)')).toBe(false);
    expect(isQuizItemTitle(`${quizBlockedTitle(W47)} extra`)).toBe(false);
  });
});

describe('quizItemsToSettle (L1)', () => {
  const RUN: QuizConfirmedRun = { id: 7, reportSha: 'abcdef0123456789'.repeat(4), baseline: false, at: MON + 2 * DAY, recordedAt: MON + 2 * DAY };
  const item = (id: number, over: Partial<{ title: string; raisedBy: string; raisedAt: number }> = {}) =>
    ({ id, title: quizBlockedTitle(W47), raisedBy: 'ccrc', raisedAt: MON + DAY, ...over });
  const OLD = `Run this week's replay quiz (${W46})`;
  const OLD_BASE = `Run this week's replay quiz: the baseline (${W46})`;
  const W48 = '2026-W48';

  it('no confirmed run settles no item of this week', () => {
    expect(quizItemsToSettle([item(1), item(2, { title: OLD })], null, W47)).toEqual([]);
  });

  it('settles old-title and new-title open ccrc items raised at or before the run', () => {
    const open = [item(1), item(2, { title: OLD }), item(3, { title: OLD_BASE }), item(4, { raisedAt: RUN.at })];
    expect(quizItemsToSettle(open, RUN, W47).map((m) => m.id)).toEqual([1, 2, 3, 4]);
  });

  it('does not settle an item raised after the run, by another actor, or under another title', () => {
    const open = [item(1, { raisedAt: RUN.at + 1 }), item(2, { raisedBy: 'coordinator' }), item(3, { title: 'Something else' }), item(4)];
    expect(quizItemsToSettle(open, RUN, W47).map((m) => m.id)).toEqual([4]);
  });

  it('the note cites the run id and the 12-char sha prefix, and says "is the baseline" only for the baseline', () => {
    const [plain] = quizItemsToSettle([item(1)], RUN, W47);
    expect(plain!.note).toContain('run 7');
    expect(plain!.note).toContain(`report sha ${RUN.reportSha.slice(0, 12)})`);
    expect(plain!.note).not.toContain(RUN.reportSha.slice(0, 13));
    expect(plain!.note).not.toContain('is the baseline');
    const [base] = quizItemsToSettle([item(1)], { ...RUN, baseline: true }, W47);
    expect(base!.note).toContain('run 7');
    expect(base!.note).toContain('is the baseline');
  });

  // M3: a run settles an item of its own week or an earlier one, never a later week's, even one raised before the run was ruled.
  it('M3: a run recorded in week N settles an item of week N, not an item of week N+1 raised before the run was ruled', () => {
    const run: QuizConfirmedRun = { ...RUN, recordedAt: MON + 2 * DAY, at: MON + 9 * DAY };   // ruled a week after it was recorded
    const open = [item(1), item(2, { title: quizBlockedTitle(W48), raisedAt: MON + 8 * DAY }), item(3, { title: `Run this week's replay quiz (${W48})`, raisedAt: MON + 8 * DAY })];
    expect(quizItemsToSettle(open, run, W48).map((m) => m.id)).toEqual([1]);
  });

  // M6: a blocked item belongs to its week; it closes when the week ends, whether or not a run was confirmed.
  it('M6: last week\'s blocked item settles with the week-ended note when no run is confirmed; this week\'s stays; an old-title item is not settled by it', () => {
    const open = [item(1, { title: quizBlockedTitle(W46) }), item(2), item(3, { title: OLD }), item(4, { title: quizBlockedTitle(W46), raisedBy: 'coordinator' })];
    const moves = quizItemsToSettle(open, null, W47);
    expect(moves.map((m) => m.id)).toEqual([1]);
    expect(moves[0]!.note).toContain(W46);
    expect(moves[0]!.note).toMatch(/week ended/);
    expect(moves[0]!.note).toMatch(/block belonged to it/);
    expect(moves[0]!.note).toMatch(/next week's run starts by itself/);
  });

  it('M6: with a confirmed run too, each item settles once and the confirmed-run note wins', () => {
    const open = [item(1, { title: quizBlockedTitle(W46), raisedAt: MON - 3 * DAY }), item(2, { title: quizBlockedTitle(W46), raisedAt: MON + 3 * DAY })];
    const moves = quizItemsToSettle(open, RUN, W47);
    expect(moves.map((m) => m.id)).toEqual([1, 2]);
    expect(moves[0]!.note).toContain('run 7');
    expect(moves[1]!.note).toMatch(/week ended/);       // raised after the run (a week-W46 item is not the run's to close): the week-ended note
    expect(moves[1]!.note).not.toContain('run 7');
  });
});

const SHA = (c: string): string => c.repeat(64);
const setup = (recordReady = true) => {
  const home = mkTmp('ccrc-quiz-lane-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  return { coord, port: quizLanePortOf(coord, recordReady) };
};
/** Posts the unattended run's tick through the store's one writer. */
const postTick = (coord: CoordStore, over: Partial<LaneArmQuizTick> = {}): void => {
  const ok = writeQuizStatus(coord.db, tickOf(over), 'test', MON + 3 * DAY, { mailedKey: null, waitingSince: null, goneMailedKey: null });
  if (!ok) throw new Error('status write failed');
};
/** Records a run (pending), and rules on it unless `rule` is null: a confirmed run is the baseline when it is the first. */
const recordRun = (coord: CoordStore, at: number, sha = 'a', rule: 'confirm' | 'discard' | null = 'confirm', ruledAt = at): number => {
  const r = insertQuizRun(coord.db, { recordedBy: 'operator', recordedAt: at, report: {
    measuredAt: at, reportSha: SHA(sha), questionsSha: SHA('b'), questions: 40, families: 6, score: 0.7, lo: 0.6, hi: 0.8,
    judgeModel: 'judge-a', ccrcRelease: 'v1', claudeBuilds: ['2.1.0'], steerArmed: 'no', agentsOnArmed: 'no',
  }, extra: { answered: 40, correct: 28, runFailed: 0, absent: 0, arm: 'treatment', settingsMode: 'restricted', pilot: 'skipped-by-ruling', ci: 95, method: 'percentile', bootstrapB: 10000,
      inputs: { setup_sha256: '1'.repeat(64), frozen_sha256: '2'.repeat(64), arms_summary_sha256: '3'.repeat(64), judged_sha256: '4'.repeat(64) } } });
  if (!r.ok) throw new Error('insert failed');
  if (rule !== null) ruleQuizRun(coord.db, { id: r.id, action: rule, at: ruledAt, by: 'device-a' }, (lane) => coord.laneArmSetting(lane));
  return r.id;
};
const quizItems = (coord: CoordStore) => coord.itemsFor(QUIZ_ITEM_PROGRAMME, MON + 30 * DAY).open;
/** Raises an item as an older lane did (or a newer one), under an exact title. A server raise names its class (the ask list,
 *  D-9315), so this one states the quiz item's O5. */
const raiseAs = (coord: CoordStore, title: string, at: number, by: 'ccrc' | 'coordinator' = 'ccrc'): number =>
  coord.raiseItem({ program: QUIZ_ITEM_PROGRAMME, runId: null, raisedBy: by, kind: 'do', title, why: 'w', how: ['h'], options: null,
    neededBy: 'soon', soonLabel: null, secretSlot: null, operatorClass: 'O5' }, at, by);
const itemRow = (coord: CoordStore, id: number) => coord.db.prepare('SELECT state, closedAt FROM operator_items WHERE id = ?').get(id) as { state: string; closedAt: number | null };
const eventsOf = (coord: CoordStore, id: number) =>
  coord.db.prepare('SELECT act, actor, note, at FROM operator_item_events WHERE itemId = ? ORDER BY id').all(id) as { act: string; actor: string; note: string | null; at: number }[];

describe('the lane over the store', () => {
  it('raises nothing while the record path is absent', () => {
    const { coord, port } = setup(false);
    postTick(coord);
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'record-path-absent', settled: [] });
    expect(quizItems(coord)).toEqual([]);
  });

  it('a blocked tick of this week raises one item 3+ days into the week, once', () => {
    const { coord, port } = setup();
    postTick(coord);
    expect(runQuizLane(port, MON + 2 * DAY, () => {})).toEqual({ kind: 'hold', why: 'unattended-grace', settled: [] });
    expect(quizItems(coord)).toEqual([]);
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toMatchObject({ kind: 'raised', title: quizBlockedTitle(W47), settled: [] });
    expect(runQuizLane(port, MON + 5 * DAY, () => {})).toEqual({ kind: 'hold', why: 'raised', settled: [] });
    const items = quizItems(coord);
    expect(items.map((i) => [i.title, i.raisedBy, i.kind, i.neededBy])).toEqual([[quizBlockedTitle(W47), 'ccrc', 'do', 'soon']]);
    expect(items[0]!.why).toContain('every account is at 95%');
    expect(items[0]!.why).toContain(QUIZ_BLOCKED_WORDS['no-room']);
  });

  it('a latched setup refusal (no week, act headless or setup) of this week raises through the store, closed-this-week wording', () => {
    for (const over of [{}, { act: 'setup', word: 'no-account-admitted', detail: null }] as Partial<LaneArmQuizTick>[]) {
      const { coord, port } = setup();
      postTick(coord, setupTickOf(over));
      expect(port.status()).toMatchObject({ ok: true, value: { week: null, outcome: 'refused' } });
      expect(runQuizLane(port, MON + 4 * DAY, () => {})).toMatchObject({ kind: 'raised', title: quizBlockedTitle(W47) });
      expect(quizItems(coord)[0]!.why).toMatch(/this week is closed/);
    }
  });

  it('a setup refusal of last week does not raise this week', () => {
    const { coord, port } = setup();
    postTick(coord, setupTickOf({ at: MON - 2 * DAY }));
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'not-blocked', settled: [] });
  });

  it('the next week raises once more when its own tick is blocked; last week\'s tick does not carry over', () => {
    const { coord, port } = setup();
    postTick(coord);
    runQuizLane(port, MON + 4 * DAY, () => {});
    // the week turned: last week's blocked item closes (M6), and its tick does not carry over
    const [first] = quizItems(coord);
    expect(runQuizLane(port, MON + 11 * DAY, () => {})).toEqual({ kind: 'hold', why: 'not-blocked', settled: [first!.id] });
    postTick(coord, { week: '2026-W48', at: MON + 10 * DAY });
    expect(runQuizLane(port, MON + 11 * DAY, () => {})).toMatchObject({ kind: 'raised', title: quizBlockedTitle('2026-W48'), settled: [] });
    expect(quizItems(coord).map((i) => i.title)).toEqual([quizBlockedTitle('2026-W48')]);
  });

  it('a non-blocked tick, or no tick at all, raises nothing', () => {
    const { coord, port } = setup();
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'not-blocked', settled: [] });
    for (const word of ['pilot-failed', 'budget-exhausted', 'interrupted', null]) {
      postTick(coord, { word });
      expect(runQuizLane(port, MON + 4 * DAY, () => {}), String(word)).toEqual({ kind: 'hold', why: 'not-blocked', settled: [] });
    }
    expect(quizItems(coord)).toEqual([]);
  });

  it('a dismissed or done item of this week is not raised again', () => {
    const { coord, port } = setup();
    postTick(coord);
    runQuizLane(port, MON + 4 * DAY, () => {});
    coord.db.exec("UPDATE operator_items SET state = 'dismissed'");
    expect(runQuizLane(port, MON + 5 * DAY, () => {})).toEqual({ kind: 'hold', why: 'raised', settled: [] });
  });

  it('none when a run is recorded that week; the next week\'s blocked tick raises its own item', () => {
    const { coord, port } = setup();
    postTick(coord);
    recordRun(coord, MON + 3_600_000);
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'recorded', settled: [] });
    postTick(coord, { week: '2026-W48', at: MON + 10 * DAY });
    expect(runQuizLane(port, MON + 11 * DAY, () => {})).toMatchObject({ kind: 'raised' });
    expect(quizItems(coord).map((i) => i.title)).toEqual([quizBlockedTitle('2026-W48')]);
  });

  // Review 2442 F2: a pending run never silences its week; the blocked item says one waits.
  it('a pending run never silences its week: the item is raised and says a run waits; a discarded run counts for nothing', () => {
    const { coord, port } = setup();
    postTick(coord);
    recordRun(coord, MON + 3_600_000, 'a', null);
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toMatchObject({ kind: 'raised' });
    const [item] = quizItems(coord);
    expect(item!.how.join('\n')).toMatch(/A recorded run is waiting for your Confirm or Discard/);
    expect(port.recordedAts()).toEqual({ ok: true, value: [] });
    const fresh = setup();
    postTick(fresh.coord);
    recordRun(fresh.coord, MON + 3_600_000, 'a', 'discard');
    expect(runQuizLane(fresh.port, MON + 4 * DAY, () => {})).toMatchObject({ kind: 'raised' });
  });

  it('a failed read raises nothing', () => {
    const { coord, port } = setup();
    postTick(coord);
    coord.db.exec('DROP TABLE continuity_quiz_runs');
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'unmeasured', settled: [] });
    expect(quizItems(coord)).toEqual([]);
  });

  it('a failed status read is unmeasured and names the last tick in the warning', () => {
    const { coord, port } = setup();
    coord.db.exec('DROP TABLE continuity_quiz_status');
    const lines: string[] = [];
    expect(runQuizLane(port, MON + 4 * DAY, (l) => lines.push(l))).toEqual({ kind: 'hold', why: 'unmeasured', settled: [] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/last tick:/);
  });

  it('a raise that throws is the lane\'s failure, not a silent hold', () => {
    const s = setup();
    postTick(s.coord);
    const port: QuizLanePort = { ...s.port, raise: () => { throw new Error('disk full'); } };
    expect(() => runQuizLane(port, MON + 4 * DAY, () => {})).toThrow(/disk full/);
  });
});

describe('the lane settles what a confirmed run made moot (run 4809)', () => {
  it('a confirmed baseline settles a raised old-title item: done, the event note cites the run, returned in settled; a second pass settles no more', () => {
    const { coord, port } = setup();
    const old = raiseAs(coord, `Run this week's replay quiz: the baseline (${W47})`, MON + DAY);
    expect(quizItems(coord).map((i) => i.id)).toEqual([old]);
    recordRun(coord, MON + 2 * DAY, 'c');
    const run = port.latestConfirmed();
    expect(run).toMatchObject({ ok: true, value: { baseline: true } });
    const runId = run.ok && run.value !== null ? run.value.id : -1;
    const r = runQuizLane(port, MON + 4 * DAY, () => {});
    expect(r).toEqual({ kind: 'hold', why: 'recorded', settled: [old] });
    expect(itemRow(coord, old)).toMatchObject({ state: 'done', closedAt: MON + 4 * DAY });
    const ev = eventsOf(coord, old).filter((e) => e.act === 'settle');
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actor: 'ccrc' });
    expect(ev[0]!.note).toContain(`run ${runId}`);
    expect(ev[0]!.note).toContain(SHA('c').slice(0, 12));
    expect(ev[0]!.note).toContain('is the baseline');
    expect(quizItems(coord)).toEqual([]);
    expect(runQuizLane(port, MON + 5 * DAY, () => {})).toEqual({ kind: 'hold', why: 'recorded', settled: [] });
    expect(eventsOf(coord, old).filter((e) => e.act === 'settle')).toHaveLength(1);
  });

  it('a newer-title item settles too, and one without the baseline words when the run is not the baseline', () => {
    const { coord, port } = setup();
    recordRun(coord, MON + DAY, 'a');                       // the baseline
    const blocked = raiseAs(coord, quizBlockedTitle(W47), MON + 2 * DAY);
    recordRun(coord, MON + 3 * DAY, 'd');                   // a later run, not the baseline
    expect(runQuizLane(port, MON + 4 * DAY, () => {}).settled).toEqual([blocked]);
    const note = eventsOf(coord, blocked).find((e) => e.act === 'settle')!.note!;
    expect(note).not.toContain('is the baseline');
    expect(note).toContain(SHA('d').slice(0, 12));
  });

  it('an item raised after the confirmed run, another actor\'s item and another title stay open', () => {
    const { coord, port } = setup();
    recordRun(coord, MON + 2 * DAY);
    const after = raiseAs(coord, `Run this week's replay quiz (${W47})`, MON + 3 * DAY);
    const theirs = raiseAs(coord, quizBlockedTitle(W47), MON + DAY, 'coordinator');
    const other = raiseAs(coord, 'Something else entirely', MON + DAY);
    expect(runQuizLane(port, MON + 4 * DAY, () => {}).settled).toEqual([]);
    expect(quizItems(coord).map((i) => i.id).sort()).toEqual([after, theirs, other].sort());
  });

  it('a pending or discarded run settles nothing', () => {
    const { coord, port } = setup();
    const old = raiseAs(coord, `Run this week's replay quiz (${W47})`, MON + DAY);
    recordRun(coord, MON + 2 * DAY, 'a', null);
    recordRun(coord, MON + 2 * DAY + 1, 'e', 'discard');
    expect(port.latestConfirmed()).toEqual({ ok: true, value: null });
    expect(runQuizLane(port, MON + 4 * DAY, () => {}).settled).toEqual([]);
    expect(itemRow(coord, old).state).toBe('open');
  });

  it('M3 over the store: a run recorded in week N, ruled in week N+1, settles week N\'s item and leaves week N+1\'s open', () => {
    const { coord, port } = setup();
    const w47 = raiseAs(coord, quizBlockedTitle(W47), MON + DAY);
    const w48 = raiseAs(coord, quizBlockedTitle('2026-W48'), MON + 7 * DAY + 3_600_000);
    const id = recordRun(coord, MON + 2 * DAY, 'f', 'confirm', MON + 8 * DAY);
    expect(port.latestConfirmed()).toMatchObject({ ok: true, value: { id, at: MON + 8 * DAY, recordedAt: MON + 2 * DAY } });
    expect(runQuizLane(port, MON + 9 * DAY, () => {}).settled).toEqual([w47]);
    expect(itemRow(coord, w48).state).toBe('open');
    expect(eventsOf(coord, w47).find((e) => e.act === 'settle')!.note).toContain(`run ${id}`);
  });

  it('M6 over the store: with no confirmed run, last week\'s blocked item is settled (week ended), this week\'s and an old-title one stay', () => {
    const { coord, port } = setup();
    const last = raiseAs(coord, quizBlockedTitle(W46), MON - 3 * DAY);
    const old = raiseAs(coord, `Run this week's replay quiz (${W46})`, MON - 3 * DAY);
    const now = raiseAs(coord, quizBlockedTitle(W47), MON + DAY);
    expect(runQuizLane(port, MON + 2 * DAY, () => {}).settled).toEqual([last]);
    expect(itemRow(coord, last)).toMatchObject({ state: 'done', closedAt: MON + 2 * DAY });
    const ev = eventsOf(coord, last).filter((e) => e.act === 'settle');
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actor: 'ccrc' });
    expect(ev[0]!.note).toMatch(/week ended/);
    expect(itemRow(coord, old).state).toBe('open');
    expect(itemRow(coord, now).state).toBe('open');
    expect(runQuizLane(port, MON + 3 * DAY, () => {}).settled).toEqual([]);   // once
  });

  it('a settle pass whose read failed settles nothing and logs once', () => {
    const { coord, port } = setup();
    coord.db.exec('DROP TABLE continuity_quiz_runs');
    const lines: string[] = [];
    runQuizLane(port, MON + 4 * DAY, (l) => lines.push(l));
    expect(lines.filter((l) => /settled nothing/.test(l))).toHaveLength(1);
  });
});

describe('the record path\'s gate and the four conditions, pinned', () => {
  it('QUIZ_RECORD_READY is false until the record door ships, and true with it: the later PR turns both on together', () => {
    expect(QUIZ_RECORD_READY).toBe(existsSync(path.join(SRC, 'continuity/quizRoutes.ts')));
  });

  it('the lane and its rules import nothing that runs a process or writes a file, and nothing of history\'s', () => {
    for (const f of ['continuity/quizLane.ts', 'continuity/quiz.ts']) {
      const src = readFileSync(path.join(SRC, f), 'utf8');
      const specs = [...src.matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);
      expect(specs.length, f).toBeGreaterThan(0);
      for (const s of specs) {
        expect(s, `${f} imports ${s}`).not.toMatch(/^node:(child_process|fs|fs\/promises|worker_threads)$|^(child_process|fs)$|\/io\.js$|ccdArgv|runner|exec|history/);
      }
      expect(src, f).not.toMatch(/history-replay|history-gate|\.ccrc\/history/);
    }
  });

  it('no server source names the quiz driver, its scorer or the history store\'s path', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const hits = walk(SRC).filter((f) => f.endsWith('.ts') && /history-replay\.mjs|history-gate\.mjs/.test(readFileSync(f, 'utf8')));
    expect(hits.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});

// Fix round 1 after review 2121.
describe('the lane\'s read and its warning (review 2121 F2)', () => {
  it('the lane reads recordedAt alone: a corrupt claudeBuilds value does not make the read fail', () => {
    const { coord, port } = setup();
    recordRun(coord, MON + 3_600_000);
    coord.db.exec("UPDATE continuity_quiz_runs SET claudeBuilds = 'not json'");
    expect(port.recordedAts()).toEqual({ ok: true, value: [MON + 3_600_000] });
    expect(runQuizLane(port, MON + 4 * DAY, () => {})).toEqual({ kind: 'hold', why: 'recorded', settled: [] });
  });

  it('an unmeasured hold warns once, naming the read that failed; no other hold warns', () => {
    const { coord, port } = setup();
    postTick(coord);
    const lines: string[] = [];
    expect(runQuizLane(port, MON + 4 * DAY, (l) => lines.push(l))).toMatchObject({ kind: 'raised' });
    expect(runQuizLane(port, MON + 5 * DAY, (l) => lines.push(l))).toEqual({ kind: 'hold', why: 'raised', settled: [] });
    expect(lines).toEqual([]);
    coord.db.exec('DROP TABLE continuity_quiz_runs');
    expect(runQuizLane(port, MON + 6 * DAY, (l) => lines.push(l))).toEqual({ kind: 'hold', why: 'unmeasured', settled: [] });
    expect(lines.filter((l) => /raised nothing/.test(l))).toHaveLength(1);
    expect(lines.find((l) => /raised nothing/.test(l))).toMatch(/^ccrc-server: the quiz lane raised nothing: .*recorded runs.*baseline/);
    const held = setup(false);
    held.coord.db.exec('DROP TABLE continuity_quiz_runs');
    const quiet: string[] = [];
    expect(runQuizLane(held.port, MON + 4 * DAY, (l) => quiet.push(l))).toEqual({ kind: 'hold', why: 'record-path-absent', settled: [] });
    expect(quiet.filter((l) => /raised nothing/.test(l))).toEqual([]);
  });
});

describe('the wiring (review 2121 F3)', () => {
  const watcher = (deps: Record<string, unknown>): FleetWatcher =>
    quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(mkTmp('ccrc-quiz-w-')), ...deps, time: fakeTime({ wallMs: MON + 4 * DAY }).ports }) as never, new Bus(), 2000));

  it('sweepQuiz runs the lane over deps.quiz on the wall clock; with no deps.quiz it does nothing', async () => {
    const { coord, port } = setup();
    postTick(coord);
    await watcher({ coord, quiz: port }).sweepQuiz();
    expect(quizItems(coord).map((i) => i.title)).toEqual([quizBlockedTitle(W47)]);
    await watcher({ coord }).sweepQuiz();
    expect(quizItems(coord)).toHaveLength(1);
  });

  it('tick() dispatches the quiz lane', async () => {
    const { coord, port } = setup();
    const home = mkTmp('ccrc-quiz-tick-');
    seedRoster(home);
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
    const w = quietAtTestEnd(new FleetWatcher({ ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord, quiz: port } as never, new Bus(), 10_000));
    const spy = vi.spyOn(w, 'sweepQuiz').mockResolvedValue(undefined);
    await w.tick();
    await w.tick();
    expect(spy).toHaveBeenCalled();
  });

  it('the composition root builds deps.quiz over the coord store, gated by QUIZ_RECORD_READY (read through the parser: ARCH-06)', () => {
    const writes = nameWrites(parsedFile('server/src/index.ts')).filter((w) => w.name === 'deps' && w.member === 'quiz');
    expect(writes.map((w) => w.value)).toEqual(['quizLanePortOf(coord, QUIZ_RECORD_READY)']);
  });
});

describe('no marker can set a W1a row live past the guard (review 2121 F5)', () => {
  it('no W1A_ARM_ROWS entry is a key of LANE_ARM_MARKER: the one-time marker import sets a row live with no baseline check', () => {
    for (const lane of W1A_ARM_ROWS) expect(Object.keys(LANE_ARM_MARKER), lane).not.toContain(lane);
  });
});
