// The ingress. Two halves: the rejection table (pinned BOTH directions, the
// discipline `whitelist-subset.test.ts` and `wsaudit.test.ts` already
// established), and the happy path.
import { describe, it, expect, afterEach } from 'vitest';
import { isDelegationAdoptRefusal } from '../../shared/delegation-adopt.js';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { isItemMoveRefusal } from '../../shared/ledgers.js';
import { NAME_POOL_REFUSALS, isOverlordRefusal, isReviewRoundsRefusal } from '../../shared/refusal.js';
import { isNamePoolWord } from '../../shared/namePool.js';
import { isIncarnationRebindWord } from '../src/coord/incarnationRebindPolicy.js';
import { isOtherLaneKebab } from '../src/coord/otherLanes.js';
import { PROGRAMME_MIGRATION_RULES, PROGRAMME_STORE_REFUSALS, isProgrammeDoorWord } from '../../shared/programmeLifecycle.js';
import { MAIL_REJECT_CODES, RUN_REFUSE_CODES, ASK_REFUSE_CODES, isRunRefuseCode, isLifecycleGapReason, isClaimRefuseCode, isSessionLifecycle, isReclaimRefuseCode, isAskRefuseCode, isRunRouteRefuseCode, isSetAccountPoolsRefuseCode, isUpdateStoreRefuseCode, isCollectLaneRefusal, isTestboxAdminRouteRefusal } from '../../shared/api.js';
import { isPlanKebab } from '../../shared/plan.js';
import { isDocCommentWord } from '../../shared/docComments.js';
import { isPageMemoryWord } from '../../shared/pageMemory.js';
import { isResearchWord } from '../../shared/research.js';
import { isLinkingRefusal } from '../../shared/linking.js';
import { isLinearActionVerb } from '../../shared/ledgers.js';
import { buildServer } from '../src/server.js';
import type { Deps } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore, MAIL_RUN_CLOSED_ERROR } from '../src/coord/store.js';
import { localIO, type FleetIO } from '../src/io.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { unreadableField as withUnreadableField } from './ioDoubles.js';
import { okRun } from './coordReadHelpers.js';
import { isChildReclaimKebab } from '../src/coord/childReclaim.js';
import { isClaimantState } from '../src/coord/staleSibling.js';
import { isApprovalKebab } from '../src/coord/approvalsign.js';
import { isDigestKebab } from '../src/coord/digest.js';
import { isStallKebab, isStallCoordGate } from '../src/coord/stall.js';
import { isQuestionPolicyKebab } from '../src/coord/questionPolicy.js';
import { isDeadDispatchKebab } from '../src/coord/deadDispatch.js';
import { isAutoRollKebab } from '../src/coord/rollTarget.js';
import { isWakeGateKebab } from '../src/coord/wakeBudget.js';
import { isCapAdaptiveMove, isCapSignal } from '../../shared/runCap.js';
import { isRunCloseKebab } from '../src/coord/runClose.js';
import { isBlockWakeKebab } from '../src/coord/coordCalls.js';
import { isHibernateKebab } from '../src/coord/hibernate.js';
import { isArchivedExpiryKebab } from '../src/archivedExpiry.js';
import { isStallSettingsKebab } from '../src/coord/stallsettings.js';
import { isDeadCoordinatorKebab } from '../src/deadCoordinator.js';
import { isCollectExecutorKebab } from '../src/coord/collectTempRoot.js';
import { isLandingKebab } from '../src/coord/landing.js';
import { LANDING_INFRASTRUCTURE_CODES, LANDING_MUTATION_CODES } from '../../shared/landingLine.js';
import { isDelegationModelKebab } from '../src/coord/delegation-model.js';
import { isDelegationJournalKebab } from '../src/coord/delegation-journal.js';
import { isOverlordAuthorityKebab } from '../src/coord/overlordAuthorityJournal.js';
import { isOverlordActsKebab } from '../src/coord/overlordActRecords.js';
import { isActHeadKebab } from '../src/coord/overlordActHead.js';
import { isWitnessKebab } from '../src/coord/overlordAuthorityWitness.js';
import { isWitnessLinkKebab } from '../src/coord/overlordAuthorityWitnessLink.js';
import { isDelegationCheckpointKebab } from '../src/coord/delegation-durability.js';
import { isDelegationIngestKebab } from '../src/coord/delegation-ingest.js';
import { isDelegationCorrelationKebab } from '../src/coord/delegation-correlation.js';
import { isDelegationCensusKebab } from '../src/coord/gitref.js';
import { isReceiptDrop } from '../../shared/responses.js';
import { isDecisionModelWord } from '../src/coord/decisionModel.js';
import { isLabelQueueKebab } from '../src/coord/labelQueue.js';
import {
  EDGE_KINDS, isEdgePredicate, isEdgeState, isProgrammeHealthWord, isRemainingRefusal, isRunSpendState, isUnforecastableReason,
} from '../../shared/programmeFacts.js';
import { isServiceClass } from '../../shared/portfolio.js';
import { isApprovalCensusWord } from '../../shared/approval-census.js';
import { BUILD_CAPTURE_NOT_SENT_MAP, BUILD_UNTRUSTED_REASONS } from '../../shared/claudeBuildTrust.js';
import { CAP_BOUNDS } from '../../shared/runCap.js';
import { HOST_UNMEASURED_WHYS } from '../../shared/pressure.js';
import { isClaimsMoveRefusal, isDriftKind, isRunSpendUnmeasuredReason, isStuckCause, isStuckReason, isRunWaitsOn } from '../../shared/api.js';
import { isDelegationPolicyKebab } from '../src/coord/delegation-policy.js';
import { isDelegationCompactionKebab } from '../src/coord/delegation-compaction.js';
import { isDelegationEventProjectionKebab } from '../src/coord/delegation-event-projection.js';
import { isDelegationProjectionKebab } from '../src/coord/delegation-projection.js';
import { isDelegationLeaseStateKebab } from '../src/coord/delegation-lease-state.js';
import { isDelegationAdoptionKebab } from '../src/coord/delegation-adoption.js';
import { isDelegationLeaseActsKebab } from '../src/coord/delegation-lease-acts.js';
import { isCollectLaneKebab } from '../src/collectLane.js';
import { isNoticeMode } from '../src/notice.js';
import { isArchiveGateKebab } from '../src/coord/archiveAdmission.js';
import { isStaleArchiveKebab } from '../src/coord/staleArchive.js';
import { isDriftLaneTag } from '../src/coord/driftLane.js';
import { isAnswerMarkKebab } from '../src/coord/answerMarks.js';
import { isAskClassKebab } from '../src/coord/askClass.js';
import { isResearchMoveRefusal } from '../src/coord/researchAsk.js';
import { isDesignationKebab } from '../src/coord/overlordDesignation.js';
import { isOverlordGateKebab } from '../src/coord/overlordGate.js';
import { isOverlordInboxKebab } from '../src/coord/overlordInbox.js';
import { isOverlordHistoryKebab } from '../src/coord/overlordHistory.js';
import { isLadderKebab } from '../src/coord/overlordLadder.js';
import { isMayActKebab } from '../src/coord/overlordMayAct.js';
import { isInvariantKebab } from '../src/coord/invariants.js';
import { isSequenceDoorKebab } from '../src/coord/overlordSequenceDoor.js';
import { isBoardKebab } from '../src/coord/overlordBoard.js';
import { isChatDoorKebab } from '../src/coord/overlordChatDoor.js';
import { isGenerationRead, isReadDoor } from '../../shared/operatorMessages.js';
import { isReadinessKebab } from '../src/coord/overlordReadiness.js';
import { isRequestKebab } from '../src/coord/overlordRequests.js';
import { isRequestStoreKebab } from '../src/coord/overlordRequestStore.js';
import { isFollowUpKebab } from '../src/coord/followUp.js';
import { isRequestAnswerKebab } from '../src/coord/requestAnswers.js';
import { isNextStepKebab } from '../src/coord/nextStep.js';
import { isSpendKebab } from '../src/coord/spend.js';
import { isActKebab } from '../src/coord/overlordActs.js';
import { isShortlistKebab } from '../src/coord/requestShortlist.js';
import { isMailFetchKebab } from '../src/coord/requestMail.js';
import { isQuoteReadKebab } from '../src/coord/mailFetch.js';
import { isRelayKebab } from '../src/coord/relay.js';
import { isRequestMeasuresKebab } from '../src/coord/requestMeasures.js';
import { isStartLaneKebab } from '../src/coord/overlordAutoStart.js';
import { isConsentDoorKebab } from '../src/coord/overlordConsent.js';
import { isOverlapsKebab } from '../src/coord/overlaps.js';
import { isDoneTestKebab } from '../src/coord/doneTests.js';
import { isTurnReportKebab } from '../src/coord/turnReport.js';
import { isSequenceStampKebab } from '../src/coord/overlordSequenceStore.js';
import { OVERLORD_DOORS } from '../src/coord/overlordDoors.js';
import { ACTOR_ISSUERS } from '../../shared/overlord-identity.js';
import { isLaneArmImport, isLaneArmLane, isLaneArmQuizState, isLaneArmRefusal } from '../../shared/lane-arm.js';

const TOKEN = 'f'.repeat(64);
const UUID = 'a'.repeat(36);

const seed = (home: string, id: string, uuid = UUID): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'demo', workdir: '/w/demo', uuid, started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

const withMail = async (home: string, over: Partial<Deps> = {}) => {
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const app = await buildServer({ ...testDeps(home), mailToken: TOKEN, coord, ...over });
  return { app, coord };
};

const send = (app: FastifyInstance, body: unknown, token: string | null = TOKEN) =>
  app.inject({ method: 'POST', url: '/api/mail',
    headers: token === null ? {} : { 'x-ccrc-mail-token': token },
    payload: body as Record<string, unknown> });

const ack = (app: FastifyInstance, id: number | string, body: unknown, token: string | null = TOKEN) =>
  app.inject({ method: 'POST', url: `/api/mail/${id}/ack`,
    headers: token === null ? {} : { 'x-ccrc-mail-token': token },
    payload: body as Record<string, unknown> });

/** Pulls the id back out of an envelope's own `ack:` instruction — the ONLY
 *  way a receiving agent (or this test) learns which id to POST back
 *  (fix-round finding 5/6: the store's `dueDeliveries()[0].id` and the
 *  envelope's own published id are two independent `AUTOINCREMENT`
 *  sequences that only happen to agree while every mail resolves to exactly
 *  one delivery — a test that reads `.id` directly instead of parsing this
 *  line is structurally incapable of noticing the two diverge). */
const ackIdFromEnvelope = (envelope: string): number => {
  const m = /ack: ccrc-api mail ack (\d+)\b/.exec(envelope);
  if (!m) throw new Error(`envelope carries no ack: line to parse:\n${envelope}`);
  return Number(m[1]);
};

const GOOD = { fromId: 'demo-quiet-mesa', fromUuid: UUID, toId: 'coordinator',
               kind: 'finding', subject: 'a finding', body: 'the body', artifacts: [] };

/** A directory listing that always fails — the ordinary transient shape in
 *  remote mode (one dropped agent-WS round trip), not a directory that is
 *  genuinely empty. */
const unlistableIO: FleetIO = { ...localIO, readdir: async () => null };


