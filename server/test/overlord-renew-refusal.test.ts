// Overlord wave 361 (the renew refusal loops): a renew try of the designated Overlord that its write-set step refuses before the
// call is fed to the machine keyed to that try, a lasting refusal degrades the generation once, and the degraded renewal raises
// an operator item with the refusal's own words. This file holds the pure pieces and the body's `lost` distinction; the acts
// over a real coord.db are in `continuity-renewal-acts.test.ts`, the port's steps in `overlord-lane-port.test.ts`, and the
// machine's exhaustive table in `sim/renewalDeciderSets.ts`. Fixture ids only.
import { describe, it, expect } from 'vitest';
import { GEN_ACTIVE, generationStep, type GenEvent, type GenView } from '../src/continuity/generationMachine.js';
import {
  BEFORE_RENEW_STEP_WORDS, beforeRenewWords, refusedBeforeCallEvent, writeRefusalLasts, type BeforeRenewRefusal,
} from '../src/continuity/renewalPreCall.js';
import { RENEWAL_ITEM_HOME, RENEWAL_ITEM_SOON_LABEL, renewalItemProgramme } from '../src/continuity/renewalFeed.js';
import { ccdOverlordBody } from '../src/coord/overlordBody.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import { OVERLORD_ITEM_PROGRAMME } from '../../shared/overlord-sequence.js';

const ID = 'overlord-a1b2c3d4';

/** The machine's walk of a soft renewal up to its one renew: draining, the handover ask, clearing. */
function toClearing(): GenView {
  let g: GenView = GEN_ACTIVE;
  for (const e of [{ kind: 'due', cls: 'soft' }, { kind: 'drained' }, { kind: 'handover' }] as GenEvent[]) g = generationStep(g, e).next;
  expect(g).toMatchObject({ state: 'clearing', tries: 1, proven: true });
  return g;
}
const refusal = (over: Partial<BeforeRenewRefusal> = {}): BeforeRenewRefusal =>
  ({ ok: false, step: 'designation', detail: 'no Overlord is bound', lasting: true, ...over });

describe('the refusal before the call, as the machine reads it (wave 361)', () => {
  it('a lasting refusal degrades once and unproven; from there no soft due moves it, so it never asks for a handover on its own', () => {
    const s = generationStep(toClearing(), refusedBeforeCallEvent(refusal()));
    expect(s.next).toMatchObject({ state: 'degraded', proven: false });
    expect(s.actions).toEqual(['release-deliveries', 'raise-item']);
    for (const e of [{ kind: 'due', cls: 'soft' }, { kind: 'deadline' }, { kind: 'handover' }, { kind: 'drained' }] as GenEvent[]) {
      expect(generationStep(s.next, e), JSON.stringify(e)).toMatchObject({ changed: false, actions: [] });
    }
  });

  it('only a hard due (Renew now) or a late proof moves the degraded generation, and a hard renewal asks no handover', () => {
    const degraded = generationStep(toClearing(), refusedBeforeCallEvent(refusal())).next;
    const hard = generationStep(degraded, { kind: 'due', cls: 'hard' });
    expect(hard.next.state).toBe('draining');
    expect(generationStep(hard.next, { kind: 'drained' }).actions).toEqual(['renew']);
    // the same refusal again leaves it degraded, never back to active (it is unproven)
    const again = generationStep(generationStep(hard.next, { kind: 'drained' }).next, refusedBeforeCallEvent(refusal({ lasting: false })));
    expect(again.next).toMatchObject({ state: 'degraded', proven: false });
    expect(generationStep(degraded, { kind: 'late-proof', readAt: 1, passedAt: 2 }).next).toMatchObject({ state: 'active', proven: true });
  });

  it('a passing refusal fails as a ccd refusal does: a proven generation goes back to active with the hold-off', () => {
    const s = generationStep(toClearing(), refusedBeforeCallEvent(refusal({ step: 'facts', lasting: false })));
    expect(s.next).toMatchObject({ state: 'active', proven: true });
    expect(s.actions).toEqual(['release-deliveries', 'set-hold-off']);
    expect(s).toEqual(generationStep(toClearing(), { kind: 'host-failed', afterEnd: false }));
  });

  it('the event carries the step\'s words and the detail; the machine reads only lasting', () => {
    const r = refusal({ step: 'class-write', detail: 'route exited 2: class refused' });
    expect(beforeRenewWords(r)).toBe(`the renewal was refused before its call: ${BEFORE_RENEW_STEP_WORDS['class-write']} (route exited 2: class refused)`);
    expect(refusedBeforeCallEvent(r)).toEqual({ kind: 'refused-before-call', lasting: true, why: beforeRenewWords(r) });
    for (const step of Object.keys(BEFORE_RENEW_STEP_WORDS) as BeforeRenewRefusal['step'][]) {
      expect(beforeRenewWords(refusal({ step })), step).toContain(BEFORE_RENEW_STEP_WORDS[step]);
    }
  });

  it('a route write lasts unless its call was lost', () => {
    expect(writeRefusalLasts({})).toBe(true);
    expect(writeRefusalLasts({ lost: true })).toBe(false);
  });
});

