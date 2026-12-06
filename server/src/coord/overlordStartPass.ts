// The start lane's pass (Overlord spec §3.2.1, C83 to C87; plans `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Task 9 and `…-pr3.md` Task 8). Ring L4, context C5. Once a generations sweep, on the coordination serialiser, it consumes a
// standing Try again under the consent key it read, reads the facts, asks `overlordAutoStart.ts#autoStartVerdict`, asks the
// pool-answer probe when that verdict says one is due and `autoStartMayAskProbe` allows it (D-9311, slug autostart-shadow-probe),
// decides again with the answer, and records the pass, the second decision and the act's intent in ONE write
// (`CoordStore.recordActIntent`: D-9340, D-9341, D-9344). Then it acts on that second decision only, under the consent actor the
// identity port mints after re-reading the consent, through the doors' own writers and steps: `start` the designate door's
// pending row and `createBody`, `rebind` the rebind door's pending row (never forced) and `createBody`, `restart` the Restart
// door's `restartBody` (which never stops a live or unmeasured body, C87), and `arm` each ticked lane under the consent
// (`armLaneUnderConsent`). The start, rebind and arm writers re-read the consent in their own transactions and refuse a consent
// that moved. A restart's re-check is the intent write (its consent key, compared in that transaction) and the coordination
// serialiser this pass holds, so no consent door runs between them: `restartBody`'s own writers re-read none (review 5013 S5).
// A restart's answer is then written by the lane's own writer, which compares the key again
// (`CoordStore.recordRestartOutcome`, review 4992 F1). The item a stop raises
// carries the watcher's item reach, so it pushes once (review 4992 F3). It decides nothing itself: the deciders are the L1
// functions it asks.
import { OVERLORD_PROJECT, type OverlordModelClass } from '../../../shared/overlord-designation.js';
import type { PoolSet } from '../../../shared/poolset.js';
import { workspaceId } from '../../../shared/slug.js';
import { accountOriginClass } from '../accounts/gate.js';
import type { CallerIdentity } from '../auth/callerIdentity.js';
import { launchDigestOf } from '../continuity/launchProfile.js';
import { inventoryBuilds } from '../fleetstate.js';
import { projectHome } from '../limits.js';
import type { PoolAnswerRead } from '../poolrule.js';
import type { Entropy } from '../time/ports.js';
import type { BuildInfo } from '../../../shared/buildinfo.js';
import type { ItemReachOf } from './pushOutboxStore.js';
import type { CoordStore } from './store.js';
import {
  autoStartDigestOf, autoStartMayAskProbe, autoStartSignInOf, autoStartVerdict, type AutoStartAct, type AutoStartActVerdict, type AutoStartFacts,
  type AutoStartVerdict,
} from './overlordAutoStart.js';
import { consentKeyOf } from './overlordConsent.js';
import { overlordMembers } from './overlordDesignation.js';
import type { OverlordBody, OverlordCoord, OverlordRouteDeps } from './overlordRoutes.js';
import { PENDING_DEADLINE_MS, createBody, readAccountFacts, restartBody, startFactsOf, type StartStepsDeps } from './overlordStartSteps.js';

/** What the pass reaches: the doors' serialiser, clock, facts, host, kit route and journal; the store's reads, the lane's writers
 *  and the designation's; the body; the identity port's consent actor (minted after a fresh read of the consent, null when it no
 *  longer stands); the sign-in's configuration (read without a request, D-9309); and the entropy the new body's id and the
 *  records' keys are minted from. */