describe('POST /api/mail — the rejection table', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('accepts a well-formed message and records one queued delivery, rendered with this message\'s own data', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const res = await send(app, { ...GOOD, toId: 'demo-coordinator', artifacts: ['/tmp/a.png'] });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ ok: true, id: expect.any(Number) });
    // `dueDeliveries` needs a `replayMs` second arg (deviation D-10, already
    // landed in Task 3) — the literal here stands in for Task 8's own
    // `MAIL_REPLAY_MS`, which does not exist in this tree yet; a freshly
    // queued row (`nextAttemptAt` defaults to 0) is due regardless of its
    // value.
    const due = w.coord.dueDeliveries(Date.now(), 60_000);
    expect(due.length).toBe(1);
    // The stored envelope actually carries THIS message's own data — nothing
    // in this file used to read `.envelope` at all (fix-round finding 4/7),
    // so `renderEnvelope` and `resolveCoordinator`/the route's own `toId`
    // pass-through arm were reachable by every test here without ever being
    // exercised for real.
    const { envelope } = due[0]!;
    expect(envelope).toContain('from: demo-quiet-mesa');
    expect(envelope).toContain('to: demo-coordinator');
    expect(envelope).toContain('kind: finding');
    expect(envelope).toContain('subject: a finding');
    expect(envelope).toContain('/tmp/a.png');
    expect(envelope).toContain('the body');
    // The ack line names the DELIVERY id, not the mail id (fix-round finding 5).
    expect(ackIdFromEnvelope(envelope)).toBe(due[0]!.id);
  });

  // Data-only rows (never a closure in the tuple: `it.each`'s generic
  // inference over a mixed array-of-arrays does not reliably keep a function
  // value callable at its own position, and a spread of a widened union type
  // is a compile error waiting to happen) — the override merges onto GOOD,
  // and only the `unauthenticated` row swaps the token instead.
  const REJECT_CASES: [code: string, status: number, override: Record<string, unknown>][] = [
    ['unauthenticated', 401, {}],
    ['unknown-sender', 403, { fromId: 'nobody-here' }],
    ['stale-uuid', 403, { fromUuid: 'b'.repeat(36) }],
    ['unknown-recipient', 404, { toId: 'nobody-here' }],
    ['unknown-run', 404, { runId: 4242 }],
    ['bad-kind', 400, { kind: 'gossip' }],
    ['oversize', 413, { body: 'x'.repeat(8 * 1024 + 1) }],
  ];

  // D-1165: the lower bound the third `runId` reader already had. Wave 5 put
  // `>= 1` on the kickoff route (D-1151) and left this one and the claims one
  // accepting 0 and negatives, relying on a downstream `coord.run(runId) ===
  // null` to answer 404 `unknown-run`. That is a shape error answering as a
  // missing row, which is the overloaded seam this tree bans by name — and on
  // THIS route it also mislabels the durable rejection record.
  //
  // The behaviour CHANGE is pinned in both directions on purpose: a malformed
  // runId becomes 400, and a well-formed-but-absent one stays 404.
  it.each([[0], [-1], [-4242], [1.5], [4242.5]])('refuses runId %s as a shape error, not as a missing run', async (runId) => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const res = await send(app!, { ...GOOD, runId });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-kind' });
    expect(res.json().detail).toContain('positive');
    // …AND THE DURABLE ROW SAYS THE SAME THING (D-1218). The comment above
    // claims this route "also mislabels the durable rejection record" — a
    // SECOND consequence, beyond the status code, that nothing on THESE two
    // rows checked. The record itself is well read: `store.rejections()` has
    // sixteen call sites across three test files (fourteen before this wave
    // added two), so the gap was never "nothing reads it" — it was that the two
    // rows whose comment makes the claim did not. The row is the fleet-visible
    // half of a refusal and the half a later feed will surface, so a shape error
    // recorded as a missing run is a wrong fact that outlives the response.
    //
    // Measured with a mutation that touches the ROW alone — `refuse()` recording
    // a constant code while the reply still varies — so this assertion is
    // witnessed independently of the status assertions above it.
    expect(w.coord.rejections().map((r) => r.code)).toEqual(['bad-kind']);
  });

  it('still answers 404 unknown-run for a WELL-FORMED runId that names no run', async () => {
    // The fixture that keeps the row above from being a widening: 4242 is a
    // perfectly good run id, and it must still reach the existence check.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const res = await send(app!, { ...GOOD, runId: 4242 });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-run' });
    // The other direction for the durable row too: this one really is recorded
    // as a missing run, so the row above pins a DISTINCTION rather than a
    // constant.
    expect(w.coord.rejections().map((r) => r.code)).toEqual(['unknown-run']);
  });

  it.each(REJECT_CASES)('refuses %s', async (code, status, override) => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const token = code === 'unauthenticated' ? 'wrong' : TOKEN;
    const res = await send(app!, { ...GOOD, ...override }, token);
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ ok: false, error: code });
    // "a rejected message is a fact about the fleet" (spec:147-148)
    expect(w.coord.rejections().map((r) => r.code)).toContain(code);
    // …and nothing was queued for delivery.
    expect(w.coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
  });

  // Fix-round finding 3/5: `/api/notify`'s one-deploy-generation `legacy`
  // tolerance (an ABSENT token, checkMailToken's `'legacy'` verdict) does NOT
  // extend to `/api/mail` — it has no pre-existing deployed caller a rollout
  // could strand, and the spec lists `unauthenticated` as a plain, total
  // rejection code for it (spec:136-148) with no tolerance carved out. This
  // was entirely unpinned before: `send`'s `token` parameter supports `null`
  // (no header at all) but nothing in this file ever called it that way, so
  // a mutant widening `verdict === 'bad'` back to `!== 'ok'` — accepting a
  // tokenless request as `/api/notify` does — survived the whole suite.
  it('refuses a request with NO token header at all — /api/mail grants no legacy tolerance', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const res = await send(app, GOOD, null);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
    // Unlike `/api/notify` (which has no coordination store to write into and
    // relies on a `console.warn`), the mail routes DO have one — the refusal
    // must be recorded, so "was a tokenless POST ever accepted" stays an
    // answerable question through the rollout window.
    expect(w.coord.rejections().map((r) => r.code)).toContain('unauthenticated');
    expect(w.coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
  });

  // Fix-round finding 3 (Task 7 / D-39): `checkMailToken` used to answer
  // `'ok'` for `expected === null` unconditionally — a server whose token
  // file was never minted ran `/api/mail` fully unauthenticated, with no
  // `mail_rejections` row at all. `/api/mail` has no pre-existing deployed
  // caller a strict gate could strand (the same argument that already ruled
  // out a `'legacy'` tolerance above), so it must fail SHUT here, unlike
  // `/api/notify` (pinned separately in `notify-token.test.ts`, unchanged).
  it('refuses unauthenticated when NO box token is configured on the server at all — unconfigured fails shut, not open', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    app = await buildServer({ ...testDeps(home), coord });   // NOTE: no `mailToken` key at all
    const withNoHeader = await send(app, GOOD, null);
    expect(withNoHeader.statusCode).toBe(401);
    expect(withNoHeader.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
    // Presenting SOME value cannot rescue it either — there is nothing
    // configured to compare against, so any value is equally "wrong".
    const withGuessedToken = await send(app, GOOD, 'nope');
    expect(withGuessedToken.statusCode).toBe(401);
    expect(withGuessedToken.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
    expect(coord.rejections().map((r) => r.code)).toEqual(['unauthenticated', 'unauthenticated']);
    expect(coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
  });

  it('measures the 8KB cap in UTF-8 BYTES, not code units', async () => {
    // A body of 2100 astral characters is 2100 string units and 8400 bytes —
    // `hookstate.ts:128-135` already had to learn this distinction.
    const home = mkTmp('ccrc-mail-'); seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const res = await send(app, { ...GOOD, toId: 'demo-coordinator', body: '𝔘'.repeat(2100) });
    expect(res.json()).toMatchObject({ ok: false, error: 'oversize' });
  });

  it('rejects an artifact list that carries a PAYLOAD instead of a path', async () => {
    // spec:52-53 — artifact = PATHS, not payloads. A non-string entry, and a
    // relative path, are both a bad-kind of artifact and reuse the ingress
    // vocabulary rather than growing a fourteenth code.
    const home = mkTmp('ccrc-mail-'); seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const payload = await send(app, { ...GOOD, toId: 'demo-coordinator', artifacts: [{ data: 'x' }] });
    expect(payload.statusCode).toBe(400);
    expect(payload.json()).toMatchObject({ ok: false, error: 'bad-kind' });
    const relative = await send(app, { ...GOOD, toId: 'demo-coordinator', artifacts: ['relative/path.png'] });
    expect(relative.statusCode).toBe(400);
    expect(relative.json()).toMatchObject({ ok: false, error: 'bad-kind' });
  });

  // Fix-round finding 8 / D-44: `MAIL_BODY_MAX_BYTES` alone did not bound the
  // injected envelope — `subject` renders as one line and `artifacts`
  // renders one line PER ENTRY, and `sendPrompt` costs one agent round trip
  // PER LINE, so either was a way to smuggle tens of thousands of injection
  // round trips through a request well under the body cap and Fastify's 1
  // MiB default body limit.
  it('caps subject size (fix-round finding 8)', async () => {
    const home = mkTmp('ccrc-mail-'); seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const res = await send(app, { ...GOOD, toId: 'demo-coordinator', subject: 'x'.repeat(201) });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ ok: false, error: 'oversize' });
  });

  it('caps the NUMBER of artifacts — each renders its own injection line (fix-round finding 8)', async () => {
    const home = mkTmp('ccrc-mail-'); seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const artifacts = Array.from({ length: 65 }, (_, i) => `/tmp/f${i}`);
    const res = await send(app, { ...GOOD, toId: 'demo-coordinator', artifacts });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ ok: false, error: 'oversize' });
  });

  it('caps a single artifact path\'s length (fix-round finding 8)', async () => {
    const home = mkTmp('ccrc-mail-'); seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const res = await send(app, { ...GOOD, toId: 'demo-coordinator', artifacts: [`/${'a'.repeat(4100)}`] });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ ok: false, error: 'oversize' });
  });

  // Fix-round finding 1 / D-37: `readRegistry` collapses an unlistable
  // directory (`io.readdir` -> null, an ordinary transient failure in remote
  // mode) to `[]` — indistinguishable, before this fix, from a registry that
  // genuinely carries no row for the sender. Reading that as fact turned a
  // dropped agent-WS round trip into a PERMANENT, recorded `unknown-sender`
  // for a session that is plainly alive — the worker's own `wave-done`
  // status mail, the one message the whole done-authority lane depends on,
  // is exactly what this could silently drop.
  describe('a transient registry-read failure is NOT a fact about the sender or recipient (fix-round finding 1)', () => {
    it('refuses registry-unmeasurable, not unknown-sender, when the directory cannot be listed', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa');
      const w = await withMail(home, { io: unlistableIO }); app = w.app;
      const res = await send(app, GOOD);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ ok: false, error: 'registry-unmeasurable' });
      expect(w.coord.rejections().map((r) => r.code)).toContain('registry-unmeasurable');
      expect(w.coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
    });

    it('refuses registry-unmeasurable, not unknown-sender, when the sender IS listed but one field could not be read', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa');
      const w = await withMail(home, { io: withUnreadableField('demo-quiet-mesa', 'workdir') });
      app = w.app;
      const res = await send(app, GOOD);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ ok: false, error: 'registry-unmeasurable' });
      expect(w.coord.rejections().map((r) => r.code)).toContain('registry-unmeasurable');
    });

    // Registry ladder (architecture doc, increment 1's second half): a
    // recipient's OWN identity is never re-derived by this route — mail is
    // addressed and delivered by `toId` (a plain session-id string,
    // `sweepMail`'s own `sendPrompt(tmux, queue, toId, envelope)` call)
    // verbatim, never by uuid — so "does a row exist for this id" is the
    // only fact recipient routing needs, and a degraded IDENTITY field on an
    // otherwise-present recipient row answers that fact just as well as a
    // fully-measured one. This inverts what this test used to pin (a 502
    // refusal) — see check 5.5's own comment on `sender.unmeasured` for why
    // the SENDER side still refuses: attribution re-derives uuid, recipient
    // routing does not.
    it('accepts a message to a recipient whose row is listed but one identity field is unreadable — routing ' +
       'is by id, never by uuid, so a degraded recipient still receives mail', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
      const w = await withMail(home, { io: withUnreadableField('demo-coordinator', 'wrapper') });
      app = w.app;
      const res = await send(app, { ...GOOD, toId: 'demo-coordinator' });
      expect(res.statusCode).toBe(202);
      const due = w.coord.dueDeliveries(Date.now(), 60_000);
      expect(due.length).toBe(1);
      expect(due[0]!.toId).toBe('demo-coordinator');
    });

    // The recipient row's OWN unmeasured identity must not become the SENDER's
    // 502 — the sibling case above proves the accept path; this proves check
    // 5.5 above (the sender's own gate) is the ONLY place unmeasured identity
    // refuses in this route, not a blanket "any degraded row anywhere refuses".
    it('still accepts when it is the SENDER that is fully measured and the RECIPIENT alone is degraded ' +
       '(regression guard: unmeasured identity is not contagious across the two rows)', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
      const w = await withMail(home, { io: withUnreadableField('demo-coordinator', 'uuid') });
      app = w.app;
      const res = await send(app, { ...GOOD, toId: 'demo-coordinator' });
      expect(res.statusCode).toBe(202);
    });
  });

  // Check 5.5: the NEW gate this build adds between checks 5 and 6. Written
  // FIRST (registry-ladder task discipline) and confirmed red against the
  // pre-gate code, where an unmeasured `sender.uuid` (reading `''`) fell
  // through to check 6's `sender.uuid === '' || sender.uuid !== fromUuid` and
  // was answered `stale-uuid` — a TERMINAL, 403 refusal for what is only a
  // transient read failure on a sender that is plainly still there.
  describe('an unmeasured SENDER identity refuses registry-unmeasurable, never stale-uuid (check 5.5)', () => {
    it('refuses registry-unmeasurable, not stale-uuid, when the sender\'s OWN uuid field is listed but unreadable', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa');
      const w = await withMail(home, { io: withUnreadableField('demo-quiet-mesa', 'uuid') });
      app = w.app;
      const res = await send(app, GOOD);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ ok: false, error: 'registry-unmeasurable' });
      expect(w.coord.rejections().map((r) => r.code)).toContain('registry-unmeasurable');
      // The mutant this kills: deleting check 5.5 (or reordering it after
      // check 6) reaches `sender.uuid === '' || sender.uuid !== fromUuid` —
      // `''` degraded-uuid trivially satisfies the first disjunct — and
      // answers 403 stale-uuid instead.
      expect(w.coord.rejections().map((r) => r.code)).not.toContain('stale-uuid');
    });

    it('refuses registry-unmeasurable for the ACK route too, on the same unmeasured-uuid sender shape', async () => {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
      const w = await withMail(home); app = w.app;
      await send(app, { ...GOOD, toId: 'demo-coordinator' });
      const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);
      await w.app.close();
      app = await buildServer({
        ...testDeps(home), mailToken: TOKEN, coord: w.coord,
        io: withUnreadableField('demo-coordinator', 'uuid'),
      });
      const res = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ ok: false, error: 'registry-unmeasurable' });
    });
  });
});

describe("POST /api/mail — the 'worker' role", () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  /** One dispatched run with a bound worker, the shape a wave brief answers into. */
  const withRun = (coord: CoordStore, sessionId: string | null): number => {
    const r = coord.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 1, claimedBy: 'demo-coordinator' });
    if (!('id' in r)) throw new Error('open refused');
    if (sessionId !== null) coord.setSession(r.id, sessionId);
    return r.id;
  };

  it("resolves 'worker' to the run's own session and delivers there", async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-worker');
    const w = await withMail(home); app = w.app;
    const runId = withRun(w.coord, 'demo-worker');
    const res = await send(app, { ...GOOD, toId: 'worker', runId });
    expect(res.statusCode).toBe(202);
    const due = w.coord.dueDeliveries(Date.now() + 1, 0);
    expect(due.map((d) => d.toId)).toEqual(['demo-worker']);
    // Resolution happens at SEND time and is stored on the delivery; the
    // envelope names the resolved session, exactly as the coordinator role's
    // own envelope does.
    expect(due[0]!.envelope).toContain('to: demo-worker');
  });

  it("keeps the ROLE on the mail row and the SESSION on the delivery — the join key the worker re-bind selects on", async () => {
    // WIRE-2 (PR #75 review round 1). `insertMail` stores the PRE-resolution
    // literal and `queueDelivery` the resolved session, on purpose:
    // `requeueAbandonedMail` selects `m.toId = 'worker'` (and the coordinator
    // arm `'coordinator'`) to find what a replacement occupant inherits. A
    // "tidy" `toId: resolvedToId` at the insert leaves every suite green while
    // no re-bind and no reclaim ever finds a row again.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-worker');
    const w = await withMail(home); app = w.app;
    const runId = withRun(w.coord, 'demo-worker');
    const res = await send(app, { ...GOOD, toId: 'worker', runId });
    expect(res.statusCode).toBe(202);
    const mailId = (res.json() as { id: number }).id;
    const row = w.coord.db.prepare('SELECT toId FROM mail WHERE id = ?').get(mailId) as { toId: string };
    expect(row.toId).toBe('worker');
    expect(w.coord.dueDeliveries(Date.now() + 1, 0).map((d) => d.toId)).toEqual(['demo-worker']);
  });

  it("a worker-addressed mail sent through the route reaches the heir when the run is re-bound — the route's write and the store's read, pinned by one case", async () => {
    // The two halves together: every store-side test seeds `insertMail`
    // directly, every route-side test reads only the delivery. This one POSTs
    // through the door and then re-binds, so the literal the route writes is
    // the literal the re-bind selects on.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-worker'); seed(home, 'demo-heir');
    const w = await withMail(home); app = w.app;
    const runId = withRun(w.coord, 'demo-worker');
    const res = await send(app, { ...GOOD, toId: 'worker', runId, subject: 'the wave brief' });
    expect(res.statusCode).toBe(202);
    expect(w.coord.bindSession(runId, 'demo-heir')).toEqual({ rebound: true, reissued: 1 });
    const due = w.coord.dueDeliveries(Date.now() + 1, 0);
    expect(due.map((d) => d.toId)).toEqual(['demo-heir']);
    expect(due[0]!.envelope).toContain('to: demo-heir');
    expect(w.coord.outstandingMailFor('demo-worker')).toHaveLength(0);
  });

  it("refuses 'worker' with no runId — a worker is per run and there is nothing to fall back to, EVEN WHEN the coordinator fallback would resolve", async () => {
    // THE GUARD, pinned against the mutant that matters (PR #75 review round
    // 1, WIRE-1/MUT-1): give 'worker' the coordinator role's single-active-
    // programme fallback and this send is ACCEPTED and delivered to the
    // COORDINATOR — the wrong session, which the route's own comment calls
    // worse than a refusal. The fixture therefore seeds exactly the world in
    // which that fallback resolves (one active claimed programme, a bound
    // worker), so a 404 here is the guard and not an accident of emptiness.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator'); seed(home, 'demo-worker');
    const w = await withMail(home); app = w.app;
    withRun(w.coord, 'demo-worker');
    const res = await send(app, { ...GOOD, toId: 'worker', runId: null });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
    expect((res.json() as { detail: string }).detail).toContain('needs a runId');
    expect(w.coord.dueDeliveries(Date.now() + 1, 0)).toHaveLength(0);
  });

  it("refuses the Overlord's identity word as a recipient by rule, with a registry row named overlord and without (Overlord W1, the timers)", async () => {
    for (const planted of [true, false]) {
      const home = mkTmp('ccrc-mail-');
      seed(home, 'demo-quiet-mesa');
      if (planted) seed(home, 'overlord');
      const w = await withMail(home); app = w.app;
      const res = await send(app, { ...GOOD, toId: 'overlord', runId: null });
      expect(res.statusCode, String(planted)).toBe(404);
      expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
      expect((res.json() as { detail: string }).detail).toContain("the Overlord's role takes no mail in W1");
      expect(w.coord.dueDeliveries(Date.now() + 1, 0)).toHaveLength(0);
      await app.close(); app = undefined;
    }
  });

  it("refuses 'worker' on a run that has no worker yet, and says which run", async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const runId = withRun(w.coord, null);
    const res = await send(app, { ...GOOD, toId: 'worker', runId });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
    expect((res.json() as { detail: string }).detail).toContain(`run ${runId} has no worker`);
    // Recorded, like every refusal on this route.
    expect(w.coord.rejections().map((r) => r.code)).toContain('unknown-recipient');
  });

  it("leaves 'coordinator''s single-active-programme fallback exactly as it was", async () => {
    // THE PIN. `worker` requires a runId; `coordinator` does not, and its
    // no-runId arm is the documented recovery for an already-retired programme.
    // A "tidy" change that required a runId for both roles would break that and
    // nothing else in this file would notice.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    const id = withRun(w.coord, 'demo-worker');
    // Programme lifecycle W1 (D-8984): the fallback resolves over the programme that SHOWS Active, which needs a run that
    // was dispatched; a programme whose only run is still planned shows Open.
    expect(w.coord.advance(id, 'dispatched', 'coordinator').ok).toBe(true);
    const res = await send(app, { ...GOOD, toId: 'coordinator', runId: null });
    expect(res.statusCode).toBe(202);
    expect(w.coord.dueDeliveries(Date.now() + 1, 0).map((d) => d.toId)).toEqual(['demo-coordinator']);
  });

  it('still refuses a toId that is neither role nor a registry row', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const res = await send(app, { ...GOOD, toId: 'demo-nobody' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
  });
});

