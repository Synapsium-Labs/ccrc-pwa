// The start lane's shadow pass (Overlord spec §3.2.1, C83 to C87; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Task 9). Ring L4, context C5. Once a generations sweep, on the coordination serialiser, it reads the facts, asks
// `overlordAutoStart.ts#autoStartVerdict`, asks the pool-answer probe when that verdict says one is due and `autoStartMayAskProbe`
// allows it (D-9311, slug autostart-shadow-probe), decides again with the answer, and records the pass through the lane's one
// writer (`CoordStore.recordStartPass`). It ACTS ON NOTHING: no designation writer, no lane arm, no body call but the probe. PR 3
// acts on the verdict it records. It decides nothing either: the deciders are the L1 functions it asks.
import { OVERLORD_PROJECT, type OverlordModelClass } from '../../../shared/overlord-designation.js';
import type { PoolSet } from '../../../shared/poolset.js';
import { workspaceId } from '../../../shared/slug.js';
import { accountOriginClass } from '../accounts/gate.js';
import { launchDigestOf } from '../continuity/launchProfile.js';
import { inventoryBuilds } from '../fleetstate.js';
import { projectHome } from '../limits.js';
import type { PoolAnswerRead } from '../poolrule.js';
import type { Entropy } from '../time/ports.js';
import type { BuildInfo } from '../../../shared/buildinfo.js';
import type { CoordStore } from './store.js';
import {
  autoStartDigestOf, autoStartMayAskProbe, autoStartSignInOf, autoStartVerdict, type AutoStartFacts, type AutoStartVerdict,
} from './overlordAutoStart.js';
import { consentKeyOf } from './overlordConsent.js';
import { overlordMembers } from './overlordDesignation.js';
import type { OverlordBody, OverlordRouteDeps } from './overlordRoutes.js';
import { readAccountFacts, startFactsOf } from './overlordStartSteps.js';

/** What the pass reaches: the doors' serialiser, clock and facts, the store's reads and the lane's one writer, the probe, the
 *  sign-in's configuration (read without a request, D-9309) and the entropy the probe's stand-in id is minted from. */
export interface StartPassDeps extends Pick<OverlordRouteDeps, 'serial' | 'clock'> {
  readonly coord: Pick<CoordStore, 'consentRead' | 'autoStartRow' | 'recordStartPass' | 'designationRead' | 'laneArmSetting'
    | 'accountPoolEdges' | 'accountHolds' | 'quizBaseline' | 'nodes'>;
  readonly body: Pick<OverlordBody, 'poolAnswer'>;
  readonly facts: Pick<OverlordRouteDeps['facts'], 'ccdWords' | 'serverWords' | 'builds' | 'roster' | 'limits' | 'shares' | 'authority' | 'body' | 'fleetMode'>;
  readonly chat?: Pick<NonNullable<OverlordRouteDeps['chat']>, 'links'>;
  readonly signIn: () => { readonly enabled: boolean; readonly origin: string };
  readonly entropy: Pick<Entropy, 'uuid'>;
}

/** What one pass did: the verdict it recorded, whether it asked the probe, and what the writer answered. */
export interface StartPassAnswer {
  readonly verdict: AutoStartVerdict;
  readonly probed: boolean;
  readonly recorded: 'changed' | 'unchanged' | 'refused';
}

/** A stamp as the digest compares builds: the sha, marked when the tree was dirty; null is no stamp. */
const buildWord = (b: BuildInfo | null): string | null => (b === null ? null : `${b.sha}${b.dirty ? '+dirty' : ''}`);
/** The later of the row's recorded ask and this process's own (a refused record leaves the row behind the memory). */
const latest = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));

/** The log line's tail for a verdict: the gate a wait names, the stop a failure names, else nothing. */
const verdictDetailOf = (v: AutoStartVerdict): string => (v.word === 'waiting' ? ` (${v.gate})` : v.word === 'failed' ? ` (${v.stop})` : '');

/** The pass, bound to its deps. The probe's last answer is kept in memory for its minute (the verdict reads it as fresh); its time
 *  is the row's `probeAskedAt`, so the bound outlives a restart while the answer does not (a restart asks again once the minute
 *  has passed). */
export function startPassOf(d: StartPassDeps): () => Promise<StartPassAnswer> {
  let probe: { readonly read: PoolAnswerRead; readonly at: number } | null = null;
  let unreadableWarned = false;
  return () => d.serial(async () => {
    const now = d.clock.wall();
    const consent = d.coord.consentRead();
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
      digestOf: (_model: OverlordModelClass, set: PoolSet) => autoStartDigestOf({
        builds: pair, profileDigest, members: overlordMembers(set, accounts), lanes: start.lanes, consentOpKey,
      }),
      homeOf: (model, set) => projectHome(accounts.roster, accounts.limits, { state: 'set', set }, accounts.edges, model, accounts.shares, accounts.nowS),
      now,
    };
    let verdict = autoStartVerdict(facts);
    let probedAt: number | null = null;
    if (verdict.word === 'probe-due' && autoStartMayAskProbe(latest(row.kind === 'row' ? row.probeAskedAt : null, probe?.at ?? null), now)) {
      // The id the create would mint (the designate door's own question 2): no session exists, and the agent's answer is the word.
      probe = { read: await d.body.poolAnswer(workspaceId(OVERLORD_PROJECT, d.entropy.uuid().slice(0, 8))), at: now };
      probedAt = now;
      verdict = autoStartVerdict({ ...facts, probe });
    }
    const view = read.kind === 'unmeasured' ? null : read.row;
    const binding = read.kind === 'designated' ? view?.bound ?? null : null;
    const r = d.coord.recordStartPass({
      consentSeen: consentKeyOf(consent), verdict, at: now,
      facts: { now, lastAttempt: view?.lastAttempt ?? null, binding, body: facts.body, probeAskedAt: probedAt },
    });
    // One line when the record is written with a new word, or a wait on a new gate (plan open choice 3 (a)): a write of the
    // probe's time alone, once a minute while the lane would start, logs nothing. An unreadable row warns once per spell, not
    // every sweep, and the latch drops on the next pass the writer accepts (review 4891 A3).
    if (!r.ok) {
      if (r.reason !== 'unreadable' || !unreadableWarned) console.warn(`ccrc-server: overlord start lane: the pass was not recorded (${r.reason}): ${r.detail}`);
      if (r.reason === 'unreadable') unreadableWarned = true;
    } else {
      unreadableWarned = false;
      const moved = row.kind !== 'row' || row.lastOutcome !== verdict.word || (verdict.word === 'waiting' && row.gate !== verdict.gate);
      if (r.changed && moved) console.warn(`ccrc-server: overlord start lane: recorded ${verdict.word}${verdictDetailOf(verdict)}`);
    }
    return { verdict, probed: probedAt !== null, recorded: !r.ok ? 'refused' : r.changed ? 'changed' : 'unchanged' };
  });
}
