// The rig of the start lane's pass tests (auto-start PR 2 Task 9; PR 3 Tasks 8 and 9): `overlordStartPass.ts#startPassOf` over a
// real `CoordStore` on a migrated fixture coord db (`overlordConsentRig.ts`), with a body that answers the probe and records every
// other call, a host that records each first prompt, and the identity port's adapter. Never the live HOME.
import { expect } from 'vitest';
import type { StartPassDeps } from '../src/coord/overlordStartPass.js';
import type { OverlordBody } from '../src/coord/overlordRoutes.js';
import type { CoordStore } from '../src/coord/store.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { CallerIdentity } from '../src/auth/callerIdentity.js';
import { insertQuizRun, ruleQuizRun } from '../src/continuity/quizStore.js';
import { W1A_ARM_ROWS } from '../src/continuity/quiz.js';
import { AUTOSTART_PROBE_EVERY_MS } from '../../shared/overlord-autostart.js';
import { DESIGNATE_CCD_WORDS, OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { workspaceId } from '../../shared/slug.js';
import type { PoolAnswerRead } from '../src/poolrule.js';
import type { OverlordBodyState } from '../src/coord/overlordDesignation.js';
import type { AutoStartCountsRow, AutoStartRowSeen } from '../src/coord/overlordConsent.js';
import { GEN, OPERATOR, consentRig, type ConsentRig } from './overlordConsentRig.js';
import { ROSTER, SET_AB, limit } from './sim/designationSets.js';

export const NOW_S = 2_000_000;
export const T0 = NOW_S * 1000;
export const MIN = AUTOSTART_PROBE_EVERY_MS;
export const ANSWER: PoolAnswerRead = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
};
export const ON = { state: 'on', model: 'opus', accountPools: SET_AB, lanes: ['anchor-slot', 'continuity'] };
/** The id a start or a rebind creates: the fixture entropy's first eight characters, under the Overlord's project. */
export const NEW_ID = workspaceId(OVERLORD_PROJECT, '12345678');
export const OLD_ID = workspaceId(OVERLORD_PROJECT, 'aaaaaaaa');

const rigs: ConsentRig[] = [];
/** Close every rig this file opened; each test file calls it from its own `afterEach`. */
export async function closeRigs(): Promise<void> { for (const r of rigs.splice(0)) await r.close(); }

export const send = (r: ConsentRig, payload: unknown) => r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: payload as object });

export interface PassRig {
  r: ConsentRig; clock: { t: number }; asked: string[]; calls: string[]; delivered: string[]; body: OverlordBody; deps: StartPassDeps;
  identity: CallerIdentity; serial: StartPassDeps['serial']; hold(): { release(): void };
}

/** A real store with the consent on, every gate passing at the fixture clock, and a body that answers the probe and records every
 *  other call, each answering `ok`. `act` mints the consent actor from the store's own consent read (the identity port's adapter);
 *  without it the port answers null and the pass acts on nothing. */
export async function passRig(over: { signIn?: boolean; consentOn?: boolean; coord?: CoordStore; act?: boolean; bodyState?: () => OverlordBodyState } = {}): Promise<PassRig> {
  const r = await consentRig();
  rigs.push(r);
  if (over.consentOn !== false) expect((await send(r, ON)).statusCode).toBe(200);
  const clock = { t: T0 };
  const asked: string[] = [];
  const calls: string[] = [];
  const delivered: string[] = [];
  const ok = async () => ({ ok: true }) as const;
  const body: OverlordBody = {
    poolAnswer: async (id: string) => { asked.push(id); return ANSWER; },
    ensureProject: async () => { calls.push('ensureProject'); return ok(); },
    create: async () => { calls.push('create'); return { ok: true, generation: GEN }; },
    writeSet: async () => { calls.push('writeSet'); return ok(); },
    writeClass: async () => { calls.push('writeClass'); return ok(); },
    clearProfile: async () => { calls.push('clearProfile'); return ok(); },
    keepAwake: async (_id: string, state: 'on' | 'off') => { calls.push(`keepAwake-${state}`); return { ok: true, foreign: [] }; },
    ensure: async () => { calls.push('ensure'); return ok(); },
    stop: async () => { calls.push('stop'); return { ok: true, absent: false }; },
  } as unknown as OverlordBody;
  let tail: Promise<unknown> = Promise.resolve();
  const serial: StartPassDeps['serial'] = (fn) => { const run = tail.then(fn, fn); tail = run.catch(() => undefined); return run; };
  const shares = { kind: 'reading', finishedAtS: NOW_S, byAccount: { 'lane-a': 5, 'lane-b': 5, 'lane-c': 5 } } as const;
  const facts: StartPassDeps['facts'] = {
    ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed',
    roster: () => ({ ...ROSTER, accounts: ROSTER.accounts.map((a) => ({ ...a, fableBilling: 'included' as const })) }),
    limits: async () => Object.fromEntries(['lane-a', 'lane-b', 'lane-c'].map((id) => [id, limit()])),
    shares: async () => shares, authority: () => ({ kind: 'coherent' }),
    ...(over.bodyState === undefined ? {} : { body: over.bodyState }),
  };
  const store = over.coord ?? r.coord;
  const identity = attributionIdentity({
    attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    ...(over.act === true ? { consent: () => ({ read: store.consentRead(), authority: { kind: 'coherent' } as const }) } : {}),
  });
  const deps: StartPassDeps = {
    serial, clock: { wall: () => clock.t } as StartPassDeps['clock'], coord: store, body, facts, journal: r.journal, identity,
    host: { deliver: async (id: string) => { delivered.push(id); return { kind: 'sent' }; } } as unknown as StartPassDeps['host'],
    signIn: () => ({ enabled: over.signIn !== false, origin: 'https://example.test' }),
    entropy: { uuid: () => '12345678-aaaa-bbbb-cccc-dddddddddddd', hex: (n: number) => 'f'.repeat(n) },
  };
  return {
    r, clock, asked, calls, delivered, body, deps, identity, serial,
    hold: () => {
      let release!: () => void;
      const gate = new Promise<void>((res) => { release = res; });
      void serial(() => gate);
      return { release };
    },
  };
}