describe('the rejection table is total, in both directions', () => {
  // The linkage discipline `wsaudit.test.ts:52-100` established: the union and
  // the emitters are one set, and neither may grow alone. A code nobody emits
  // is a promise the server does not keep; an emitted code nobody declared is
  // a 500 waiting for a client that switches on it.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const coordDir = path.resolve(here, '../src/coord');
  const sources = (): string =>
    readdirSync(coordDir).filter((f) => f.endsWith('.ts'))
      .map((f) => readFileSync(path.join(coordDir, f), 'utf8')).join('\n');
  // The done tests' words are admitted only where they are spelled: in `doneTests.ts` and `doneTestRead.ts`. The same word
  // quoted in any other coordination file needs a guard of its own (review 2377 F8).
  const DONE_TEST_FILES = ['doneTests.ts', 'doneTestRead.ts'];
  const outsideDoneTests = (): string =>
    readdirSync(coordDir).filter((f) => f.endsWith('.ts') && !DONE_TEST_FILES.includes(f))
      .map((f) => readFileSync(path.join(coordDir, f), 'utf8')).join('\n');
  const isDoneTestWordHere = (tok: string, elsewhere: string): boolean =>
    isDoneTestKebab(tok) && !elsewhere.includes(`'${tok}'`);

  // Gates A, review F9: these words are identifiers only in their declaring coordination file.
  const outsideIdentityHome = (...homes: string[]): string =>
    readdirSync(coordDir).filter((f) => f.endsWith('.ts') && !homes.includes(f))
      .map((f) => readFileSync(path.join(coordDir, f), 'utf8')).join('\n');
  const isOverlordDoorWordHere = (tok: string, elsewhere: string): boolean =>
    Object.prototype.hasOwnProperty.call(OVERLORD_DOORS, tok) && !elsewhere.includes(`'${tok}'`);
  const isActorIssuerWordHere = (tok: string, elsewhere: string): boolean =>
    (ACTOR_ISSUERS as readonly string[]).includes(tok) && !elsewhere.includes(`'${tok}'`);

  it('CONTROL: door keys and actor issuers are not admitted when another coordination file quotes them', () => {
    for (const [word, guard] of [['portfolio-rank', isOverlordDoorWordHere], ['account-gate', isActorIssuerWordHere]] as const) {
      expect(guard(word, "export const x = 'not-this-word';")).toBe(true);
      expect(guard(word, `export const planted = '${word}';`)).toBe(false);
      expect(guard(word, `// ${word}, unquoted`)).toBe(true);
      expect(guard('not-an-identity-word', '')).toBe(false);
    }
    const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    expect(self).toContain('|| isOverlordDoorWordHere(tok, outsideDoors)');
    expect(self).toContain('|| isActorIssuerWordHere(tok, outsideIssuers)');
  });

  // The research deciders' words (Overlord W2r PR 2, review 4893 A3): admitted only where they are spelled, in the research
  // files. The same word quoted in any other coordination file needs a guard of its own.
  const RESEARCH_FILES = ['researchFetchTarget.ts', 'researchQuestion.ts', 'researchRecord.ts', 'researchNames.ts', 'registrableDomain.ts',
    'researchFacts.ts', 'researchFetchHop.ts', 'researchFetcher.ts', 'researchFetchChild.ts'];
  const isResearchWordHere = (tok: string, elsewhere: string): boolean => isResearchWord(tok) && !elsewhere.includes(`'${tok}'`);

  it('CONTROL (W2r PR 2, A3): a research word is admitted only while no other coordination file quotes it', () => {
    expect(isResearchWordHere('own-unmeasured', "export const x = 'not-this-word';")).toBe(true);
    expect(isResearchWordHere('own-unmeasured', "export const planted = 'own-unmeasured';")).toBe(false);
    expect(isResearchWordHere('own-unmeasured', '// own-unmeasured, unquoted')).toBe(true);
    expect(isResearchWordHere('mail-nudge', '')).toBe(false);
    const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    expect(self).toContain('|| isResearchWordHere(tok, outsideResearch)');
    expect(self.includes('|| isResearchWord' + '(tok)')).toBe(false);
  });

  it('every declared INGRESS/DONE-AUTHORITY code is emitted somewhere in server/src/coord', () => {
    // 'undeliverable' is the one DELIVERY-group code (MAIL_REJECT_CODES's own
    // comment names three groups: ingress, delivery, done-authority). It is
    // emitted by `watch.ts`'s mail sweep — Task 8, not landed in this tree —
    // and `watch.ts` sits outside `server/src/coord` entirely, so asserting it
    // here would fail through no fault of this task's own diff. Recorded as a
    // deviation rather than silently narrowing MAIL_REJECT_CODES or widening
    // this scan to a file this task does not touch (D-38 — and this exclusion
    // is now also stated honestly in `MAIL_REJECT_CODES`'s own docstring,
    // rather than the docstring claiming a total both-directions pin the test
    // right here has always carved one exception out of).
    const src = sources();
    for (const code of MAIL_REJECT_CODES) {
      if (code === 'undeliverable') continue;
      expect(src, code).toContain(`'${code}'`);
    }
  });

  it('every declared RunRefuseCode (run-route refusals) is emitted somewhere in server/src/coord', () => {
    // The reverse of the scan below, for `RunRefuseCode` specifically — the
    // same both-directions discipline `MAIL_REJECT_CODES` gets above,
    // required now that a run refusal has its own typed union (orchestrator
    // amendment, architecture increment 3) rather than living only as an
    // untyped string a route happened to send.
    const src = sources();
    // D-8181: the plan's five run refusals are declared by Task 2.1 and first sent by Task 2.5 (runs attach to tickets);
    // Task 2.5 deletes this exemption in the commit that sends them.
    const NOT_YET_SENT = new Set(['wave-epic-mismatch', 'plan-missing', 'reserved-programme', 'ticket-unavailable', 'plan-closed']);
    for (const code of RUN_REFUSE_CODES) if (!NOT_YET_SENT.has(code)) expect(src, code).toContain(`'${code}'`);
  });

  it('every declared AskRefuseCode is emitted somewhere in server/src/coord or server/src/inject (F7)', () => {
    // RULING F7: `AskRefuseCode` had no reverse scan — only two of the seven
    // vocabularies sharing the kebab scanner below get both directions —
    // so nothing would red if a route forgot one of the five route-level
    // codes (`unknown-ask`/`not-held`/`ask-moved`/`not-parent`, Task 9, plus
    // `child-unmeasurable`, whole-branch review M2) or typo'd it. `answerAsk`'s own ten live in `server/src/inject/ask.ts`,
    // OUTSIDE `server/src/coord` entirely, so a coord-only scan (the
    // `RunRefuseCode` shape just above) could never cover them — this reads
    // BOTH directories, unlike every other reverse scan in this file.
    const injectDir = path.resolve(here, '../src/inject');
    const src = sources() + '\n' +
      readdirSync(injectDir).filter((f) => f.endsWith('.ts'))
        .map((f) => readFileSync(path.join(injectDir, f), 'utf8')).join('\n');
    for (const code of ASK_REFUSE_CODES) expect(src, code).toContain(`'${code}'`);
  });

  it('CONTROL (review 2381 N3): a done-test word is admitted only while no other coordination file quotes it', () => {
    // Planted sources, never the tree: the word alone, quoted in another file, quoted only unquoted, and a word that is not
    // the done tests' at all.
    expect(isDoneTestWordHere('lineage-unattributed', "export const x = 'not-this-word';")).toBe(true);
    expect(isDoneTestWordHere('lineage-unattributed', "export const planted = 'lineage-unattributed';")).toBe(false);
    expect(isDoneTestWordHere('lineage-unattributed', '// lineage-unattributed in a comment, unquoted')).toBe(true);
    expect(isDoneTestWordHere('mail-nudge', '')).toBe(false);
    // The scan asks the scoped check, never the bare guard: this file's own guard chain names it.
    const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    expect(self).toContain('|| isDoneTestWordHere(tok, elsewhere)');
    expect(self.includes('|| isDoneTestKebab' + '(tok)')).toBe(false);
  });

  it('every quoted kebab token in server/src/coord that looks like a code is declared', () => {
    // Deliberately over-broad, then filtered by an explicit allowlist of
    // NON-code kebab literals, so a new code cannot slip in unnamed. A token
    // is accepted if it is a MAIL_REJECT_CODES member OR a RunRefuseCode
    // member (orchestrator amendment) — the two unions are checked TOGETHER,
    // never merged into one, because a run refusal and a mail refusal are
    // different vocabularies that happen to share this one scanner.
    const NOT_CODES = new Set([
      // Overlord W1, the vocabulary piece: `renderMailNudge` (`coord/envelope.ts`) reads its fixed head from the
      // `mail-nudge` row of `INJECTED_PROMPTS` by key. A list key, not a mail or run refusal.
      'mail-nudge',
      // The same piece: `coord/practiceCases.ts#stallSignatureMap` keeps the trigger table's rows of the one kind it reads.
      // A trigger kind (`shared/practice-triggers.ts`), not a refusal.
      'stall-arm',
      // D-8126 — the coordinator call record (`coord/coordCalls.ts`, `coord/coordCallsStore.ts`): `big-call` is the digest's
      // line kind a big call becomes (`DIGEST_LINE_KINDS`), and `not-big` is `markCallSeen`'s answer for a row the Seen door
      // does not take. Neither is a mail or run refusal; the route that carries `not-big` words it as its own 409 `not-big`.
      'big-call',
      'not-big',
      // D-8289 — the trusted-builds record (`coord/claudeBuildsStore.ts`): `unknown-build` and `not-failed` are
      // `requeueClaudeBuild`'s answers for a build with no row and one whose capture has not failed. Neither is a mail or
      // run refusal; the requeue route words them as its own 404 `not-found` and 409 `conflict`.
      'unknown-build',
      'not-failed',
      // D-8289 — the same record's `notSent` CHECK vocabulary: why a capture try sent nothing. A row fact, not a refusal.
      ...Object.keys(BUILD_CAPTURE_NOT_SENT_MAP),
      'x-ccrc-mail-token',   // coord/token.ts's header name
      'content-type',        // coord/decisionModelHttp.ts's request header name (Overlord W2 decision model A)
      'accept-encoding',     // coord/researchFetchChild.ts's request header name (Overlord W2r PR 4)
      'content-encoding',    // coord/researchFetchChild.ts's response header name (Overlord W2r PR 4)
      'user-agent',          // coord/researchFetchChild.ts's request header name (Overlord W2r PR 4)
      'x-gzip',              // coord/researchFetchChild.ts's encoding token, read as gzip (Overlord W2r PR 4)
      // Effortless install guards-fix-1 (D-9476): coord/approvalguard.ts's two script rows name the script file each one reads,
      // `ccd/ccrc-setup` and `ccd/ccrc-sizing`, as their literal gate. A file name, not a mail or run refusal.
      'ccrc-setup',
      'ccrc-sizing',
      'not-configured',      // the generic "no store wired" answer, shared with push/notifyLog
      // D-2545 — the READ-FAILURE family, and the same family as
      // `not-configured` directly above: a fact about THIS BOX, not about the
      // request. Every one of them answers 503 and none is a refusal — nothing
      // was declined, a row could not be read. They are deliberately NOT
      // admitted to `RunRefuseCode`, whose own docstring scopes it to the typed
      // refusals of `POST /api/runs*`, and whose membership `coordinator-skill.
      // test.ts` requires to be documented as a recovery in the coordinator
      // corpus — there is no recovery to document for "this box cannot
      // represent a persisted integer", only a report. `store.ts`'s
      // `RunReadResult`/`AskReadResult` kinds and the route spellings are the
      // same three words on purpose, so a reader can follow one condition from
      // the SELECT to the status.
      'run-unreadable',      // one run row; `store.ts` kind + five route spellings
      'runs-unreadable',     // the list read's own word: GET /api/runs, all-or-failure
      'ask-unreadable',      // the ask half of the same family, /answer//release//asks
      'no-commits',          // coord/fingerprint.ts — a DoneRun verdict, not a mail code
      'no-pr',               // coord/landingEntry.ts: a LandingWrite kind (landing order wave 5e), not a refusal code, though it does cross the wire in the advance's landing.kind
      'no-episode',          // coord/landingEntry.ts: a LandingWrite kind (landing order wave 5e), not a refusal code, though it does cross the wire in the advance's landing.kind
      'no-entry',            // coord/landingEntry.ts: a LandingWrite kind (landing order wave 5e), not a refusal code, though it does cross the wire in the advance's landing.kind
      'association-unmeasured',// coord/landingEntry.ts: a recovery subject's projection kind (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'historical-binding-mismatch', // coord/landingEntry.ts: that projection kind's one reason (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'identity-conflict',  // coord/landingEntry.ts: a recovery subject's projection kind (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'no-run',             // coord/landingEntry.ts: a binding kind (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'not-recorded',       // coord/landingEntry.ts: a recovery subject's creation kind (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'not-set',            // coord/landingEntry.ts: a recovery subject's authority kind (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'stale-episode-head', // coord/landingEntry.ts: the one quarantine kind, also a schema CHECK literal (landing order wave 5f), a recovery-view discriminant, not a refusal code
      'call-failed',        // coord/landed.ts#landedAnswerOf and coord/landedLane.ts#landedPass: the input word for a ran-but-failed `pr-state` call (landing order wave 5h), a reader-internal discriminant, not a refusal code
      'missing-field',      // coord/landed.ts#landedAnswerOf: compared against ccd's `pr-state` unmeasured reason, a word ccd writes (landing order wave 5h), a reader-internal discriminant, not a refusal code
      'train-unproven',     // coord/landed.ts#landedAnswerOf and coord/landingEntry.ts#LandingOutcome: ccd's `pr-state` unmeasured reason, kept in a closed mark's detail (D-9112), a reader-internal discriminant, not a refusal code
      'not-ran',            // coord/landed.ts#landedCallStep: the act word for a `pr-state --pr` call that did not run (landing order wave 5i), a pure-decider discriminant, not a refusal code
      'main-health',        // coord/lineageRead.ts: the main-health reading's tag (landing order wave 5i), a tag on a stored value, not a mail or run refusal code
      'landing-next',       // coord/landingNext.ts: the control document kind / cue tuple tag (landing order wave 5i), a tag on a stored value, not a mail or run refusal code
      'landing-withdrawn',  // coord/landingWrites.ts: the withdrawal notice's identity tuple and subject tag (landing order wave 5j), a tag on a stored value, not a mail or run refusal code
      'landing-held',       // coord/landingWrites.ts: the dependant's notice's identity tuple and subject tag (landing order wave 5j), a tag on a stored value, not a mail or run refusal code
      'landing-head-held',// coord/landingNext.ts: the held-head notice's identity tuple tag (landing order wave 5o, D-9159), a tag on a stored value, not a mail or run refusal code
      'held-queued',      // coord/landingNext.ts#LandingControlApplyResult: the held-head notice's queued kind (landing order wave 5o, D-9159), a pure-decider discriminant, not a mail or run refusal code
      'creation-unrecorded',// coord/landingNext.ts: a no-send reason (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'recipient-missing',  // coord/landingNext.ts: a no-send reason (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'episode-unreadable', // coord/landingNext.ts: a no-send reason (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'run-not-merging',    // coord/landingNext.ts: a no-send reason (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'composition-not-clean',// shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'head-mismatch',      // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'base-mismatch',      // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'health-unmeasured',  // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'empty-or-blocked',   // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'projection-unreadable',// shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'opt-in-unknown',     // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'main-red',           // shared/landingLine.ts#LandingBindingReason, used in coord/landingLine.ts: a binding reason word (landing order wave 5i), not a mail or run refusal code
      'retained-fields',    // coord/landingEntry.ts: the terminal repair's field-retention word (landing order wave 5i), not a mail or run refusal code
      'episode-changed',    // coord/landingNext.ts and coord/landingControlTx.ts: a no-send reason (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'no-send',            // coord/landingNext.ts#nextLandingNoticeOf: the cue builder's refusal kind (landing order wave 5i), a pure-decider discriminant, not a mail or run refusal code
      'packed-refs',         // coord/gitref.ts — a git filename
      'refused-project',     // coord/gitref.ts — a `WorktreeRead.reason` (§1.7).
                             // NOT a refusal a client ever sees: `readWorktreeRecords`
                             // answers it to ONE in-process caller (`watch.ts`'s
                             // census), no route maps it to a status, and nothing
                             // switches on it over the wire. The sibling reason
                             // `unlistable` is one word and never reaches this scan
                             // at all, which is the only reason it is not listed
                             // beside this one.
      'not-a-checkout',      // coord/gitref.ts — the same, and it arrives here for
                             // the same reason `refused-project` does: two words.
                             // It is the STANDING half that used to hide inside
                             // `unreachable` (one word, invisible to this scan),
                             // so splitting it made a fact this file already knew
                             // how to allowlist. Also not a wire code: one
                             // in-process caller, no route, nothing switches on it.
      // Task 9 (`coord/routes.ts`'s run routes) — a SEPARATE `refused`/
      // `reject.code` vocabulary for `POST /api/runs*`, now typed as
      // `RunRefuseCode` above and so no longer hand-allowlisted here.
      'non-terminal',        // coord/store.ts — a `writeDeliveries` guard name (D-5997).
                             // NOT a wire code: the one delivery writer's private
                             // guard selector, never answered over a route.
      'no-refs',              // coord/ledgerseed.ts — a `FloorMeasurement.why`
                               // (wave 2, F2). NOT a wire code: the allocator's
                               // refusal stays `not-seeded`, and this only
                               // chooses WHICH detail sentence that 409 carries.
                               // One in-process caller, no route maps it to a
                               // status, nothing switches on it over the wire.
                               // Its sibling `unmeasurable` is one word and
                               // never reaches this scan at all — the same
                               // asymmetry `refused-project`/`unlistable` above
                               // records.
      'coordinator-paused',   // $REG marker filename, not a code
      'reclaim-paused',       // $REG marker filename, not a code (child-reclamation wave 4)
      'bad-request',          // the generic body-shape refusal server.ts
                               // already uses throughout; not a mail code
      'bad-session-id',       // the request-id refusal server.ts's session routes
                               // answer (400 in shared/refusal.ts's table); since
                               // path identity's landing round 3, coord/routes.ts
                               // and coord/openRun.ts answer it too, for a request
                               // id that is not a registry id. Not a mail code,
                               // and not a run refusal.
      'not-found',            // GET /api/mail/:id's generic 404 for an
                               // unknown delivery id; not a mail reject code
                               // (nothing was ever rejected — it never existed)
      'wave-brief',           // mail SUBJECT text (dispatch's own brief)
      'brief-retry',          // a `run_events.detail` (D-5841, `coord/briefwatch.ts`): the
                              // brief watch's one retry row, not a mail or run refusal
      'brief-not-taken',      // the same file's notice row, and the push tag's stem
      'draft-present',        // a `SendResult` error (`inject/send.ts`), the `enter-ignored`
                              // shape: `briefwatch.ts`'s refusal words key on it
      'wave-done-rejected',   // mail SUBJECT text (close's own rejection)
      'wave-advance-rejected', // mail SUBJECT text (advance's own rejection, review findings 1/15)
      'review-done-rejected', // mail SUBJECT text (the review close's own rejection, design 2026-09-14)
      // LANDING ORDER WAVE 4, Task 2: the radar-timing answer's three mail SUBJECTS (`closeDecide.ts`'s
      // `doneRejectionMail`), beside the three refusal subjects above, and `measured.via`'s one word. Subjects are
      // mail text, never a wire code; the code they carry, `lineage-unmeasured`, is a `MAIL_REJECT_CODES` member.
      'wave-done-unmeasured',
      'wave-advance-unmeasured',
      'review-done-unmeasured',
      'base-only-merge',      // `fingerprint.ts`'s `measured.via`: a server-internal verdict word, answered on the wire as `verifiedHead`
      'awaiting-review',      // a RunState value (advance's own target list), not a mail code
      'enter-ignored',        // a `SendResult` error (`inject/send.ts`), reached here as
                              // half of `rundefs.ts`'s `CLEAR_REFUSED_STRANDS_TEXT` — the
                              // `run_events.detail` token `CoordStore.strandedClear` matches
                              // (Task 407). A THIRD vocabulary passing through this
                              // scanner, not a mail refusal and not a run refusal: nothing
                              // maps it to a status and no client switches on it. Listed
                              // rather than merged, for the reason stated above — three
                              // vocabularies sharing one scanner stay three.
      'auto-continue-armed',  // a `SendResult` error (`inject/send.ts`) again, the
                              // `enter-ignored` shape: store.ts's
                              // `AUTO_CONTINUE_ARMED_LAST_ERROR`, the `lastError` the
                              // mail sweep's `backOff` stores and the stall watch's
                              // `autoContinueHeldUntil` reads back (stall watch wave 1).
                              // A send refusal passing through, not a mail refusal and
                              // not a run refusal: nothing here maps it to a status.
      'session-gone',         // claims.ts `claimExpiry`'s `endedBy` values (Build 9 D12) —
      'hard-cap',             // stored forensics on a lapsed claim, never a refusal a
                              // caller switches on. `ClaimSummary.endedBy` is deliberately
                              // `string | null` in shared/api.ts ("display/forensic" — its
                              // own docstring), so there is no union to admit them through:
                              // an exported guard here would invent the very vocabulary the
                              // L0 slice ruled out. Allowlisted as fixed spellings instead;
                              // a THIRD endedBy value trips this scan and gets its own
                              // deliberate entry, which is the ceremony working.
      'run-closed',           // …and here is that third value, deliberately (Task 15):
                              // store.ts `releaseClaimsForRun`'s endedBy — the run close
                              // releasing its own claims inside the close transaction
                              // (Build 9 D12). Same family, same reasoning as the pair
                              // above: stored forensics on a released claim, never a
                              // refusal a caller switches on. A FOURTH value gets its
                              // own entry too.
      'bad-count',            // ledger.ts `decideAllocation`'s local refusal arm. The plan
                              // ruled it NOT L0 ("no wire type carries it"), so it is
                              // deliberately absent from CLAIM_REFUSE_CODES and has no
                              // guard to pass through. If the allocator route later gives
                              // it a wire spelling, that task moves it out of this list.
      'not-live',             // store.ts `ClaimEndResult`'s local refusal arm (Task 12) —
                              // the `bad-count` shape exactly: a store-internal spelling
                              // no wire carries. The claims routes (Task 19) map it to
                              // 'claim-terminal' (CLAIM_REFUSE_CODES) before any caller
                              // sees it, so admitting it through the guard would put a
                              // never-wire word INTO the wire vocabulary to do it.
      'already-acked',        // store.ts `MarkAckedResult`'s refusal arm (wave 8) —
                              // the `bad-count`/`not-live` shape exactly: a
                              // store-internal spelling no wire carries. The ack
                              // route maps it to `{already:true, parked:false}`
                              // before any caller sees it, so admitting it to a
                              // wire union would put a never-wire word INTO the
                              // wire vocabulary to do it. Its siblings `absent`
                              // and `parked` are one word each and never reach
                              // this scan at all.
      'home-project-backfilled', // coord/routes.ts run_events.detail (cross-repo
                                  // programmes §3 F2, Task 4) — recorded when a
                                  // stored NULL homeProject is backfilled from
                                  // the body on a later open. Not a wire code:
                                  // no `refused`/`reject.code` ever carries it,
                                  // and nothing switches on it over the wire —
                                  // it is forensic history on the run, read
                                  // back only through GET /api/runs/:id events.
      'legacy-home-project',     // coord/routes.ts run_events.detail (§3 F2, §9
                                  // wave 3) — recorded when an open omits
                                  // `homeProject` while
                                  // `HOME_PROJECT_LEGACY_ACCEPTED` is true. This
                                  // is the row wave 3's flip counts to zero over
                                  // seven consecutive days; same reasoning as
                                  // its sibling above, not a wire code.
      'session-rebound',         // coord/routes.ts run_events.detail (PR #75 review
                                  // round 1, store-2) — recorded when a second open
                                  // of a still-`planned` wave names a DIFFERENT
                                  // sessionId and `bindSession` re-binds the run:
                                  // the detail names predecessor, heir and how many
                                  // deliveries moved. Forensic history on the run,
                                  // exactly like its two siblings above — no
                                  // `refused`/`reject.code` ever carries it, nothing
                                  // switches on it over the wire.
      'in-place',                // D-6096 (W1-4b, review 2993 F9): `IN_PLACE_EVENT`, the
                                  // `run_events.detail` the in-place bind journals
                                  // (`CoordStore.bindInPlace`). Forensic history on the
                                  // run, like `session-rebound` above: no
                                  // `refused`/`reject.code` ever carries it.
      'reverse-demotion',        // routing slice 5, Task 2 — one of `RouteMode`'s own
                                  // words (`shared/routing-ladder.ts`'s `RungTarget.mode`),
                                  // compared here only against a run_events.detail token
                                  // parsed back off `coord.runEvents(id)` to derive
                                  // `lastDemotion` — same forensic-history family as
                                  // `session-rebound` above, never a `refused`/`error` code.
      'newest-page',             // design 2026-09-20 §7 (W2 Task 4) — one of
                                  // `ListingCoverage`'s two words (store.ts): what a
                                  // release listing COVERS, passed by the catalogue
                                  // poller to `applyReleaseListing`. A description of
                                  // an input, never a refusal: nothing answers it,
                                  // nothing switches on it over the wire. Its sibling
                                  // `complete` is one word and never reaches this scan.
      'no-label-row',            // design 2026-09-20 §8 (W2 Task 5) — one of
                                  // `RekeyNodeResult`'s three `how` words (store.ts):
                                  // an ANSWER, not a refusal — the sweep's re-key found
                                  // no label-keyed row, which is the ordinary case on
                                  // every sweep after the first. Nothing is declined,
                                  // nothing switches on it over the wire. Its siblings
                                  // `rekeyed` and `superseded` are one word each.
      'bad-id',                  // path identity W1a (spec §2.3) — `SingleRead`'s
                                  // word (registry.ts), switched on by the
                                  // `readSessionRecord` callers in this directory.
                                  // A READ RESULT, never a code: no refusal, no
                                  // `error`/`refused`/`reject.code` and no wire
                                  // field ever carries it. Each caller maps it to
                                  // a word of its own (`bad-session`,
                                  // `spent-unmeasured`, `marker-unreadable`).
      // ARCH-19 (#539): `coord/delivery.ts` decides what the sweep does with a refused send, so it now names the
      // send's own refusal words (`inject/send.ts`'s `SendPromptResult` errors). They are the SEND's vocabulary, set on
      // a delivery's `lastError` and `lastGate` as free text; none is a `MailRejectCode`, and none reaches the wire as
      // a refusal.
      'auto-continue-armed',
      'turn-running',
      'stash-failed',
      'stash-occupied',
      'enter-ignored',
      // CallerIdentity's in-process ConsoleCaller discriminants, compared by the rank door; never refusal or wire codes.
      'signed-in',
      'device-unmeasured',
      // LANDING ORDER WAVE 4 (plan docs/superpowers/plans/2026-10-27-landing-order-wave4-lineage-acceptance.md, Task 1):
      // `coord/lineage.ts` spells wave 3b's walk-stop words (`LINEAGE_STOPS`, the radar's vocabulary, written into a
      // lineage file and only read here) and the DETAIL words of `decideLineage`'s answers. A detail is free text
      // appended to a refusal's own body (` (<detail>)`) or to `lineage-unmeasured`'s, never a code of its own: no
      // route, no `error`/`refused`/`reject.code` field and no wire union carries one by itself.
      'not-a-merge',
      'second-parent-not-on-base',
      'tree-differs',
      'landing-marker-unreadable',
      'landing-marker-stale',
      'lineage-not-expected',
      'not-yet-measured',
      'lineage-unreadable',
      'lineage-stale',
      'tip-unmeasured',
      'older-than-the-live-tip',
      'partly-measured',
      'land-probe-paused',    // `coord/lineageRead.ts`: the global pause marker's FILE NAME under `$REG`, wave 3b's; a path segment
    ]);
    const elsewhere = outsideDoneTests();
    const outsideDoors = outsideIdentityHome('overlordDoors.ts');
    const outsideIssuers = outsideIdentityHome('schema.ts');
    const outsideResearch = outsideIdentityHome(...RESEARCH_FILES);
    for (const m of sources().matchAll(/'([a-z]+(?:-[a-z]+)+)'/g)) {
      const tok = m[1]!;
      if (NOT_CODES.has(tok)) continue;
      expect((MAIL_REJECT_CODES as readonly string[]).includes(tok)
        || isRunRefuseCode(tok)
        // LINEAR HIERARCHY WAVE 2 (D-8181) — the plan's words, admitted through their exported guard (`shared/plan.ts`).
        || isPlanKebab(tok)
        // LINEAR HIERARCHY WAVE 8 (D-8808, D-8809) — `coord/linkingStore.ts` answers the linking routes' refusals by name
        // (`'team-set'`, `'no-project'`), which the route sends as its `error`. Admitted through L0's guard over
        // `LINKING_REFUSALS`, never NOT_CODES.
        || isLinkingRefusal(tok)
        // THE HIERARCHY ITEMS' VERBS (D-8182, D-8183): `coord/hierarchyRoutes.ts`'s item-act `switch` names an action's verb as a
        // literal (`'linear-drift'`, `'linear-owner'`). A verb rides an operator item's `action`, never a `refused` or `reject.code`.
        // Admitted through L0's guard, derived from `LINEAR_ACTION_VERB_MAP`, never NOT_CODES.
        || isLinearActionVerb(tok)
        // BUILD 9a WAVE 4 — a FOURTH union, checked together and never merged, for
        // the reason the `enter-ignored` note above already states. `LifecycleGapReason`
        // reaches this scanner because `mirrorplan.ts` lives in `server/src/coord` and
        // `'rotated-away'` is one of its members. It is admitted through its own exported
        // guard rather than added to `NOT_CODES`, and that difference is the point: an
        // allowlist entry would accept exactly one spelling for ever, whereas the guard
        // accepts a gap reason added later and still rejects a typo'd one.
        || isLifecycleGapReason(tok)
        // BUILD 9 WAVE 7 — the FIFTH union, checked together and never merged
        // (the standing rule stated at `enter-ignored` above). The claims and
        // ledger routes refuse synchronously to a live caller — nothing is
        // recorded, nothing replays — so their codes are neither mail
        // rejections nor run refusals. Admitted through the exported guard,
        // not NOT_CODES, so a member added later is accepted and a typo is not.
        || isClaimRefuseCode(tok)
        // BUILD 9 WAVE 7 — `peers.ts` lives in `server/src/coord` and spells
        // `'never-started'` as a `SessionLifecycle` record key, the exact way
        // `mirrorplan.ts` brought `'rotated-away'` here. Same remedy, same
        // reason: the exported guard, never an allowlist pin per member.
        || isSessionLifecycle(tok)
        // PROGRAM-LEVERAGE WAVE 5 — the SIXTH union, checked together and never
        // merged, on the standing rule `enter-ignored` states above. `reclaim.ts`
        // lives in `server/src/coord` and spells both of its own refusals as
        // literals. It is a vocabulary of its own and not an extension of
        // `RunRefuseCode` FOR A REASON THIS SCANNER CANNOT SEE:
        // `coordinator-skill.test.ts` requires every `RunRefuseCode` member to be
        // named in the coordinator corpus, and this door is the operator's act on a
        // coordinator that is already dead — a live one reading about it has found a
        // recovery for a problem it does not have. Admitted through the exported
        // guard rather than NOT_CODES, for the reason the `LifecycleGapReason` note
        // above gives: an allowlist accepts one spelling for ever, a guard accepts a
        // member added later and still rejects a typo'd one.
        || isReclaimRefuseCode(tok)
        // TASK 3 (D-2174) — the SEVENTH union, checked together and never
        // merged, on the standing rule `enter-ignored` states above. The ask
        // pre-emption routes spell five route-level refusals (`unknown-ask`,
        // `not-held`, `ask-moved`, `not-parent`, and `child-unmeasurable`
        // from the whole-branch review) as literals in server/src/coord,
        // alongside `answerAsk`'s own ten — same refusal family, one union,
        // admitted through its own exported guard rather than NOT_CODES.
        || isAskRefuseCode(tok)
        // ROUTING SLICE 5, TASK 2 — the EIGHTH union, checked together and
        // never merged, on the standing rule `enter-ignored` states above.
        // `POST /api/runs/:id/route` (coord/routes.ts) spells its own
        // refusals as literals — a run-scoped write like `RunRefuseCode`'s
        // four routes, but that union's docstring scopes itself to those
        // four by name, so this fifth route gets its own vocabulary and its
        // own exported guard rather than silently widening one whose
        // docstring would then under-state its own membership.
        || isRunRouteRefuseCode(tok)
        // ACCOUNT-POOL MEMBERSHIP, TASK 6 FIX ROUND 2 (C1) — the NINTH union,
        // checked together and never merged, on the standing rule
        // `enter-ignored` above states. `CoordStore.setAccountPools`
        // (server/src/coord/store.ts) refuses synchronously to its caller —
        // nothing is recorded, nothing replays — so its one member is
        // neither a mail rejection nor a run refusal, the same family as
        // `ClaimRefuseCode`/`AskRefuseCode` above. Admitted through its own
        // exported guard rather than NOT_CODES, for the reason every union
        // above gives: an allowlist entry accepts one spelling for ever, a
        // guard accepts a member added later and still rejects a typo'd one.
        || isSetAccountPoolsRefuseCode(tok)
        // DESIGN 2026-09-20 §6 (W2) — the TENTH union, checked together and
        // never merged, on the standing rule `enter-ignored` above states. The
        // update control plane's `CoordStore` writers refuse synchronously to
        // an in-process caller (the catalogue poller, the inventory sweep, a
        // route) — nothing is recorded, nothing replays — so their words are
        // neither mail rejections nor run refusals. Admitted through their own
        // exported guard, for the reason every union above gives.
        || isUpdateStoreRefuseCode(tok)
        // CHILD RECLAMATION, WAVE 3 — the ELEVENTH union, checked together and
        // never merged, on the standing rule `enter-ignored` above states.
        // `coord/childReclaim.ts` spells ccd's fourteen `ws-reclaim` words, the
        // executor's defer reasons and the close decision's reasons as
        // literals, and `coord/close.ts` spells `not-queued`. None is a mail
        // rejection or a run refusal: the box's words are ccd's own
        // vocabulary, and the reasons ride `CloseOutcome` and the feed, never
        // a `refused`/`reject.code`. Admitted through the exported guard,
        // never NOT_CODES, for the reason every union above gives.
        || isChildReclaimKebab(tok)
        // WORKER STALL WATCH, WAVE 1: the TWELFTH union, checked together and
        // never merged, on the standing rule `enter-ignored` above states.
        // `coord/stall.ts` spells these words as literals:
        //   - the watch's arms, holds and arming markers, as Record keys;
        //   - its shadow detail head;
        //   - the three read failures and the observation miss that its store
        //     reads answer with (`store.ts`).
        // None is a mail rejection or a run refusal. They are observation
        // details, a verdict's words and registry marker names, and no
        // `refused` or `reject.code` ever carries one. They are admitted
        // through the exported guard, which is derived from those Records and
        // tuples, and never through NOT_CODES, for the reason every union
        // above gives.
        || isStallKebab(tok)
        // WORKSPACE LIFECYCLE WAVE 3b: the THIRTEENTH union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/expireArchived.ts` (the expiry lane's one executor) spells ccd's
        // nineteen `ws-expire` words, its two box words, its outcome kinds and its defer reasons as literals. None is
        // a mail rejection or a run refusal — they ride the lane's memory and the feed, never a `refused` or
        // `reject.code`. Admitted through the exported guard, derived from `archivedExpiry.ts`'s Records, never
        // NOT_CODES, for the reason every union above gives.
        || isArchivedExpiryKebab(tok)
        // STALL WATCH SETTINGS, W1: the FOURTEENTH union, checked together and
        // never merged, on the standing rule `enter-ignored` above states.
        // `coord/stallsettings.ts` spells a mail-gate mode in its ladder, and
        // the settings routes spell the POST's refusal code and the feed actor
        // of an unarmed gate. None is a mail rejection or a run refusal: they
        // are admitted through the exported guard, never NOT_CODES, for the
        // reason every union above gives.
        || isStallSettingsKebab(tok)
        // WORKSPACE LIFECYCLE WAVE 4: the FIFTEENTH union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/endDeadCoordinator.ts` (the dead-coordinator lane's one executor) spells
        // its outcome and report kinds, and `coord/close.ts` and `coord/store.ts` spell the compare-and-set refusal
        // `claimant-changed`. None is a mail rejection or a run refusal — no route answers with one; they ride the lane's
        // memory and the feed. Admitted through the exported guard, derived from `deadCoordinator.ts`'s Records, never
        // NOT_CODES, for the reason every union above gives.
        || isDeadCoordinatorKebab(tok)
        // CHILD RECLAMATION, WAVE 9: the SIXTEENTH union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/collectTempRoot.ts` (the temp-root collector's one executor) spells its
        // outcome kinds, its not-asked and answered whys, the open-run hold's whys and the audit's `no-document` as
        // literals. None is a mail rejection or a run refusal — no route answers with one; they ride the job's outcome
        // and the lane's memory. Admitted through the exported guard, derived from that file's tables and L1's
        // `COLLECT_HOLD_WHYS`, never NOT_CODES, for the reason every union above gives.
        || isCollectExecutorKebab(tok)
        // PR LANDING IN CCRC, STAGE 1 (D-6785): the checks lane's words. `coord/landing.ts` spells the verdict words
        // (`not-reported`), the unmeasured reasons ccd gives (`pr-unreadable`, `branch-drift`) and its two marker rows
        // (`landing-disabled`, `landing-checks-live`) as literals. None is a mail rejection or a run refusal: they ride
        // the verdict, a `run_events.detail` and the registry listing. Admitted through the exported guard, derived from
        // `shared/landing.ts`'s maps, never NOT_CODES, for the reason every union above gives.
        || isLandingKebab(tok)
        // LANDING ORDER WAVE 5f: the landing journal's infrastructure and mutation refusal codes, read from L0's derived lists
        // (`shared/landingLine.ts`, mapped to statuses by `LANDING_REFUSAL_STATUS`), never re-spelled and never NOT_CODES.
        || (LANDING_INFRASTRUCTURE_CODES as readonly string[]).includes(tok) || (LANDING_MUTATION_CODES as readonly string[]).includes(tok)
        // DELEGATION BROKER, WAVE 3: the SEVENTEENTH union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. The delegation modules (`delegation-model.ts`, `-journal.ts`, `-checkpoint.ts`,
        // `-ingest.ts`, `-correlation.ts`, `-policy.ts` and `-compaction.ts`) spell, as literals, their refusal codes, the journal's entry kinds, the pruning
        // hold reasons, the recovery phases and failure codes, the durability edges, the line rejections, the bucket
        // unreadable reasons, the verdict kinds and every correlation reason; `gitref.ts` spells the worktree census's
        // diagnostics; the policy spells its six report-effect tags and, as table keys, the correlation reasons it classifies; and
        // `schema.ts`'s delegation CHECK constraints and `store.ts`'s projection spell some of the same words, from the same vocabularies
        // (a source kind, a cleanup state, a model refusal). None is a mail rejection or a run refusal — no route answers with one; they ride the journal, the
        // checkpoint, the cursor detail, a verdict, an effect and a compaction outcome. Admitted through eight exported guards, each derived from its own file's
        // typed tables (or from `shared/api.ts`'s delegation vocabularies, read and never re-spelled), never NOT_CODES, for the
        // reason every union above gives.
        || isDelegationModelKebab(tok) || isDelegationJournalKebab(tok) || isDelegationCheckpointKebab(tok) || isOverlordAuthorityKebab(tok)
        // OVERLORD W2, THE ACT JOURNAL (PR A): `coord/overlordActRecords.ts` spells its record kinds and its file stems (`overlord-acts`,
        // `overlord-acts-torn`), and `coord/overlordActHead.ts` the words a head is recorded unsigned with. None is a mail rejection or a
        // run refusal: they ride the journal file and the head's row. Admitted through each file's own exported guard, derived from its
        // tables, never NOT_CODES.
        || isOverlordActsKebab(tok) || isActHeadKebab(tok)
        || isDelegationIngestKebab(tok) || isDelegationCorrelationKebab(tok) || isDelegationCensusKebab(tok)
        // THE AUTHORITY WITNESS (Overlord W1 authority journal, Task 6): `coord/overlordAuthorityWitness.ts` names where a witness lives
        // (`'other-host'`), its verdict (`'no-witness'`) and whether a narrowing is held (`'not-yet'`); its link adapter names its
        // answers (`'predates-op'`). A word rides a verdict or an adapter's answer, never a `refused` or `reject.code`. Admitted through
        // each file's own exported guard, derived from its typed tables, never NOT_CODES.
        || isWitnessKebab(tok) || isWitnessLinkKebab(tok)
        || isDelegationPolicyKebab(tok) || isDelegationCompactionKebab(tok)
        // DELEGATION BROKER, WAVE 4 (PR1): the projection's words, checked beside the seventeenth union and never merged into it, on
        // the standing rule `enter-ignored` above states. `coord/delegation-projection.ts` spells the frame's liveness, row groups,
        // placements and creator kinds (`offline-coordinator`, `bash-call`) as literals. None is a mail rejection or a run refusal:
        // they ride the `delegation` frame. Admitted through the exported guard, derived from `shared/api.ts`'s four tables, never
        // NOT_CODES, for the reason every union above gives.
        || isDelegationProjectionKebab(tok)
        // DELEGATION BROKER, WAVE 5 (PR5a): the lease transition table's words, beside the projection's and never merged into it.
        // `coord/delegation-lease-state.ts` spells its transition reasons, lineage close reasons and act refusals as literals. None is
        // a mail rejection or a run refusal: they ride the journal and the lease doors' outcomes. Admitted through the exported guard,
        // derived from the module's three tables, never NOT_CODES.
        || isDelegationLeaseStateKebab(tok)
        // DELEGATION EVENTS RETENTION (D-9167, D-9170): the kept-classes rule's words, beside the lease table's and never merged into it.
        // `coord/delegation-event-projection.ts` spells its record classes (`bash-plain`, ...), the automatic stop's reasons and the stop
        // notice's feed key as literals. None is a mail rejection or a run refusal: they ride the contract row, the daily line and the
        // notice. Admitted through the exported guard, derived from the module's tables, never NOT_CODES.
        || isDelegationEventProjectionKebab(tok)
        // DELEGATION BROKER, WAVE 5 (PR8): the lease doors' words, beside the lease table's and never merged into it.
        // `coord/delegation-lease-acts.ts` spells the doors' refusals (`shared/api.ts#LEASE_DOOR_REFUSALS`, read and never re-spelled)
        // and the `operator-retain` reason. The doors' refusals ARE route refusals, sent through `refuseRoute` at the one status that
        // table gives each word. Admitted through the exported guard, never NOT_CODES.
        || isDelegationLeaseActsKebab(tok)
        // DELEGATION BROKER, WAVE 5 (PR7): the adoption decider's and the lane step's words, beside the lease doors' and never merged
        // into them. `coord/delegation-adoption.ts` spells its decision kinds (`would-adopt`), the shadow's whys, the breaker's attention
        // key and an audit not yet asked. None is a mail rejection or a run refusal: they ride the lane's memory, log lines and health.
        // Admitted through the exported guard, derived from the module's tables, never NOT_CODES.
        || isDelegationAdoptionKebab(tok)
        // DELEGATION BROKER, WAVE 5 (PR8b, D-8113): the adoption switch door's refusal words, beside the adoption decider's and never
        // merged into them. `coord/delegation-adopt-switch.ts` (the L1 rule) and `coord/routes.ts` (the door) spell them; they ARE route
        // refusals, sent through `refuseRoute` at the one status `shared/delegation-adopt.ts#DELEGATION_ADOPT_REFUSALS` gives each.
        // Admitted through that file's guard, read and never re-spelled, never NOT_CODES.
        || isDelegationAdoptRefusal(tok)
        // CHILD RECLAMATION, WAVE 10: the next union, re-counted on the merged tree, checked together and never merged,
        // on the standing rule `enter-ignored` above states. `coord/collectLaneJournal.ts` (the collector switch's
        // generation journal adapter) spells its read kinds as literals, and the switch's other coord-side code
        // answers in words L1 declares: the journal's read kinds and faults, the control whys, the write refusals and
        // the latch outcomes. None is a mail rejection or a run refusal. Admitted through the exported guard, derived
        // from `collectLane.ts`'s tables, never NOT_CODES, for the reason every union above gives.
        || isCollectLaneKebab(tok)
        // COORDINATOR-FIRST ROUTING, PLAN TASK 16 (D-5298): the approvals lane's own words — its route refusals,
        // its release reasons and its two operator files — through its own exported guard, never NOT_CODES.
        || isApprovalKebab(tok)
        // COORDINATOR-FIRST ROUTING, PLAN TASK 17 (D-5300): the daily digest's line kinds and route refusals, through its
        // own exported guard, derived from `shared/api.ts`'s tables, never NOT_CODES.
        || isDigestKebab(tok)
        // CHILD RECLAMATION, WAVE 10, THE ROUTE: the next union after `isCollectLaneKebab`, its ordinal counted on the
        // merged tree rather than fixed here. It is checked together and never merged, on the standing rule
        // `enter-ignored` above states. `GET`/`POST /api/coord/collect-lane` (coord/routes.ts) answers with the
        // collector switch's route refusals, spelled there as literals. They are L0's own vocabulary, the words the
        // PWA reads off the wire. Admitted through the exported guard, derived from `shared/api.ts`'s table, never
        // NOT_CODES, for the reason every union above gives.
        || isCollectLaneRefusal(tok)
        // HIBERNATION (D-5242, plan Task 17a): the next union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/hibernate.ts` spells its holds, its four operator settings and the live
        // read's reasons as literals. None is a mail rejection or a run refusal: they ride a verdict and a log line,
        // never a `refused` or `reject.code`. Admitted through the exported guard, derived from that file's tables,
        // never NOT_CODES, for the reason every union above gives.
        || isHibernateKebab(tok)
        // DRIFT (D-5921, plan Task DT1): the next union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/drift.ts` keys its findings by the seven drift kinds, spelled there as
        // literals. None is a mail rejection or a run refusal: a kind names a finding, never a `refused` or
        // `reject.code`. Admitted through L0's own guard, derived from `DRIFT_KIND_MAP`, never NOT_CODES.
        || isDriftKind(tok)
        // THE NOTIFY FUNNEL (D-5858): `coord/routes.ts`'s five feed writers name their notice mode as a literal
        // (`'record-only'`). A mode is a ring/push gate, never a mail rejection or a run refusal. Admitted through
        // `notice.ts`'s exported guard, derived from `NOTICE_MODES`, never NOT_CODES.
        || isNoticeMode(tok)
        // THE ARCHIVE ADMISSION (ARCH-36): `coord/archiveAdmission.ts` names its gates as literals. A gate names which
        // precondition refused, never a `refused` or `reject.code` (the route answers the gate's word). Admitted through
        // the exported guard, derived from `ARCHIVE_GATES`, never NOT_CODES.
        || isArchiveGateKebab(tok)
        // THE TEST BOX CONNECT (D-8166): the switch route in `coord/routes.ts` refuses `on` with `parity-required` until a
        // passing, current parity record exists. It IS a route refusal, sent through `refuseRoute` at the status
        // `shared/refusal.ts` gives it. Admitted through L0's own guard, derived from `TESTBOX_ADMIN_ROUTE_REFUSALS`, never NOT_CODES.
        || isTestboxAdminRouteRefusal(tok)
        // THE RUN SPEND READ (D-6799): `coord/runSpend.ts` names why a run's spend could not be measured as literals. A
        // reason rides the `spend` block of `GET /api/runs/:id`, never a `refused` or `reject.code`. Admitted through
        // `shared/api.ts`'s exported guard, derived from `RUN_SPEND_UNMEASURED_REASON_MAP`, never NOT_CODES.
        || isRunSpendUnmeasuredReason(tok)
        // THE STALE-ARCHIVE ARM (D-6643): the next union, checked together and never merged, on the standing rule
        // `enter-ignored` above states. `coord/staleArchive.ts` names its outcome kinds and defer reasons as literals. They ride
        // the feed and the log, never a `refused` or `reject.code`. Admitted through the exported guard, derived from
        // `STALE_ARCHIVE_OUTCOME_KINDS` and `STALE_ARCHIVE_DEFER_WHYS`, never NOT_CODES.
        || isStaleArchiveKebab(tok)
        // THE DRIFT RECONCILER'S LANE (D-5922): `coord/driftLane.ts` tags its summary push and its shadow notice with two
        // fixed literals. A tag names a ring row, never a `refused` or `reject.code`. Admitted through the exported guard,
        // derived from `DRIFT_LANE_TAGS`, never NOT_CODES.
        || isDriftLaneTag(tok)
        // THE STALE SIBLING (D-6923): `coord/staleSibling.ts` names a run claimant's state as literals. A state decides
        // whether a sibling run keeps a child, never a `refused` or `reject.code`. Admitted through the exported guard,
        // derived from `CLAIMANT_STATES`, never NOT_CODES.
        || isClaimantState(tok)
        // THE COORD-BLOCKED ARM (D-6942): `coord/stall.ts` names why a coordinator's mail is held as literals
        // (`'busy-unread'`). A gate reason words the operator push, never a `refused` or `reject.code`. Admitted through
        // the exported guard, derived from `STALL_COORD_GATES`, never NOT_CODES.
        || isStallCoordGate(tok)
        // THE QUESTION SWEEP'S DECIDERS (W3 Q3c, D-7027): `coord/questionPolicy.ts` names its answer words and the ask
        // read's stages as literals (`'push-and-drop'`, `'row-refused'`). A word decides the sweep's act, never a `refused`
        // or `reject.code`. Admitted through the exported guard, derived from that file's tables, never NOT_CODES.
        || isQuestionPolicyKebab(tok)
        // THE DEAD-DISPATCH ACT (D-7319): `coord/deadDispatch.ts` and `coord/abandonDeadDispatch.ts` name why a run is kept
        // (`'in-flight'`, `'child-workspace'`) and the switch door's refusals (`'state-unreadable'`) as literals. A keep
        // reason rides a log line and the arm's re-measure, never a mail rejection or a run refusal. Admitted through the
        // exported guard, derived from `DEAD_DISPATCH_KEEPS` and `DISPATCH_ABANDON_REFUSALS`, never NOT_CODES.
        || isDeadDispatchKebab(tok)
        // THE AUTOMATIC ROLL'S VERDICT (D-7452): `coord/rollTarget.ts` names its skip words, its opt-out suffix and its
        // actor as literals. A word names a skip in the lane's journal, never a `refused` or `reject.code`.
        || isAutoRollKebab(tok)
        // THE PROGRAMME LEDGERS' ITEM MOVES (plan PL2): `coord/ledgersStore.ts` (behind `CoordStore`) answers a refused move of an operator item with
        // `'unknown-item'`, `'wrong-actor'`, `'not-open'` or `'programme-live'`. The decider's words and the store's, one
        // union in `shared/ledgers.ts`. Admitted through its exported guard, derived from `ITEM_MOVE_REFUSALS`, never NOT_CODES.
        || isItemMoveRefusal(tok)
        // THE RUN STUCK VERDICT (D-8071): `coord/runStuck.ts` names a run's stuck reason and its cause as literals. A word
        // decides a run's `stuck` stamp on the wire, never a `refused` or `reject.code`. Admitted through the exported guards,
        // derived from `STUCK_REASONS`, `STUCK_CAUSES` and `RUN_WAITS_ON`, never NOT_CODES.
        || isStuckReason(tok) || isStuckCause(tok) || isRunWaitsOn(tok)
        // THE WAKE MEMORY GATE (D-8122): `coord/wakeBudget.ts` names the gate's refusals and its fail-open notes as
        // literals (`'pressure-warn'`, `'headroom-unmeasured'`). A refusal is journalled as `memory-gate:<word>` where the
        // lane journals its skips, never a `refused` or `reject.code`. Admitted through the exported guard, derived from
        // `WAKE_MEMORY_REFUSALS` and `WAKE_MEMORY_NOTES`, never NOT_CODES.
        // THE COORDINATOR'S REVIEW-ROUNDS DOOR (D-8125): `coord/reviewcap.ts` names the lift's refusals as literals
        // (`'cap-not-reached'`). Admitted through the exported guard, derived from `REVIEW_ROUNDS_REFUSALS`,
        // never NOT_CODES.
        || isReviewRoundsRefusal(tok)
        || isWakeGateKebab(tok)
        // THE ADAPTIVE CAP (collaboration spec 2026-12-01 §5): `coord/adaptiveCap.ts` names its signals and its moves as
        // literals. A word rides the caps view, a feed line and the cap refusal's `signals`, never a `refused` or
        // `reject.code`. Admitted through L0's guards, derived from `CAP_SIGNAL_MAP` and `CAP_ADAPTIVE_MOVE_MAP`.
        || isCapSignal(tok) || isCapAdaptiveMove(tok)
        // THE RUN-CLOSE LANE (D-8077): `coord/runClose.ts` and `coord/runCloseLane.ts` name the lane's rows and the words of a
        // hold or a verdict as literals. A word rides a feed row and a log line, never a `refused` or `reject.code`.
        // Admitted through the exported guard, derived from `RUN_CLOSE_ROWS` and `RUN_CLOSE_WORDS`, never NOT_CODES.
        || isRunCloseKebab(tok)
        // THE CLAIMS MOVE (D-8199): `coord/reclaim.ts`'s `moveClaims` names a refused move's own kinds as literals
        // (`'heir-not-live'`). A kind rides the `claims-not-moved` refusal's `refusal` evidence, never a `refused` or
        // `reject.code`. Admitted through `shared/api.ts`'s exported guard, derived from `CLAIMS_MOVE_REFUSALS`, never NOT_CODES.
        || isClaimsMoveRefusal(tok)
        // THE SHADOW LANES CARD (D-8274; spec 2026-10-28 R-6): `coord/laneArm.ts` names how a marker import went
        // (`'stood-kept'`) and `coord/schema.ts` seeds a lane's row by its name (`'roster-card'`). A word is a stored column
        // or a row key, never a `refused` or `reject.code`; its door's own refusal (`'lane-gated'`, review 2003 F3) is sent by
        // `refuseRoute`. Admitted through L0's guards, derived from `LANE_ARM_IMPORTS`, `LANE_ARM_LANES` and
        // `LANE_ARM_REFUSALS`, never NOT_CODES; the quiz block's baseline state (`'not-yet'`) through `LANE_ARM_QUIZ_STATES`.
        || isLaneArmImport(tok) || isLaneArmLane(tok) || isLaneArmRefusal(tok) || isLaneArmQuizState(tok)
        // THE ANSWER MARKS (Overlord W1, #2870): `coord/answerMarks.ts` names why a row carries no box and the ask detail as
        // literals, and `coord/answerMarkStore.ts` a mark's name. A reason rides `not-markable`'s `detail`, never a `refused`
        // or `reject.code`. Admitted through the exported guard, derived from its own map and L0's, never NOT_CODES.
        || isAnswerMarkKebab(tok)
        // THE RESPONSE RECORD'S RECEIPTS DOOR (Overlord W1): `coord/responsesStore.ts` names a drop word as a literal
        // (`'no-row'`). It rides the door's answer as a `dropped` key, never a `refused` or `reject.code`. Admitted through
        // L0's guard, derived from `RECEIPT_DROPS`, never NOT_CODES.
        // THE OVERLAPS ARM (Overlord W2 overlaps A): `coord/overlaps.ts` names a pair's kind, source and close, the relay's
        // refusal word and its reasons as literals. A word rides a `programme_pairs` row or the relay's verdict, never a mail
        // rejection or a run refusal. Admitted through the exported guard, derived from L0's pair tables and
        // `RELAY_CONFLICT_WHY_MAP`, never NOT_CODES.
        || isOverlapsKebab(tok)
        // THE DONE TESTS (Overlord W2 done tests A): `coord/doneTests.ts` and `coord/doneTestRead.ts` name a predicate, a
        // done test's refusal and why a target is unmeasurable as literals. A word rides a target's answer or the door's
        // `bad-request`, never a mail rejection or a run refusal. Admitted through the exported guard, derived from L0's
        // `DONE_PREDICATES` and that file's own maps, never NOT_CODES, and only while no other coordination file quotes it.
        || isDoneTestWordHere(tok, elsewhere)
        || isReceiptDrop(tok)
        // THE DECISION MODEL (Overlord W2): `coord/decisionModel*.ts` name its outcomes, their reasons, its host kinds, bands
        // and egress words as literals. A word rides a check or a record, never a `refused` or `reject.code`. Admitted
        // through `coord/decisionModel.ts#isDecisionModelWord`, derived from L0's lists and that file's, never NOT_CODES.
        || isDecisionModelWord(tok)
        // THE LABEL QUEUE (Overlord W2): `coord/labelQueue.ts` and `coord/labelCards.ts` name an answer word, a card's outcome, a
        // door refusal and a label source as literals. A word rides a card or its door, never a mail rejection or a run refusal.
        // Admitted through `coord/labelQueue.ts#isLabelQueueKebab`, derived from L0's lists, never NOT_CODES.
        || isLabelQueueKebab(tok)
        // THE DESIGNATION (Overlord W1 designation A): `coord/overlordDesignation.ts` names its refusals by their wire words,
        // declared once in L0's `OVERLORD_REFUSALS` and answered by the designate door. Admitted through L0's guard, never NOT_CODES.
        || isOverlordRefusal(tok)
        // ...and its acts, its store's answers and the read words it takes, through that decider's own exported guard.
        || isDesignationKebab(tok)
        // THE LADDER: its effect, narrowing and local decision words come from their owning runtime maps.
        || isLadderKebab(tok)
        // THE OVERLORD GATE (W1 gates B): `coord/overlordGate.ts` names a caller's standing, the fence's and the witness's
        // reasons, what the runner records and the facts' arms as literals. None rides a `refused` or `reject.code` (the
        // refusal words are `OVERLORD_REFUSALS`'); admitted through that decider's own maps, never NOT_CODES.
        || isOverlordGateKebab(tok)
        // THE OVERLORD INBOX (W1 inbox, Task 1): `coord/overlordInbox.ts` names the wake's own holds (`'not-designated'`,
        // `'nothing-new'`), the row kinds and `'probe-first'` as literals, and the wake's subject and the nudges are L0's. A word
        // rides a verdict, a row or a log line, never a `refused` or `reject.code`; the gate's refusal words are
        // `OVERLORD_REFUSALS`' (admitted above). Admitted through that file's exported guard, never NOT_CODES.
        || isOverlordInboxKebab(tok)
        // THE OVERLORD HISTORY DOOR (W1 PR B1): `coord/overlordHistory.ts` names the causes of `history-unreachable` and the
        // agent's refused request as a line's outcome. A word rides a door answer's `cause` or a read-ledger line, never a
        // `refused` or `reject.code`. Admitted through that file's exported guard, never NOT_CODES.
        || isOverlordHistoryKebab(tok)
        // THE OTHER WRITE LANES (Overlord W1 other lanes): `coord/otherLanes.ts` names its lanes' `via` column and its verdict's
        // own kinds as literals. A word rides the lane table or the decider's answer, never a `refused` or `reject.code`; the
        // refusal words are `OVERLORD_REFUSALS`' (admitted above). Admitted through the exported guard, never NOT_CODES.
        || isOtherLaneKebab(tok)
        // THE REMAINING-WORK DOOR (Overlord W2 remaining work A): `coord/programmeFactsStore.ts` names why it refused a
        // good body (`'too-many-open-edges'`), and `coord/programmeRemaining.ts` an edge target's predicate (`'run-closed'`,
        // `'pr-merged'`, `'operator-confirms'`). The refusal rides the door's 400 `detail`, the predicate a stored target,
        // never a `refused` or `reject.code`. Admitted through L0's guards, derived from `REMAINING_REFUSALS` and
        // `EDGE_PREDICATES`, never NOT_CODES.
        || isRemainingRefusal(tok) || isEdgePredicate(tok) || isEdgeState(tok)
        // THE SEALED FORECASTS (Overlord W2 forecasts A): `coord/forecast.ts#forecastProgramme` names why a programme is not
        // forecast (`'no-remaining'`, `'nothing-left'`, `'too-little-history'`). A reason rides a stored seal's `reason`,
        // never a `refused` or `reject.code`. Admitted through L0's guard, derived from `UNFORECASTABLE_REASON_MAP`, never NOT_CODES.
        || isUnforecastableReason(tok)
        // THE PROGRAMME HEALTH (Overlord W2 forecasts B): `coord/programmeHealth.ts` names the health words, an edge's kind (its state
        // is main's `isEdgeState`, above), and `coord/programmeFactsStore.ts` a spend row's state as literals. A word rides a `programme_health` or
        // `run_spend` row or an edge's column, never a `refused` or `reject.code`. Admitted through L0's guards and lists,
        // derived from `PROGRAMME_HEALTH_WORD_MAP`, `EDGE_KINDS` and `RUN_SPEND_STATE_MAP`, never NOT_CODES.
        || isProgrammeHealthWord(tok) || (EDGE_KINDS as readonly string[]).includes(tok)
        || isRunSpendState(tok)
        // `coord/programmeHealth.ts` also reads a rank's class (`'fixed-date'`), a stored column of the operator's rank row: admitted
        // through L0's `isServiceClass`, derived from `SERVICE_CLASS_MAP`.
        || isServiceClass(tok)
        // THE APPROVAL CENSUS (approvals plan 2026-11-18 PR 1): `coord/approvalCensus*.ts` name a prompt's path (`'hook-skipped'`,
        // `'refused-at-mint'`, ...) and a row's deny currency (`'not-current'`). A word rides the census read's counts or a
        // census row's `path`, never a `refused` or `reject.code`. Admitted through L0's guard, derived from
        // `APPROVAL_CENSUS_PATH_MAP` and `APPROVAL_CENSUS_DENY_CURRENCY_MAP`, never NOT_CODES.
        || isApprovalCensusWord(tok)
        // THE UNTRUSTED-BUILD ITEM (approvals plan 2026-11-18 PR 2): `coord/untrustedBuildItem.ts` names the build-trust
        // reasons that raise an item (`'not-captured'`, ...). A word decides whether an item is raised, never a `refused` or
        // `reject.code`. Admitted through L0's list, `BUILD_UNTRUSTED_REASONS` (D-8289), never NOT_CODES.
        || (BUILD_UNTRUSTED_REASONS as readonly string[]).includes(tok)
        // THE DERIVED RUN CAP (D-8920): `coord/caps.ts` names the term that set the cap (`'session-limit'`)
        // and why a host has no size (`'read-failed'`), and `coord/dispatch.ts` the reason for a host nobody read
        // (`'no-reading'`), as literals. A word rides the caps view's `capNow.derived`, never a `refused` or `reject.code`.
        // Admitted through L0's lists, `CAP_BOUNDS` and `HOST_UNMEASURED_WHYS`, each derived from its type, never NOT_CODES.
        || (CAP_BOUNDS as readonly string[]).includes(tok) || (HOST_UNMEASURED_WHYS as readonly string[]).includes(tok)
        // The door registry's own keys identify routes only there; another quoting file needs its own guard.
        || isOverlordDoorWordHere(tok, outsideDoors)
        // Actor issuer literals in coordination are stored in the schema, not mail or run refusal codes.
        || isActorIssuerWordHere(tok, outsideIssuers)
        // THE BLOCK WAKE (D-8126): `coord/coordCalls.ts` names `blockWakeDue`'s three answers and the two words of a fact that has
        // not reached its condition as literals. They decide a parked thread's wake on the block-wake lane, never a `refused`
        // or `reject.code`. Admitted through the exported guard, derived from `BLOCK_WAKE_VERDICTS`, `BLOCK_WAKE_FACT_WORDS` and `CALL_WAKES`.
        || isBlockWakeKebab(tok)
        // THE ONE SEQUENCE (Overlord W1, §10.4): `coord/overlordSequence.ts` names why a line may not be written
        // (`'unknown-kind'`, ...) and `coord/overlordSequenceStore.ts` the writer's two failures (`'not-in-transaction'`,
        // `'write-failed'`). Each is a stamped writer's internal answer, never a `refused` or `reject.code`. Admitted through
        // the store's guard, derived from `LINE_REFUSALS` and `STAMP_FAILURES`, never NOT_CODES.
        || isSequenceStampKebab(tok)
        // THE PROGRAMME LIFECYCLE (W1, D-8990): `coord/programmeLifecycleStore.ts` names the migration's and the boot
        // re-measure's rules (`'plan-end'`, …) as literals in a `migrated` event's detail, never a `refused` or `reject.code`.
        // Admitted through L0's list, `PROGRAMME_MIGRATION_RULES`, never NOT_CODES.
        || (PROGRAMME_MIGRATION_RULES as readonly string[]).includes(tok)
        // Its store's own refusal words (W1 review), typed results answered or rolled back on: L0's `PROGRAMME_STORE_REFUSALS`.
        || (PROGRAMME_STORE_REFUSALS as readonly string[]).includes(tok)
        // THE PROGRAMME LIFECYCLE'S DOORS (W2): `coord/programmeEdgePolicy.ts`, `programmeLifecycleActs.ts` and
        // `programmeLifecycleRoutes.ts` name the doors' refusals, the event words, the door acts and credentials, the
        // coordinator lines, the conflict kinds and why a coordinator owns nothing; W3's `programmeDecisionsPolicy.ts` the decisions
        // file's outcomes and refusals. Admitted through L0's guard, never NOT_CODES.
        || isProgrammeDoorWord(tok)
        // THE INVARIANT MONITOR (Overlord W1, sequence B2): `coord/invariants.ts` names a verdict's kinds (`'not-applicable'`, ...),
        // why a row is not applicable (`'tables-absent'`, `'predicate-not-built'`) and how a live finding's latch stood
        // (`'row-only'`) as literals. Each rides a verdict or a findings row, never a `refused` or `reject.code`. Admitted
        // through the module's guard, derived from its maps, never NOT_CODES.
        || isInvariantKebab(tok)
        // THE READINESS WORD (Overlord W1, §6.4): `coord/overlordReadiness*.ts` name the fourteen words, the strand causes, a fact's
        // and a notice's kinds, the dead causes, the push's tag and action and the lane's log kinds as literals. None rides a
        // `refused` or a `reject.code`. Admitted through the module's guard, derived from its maps and L0's, never NOT_CODES.
        || isReadinessKebab(tok)
        // THE SEQUENCE DOORS (Overlord W1, sequence C): `coord/overlordSequenceDoor.ts` names the operator's invariants read's own
        // answer kind (`'no-pass-yet'`) as a literal. It rides a 200's `kind`, never a `refused` or `reject.code`. Admitted through
        // the module's guard, derived from its map, never NOT_CODES.
        || isSequenceDoorKebab(tok)
        // THE BOARD (Overlord W1, PRs B2 and B3): `coord/overlordBoard.ts` and its gatherer name the board's closed unmeasured
        // reasons, its untrusted text's sources, the `operator-ratified` trust, the listing's `not-listed` and (B3) the switchboard's
        // settings row names, the keys of the gatherer's reader table, as literals. The brakes' file row names come from the
        // switchboard's own list and are spelled as literals nowhere in the board; the guard admits them beside the settings names.
        // Each rides a 200's part, never a refusal. Admitted through the module's guard, derived from the wire's and the
        // switchboard's lists, never NOT_CODES.
        || isBoardKebab(tok)
        // THE MAY-ACT DECIDER (Overlord W2, the act catalogue B): `coord/overlordMayAct.ts` names its answer words, steps, covers,
        // cell and isolation words, grant condition kinds and an answer's verdicts as literals. An answer word or a step rides an
        // answer's evidence, never a mail or run code; admitted through the module's guard, derived from its lists and L0's.
        || isMayActKebab(tok)
        // THE CHAT (Overlord W1 chat A): `coord/overlordChat.ts` names an earlier page's refusal reasons and a thread entry's kinds
        // as literals, and `coord/overlordChatDoor.ts` its doors' ledger outcomes. The earlier door words a reason as `bad-request`'s
        // detail or a thread's `earlier` mark, an entry kind rides a 200's `kind`, and an outcome is a ledger line's; none is a mail
        // or run code. Admitted through the door module's guard, derived from the two maps, never NOT_CODES.
        || isChatDoorKebab(tok)
        // THE READ LEDGER (Overlord W1 private store, widened by chat A): a read door's name (`'chat-history'`) and how a line's
        // generation was read (`'not-a-session'`, the console's) are the ledger's own words (`shared/operatorMessages.ts`), which the
        // read runner and the doors pass as literals. A line's column, never a mail or run code; admitted through their guards.
        || isReadDoor(tok)
        || isGenerationRead(tok)
        // THE REQUEST RECORD (Overlord W2, request record A): `coord/overlordRequests.ts` and `coord/overlordRequestStore.ts` name
        // the record's states, moves and reasons, the deciders' refusals, a refused citation's word and detail, the close
        // door's answers and the store's refusals as literals. Each is admitted through its module's guard, derived from its
        // declared list (L0's maps among them), never NOT_CODES.
        || isRequestKebab(tok) || isRequestStoreKebab(tok)
        // THE FOLLOW-UP (Overlord W2, the follow-up): `coord/followUp.ts` names its decider's action kinds and L0's follow-up
        // reasons as literals. Each rides the decider's answer to its lane, never a mail or run code; admitted through
        // `isFollowUpKebab`, derived from the kind map and L0's reasons, never NOT_CODES.
        || isFollowUpKebab(tok)
        // The coordinator's request doors (W2): `coord/requestAnswers.ts` names its body details, verdicts and cycle answers.
        || isRequestAnswerKebab(tok)
        // THE ACT ROWS (Overlord W2, act rows A): `coord/overlordActs.ts` and `coord/overlordActsStore.ts` name the act states, the
        // movers, the target kinds, the journal's record kinds and the writer's and settle's refusals as literals, admitted through
        // `isActKebab`, derived from those declared lists (L0's among them), never NOT_CODES.
        || isActKebab(tok)
        // THE CODE SHORTLIST (Overlord W2, request record B1): `coord/requestShortlist.ts` names why a touched read is
        // unmeasured or partial, the reads' kinds and the shortlist's basis as literals. Each rides the shortlist's answer, never
        // a `refused` or `reject.code`. Admitted through the module's guard, derived from its maps, never NOT_CODES.
        || isShortlistKebab(tok)
        // THE RELAY (Overlord W2, relay A): `coord/relay.ts` and `coord/relayBody.ts` name the relay verdict's refusal words
        // and details and the body parsers' refusal words as literals. A word rides the verdict or a parser's `bad-request`
        // detail, never a mail rejection or a run refusal. Admitted through `coord/relay.ts#isRelayKebab`, derived from that
        // file's maps and `relayBody.ts`'s, never NOT_CODES.
        || isRelayKebab(tok)
        // THE MAIL FETCH (Overlord W2, request ids B): `coord/requestMail.ts` names how a fetch is served and `coord/mailFetch.ts`
        // the quote read's kinds of a present row as literals. A served word picks the answer's shape and a kind rides the quote's
        // input, never a `refused` or `reject.code`. Admitted through each module's guard, derived from its map, never NOT_CODES.
        || isMailFetchKebab(tok) || isQuoteReadKebab(tok)
        // THE REQUEST MEASURES (Overlord W2, done tests B): `coord/requestMeasures.ts` names an empty sample (`'no-data'`) and why
        // "reopened" is unmeasured (`'no-reopen-link'`) as literals. Each rides a figure's `kind` or `why`, never a refusal;
        // admitted through the module's guard, derived from its map, never NOT_CODES.
        || isRequestMeasuresKebab(tok)
        // THE NEXT STEPS AND THE SPEND (Overlord W2, home requests A): `coord/nextStep.ts` and `coord/nextStepTap.ts` name the
        // steps, the none reasons and the tap's two refusal words as literals, and `coord/spend.ts` the Overlord's spend reasons.
        // A step or a reason rides an answer's `step` or `why`, a tap word its refusal, never a mail or run code. Admitted through
        // each module's guard, derived from L0's maps, never NOT_CODES.
        || isNextStepKebab(tok) || isSpendKebab(tok)
        // COMMENTS ON A DOCUMENT SECTION (spec 2026-11-30 §10, SC1): `coord/docCommentsPolicy.ts`, `docCommentsStore.ts` and
        // `docCommentsRoutes.ts` name comments' own refusal words as literals; each rides a route's `error` with its one
        // status. Admitted through L0's guard, derived from `DOC_COMMENT_REFUSALS`, never NOT_CODES.
        || isDocCommentWord(tok)
        // PAGES THAT REMEMBER (Docs interactive pages M1): `coord/pageMemoryPolicy.ts`, `pageMemoryStore.ts` and
        // `pageMemoryRoutes.ts` name page memory's refusal words and its `why` words as literals; each rides a route's
        // `error` with its one status, or a change's `why`. Admitted through L0's guard, derived from `PAGE_MEMORY_REFUSALS`
        // and `PAGE_MEMORY_WHY`, never NOT_CODES.
        || isPageMemoryWord(tok)
        // THE RESEARCH DECIDERS (Overlord W2r PR 2, C91 to C93): `coord/researchFetchTarget.ts`, `researchQuestion.ts` and
        // `researchRecord.ts` name their verdicts' reasons and the doors' one words as literals, for the research log. None is
        // a mail or run code. Admitted through L0's guard, derived from `shared/research.ts`'s declared lists, never NOT_CODES,
        // and only while no other coordination file quotes the word (review 4893 A3).
        || isResearchWordHere(tok, outsideResearch)
        // THE START LANE AND THE START CONSENT (auto-start PR 1, §3.2.1): `coord/overlordAutoStart.ts` names its verdict's own
        // kinds (`'not-ticked'`, `'mark-spent'`) and `coord/overlordConsent.ts` its door's act (`'try-again'`) as literals. Each
        // picks a step, never a `refused` or `reject.code`. Admitted through each module's guard, derived from its map, never
        // NOT_CODES.
        || isStartLaneKebab(tok) || isConsentDoorKebab(tok)
        // THE NAME POOL (delegated rulings PR 13): `coord/namePoolStore.ts` names its writer's ops, its refusals and the reasons
        // a batch records, and `coord/overlordNamePoolRoutes.ts` its doors' refusal words, as literals. An op picks a write, a
        // reason rides an ask's `why`, a refusal a route's `error`; none is a mail or run code. Admitted through L0's guard,
        // derived from `shared/namePool.ts`'s lists, and `NAME_POOL_REFUSALS`' keys, never NOT_CODES.
        || isNamePoolWord(tok) || Object.prototype.hasOwnProperty.call(NAME_POOL_REFUSALS, tok)
        // THE ASK LIST (collaboration spec 2026-12-01 §4.3, overlord wave 320): `coord/askClass.ts` names class and effect
        // refusal words (each a route's `error`, its status in `ASK_CLASS_REFUSALS`), the action verbs `SERVER_ITEM_CLASS` is
        // keyed by, and its `raiser-states`, as literals. Admitted through the module's guard, derived from its maps, never
        // NOT_CODES.
        || isAskClassKebab(tok)
        // THE TURN REPORT (collaboration spec 2026-12-01 §2, overlord wave 336): `coord/turnReport.ts` names the verdict's quiet
        // words and reads the hook's turn-end words as literals. A quiet word rides the verdict's `why`, never a mail or run
        // code. Admitted through the module's guard, derived from its map and L0's, never NOT_CODES.
        || isTurnReportKebab(tok)
        // THE RESEARCH MOVES (Overlord W2r PR 3): `coord/researchAsk.ts` names why a question's move is refused as literals. A
        // word rides the store's answer to its caller, never a `refused` or `reject.code`. Admitted through the module's guard,
        // derived from its map, never NOT_CODES.
        || isResearchMoveRefusal(tok)
        // THE RENEWAL REBIND (D-9495): `coord/incarnationRebindPolicy.ts` names its proof kinds, its refusals and why nothing
        // moved as literals. A word rides the decision to the continuity lane's log line or the tick's refusal `why`, never a
        // mail or run code. Admitted through the module's guard, derived from its lists, never NOT_CODES.
        || isIncarnationRebindWord(tok),
        `${tok} is not a declared MailRejectCode, RunRefuseCode, LifecycleGapReason, ClaimRefuseCode, SessionLifecycle, ReclaimRefuseCode, AskRefuseCode, RunRouteRefuseCode, SetAccountPoolsRefuseCode, UpdateStoreRefuseCode, child-reclaim word, stall-watch word, expiry word, stall-watch settings word, dead-coordinator word, temp-root collector word, delegation word, collector switch word, collector-switch route refusal, hibernation word, drift kind, notice mode, archive gate, stale-archive outcome, drift lane tag, stale-sibling claimant state, coord-blocked gate reason, question-sweep word, dead-dispatch word, automatic-roll word, item-move refusal, run stuck word, review-rounds refusal, run-close word, shadow-lane word, wake-gate word, claims-move word, answer-mark word, overlaps word, receipt drop word, decision-model word, remaining-work refusal, edge predicate, edge state, health word, edge kind, spend state, service class, Overlord door word, actor issuer, Overlord refusal, designation word, unforecastable reason, approval census word, untrusted-build reason, Overlord gate word, Overlord inbox word, Overlord history word, linking refusal, block-wake word, sequence stamp word, invariant monitor word, readiness word, sequence door word, board word, chat word, read-ledger word, request record word, follow-up word, act row word, code shortlist word, mail fetch word, request measures word, next-step word, spend word, doc comment word, name pool word, ask class word, turn report word, research move word or renewal rebind word`).toBe(true);
    }
  });
});

