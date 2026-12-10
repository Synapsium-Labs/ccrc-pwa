/**
 * The work state's doors (collaboration section 3; plan `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`,
 * Task 4): `POST` and `GET /api/sessions/:id/work-state`. Ring L4, context C3 (continuity): the door MEASURES (the caller's
 * identity, its registry incarnation, its binding, the stored entries, the Shadow lanes row) and ACTS (stores an entry,
 * answers a view); every decision is an L1 function (`workStateVerdict`, `workStateOf`, `workStatePrintable`,
 * `renderWorkState`, `laneArmRowViewOf`). It declares its own dependencies (`WorkStateRouteDeps`), so `ContinuityRouteDeps`
 * is not touched; `server.ts` passes what it already builds.
 *
 * `POST` is a box-token lane (an `auth/gate.ts` EXEMPT entry): the token in its own `onRequest`, then the path's session is
 * the caller (`not-owner`), then attribution of `byUuid`, then the stamp, the binding and the stored entries, the verdict,
 * the masker and the one writer. Everything after the awaits is synchronous, as the note door's is.
 *
 * `GET` is EXEMPT-BUT-AUTHENTICATED (the goals read's pattern): a signed-in console session reads any session's view; the
 * token arm reads the path's own session only (`not-owner`, then attribution), and is the only arm `form=hook` serves. While
 * sign-in is dark a request naming no `byId` is the console's, open, as every console read is; one naming `byId` takes the
 * token arm with all its checks.
 */
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SHAPE_ONLY_MASKER, type SecretMasker } from '../accounts/mask.js';
import type { GateDecision } from '../auth/gate.js';
import type { AttributionRead } from '../coord/openRun.js';
import type { CoordStore } from '../coord/store.js';
import { MAIL_TOKEN_HEADER, TOKEN_DETAIL, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import { laneArmRowViewOf, type LaneArmRead } from '../coord/laneArm.js';
import { incarnationOfMark } from '../coord/runWire.js';
import { refuseRoute } from '../refuse.js';
import { designationFactFrom, designationFactOf } from '../roleOf.js';
import { WORK_STATE_LANE, type LaneArmLane } from '../../../shared/lane-arm.js';
import {
  WORK_STATE_HOOK_MAX_BYTES, WORK_STATE_HOOK_PART, type WorkState, type WorkStateHookAnswer, type WorkStatePhase, type WorkStateView,
} from '../../../shared/work-state.js';
import type { ChildMark } from '../../../shared/api.js';
import { CARD_REGISTRY_UNREAD } from './card.js';
import { shadowSizeLogger, sizeWords } from './shadowSizeLog.js';
import {
  renderWorkState, workStateHookCarded, workStateOf, workStatePrintable, workStateVerdict, type WorkStateFacts, type WorkStateRun,
} from './workState.js';
import { appendWorkStateEntry, workStateEntriesOf } from './workStateStore.js';

/** The reads this door asks of the coordination store: the binding's, a run's, a session's live notes, the designation. */
export type WorkStateCoord = Pick<CoordStore, 'bindingsOf' | 'run' | 'liveNotes' | 'designationRead'>;

export interface WorkStateRouteDeps {
  /** The coordination store, or undefined on a server without one (a test, a script): the doors answer `unavailable`. */
  coord: WorkStateCoord | undefined;
  /** `coord.db`, the table's database: the one writer and the one reader take it. */
  db: DatabaseSync | undefined;
  /** The box token, read at request time as every lane reads it. */
  mailToken: () => string | BoxTokenHolder | null;
  /** Whether the sign-in gate is armed (`cfg.authEnabled`). */
  authEnabled: boolean;
  /** The console's session layer: a live session is the console arm. */
  sessionAuth: (req: FastifyRequest) => GateDecision;
  /** The sender check on a query's or a body's `byUuid` (`attributionVerdict` with `byUuid`): the reader's variant (N4). */
  attributeReader: (id: string, uuid: string) => Promise<AttributionRead>;
  /** The session's incarnation stamp: two agreeing reads of `$REG/<id>.generation`. Absent or unmeasured holds no key. */
  setterStamp: (id: string) => Promise<{ kind: 'measured'; incarnation: string } | { kind: 'unmeasured'; reason: string }>;
  /** The registry's child mark, or that the registry could not say. */
  cardRegistry: { childMark(id: string): Promise<ChildMark | typeof CARD_REGISTRY_UNREAD> };
  /** The egress masker: every text a session writes is masked before it is stored. Absent, the shapes. */
  masker?: SecretMasker;
  /** The Shadow lanes row's raw setting (`CoordStore.laneArmSetting`); `laneArmRowViewOf` decides whether it is live. */
  laneArmSetting: (lane: LaneArmLane) => LaneArmRead;
  now: () => number;
}

/** The identity pair's grammar: the continuity doors' (`SESSION_ID_RE`'s). */
const IDENTITY_RE = /^[A-Za-z0-9_-]{1,128}$/;
const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/** The session's binding as the key and the verdict see it: the open run, the newest bound run when it is terminal and none
 *  is open (`closed`), or none (a coordinator, the Overlord, a plain session). */
type Binding = { kind: 'open'; id: number } | { kind: 'closed'; id: number } | { kind: 'none' };
const keyRunOf = (b: Binding): number | null => (b.kind === 'none' ? null : b.id);

type Unmeasured = { ok: false; detail: string };
const unmeasured = (detail: string): Unmeasured => ({ ok: false, detail });

/** The registry's two reads, awaited once: the stamp and the child mark. `incarnation` is null when the row has no stamp at
 *  all (the generation file measured absent): such a row holds no key, so nothing was ever stored for it, and the read says so
 *  with the empty view while the write refuses (review 5181 F1). A stamp that could not be read, or that changed between its
 *  two reads, is `unmeasured`: the two are never folded together. */
async function measureIdentity(deps: WorkStateRouteDeps, id: string): Promise<{ ok: true; incarnation: string | null; mark: ChildMark } | Unmeasured> {
  let stamp: Awaited<ReturnType<WorkStateRouteDeps['setterStamp']>>;
  try { stamp = await deps.setterStamp(id); } catch { stamp = { kind: 'unmeasured', reason: 'unreadable' }; }
  if (stamp.kind !== 'measured' && stamp.reason !== 'absent') return unmeasured('the session\'s incarnation stamp could not be read');
  let mark: ChildMark | typeof CARD_REGISTRY_UNREAD;
  try { mark = await deps.cardRegistry.childMark(id); } catch { mark = CARD_REGISTRY_UNREAD; }
  if (mark === CARD_REGISTRY_UNREAD) return unmeasured('the registry could not say whether the session is a child');
  return { ok: true, incarnation: stamp.kind === 'measured' ? stamp.incarnation : null, mark };
}

/** The session's binding: the card's own read (`bindingsOf(id).card(incarnation)`), synchronous. */
function bindingOf(coord: WorkStateCoord, id: string, mark: ChildMark): { ok: true; binding: Binding } | Unmeasured {
  try {
    const r = coord.bindingsOf(id).card(incarnationOfMark(coord, id, mark));
    if (!r.ok) return unmeasured(`the session's runs could not be read: ${r.detail}`);
    if (r.openRun !== null) return { ok: true, binding: { kind: 'open', id: r.openRun.id } };
    if (r.run !== null) return { ok: true, binding: { kind: 'closed', id: r.run.id } };
    return { ok: true, binding: { kind: 'none' } };
  } catch {
    return unmeasured("the session's runs could not be read");
  }
}

/** A run's programme and wave, the facts the text and the view print. */
function runFacts(coord: WorkStateCoord, runId: number): { ok: true; facts: NonNullable<WorkStateFacts> } | Unmeasured {
  try {
    const r = coord.run(runId);
    if (!r.ok || r.run === null) return unmeasured(`run ${runId} could not be read`);
    return { ok: true, facts: { program: r.run.program, wave: r.run.wave } };
  } catch {
    return unmeasured(`run ${runId} could not be read`);
  }
}

/** This session's place in the Overlord's designation, as the card's role read takes it (`designationFactOf`): none, pending,
 *  live, or unmeasured when the designation could not be read. */
function designationOf(coord: WorkStateCoord, id: string): 'none' | 'pending' | 'live' | 'unmeasured' {
  try {
    const f = designationFactFrom(coord.designationRead());
    return f === 'unmeasured' ? 'unmeasured' : designationFactOf(id, f);
  } catch {
    return 'unmeasured';
  }
}

/** The caller's newest live `thread` note keyed to its OPEN run: a note, none, or unmeasured. */
function threadOf(coord: WorkStateCoord, id: string, binding: Binding): WorkStateView['thread'] {
  if (binding.kind !== 'open') return { kind: 'none' };
  try {
    const live = coord.liveNotes(id);
    if (!live.ok) return { kind: 'unmeasured' };
    const n = live.notes.find((x) => x.kind === 'thread' && x.key.kind === 'run' && x.key.id === binding.id);
    return n === undefined ? { kind: 'none' } : { kind: 'note', next: n.next, waitsOn: n.waitsOn };
  } catch {
    return { kind: 'unmeasured' };
  }
}

export function registerWorkStateRoutes(app: FastifyInstance, deps: WorkStateRouteDeps): void {
  const shadowLog = shadowSizeLogger('work-state');
  const masker = (): SecretMasker => deps.masker ?? SHAPE_ONLY_MASKER;

  /**
   * `POST /api/sessions/:id/work-state { byId, byUuid, goal?, phase?, reason?, tried?, artifacts? }`: append one entry to the
   * caller's own state, keyed by its session, incarnation and run. `202 { ok, id }`. Refusals: `unauthenticated` 401,
   * `not-owner` 403, `bad-request` 400, attribution's own words, `unmeasured` 502 (no stamp, an unreadable mark, binding or
   * entries), the verdict's (`bad-request`, `bad-phase`, `too-large`, `phase-needs-reason`, `run-closed`), `write-failed`.
   */
  app.post('/api/sessions/:id/work-state', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/work-state');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
    if (body['byId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'byId must be the session the path names: a session keeps its own work state' });
    const uuid = body['byUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const attributed = await deps.attributeReader(id, uuid);
    if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });
    const coord = deps.coord;
    const db = deps.db;
    if (coord === undefined || db === undefined) return refuseRoute(reply, 'unavailable');
    const who = await measureIdentity(deps, id);
    if (!who.ok) return refuseRoute(reply, 'unmeasured', { detail: who.detail });
    const incarnation = who.incarnation;
    if (incarnation === null) return refuseRoute(reply, 'unmeasured', { detail: 'the session has no incarnation stamp, so it holds no work state key' });

    // From here to the write nothing awaits, so no other request runs between a measure and its write.
    const bound = bindingOf(coord, id, who.mark);
    if (!bound.ok) return refuseRoute(reply, 'unmeasured', { detail: bound.detail });
    const read = workStateEntriesOf(db, id, incarnation, keyRunOf(bound.binding));
    if (!read.ok) return refuseRoute(reply, 'unmeasured', { detail: read.detail });
    const current = workStateOf(read.entries, read.unreadable);
    const { byId: _byId, byUuid: _byUuid, ...write } = body;
    const verdict = workStateVerdict(write, current, bound.binding);
    if (!verdict.ok) return refuseRoute(reply, verdict.refusal, { detail: verdict.detail });
    const m = masker();
    const e = verdict.entry;
    const stored = appendWorkStateEntry(db, {
      sessionId: id, incarnation, runId: keyRunOf(bound.binding), at: deps.now(),
      goal: e.goal === null ? null : m.maskText(e.goal),
      phase: e.phase === null ? null : (e.phase as WorkStatePhase),
      reason: e.reason === null ? null : m.maskText(e.reason),
      tried: e.tried === null ? null : e.tried.map((t) => ({ what: m.maskText(t.what), why: m.maskText(t.why) })),
      artifacts: e.artifacts === null ? null : e.artifacts.map((a) => ({ label: m.maskText(a.label), ref: m.maskText(a.ref) })),
    });
    if (!stored.ok) {
      console.warn(`ccrc-server: work-state: ${stored.detail}`);
      return refuseRoute(reply, 'write-failed', { detail: 'work_state_entries could not be written' });
    }
    return reply.code(202).send({ ok: true, id: stored.id });
  });

  /** Which arm a GET is: the console's (a signed-in session; while sign-in is dark, a request naming no `byId`) or the token's. */
  const consoleArm = (req: FastifyRequest): boolean => {
    if (deps.authEnabled) return deps.sessionAuth(req).reason === 'session';
    const q = (typeof req.query === 'object' && req.query !== null ? req.query : {}) as Record<string, unknown>;
    return q['byId'] === undefined;
  };

  /**
   * `GET /api/sessions/:id/work-state[?byId&byUuid][&form=hook]`: the session's view (`{ ok, ...WorkStateView }`). The
   * console arm reads any session; the token arm only the path's own. `form=hook` (token arm only) answers the slot: `dark`
   * while the Shadow lanes row `work-state` is not live (the size is logged once per distinct text), `empty` when live and
   * nothing is to be printed, else `text`. A closed run's read keys the newest bound run, with `printable` false.
   */
  app.get('/api/sessions/:id/work-state', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      if (consoleArm(req)) return undefined;
      if (checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/sessions/:id/work-state') === 'ok') return undefined;
      return refuseRoute(reply, 'unauthenticated', {
        ...(deps.authEnabled ? { verdict: deps.sessionAuth(req).verdict } : {}),
        detail: deps.authEnabled ? `this read takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})` : `this read takes the box token (${MAIL_TOKEN_HEADER}) when it names byId`,
      });
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = (typeof req.query === 'object' && req.query !== null ? req.query : {}) as Record<string, unknown>;
    const form = q['form'];
    if (form !== undefined && form !== 'hook') return refuseRoute(reply, 'bad-request', { detail: 'form is hook, or absent for the view' });
    const hook = form === 'hook';
    const console_ = consoleArm(req);
    if (console_ && hook) return refuseRoute(reply, 'bad-request', { detail: 'form=hook is the token arm\'s: the hook names byId and byUuid' });
    if (!console_) {
      if (q['byId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'byId must be the session the path names: the token arm reads the caller\'s own state' });
      const uuid = q['byUuid'];
      if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
      const attributed = await deps.attributeReader(id, uuid);
      if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });
    } else if (!IDENTITY_RE.test(id)) return refuseRoute(reply, 'bad-request', { detail: 'the session id' });
    const coord = deps.coord;
    const db = deps.db;
    if (coord === undefined || db === undefined) return refuseRoute(reply, 'unavailable');
    const who = await measureIdentity(deps, id);
    if (!who.ok) return refuseRoute(reply, 'unmeasured', { detail: who.detail });

    const bound = bindingOf(coord, id, who.mark);
    if (!bound.ok) return refuseRoute(reply, 'unmeasured', { detail: bound.detail });
    const binding = bound.binding;
    // A row with no stamp holds no key: nothing is read, and its state is the empty fold (review 5181 F1).
    const read = who.incarnation === null ? { ok: true as const, entries: [], unreadable: 0 }
      : workStateEntriesOf(db, id, who.incarnation, keyRunOf(binding));
    if (!read.ok) return refuseRoute(reply, 'unmeasured', { detail: read.detail });
    const state: WorkState = workStateOf(read.entries, read.unreadable);
    let facts: WorkStateFacts = null;
    if (binding.kind !== 'none') {
      const f = runFacts(coord, binding.id);
      if (!f.ok) return refuseRoute(reply, 'unmeasured', { detail: f.detail });
      facts = f.facts;
    }
    const run: WorkStateRun = binding;
    const thread = threadOf(coord, id, binding);
    const printable = workStatePrintable(state, run);

    if (hook) {
      const liveRow = laneArmRowViewOf(WORK_STATE_LANE, deps.laneArmSetting(WORK_STATE_LANE)).live;
      // The Overlord's card carries its state (review 5147 F3), so its slot prints nothing, live or shadow.
      const carded = printable && workStateHookCarded(designationOf(coord, id));
      if (!liveRow) {
        // The shadow record: the door renders what it would serve and logs the size, once per distinct text. It prints nothing.
        if (printable && !carded) {
          const text = renderWorkState(state, facts, thread, WORK_STATE_HOOK_MAX_BYTES);
          shadowLog(id, sha256(text), `the work state for ${id} is ${sizeWords(text)} (text ${sha256(text).slice(0, 12)}); not served`);
        }
        const dark: WorkStateHookAnswer = { ok: true, part: WORK_STATE_HOOK_PART, dark: true };
        return reply.code(200).send(dark);
      }
      const answer: WorkStateHookAnswer = !printable ? { ok: true, part: WORK_STATE_HOOK_PART, empty: true }
        : carded ? { ok: true, part: WORK_STATE_HOOK_PART, carded: true }
        : { ok: true, part: WORK_STATE_HOOK_PART, text: renderWorkState(state, facts, thread, WORK_STATE_HOOK_MAX_BYTES) };
      return reply.code(200).send(answer);
    }
    const view: WorkStateView = {
      sessionId: id,
      run: facts === null || binding.kind === 'none' ? null : { id: binding.id, program: facts.program, wave: facts.wave, closed: binding.kind === 'closed' },
      state, thread, printable,
    };
    return reply.code(200).send({ ok: true, ...view });
  });
}