/** A lane row as the store reads it, nothing counted, with the last pass's cause and its gate, wait or stop (readiness Task 10). */
export function laneRowOf(over: Partial<Pick<Extract<AutoStartRowSeen, { kind: 'row' }>, 'cause' | 'gate' | 'lastOutcome'>> & Partial<AutoStartCountsRow> = {}): AutoStartRowSeen {
  const { cause = null, gate = null, lastOutcome = null, ...counts } = over;
  return {
    kind: 'row', lastBootEpoch: null, heldOpKey: null, lanesSpent: [], lanesSpentFor: null,
    counts: { failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null, ...counts },
    lastOutcome, cause, gate, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
  };
}

export const autoRow = (r: ConsentRig): Record<string, unknown> | undefined =>
  r.db.prepare('SELECT * FROM overlord_autostart WHERE id = 1').get() as Record<string, unknown> | undefined;
export const desRow = (r: ConsentRig): Record<string, unknown> | undefined =>
  r.db.prepare('SELECT * FROM overlord_designation').get() as Record<string, unknown> | undefined;

/** The Overlord bound to OLD_ID by the operator, through the designate door's own writers. */
export function bindOld(r: ConsentRig): void {
  expect(r.coord.designatePending(r.journal, { sessionId: OLD_ID, deadlineAt: T0 + 60_000, model: 'opus', accountPools: SET_AB, actor: OPERATOR, at: T0 - 1000, opKey: 'op-old' }))
    .toMatchObject({ ok: true });
  expect(r.coord.goLive(r.journal, OLD_ID, GEN, T0 - 900)).toMatchObject({ ok: true, changed: true });
  expect(r.coord.designationRead()).toMatchObject({ kind: 'designated', sessionId: OLD_ID });
}

/** The replay quiz's baseline as the record path makes it: every W1a lane in shadow, a run recorded pending, then confirmed; then
 *  the anchor slot and the launch profile live, so the ticked continuity lane is the one in shadow. */
export function armableContinuity(r: ConsentRig): void {
  for (const lane of W1A_ARM_ROWS) r.coord.setLaneArm(lane, 'shadow', 2);
  const run = insertQuizRun(r.db, { recordedBy: 'operator', recordedAt: 1, report: {
    measuredAt: 1, reportSha: 'c'.repeat(64), questionsSha: 'd'.repeat(64), questions: 40, families: 6, score: 0.7, lo: 0.6, hi: 0.8,
    judgeModel: 'judge-a', ccrcRelease: 'v1', claudeBuilds: ['2.1.0'], steerArmed: 'no', agentsOnArmed: 'no',
  }, extra: { answered: 40, correct: 28, runFailed: 0, absent: 0, arm: 'treatment', settingsMode: 'restricted', pilot: 'skipped-by-ruling', ci: 95, method: 'percentile', bootstrapB: 10000,
    inputs: { setup_sha256: '1'.repeat(64), frozen_sha256: '2'.repeat(64), arms_summary_sha256: '3'.repeat(64), judged_sha256: '4'.repeat(64) } } });
  if (!run.ok) throw new Error('insert failed');
  expect(ruleQuizRun(r.db, { id: run.id, action: 'confirm', at: 3, by: 'device-a' }, (lane) => r.coord.laneArmSetting(lane))).toMatchObject({ ok: true });
  expect(r.coord.quizBaseline()).toMatchObject({ ok: true, exists: true });
  r.coord.setLaneArm('anchor-slot', 'live', 4);
  r.coord.setLaneArm('launch-profile', 'live', 4);
}