// Fix-round finding 4/6: the plan's headline "No guessing" decision — a
// worker addressing `toId: 'coordinator'` must resolve to the run's/program's
// real claimant, never the literal string — had zero test reaching it. Every
// case in the rejection table above that carried `toId: 'coordinator'`
// refused EARLIER, at a cheaper check; the three accept-direction tests all
// address a literal session id instead. `resolvedToId = toId` (skipping
// resolution entirely) and deleting the `resolvedToId === null` refusal both
// kept the whole suite green before these tests existed.
describe('resolving the \'coordinator\' role (fix-round finding 4/6)', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('resolves toId:\'coordinator\' to the NAMED RUN\'s own claim, never the literal string', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    seed(home, 'demo-coord-session');
    const w = await withMail(home); app = w.app;
    const opened = w.coord.openRun({ program: 'p1', title: 'P1', project: 'demo',
      wave: 1, waveOf: 1, claimedBy: 'demo-coord-session' }) as { id: number };
    const res = await send(app, { ...GOOD, runId: opened.id });   // GOOD.toId is already 'coordinator'
    expect(res.statusCode).toBe(202);
    const due = w.coord.dueDeliveries(Date.now(), 60_000);
    expect(due.length).toBe(1);
    // The mutant this kills: `const resolvedToId = toId;` would queue this
    // addressed to the literal string 'coordinator', which is not a session
    // id and can never be a tmux target — every worker->coordinator message
    // would be silently undeliverable.
    expect(due[0]!.toId).toBe('demo-coord-session');
    expect(due[0]!.envelope).toContain('to: demo-coord-session');
  });

  it('refuses unknown-recipient, recorded, when \'coordinator\' has no runId and no single active program to fall back on', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    // No program opened at all: soleActiveCoordinator() sees zero active
    // programs — absent, not ambiguous, but the same refusal either way.
    const res = await send(app, GOOD);   // toId: 'coordinator', no runId
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
    expect(w.coord.rejections().map((r) => r.code)).toContain('unknown-recipient');
    expect(w.coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
  });

  it('refuses unknown-recipient, recorded, when TWO active programs make \'coordinator\' ambiguous with no runId', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    seed(home, 'demo-coord-a'); seed(home, 'demo-coord-b');
    const w = await withMail(home); app = w.app;
    w.coord.openRun({ program: 'pA', title: 'A', project: 'demo', wave: 1, waveOf: 1, claimedBy: 'demo-coord-a' });
    w.coord.openRun({ program: 'pB', title: 'B', project: 'demo', wave: 1, waveOf: 1, claimedBy: 'demo-coord-b' });
    const res = await send(app, GOOD);   // toId: 'coordinator', no runId -> soleActiveCoordinator()
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
    expect(w.coord.dueDeliveries(Date.now(), 60_000)).toEqual([]);
  });
});