export interface StartPassDeps extends Pick<OverlordRouteDeps, 'serial' | 'clock' | 'host' | 'kitRoute' | 'journal'> {
  readonly coord: OverlordCoord & Pick<CoordStore, 'autoStartRow' | 'recordActIntent' | 'recordRestartOutcome' | 'consumeTryAgainUnderKey'
    | 'armLaneUnderConsent' | 'quizBaseline' | 'flowShadowSends' | 'nodes'>;
  readonly body: OverlordBody;
  readonly facts: OverlordRouteDeps['facts'];
  readonly chat?: Pick<NonNullable<OverlordRouteDeps['chat']>, 'links'>;
  readonly identity: Pick<CallerIdentity, 'consent'>;
  readonly signIn: () => { readonly enabled: boolean; readonly origin: string };
  readonly entropy: Pick<Entropy, 'uuid' | 'hex'>;
}

/** What the pass did with its second decision: nothing (`none`, with the second decision's word, or `no-actor` when the consent
 *  actor could not be minted), or the act and how its writer answered. */
export type StartPassActed =
  | { readonly act: 'none'; readonly why: Extract<AutoStartActVerdict, { act: 'none' }>['why'] | 'not-recorded' | 'no-actor' }
  | { readonly act: AutoStartAct['word']; readonly ok: boolean; readonly detail?: string };

/** What one pass did: the verdict it recorded, whether it asked the probe, what the writer answered, whether it consumed a Try
 *  again, and what it did with the second decision. */
export interface StartPassAnswer {
  readonly verdict: AutoStartVerdict;
  readonly probed: boolean;
  readonly recorded: 'changed' | 'unchanged' | 'refused';
  readonly consumed: boolean;
  readonly acted: StartPassActed;
}

/** A stamp as the digest compares builds: the sha, marked when the tree was dirty; null is no stamp. */
const buildWord = (b: BuildInfo | null): string | null => (b === null ? null : `${b.sha}${b.dirty ? '+dirty' : ''}`);
/** The later of the row's recorded ask and this process's own (a refused record leaves the row behind the memory). */
const latest = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));
/** A designation writer's refusal, in its own word (`exists`, `attempt-pending`, an authority word, `actor`, or the row's detail). */
const refusalOf = (p: { readonly ok: false }): string => {
  const r = p as unknown as Readonly<Record<string, unknown>>;
  return String(r['reason'] ?? r['authority'] ?? r['detail'] ?? 'refused');
};
/** The repair the pass's unreadable warning names (D-9346, open choice 7): the lift rewrites the lane's columns. */
const REPAIR = 'Retire the Overlord, or switch the automatic start off, to rewrite it';

/** The pass, bound to its deps. The probe's last answer is kept in memory for its minute (the verdict reads it as fresh); its time
 *  is the row's `probeAskedAt`, so the bound outlives a restart while the answer does not (a restart asks again once the minute
 *  has passed). `itemReach` is the watcher's item reach (absent: a script or a test, and the item is raised with no push). */