describe('where a degraded renewal\'s item goes, by role (wave 361)', () => {
  it('the Overlord\'s goes on its items programme without the renewal label; a coordinator\'s on its claimed programme with it', () => {
    expect(renewalItemProgramme('overlord', () => { throw new Error('the Overlord reads no claimed run'); })).toBe(OVERLORD_ITEM_PROGRAMME);
    expect(RENEWAL_ITEM_HOME.overlord).toMatchObject({ kind: 'programme', soonLabel: null });
    expect(renewalItemProgramme('coordinator', () => 'prog-a')).toBe('prog-a');
    expect(renewalItemProgramme('coordinator', () => undefined)).toBeUndefined();
    expect(RENEWAL_ITEM_HOME.coordinator).toMatchObject({ kind: 'claimed-programme', soonLabel: RENEWAL_ITEM_SOON_LABEL });
  });

  it('every other role has no item home', () => {
    for (const role of ['auditor', 'replay', 'researcher', 'worker', 'reviewer', 'plain'] as const) {
      expect(RENEWAL_ITEM_HOME[role], role).toBeNull();
      expect(renewalItemProgramme(role, () => 'prog-a'), role).toBeUndefined();
    }
  });
});

describe('the body\'s route writes keep a lost call apart from ccd\'s refusal (wave 361)', () => {
  const WORDS = ['project-add', 'route-v1', 'pool-set', 'keep-awake-v1', 'ws-title-v1', 'ws-wrapper-v1'];
  const bodyAnswering = (r: CcdResult) => {
    const run: RunCcd = async () => r;
    return ccdOverlordBody({
      runCcd: run, fleetState: () => ({ ccdVerbs: WORDS }), projects: async () => [], rowOf: async () => ({ kind: 'absent' }),
      generationOf: async () => ({ kind: 'value', v: 'g' }), stop: async () => ({ ok: true, absent: false }), env: {},
    });
  };
  const refused: CcdResult = { ran: true, ok: false, stdout: '', stderr: 'ccd: route refused', killed: false, signal: null, exitCode: 2 };
  const notRun: CcdResult = { ran: false, ok: false, stdout: '', stderr: '', killed: 'unmeasured', signal: 'unmeasured', reason: 'timeout', detail: 'no answer' };
  const killed: CcdResult = { ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: 'SIGKILL', exitCode: 137 };

  it('ccd\'s own refusal carries no lost mark, on the set and on the class', async () => {
    for (const write of [(b: ReturnType<typeof bodyAnswering>) => b.writeSet(ID, { poolset: 'pool-a', acctorder: 'acct-a' }), (b: ReturnType<typeof bodyAnswering>) => b.writeClass(ID, 'opus')]) {
      const a = await write(bodyAnswering(refused));
      expect(a).toEqual({ ok: false, detail: 'route exited 2: ccd: route refused' });
    }
  });

  it('a call that did not run, or was cut short, is marked lost, on the set and on the class', async () => {
    for (const r of [notRun, killed]) {
      expect(await bodyAnswering(r).writeSet(ID, { poolset: 'pool-a', acctorder: 'acct-a' })).toMatchObject({ ok: false, lost: true });
      expect(await bodyAnswering(r).writeClass(ID, 'opus')).toMatchObject({ ok: false, lost: true });
    }
  });

  it('a write the deployed ccd cannot make is not lost: it lasts until ccd is updated', async () => {
    const b = ccdOverlordBody({
      runCcd: async () => refused, fleetState: () => ({ ccdVerbs: WORDS.filter((w) => w !== 'route-v1') }), projects: async () => [],
      rowOf: async () => ({ kind: 'absent' }), generationOf: async () => ({ kind: 'value', v: 'g' }), stop: async () => ({ ok: true, absent: false }), env: {},
    });
    const a = await b.writeClass(ID, 'opus');
    expect(a.ok === false && 'lost' in a).toBe(false);
  });

  it('review 5778 F5, measured: before the first caps evidence (no verbs read yet) a write is refused with no lost mark, so it reads as lasting, the loud side', async () => {
    let calls = 0;
    const b = ccdOverlordBody({
      runCcd: async () => { calls += 1; return refused; }, fleetState: () => ({ ccdVerbs: null }), projects: async () => [],
      rowOf: async () => ({ kind: 'absent' }), generationOf: async () => ({ kind: 'value', v: 'g' }), stop: async () => ({ ok: true, absent: false }), env: {},
    });
    const set = await b.writeSet(ID, { poolset: 'pool-a', acctorder: 'acct-a' });
    expect(set).toEqual({ ok: false, detail: 'the deployed ccd has no pool set (pool-set)' });
    expect(writeRefusalLasts(set as { ok: false; lost?: true })).toBe(true);
    expect(calls).toBe(0);
  });
});