// Fix-round finding 5 / D-41: the envelope used to publish the MAIL id as the
// ack id, while the ack route resolves a DELIVERY id — two independent
// AUTOINCREMENT sequences that only happened to walk together while every
// mail resolved to exactly one delivery.
describe('the ack instruction names the DELIVERY id, not the mail id (fix-round finding 5)', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('desynchronises the two id sequences first, then proves the envelope names the delivery id', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    // Insert one mail row directly, bypassing the route, with NO delivery —
    // bumps `mail.id`'s own AUTOINCREMENT sequence without touching
    // `mail_deliveries.id`, so the two sequences are already apart before the
    // real send below. With only ONE mail ever sent the two ids are
    // numerically indistinguishable and a regression to the mail id would
    // pass unnoticed — this is why this test exists as its own case.
    w.coord.insertMail({ fromId: 'demo-quiet-mesa', fromUuid: UUID, toId: 'demo-coordinator',
      runId: null, kind: 'finding', subject: 'filler', body: 'filler', artifacts: [] });

    const res = await send(app, { ...GOOD, toId: 'demo-coordinator' });
    expect(res.statusCode).toBe(202);
    const mailId = (res.json() as { id: number }).id;
    const due = w.coord.dueDeliveries(Date.now(), 60_000);
    expect(due.length).toBe(1);
    const delivery = due[0]!;
    expect(mailId).not.toBe(delivery.id);                        // the desync really happened
    expect(ackIdFromEnvelope(delivery.envelope)).toBe(delivery.id);
    expect(ackIdFromEnvelope(delivery.envelope)).not.toBe(mailId);
  });
});