export function startPassOf(d: StartPassDeps): (itemReach?: ItemReachOf) => Promise<StartPassAnswer> {
  let probe: { readonly read: PoolAnswerRead; readonly at: number } | null = null;
  let unreadableWarned = false;
  const steps: StartStepsDeps = { coord: d.coord, body: d.body, clock: d.clock, host: d.host, kitRoute: d.kitRoute, facts: d.facts };
  return (itemReach) => d.serial(async () => {
    const now = d.clock.wall();
    // Try again (C86; PR 2's note, review 4891 L3-F3): consumed once, before the pass decides, and only under the key of the
    // consent this pass read; the decision then reads the consent and the row as the consumption left them.
    let consent = d.coord.consentRead();
    let consumed = false;
    if (consent.word === 'on' && consent.tryAgainAt !== null) {
      consumed = d.coord.consumeTryAgainUnderKey({ consentSeen: consentKeyOf(consent), at: now }).consumed;
      consent = d.coord.consentRead();
    }
    const row = d.coord.autoStartRow();
    const read = d.coord.designationRead();
    const accounts = await readAccountFacts(d);
    const start = startFactsOf(d);
    const builds = inventoryBuilds(d.coord);
    const pair = { server: buildWord(builds.own), fleet: buildWord(builds.fleet) };
    const profileDigest = launchDigestOf('overlord');
    const consentOpKey = 'values' in consent ? consent.values.opKey : '';
    const baseline = d.coord.quizBaseline();
    const signIn = d.signIn();
    const facts: AutoStartFacts = {
      ccdWords: d.facts.ccdWords(), serverWords: d.facts.serverWords, builds: d.facts.builds(), accounts, ...start,
      consent, row, signIn: autoStartSignInOf(signIn.enabled, accountOriginClass(signIn.origin)),
      authority: d.facts.authority?.() ?? { kind: 'coherent' }, read,
      body: read.kind === 'designated' ? d.facts.body?.(read.sessionId) ?? { kind: 'unmeasured', why: 'no body reading is wired' } : null,
      probe, baseline: baseline.ok ? { ok: true, exists: baseline.exists } : { ok: false, detail: baseline.detail },
      recorded: d.coord.flowShadowSends(),
      digestOf: (_model: OverlordModelClass, set: PoolSet) => autoStartDigestOf({
        builds: pair, profileDigest, members: overlordMembers(set, accounts), lanes: start.lanes, consentOpKey,
      }),
      homeOf: (model, set) => projectHome(accounts.roster, accounts.limits, { state: 'set', set }, accounts.edges, model, accounts.shares, accounts.nowS),
      now,
    };
    // The id a start or a rebind would create, minted once: the probe asks about it (the designate door's own question 2) and the
    // intent records it as the lane's attempt before the act (D-9341).
    const slug = d.entropy.uuid().slice(0, 8);
    const newId = workspaceId(OVERLORD_PROJECT, slug);
    let verdict = autoStartVerdict(facts);
    let probedAt: number | null = null;
    if (verdict.word === 'probe-due' && autoStartMayAskProbe(latest(row.kind === 'row' ? row.probeAskedAt : null, probe?.at ?? null), now)) {
      probe = { read: await d.body.poolAnswer(newId), at: now };
      probedAt = now;
      verdict = autoStartVerdict({ ...facts, probe });
    }
    const view = read.kind === 'unmeasured' ? null : read.row;
    const binding = read.kind === 'designated' ? view?.bound ?? null : null;
    const consentSeen = consentKeyOf(consent);
    const r = d.coord.recordActIntent({
      consentSeen, verdict, at: now, newId,
      facts: { now, lastAttempt: view?.lastAttempt ?? null, binding, body: facts.body, probeAskedAt: probedAt },
    }, itemReach);
    // One line when the writer says the write is worth one (`autoStartRecordLine`, plan open choice 3 (a), review 4897 A2): a new
    // stored word, stop or gate. A write of the probe's time alone, once a minute while the lane would start, logs nothing. An
    // unreadable row warns once per spell, not every sweep, naming the repair, and the latch drops on the next pass the writer
    // accepts (review 4891 A3).
    if (!r.ok) {
      if (r.reason !== 'unreadable' || !unreadableWarned) {
        console.warn(`ccrc-server: overlord start lane: the pass was not recorded (${r.reason}): ${r.detail}${r.reason === 'unreadable' ? `. ${REPAIR}` : ''}`);
      }
      if (r.reason === 'unreadable') unreadableWarned = true;
    } else {
      unreadableWarned = false;
      if (r.line !== null) console.warn(`ccrc-server: overlord start lane: recorded ${r.line}`);
    }
    const acted: StartPassActed = !r.ok ? { act: 'none', why: 'not-recorded' }
      : r.act.act === 'none' ? { act: 'none', why: r.act.why } : await act(r.act.verdict, { newId, slug, now, consentSeen, binding, itemReach });
    if (acted.act !== 'none') console.warn(`ccrc-server: overlord start lane: ${acted.act} ${acted.ok ? 'done' : `refused: ${acted.detail ?? ''}`}`);
    return { verdict, probed: probedAt !== null, recorded: !r.ok ? 'refused' : r.changed ? 'changed' : 'unchanged', consumed, acted };
  });

  /** The act on the second decision, under the consent actor (C83): minted now, after a fresh read of the consent, and null when
   *  the consent no longer reads `on` or the authority guard is not coherent. The start, rebind and arm writers below re-read the
   *  consent again in their own transactions; a restart is held by the intent write and the serialiser (review 5013 S5). A refused
   *  start, rebind or restart acts on nothing further; an arm goes on to its other lanes, each decided
   *  again by its own writer. A restart's answer, ok or not, is then written through the lane's writer (review 4992 F1). */
  async function act(v: AutoStartAct, i: {
    readonly newId: string; readonly slug: string; readonly now: number; readonly consentSeen: string;
    readonly binding: { readonly sessionId: string; readonly generation: string } | null; readonly itemReach: ItemReachOf | undefined;
  }): Promise<StartPassActed> {
    const actor = d.identity.consent();
    if (actor === null) return { act: 'none', why: 'no-actor' };
    const deadlineAt = i.now + PENDING_DEADLINE_MS;
    switch (v.word) {
      case 'start': {
        const p = d.coord.designatePending(d.journal, {
          sessionId: i.newId, deadlineAt, model: v.model, accountPools: v.accountPools, actor, at: i.now, opKey: `designate-${d.entropy.hex(16)}`,
        });
        if (!p.ok) return { act: 'start', ok: false, detail: refusalOf(p) };
        const made = await createBody(steps, { id: i.newId, slug: i.slug, verdict: { act: 'create', wrapper: v.wrapper, acctorder: v.acctorder, poolset: v.poolset }, model: v.model, dec: null });
        return made.ok ? { act: 'start', ok: true } : { act: 'start', ok: false, detail: made.detail };
      }
      case 'rebind': {
        // Never forced (C87): the old body is absent by the verdict, so nothing is stopped first.
        const p = d.coord.rebindPending({ sessionId: i.newId, deadlineAt, actor, at: i.now });
        if (!p.ok) return { act: 'rebind', ok: false, detail: refusalOf(p) };
        const made = await createBody(steps, { id: i.newId, slug: i.slug, verdict: { act: 'create', wrapper: v.wrapper, acctorder: v.acctorder, poolset: v.poolset }, model: v.model, dec: null });
        return made.ok ? { act: 'rebind', ok: true } : { act: 'rebind', ok: false, detail: made.detail };
      }
      case 'restart': {
        const done = await restartBody(steps, { id: v.sessionId, endAttempt: v.endAttempt, now: i.now, by: actor.subject });
        const folded = d.coord.recordRestartOutcome({ consentSeen: i.consentSeen, ok: done.ok, binding: i.binding, at: i.now }, i.itemReach);
        if (!folded.ok) console.warn(`ccrc-server: overlord start lane: the restart's answer was not recorded (${folded.reason}): ${folded.detail}`);
        else if (folded.line !== null) console.warn(`ccrc-server: overlord start lane: recorded ${folded.line}`);
        return done.ok ? { act: 'restart', ok: true } : { act: 'restart', ok: false, detail: `${done.word}: ${done.detail}` };
      }
      case 'arm': {
        const refused: string[] = [];
        for (const lane of [...v.lanes, ...v.markSpent]) {
          // The writer decides the lane again in its own transaction: an arm or a mark is done; any other word wrote nothing.
          const a = d.coord.armLaneUnderConsent({ lane, actor, at: i.now });
          if (!a.ok) refused.push(`${lane}: ${a.detail}`);
          else if (a.verdict.kind !== 'write' && a.verdict.kind !== 'mark-spent') refused.push(`${lane}: ${a.verdict.kind}`);
        }
        return refused.length === 0 ? { act: 'arm', ok: true } : { act: 'arm', ok: false, detail: refused.join('; ') };
      }
    }
  }
}