describe('POST /api/mail/:id/ack', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('acks once, and a second ack is not an error but is not a second ack either', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    // Read from the PUBLISHED ENVELOPE, not `dueDeliveries()[0].id` directly
    // (fix-round finding 5/6): the two happen to agree today, but a test
    // that reads `.id` is structurally incapable of noticing the day they
    // do not.
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    const first = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(first.statusCode).toBe(200);
    // Exact shape, not `toMatchObject`: `parked` is the POSITIVE marker the
    // route's own comment says is "present in both directions", so its
    // ABSENCE has to mean "this server does not know" — which only holds if
    // a fresh, landed ack is pinned to carry it. Under `toMatchObject` the
    // route could drop `parked`/`state` from this arm with zero reds, and a
    // client reading a successful ack would be back to the ambiguity D-1410
    // exists to remove.
    expect(first.json()).toEqual({ ok: true, already: false, parked: false, state: 'acked' });

    const second = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ ok: true, already: true });
  });

  it('a PARKED delivery is not a double ack — the third answer, so a worker does not act on an abandoned brief', async () => {
    // D-1410. `already: true` meant BOTH "somebody already
    // acked this" and "this brief was abandoned and your ack changed nothing".
    // Worker-skill clause 3 is "Ack before you act", so the second reading is
    // the one that costs a wave: the worker sees confirmation and starts work
    // on a brief the coordinator's lane has given up on.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    w.coord.rejectDelivery(deliveryId, 'undeliverable', MAIL_RUN_CLOSED_ERROR);
    // The fixture reached the state it claims: `rejectDelivery` returns void
    // and carries its own terminality guard, so a park that DECLINED would
    // leave this test asserting the third answer on a live row.
    expect(w.coord.delivery(deliveryId)?.state).toBe('rejected');

    const res = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, already: true, parked: true,
                                 state: 'rejected', lastError: MAIL_RUN_CLOSED_ERROR });
    // The row is untouched: an ack that did not land must not look like one
    // that did, in the body OR in the store.
    expect(w.coord.delivery(deliveryId)?.state).toBe('rejected');
  });

  it('a genuine double ack still says already, and says it is NOT parked', async () => {
    // The discriminator, in the other direction — without this the assertion
    // above is satisfied by a server that reports `parked: true` for
    // everything.
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    const second = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ ok: true, already: true, parked: false, state: 'acked' });
  });

  it('applies the SAME token and attribution gate as the ingress', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    const wrongToken = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID }, 'wrong');
    expect(wrongToken.statusCode).toBe(401);
    expect(wrongToken.json()).toMatchObject({ ok: false, error: 'unauthenticated' });

    // Fix-round finding 3/5: no legacy tolerance on the ack route either —
    // see the matching ingress test above for the full rationale.
    const noToken = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID }, null);
    expect(noToken.statusCode).toBe(401);
    expect(noToken.json()).toMatchObject({ ok: false, error: 'unauthenticated' });

    const staleUuid = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: 'b'.repeat(36) });
    expect(staleUuid.statusCode).toBe(403);
    expect(staleUuid.json()).toMatchObject({ ok: false, error: 'stale-uuid' });

    const unknownSender = await ack(app, deliveryId, { fromId: 'nobody-here', fromUuid: UUID });
    expect(unknownSender.statusCode).toBe(403);
    expect(unknownSender.json()).toMatchObject({ ok: false, error: 'unknown-sender' });
  });

  it('preserves bad-kind and bad delivery id for a non-canonical id', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    const res = await ack(app, `${deliveryId}.0`, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-kind', detail: 'bad delivery id' });
    expect(w.coord.delivery(deliveryId)?.state).toBe('queued');
  });

  it('refuses to let one session ack another session\'s delivery', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);

    const res = await ack(app, deliveryId, { fromId: 'demo-quiet-mesa', fromUuid: UUID });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'unknown-recipient' });
    // The delivery itself is untouched — still queued, not acked.
    expect(w.coord.delivery(deliveryId)?.state).toBe('queued');
  });

  // Fix-round finding 1 / D-37: same transient-vs-terminal split as the
  // ingress route's checks 5/6 — a directory listing that cannot be read is
  // not proof the acking session does not exist.
  it('refuses registry-unmeasurable, not unknown-sender, when the registry directory cannot be listed', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home);
    await send(w.app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);
    await w.app.close();
    // Same underlying store, a second Fastify instance whose `io` cannot
    // list the registry — the delivery already exists from the healthy send
    // above, so only the ACK's own registry read is under test.
    app = await buildServer({ ...testDeps(home), mailToken: TOKEN, coord: w.coord, io: unlistableIO });
    const res = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ ok: false, error: 'registry-unmeasurable' });
  });

  // Fix-round finding 3 / D-39: an unconfigured server token fails shut on
  // the ack route too, not just the ingress.
  it('refuses unauthenticated when no box token is configured on the server', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home);
    await send(w.app, { ...GOOD, toId: 'demo-coordinator' });
    const deliveryId = ackIdFromEnvelope(w.coord.dueDeliveries(Date.now(), 60_000)[0]!.envelope);
    await w.app.close();
    app = await buildServer({ ...testDeps(home), coord: w.coord });   // NOTE: no `mailToken` key at all
    const res = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID }, null);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
  });
});

// GET /api/mail/:id — the body channel the reference nudge (robust-mail-
// delivery spec §1.2) points at. Serves the STORED envelope verbatim; never
// calls renderEnvelope again (spec:176-177's "verbatim, never re-rendered"
// extends to every reader, not only the delivery lane).
const getEnvelope = (app: FastifyInstance, id: number | string, token: string | null = TOKEN) =>
  app.inject({ method: 'GET', url: `/api/mail/${id}`,
    headers: token === null ? {} : { 'x-ccrc-mail-token': token } });

describe('GET /api/mail/:id', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('returns the stored envelope verbatim for a known delivery', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const delivery = w.coord.dueDeliveries(Date.now(), 60_000)[0]!;

    const res = await getEnvelope(app, delivery.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true, id: delivery.id, toId: 'demo-coordinator', state: 'queued', envelope: delivery.envelope,
    });
    // Not a re-render — the exact bytes `dueDeliveries` already has, which
    // are themselves rendered exactly once at queue time.
    expect(res.json()).toMatchObject({ envelope: expect.stringContaining('the body') });
  });

  it('404s an unknown delivery id', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa');
    const w = await withMail(home); app = w.app;
    const res = await getEnvelope(app, 999999);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'not-found' });
  });

  it.each(['not-a-number', '1.0', '01', String(Number.MAX_SAFE_INTEGER + 1)])(
    '400s the non-canonical id %s', async (id) => {
      const home = mkTmp('ccrc-mail-');
      const w = await withMail(home); app = w.app;
      const res = await getEnvelope(app, id);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    },
  );

  it('401s without the box token — the same gate as GET /api/mail?to=, a read with no attribution to check', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const delivery = w.coord.dueDeliveries(Date.now(), 60_000)[0]!;

    const noToken = await getEnvelope(app, delivery.id, null);
    expect(noToken.statusCode).toBe(401);
    expect(noToken.json()).toMatchObject({ ok: false, error: 'unauthenticated' });

    const wrongToken = await getEnvelope(app, delivery.id, 'wrong');
    expect(wrongToken.statusCode).toBe(401);
    expect(wrongToken.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
  });

  it('is a distinct route from POST /api/mail/:id/ack — no router ordering hazard', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    await send(app, { ...GOOD, toId: 'demo-coordinator' });
    const delivery = w.coord.dueDeliveries(Date.now(), 60_000)[0]!;

    const before = await getEnvelope(app, delivery.id);
    expect(before.json()).toMatchObject({ state: 'queued' });

    const ackRes = await ack(app, delivery.id, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(ackRes.statusCode).toBe(200);

    const after = await getEnvelope(app, delivery.id);
    expect(after.statusCode).toBe(200);
    expect(after.json()).toMatchObject({ state: 'acked' });
  });

  // Hard case (e): the worker can still ack from the nudge — the full
  // read+ack protocol the nudge itself names (envelope.ts's own
  // `renderMailNudge`): list outstanding mail, fetch the body of each by
  // DELIVERY id, then ack it. Chained end to end here at the route level.
  //
  // The two id sequences are desynchronised FIRST (same technique as "the ack
  // instruction names the DELIVERY id" describe block above) — with only one
  // mail ever sent, `mail.id` and `mail_deliveries.id` are numerically
  // indistinguishable and a regression back to the listing's bare `id` field
  // would pass unnoticed (exactly the masking the blocking review finding
  // named: this test used to read `mail[0]!.id` and call it `deliveryId`).
  it('supports the full nudge-driven protocol: list -> fetch body -> ack, using the listing\'s deliveryId (blocking finding, re-opened D-41)', async () => {
    const home = mkTmp('ccrc-mail-');
    seed(home, 'demo-quiet-mesa'); seed(home, 'demo-coordinator');
    const w = await withMail(home); app = w.app;
    // Desync the sequences before the real send: one filler mail row with NO
    // delivery bumps `mail.id`'s own AUTOINCREMENT without touching
    // `mail_deliveries.id`.
    w.coord.insertMail({ fromId: 'demo-quiet-mesa', fromUuid: UUID, toId: 'demo-coordinator',
      runId: null, kind: 'finding', subject: 'filler', body: 'filler', artifacts: [] });
    await send(app, { ...GOOD, toId: 'demo-coordinator' });

    // 1: list — what the nudge's own `GET /api/mail?to=` step returns.
    const listRes = await app.inject({ method: 'GET', url: '/api/mail?to=demo-coordinator',
      headers: { 'x-ccrc-mail-token': TOKEN } });
    expect(listRes.statusCode).toBe(200);
    const { mail } = listRes.json() as { mail: { id: number; deliveryId: number }[] };
    expect(mail.length).toBe(1);
    // The desync really happened: the mail id and delivery id disagree, so a
    // protocol that used `mail[0]!.id` would now point at the wrong row (or
    // 404).
    expect(mail[0]!.deliveryId).not.toBe(mail[0]!.id);
    const deliveryId = mail[0]!.deliveryId;

    // 2: fetch body — the nudge's `GET /api/mail/<deliveryId>` step.
    const bodyRes = await getEnvelope(app, deliveryId);
    expect(bodyRes.statusCode).toBe(200);
    const { envelope } = bodyRes.json() as { envelope: string };
    expect(envelope).toContain('the body');

    // 3: ack — the nudge's `POST /api/mail/<deliveryId>/ack` step.
    const ackRes = await ack(app, deliveryId, { fromId: 'demo-coordinator', fromUuid: UUID });
    expect(ackRes.statusCode).toBe(200);
    expect(ackRes.json()).toMatchObject({ ok: true, already: false });
    expect(w.coord.delivery(deliveryId)?.state).toBe('acked');
  });
});
