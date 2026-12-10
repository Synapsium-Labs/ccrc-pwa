// The store is where a run's authority lives. Three things are worth a test
// each: a transition the machine does not allow is REFUSED (not silently
// applied), every transition that IS allowed writes who caused it, and the caps
// are counts of rows rather than a second copy of a number.
//
// Plus the reconstruction drill spec:82-85 requires: a program is rebuildable
// from the ledger + the registry + .prhistory after the database is LOST.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsedFile, sqlStatementsInFile, symbolOf } from './scan/symbols.js';
import { programMembers } from './scan/programView.js';
import { openCoordDb, tx } from '../src/coord/db.js';
import { CoordStore, MAIL_RECLAIM_CANCELLED_ERROR, MAIL_REPLAY_CEILING_ERROR,
         MAIL_RUN_CLOSED_ERROR, toRunSummary } from '../src/coord/store.js';
import { renderEnvelope } from '../src/coord/envelope.js';
import { childBirthOf } from '../src/coord/childSpent.js';
import {
  HOLD_REASON_MAX_CHARS,
  holdReason,
  releaseIsSafe,
} from '../src/coord/rundefs.js';
import {
  PROGRAM_KICKOFF_SUBJECT,
  PROGRAM_SLUG_MAX_CHARS,
  RUN_HOLD_NUMBER_MAX,
  RUN_ID_MAX_DECIMAL,
} from '../../shared/api.js';
import { mkTmp } from './tmpHelpers.js';
import { redactCommand } from '../src/coord/redact.js';
import { okRun, okRuns, okSiblings, parentOfSession } from './coordReadHelpers.js';
import { claimantsOfSession, coordinatorOfRun } from '../src/coord/bindingReads.js';
import type { DatabaseSync } from 'node:sqlite';
import {
  DelegationModelError, delegationActivityCodec, delegationAttemptCodec, delegationEventCodec, delegationIntentKey, delegationLeaseCodec, delegationLineageCodec,
  delegationSessionCodec, delegationSha256Hex, deriveDelegationActivityId, emptyDelegationCheckpoint,
  encodeDelegationNaturalKey, formatDelegationInstant, projectionViewOfDelegationCheckpoint,
  type DelegationActivityRow, type DelegationAttemptRow, type DelegationCheckpointV1, type DelegationEventRow,
  type DelegationLeaseRow, type DelegationLineageRow,
} from '../src/coord/delegation-model.js';

const store = (): CoordStore =>
  new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));

const openRun = (s: CoordStore, over: Partial<Parameters<CoordStore['openRun']>[0]> = {}) =>
  s.openRun({ program: 'build4', title: 'Transcript surface', programmeTitle: 'Transcript surface', project: 'ccrc-pwa',
              wave: 1, waveOf: 5, claimedBy: 'ccrc-pwa-coordinator', ...over });

describe('CoordStore: runs', () => {
  it('opens a run in `planned`, minting the program row once', () => {
    const s = store();
    // `openRun` returns `OpenRunResult`, a union with the refusal arm — narrow
    // before reading `.state`/`.program`, the same pattern every later
    // assertion in this file uses for its own `{ id: number }` cast. The
    // plan's own draft accessed these fields unnarrowed; `test/typecheck-
    // tests.test.ts` (a stricter, tests-inclusive tsc project the top-level
    // `tsc --noEmit` run does not cover) is what caught it.
    const a = openRun(s) as { id: number; program: string; state: string };
    expect(a.state).toBe('planned');
    const b = openRun(s, { wave: 2 }) as { id: number; program: string; state: string };
    expect(b.program).toBe('build4');
    expect(s.programs().length).toBe(1);          // second open reuses the slug
  });

  it('openRun stamps the coordinator project it is given, and it round-trips', () => {
    const s = store();
    const opened = openRun(s, { coordProject: 'project-n' }) as { id: number };
    expect('id' in opened).toBe(true);
    const row = okRuns(s.runs({ includeClosed: true })).find((r) => r.id === opened.id);
    expect(row).toBeDefined();
    expect(row!.coordProject).toBe('project-n');
  });

  it('openRun leaves the stamp null when none is given — absence permits', () => {
    const s = store();
    const opened = openRun(s) as { id: number };
    expect('id' in opened).toBe(true);
    const row = okRuns(s.runs({ includeClosed: true })).find((r) => r.id === opened.id);
    expect(row!.coordProject).toBeNull();
  });

  // Task 3 fix round 2 (Important 2): `coordPlacementStamps` shipped with no
  // store-level test at all.
  describe('CoordStore.coordPlacementStamps', () => {
    it('returns a stamp only for runs whose coordProject is set, id/sessionId/claimedBy carried verbatim', () => {
      const s = store();
      const stamped = openRun(s, { coordProject: 'project-n' }) as { id: number };
      s.bindSession(stamped.id, 'demo-worker');
      openRun(s, { wave: 2 }); // unstamped — must not appear at all
      expect(s.coordPlacementStamps()).toEqual({
        ok: true,
        stamps: [{ id: stamped.id, sessionId: 'demo-worker', claimedBy: 'ccrc-pwa-coordinator', coordProject: 'project-n' }],
      });
    });

    // The whole reason this read includes closed runs at all
    // (`fleet.ts`'s `readCoordPlacements`, and `fleet.test.ts`'s own
    // end-to-end "CLOSED run stamp still places the session" pin) — this is
    // the SAME fact, pinned one seam closer to the SQL that actually decides
    // it, so a change to this method's own WHERE clause reds HERE first.
    it("a CLOSED run's stamp remains visible — the wave-boundary guarantee, pinned at the store seam", () => {
      const s = store();
      const stamped = openRun(s, { coordProject: 'project-n' }) as { id: number };
      s.bindSession(stamped.id, 'demo-worker');
      expect(s.advance(stamped.id, 'failed', 'test-close').ok).toBe(true);
      expect(s.coordPlacementStamps()).toEqual({
        ok: true,
        stamps: [{ id: stamped.id, sessionId: 'demo-worker', claimedBy: 'ccrc-pwa-coordinator', coordProject: 'project-n' }],
      });
    });
  });

  // Delegation broker wave 4 (PR1 Task 1.3): the delegation frame's R9 read. Through the real SQL, no spy.
  describe('CoordStore.delegationRunStamps', () => {
    const ids = (s: CoordStore, limit: number): number[] => {
      const read = s.delegationRunStamps(limit);
      if (!read.ok) throw new Error(read.detail);
      return read.runs.map((r) => r.id);
    };

    it('W4-ST1: a stored run whose openedAt or closedAt is not a positive safe integer refuses the whole read, run-unreadable', () => {
      for (const column of ['openedAt', 'closedAt'] as const) {
        const s = store();
        const run = openRun(s) as { id: number };
        expect(s.advance(run.id, 'failed', 'test-close').ok).toBe(true);
        expect(s.delegationRunStamps(10).ok, `${column}: readable before the write`).toBe(true);
        s.db.exec('PRAGMA ignore_check_constraints = ON');
        s.db.prepare(`UPDATE runs SET ${column} = 0 WHERE id = ?`).run(run.id);
        s.db.exec('PRAGMA ignore_check_constraints = OFF');
        expect(s.delegationRunStamps(10), column).toEqual({ ok: false, kind: 'run-unreadable', detail: `${column} is not a positive safe integer` });
      }
    });

    it('W4-ST2: every open run, plus exactly the newest closedLimit closed ones, and nothing else', () => {
      const s = store();
      const made = [1, 2, 3, 4, 5].map((wave) => (openRun(s, { wave }) as { id: number }).id);
      for (const i of [0, 1, 3]) expect(s.advance(made[i]!, 'failed', 'test-close').ok).toBe(true);
      // closed: made[0], made[1], made[3]; open: made[2], made[4]. The newest two closed are made[3] and made[1].
      expect(ids(s, 2)).toEqual([made[1], made[2], made[3], made[4]]);
      expect(ids(s, 500)).toEqual(made);
      const read = s.delegationRunStamps(500);
      expect(read.ok && read.runs.find((r) => r.id === made[0])).toMatchObject({ sessionId: null, claimedBy: 'ccrc-pwa-coordinator' });
      expect(read.ok && read.runs.find((r) => r.id === made[0])!.closedAt).not.toBeNull();
      expect(read.ok && read.runs.find((r) => r.id === made[2])!.closedAt).toBeNull();
    });
  });

  it('refuses a second coordinator rather than arbitrating', () => {
    // spec:291-292 — one coordinator per program; `claimedBy` exists so a
    // second one REFUSES.
    const s = store();
    openRun(s);
    expect(openRun(s, { wave: 2, claimedBy: 'ccrc-pwa-other' }))
      .toMatchObject({ refused: 'claimed-by-another' });
  });

  it('validates a fresh hold with SQLite\'s exact id and rolls both inserts back on overflow', () => {
    const s = store();
    const wave = 22;
    const waveOf = 333;
    const overhead = holdReason('', wave, waveOf, 1).length;
    const program = 'x'.repeat(HOLD_REASON_MAX_CHARS + 1 - overhead);

    const refused = openRun(s, { program, title: program, wave, waveOf });
    expect(refused).toEqual({
      ok: false,
      kind: 'hold-oversize',
      limit: HOLD_REASON_MAX_CHARS,
      detail:
        `hold reason ${HOLD_REASON_MAX_CHARS + 1} characters exceeds the ` +
        `${HOLD_REASON_MAX_CHARS} character session-card cap`,
    });
    expect(s.programs()).toEqual([]);
    expect(okRuns(s.runs({ includeClosed: true }))).toEqual([]);

    // A rolled-back AUTOINCREMENT insert does not consume its id. This pins the
    // sentinel path rather than accepting a refusal that committed then cleaned.
    const next = openRun(s, { program: 'after-refusal', title: 'After refusal' });
    expect(next).toMatchObject({ id: 1, holdReason: 'program:after-refusal wave:1/5 run:1' });
  });

  it('measures the actual multi-digit generated id at the fresh-insert boundary', () => {
    const s = store();
    for (let wave = 1; wave <= 9; wave++) {
      // Programme lifecycle W1 (R11): one coordinator per programme, so each decoy has its own claimant.
      const decoy = openRun(s, { program: `decoy-${wave}`, title: 'Decoy', wave, claimedBy: `ccrc-pwa-decoy-${wave}` });
      expect(decoy).toMatchObject({ id: wave });
    }
    const wave = 22;
    const waveOf = 333;
    const overhead = holdReason('', wave, waveOf, 10).length;
    const exact = 'x'.repeat(HOLD_REASON_MAX_CHARS - overhead);
    const accepted = openRun(s, { program: exact, title: exact, wave, waveOf });
    expect(accepted).toMatchObject({
      id: 10,
      holdReason: holdReason(exact, wave, waveOf, 10),
    });
  });

  it('revalidates an idempotent planned row with its reused exact id', () => {
    const s = store();
    const wave = 22;
    const waveOf = 333;
    const overhead = holdReason('', wave, waveOf, 1).length;
    const program = 'x'.repeat(HOLD_REASON_MAX_CHARS + 1 - overhead);
    const now = Date.now();
    s.db.prepare(
      'INSERT INTO programs (slug, title, createdAt, state, homeProject, coordinator) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(program, program, now, 'active', null, 'ccrc-pwa-coordinator');
    s.db.prepare(
      'INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(program, wave, waveOf, 'ccrc-pwa', 'planned', 'ccrc-pwa-coordinator', now);

    const refused = openRun(s, { program, title: program, wave, waveOf });
    expect(refused).toMatchObject({
      ok: false,
      kind: 'hold-oversize',
      limit: HOLD_REASON_MAX_CHARS,
    });
    expect(okRuns(s.runs({ includeClosed: true }))).toHaveLength(1);
  });

  it('opens the widest hold a budget-sized slug can compose, inside the cap by exactly the ' +
     'width the nineteen-digit run-id reservation buys', () => {
    const s = store();
    s.db.prepare("INSERT INTO sqlite_sequence(name, seq) VALUES ('runs', ?)")
      .run(RUN_HOLD_NUMBER_MAX - 1);
    const program = 'x'.repeat(PROGRAM_SLUG_MAX_CHARS);
    const opened = openRun(s, {
      program,
      title: program,
      wave: RUN_HOLD_NUMBER_MAX,
      waveOf: RUN_HOLD_NUMBER_MAX,
    });
    expect(opened).toMatchObject({ id: RUN_HOLD_NUMBER_MAX });
    if (!('id' in opened)) throw new Error('worst-case open refused');

    // THE RESERVATION, MEASURED. The budget sizes the run-id slot against
    // SQLite's INTEGER width, not JavaScript's safe maximum, so the widest hold
    // this process will ever actually serialize lands strictly INSIDE the cap —
    // and the gap is precisely the three digits the wider reservation bought.
    const reserved = RUN_ID_MAX_DECIMAL.length - String(RUN_HOLD_NUMBER_MAX).length;
    expect(reserved).toBe(3);
    expect(opened.holdReason).toHaveLength(HOLD_REASON_MAX_CHARS - reserved);

    // …while the reserved shape itself lands exactly ON the cap. That equality
    // is what makes the slug budget a derivation rather than a guess: one more
    // slug character would put the reserved worst case over the hook's window.
    expect(holdReason(program, RUN_HOLD_NUMBER_MAX, RUN_HOLD_NUMBER_MAX, RUN_ID_MAX_DECIMAL))
      .toHaveLength(HOLD_REASON_MAX_CHARS);
    expect(holdReason(`${program}x`, RUN_HOLD_NUMBER_MAX, RUN_HOLD_NUMBER_MAX, RUN_ID_MAX_DECIMAL).length)
      .toBeGreaterThan(HOLD_REASON_MAX_CHARS);
  });

  it('rejects an unsafe generated SQLite id and rolls both inserts back', () => {
    const s = store();
    s.db.prepare("INSERT INTO sqlite_sequence(name, seq) VALUES ('runs', ?)")
      .run(RUN_HOLD_NUMBER_MAX);

    const refused = openRun(s, { program: 'unsafe-id', title: 'Unsafe id' });
    expect(refused).toEqual({
      ok: false,
      kind: 'hold-invalid',
      detail: 'generated run id is not a positive safe integer',
    });
    expect(s.programs()).toEqual([]);
    expect(okRuns(s.runs({ includeClosed: true }))).toEqual([]);
  });

  it.each([
    ['an unsafe wave', { wave: Number.MAX_SAFE_INTEGER + 1 }],
    ['an exponent-scale wave', { wave: 1e100 }],
    ['a negative denominator', { waveOf: -1 }],
    ['an unsafe denominator', { waveOf: Number.MAX_SAFE_INTEGER + 1 }],
    ['a malformed programme', { program: 'bad program' }],
  ])('rejects %s and rolls a fresh programme and run back', (_label, fields) => {
    const s = store();
    const refused = openRun(s, fields);
    expect(refused).toMatchObject({ ok: false, kind: 'hold-invalid' });
    expect(s.programs()).toEqual([]);
    expect(okRuns(s.runs({ includeClosed: true }))).toEqual([]);
  });

  it('rejects an unsafe persisted id on an idempotent retry', () => {
    const s = store();
    const unsafe = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
    const now = Date.now();
    s.db.prepare(
      'INSERT INTO programs (slug, title, createdAt, state, homeProject, coordinator) VALUES (?, ?, ?, ?, ?, ?)',
    ).run('unsafe-reused-id', 'Unsafe reused id', now, 'active', null, 'ccrc-pwa-coordinator');
    s.db.prepare(
      'INSERT INTO runs (id, program, wave, waveOf, project, state, claimedBy, openedAt) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(unsafe, 'unsafe-reused-id', 1, 5, 'ccrc-pwa', 'planned', 'ccrc-pwa-coordinator', now);

    const refused = openRun(s, { program: 'unsafe-reused-id', title: 'Unsafe reused id' });
    expect(refused).toEqual({
      ok: false,
      kind: 'hold-invalid',
      detail: 'reused run id is not a positive safe integer',
    });
    expect((s.db.prepare('SELECT COUNT(*) AS n FROM runs').get() as { n: number }).n).toBe(1);
  });

  // ── D-2545: the persisted-integer READ surface ────────────────────────────
  //
  // `openRun`'s two arms above were the only statements in the whole store that
  // proved a persisted integer. Every read coerced straight into a number, so a
  // row a newer build wrote and a rollback left behind crashed the READ with a
  // bare `RangeError` — and with no `app.setErrorHandler` anywhere in
  // `server/src`, that became Fastify's default 500 with no typed shape at all.
  //
  // The SECOND test in each pair is the one that proves the fix did not simply
  // swap one overloaded value for another: an ABSENT row still answers
  // `{ok:true, …}` with `null`/`[]`, so "no such row" and "this row is
  // unreadable" never collapse into one value.
  describe('the read surface refuses an unrepresentable row, and still tells absent from unreadable', () => {
    const UNSAFE = BigInt(Number.MAX_SAFE_INTEGER) + 1n;

    /** Plant a `runs` row whose named column is wider than the JavaScript safe
     *  domain — the idiom `rejects an unsafe persisted id on an idempotent
     *  retry` above already uses, generalised over which column carries it.
     *  `coordProject` defaults to the column's own NULL — every pre-existing
     *  caller omits it and gets exactly the row it always got — and is here
     *  ONLY so `coordPlacementStamps`'s own refusal test (fix round 2) can
     *  plant a row its `WHERE coordProject IS NOT NULL` filter will not
     *  itself exclude before `persistedInt` ever sees the unsafe id. */
    const plantUnsafe = (s: CoordStore, column: 'id' | 'wave' | 'waveOf' | 'reviews',
                         over: { sessionId?: string; coordProject?: string } = {}): void => {
      const now = Date.now();
      s.db.prepare(
        'INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES (?, ?, ?, ?, ?)',
      ).run('wide', 'Wide', now, 'active', null);
      // `runs.reviews REFERENCES runs(id)` (migration 11): an UNSAFE value can
      // never reference a real row, so with FK enforcement on this INSERT
      // would be refused by SQLite itself before the store's own proof ever
      // runs. Disabled for this one planted row only — the exact shape a row
      // written before the column existed, or by anything outside this store,
      // could already carry on disk; re-enabled immediately after.
      s.db.exec('PRAGMA foreign_keys = OFF');
      try {
        s.db.prepare(
          'INSERT INTO runs (id, program, wave, waveOf, project, sessionId, state, claimedBy, openedAt, ' +
          'reviews, coordProject) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          column === 'id' ? UNSAFE : 7,
          'wide',
          column === 'wave' ? UNSAFE : 1,
          column === 'waveOf' ? UNSAFE : 5,
          'ccrc-pwa', over.sessionId ?? null, 'planned', 'ccrc-pwa-coordinator', now,
          column === 'reviews' ? UNSAFE : null,
          over.coordProject ?? null,
        );
      } finally {
        s.db.exec('PRAGMA foreign_keys = ON');
      }
    };

    it.each([
      ['id', 'run id is not a positive safe integer'],
      ['wave', 'run wave is not a positive safe integer'],
      ['waveOf', 'run waveOf is not a positive safe integer'],
      ['reviews', 'run reviews is not a positive safe integer'],
    ] as const)('run() refuses an unrepresentable %s, naming the COLUMN and no value', (column, detail) => {
      const s = store();
      plantUnsafe(s, column);
      const id = column === 'id' ? Number(UNSAFE) : 7;
      const read = s.run(id);
      expect(read).toEqual({ ok: false, kind: 'run-unreadable', detail });
      // RULING 4: the offending value never rides out. Not as a bigint, not
      // rounded, not in the sentence.
      expect(detail).not.toMatch(/[0-9]/);
    });

    it('run() answers {ok:true, run:null} for a genuinely ABSENT row — absent is NOT unreadable', () => {
      const s = store();
      expect(s.run(4242)).toEqual({ ok: true, run: null });
    });

    it('runs() fails the WHOLE list on one unreadable row — never a partial board', () => {
      const s = store();
      const good = openRun(s) as { id: number };
      plantUnsafe(s, 'id');
      expect(s.runs()).toEqual({
        ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer',
      });
      expect(s.runs({ includeClosed: true })).toMatchObject({ ok: false, kind: 'run-unreadable' });
      // …and the readable row is genuinely there: the refusal is all-or-failure,
      // not "there was nothing to return".
      expect(okRun(s.run(good.id))?.id).toBe(good.id);
    });

    it('runs() answers {ok:true, runs:[]} on an EMPTY store — absent is not unreadable here either', () => {
      expect(store().runs()).toEqual({ ok: true, runs: [] });
    });

    it('openRunsForSession() refuses an unrepresentable sibling, and answers [] when there are none', () => {
      const s = store();
      plantUnsafe(s, 'id', { sessionId: 'demo-alpha' });
      expect(s.openRunsForSession('demo-alpha')).toEqual({
        ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer',
      });
      expect(s.openRunsForSession('demo-nobody')).toEqual({ ok: true, siblings: [] });
    });

    // Task 3 fix round 2 (Important 2): `coordPlacementStamps` had this same
    // ladder's `persistedInt` all-or-failure arm executed by NOTHING — mirrors
    // `openRunsForSession`'s test immediately above, the precedent
    // `coordPlacementStamps`'s own docstring cites. `coordProject` MUST be set
    // on the planted row (unlike `openRunsForSession`'s plant above it), or
    // this method's own `WHERE coordProject IS NOT NULL` filter would exclude
    // the row before `persistedInt` ever ran on its id — a refusal this test
    // would then be pinning nothing.
    it('coordPlacementStamps() refuses an unrepresentable id, and answers [] when nothing is stamped', () => {
      const s = store();
      plantUnsafe(s, 'id', { sessionId: 'demo-alpha', coordProject: 'project-n' });
      expect(s.coordPlacementStamps()).toEqual({
        ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer',
      });
      // An unstamped-only store (no `coordProject` anywhere) is not the same
      // condition as an EMPTY store, but both answer the same shape: `{ok:
      // true, stamps: []}`, never `run-unreadable` for a store with nothing to
      // refuse.
      expect(store().coordPlacementStamps()).toEqual({ ok: true, stamps: [] });
    });
  });

  it('records who caused every transition, and refuses one the machine forbids', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    expect(s.advance(r.id, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(r.id, 'working', 'ccrc-pwa-quiet-mesa')).toMatchObject({ ok: true });
    // planned is not reachable from working — and the run is UNCHANGED.
    expect(s.advance(r.id, 'planned', 'operator'))
      .toEqual({ ok: false, error: 'bad-transition', from: 'working', to: 'planned' });
    expect(okRun(s.run(r.id))!.state).toBe('working');
    expect(s.runEvents(r.id).map((e) => [e.fromState, e.toState, e.causedBy])).toEqual([
      ['planned', 'dispatched', 'coordinator'],
      ['dispatched', 'working', 'ccrc-pwa-quiet-mesa'],
    ]);
  });

  it('reads a state token this build does not know as `unknown`, never as a raw string', () => {
    // The designated we-do-not-know member (spec:77), the same shape PrPhase's
    // 'unchecked' already has (registry.ts:135-142). Written by a NEWER build.
    const s = store();
    const r = openRun(s) as { id: number };
    s.db.prepare('UPDATE runs SET state = ? WHERE id = ?').run('reconciling', r.id);
    expect(okRun(s.run(r.id))!.state).toBe('unknown');
  });

  it('lets the coordinator close directly from `dispatched` or `working` — the paths Task 9 actually writes (D-9)', () => {
    // RUN_TRANSITIONS review: PR I's dispatch route only ever advances a run
    // to `dispatched` (nothing in this PR writes `awaiting-review`/`merging`
    // — those are PR J's manual advance route), and its close route always
    // does `advance(id, 'closing')` right after. Before this fix every real
    // close in the build would 409 with bad-transition the first time it ran.
    const s = store();
    const a = openRun(s) as { id: number };
    expect(s.advance(a.id, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(a.id, 'closing', 'coordinator')).toMatchObject({ ok: true, from: 'dispatched' });
    expect(s.advance(a.id, 'done', 'coordinator')).toMatchObject({ ok: true });

    const b = openRun(s, { wave: 2 }) as { id: number };
    expect(s.advance(b.id, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(b.id, 'working', 'ccrc-pwa-quiet-mesa')).toMatchObject({ ok: true });
    expect(s.advance(b.id, 'closing', 'coordinator')).toMatchObject({ ok: true, from: 'working' });
  });

  it('writes handoffCommit through a real setter — the close path had none (found in a later Task 3 review, D-25)', () => {
    // `runs.handoffCommit` had exactly one writer in the whole tree before
    // this fix: `reconstruct`'s disaster-recovery INSERT. Every run this
    // build actually closes needs its own write path, the same way
    // `foldPrLineage` gives `prLineage` one.
    const s = store();
    const r = openRun(s) as { id: number };
    expect(okRun(s.run(r.id))!.handoffCommit).toBeNull();
    const sha = 'c'.repeat(40);
    s.setHandoffCommit(r.id, sha);
    expect(okRun(s.run(r.id))!.handoffCommit).toBe(sha);
  });

  it('refuses a transition from a state token this build does not know, rather than throwing (found in a later Task 3 review, D-27)', () => {
    // advance()'s OWN `isRunState` guard on `from` (store.ts:118) was pinned
    // nowhere — only hydrateRun's copy (the test above) ever was. Without it,
    // `RUN_TRANSITIONS['reconciling']` is `undefined` and `.includes(to)`
    // throws a TypeError instead of answering a typed `bad-transition`
    // refusal — the failure a rollback to a newer-build-written state would
    // hit at `POST /api/runs/:id/advance`.
    const s = store();
    const r = openRun(s) as { id: number };
    s.db.prepare('UPDATE runs SET state = ? WHERE id = ?').run('reconciling', r.id);
    expect(s.advance(r.id, 'working', 'coordinator'))
      .toEqual({ ok: false, error: 'bad-transition', from: 'unknown', to: 'working' });
  });

  it('reads `clearedAt` from the real column, not a hardcoded null (D-1)', () => {
    // D-1's dispatch route (Task 9) is what WRITES this column; nothing in
    // this diff does, so a freshly opened run's answer is honestly null. The
    // point of this test is the other half: once something else DOES write
    // it (here, directly, the same way the state-token test above bypasses
    // the store to prove the read side rather than the write side), `run()`
    // must report the real value, not a value baked into `hydrateRun`.
    const s = store();
    const r = openRun(s) as { id: number };
    expect(okRun(s.run(r.id))!.clearedAt).toBeNull();
    const at = 1_700_000_000_000;
    s.db.prepare('UPDATE runs SET clearedAt = ? WHERE id = ?').run(at, r.id);
    expect(okRun(s.run(r.id))!.clearedAt).toBe(at);
  });

  // Test gap, I5 (finding 24): `runs({includeClosed:true, closedLimit})`'s
  // own clamp had no test anywhere in the tree — this file's mail-side
  // `clampMailLimit` coverage (`CoordStore: outstanding mail` below) never
  // reaches this call site, which shares the function but not a test.
  it('closedLimit caps ONLY the finished half, to the newest ids — an active run is never dropped by it, however old (finding 24)', () => {
    const s = store();
    const active = openRun(s) as { id: number };             // never closes — must survive every clamp below

    const closedIds: number[] = [];
    for (let wave = 2; wave <= 4; wave++) {
      const r = openRun(s, { wave }) as { id: number };
      expect(s.advance(r.id, 'failed', 'coordinator')).toMatchObject({ ok: true }); // planned -> failed, terminal
      closedIds.push(r.id);
    }

    // A clamp of 2 keeps the NEWEST 2 (by id) of the 3 closed runs, plus the
    // active one — never the oldest closed run.
    const capped = okRuns(s.runs({ includeClosed: true, closedLimit: 2 })).map((r) => r.id).sort((a, b) => a - b);
    expect(capped).toEqual([active.id, ...closedIds.slice(1)].sort((a, b) => a - b));
    expect(capped).not.toContain(closedIds[0]);

    // A non-positive/non-finite closedLimit falls back to `clampMailLimit`'s
    // 100 default (never 0, which would silently hide every closed run).
    expect(okRuns(s.runs({ includeClosed: true, closedLimit: 0 })).map((r) => r.id).sort((a, b) => a - b))
      .toEqual([active.id, ...closedIds].sort((a, b) => a - b));

    // `includeClosed:false` (the live-frame path) carries NO limit at all —
    // every closed run is simply absent because the WHERE clause never names
    // them, clamp or no clamp.
    expect(okRuns(s.runs()).map((r) => r.id)).toEqual([active.id]);
  });
});

describe('CoordStore: caps', () => {
  // The rolling 24 h dispatch count is retired with the daily brake (D-7068): `capsUsage` counts
  // running runs only, and takes no clock.
  it('counts running runs from the rows, not from a counter', () => {
    const s = store();
    const now = 1_000_000_000_000;
    const a = openRun(s) as { id: number };
    const b = openRun(s, { wave: 2 }) as { id: number };
    s.markDispatched(a.id, 'ccrc-pwa-quiet-mesa', 'quiet-mesa', 'ws/quiet-mesa', false, now);
    s.markDispatched(b.id, 'ccrc-pwa-still-fen', 'still-fen', 'ws/still-fen', true, now - 25 * 3600_000);
    // `markDispatched` alone does not advance `state` (design 2026-09-14
    // §7.1; see its own docstring) — `dispatchRun` is the real caller and
    // always pairs it with `advance(..., 'dispatched', ...)` in the same
    // transaction. Mirrored here so this fixture matches production instead
    // of resting on `state` staying `planned`.
    expect(s.advance(a.id, 'dispatched', 'coordinator').ok).toBe(true);
    expect(s.advance(b.id, 'dispatched', 'coordinator').ok).toBe(true);
    expect(s.capsUsage()).toEqual({ running: 2 });
    expect(s.caps()).toEqual({ maxConcurrentWorkers: 3 });
  });

  // D-8920: what the stored number IS. A fresh box is automatic; a number written is an override; the
  // mode is written with the number, in `setCaps`, the one writer of both.
  it('a fresh box is automatic, a number written is an override, and automatic keeps the stored number', () => {
    const s = store();
    expect(s.capMode()).toBe('automatic');
    s.setCaps({ maxConcurrentWorkers: 12 }, 5, 'override');
    expect([s.capMode(), s.caps(), s.capsUpdatedAt()]).toEqual(['override', { maxConcurrentWorkers: 12 }, 5]);
    s.setCaps(s.caps(), 6, 'automatic');
    expect([s.capMode(), s.caps(), s.capsUpdatedAt()]).toEqual(['automatic', { maxConcurrentWorkers: 12 }, 6]);
    // With no mode a write is an override: writing a number is setting one.
    s.setCaps({ maxConcurrentWorkers: 7 }, 8);
    expect([s.capMode(), s.caps()]).toEqual(['override', { maxConcurrentWorkers: 7 }]);
  });

  it('does not count a `planned` run that never dispatched — a botched dispatch must not wedge the cap (D-13)', () => {
    // capsUsage review: a bare "state is not terminal" predicate alone also
    // matched `planned` — the state `openRun` writes and Task 9's
    // `ambiguous-dispatch` refusal deliberately leaves a run in, with no
    // session and no workspace. Before this fix three botched dispatches on
    // one program would pin `running` at the default `maxConcurrentWorkers`
    // forever.
    const s = store();
    const now = 1_000_000_000_000;
    openRun(s);                                                   // never dispatched
    const dispatched = openRun(s, { wave: 2 }) as { id: number };
    s.markDispatched(dispatched.id, 'ccrc-pwa-quiet-mesa', 'quiet-mesa', 'ws/quiet-mesa', false, now);
    // See the previous test's comment: mirror `dispatchRun`'s pairing.
    expect(s.advance(dispatched.id, 'dispatched', 'coordinator').ok).toBe(true);
    expect(s.capsUsage()).toEqual({ running: 1 });
  });

  it('does not count a run advanced to `dispatched` with no `dispatchedAt` — D-13\'s clause, now that `planned` is excluded by state too (spec §7.1 review, Important 1)', () => {
    // Before design 2026-09-14 §7.1 this exact shape WAS D-13's whole proof:
    // a `planned` row (NULL `dispatchedAt`) counted under the old predicate
    // unless `dispatchedAt IS NOT NULL` excluded it. Now `planned` is ALSO
    // excluded by state (`planned` is in `IDLE_RUN_STATES`), so every other
    // caps assertion in the tree survives a mutant that deletes the
    // `dispatchedAt IS NOT NULL` clause — `advance()` is public and does not
    // require `markDispatched`, so a run can reach `dispatched` STATE with
    // no dispatch timestamp at all, and only this clause still excludes it.
    const s = store();
    const now = 1_000_000_000_000;
    const a = openRun(s) as { id: number };
    expect(s.advance(a.id, 'dispatched', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(0);
  });

  it('stops counting a run the moment it reaches an IDLE state, and counts it again at working (spec §7.1)', () => {
    const s = store();
    const now = 1_000_000_000_000;
    const a = openRun(s) as { id: number };
    s.markDispatched(a.id, 'ccrc-pwa-quiet-mesa', 'quiet-mesa', 'ws/quiet-mesa', false, now);
    // `markDispatched` itself does not advance `state` (it stamps
    // `dispatchedAt`/`workspace`/`branch`/`sessionId` only, per its own
    // docstring); the real dispatch commit is `dispatchRun`, which calls
    // `markDispatched` and `advanceInner(..., 'dispatched', ...)` together.
    // Mirrored here explicitly, matching every other `advance(id,
    // 'dispatched', ...)` call site in this file.
    expect(s.advance(a.id, 'dispatched', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(1);                 // dispatched: active
    expect(s.advance(a.id, 'working', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(1);                 // working: active
    expect(s.advance(a.id, 'awaiting-review', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(0);                 // the worker is idle by contract
    expect(s.advance(a.id, 'working', 'test').ok).toBe(true); // a send-back
    expect(s.capsUsage().running).toBe(1);
    expect(s.advance(a.id, 'awaiting-review', 'test').ok).toBe(true);
    expect(s.advance(a.id, 'merging', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(0);                 // merging: the coordinator's wait
    expect(s.advance(a.id, 'closing', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(0);
    expect(s.advance(a.id, 'done', 'test').ok).toBe(true);
    expect(s.capsUsage().running).toBe(0);
  });

  it('still counts an `unknown`-state row — a state this build cannot name must wedge, not over-dispatch', () => {
    const s = store();
    const now = 1_000_000_000_000;
    const a = openRun(s) as { id: number };
    s.markDispatched(a.id, 'ccrc-pwa-quiet-mesa', 'quiet-mesa', 'ws/quiet-mesa', false, now);
    // The one way such a row exists: written by a newer build. Planted raw.
    s.db.prepare("UPDATE runs SET state = 'x-from-a-newer-build' WHERE id = ?").run(a.id);
    expect(s.capsUsage().running).toBe(1);
  });
});

describe('CoordStore: work items', () => {
  it('tallies done/total per run without ever calling them tasks', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const one = s.addWorkItem(r.id, 'implement the reader', []);
    s.addWorkItem(r.id, 'review it', [one.id]);
    expect(s.itemTally(r.id)).toEqual({ done: 0, total: 2 });
    s.setWorkItemState(r.id, one.id, 'done', 'ccrc-pwa-quiet-mesa');
    expect(s.itemTally(r.id)).toEqual({ done: 1, total: 2 });
  });
});

// ── Build 4, Task 2: one terminality point, and one batch commit ────────────
// Spec §3.2 and `architecture:145-147`: work items have ONE invariant —
// `done`/`failed`/`abandoned` are terminal — carried in the `UPDATE`'s own
// `WHERE` rather than in a transition table or a read above the write.

describe('setWorkItemState — one terminality point', () => {
  it('settles a pending item and answers ok', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const one = s.addWorkItem(r.id, 'write it', []);
    expect(s.setWorkItemState(r.id, one.id, 'done', 'ccrc-pwa-quiet-mesa'))
      .toEqual({ ok: true, state: 'done' });
    expect(s.workItems(r.id)).toEqual([
      { id: one.id, title: 'write it', state: 'done', claimedBy: 'ccrc-pwa-quiet-mesa' },
    ]);
  });

  it('settles a CLAIMED item — only done/failed/abandoned are terminal', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const direct = s.addWorkItem(r.id, 'claimed then done, directly', []);
    const batched = s.addWorkItem(r.id, 'claimed then done, in a batch', []);
    expect(s.setWorkItemState(r.id, direct.id, 'claimed', 'ccrc-pwa-quiet-mesa'))
      .toEqual({ ok: true, state: 'claimed' });
    expect(s.setWorkItemState(r.id, direct.id, 'done', 'ccrc-pwa-quiet-mesa'))
      .toEqual({ ok: true, state: 'done' });
    // The batch must agree with the `WHERE`: a pre-pass that called `claimed`
    // terminal would refuse this and the two would have drifted.
    expect(s.setWorkItemState(r.id, batched.id, 'claimed', null)).toEqual({ ok: true, state: 'claimed' });
    expect(s.settleItems(r.id, [{ id: batched.id, state: 'done', claimedBy: null }]))
      .toEqual({ ok: true, items: { done: 2, total: 2 } });
  });

  it('answers unknown-item for an id that belongs to ANOTHER run', () => {
    // D-278 (was D-B4-5): the signature is run-scoped, so a settle body can never move
    // another run's item.
    const s = store();
    const mine = openRun(s) as { id: number };
    const theirs = openRun(s, { wave: 2 }) as { id: number };
    const other = s.addWorkItem(theirs.id, 'not yours', []);
    expect(s.setWorkItemState(mine.id, other.id, 'done', null)).toEqual({ ok: false, why: 'unknown-item' });
    expect(s.workItems(theirs.id)).toEqual([
      { id: other.id, title: 'not yours', state: 'pending', claimedBy: null },
    ]);
  });

  it('answers unknown-item for an id no run has', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    expect(s.setWorkItemState(r.id, 9999, 'done', null)).toEqual({ ok: false, why: 'unknown-item' });
  });

  it('refuses to move a settled item, and names the state it is already in', () => {
    // Mutant A: deleting the `AND state NOT IN (…)` clause from the UPDATE.
    // Driven DIRECTLY, never through `settleItems` — the batch refuses in its
    // pre-pass, one statement earlier, and cannot discriminate this clause.
    const s = store();
    const r = openRun(s) as { id: number };
    for (const terminal of ['done', 'failed', 'abandoned'] as const) {
      const it0 = s.addWorkItem(r.id, `already ${terminal}`, []);
      expect(s.setWorkItemState(r.id, it0.id, terminal, 'ccrc-pwa-quiet-mesa'))
        .toEqual({ ok: true, state: terminal });
      expect(s.setWorkItemState(r.id, it0.id, 'claimed', 'ccrc-pwa-other'))
        .toEqual({ ok: false, why: 'terminal', state: terminal });
    }
  });

  it('leaves a refused row EXACTLY as it was — same state, same claimedBy', () => {
    // Mutant B: UPDATE first, then check. A guard that runs after the write
    // MOVES the row and then reports the refusal.
    const s = store();
    const r = openRun(s) as { id: number };
    const one = s.addWorkItem(r.id, 'settled once', []);
    s.setWorkItemState(r.id, one.id, 'done', 'ccrc-pwa-quiet-mesa');
    expect(s.setWorkItemState(r.id, one.id, 'failed', 'ccrc-pwa-vandal'))
      .toEqual({ ok: false, why: 'terminal', state: 'done' });
    expect(s.workItems(r.id)).toEqual([
      { id: one.id, title: 'settled once', state: 'done', claimedBy: 'ccrc-pwa-quiet-mesa' },
    ]);
    expect(s.itemTally(r.id)).toEqual({ done: 1, total: 1 });
  });

  it('reads every state back through isWorkItemState, never a cast', () => {
    // `hydrateRun`'s rule, one file over: a token this build does not know —
    // a newer server's seventh state, a rolled-back binary — reads as the
    // designated `unknown` member, never as a raw string.
    const s = store();
    const r = openRun(s) as { id: number };
    const one = s.addWorkItem(r.id, 'from the future', []);
    s.db.prepare('UPDATE work_items SET state = ? WHERE id = ?').run('transcending', one.id);
    expect(s.workItems(r.id)).toEqual([
      { id: one.id, title: 'from the future', state: 'unknown', claimedBy: null },
    ]);
  });
});

describe('settleItems — the batch, all-or-nothing, in ONE transaction', () => {
  /** Three pending items on one run, plus the run id. */
  const seeded = () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const ids = ['one', 'two', 'three'].map((t) => s.addWorkItem(r.id, t, []).id);
    return { s, runId: r.id, ids: ids as [number, number, number] };
  };

  it('settles every item in the body and answers the fresh tally', () => {
    const { s, runId, ids } = seeded();
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'done', claimedBy: 'ccrc-pwa-quiet-mesa' },
      { id: ids[1], state: 'failed', claimedBy: null },
    ])).toEqual({ ok: true, items: { done: 1, total: 3 } });
    expect(s.workItems(runId).map((i) => [i.state, i.claimedBy])).toEqual([
      ['done', 'ccrc-pwa-quiet-mesa'], ['failed', null], ['pending', null],
    ]);
  });

  it('settles NOTHING when one id in the batch is unknown — the earlier ids are untouched', () => {
    const { s, runId, ids } = seeded();
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'done', claimedBy: null },
      { id: 9999, state: 'done', claimedBy: null },
      { id: ids[1], state: 'done', claimedBy: null },
    ])).toEqual({ ok: false, itemId: 9999, why: 'unknown-item' });
    expect(s.itemTally(runId)).toEqual({ done: 0, total: 3 });
    expect(s.workItems(runId).every((i) => i.state === 'pending')).toBe(true);
  });

  it('settles NOTHING when one id in the batch is already terminal, and names it', () => {
    const { s, runId, ids } = seeded();
    s.setWorkItemState(runId, ids[2], 'abandoned', null);
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'done', claimedBy: null },
      { id: ids[2], state: 'done', claimedBy: null },
    ])).toEqual({ ok: false, itemId: ids[2], why: 'terminal', state: 'abandoned' });
    expect(s.itemTally(runId)).toEqual({ done: 0, total: 3 });
    expect(s.workItems(runId).map((i) => i.state)).toEqual(['pending', 'pending', 'abandoned']);
  });

  it('refuses a body naming the SAME id twice when the first settle is terminal, and writes nothing', () => {
    // The pre-pass carries the batch's OWN effect forward: the second write
    // lands on a now-terminal row and earns the refusal the `WHERE` clause
    // would have given it — reached BEFORE the first write instead of after.
    const { s, runId, ids } = seeded();
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'done', claimedBy: null },
      { id: ids[0], state: 'failed', claimedBy: null },
    ])).toEqual({ ok: false, itemId: ids[0], why: 'terminal', state: 'done' });
    expect(s.itemTally(runId)).toEqual({ done: 0, total: 3 });
    expect(s.workItems(runId).every((i) => i.state === 'pending')).toBe(true);
  });

  it('allows the same id twice when the first target is NOT terminal (pending -> claimed -> done)', () => {
    const { s, runId, ids } = seeded();
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'claimed', claimedBy: 'ccrc-pwa-quiet-mesa' },
      { id: ids[0], state: 'done', claimedBy: 'ccrc-pwa-quiet-mesa' },
    ])).toEqual({ ok: true, items: { done: 1, total: 3 } });
    expect(s.workItems(runId)[0]).toMatchObject({ state: 'done', claimedBy: 'ccrc-pwa-quiet-mesa' });
  });

  it('scopes every id to the run: another run\'s item is unknown-item, and that run is untouched', () => {
    const { s, runId, ids } = seeded();
    const theirs = openRun(s, { wave: 2 }) as { id: number };
    const other = s.addWorkItem(theirs.id, 'not yours', []);
    expect(s.settleItems(runId, [
      { id: ids[0], state: 'done', claimedBy: null },
      { id: other.id, state: 'done', claimedBy: null },
    ])).toEqual({ ok: false, itemId: other.id, why: 'unknown-item' });
    expect(s.itemTally(runId)).toEqual({ done: 0, total: 3 });
    expect(s.itemTally(theirs.id)).toEqual({ done: 0, total: 1 });
    expect(s.workItems(theirs.id)[0]).toMatchObject({ state: 'pending' });
  });

  it('rolls the whole batch back if a write throws inside the transaction', () => {
    // The pre-pass is a PRECHECK, not a second guard: if it and the `WHERE`
    // ever disagreed, the write loop throws rather than half-writing, and
    // `tx` rolls the batch back.
    const { s, runId, ids } = seeded();
    const real = s.setWorkItemState.bind(s);
    let n = 0;
    s.setWorkItemState = (rid, id, state, claimedBy) => {
      if (++n === 2) throw new Error('disk full mid-batch');
      return real(rid, id, state, claimedBy);
    };
    try {
      expect(() => s.settleItems(runId, [
        { id: ids[0], state: 'done', claimedBy: null },
        { id: ids[1], state: 'done', claimedBy: null },
      ])).toThrow('disk full mid-batch');
    } finally {
      s.setWorkItemState = real;
    }
    expect(s.itemTally(runId)).toEqual({ done: 0, total: 3 });
    expect(s.workItems(runId).every((i) => i.state === 'pending')).toBe(true);
  });
});

// ── Delegation broker wave 3, Task 7: the report-only coordination projection ─────────────────────────────────────────
// The six delegation_* tables are REPAIRABLE OUTPUT of the checkpoint and the journal (Task 8 owns both); these cases
// pin what the three synchronous methods do with them. The projection can never be a second identity source, so most
// rows below are about what SQLite refuses to keep, to invent or to leave half-written.
describe('CoordStore: the delegation projection (delegation broker wave 3, Task 7)', () => {
  const DELEGATION_TABLES = [
    'delegation_lineage', 'delegation_leases', 'delegation_events', 'delegation_attempts', 'delegation_activities',
    'delegation_sessions',
  ] as const;
  const jid = (n: number): string => delegationSha256Hex(`fixture-journal-${n}`);
  const at = (minute: number): string => formatDelegationInstant(Date.UTC(2026, 9, 14, 0, minute, 0, 0));
  const natural = (parentId: string, parentIncarnation: string, sourceKind: DelegationActivityRow['sourceKind'], upstreamId: string) =>
    ({ parentId, parentIncarnation, sourceKind, upstreamId });

  /** A checkpoint that fills every table, with every kind of row a table can hold. `variant` 1 changes the CONTENT of
   *  every row but none of the keys, so replacing variant 0 by variant 1 touches every table and orphans nothing. */
  const fixture = (runId: number, variant: 0 | 1 = 0): DelegationCheckpointV1 => {
    const tag = variant === 0 ? 'a' : 'b';
    const m = variant === 0 ? 0 : 5;                       // minutes added to the clocks that may move
    const k1 = natural('lane-a-demo', 'g1', 'agent', 'agent-1');
    const k2 = natural('lane-a-demo', 'g1', 'workflow', 'run-1#0');
    const k3 = natural('lane-b-demo', 'g1', 'bash-worktree', 'toolu_1');
    const act = (n: number, k: ReturnType<typeof natural>, over: Partial<DelegationActivityRow>): DelegationActivityRow => ({
      activityId: deriveDelegationActivityId(k, jid(n)), parentId: k.parentId, parentIncarnation: k.parentIncarnation,
      sourceKind: k.sourceKind, upstreamId: k.upstreamId, identityJournalId: jid(n), displayName: null,
      executionState: 'active', openedAt: at(1), endedAt: null, lastEventAt: at(2 + m), ...over,
    });
    const activities = [
      act(1, k1, { displayName: `reviewer-${tag}`, executionState: 'ended', endedAt: at(3), lastEventAt: at(3) }),
      act(2, k2, { executionState: 'active' }),
      act(3, k3, { displayName: null, executionState: 'unknown' }),
    ];
    const lease = (n: number, a: DelegationActivityRow, over: Partial<DelegationLeaseRow>): DelegationLeaseRow => ({
      leaseId: `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`,
      generation: 0, creatingJournalSequence: 3 + n, currentJournalSequence: 3 + n, activityId: a.activityId,
      parentId: a.parentId, parentIncarnation: a.parentIncarnation, project: 'project-a', adminRecord: `wt-${n}`,
      canonicalPath: `/work/project-a/wt-${n}`, creationBase: null, sourceKind: 'agent', parentageState: 'linked',
      workspaceState: 'present', disposition: 'ephemeral', cleanupState: 'not-due', cleanupPopulation: 'ephemeral-lease',
      firstObservedAt: at(2), lastObservedAt: at(2), terminalEvidenceAt: null, adoptedAt: null, retainedAt: null,
      promotedAt: null, cleanupDueAt: null, cleanupStartedAt: null, cleanupFinishedAt: null, cleanupEvidenceJson: null,
      carrierGenerationSeen: null, releasedAt: null, ...over,
    });
    const leases = [
      lease(1, activities[0]!, {}),
      lease(2, activities[1]!, { creationBase: 'abc123', sourceKind: 'workflow', parentageState: 'unresolved', workspaceState: 'provisioning' }),
      lease(3, activities[2]!, { project: 'project-b', sourceKind: 'raw', parentageState: 'conflicting', workspaceState: 'unmeasured' }),
    ];
    const attempt = (n: number, over: Partial<DelegationAttemptRow>): DelegationAttemptRow => ({
      attemptId: `attempt-${n}`, parentId: 'lane-a-demo', parentIncarnation: 'g1', project: 'project-a', adminRecord: `wt-${n}`,
      canonicalPath: null, attemptedAt: at(2 + n), rung: null, verdict: 'unresolved', evidenceJournalIds: [], detail: null, ...over,
    });
    const lin = (n: number, over: Partial<DelegationLineageRow>): DelegationLineageRow => ({
      lineageId: delegationSha256Hex(`fixture-lineage-${n}`), parentId: 'lane-a-demo', parentIncarnation: 'g1',
      activityId: null, leaseId: null, runId: null, openedAt: at(1), closedAt: null, closeReason: null, ...over,
    });
    return {
      v: 1, revision: 3, appliedJournalSequence: 6, appliedJournalId: jid(6), appliedJournalDigest: delegationSha256Hex('digest-6'),
      activityIdsByNaturalKey: Object.fromEntries(activities.map((a) => [encodeDelegationNaturalKey(a), a.activityId])),
      // One entry per (session, incarnation) that carries a declaration, through the model's one encoder.
      coordinatorIntentByParent: variant === 0
        ? { [delegationIntentKey('lane-a-demo', 'g1')]: at(10), [delegationIntentKey('lane-a-demo', 'g2')]: at(10) }
        : { [delegationIntentKey('lane-a-demo', 'g1')]: at(11), [delegationIntentKey('lane-a-demo', 'g2')]: at(11), [delegationIntentKey('lane-b-demo', 'g1')]: at(12) },
      sessions: [
        { sessionId: 'lane-a-demo', parentIncarnation: 'g1', explicitIntentAt: variant === 0 ? at(10) : at(11), effective: variant === 0,
          effectiveBasis: variant === 0 ? ['explicit', 'delegation-inferred'] : ['run-owner'],
          claudeSessionIds: variant === 0 ? ['cs-1', 'cs-2'] : ['cs-9'], firstObservedAt: at(variant === 0 ? 0 : 1), lastObservedAt: at(20 + m) },
        { sessionId: 'lane-a-demo', parentIncarnation: 'g2', explicitIntentAt: variant === 0 ? at(10) : at(11), effective: variant === 0,
          effectiveBasis: variant === 0 ? ['explicit'] : ['retained-lineage'],
          claudeSessionIds: variant === 0 ? [] : ['cs-8'], firstObservedAt: at(variant === 0 ? 0 : 1), lastObservedAt: at(21 + m) },
        { sessionId: 'lane-b-demo', parentIncarnation: 'g1', explicitIntentAt: variant === 0 ? null : at(12), effective: variant !== 0,
          effectiveBasis: variant === 0 ? [] : ['explicit'],
          claudeSessionIds: variant === 0 ? ['cs-3'] : [], firstObservedAt: at(variant === 0 ? 0 : 1), lastObservedAt: at(22 + m) },
      ],
      attempts: [
        attempt(1, { verdict: 'linked', canonicalPath: '/work/project-a/wt-1', rung: 2, evidenceJournalIds: [jid(1)], detail: `ok-${tag}` }),
        attempt(2, { verdict: 'unresolved', rung: null, detail: `no admin record ${tag}` }),
        attempt(3, { verdict: 'conflicting', rung: 3, evidenceJournalIds: [jid(2), jid(3)] }),
        attempt(4, { verdict: 'unmeasured', parentId: 'lane-b-demo', detail: 'registry unreadable' }),
      ],
      activities,
      leases,
      lineage: [
        lin(1, { activityId: activities[0]!.activityId }),
        lin(2, { leaseId: leases[0]!.leaseId, openedAt: leases[0]!.firstObservedAt }),
        lin(3, { parentId: 'lane-b-demo', activityId: activities[2]!.activityId, closedAt: at(5), closeReason: `activity-ended-${tag}` }),
        lin(4, { runId }),
        lin(5, { leaseId: leases[1]!.leaseId, openedAt: leases[1]!.firstObservedAt }),
        lin(6, { parentId: 'lane-b-demo', leaseId: leases[2]!.leaseId, openedAt: leases[2]!.firstObservedAt }),
      ],
      bucketCursors: [{ sessionId: 'lane-a-demo', parentIncarnation: 'g1', bucket: '2026-10-14T00', cursor: 10, lastSize: 10,
        lastCompleteAt: at(2), intervalState: 'measured', detail: null, anchor: null, replaced: false }],
      observationIntervals: [{ sessionId: 'lane-a-demo', parentIncarnation: 'g1', utcHour: at(0), state: 'measured', detail: null, recordedAt: at(1) }],
      pruningHolds: [{ journalId: jid(1), reason: 'identity-candidate', ownerId: 'x' }],
    };
  };
  const event = (n: number, over: Partial<DelegationEventRow> = {}): DelegationEventRow => ({
    eventId: delegationSha256Hex(`fixture-event-${n}`), journalSequence: n, journalDigest: delegationSha256Hex(`digest-${n}`),
    acceptedAt: at(n), sessionId: 'lane-a-demo', parentIncarnation: 'g1', claudeSessionId: 'cs-1', eventKind: 'PostToolUse',
    observedAt: at(n - 1 < 0 ? 0 : n - 1), payloadJson: `{"v":1,"n":${n}}`, ...over,
  });
  /** A store, one run (the lineage fixture's run-owned row needs a real one), and the checkpoint over it. */
  const setup = (variant: 0 | 1 = 0, db?: DatabaseSync) => {
    const s = new CoordStore(db ?? openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
    const runId = (openRun(s, { program: 'wave3-fixture', wave: 1 }) as { id: number }).id;
    return { s, runId, cp: fixture(runId, variant), fixture: (v: 0 | 1) => fixture(runId, v) };
  };
  const dump = (s: CoordStore): Record<string, unknown[]> =>
    Object.fromEntries(DELEGATION_TABLES.map((t) => [t, s.db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
  const refused = (fn: () => unknown, code: string): void => {
    expect(fn).toThrowError(expect.objectContaining({ name: 'DelegationModelError', code }));
  };
  /** `cp` over exactly `leases`: the lineage of any other lease goes, and a lease without one gets its opening row (the
   *  wave-3 shape: replay opens a lease-owned lineage row at the lease's firstObservedAt). */
  const withLeases = (cp: DelegationCheckpointV1, leases: readonly DelegationLeaseRow[]): DelegationCheckpointV1 => {
    const have = new Set(leases.map((l) => l.leaseId));
    const kept = cp.lineage.filter((n) => n.leaseId === null || have.has(n.leaseId));
    const opened = new Set(kept.flatMap((n) => (n.leaseId === null ? [] : [n.leaseId])));
    const added: DelegationLineageRow[] = leases.filter((l) => !opened.has(l.leaseId)).map((l) => ({
      lineageId: delegationSha256Hex(`opening-${l.leaseId}`), parentId: l.parentId, parentIncarnation: l.parentIncarnation,
      activityId: null, leaseId: l.leaseId, runId: null, openedAt: l.firstObservedAt, closedAt: null, closeReason: null,
    }));
    return { ...cp, leases, lineage: [...kept, ...added] };
  };
  /** `cp` plus a session the NEXT checkpoint will not carry: it LEAVES, and it owns a row in every child table (an
   *  activity, an attempt, a lease with its opening lineage, a lineage row of its activity), so every foreign-key edge
   *  into `delegation_sessions` has a row to protect when the replacement removes it. */
  const withLeaver = (cp: DelegationCheckpointV1): DelegationCheckpointV1 => {
    const k = natural('lane-c-demo', 'g1', 'agent', 'agent-c');
    const act: DelegationActivityRow = {
      activityId: deriveDelegationActivityId(k, jid(7)), parentId: k.parentId, parentIncarnation: k.parentIncarnation,
      sourceKind: k.sourceKind, upstreamId: k.upstreamId, identityJournalId: jid(7), displayName: null, executionState: 'active',
      openedAt: at(1), endedAt: null, lastEventAt: at(2),
    };
    const lease: DelegationLeaseRow = {
      leaseId: '77777777-7777-4777-8777-777777777777', generation: 0, creatingJournalSequence: 7, currentJournalSequence: 7,
      activityId: act.activityId, parentId: 'lane-c-demo', parentIncarnation: 'g1', project: 'project-c', adminRecord: 'wt-7',
      canonicalPath: '/work/project-c/wt-7', creationBase: null, sourceKind: 'agent', parentageState: 'linked',
      workspaceState: 'present', disposition: 'ephemeral', cleanupState: 'not-due', cleanupPopulation: 'ephemeral-lease',
      firstObservedAt: at(2), lastObservedAt: at(2), terminalEvidenceAt: null, adoptedAt: null, retainedAt: null, promotedAt: null,
      cleanupDueAt: null, cleanupStartedAt: null, cleanupFinishedAt: null, cleanupEvidenceJson: null,
      carrierGenerationSeen: null, releasedAt: null,
    };
    const lin = (n: number, over: Partial<DelegationLineageRow>): DelegationLineageRow => ({
      lineageId: delegationSha256Hex(`leaver-lineage-${n}`), parentId: 'lane-c-demo', parentIncarnation: 'g1', activityId: null,
      leaseId: null, runId: null, openedAt: at(1), closedAt: null, closeReason: null, ...over,
    });
    return {
      ...cp, appliedJournalSequence: 7,
      sessions: [...cp.sessions, { sessionId: 'lane-c-demo', parentIncarnation: 'g1', explicitIntentAt: null, effective: false,
        effectiveBasis: [], claudeSessionIds: [], firstObservedAt: at(0), lastObservedAt: at(1) }],
      activities: [...cp.activities, act],
      attempts: [...cp.attempts, { attemptId: 'attempt-c', parentId: 'lane-c-demo', parentIncarnation: 'g1', project: 'project-c',
        adminRecord: 'wt-7', canonicalPath: null, attemptedAt: at(3), rung: null, verdict: 'unresolved', evidenceJournalIds: [], detail: null }],
      leases: [...cp.leases, lease],
      lineage: [...cp.lineage, lin(1, { activityId: act.activityId }), lin(2, { leaseId: lease.leaseId, openedAt: lease.firstObservedAt })],
    };
  };
  /** Wraps a handle so every DELETE/INSERT on a delegation table is recorded (and optionally faulted) before it runs. */
  const traced = (real: DatabaseSync) => {
    const log: Array<{ kind: 'delete' | 'insert'; table: string; sql: string }> = [];
    const execs: string[] = [];
    let failAt: number | null = null;
    const db = new Proxy(real, {
      get(target, prop) {
        if (prop === 'exec') return (sql: string) => { execs.push(sql); target.exec(sql); };
        if (prop === 'prepare') {
          return (sql: string) => {
            const stmt = target.prepare(sql);
            const m = /^\s*(DELETE FROM|INSERT INTO)\s+(delegation_[a-z]+)/.exec(sql);
            if (m === null) return stmt;
            return new Proxy(stmt, {
              get(st, p) {
                if (p === 'run') {
                  return (...args: never[]) => {
                    const idx = log.length;
                    log.push({ kind: m[1] === 'DELETE FROM' ? 'delete' : 'insert', table: m[2]!, sql });
                    if (failAt === idx) throw new Error('injected fault');
                    return st.run(...args);
                  };
                }
                const v = Reflect.get(st, p, st) as unknown;
                return typeof v === 'function' ? v.bind(st) : v;
              },
            });
          };
        }
        const v = Reflect.get(target, prop, target) as unknown;
        return typeof v === 'function' ? v.bind(target) : v;
      },
    }) as DatabaseSync;
    return { db, log, execs, failAt: (i: number | null) => { failAt = i; log.length = 0; }, words: () => log.map((w) => `${w.kind} ${w.table}`) };
  };

  it('round-trips a checkpoint: server-minted lease ID, deterministic lineage ID, both journal sequences, generation 0, intent, every future-facing field', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    const read = s.readDelegationProjection();
    expect(read).toEqual(projectionViewOfDelegationCheckpoint(cp));
    // The same facts, spelled out, so the comparison above is not the only witness:
    expect(read.coordinatorIntentByParent).toEqual({ [delegationIntentKey('lane-a-demo', 'g1')]: at(10), [delegationIntentKey('lane-a-demo', 'g2')]: at(10) });
    expect(Object.values(read.activityIdsByNaturalKey).sort()).toEqual(cp.activities.map((a) => a.activityId).sort());
    expect(read.leases.map((l) => l.leaseId)).toEqual(cp.leases.map((l) => l.leaseId).sort());
    const l2 = read.leases.find((l) => l.creationBase === 'abc123')!;
    expect(l2).toMatchObject({ generation: 0, creatingJournalSequence: 5, currentJournalSequence: 5, sourceKind: 'workflow',
      parentageState: 'unresolved', workspaceState: 'provisioning', disposition: 'ephemeral', cleanupState: 'not-due',
      cleanupPopulation: 'ephemeral-lease', terminalEvidenceAt: null, adoptedAt: null, retainedAt: null, promotedAt: null,
      cleanupDueAt: null, cleanupStartedAt: null, cleanupFinishedAt: null, cleanupEvidenceJson: null,
      carrierGenerationSeen: null, releasedAt: null });
    expect(read.lineage.map((l) => l.lineageId).sort()).toEqual(cp.lineage.map((l) => l.lineageId).sort());
    expect(read.lineage.find((l) => l.runId !== null)!.activityId).toBeNull();
    expect(read.sessions.find((x) => x.parentIncarnation === 'g1' && x.sessionId === 'lane-a-demo'))
      .toMatchObject({ effective: true, effectiveBasis: ['explicit', 'delegation-inferred'], claudeSessionIds: ['cs-1', 'cs-2'] });
    expect(read.attempts.find((a) => a.attemptId === 'attempt-3')).toMatchObject({ verdict: 'conflicting', canonicalPath: null, rung: 3, evidenceJournalIds: [jid(2), jid(3)] });
    // And the checkpoint-only members are NOT recovered from SQLite: they come back empty or zero.
    expect(read).toMatchObject({ v: 1, revision: 0, appliedJournalSequence: 0, appliedJournalId: null, appliedJournalDigest: null,
      bucketCursors: [], observationIntervals: [], pruningHolds: [] });
  });

  it('every codec lists exactly its table’s columns, in the DDL’s order (an autoincrement id is not one)', () => {
    const { s } = setup();
    for (const codec of [delegationSessionCodec, delegationAttemptCodec, delegationActivityCodec, delegationLeaseCodec,
                         delegationLineageCodec, delegationEventCodec]) {
      const live = (s.db.prepare(`SELECT name FROM pragma_table_info('${codec.table}') ORDER BY cid`).all() as { name: string }[])
        .map((c) => c.name).filter((n) => !(codec.table === 'delegation_events' && n === 'id'));
      expect(codec.columns, codec.table).toEqual(live);
    }
  });

  it('stores instants as epoch milliseconds, booleans as 0/1 and the lists as canonical JSON text', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    expect(s.db.prepare("SELECT explicitIntentAt, effective, effectiveBasisJson, claudeSessionIdsJson, firstObservedAt FROM delegation_sessions WHERE sessionId = 'lane-a-demo' AND parentIncarnation = 'g1'").get())
      .toEqual({ explicitIntentAt: Date.parse(at(10)), effective: 1, effectiveBasisJson: '["explicit","delegation-inferred"]',
        claudeSessionIdsJson: '["cs-1","cs-2"]', firstObservedAt: Date.parse(at(0)) });
    expect(s.db.prepare("SELECT evidenceJournalIdsJson AS j FROM delegation_attempts WHERE attemptId = 'attempt-3'").get())
      .toEqual({ j: JSON.stringify([jid(2), jid(3)]) });
  });

  it('replaces the projection: a smaller checkpoint leaves nothing of the larger one, and reprojecting the same one is a no-op', () => {
    const { s, cp, fixture: fx } = setup();
    s.projectDelegationCheckpoint(cp);
    const small: DelegationCheckpointV1 = { ...emptyDelegationCheckpoint(), appliedJournalSequence: 6, sessions: [cp.sessions[2]!] };
    s.projectDelegationCheckpoint(small);
    expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(small));
    for (const t of DELEGATION_TABLES) {
      expect((s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n, t).toBe(t === 'delegation_sessions' ? 1 : 0);
    }
    s.projectDelegationCheckpoint(fx(1));
    const once = dump(s);
    s.projectDelegationCheckpoint(fx(1));
    expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(fx(1)));
    expect(dump(s).delegation_leases).toEqual(once.delegation_leases);
    expect(dump(s).delegation_sessions).toEqual(once.delegation_sessions);
  });

  describe('lease refusals — what assertLease refuses in delegation_leases (wave 3’s guard, loosened by wave 5)', () => {
    const cases: Array<[string, (l: DelegationLeaseRow) => DelegationLeaseRow, string]> = [
      ['a nonzero generation with equal sequences (generation 0 exactly when they are equal)', (l) => ({ ...l, generation: 1 }), 'lease-sequences'],
      ['unequal creating and current sequences at generation 0', (l) => ({ ...l, currentJournalSequence: l.creatingJournalSequence + 1 }), 'lease-sequences'],
      ['a non-ephemeral disposition', (l) => ({ ...l, disposition: 'retained' }), 'lease-disposition'],
      ['a cleanup state other than not-due', (l) => ({ ...l, cleanupState: 'pending' }), 'lease-cleanup-state'],
      ['a transition clock on an ephemeral lease', (l) => ({ ...l, adoptedAt: at(9) }), 'lease-disposition'],
      ['transition evidence', (l) => ({ ...l, cleanupEvidenceJson: '{}' }), 'lease-transition-field'],
      ['a carrier generation above the lease\'s', (l) => ({ ...l, carrierGenerationSeen: 1 }), 'lease-generation'],
      ['a release with no carrier row naming why', (l) => ({ ...l, releasedAt: at(9) }), 'lease-carrier-row'],
      ['F8: a releasedAt before its firstObservedAt (the table\'s CHECK, met by assertLease before SQLite)',
        (l) => ({ ...l, releasedAt: '2000-01-01T00:00:00.000Z' }), 'lease-transition-field'],
      ['a lastObservedAt that is not its firstObservedAt (replay sets both)', (l) => ({ ...l, lastObservedAt: at(9) }), 'lease-last-observed'],
      ['an event-less lease (its creating sequence is past the applied journal)', (l) => ({ ...l, creatingJournalSequence: 7, currentJournalSequence: 7 }), 'lease-without-journal-entry'],
    ];
    it.each(cases)('refuses %s, and leaves the existing projection exactly as it was', (_label, mutate, code) => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      const bad: DelegationCheckpointV1 = { ...cp, leases: [mutate(cp.leases[0]!), ...cp.leases.slice(1)] };
      refused(() => s.projectDelegationCheckpoint(bad), code);
      expect(dump(s)).toEqual(before);
    });

    it.each([
      ['no opening lineage row at all', (cp: DelegationCheckpointV1) => ({ ...cp, lineage: cp.lineage.filter((n) => n.leaseId !== cp.leases[0]!.leaseId) })],
      ['an opening row opened at another instant', (cp: DelegationCheckpointV1) => ({ ...cp,
        lineage: cp.lineage.map((n) => (n.leaseId === cp.leases[0]!.leaseId ? { ...n, openedAt: at(9) } : n)) })],
      ['an activity-owned row standing in for the lease’s own', (cp: DelegationCheckpointV1) => ({ ...cp,
        lineage: cp.lineage.map((n) => (n.leaseId === cp.leases[0]!.leaseId ? { ...n, leaseId: null, activityId: cp.activities[0]!.activityId } : n)) })],
    ])('refuses %s, and leaves the existing projection exactly as it was', (_label, make) => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      refused(() => s.projectDelegationCheckpoint(make(cp)), 'lease-opening-lineage');
      expect(dump(s)).toEqual(before);
    });

    it('refuses a session list a projection could not read back, before it writes anything', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      const bad = { ...cp, sessions: [{ ...cp.sessions[0]!, effectiveBasis: ['made-up'] as unknown as DelegationCheckpointV1['sessions'][number]['effectiveBasis'] }, ...cp.sessions.slice(1)] };
      refused(() => s.projectDelegationCheckpoint(bad), 'bad-row');
      expect(dump(s)).toEqual(before);
      expect(() => s.readDelegationProjection(), 'what is there is still readable').not.toThrow();
    });

    it('refuses a checkpoint that repeats a session key BEFORE it opens a transaction, and leaves SQLite untouched', () => {
      const t = traced(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
      const { s, cp } = setup(0, t.db);
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      t.execs.length = 0; t.failAt(null);
      const first = cp.sessions[0]!;
      for (const [label, sessions] of [
        ['an identical repeat', [...cp.sessions, first]],
        ['a repeat with other content (the upsert would quietly keep the last)', [first, { ...first, claudeSessionIds: ['other'], lastObservedAt: at(25) }, ...cp.sessions.slice(1)]],
      ] as const) {
        refused(() => s.projectDelegationCheckpoint({ ...cp, sessions }), 'bad-checkpoint');
        expect(dump(s), `${label}: nothing written`).toEqual(before);
        expect(t.log, `${label}: no DELETE or INSERT ran`).toEqual([]);
        expect(t.execs.filter((e) => /BEGIN|COMMIT|ROLLBACK/.test(e)), `${label}: no transaction was opened`).toEqual([]);
      }
      // The same sessionId under another incarnation is a different key, not a repeat.
      expect(cp.sessions.filter((x) => x.sessionId === first.sessionId).length).toBeGreaterThan(1);
      expect(() => s.projectDelegationCheckpoint(cp)).not.toThrow();
      expect(() => s.readDelegationProjection()).not.toThrow();
    });

    it('refuses to project when the connection does not enforce foreign keys, and writes nothing (the order below depends on them)', () => {
      const { s, cp, fixture: fx } = setup();
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      s.db.exec('PRAGMA foreign_keys = OFF');
      try {
        refused(() => s.projectDelegationCheckpoint(fx(1)), 'foreign-keys-off');
        expect(dump(s)).toEqual(before);
      } finally {
        s.db.exec('PRAGMA foreign_keys = ON');
      }
      expect(() => s.projectDelegationCheckpoint(fx(1))).not.toThrow();
    });

    it('refuses a checkpoint that is not version 1 or whose applied sequence is not a non-negative safe integer', () => {
      const { s, cp } = setup();
      refused(() => s.projectDelegationCheckpoint({ ...cp, v: 2 as unknown as 1 }), 'bad-checkpoint');
      refused(() => s.projectDelegationCheckpoint({ ...cp, appliedJournalSequence: -1 }), 'bad-checkpoint');
      refused(() => s.projectDelegationCheckpoint({ ...cp, appliedJournalSequence: 1.5 }), 'bad-checkpoint');
      expect(dump(s).delegation_sessions).toEqual([]);
    });

    it('refuses a malformed instant before it opens a transaction', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      const before = dump(s);
      refused(() => s.projectDelegationCheckpoint({ ...cp, sessions: [{ ...cp.sessions[0]!, firstObservedAt: '2026-10-14 00:00:00' }, ...cp.sessions.slice(1)] }), 'bad-instant');
      expect(dump(s)).toEqual(before);
    });
  });

  it('SQLite never invents intent: deleting the rows and reprojecting restores it from the checkpoint, and clearing it in the checkpoint clears it', () => {
    const { s, cp, fixture: fx } = setup();
    s.projectDelegationCheckpoint(cp);
    expect(s.readDelegationProjection().coordinatorIntentByParent).toEqual({ [delegationIntentKey('lane-a-demo', 'g1')]: at(10), [delegationIntentKey('lane-a-demo', 'g2')]: at(10) });
    // The projection is lost, wholesale (the FK-safe order, by hand).
    for (const t of DELEGATION_TABLES) s.db.prepare(`DELETE FROM ${t}`).run();
    expect(s.readDelegationProjection().coordinatorIntentByParent, 'nothing to read').toEqual({});
    s.projectDelegationCheckpoint(cp);
    expect(s.readDelegationProjection().coordinatorIntentByParent, 'restored from the checkpoint alone').toEqual({ [delegationIntentKey('lane-a-demo', 'g1')]: at(10), [delegationIntentKey('lane-a-demo', 'g2')]: at(10) });
    // The checkpoint stops carrying it: the next projection must not remember it.
    const cleared: DelegationCheckpointV1 = {
      ...cp, coordinatorIntentByParent: {}, sessions: cp.sessions.map((x) => ({ ...x, explicitIntentAt: null })),
    };
    s.projectDelegationCheckpoint(cleared);
    expect(s.readDelegationProjection().coordinatorIntentByParent).toEqual({});
    expect(s.db.prepare('SELECT count(*) AS n FROM delegation_sessions WHERE explicitIntentAt IS NOT NULL').get()).toEqual({ n: 0 });
    // A row someone edited by hand is drift the read SHOWS, and the next projection overwrites.
    s.projectDelegationCheckpoint(fx(0));
    s.db.prepare("UPDATE delegation_sessions SET explicitIntentAt = ? WHERE sessionId = 'lane-b-demo'").run(Date.parse(at(11)));
    expect(s.readDelegationProjection().coordinatorIntentByParent).toEqual(
      { [delegationIntentKey('lane-a-demo', 'g1')]: at(10), [delegationIntentKey('lane-a-demo', 'g2')]: at(10), [delegationIntentKey('lane-b-demo', 'g1')]: at(11) });
    expect(s.readDelegationProjection()).not.toEqual(projectionViewOfDelegationCheckpoint(fx(0)));
    s.projectDelegationCheckpoint(fx(0));
    expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(fx(0)));
  });

  it('a natural key cannot mint a second activity: two IDs for one key fail the projection, whole', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    const before = dump(s);
    const twin: DelegationActivityRow = { ...cp.activities[1]!, activityId: 'f'.repeat(64) };
    expect(() => s.projectDelegationCheckpoint({ ...cp, activities: [...cp.activities, twin] })).toThrow(/UNIQUE/);
    expect(dump(s)).toEqual(before);
  });

  describe('lease identity — the partial unique indexes, each tested with the others dropped', () => {
    /** A scratch store keeping ONE of the three lease indexes, so a duplicate can only be refused by that one. */
    const only = (keep: string) => {
      const base = setup();
      for (const idx of ['delegation_leases_identity_null_base', 'delegation_leases_identity_with_base', 'delegation_leases_one_active_path']) {
        if (idx !== keep) base.s.db.exec(`DROP INDEX ${idx}`);
      }
      return base;
    };
    /** `cp` with a second lease cloned from the first, differing only by `over`, on the same activity. */
    const twinned = (cp: DelegationCheckpointV1, over: Partial<DelegationLeaseRow>): DelegationCheckpointV1 => {
      const first = cp.leases[0]!;
      return withLeases(cp, [first, { ...first, leaseId: 'twin-lease', creatingJournalSequence: 2, currentJournalSequence: 2, ...over }]);
    };

    it('null-base-identity row: two unreleased NULL-base leases of one (project, adminRecord, canonicalPath) are refused (W3-M18B)', () => {
      const { s, cp } = only('delegation_leases_identity_null_base');
      expect(cp.leases[0]!.creationBase).toBeNull();
      expect(() => s.projectDelegationCheckpoint(twinned(cp, {}))).toThrow(/UNIQUE/);
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_leases').get(), 'refused whole').toEqual({ n: 0 });
      expect(() => s.projectDelegationCheckpoint(twinned(cp, { adminRecord: 'wt-other' })), 'a different admin record').not.toThrow();
      expect(() => s.projectDelegationCheckpoint(twinned(cp, { project: 'project-z' })), 'a different project').not.toThrow();
      expect(() => s.projectDelegationCheckpoint(twinned(cp, { canonicalPath: '/work/project-a/elsewhere' })), 'a different path').not.toThrow();
    });

    it('non-null base: the exact tuple is refused, a different creationBase is a different identity', () => {
      const { s, cp } = only('delegation_leases_identity_with_base');
      const withBase = withLeases(cp, [{ ...cp.leases[0]!, creationBase: 'abc' }]);
      expect(() => s.projectDelegationCheckpoint(twinned(withBase, { creationBase: 'abc' }))).toThrow(/UNIQUE/);
      expect(() => s.projectDelegationCheckpoint(twinned(withBase, { creationBase: 'def' }))).not.toThrow();
      expect(() => s.projectDelegationCheckpoint(twinned(withBase, { creationBase: null })), 'the null index is not this index').not.toThrow();
    });

    it('active path: one unreleased lease per canonicalPath whatever its identity', () => {
      const { s, cp } = only('delegation_leases_one_active_path');
      expect(() => s.projectDelegationCheckpoint(twinned(cp, { adminRecord: 'wt-other', project: 'project-z', creationBase: 'abc' }))).toThrow(/UNIQUE/);
      expect(() => s.projectDelegationCheckpoint(twinned(cp, { canonicalPath: '/work/project-a/elsewhere' }))).not.toThrow();
    });

    it('released-identity-reuse table: a released lease frees its tuple and its path for the next lease (W3-M64)', () => {
      const rows: Array<[string, string, Partial<DelegationLeaseRow>]> = [
        ['null base', 'delegation_leases_identity_null_base', {}],
        ['with base', 'delegation_leases_identity_with_base', { creationBase: 'abc' }],
        ['active path', 'delegation_leases_one_active_path', {}],
      ];
      for (const [label, keep, over] of rows) {
        const { s, cp } = only(keep);
        s.projectDelegationCheckpoint(withLeases(cp, [{ ...cp.leases[0]!, ...over }]));
        const insertTwin = (id: string, seq: number) => {
          const l = delegationLeaseCodec.toDb({ ...cp.leases[0]!, ...over, leaseId: id, creatingJournalSequence: seq, currentJournalSequence: seq });
          s.db.prepare(`INSERT INTO delegation_leases (${delegationLeaseCodec.columns.join(', ')}) VALUES (${delegationLeaseCodec.columns.map(() => '?').join(', ')})`)
            .run(...delegationLeaseCodec.columns.map((c) => l[c]));
        };
        expect(() => insertTwin('t1', 8), `${label}: still unreleased`).toThrow(/UNIQUE/);
        s.db.prepare('UPDATE delegation_leases SET releasedAt = ?').run(Date.parse(at(15)));
        expect(() => insertTwin('t1', 8), `${label}: reusable once released`).not.toThrow();
        expect(() => insertTwin('t2', 9), `${label}: and unique again`).toThrow(/UNIQUE/);
      }
    });
  });

  it('lease-sequence round-trip table: both journal sequences, the generation and EVERY clock come back from their own columns (W3-M65)', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(withLeases(cp, []));
    // The DDL is the complete future-facing shape, and the READER is not wave 3's guard: a later wave’s row reads back whole.
    // Every clock of every row below is a DIFFERENT instant, and every number differs from every other, so a codec that
    // conflates two of them (in either direction) cannot round-trip.
    const later = (id: string, k: number, over: Partial<DelegationLeaseRow>): DelegationLeaseRow => ({
      ...cp.leases[0]!, leaseId: id, canonicalPath: `/work/${id}`, adminRecord: `wt-${id}`, creationBase: `base-${id}`,
      parentageState: 'conflicting', workspaceState: 'absent', disposition: 'promoted', cleanupState: 'reclaimed',
      firstObservedAt: at(k), lastObservedAt: at(k + 1), terminalEvidenceAt: at(k + 2), adoptedAt: at(k + 3), retainedAt: at(k + 4),
      promotedAt: at(k + 5), cleanupDueAt: at(k + 6), cleanupStartedAt: at(k + 7), cleanupFinishedAt: at(k + 8),
      cleanupEvidenceJson: JSON.stringify({ audit: id }), releasedAt: at(k + 9), ...over,
    });
    const rows: DelegationLeaseRow[] = [
      later('x1', 1, { creatingJournalSequence: 4, currentJournalSequence: 4, generation: 0, carrierGenerationSeen: null }),
      later('x2', 11, { creatingJournalSequence: 5, currentJournalSequence: 9, generation: 2, carrierGenerationSeen: 1 }),
      later('x3', 21, { creatingJournalSequence: 7, currentJournalSequence: 12, generation: 3, carrierGenerationSeen: 8 }),
    ];
    for (const row of rows) {
      const db = delegationLeaseCodec.toDb(row);
      s.db.prepare(`INSERT INTO delegation_leases (${delegationLeaseCodec.columns.join(', ')}) VALUES (${delegationLeaseCodec.columns.map(() => '?').join(', ')})`)
        .run(...delegationLeaseCodec.columns.map((c) => db[c]));
    }
    const read = s.readDelegationProjection().leases;
    expect(read.map((l) => [l.leaseId, l.creatingJournalSequence, l.currentJournalSequence, l.generation, l.carrierGenerationSeen]))
      .toEqual([['x1', 4, 4, 0, null], ['x2', 5, 9, 2, 1], ['x3', 7, 12, 3, 8]]);
    expect(read, 'every column of every row, clocks included').toEqual(rows);
    // And the wave-3 writer fills both sequences from the lease it is given.
    s.projectDelegationCheckpoint({ ...withLeases(cp, [{ ...cp.leases[0]!, creatingJournalSequence: 8, currentJournalSequence: 8 }]), appliedJournalSequence: 9 });
    expect(s.db.prepare('SELECT creatingJournalSequence AS c, currentJournalSequence AS u, generation AS g FROM delegation_leases').get())
      .toEqual({ c: 8, u: 8, g: 0 });
  });

  it('nullable-attempt-path table: unresolved, conflicting and unmeasured round-trip with no path; a linked attempt with none fails (W3-M67)', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    const byVerdict = Object.fromEntries(s.readDelegationProjection().attempts.map((a) => [a.verdict, a.canonicalPath]));
    expect(byVerdict).toEqual({ linked: '/work/project-a/wt-1', unresolved: null, conflicting: null, unmeasured: null });
    const before = dump(s);
    const linkedNoPath: DelegationAttemptRow = { ...cp.attempts[0]!, attemptId: 'attempt-linked-null', canonicalPath: null };
    expect(() => s.projectDelegationCheckpoint({ ...cp, attempts: [...cp.attempts, linkedNoPath] })).toThrow(/CHECK/);
    expect(dump(s), 'a refused projection leaves the previous one').toEqual(before);
    // Each non-linked verdict is also fine WITH a path, and the raw table agrees with the projection.
    for (const verdict of ['unresolved', 'conflicting', 'unmeasured'] as const) {
      expect(() => s.projectDelegationCheckpoint({ ...cp, attempts: [...cp.attempts, { ...cp.attempts[0]!, attemptId: `with-path-${verdict}`, verdict }] }), verdict).not.toThrow();
    }
  });

  it('activity and lease source domains stay distinct in the tables', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    expect(s.db.prepare("SELECT sourceKind FROM delegation_activities WHERE upstreamId = 'toolu_1'").get()).toEqual({ sourceKind: 'bash-worktree' });
    expect(s.db.prepare("SELECT sourceKind FROM delegation_leases WHERE project = 'project-b'").get()).toEqual({ sourceKind: 'raw' });
    const before = dump(s);
    const rawActivity: DelegationActivityRow = { ...cp.activities[0]!, sourceKind: 'raw' as unknown as DelegationActivityRow['sourceKind'], upstreamId: 'zz', activityId: 'e'.repeat(64) };
    expect(() => s.projectDelegationCheckpoint({ ...cp, activities: [...cp.activities, rawActivity] })).toThrow(/CHECK/);
    const worktreeLease: DelegationLeaseRow = { ...cp.leases[0]!, leaseId: 'wt-lease', creatingJournalSequence: 2, currentJournalSequence: 2,
      canonicalPath: '/work/other', adminRecord: 'other', sourceKind: 'bash-worktree' as unknown as DelegationLeaseRow['sourceKind'] };
    expect(() => s.projectDelegationCheckpoint(withLeases(cp, [...cp.leases, worktreeLease]))).toThrow(/CHECK/);
    expect(dump(s)).toEqual(before);
    const attached: DelegationLeaseRow = { ...worktreeLease, sourceKind: 'attached' };
    expect(() => s.projectDelegationCheckpoint(withLeases(cp, [...cp.leases, attached])), 'attached is representable').not.toThrow();
  });

  describe('insertDelegationEvent', () => {
    it('inserts once and answers duplicate for the same evidence event, writing nothing the second time', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      expect(s.insertDelegationEvent(event(1))).toBe('inserted');
      expect(s.insertDelegationEvent(event(1))).toBe('duplicate');
      expect(s.insertDelegationEvent(event(2, { sessionId: 'lane-b-demo' }))).toBe('inserted');
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_events').get()).toEqual({ n: 2 });
    });

    it('stores the row as the model codec writes it', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      s.insertDelegationEvent(event(2, { eventKind: 'SubagentStart', observedAt: at(1) }));
      expect(s.db.prepare('SELECT eventId, journalSequence, journalDigest, acceptedAt, sessionId, parentIncarnation, claudeSessionId, eventKind, observedAt, payloadJson FROM delegation_events').get())
        .toEqual({ eventId: event(2).eventId, journalSequence: 2, journalDigest: event(2).journalDigest, acceptedAt: Date.parse(at(2)),
          sessionId: 'lane-a-demo', parentIncarnation: 'g1', claudeSessionId: 'cs-1', eventKind: 'SubagentStart',
          observedAt: Date.parse(at(1)), payloadJson: '{"v":1,"n":2}' });
    });

    it('does not call a CONFLICT a duplicate: the same eventId at another sequence, or another event at one sequence, throws', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      s.insertDelegationEvent(event(1));
      refused(() => s.insertDelegationEvent(event(1, { journalSequence: 2 })), 'event-conflict');
      refused(() => s.insertDelegationEvent(event(1, { payloadJson: '{"v":1,"n":99}' })), 'event-conflict');
      expect(() => s.insertDelegationEvent(event(2, { journalSequence: 1 }))).toThrow(/UNIQUE/);
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_events').get()).toEqual({ n: 1 });
    });

    it('needs the parent session in the projection: an event for an unknown session fails its foreign key', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      expect(() => s.insertDelegationEvent(event(1, { sessionId: 'nobody' }))).toThrow(/FOREIGN KEY/);
      expect(() => s.insertDelegationEvent(event(1, { parentIncarnation: 'g9' }))).toThrow(/FOREIGN KEY/);
    });

    it.each([
      ['an unknown event kind', { eventKind: 'Stop' as unknown as DelegationEventRow['eventKind'] }, 'bad-event'],
      ['an empty eventId', { eventId: '' }, 'bad-event'],
      ['a zero journal sequence', { journalSequence: 0 }, 'bad-event'],
      ['a fractional journal sequence', { journalSequence: 1.5 }, 'bad-event'],
      ['a short digest', { journalDigest: 'abc' }, 'bad-event'],
      ['a payload that is not JSON', { payloadJson: 'not json' }, 'bad-event'],
      ['a payload that is not an object', { payloadJson: '[1]' }, 'bad-event'],
      ['a malformed instant', { acceptedAt: 'yesterday' }, 'bad-instant'],
    ])('refuses %s before it touches the table', (_label, over, code) => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      refused(() => s.insertDelegationEvent(event(1, over as Partial<DelegationEventRow>)), code);
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_events').get()).toEqual({ n: 0 });
    });

    it('events enter SQLite only here: a projection over sessions and no events leaves the events table empty', () => {
      const { s, cp } = setup();
      s.projectDelegationCheckpoint(cp);
      s.projectDelegationCheckpoint(withLeaver(cp));
      s.projectDelegationCheckpoint(cp);
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_events').get()).toEqual({ n: 0 });
    });
  });

  describe('insertDelegationEvents and delegationEventStats — the batch port Task 8A drives', () => {
    const ev = (n: number, over: Partial<DelegationEventRow> = {}): DelegationEventRow => event(n, over);
    const live = () => {
      const t = traced(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
      const { s, cp, fixture: fx } = setup(0, t.db);
      s.projectDelegationCheckpoint(cp);
      t.execs.length = 0; t.failAt(null);
      return { t, s, cp, fx };
    };
    const stored = (s: CoordStore): Array<[number, string]> =>
      (s.db.prepare('SELECT journalSequence AS q, eventId AS e FROM delegation_events ORDER BY journalSequence').all() as Array<{ q: number; e: string }>).map((r) => [r.q, r.e]);

    it('reports inserted, duplicate and conflicting rows; a conflict never aborts the rows after it', () => {
      const { s } = live();
      const changed = ev(1, { payloadJson: '{"v":1,"n":999}' });                // the SAME eventId as ev(1), a different row
      const thief = ev(20, { journalSequence: 2 });                              // ANOTHER event on ev(2)'s journalSequence
      const batch = [ev(1), ev(2), ev(3), ev(1), changed, thief, ev(5, { sessionId: 'lane-b-demo' })];
      const r = s.insertDelegationEvents(batch);
      expect(r).toEqual({ inserted: 4, duplicate: 1, conflicts: [changed, thief] });
      expect(stored(s), 'ev(5) landed AFTER two conflicts; the conflicting rows did not').toEqual([[1, ev(1).eventId], [2, ev(2).eventId], [3, ev(3).eventId], [5, ev(5).eventId]]);
      // Again: everything is now a duplicate, and the two conflicts are conflicts still.
      expect(s.insertDelegationEvents(batch)).toEqual({ inserted: 0, duplicate: 5, conflicts: [changed, thief] });
      expect(stored(s)).toHaveLength(4);
    });

    it('finds a conflict against a row already stored, not only one inside the batch', () => {
      const { s } = live();
      s.insertDelegationEvent(ev(1));
      s.insertDelegationEvent(ev(2));
      const changed = ev(1, { claudeSessionId: 'cs-other' });
      const thief = ev(30, { journalSequence: 2 });
      expect(s.insertDelegationEvents([changed, thief, ev(3)])).toEqual({ inserted: 1, duplicate: 0, conflicts: [changed, thief] });
    });

    it('is ONE transaction for the whole list, however long; an empty list writes no row', () => {
      const { t, s } = live();
      s.insertDelegationEvents(Array.from({ length: 25 }, (_, k) => ev(k + 1)));
      expect(t.execs.filter((e) => e === 'BEGIN IMMEDIATE')).toHaveLength(1);
      expect(t.execs.filter((e) => e === 'COMMIT')).toHaveLength(1);
      expect(t.log.filter((w) => w.kind === 'insert' && w.table === 'delegation_events')).toHaveLength(25);
      const writesBefore = t.log.length;
      expect(s.insertDelegationEvents([])).toEqual({ inserted: 0, duplicate: 0, conflicts: [] });
      expect(t.log.length, 'the empty list wrote nothing').toBe(writesBefore);
      expect(stored(s)).toHaveLength(25);
    });

    it('goes through the same path as insertDelegationEvent: one row at a time, the verdicts agree', () => {
      const a = live(), b = live();
      const rows = [ev(1), ev(1), ev(2), ev(1, { payloadJson: '{"v":1,"n":7}' }), ev(40, { journalSequence: 2 }), ev(3, { sessionId: 'lane-b-demo' })];
      const verdicts = rows.map((row) => {
        try { return a.s.insertDelegationEvent(row); } catch (err) {
          if (err instanceof DelegationModelError && err.code === 'event-conflict') return 'conflict';
          if (err instanceof Error && /UNIQUE constraint failed: delegation_events\.journalSequence/.test(err.message)) return 'conflict';
          throw err;
        }
      });
      const batch = b.s.insertDelegationEvents(rows);
      expect(batch.inserted).toBe(verdicts.filter((v) => v === 'inserted').length);
      expect(batch.duplicate).toBe(verdicts.filter((v) => v === 'duplicate').length);
      expect(batch.conflicts).toEqual(rows.filter((_, i) => verdicts[i] === 'conflict'));
      expect(stored(b.s)).toEqual(stored(a.s));
    });

    it('rolls the WHOLE batch back and rethrows on a failure that is not a conflict (here an unknown session, mid-batch)', () => {
      const { t, s } = live();
      expect(() => s.insertDelegationEvents([ev(1), ev(2), ev(3, { sessionId: 'nobody' }), ev(4)])).toThrow(/FOREIGN KEY/);
      expect(stored(s), 'the two rows before the failure are not kept').toEqual([]);
      expect(t.execs.filter((e) => e === 'ROLLBACK')).toHaveLength(1);
      expect(s.insertDelegationEvents([ev(1), ev(2)]), 'the connection is not left inside a transaction').toEqual({ inserted: 2, duplicate: 0, conflicts: [] });
    });

    it('rolls the whole batch back on an injected fault at a row after conflicts and inserts', () => {
      const { t, s } = live();
      s.insertDelegationEvent(ev(9));
      const before = dump(s);
      t.failAt(2);                                                                // the third INSERT of the batch
      expect(() => s.insertDelegationEvents([ev(1), ev(9, { payloadJson: '{"v":1,"n":5}' }), ev(2), ev(3), ev(4)])).toThrow('injected fault');
      expect(dump(s)).toEqual(before);
    });

    it('refuses a malformed row BEFORE opening a transaction, writing nothing', () => {
      const { t, s } = live();
      refused(() => s.insertDelegationEvents([ev(1), ev(2, { eventKind: 'Stop' as unknown as DelegationEventRow['eventKind'] }), ev(3)]), 'bad-event');
      refused(() => s.insertDelegationEvents([ev(1), ev(2, { acceptedAt: 'yesterday' })]), 'bad-instant');
      expect(stored(s)).toEqual([]);
      expect(t.execs.filter((e) => /BEGIN/.test(e))).toEqual([]);
    });

    it('delegationEventStats: an empty table is {count: 0, maxSequence: null}, never 0 for the sequence', () => {
      const { s } = live();
      expect(s.delegationEventStats()).toEqual({ count: 0, maxSequence: null });
    });

    it('delegationEventStats counts the rows and names the highest journalSequence, wherever it sits', () => {
      const { s, fx } = live();
      s.insertDelegationEvents([ev(5), ev(100), ev(7, { sessionId: 'lane-b-demo' })]);
      expect(s.delegationEventStats()).toEqual({ count: 3, maxSequence: 100 });
      s.insertDelegationEvent(ev(101));
      expect(s.delegationEventStats()).toEqual({ count: 4, maxSequence: 101 });
      // A projection that removes a session removes its events, and the statistics follow.
      s.projectDelegationCheckpoint({ ...fx(0), sessions: fx(0).sessions.filter((x) => x.sessionId !== 'lane-b-demo'),
        attempts: fx(0).attempts.filter((x) => x.parentId !== 'lane-b-demo'), activities: fx(0).activities.filter((x) => x.parentId !== 'lane-b-demo'),
        leases: fx(0).leases.filter((x) => x.parentId !== 'lane-b-demo'), lineage: fx(0).lineage.filter((x) => x.parentId !== 'lane-b-demo') });
      expect(s.delegationEventStats()).toEqual({ count: 3, maxSequence: 101 });
    });

    it('the result type has one home: the L1 model, across the whole server tree. store.ts imports it from there and never from delegation-checkpoint.ts', () => {
      const here = path.dirname(fileURLToPath(import.meta.url));
      const root = path.join(here, '..', 'src');
      const src = (f: string): string => readFileSync(path.join(root, 'coord', f), 'utf8');
      // the TREE, not three files: every declaration of the type anywhere under server/src
      const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));
      const homes = walk(root).filter((f) => /(?:interface|type)\s+DelegationInsertEventsResult\b\s*[={<]/.test(readFileSync(f, 'utf8')));
      expect(homes.map((f) => path.relative(root, f))).toEqual([path.join('coord', 'delegation-model.ts')]);
      // D-8641: nor from any module of delegation-checkpoint.ts's program, so the pilot's moves cannot carry it a new importer
      for (const m of programMembers('server/src/coord/delegation-checkpoint.ts')) expect(src('store.ts'), m).not.toContain(path.basename(m, '.ts'));
      expect(src('store.ts')).toMatch(/type DelegationInsertEventsResult\b/);
    });
  });

  describe('the session-upsert projection (ruling R20): statement list, rollback and event isolation', () => {
    /** Four sessions in, three staying: the exact statement list of the replacement, with one session LEAVING. */
    const LEAVING_LIST = [
      'delete delegation_lineage', 'delete delegation_leases', 'delete delegation_events', 'delete delegation_attempts',
      'delete delegation_activities', 'delete delegation_sessions',
      ...Array<string>(3).fill('insert delegation_sessions'),
      ...Array<string>(3).fill('insert delegation_activities'),
      ...Array<string>(4).fill('insert delegation_attempts'),
      ...Array<string>(3).fill('insert delegation_leases'),
      ...Array<string>(6).fill('insert delegation_lineage'),
    ];
    /** No session leaves: no event is deleted, no session is deleted, and the sessions are upserted in place. */
    const STAYING_LIST = [
      'delete delegation_lineage', 'delete delegation_leases', 'delete delegation_attempts', 'delete delegation_activities',
      ...Array<string>(3).fill('insert delegation_sessions'),
      ...Array<string>(3).fill('insert delegation_activities'),
      ...Array<string>(4).fill('insert delegation_attempts'),
      ...Array<string>(3).fill('insert delegation_leases'),
      ...Array<string>(6).fill('insert delegation_lineage'),
    ];
    /** A traced store holding checkpoint A (variant 0 plus one session that B will not carry) and events for every session. */
    const stateA = () => {
      const t = traced(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
      const { s, fixture: fx } = setup(0, t.db);
      s.projectDelegationCheckpoint(withLeaver(fx(0)));
      const evSession = ['lane-a-demo', 'lane-a-demo', 'lane-b-demo', 'lane-c-demo', 'lane-c-demo'];
      evSession.forEach((sessionId, n) => {
        s.insertDelegationEvent(event(100 + n, { sessionId, parentIncarnation: 'g1' }));
      });
      return { t, s, fx };
    };

    it('the statement list is exact: leaving sessions’ events, then the leaving sessions, then an UPSERT of the sessions, and no event INSERT (W3-M72)', () => {
      const { t, s, fx } = stateA();
      t.failAt(null);
      s.projectDelegationCheckpoint(fx(1));
      expect(t.words(), 'one leaving session: its events are deleted before it, the others upserted in place').toEqual(LEAVING_LIST);
      expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(fx(1)));
      t.failAt(null);
      s.projectDelegationCheckpoint(fx(1));
      expect(t.words(), 'nothing leaves: no events delete, no sessions delete').toEqual(STAYING_LIST);
    });

    it('deletes a leaving session’s events through the delegation_events_by_parent index, once per leaving session', () => {
      const { t, s, fx } = stateA();
      t.failAt(null);
      s.projectDelegationCheckpoint(fx(1));
      const del = t.log.find((w) => w.kind === 'delete' && w.table === 'delegation_events')!;
      expect(del.sql).toMatch(/WHERE sessionId = \? AND parentIncarnation = \?/);
      const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${del.sql}`).all('lane-c-demo', 'g1') as Array<{ detail: string }>).map((r) => r.detail).join(' | ');
      expect(plan).toContain('delegation_events_by_parent');
      expect(plan, 'never a scan of the whole table').not.toMatch(/SCAN delegation_events\b(?! USING)/);
    });

    it('a fault at EVERY statement rolls the whole replacement back, byte for byte, and the next clean one lands (W3-M72)', () => {
      const { t, s, fx } = stateA();
      for (let i = 0; i < LEAVING_LIST.length; i++) {
        const before = dump(s);
        t.failAt(i);
        expect(() => s.projectDelegationCheckpoint(fx(1)), `fault at ${i} (${LEAVING_LIST[i]})`).toThrow('injected fault');
        expect(t.words()[i], 'the fault landed on the statement the list names').toBe(LEAVING_LIST[i]);
        expect(dump(s), `rolled back after a fault at ${i} (${LEAVING_LIST[i]})`).toEqual(before);
      }
      t.failAt(null);
      s.projectDelegationCheckpoint(fx(1));
      expect(t.words(), 'the clean replacement runs exactly the listed statements').toEqual(LEAVING_LIST);
      expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(fx(1)));
      expect((s.db.prepare("SELECT sessionId, count(*) AS n FROM delegation_events GROUP BY sessionId ORDER BY sessionId").all() as Array<{ sessionId: string; n: number }>)
        .map((r) => [r.sessionId, r.n])).toEqual([['lane-a-demo', 2], ['lane-b-demo', 1]]);
    }, 120_000);

    it('a fault at every statement of the NO-LEAVER replacement also leaves the previous projection untouched', () => {
      const { t, s, fx } = stateA();
      s.projectDelegationCheckpoint(fx(1));                                 // lane-c is gone; only staying sessions from here
      for (let i = 0; i < STAYING_LIST.length; i++) {
        const before = dump(s);
        t.failAt(i);
        expect(() => s.projectDelegationCheckpoint(fx(0)), `fault at ${i} (${STAYING_LIST[i]})`).toThrow('injected fault');
        expect(dump(s), `rolled back after a fault at ${i} (${STAYING_LIST[i]})`).toEqual(before);
      }
    }, 120_000);

    it('projecting the same checkpoint again is idempotent: every table, events included, is identical afterwards', () => {
      const { t, s, fx } = stateA();
      s.projectDelegationCheckpoint(fx(1));
      const once = dump(s);
      for (let n = 0; n < 3; n++) {
        t.failAt(null);
        s.projectDelegationCheckpoint(fx(1));
        expect(t.words()).toEqual(STAYING_LIST);
        expect(dump(s).delegation_events, 'the events table is byte for byte what it was, ids included').toEqual(once.delegation_events);
        expect(dump(s).delegation_sessions).toEqual(once.delegation_sessions);
        expect(dump(s).delegation_leases).toEqual(once.delegation_leases);
        expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(fx(1)));
      }
    });

    it('an incarnation change: the old incarnation (same sessionId) leaves with its events, the new one and every other session stay untouched', () => {
      const { s, fixture: fx } = setup();
      const before = fx(0);
      s.projectDelegationCheckpoint(before);
      // lane-a-demo restarted: g1 is replaced by g2. Everything g1 owned goes with it (it had children in every child table).
      const g1 = (x: { parentId: string; parentIncarnation: string }) => x.parentId === 'lane-a-demo' && x.parentIncarnation === 'g1';
      const after: DelegationCheckpointV1 = {
        ...before,
        sessions: before.sessions.filter((x) => !(x.sessionId === 'lane-a-demo' && x.parentIncarnation === 'g1')),
        activities: before.activities.filter((x) => !g1(x)), attempts: before.attempts.filter((x) => !g1(x)),
        leases: before.leases.filter((x) => !g1(x)), lineage: before.lineage.filter((x) => !g1(x)),
      };
      expect(before.sessions.map((x) => `${x.sessionId}/${x.parentIncarnation}`)).toEqual(['lane-a-demo/g1', 'lane-a-demo/g2', 'lane-b-demo/g1']);
      const evs: Array<[string, string, number]> = [['lane-a-demo', 'g1', 3], ['lane-a-demo', 'g2', 2], ['lane-b-demo', 'g1', 2]];
      let n = 100;
      for (const [sessionId, parentIncarnation, count] of evs) {
        for (let k = 0; k < count; k++) s.insertDelegationEvent(event(++n, { sessionId, parentIncarnation }));
      }
      s.db.exec('CREATE TEMP TABLE zz_session_deletes (sessionId TEXT, parentIncarnation TEXT)');
      s.db.exec('CREATE TEMP TRIGGER zz_watch_session_deletes BEFORE DELETE ON main.delegation_sessions '
        + 'BEGIN INSERT INTO zz_session_deletes VALUES (old.sessionId, old.parentIncarnation); END');
      const rowsOf = (sessionId: string, parentIncarnation: string) => ({
        events: s.db.prepare('SELECT * FROM delegation_events WHERE sessionId = ? AND parentIncarnation = ? ORDER BY id').all(sessionId, parentIncarnation),
        session: s.db.prepare('SELECT rowid AS r, * FROM delegation_sessions WHERE sessionId = ? AND parentIncarnation = ?').all(sessionId, parentIncarnation),
      });
      const g2Before = rowsOf('lane-a-demo', 'g2');
      const bBefore = rowsOf('lane-b-demo', 'g1');
      expect([g2Before.events.length, bBefore.events.length]).toEqual([2, 2]);

      s.projectDelegationCheckpoint(after);

      expect(s.db.prepare("SELECT count(*) AS n FROM delegation_events WHERE sessionId = 'lane-a-demo' AND parentIncarnation = 'g1'").get(), 'the old incarnation’s events go').toEqual({ n: 0 });
      expect(s.db.prepare("SELECT count(*) AS n FROM delegation_sessions WHERE sessionId = 'lane-a-demo' AND parentIncarnation = 'g1'").get()).toEqual({ n: 0 });
      expect(rowsOf('lane-a-demo', 'g2'), 'the new incarnation of the SAME sessionId: its row and its events are untouched').toEqual(g2Before);
      expect(rowsOf('lane-b-demo', 'g1'), 'another session: untouched').toEqual(bBefore);
      expect((s.db.prepare('SELECT sessionId, parentIncarnation FROM zz_session_deletes').all() as Array<{ sessionId: string; parentIncarnation: string }>)
        .map((r) => [r.sessionId, r.parentIncarnation]), 'only the old incarnation’s row was ever deleted').toEqual([['lane-a-demo', 'g1']]);
      expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(after));
      expect((s.db.prepare('SELECT count(*) AS n FROM delegation_events').get() as { n: number }).n).toBe(4);
    });

    it('upserts EVERY column of a staying session: a later checkpoint changes each of them in place, and only the leaving session is ever deleted', () => {
      const { s, fixture: fx } = setup();
      s.projectDelegationCheckpoint(withLeaver(fx(0)));
      // A witness inside SQLite, not a guess from row ids: every DELETE of a session row is recorded.
      s.db.exec('CREATE TEMP TABLE zz_session_deletes (sessionId TEXT, parentIncarnation TEXT)');
      s.db.exec('CREATE TEMP TRIGGER zz_watch_session_deletes BEFORE DELETE ON main.delegation_sessions '
        + 'BEGIN INSERT INTO zz_session_deletes VALUES (old.sessionId, old.parentIncarnation); END');
      const rowid = (id: string) => (s.db.prepare("SELECT rowid AS r FROM delegation_sessions WHERE sessionId = ? AND parentIncarnation = 'g1'").get(id) as { r: number }).r;
      const [a0, b0] = [rowid('lane-a-demo'), rowid('lane-b-demo')];
      s.projectDelegationCheckpoint(fx(1));
      expect((s.db.prepare('SELECT sessionId, parentIncarnation FROM zz_session_deletes').all() as Array<{ sessionId: string; parentIncarnation: string }>)
        .map((r) => [r.sessionId, r.parentIncarnation]), 'no staying session row was ever deleted').toEqual([['lane-c-demo', 'g1']]);
      const after = s.readDelegationProjection().sessions;
      expect(after).toEqual(projectionViewOfDelegationCheckpoint(fx(1)).sessions);
      const g1 = after.find((x) => x.sessionId === 'lane-a-demo' && x.parentIncarnation === 'g1')!;
      expect(g1).toMatchObject({ explicitIntentAt: at(11), effective: false, effectiveBasis: ['run-owner'], claudeSessionIds: ['cs-9'], firstObservedAt: at(1), lastObservedAt: at(25) });
      expect([rowid('lane-a-demo'), rowid('lane-b-demo')], 'updated in place, not deleted and re-inserted').toEqual([a0, b0]);
    });

    it('over a large events table a projection touches no event row of a staying session and removes exactly a leaving session’s events', () => {
      const { s, fixture: fx } = setup();
      s.projectDelegationCheckpoint(withLeaver(fx(0)));
      const per: Array<[string, string, number]> = [['lane-a-demo', 'g1', 3000], ['lane-a-demo', 'g2', 1500], ['lane-b-demo', 'g1', 3000], ['lane-c-demo', 'g1', 2500]];
      const cols = delegationEventCodec.columns;
      const ins = s.db.prepare(`INSERT INTO delegation_events (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
      let seq = 1000;
      tx(s.db, () => {
        for (const [sessionId, parentIncarnation, n] of per) {
          for (let k = 0; k < n; k++) {
            const row = delegationEventCodec.toDb(event(0, { sessionId, parentIncarnation, journalSequence: ++seq, eventId: delegationSha256Hex(`bulk-${seq}`),
              payloadJson: JSON.stringify({ v: 1, pad: 'x'.repeat(120), n: seq }) }));
            ins.run(...cols.map((c) => row[c]));
          }
        }
      });
      const staying = () => s.db.prepare("SELECT * FROM delegation_events WHERE sessionId != 'lane-c-demo' ORDER BY id").all();
      const before = staying();
      expect(before).toHaveLength(7500);
      const nonEventRows = (['delegation_lineage', 'delegation_leases', 'delegation_attempts', 'delegation_activities'] as const)
        .reduce((n, t) => n + (s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n, 0);
      const changes0 = (s.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
      s.projectDelegationCheckpoint(fx(1));
      const changes1 = (s.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
      expect(staying(), 'every staying event row is identical, ids and all').toEqual(before);
      expect(s.db.prepare("SELECT count(*) AS n FROM delegation_events WHERE sessionId = 'lane-c-demo'").get()).toEqual({ n: 0 });
      expect(s.db.prepare('SELECT count(*) AS n FROM delegation_events').get()).toEqual({ n: 7500 });
      // The connection counts every row a statement changed. Deleted: the four child tables and the leaver's 2500 events and
      // 1 session. Written: 3 upserted sessions and the four child tables again. Not one event of a staying session.
      const written = 3 + 3 + 4 + 3 + 6;
      expect(changes1 - changes0, 'rows changed by the whole projection').toBe(nonEventRows + 2500 + 1 + written);
    });
  });

  it('reads through typed readers: an unknown enum word, a malformed list or a wrong storage class is an unreadable row, never a cast', () => {
    const { s, cp } = setup();
    s.projectDelegationCheckpoint(cp);
    s.db.exec('PRAGMA ignore_check_constraints = ON');
    try {
      s.db.prepare("UPDATE delegation_activities SET executionState = 'running' WHERE upstreamId = 'agent-1'").run();
      expect(() => s.readDelegationProjection()).toThrowError(expect.objectContaining({ code: 'unreadable-row', message: expect.stringContaining('delegation_activities') }));
      s.projectDelegationCheckpoint(cp);
      s.db.prepare("UPDATE delegation_sessions SET effectiveBasisJson = 'not json' WHERE sessionId = 'lane-b-demo'").run();
      expect(() => s.readDelegationProjection()).toThrowError(expect.objectContaining({ code: 'unreadable-row', message: expect.stringContaining('delegation_sessions') }));
      s.projectDelegationCheckpoint(cp);
      s.db.prepare("UPDATE delegation_leases SET sourceKind = 'bash-worktree' WHERE project = 'project-b'").run();
      expect(() => s.readDelegationProjection()).toThrowError(expect.objectContaining({ code: 'unreadable-row', message: expect.stringContaining('delegation_leases') }));
      s.projectDelegationCheckpoint(cp);
      s.db.prepare("UPDATE delegation_attempts SET attemptedAt = 'soon' WHERE attemptId = 'attempt-1'").run();
      expect(() => s.readDelegationProjection()).toThrowError(expect.objectContaining({ code: 'unreadable-row' }));
    } finally {
      s.db.exec('PRAGMA ignore_check_constraints = OFF');
    }
    s.projectDelegationCheckpoint(cp);
    expect(s.readDelegationProjection()).toEqual(projectionViewOfDelegationCheckpoint(cp));
  });

  it('adds exactly nine delegation methods: no health reader, no intent writer, the compare-and-swap delta projection as the one per-row updater, and wave 4\'s one run read, retention count and range delete', () => {
    // wave 4 (PR1 Task 1.3): `delegationRunStamps` reads RUNS (the frame's R9 stamps), never a delegation table
    expect(Object.getOwnPropertyNames(CoordStore.prototype).filter((n) => /delegation/i.test(n)).sort())
      .toEqual(['countDelegationEventsAtOrBelow', 'delegationEventStats', 'delegationRunStamps', 'deleteDelegationEventsBetween', 'insertDelegationEvent', 'insertDelegationEvents', 'projectDelegationCheckpoint', 'projectDelegationCheckpointChanges', 'readDelegationProjection']);
  });
});

describe('CoordStore: programs', () => {
  it('reads a programs.state token this build does not know as `unknown`, never as a raw string (found in a later Task 3 review, D-27)', () => {
    // `programs()`'s OWN `isProgramState` guard (store.ts, formerly :179) was
    // pinned nowhere — D-8's closing note (plan:88) and schema.ts's header
    // both say the gap is shut on the strength of the guard existing, but a
    // green suite that cannot tell the guard from `r.state as ProgramState`
    // is not the mechanism that record claims (shared/api.ts:1623: "a
    // comment is a request and a red suite is a mechanism").
    const s = store();
    openRun(s);
    s.db.prepare('UPDATE programs SET state = ? WHERE slug = ?').run('archived', 'build4');
    expect(s.programs()).toEqual([{ slug: 'build4', title: 'Transcript surface', state: 'unknown' }]);
  });

  it('resolves run-less coordinator mail over the programme that SHOWS Active, and an Idle one stops counting (D-26, programme lifecycle W1)', () => {
    // D-26's wedge (two `active` rows forever) is now answered by the derived lifecycle (D-8984, D-8985): a programme whose
    // last run closed shows Idle, not Active, so it stops counting without any stored retirement (D-51 is gone).
    const s = store();
    const a = s.openRun({ program: 'p1', title: 'Program one', programmeTitle: 'Program one', project: 'ccrc-pwa',
                wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordA' }) as { id: number };
    expect(s.soleActiveCoordinator()).toBeNull();                 // Open: nothing dispatched yet
    expect(s.advance(a.id, 'dispatched', 'coordinator').ok).toBe(true);
    expect(s.soleActiveCoordinator()).toBe('ccrc-pwa-coordA');

    const b = s.openRun({ program: 'p2', title: 'Program two', project: 'ccrc-pwa',
                wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordB' }) as { id: number };
    expect(s.advance(b.id, 'dispatched', 'coordinator').ok).toBe(true);
    expect(s.soleActiveCoordinator()).toBeNull();          // two Active programmes: ambiguous

    expect(s.closeRun({ runId: a.id, finalState: 'done', causedBy: 'coordinator', handoffCommit: null, program: 'p1', viaClosing: true }))
      .toMatchObject({ ok: true });
    expect(s.programs()).toContainEqual({ slug: 'p1', title: 'Program one', state: 'active' });   // stored live: shows Idle
    expect(s.soleActiveCoordinator()).toBe('ccrc-pwa-coordB');   // p2 is the sole Active programme
  });

  it('resolves \'coordinator\' to the NAMED RUN\'s own claim when a runId is given (fix-round finding 6) — zero coverage anywhere in the tree before this', () => {
    // Every prior test of `resolveCoordinator` called it with `null` only
    // (`coord-store.test.ts:354/199/203`, above) — the `runId !== null` arm
    // ("the run's own claim", `store.ts`'s own docstring) had no test
    // anywhere, and `routes.ts:185`'s `toId === 'coordinator' ?
    // coord.resolveCoordinator(runId) : toId` is the only caller outside this
    // file. Two programs, each claimed by a DIFFERENT session, so a mutant
    // that ignored `runId` and fell through to the ambiguous `null` path (or
    // that returned the wrong program's claim) is distinguishable.
    const s = store();
    const a = s.openRun({ program: 'pA', title: 'A', project: 'ccrc-pwa',
      wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordA' }) as { id: number };
    const b = s.openRun({ program: 'pB', title: 'B', project: 'ccrc-pwa',
      wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordB' }) as { id: number };
    expect(coordinatorOfRun(s, a.id)).toBe('ccrc-pwa-coordA');
    expect(coordinatorOfRun(s, b.id)).toBe('ccrc-pwa-coordB');
    expect(coordinatorOfRun(s, 4242)).toBeNull();   // no such run — absent, not ambiguous
  });

  it('setDeliveryEnvelope overwrites a delivery\'s stored envelope in place, without touching mailId/toId/state', () => {
    // The second half of the mail-id/delivery-id fix (fix-round finding 5 /
    // D-41): the ingress route inserts a delivery with a placeholder
    // envelope, THEN calls this once it can name the delivery's own id.
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '');
    s.setDeliveryEnvelope(d.id, `<mail>id ${d.id}</mail>`);
    const [row] = s.dueDeliveries(Date.now(), 60_000);
    expect(row).toMatchObject({ id: d.id, mailId: mail.id, envelope: `<mail>id ${d.id}</mail>` });
    expect(s.delivery(d.id)).toMatchObject({ toId: 'ccrc-pwa-quiet-mesa', state: 'queued' });
  });

  // D-1409. The last delivery-row writer with a bare `WHERE id = ?`.
  // Unreachable on a terminal row today — both call sites run inside the same
  // `tx()` as the `queueDelivery` that created the row, and `tx` is
  // BEGIN IMMEDIATE over a synchronous DatabaseSync — so this test drives the
  // method DIRECTLY, which is the only way the refusal arms can be reached at
  // all. That is the point: the guard is free here, and a free guard that is
  // also measured is one fewer exception in the audit.
  //
  // Split into TWO `it`s, one per member of the terminal pair, rather than one
  // test asserting both. The guard excludes a TWO-member list, so narrowing it
  // to either single member leaves the OTHER arm's refusal working — and inside
  // a single `it` vitest aborts at the first failing assertion, which makes the
  // two narrowings indistinguishable from each other and from a wholly broken
  // method. One `it` per arm makes each narrowing red exactly one test and
  // leave the other GREEN as its own positive control. Measured, not assumed
  // (Step 5); it is the hole Task 22 shipped and had to fix in a second round.
  it('setDeliveryEnvelope refuses a REJECTED row, and says which refusal it is', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>original</mail>');

    // The positive control FIRST, so the refusals below cannot pass on a method
    // that writes nothing.
    expect(s.setDeliveryEnvelope(d.id, '<mail>stamped</mail>')).toEqual({ ok: true });
    expect(s.deliveryEnvelope(d.id)?.envelope).toBe('<mail>stamped</mail>');

    s.rejectDelivery(d.id, 'undeliverable', MAIL_RUN_CLOSED_ERROR);
    // `rejectDelivery` returns `void` and carries a terminality guard of its
    // own, so a park it DECLINED is invisible at this call site. Assert the
    // fixture reached the state it names — without this line a declined park
    // degrades the test below into a second copy of the `queued` positive
    // control above, silently.
    expect(s.delivery(d.id)?.state).toBe('rejected');

    expect(s.setDeliveryEnvelope(d.id, '<mail>too late</mail>'))
      .toEqual({ ok: false, why: 'terminal', state: 'rejected' });
    expect(s.deliveryEnvelope(d.id)?.envelope).toBe('<mail>stamped</mail>');

    // …and an id that names no row is a DIFFERENT answer, not the same one:
    // "there is nothing here" and "there is something here and it is finished"
    // are two conditions a caller handles differently.
    expect(s.setDeliveryEnvelope(999_999, '<mail>nowhere</mail>'))
      .toEqual({ ok: false, why: 'absent' });
  });

  it('setDeliveryEnvelope refuses an ACKED row too — the terminal pair\'s OTHER member', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>original</mail>');

    // This arm's own positive control, so its refusal below cannot pass on a
    // method that writes nothing.
    expect(s.setDeliveryEnvelope(d.id, '<mail>stamped</mail>')).toEqual({ ok: true });
    expect(s.deliveryEnvelope(d.id)?.envelope).toBe('<mail>stamped</mail>');

    // `markAcked` carries its own terminality guard and NAMES its refusal when
    // it declines (D-1410). Both halves are asserted — its answer AND the row's
    // state — because the answer alone is the setter's report of what it did,
    // not a reading of the row this test then hands to the method under test.
    expect(s.markAcked(d.id, Date.now())).toEqual({ ok: true, state: 'acked' });
    expect(s.delivery(d.id)?.state).toBe('acked');

    expect(s.setDeliveryEnvelope(d.id, '<mail>too late</mail>'))
      .toEqual({ ok: false, why: 'terminal', state: 'acked' });
    expect(s.deliveryEnvelope(d.id)?.envelope).toBe('<mail>stamped</mail>');
  });
});

describe('the disaster-recovery path (spec:82-85)', () => {
  it('reconstructs a representative program from the ledger, the registry and .prhistory', () => {
    // The DATABASE IS THE ONE THING NOT AVAILABLE. This drill proves the three
    // surviving artefacts carry enough: the ledger names the program and its
    // waves, the registry names the workspace/branch/hold, and .prhistory names
    // the PR lineage. It asserts the REBUILT run rows, so a future column that
    // cannot be reconstructed fails here and has to justify itself.
    //
    // The wave/state/handoffCommit triple below is NOT the whole contract:
    // `reconstruct`'s own docstring names further judgment calls this test
    // must also pin, or nothing stops them silently regressing (found in
    // Task 3 review, finding 5) — binding sessionId/workspace/branch to
    // null, or leaving `dispatchedAt` unbound for the `working` wave, both
    // used to pass every assertion that used to be here.
    const s = store();
    const before = Date.now();
    const rebuilt = s.reconstruct({
      ledger: {
        slug: 'build4', title: 'Transcript surface',
        waves: [{ wave: 1, of: 5, handoffCommit: 'a'.repeat(40) }, { wave: 2, of: 5, handoffCommit: null }],
      },
      registry: { sessionId: 'ccrc-pwa-quiet-mesa', project: 'ccrc-pwa',
                  workspace: 'quiet-mesa', branch: 'ws/quiet-mesa',
                  held: 'program:build4 wave:2/5' },
      prHistory: [{ pr: 31, branch: 'ws/quiet-mesa', phase: 'merged', recordedAt: 1 }],
    });
    const after = Date.now();
    expect(rebuilt.map((r) => [r.wave, r.state, r.handoffCommit])).toEqual([
      [1, 'done', 'a'.repeat(40)],
      [2, 'working', null],
    ]);
    // Judgment call 1 (registry-derived triple): shared by EVERY wave.
    for (const r of rebuilt) {
      expect(r.sessionId).toBe('ccrc-pwa-quiet-mesa');
      expect(r.workspace).toBe('quiet-mesa');
      expect(r.branch).toBe('ws/quiet-mesa');
      expect(r.resumed).toBe(false);
      expect(r.openedAt).toBeGreaterThanOrEqual(before);
      expect(r.openedAt).toBeLessThanOrEqual(after);
    }
    // Judgment call 3 (fix, found in Task 3 review): `dispatchedAt` is bound
    // ONLY for the wave that actually holds a live session — otherwise a
    // rebuilt live run is invisible to `capsUsage().running` no matter its
    // state (see the dedicated test below).
    expect(rebuilt[0]!.dispatchedAt).toBeNull();
    expect(rebuilt[1]!.dispatchedAt).toBe(rebuilt[1]!.openedAt);

    // Judgment call 2 (.prhistory folds onto the last DONE wave only).
    expect(okRun(s.run(rebuilt[1]!.id))!.prLineage).toEqual([]);       // wave 2 has retired no PR yet
    expect(okRun(s.run(rebuilt[0]!.id))!.prLineage).toEqual([
      { pr: 31, branch: 'ws/quiet-mesa', phase: 'merged', recordedAt: 1 },
    ]);
  });

  it('marks the last wave `failed`, not `working`, when the workspace is no longer held — plan Step-4 rule 2 (D-11)', () => {
    // reconstruct review: the shipped code derived state purely from
    // `handoffCommit !== null`, never reading `registry.held` at all — so this
    // test would have passed with `held: null` byte-identically to the test
    // above passing with a hold, before the fix. That was the whole gap: the
    // rule the plan pins is exactly "a held workspace with no handoff commit
    // is working" — silence on the unheld case was read as "still working"
    // instead of "nothing backs this any more".
    const s = store();
    const rebuilt = s.reconstruct({
      ledger: {
        slug: 'build5', title: 'Another program',
        waves: [{ wave: 1, of: 2, handoffCommit: 'b'.repeat(40) }, { wave: 2, of: 2, handoffCommit: null }],
      },
      registry: { sessionId: 'ccrc-pwa-still-fen', project: 'ccrc-pwa',
                  workspace: 'still-fen', branch: 'ws/still-fen', held: null },
      prHistory: [],
    });
    expect(rebuilt.map((r) => [r.wave, r.state])).toEqual([[1, 'done'], [2, 'failed']]);
  });

  it('stays claimable exactly once after a reconstruction — a rebuilt program\'s NULL claimedBy must not disarm the guard (D-12)', () => {
    // openRun review: `reconstruct` inserts every rebuilt run with
    // `claimedBy = NULL` (it cannot know who will resume the program), and
    // the ORIGINAL guard query read the absolute first run row regardless of
    // whether it was ever claimed — so after a rebuild the lowest-id row's
    // NULL disarmed the one-coordinator refusal for good. Two coordinators
    // could then both "successfully" open the same program.
    const s = store();
    s.reconstruct({
      ledger: { slug: 'build6', title: 'Recovered', waves: [{ wave: 1, of: 1, handoffCommit: null }] },
      registry: { sessionId: 'ccrc-pwa-quiet-mesa', project: 'ccrc-pwa',
                  workspace: 'quiet-mesa', branch: 'ws/quiet-mesa',
                  held: 'program:build6 wave:1/1' },
      prHistory: [],
    });
    // Programme lifecycle W1 (R11 rule 8): `reconstruct` binds no coordinator, and a run never takes a free programme;
    // the operator's hand-over (W2) gives it one. Here the binding is written as that hand-over would leave it.
    expect(s.openRun({ program: 'build6', title: 'Recovered', project: 'ccrc-pwa',
                       wave: 2, waveOf: 1, claimedBy: 'ccrc-pwa-coordinator' })).toMatchObject({ refused: 'not-your-programme' });
    s.db.prepare("UPDATE programs SET coordinator = 'ccrc-pwa-coordinator' WHERE slug = 'build6'").run();
    const a = s.openRun({ program: 'build6', title: 'Recovered', project: 'ccrc-pwa',
                          wave: 2, waveOf: 1, claimedBy: 'ccrc-pwa-coordinator' });
    expect(a).toMatchObject({ program: 'build6' });
    expect(s.openRun({ program: 'build6', title: 'Recovered', project: 'ccrc-pwa',
                       wave: 3, waveOf: 1, claimedBy: 'ccrc-pwa-other' }))
      .toMatchObject({ refused: 'claimed-by-another', by: 'ccrc-pwa-coordinator' });
  });

  it('counts a rebuilt `working` run against the cap — a reconstructed live session must not be invisible to capsUsage (found in Task 3 review)', () => {
    // reconstruct review: `dispatchedAt` was never bound on ANY rebuilt run,
    // so `capsUsage().running`'s `dispatchedAt IS NOT NULL` predicate (D-13)
    // could not count this wave no matter its state — after a disaster
    // rebuild, a coordinator resuming this program would see `running: 0`
    // against a live session and be free to dispatch a full
    // `maxConcurrentWorkers` on top of it.
    const s = store();
    s.reconstruct({
      ledger: { slug: 'build7', title: 'Recovered live wave', waves: [{ wave: 1, of: 1, handoffCommit: null }] },
      registry: { sessionId: 'ccrc-pwa-quiet-mesa', project: 'ccrc-pwa',
                  workspace: 'quiet-mesa', branch: 'ws/quiet-mesa',
                  held: 'program:build7 wave:1/1' },
      prHistory: [],
    });
    expect(s.capsUsage().running).toBe(1);
  });

  it('does NOT count a rebuilt `failed` (unheld) run against the cap — no live session backs it', () => {
    const s = store();
    s.reconstruct({
      ledger: { slug: 'build8', title: 'Recovered, unheld', waves: [{ wave: 1, of: 1, handoffCommit: null }] },
      registry: { sessionId: 'ccrc-pwa-still-fen', project: 'ccrc-pwa',
                  workspace: 'still-fen', branch: 'ws/still-fen', held: null },
      prHistory: [],
    });
    expect(s.capsUsage().running).toBe(0);
  });
});

describe('CoordStore: mail delivery replay (spec:174-180)', () => {
  it('reads a mail_deliveries.state token this build does not know as `unknown`, never as a raw string (found in a later Task 3 review, D-27)', () => {
    // `delivery()`'s OWN `isMailDeliveryState` guard (store.ts, formerly
    // :332) was pinned nowhere: mail-routes.test.ts's one assertion on this
    // method reads a genuinely-'queued' row, which `row.state as
    // MailDeliveryState` would return identically — not discriminating.
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.db.prepare('UPDATE mail_deliveries SET state = ? WHERE id = ?').run('archiving', d.id);
    expect(s.delivery(d.id)).toMatchObject({ state: 'unknown' });
  });

  it('dueDeliveries: queued is due at nextAttemptAt; delivered replays after replayMs; acked never returns (D-10)', () => {
    // dueDeliveries review: the shipped WHERE clause matched only
    // `state = 'queued'`, so once `markDelivered` moved a row to `delivered`
    // nothing in the file could ever select it again — replay-until-ack
    // (spec:174-177) was structurally impossible, and no test in this file
    // touched a mail method before this fix.
    const s = store();
    const now = 1_000_000_000_000;
    const replayMs = 600_000;
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');

    expect(s.dueDeliveries(now, replayMs).map((x) => x.id)).toEqual([d.id]);

    s.markDelivered(d.id, now);
    expect(s.dueDeliveries(now, replayMs)).toEqual([]);                        // just delivered
    expect(s.dueDeliveries(now + replayMs - 1, replayMs)).toEqual([]);         // inside the window
    expect(s.dueDeliveries(now + replayMs, replayMs).map((x) => x.id)).toEqual([d.id]); // due again

    // The UserPromptSubmit edge re-dates the clock from ingestedAt, not
    // deliveredAt (spec:178-180).
    s.markIngested(d.id, now + 100);
    expect(s.dueDeliveries(now + replayMs, replayMs)).toEqual([]);
    expect(s.dueDeliveries(now + 100 + replayMs, replayMs).map((x) => x.id)).toEqual([d.id]);

    s.markAcked(d.id, now + 100 + replayMs);
    expect(s.dueDeliveries(now + 100 + replayMs, replayMs)).toEqual([]);       // acked is never due
  });

  it('dueDeliveries: a REPLAY\'s own markDelivered advances the due-clock past a stale ingestedAt — MAX, not COALESCE (review findings 2/6)', () => {
    // The pre-fix bug: the replay arm read COALESCE(ingestedAt, deliveredAt),
    // so once `markIngested` had EVER written a value, that value was picked
    // forever and a later successful REPLAY's own fresh `markDelivered` call
    // — which never touches `ingestedAt` — was silently ignored. The clock
    // froze at the first ingested edge, and every replay after that one was
    // due again almost immediately, spaced only by the caller's
    // MAIL_COOLDOWN_MS instead of the intended `replayMs`.
    const s = store();
    const now = 1_000_000_000_000;
    const replayMs = 600_000;
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');

    s.markDelivered(d.id, now);                    // first delivery: deliveredAt = now
    s.markIngested(d.id, now + 599_000);            // the UserPromptSubmit edge, well inside the window

    // The row replays successfully later (a FRESH markDelivered call):
    const replayAt = now + replayMs + 1_000;
    s.markDelivered(d.id, replayAt);                // deliveredAt advances; ingestedAt is untouched

    // Under the old COALESCE, the clock would still read the STALE ingestedAt
    // (now + 599_000), so `now + 599_000 + replayMs` — already in the past
    // relative to `replayAt` — would make the row due again immediately.
    expect(s.dueDeliveries(replayAt, replayMs)).toEqual([]);                        // just replayed
    expect(s.dueDeliveries(replayAt + replayMs - 1, replayMs)).toEqual([]);         // inside the window
    expect(s.dueDeliveries(replayAt + replayMs, replayMs).map((x) => x.id)).toEqual([d.id]); // due, from the REPLAY
  });

  it('deliveredUnacked: every delivered row regardless of replay timing, and none once acked or still queued (review finding 3)', () => {
    const s = store();
    const now = 1_000_000_000_000;
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>still queued</mail>');
    const delivered = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>delivered</mail>');
    s.markDelivered(delivered.id, now);
    const acked = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>acked</mail>');
    s.markDelivered(acked.id, now);
    s.markAcked(acked.id, now + 1);

    // A `delivered` row appears here EVEN THOUGH it is nowhere near due for
    // replay yet — the whole point (review finding 3): the caller must be
    // able to sample the ingestion edge long before `dueDeliveries` would
    // ever select the row.
    expect(s.deliveredUnacked().map((x) => x.id)).toEqual([delivered.id]);
  });

  it('backs off a replay the same way it backs off a first attempt — the replay arm gates on nextAttemptAt too (found in Task 3 review)', () => {
    // dueDeliveries review: the replay arm (`state = 'delivered' AND
    // COALESCE(ingestedAt, deliveredAt) + replayMs <= now`) never read
    // `nextAttemptAt`, so a `backOff` call on an already-delivered row was
    // written and then never read — the row was re-selected on the very next
    // sweep regardless of the spacing `backOff` had just written. This is
    // the negative case: a delivery that is due for replay, fails to inject
    // (e.g. `draft-present`), backs off, and must not be due again until its
    // new `nextAttemptAt`.
    const s = store();
    const now = 1_000_000_000_000;
    const replayMs = 600_000;
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.markDelivered(d.id, now);

    const dueAt = now + replayMs;
    expect(s.dueDeliveries(dueAt, replayMs).map((x) => x.id)).toEqual([d.id]);  // due for replay

    s.backOff(d.id, 'draft-present', dueAt + 30_000);
    expect(s.dueDeliveries(dueAt + 1_000, replayMs)).toEqual([]);               // backed off: not due
    expect(s.dueDeliveries(dueAt + 30_000, replayMs).map((x) => x.id)).toEqual([d.id]); // due again
  });

  // Registry ladder (architecture doc, increment 1's second half): `backOff`'s
  // fourth argument. `attempts` is SEND-FAILURE budget — `sweepMail`'s own
  // "recipient found but unmeasurable" branch never even reaches a send
  // attempt, so it must not ratchet toward the SAME park ceiling a genuine
  // failure does. Every EXISTING caller (the test right above this one, and
  // `watch.ts`'s own two ordinary-failure call sites) omits the argument and
  // must see the OLD, unchanged behaviour — that is what the first case below
  // pins; the second is the new one.
  it('backOff bumps attempts by default (countsAsAttempt omitted) but NOT when countsAsAttempt is false', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: null, kind: 'status', subject: 'wave-brief', body: 'go', artifacts: [] });
    const a = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.backOff(a.id, 'recipient not in registry', 1_000);
    expect(s.dueDeliveries(1_000, 600_000).find((d) => d.id === a.id)?.attempts).toBe(1);

    const b = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.backOff(b.id, 'registry row listed but unreadable (registry-unmeasurable)', 1_000, false);
    expect(s.dueDeliveries(1_000, 600_000).find((d) => d.id === b.id)?.attempts).toBe(0);

    // Both still write lastError/nextAttemptAt regardless of the flag — only
    // the counter is gated.
    const row = (id: number) => s.db.prepare('SELECT lastError, nextAttemptAt FROM mail_deliveries WHERE id = ?')
      .get(id) as { lastError: string; nextAttemptAt: number };
    expect(row(a.id)).toEqual({ lastError: 'recipient not in registry', nextAttemptAt: 1_000 });
    expect(row(b.id)).toEqual({ lastError: 'registry row listed but unreadable (registry-unmeasurable)', nextAttemptAt: 1_000 });
  });

  it('markDelivered/rejectDelivery refuse to reopen an already-parked row — a send in flight when a ' +
     'close commits the park must not un-park it (scoped-verify R1)', () => {
    // The interleaving the verifier reproduced: `sweepMail` reads a row
    // (state='queued'), starts `await sendPrompt(...)`, and — before that
    // resolves — `POST /api/runs/:id/close` commits in a SEPARATE request,
    // parking this run's own outstanding mail via `cancelOutstandingDeliveries`
    // (the same write `closeRun`'s own transaction performs). The in-flight
    // send then resolves `ok`, and the sweep's own `markDelivered` call lands
    // AFTER the park. Before this fix, `markDelivered`'s guard was only
    // `state != 'acked'`, so it overwrote the park unconditionally, leaving
    // the row self-contradictory (`state='delivered'`, `rejectCode`
    // non-null) and — via `dueDeliveries`'s replay arm — eligible to replay
    // wave N's mail into wave N+1's freshly `/clear`-ed context, exactly the
    // harm `cancelOutstandingDeliveries` exists to prevent.
    const s = store();
    const now = 1_000_000_000_000;
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');

    // The close commits first — the same write `cancelOutstandingDeliveries`
    // performs from inside `closeRun`'s own transaction.
    s.cancelOutstandingDeliveries(r.id);
    const rowAfterClose = () => s.db.prepare(
      'SELECT state, rejectCode, lastError FROM mail_deliveries WHERE id = ?',
    ).get(d.id) as { state: string; rejectCode: string | null; lastError: string | null };
    expect(rowAfterClose()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', lastError: 'run closed' });

    // The in-flight send now resolves `ok` and the sweep calls markDelivered
    // — the park must survive it, byte for byte.
    s.markDelivered(d.id, now);
    expect(rowAfterClose()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', lastError: 'run closed' });
    // Never re-enters the replay arm — `dueDeliveries` must not select it no
    // matter how far the clock advances.
    expect(s.dueDeliveries(now + 10_000_000, 1).map((x) => x.id)).not.toContain(d.id);

    // Symmetric guard on rejectDelivery: a SECOND, later park racing the same
    // row (e.g. sweepMail's own replay-ceiling or reaped-recipient park,
    // resolving after this one already landed) must not clobber the FIRST
    // park's own recorded reason either.
    s.rejectDelivery(d.id, 'undeliverable', 'replayed without ack past the replay ceiling');
    expect(rowAfterClose()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', lastError: 'run closed' });
  });

  it('backOff refuses to clobber an already-parked row\'s recorded reason — a send failure resolving ' +
     'after a close-time park must not overwrite it (scoped-verify H1)', () => {
    // The sibling gap to the R1 test above: `backOff` is the SWEEP's own
    // send-failure path, on the identical delayed timeline `markDelivered`
    // races against — before this fix it carried no guard at all
    // (`WHERE id = ?`), so a `sendPrompt` in flight when a close's own
    // `cancelOutstandingDeliveries` parked the row could still resolve
    // `error` afterwards and bump `attempts`/overwrite `lastError` on a row
    // already terminally `rejected`. `state`/`rejectCode` never move (only
    // `rejectDelivery` writes them), so the harm is a wrong `lastError` on a
    // closed row, not a resurrected replay — guarded anyway, for the same
    // reason every other writer of this column now is.
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');

    s.cancelOutstandingDeliveries(r.id);   // the close-time park, as in R1
    const row = () => s.db.prepare(
      'SELECT state, rejectCode, lastError, attempts FROM mail_deliveries WHERE id = ?',
    ).get(d.id) as { state: string; rejectCode: string | null; lastError: string | null; attempts: number };
    expect(row()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', lastError: 'run closed', attempts: 0 });

    // The in-flight send now resolves an ERROR and the sweep calls backOff —
    // the park's own reason and attempt count must survive it, byte for byte.
    s.backOff(d.id, 'verify-failed', Date.now() + 30_000);
    expect(row()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', lastError: 'run closed', attempts: 0 });
  });

  it('markAcked refuses to reopen an already-parked row — a late ack racing a close-time park must not ' +
     'flip it back to acked (scoped-verify H2)', () => {
    // `markAcked` read-before-wrote only `state === 'acked'`, so an ack
    // landing after `cancelOutstandingDeliveries` (or a replay-ceiling/
    // reaped-recipient park) already committed flipped the row to
    // `{state:'acked', rejectCode:'undeliverable'}` — self-contradictory,
    // and the exact case `markDelivered`'s own docstring already claimed
    // this method covered ("`acked` and `rejected` are this build's only two
    // states a concurrent writer must never reopen... `markAcked` itself
    // refuses a terminal row in its own `WHERE` for the identical reason")
    // before this fix made that claim true.
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');

    s.cancelOutstandingDeliveries(r.id);   // the close-time park
    const row = () => s.db.prepare(
      'SELECT state, rejectCode, ackedAt FROM mail_deliveries WHERE id = ?',
    ).get(d.id) as { state: string; rejectCode: string | null; ackedAt: number | null };
    expect(row()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', ackedAt: null });

    // The late ack lands after the park — `markAcked` must refuse it and say
    // so honestly, and since D-1410 say WHICH refusal it is: `why: 'parked'`,
    // carrying the park's own reason, NOT the `'already-acked'` a double ack
    // gives. The two used to be one `false`.
    const landed = s.markAcked(d.id, Date.now());
    expect(landed).toEqual({ ok: false, why: 'parked', state: 'rejected', lastError: MAIL_RUN_CLOSED_ERROR });
    expect(row()).toMatchObject({ state: 'rejected', rejectCode: 'undeliverable', ackedAt: null });
  });

  // Orchestrator ruling I2, part (b): the ONE named exception to the H2 guard
  // just above. Unlike a LATE ack racing a park (nothing racing here — the
  // park is long since committed and the caller is asking, explicitly, to
  // ack an abandoned message), this is the recipient finally seeing it —
  // exactly what "acked" means — and the row it leaves behind still carries
  // its park history in `lastError`, an honest record of both things that
  // happened to it.
  it('markAcked accepts an EXPLICIT ack of the replay-ceiling park specifically — the one abandoned row a recipient can finally clear (I2(b))', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: r.id, kind: 'status', subject: 'wave-brief', body: 'go',
                                artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.rejectDelivery(d.id, 'undeliverable', 'replayed without ack past the replay ceiling');

    const at = Date.now();
    const landed = s.markAcked(d.id, at);
    expect(landed).toEqual({ ok: true, state: 'acked' });
    // The park history survives IN the now-acked row (I2(b)'s own text: "the
    // resulting row … is the honest record") — `lastError` is untouched,
    // only `state`/`ackedAt` move.
    expect(s.db.prepare('SELECT state, rejectCode, lastError, ackedAt FROM mail_deliveries WHERE id = ?')
      .get(d.id)).toEqual({ state: 'acked', rejectCode: 'undeliverable',
        lastError: 'replayed without ack past the replay ceiling', ackedAt: at });

    // Idempotent the same way an ordinary ack is: a second call refuses with
    // `why: 'already-acked'`, never re-applies. Note the row it reads is now
    // `state:'acked'` — the park it was is spent, so this refusal is the
    // ordinary double-ack one and not `'parked'` (D-1410).
    expect(s.markAcked(d.id, at + 1)).toEqual({ ok: false, why: 'already-acked', state: 'acked' });
  });

  // The exception is NARROW — exact match on BOTH `rejectCode` AND
  // `lastError`, never a bare `state === 'rejected'` widened to admit every
  // park (the mutant the ruling names explicitly: "widen the markAcked
  // exception to ALL rejected rows"). A DIFFERENT `rejectCode:'undeliverable'`
  // park (the never-delivered `MAIL_MAX_ATTEMPTS` ceiling, or the
  // `enter-ignored` terminal park — both `watch.ts` writes with this same
  // code but a different `lastError`) must stay refused exactly like the
  // `'run closed'` case the H2 test above already pins.
  it('markAcked still refuses a DIFFERENT rejectCode:\'undeliverable\' park — only the exact replay-ceiling lastError qualifies', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                                runId: null, kind: 'status', subject: 'wave-brief', body: 'go', artifacts: [] });
    const d = s.queueDelivery(mail.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    s.rejectDelivery(d.id, 'undeliverable', 'enter-ignored');   // same code, different reason

    expect(s.markAcked(d.id, Date.now())).toEqual({ ok: false, why: 'parked', state: 'rejected', lastError: 'enter-ignored' });
    expect(s.db.prepare('SELECT state, ackedAt FROM mail_deliveries WHERE id = ?').get(d.id))
      .toEqual({ state: 'rejected', ackedAt: null });
  });

  it('markAcked tells an id that names no row apart from one it refuses', () => {
    // D-1410. Unreachable through `POST /api/mail/:id/ack` — `coord.delivery(id)`
    // 404s `unknown-recipient` first, and nothing in this tree DELETEs a
    // delivery row — so the store is the only place this arm can be measured.
    // It exists because the store may not assume its caller pre-checked.
    const s = store();
    expect(s.markAcked(999_999, Date.now())).toEqual({ ok: false, why: 'absent' });
  });

  // D-1407. The guard on `cancelOutstandingDeliveries`
  // is real and has been since the run-close park shipped, but nothing measured
  // it: every test that named this method used it as a FIXTURE to park a queued
  // row, so nothing in this describe asserts what it must NOT touch. And one
  // row per condition was not enough either, because the `WHERE` has TWO
  // independent halves and each has to answer for itself. A `state IN
  // ('queued','delivered')` measured on `queued` alone is HALF A GUARD: narrow
  // it to `('queued')` and a `delivered`-but-unacked row survives the close to
  // replay wave N's mail into wave N+1's freshly-cleared context — the exact
  // harm this method exists to prevent — while the whole tree stays green. The
  // `mailId IN (… WHERE runId = ?)` half tells the same story against a
  // one-run fixture: drop the scoping and closing this run cancels every OTHER
  // run's outstanding mail, and nothing can see it. So five rows across TWO
  // runs — an ACKED row and a DIFFERENTLY-parked row this close must leave
  // alone, a `queued` AND a `delivered` row it must park (a positive control of
  // its own for each arm, rather than one shared between them, so neither arm
  // can be deleted behind the other's evidence), and a sibling run's
  // outstanding row proving the blast radius stops at this run's own mail.
  it('cancelOutstandingDeliveries parks BOTH outstanding states, only for its own run, and leaves finished rows alone', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    // Wave 2 of the same program, same coordinator: a second OPEN run whose
    // mail this close has no business touching. (`openRun`'s idempotent-retry
    // arm reuses a `planned` row for the same wave, so the wave must differ or
    // there is only one run here and the scoping stays unmeasured.)
    const r2 = openRun(s, { wave: 2 }) as { id: number };
    const queue = (runId: number): { id: number } => {
      const m = s.insertMail({ fromId: 'coordinator', fromUuid: 'u1', toId: 'ccrc-pwa-quiet-mesa',
                               runId, kind: 'status', subject: 'wave-brief', body: 'go',
                               artifacts: [] });
      return s.queueDelivery(m.id, 'ccrc-pwa-quiet-mesa', '<mail>go</mail>');
    };
    const acked = queue(r.id);
    const parked = queue(r.id);
    const live = queue(r.id);
    const inFlight = queue(r.id);
    const sibling = queue(r2.id);
    s.markAcked(acked.id, 1_776_000_000_000);
    s.rejectDelivery(parked.id, 'undeliverable', MAIL_REPLAY_CEILING_ERROR);
    s.markDelivered(inFlight.id, 1_776_000_000_001);

    const row = (id: number) => s.db.prepare(
      'SELECT state, rejectCode, lastError FROM mail_deliveries WHERE id = ?',
    ).get(id) as { state: string; rejectCode: string | null; lastError: string | null };

    // The fixture PROVES it can produce the `delivered`-but-unacked condition
    // before the call, rather than assuming it: a `markDelivered` that silently
    // declined would otherwise leave the second arm's assertion below passing
    // for the first arm's reason.
    expect(s.db.prepare('SELECT state, ackedAt FROM mail_deliveries WHERE id = ?').get(inFlight.id))
      .toEqual({ state: 'delivered', ackedAt: null });

    s.cancelOutstandingDeliveries(r.id);

    // An ack is a decision this close does not get to reverse.
    expect(row(acked.id)).toEqual({ state: 'acked', rejectCode: null, lastError: null });
    // …and a park already has a reason; a later park must not restamp it.
    expect(row(parked.id)).toEqual({ state: 'rejected', rejectCode: 'undeliverable',
                                     lastError: MAIL_REPLAY_CEILING_ERROR });
    // Positive control for the `'queued'` arm: the live row DID move, so a
    // mutant cannot satisfy the two assertions above by cancelling nothing.
    expect(row(live.id)).toEqual({ state: 'rejected', rejectCode: 'undeliverable',
                                   lastError: MAIL_RUN_CLOSED_ERROR });
    // Positive control for the `'delivered'` arm, which is the one that would
    // otherwise replay: sent but never acked is still OUTSTANDING.
    expect(row(inFlight.id)).toEqual({ state: 'rejected', rejectCode: 'undeliverable',
                                       lastError: MAIL_RUN_CLOSED_ERROR });
    // The scoping: wave 2's own outstanding mail is not this close's to park.
    expect(row(sibling.id)).toEqual({ state: 'queued', rejectCode: null, lastError: null });
  });
});

describe('CoordStore: feed (Task 10)', () => {
  // Review finding 2. `feed_events.kind` was cast straight into
  // `NotifyEvent['kind']` on the theory that this server only ever writes a
  // value it already typed — false the moment a rollback (deploy.sh's
  // per-timestamp backups) puts an OLDER server behind a store a NEWER build
  // already wrote a seventh kind into. Same pattern as `run()`'s own
  // `reads a state token this build does not know` test above: land the
  // out-of-vocabulary token with a raw statement `recordFeedEvent`'s typed
  // signature would never let a caller pass, then read it back.
  it('reads a kind token this build does not know as `unknown`, never as a raw string', () => {
    const s = store();
    s.recordFeedEvent('epoch-1', { seq: 1, at: 1000, kind: 'done', sessionId: 'cc-a', title: 't', body: 'b', runId: null });
    s.db.prepare('UPDATE feed_events SET kind = ? WHERE seq = ?').run('review', 1);
    expect(s.feedEvents(10).map((e) => e.kind)).toEqual(['unknown']);
  });

  it('still reads every KNOWN kind through the same guard, unchanged', () => {
    const s = store();
    for (const kind of ['ask', 'done', 'merged', 'mail', 'run'] as const) {
      s.recordFeedEvent('epoch-1', { seq: 1, at: 1000, kind, sessionId: 'cc-a', title: 't', body: 'b', runId: null });
    }
    expect(s.feedEvents(10).map((e) => e.kind)).toEqual(['ask', 'done', 'merged', 'mail', 'run']);
  });

  // D-5298: the writer archives every body redacted, so a body holding a token-shaped run (a commit SHA, a compaction
  // uuid) is stored masked. `hasNotice`'s pre-key body read is asked with the RAW body (sweepLanding, the idle nudge),
  // so it must compare in the stored form, or an already-told record reads as never told and is announced again.
  it('hasNotice\'s pre-key body read finds a record whose body the writer stored redacted, asked with the raw body', () => {
    const s = store();
    const body = 'removed from the queue at 12:00 (head 0123456789abcdef0123456789abcdef01234567)';
    s.recordFeedEvent('epoch-1', { seq: 1, at: 1000, kind: 'queue', sessionId: 'cc-a', title: 't', body, runId: null });
    expect(s.feedEvents(10)[0]!.body).not.toContain('0123456789abcdef0123456789abcdef01234567');
    expect(s.hasNotice('queue', 'cc-a', 'k', body)).toBe(true);
    expect(s.hasNotice('queue', 'cc-a', 'k', 'another body')).toBe(false);
  });

  // D-5860 (Task C1f): `hasNotice`, the once-only key read. Two compaction uuids mask to ONE body (D-5298), so a body
  // read cannot tell two compactions apart; the key is stored hashed, never masked (departure `dedupe-key-unmasked`).
  const U1 = '3f1c2a7e-9b4d-4e21-8c6a-1d2e3f4a5b6c';
  const U2 = '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
  const row = (seq: number, body: string) =>
    ({ seq, at: 1000 + seq, kind: 'nudge' as const, sessionId: 'cc-a', title: 't', body, runId: null });
  it('hasNotice tells two token-shaped keys apart where their masked bodies collide, and stores neither in the clear', () => {
    const s = store();
    s.recordFeedEvent('epoch-1', row(1, `compaction ${U1}`), U1);
    expect(redactCommand(`compaction ${U1}`), 'the premise: the masked bodies collide').toBe(redactCommand(`compaction ${U2}`));
    expect(s.hasNotice('nudge', 'cc-a', U1)).toBe(true);
    expect(s.hasNotice('nudge', 'cc-a', U2)).toBe(false);
    const stored = (s.db.prepare('SELECT dedupe_key AS k FROM feed_events').get() as { k: string }).k;
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(stored).not.toContain(U1);
  });

  it('hasNotice matches a keyed row by its key whatever its body now says, and never by its body', () => {
    const s = store();
    s.recordFeedEvent('epoch-1', row(1, 'the first wording'), 'k1');
    s.db.prepare('UPDATE feed_events SET body = ? WHERE seq = 1').run('a later wording');
    expect(s.hasNotice('nudge', 'cc-a', 'k1', 'yet another wording')).toBe(true);
    expect(s.hasNotice('nudge', 'cc-a', 'k2', 'a later wording'), 'a keyed row is never matched by its body').toBe(false);
  });

  it('a row written before the key existed (NULL) is matched by its body only when the caller names one', () => {
    const s = store();
    s.recordFeedEvent('epoch-1', row(1, `compaction ${U1}`));
    expect(s.hasNotice('nudge', 'cc-a', U1)).toBe(false);
    expect(s.hasNotice('nudge', 'cc-a', U1, `compaction ${U1}`)).toBe(true);
    expect(s.hasNotice('nudge', 'cc-a', U1, 'another body')).toBe(false);
    expect(s.hasNotice('nudge', 'cc-b', U1, `compaction ${U1}`)).toBe(false);
  });
});

// Fix round 1, findings 2/4: `mailForRecipient`'s LIMIT used to be applied
// over ALL deliveries (any state), and the `queued`/`delivered` filter ran
// AFTER — in `sessionws.ts`'s `checkMail`, outside the store entirely. An
// outstanding delivery older than the newest N deliveries to that recipient
// therefore fell out of the window and vanished, even though it was still
// genuinely queued. `outstandingMailFor` puts the state predicate IN the
// WHERE clause, so `limit` bounds outstanding rows, never history.
describe('CoordStore: outstanding mail (fix round 1, findings 2/4)', () => {
  const FROM_ID = 'coordinator';
  const FROM_UUID = 'c'.repeat(36);
  const queue = (s: CoordStore, toId: string, subject: string): number => {
    const mail = s.insertMail({ fromId: FROM_ID, fromUuid: FROM_UUID, toId, runId: null,
      kind: 'question', subject, body: 'body', artifacts: [] });
    return s.queueDelivery(mail.id, toId, 'envelope').id;
  };

  it('a LIMIT of N still surfaces an outstanding delivery older than N newer, acked ones', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    // The oldest delivery (smallest id) is the one that stays outstanding.
    const staleId = queue(s, toId, 'still outstanding');
    // Three newer deliveries, all acked — under the OLD "limit-then-filter"
    // shape, a `limit` of 3 would return exactly these three (newest-first)
    // and the filter would have nothing outstanding left to keep.
    for (let i = 0; i < 3; i++) {
      const id = queue(s, toId, `acked #${i}`);
      s.markDelivered(id, Date.now());
      s.markAcked(id, Date.now());
    }
    const outstanding = s.outstandingMailFor(toId, 3);
    expect(outstanding.map((m) => m.id)).toEqual([staleId]);
    expect(outstanding[0]!.subject).toBe('still outstanding');
    expect(outstanding[0]!.state).toBe('queued');
  });

  // MAIL_ROW_COLUMNS (store.ts) had two literal columns with zero coverage
  // anywhere in server/test: `m.at AS at` and `m.runId AS runId` — mutating
  // either to a constant (`0 AS at` / `NULL AS runId`) left the full suite
  // green. `at` is not cosmetic: pwa/src/session/MailStrip.tsx:47 picks the
  // strip's headline with `[...mail].sort((a,b) => b.at - a.at)[0]`, so a
  // broken `at` column silently shows an arbitrary subject. `runId` is read
  // straight off `MailSummary` on the `mail` WS frame (shared/api.ts) with
  // no consumer today, but the row is addressed BY a runId
  // (`insertMail({..., runId: r.id})`) and must read back the one that was
  // actually written, not `null`, through both read paths that share
  // `hydrateMail`.
  it('reads `at` and `runId` back off the row exactly as written, through both mailForRecipient and outstandingMailFor', () => {
    const s = store();
    const r = openRun(s) as { id: number };
    const toId = 'ccrc-pwa-clear-cove';
    const before = Date.now();
    const mail = s.insertMail({ fromId: FROM_ID, fromUuid: FROM_UUID, toId, runId: r.id,
      kind: 'question', subject: 'attributed to a run', body: 'body', artifacts: [] });
    const after = Date.now();
    s.queueDelivery(mail.id, toId, 'envelope');

    for (const rows of [s.outstandingMailFor(toId), s.mailForRecipient(toId)]) {
      expect(rows).toHaveLength(1);
      expect(rows[0]!.runId).toBe(r.id);
      expect(rows[0]!.at).toBeGreaterThanOrEqual(before);
      expect(rows[0]!.at).toBeLessThanOrEqual(after);
    }
  });

  it('excludes acked mail and a run-closed cancellation, includes queued/delivered and an abandoned park (review finding 2)', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const queuedId = queue(s, toId, 'queued');
    const deliveredId = queue(s, toId, 'delivered');
    s.markDelivered(deliveredId, Date.now());
    const ackedId = queue(s, toId, 'acked');
    s.markDelivered(ackedId, Date.now());
    s.markAcked(ackedId, Date.now());
    // A genuine abandonment — the lane gave up (a replay-ceiling park, or any
    // other `rejectDelivery` the delivery lane itself performs) before anyone
    // ever acted on the message. Fix, review finding 2: this must STAY
    // outstanding — never acked, never acted on — distinguishable by its own
    // `state:'rejected'`, not simply invisible.
    const abandonedId = queue(s, toId, 'rejected (abandoned)');
    s.rejectDelivery(abandonedId, 'undeliverable', 'replayed without ack past the replay ceiling');
    // A run-closed cancellation is NOT abandonment — the run itself is done,
    // so the message is moot BY DESIGN (`cancelOutstandingDeliveries`'s own
    // `lastError:'run closed'`). This one stays excluded.
    const runClosedId = queue(s, toId, 'rejected (run closed)');
    s.rejectDelivery(runClosedId, 'undeliverable', 'run closed');

    const ids = s.outstandingMailFor(toId).map((m) => m.id).sort((a, b) => a - b);
    expect(ids).toEqual([queuedId, deliveredId, abandonedId].sort((a, b) => a - b));
    expect(ids).not.toContain(ackedId);
    expect(ids).not.toContain(runClosedId);
  });

  // Orchestrator ruling I2, part (a): before this fix, an abandoned park
  // (the replay ceiling, above) was PERMANENTLY outstanding —
  // `cancelOutstandingDeliveries` only ever matches `queued`/`delivered`
  // rows, so a run's close never touches a delivery already `rejected` for a
  // different reason, and no writer ever revisited it. The fix is a pure
  // read-side derivation (a `LEFT JOIN runs` inside `OUTSTANDING_OR_ABANDONED_SQL`
  // itself) — no park is ever restamped, so the row's own `state`/`lastError`
  // stay exactly what the park wrote, forever.
  it('clears an abandoned park by DERIVATION once its own run reaches a terminal state — never by mutating the row (I2(a))', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const activeRun = openRun(s) as { id: number };
    const willCloseRun = openRun(s, { wave: 2 }) as { id: number };

    const abandonOn = (runId: number, subject: string): number => {
      const mail = s.insertMail({ fromId: FROM_ID, fromUuid: FROM_UUID, toId, runId,
        kind: 'question', subject, body: 'body', artifacts: [] });
      const deliveryId = s.queueDelivery(mail.id, toId, 'envelope').id;
      s.rejectDelivery(deliveryId, 'undeliverable', 'replayed without ack past the replay ceiling');
      return deliveryId;
    };
    const onActive = abandonOn(activeRun.id, 'abandoned, run still open');
    const onWillClose = abandonOn(willCloseRun.id, 'abandoned, run about to close');

    // Both stay outstanding while both runs are live — the bug this ruling
    // fixes: an abandoned park has no writer that ever revisits it.
    expect(s.outstandingMailFor(toId).map((m) => m.id).sort((a, b) => a - b))
      .toEqual([onActive, onWillClose].sort((a, b) => a - b));

    // `planned` -> `failed` directly (RUN_TRANSITIONS): reaches a terminal
    // state without needing a live dispatch. `cancelOutstandingDeliveries`
    // is not even called by a bare `advance` (only `closeRun` calls it, and
    // only on `queued`/`delivered` rows anyway) — nothing writes this row.
    expect(s.advance(willCloseRun.id, 'failed', 'coordinator')).toMatchObject({ ok: true });

    const idsAfterClose = s.outstandingMailFor(toId).map((m) => m.id);
    expect(idsAfterClose).toContain(onActive);          // its run is still open: stays visible
    expect(idsAfterClose).not.toContain(onWillClose);    // its run is now terminal: cleared

    // Derivation, not mutation — the row itself never moved.
    expect(s.delivery(onWillClose)).toMatchObject({ state: 'rejected' });
    expect(s.db.prepare('SELECT rejectCode, lastError FROM mail_deliveries WHERE id = ?').get(onWillClose))
      .toEqual({ rejectCode: 'undeliverable', lastError: 'replayed without ack past the replay ceiling' });

    // `unreadMailCount` (the run row's own `RunSummary.unreadMail`, read
    // through `run()`) derives off the SAME predicate — the MailStrip/badge
    // count this ruling names must clear too, not just the list read.
    expect(okRun(s.run(willCloseRun.id))!.unreadMail).toBe(0);
  });

  // I7 (subsumed by I2(a)'s rewrite, as its own text anticipates): a NULL
  // `lastError` on a `rejected` row is NULL-false against SQLite's bare `!=`,
  // which would silently drop the row out of the whole OR chain instead of
  // counting it as abandoned. No real park ever leaves `lastError` NULL
  // today (every `rejectDelivery` caller passes a reason) — this pins the
  // guard defensively, the same way `hydrateMail`'s `unknown` tests pin
  // guards against tokens no current writer produces either.
  it('a rejected row with a NULL lastError still counts as abandoned — COALESCE, not a bare != (nit I7)', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const deliveryId = queue(s, toId, 'no lastError ever recorded');
    s.db.prepare("UPDATE mail_deliveries SET state = 'rejected', rejectCode = 'undeliverable' WHERE id = ?")
      .run(deliveryId);
    expect(s.delivery(deliveryId)).toMatchObject({ state: 'rejected' });
    expect(s.outstandingMailFor(toId).map((m) => m.id)).toEqual([deliveryId]);
  });

  it('never crosses recipients — mail addressed to a different session is invisible here', () => {
    const s = store();
    queue(s, 'some-other-session', 'not for you');
    expect(s.outstandingMailFor('ccrc-pwa-clear-cove')).toEqual([]);
  });

  // Task 8 fix round 1, finding 1: `hydrateMail` (the row-shaping helper
  // `outstandingMailFor` and `mailForRecipient` both delegate to, never
  // reimplementing it) degrades a `mail.kind` this build does not recognise
  // to `'unknown'` — the exact same discipline `feedEvents`' own "reads a
  // kind token this build does not know" test pins for the feed, and
  // `delivery()`'s own state-degrade test pins for `mail_deliveries.state`
  // two describes up. Nothing pinned the MAIL side of that same guard.
  it('reads a mail.kind token this build does not know as `unknown`, never as a raw string', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const mail = s.insertMail({ fromId: FROM_ID, fromUuid: FROM_UUID, toId, runId: null,
      kind: 'question', subject: 'from a newer build', body: 'body', artifacts: [] });
    s.queueDelivery(mail.id, toId, 'envelope');
    s.db.prepare('UPDATE mail SET kind = ? WHERE id = ?').run('escalation', mail.id);
    expect(s.outstandingMailFor(toId).map((m) => m.kind)).toEqual(['unknown']);
  });

  // `hydrateMail`'s SIBLING guard, same file, same helper — `delivery()`'s
  // own state-degrade test (two describes up) pins a completely different
  // read path (`delivery()` reads one row by id, never through
  // `hydrateMail`), so it does not reach this one. A state this build does
  // not recognise cannot be read through `outstandingMailFor` itself — its
  // own WHERE clause (`OUTSTANDING_STATES_SQL`) would just exclude the row —
  // so this goes through `mailForRecipient`, the sibling `hydrateMail`
  // caller with no state filter, which is exactly why the shared helper
  // exists rather than two copies of the guard.
  it('reads a mail_deliveries.state token this build does not know as `unknown` via `mailForRecipient` too, not just `delivery()`', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const mail = s.insertMail({ fromId: FROM_ID, fromUuid: FROM_UUID, toId, runId: null,
      kind: 'question', subject: 'from a newer build', body: 'body', artifacts: [] });
    const d = s.queueDelivery(mail.id, toId, 'envelope');
    s.db.prepare('UPDATE mail_deliveries SET state = ? WHERE id = ?').run('archiving', d.id);
    expect(s.mailForRecipient(toId).map((m) => m.state)).toEqual(['unknown']);
  });

  // Task 8 fix round 1, finding 1: `clampMailLimit` (shared by
  // `outstandingMailFor` and `mailForRecipient`) had no test at either call
  // site — neither the 100-row default for a non-positive/non-finite ask,
  // nor the 500-row ceiling, nor that the ceiling still keeps the NEWEST
  // rows rather than an arbitrary 500. 510 outstanding rows is the minimum
  // that can discriminate the ceiling from a smaller one.
  it('clamps a non-positive or non-finite limit to the 100 default, and anything above 500 to the 500 ceiling — keeping the newest rows either way', () => {
    const s = store();
    const toId = 'ccrc-pwa-clear-cove';
    const ids: number[] = [];
    for (let i = 0; i < 510; i++) ids.push(queue(s, toId, `m${i}`));

    expect(s.outstandingMailFor(toId, 0)).toHaveLength(100);
    expect(s.outstandingMailFor(toId, -5)).toHaveLength(100);
    expect(s.outstandingMailFor(toId, NaN)).toHaveLength(100);

    const ceiling = s.outstandingMailFor(toId, 10_000);
    expect(ceiling).toHaveLength(500);
    // Newest-first still holds under the ceiling: ids[509]..ids[10], not an
    // arbitrary 500 — a mutant clamping from the wrong end would still pass
    // the length assertions above and fail only here.
    expect(ceiling[0]!.id).toBe(ids[ids.length - 1]);
    expect(ceiling[ceiling.length - 1]!.id).toBe(ids[ids.length - 500]);
  }, 20_000);
});

describe('CoordStore.openRunsForSession', () => {
  it('names every OPEN run on a session, in id order, and is SYNCHRONOUS', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    const b = openRun(s, { wave: 2 }) as { id: number };
    s.setSession(a.id, 'demo-alpha');
    s.setSession(b.id, 'demo-alpha');
    const got = okSiblings(s.openRunsForSession('demo-alpha'));
    // Not a promise: the whole point. `await`ing this would be the one move
    // that threatens coord.db's stated synchrony invariant.
    expect(got).toBeInstanceOf(Array);
    expect(got).toEqual([
      { id: a.id, program: 'build4', wave: 1, waveOf: 5 },
      { id: b.id, program: 'build4', wave: 2, waveOf: 5 },
    ]);
  });

  it('honours excludeRunId — the closing run is never its own sibling', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    const b = openRun(s, { wave: 2 }) as { id: number };
    s.setSession(a.id, 'demo-alpha');
    s.setSession(b.id, 'demo-alpha');
    expect(okSiblings(s.openRunsForSession('demo-alpha', a.id)).map((r) => r.id)).toEqual([b.id]);
    expect(okSiblings(s.openRunsForSession('demo-alpha', b.id)).map((r) => r.id)).toEqual([a.id]);
  });

  it('excludes done and failed, and answers [] for a session no run names', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    s.setSession(a.id, 'demo-alpha');
    expect(s.advance(a.id, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(a.id, 'closing', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(a.id, 'done', 'coordinator')).toMatchObject({ ok: true });
    expect(okSiblings(s.openRunsForSession('demo-alpha'))).toEqual([]);
    expect(okSiblings(s.openRunsForSession('demo-nobody'))).toEqual([]);
  });

  it('does NOT filter on dispatchedAt — the open-time hold belongs to an undispatched run (F9)', () => {
    // `POST /api/runs` places the wave-N+1 hold at OPEN time, before any
    // dispatch. A `dispatchedAt IS NOT NULL` predicate here — D-13's shape,
    // which guards a DIFFERENT problem class (a global, session-less count) —
    // would make that live claim invisible and reintroduce F9.
    const s = store();
    const a = openRun(s, { wave: 2 }) as { id: number };
    s.setSession(a.id, 'demo-alpha');
    expect(okRun(s.run(a.id))!.dispatchedAt).toBeNull();
    expect(okSiblings(s.openRunsForSession('demo-alpha')).map((r) => r.id)).toEqual([a.id]);
  });
});

// Board-placement wave 2, SECOND fix round. `parentOfSession`'s own cases live
// in `asks-store.test.ts` (the lane that read is for), not here — so this block
// sits beside `openRunsForSession`, the other session-keyed read of the same
// `TERMINAL_RUN_STATES_SQL` complement, rather than beside a describe this file
// does not carry.
//
// WHAT THE FOUR CASES ARE FOR. The two §12 doors (`claimant-is-a-worker` at
// `POST /api/runs`, `heir-is-a-worker` at the reclaim ladder) used to read
// `parentOfSession`, which is `LIMIT 1`: it answers about the NEWEST open run
// and says nothing about the older ones. `runs_by_session` is non-unique and the
// coordinator protocol opens wave N+1 before closing wave N, so "the newest run
// that names this session" and "every coordinator this session currently works
// for" are different facts — and the doors' sentences were about the second.
describe('CoordStore.openClaimantsOf — every coordinator a session currently works for', () => {
  it('names BOTH claimants when two open runs name one session, newest first', () => {
    const s = store();
    // Two DIFFERENT programmes, `asks-store.test.ts`'s own reason: `openRun`
    // refuses a second `claimedBy` for one programme, and a reclaim would
    // rewrite both rows to agree and defeat the point.
    const older = s.openRun({ program: 'prog-a', title: 'A', project: 'p',
      wave: 1, waveOf: null, claimedBy: 'coord-1' }) as { id: number };
    s.setSession(older.id, 'demo-alpha');
    const newer = s.openRun({ program: 'prog-b', title: 'B', project: 'p',
      wave: 1, waveOf: null, claimedBy: 'coord-2' }) as { id: number };
    s.setSession(newer.id, 'demo-alpha');
    expect(older.id).toBeLessThan(newer.id);
    expect(claimantsOfSession(s, 'demo-alpha')).toEqual(['coord-2', 'coord-1']);
    // …and THIS is the difference the doors needed: the same fixture through
    // the newest-only read hides `coord-1` entirely.
    expect(parentOfSession(s, 'demo-alpha')).toBe('coord-2');
  });

  it('excludes a TERMINAL run\'s claimant — a finished worker is not a worker', () => {
    const s = store();
    const done = s.openRun({ program: 'prog-a', title: 'A', project: 'p',
      wave: 1, waveOf: null, claimedBy: 'coord-1' }) as { id: number };
    s.setSession(done.id, 'demo-alpha');
    expect(s.advance(done.id, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(done.id, 'closing', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(done.id, 'done', 'coordinator')).toMatchObject({ ok: true });
    const open = s.openRun({ program: 'prog-b', title: 'B', project: 'p',
      wave: 1, waveOf: null, claimedBy: 'coord-2' }) as { id: number };
    s.setSession(open.id, 'demo-alpha');
    expect(claimantsOfSession(s, 'demo-alpha')).toEqual(['coord-2']);
  });

  it('an OWNERLESS open row contributes nothing — there is no id to name (D-3012)', () => {
    const s = store();
    const orphan = s.openRun({ program: 'prog-a', title: 'A', project: 'p',
      wave: 1, waveOf: null, claimedBy: 'coord-1' }) as { id: number };
    s.setSession(orphan.id, 'demo-alpha');
    // The shape `reconstruct` writes and `openRun`'s D-12 clause skips.
    tx(s.db, () => { s.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(orphan.id); });
    expect(claimantsOfSession(s, 'demo-alpha')).toEqual([]);
    // NOT `[null]` and not a hole in the list: the guard reads ids, and the
    // admission for an ownerless run is the doors' ruling, not this read's.
    expect(claimantsOfSession(s, 'demo-alpha').every((c) => typeof c === 'string')).toBe(true);
  });

  it('answers [] for a session no run names at all', () => {
    expect(claimantsOfSession(store(), 'demo-nobody')).toEqual([]);
  });
});

describe('releaseIsSafe', () => {
  it('is true only when NOTHING else names the session', () => {
    expect(releaseIsSafe([])).toBe(true);
  });

  it('is false for one sibling and for many — a claim is not a majority vote', () => {
    expect(releaseIsSafe([{ id: 7, program: 'build4', wave: 2, waveOf: 3 }])).toBe(false);
    expect(releaseIsSafe([
      { id: 7, program: 'build4', wave: 2, waveOf: 3 },
      { id: 8, program: 'build4', wave: 3, waveOf: null },
    ])).toBe(false);
  });
});

// TASK 407 — the provenance behind a stranded `/clear`.
//
// `dispatch.ts` types a literal `/clear` into a resumed worker's box and, on
// `enter-ignored`, records `clear-refused:enter-ignored` on the run. That row
// is the ONLY durable proof this system typed those four characters into that
// box and never had them taken. `sendPrompt` will not clear a `/clear`
// without it, because the text alone cannot tell ours from an operator's.
describe('CoordStore: the /clear a dispatch stranded', () => {
  const dispatchedWith = (s: CoordStore, sessionId: string, detail: string | undefined,
                          clearedAt: number | null = null): number => {
    const r = openRun(s, { wave: 2 }) as { id: number };
    const adv = s.dispatchRun({ runId: r.id, sessionId, workspace: '/w/x', branch: 'ws/x',
      resumed: true, clearedAt, items: [], ...(detail !== undefined ? { detail } : {}) });
    expect(adv).toMatchObject({ ok: true });
    return r.id;
  };

  it('reads TRUE for a session whose dispatch recorded an ignored Enter on its /clear', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    expect(s.strandedClear('demo-quiet-mesa')).toBe(true);
  });

  it('reads FALSE for a session with no such record — the default, not a fallback', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', undefined, 1_800_000_000_000);
    expect(s.strandedClear('demo-quiet-mesa')).toBe(false);
  });

  it('is scoped to the SESSION the /clear was typed into', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    expect(s.strandedClear('demo-other-mesa')).toBe(false);
  });

  // THE RULING, pinned. Only `enter-ignored` proves the text is SITTING there:
  // the server watched it echo into the box and watched two Enters fail to
  // move it. `verify-failed` — which since Build 8 also leaves the text in the
  // box — proves the opposite about the evidence: the box never showed our
  // text on any poll, so what is in it now is exactly the thing this gate must
  // not guess at. Refuse.
  it('reads FALSE for any other refusal code, verify-failed included', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:verify-failed');
    dispatchedWith(s, 'demo-two', 'clear-refused:draft-present');
    dispatchedWith(s, 'demo-three', 'clear-refused:dialog-open');
    expect(s.strandedClear('demo-quiet-mesa')).toBe(false);
    expect(s.strandedClear('demo-two')).toBe(false);
    expect(s.strandedClear('demo-three')).toBe(false);
  });

  // ONE of the two things that expire the permission (the other is below): a
  // run that has reached a terminal state is no longer waiting on a brief, and
  // a durable row that grants a C-u forever is a standing licence to clear a
  // box nobody is looking at any more.
  it('reads FALSE once the run reaches a terminal state', () => {
    const s = store();
    const id = dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    expect(s.strandedClear('demo-quiet-mesa')).toBe(true);
    expect(s.advance(id, 'failed', 'operator')).toMatchObject({ ok: true });
    expect(s.strandedClear('demo-quiet-mesa')).toBe(false);
  });

  // THE PROOF IS ABOUT A BOX, AND THE BOX MOVES ON (review, W4c finding 1).
  //
  // `run_events` rows are durable forever, so a proof scoped only by the run's
  // state kept answering TRUE for the run's whole life — licensing a C-u at
  // that box on EVERY later delivery, long after the strand it was about had
  // been resolved and an operator had typed something new. The ruling is
  // refuse-only except where the lane can prove it typed THAT text, and a
  // permanent proof is not a proof of that.
  //
  // What retires it is a MEASUREMENT, not a clock: a delivery that LANDED in
  // this session at or after the strand. `sweepMail` calls `markDelivered`
  // only on `sendPrompt`'s ok — which means the box echoed our text and was
  // empty after Enter — so a landed delivery is durable evidence that the
  // stranded `/clear` is no longer in there. The first delivery to inherit the
  // wedge therefore spends the proof, and everything after it is back to the
  // ordinary `draft-present` refusal.
  const delivered = (s: CoordStore, toId: string, at: number | null): void => {
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'coordinator', toId,
      runId: null, kind: 'status', subject: 'wave-brief', body: 'go', artifacts: [] });
    const d = s.queueDelivery(mail.id, toId, 'env');
    if (at !== null) s.markDelivered(d.id, at);
  };

  it('reads FALSE once a delivery has LANDED in that box since the strand', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    expect(s.strandedClear('demo-quiet-mesa')).toBe(true);
    delivered(s, 'demo-quiet-mesa', Date.now() + 1_000);
    // The operator may have typed a fresh `/clear` in the meantime; this lane
    // cannot see that and never could. What it CAN see is that the box it had
    // proof about was emptied — so it stops claiming proof.
    expect(s.strandedClear('demo-quiet-mesa')).toBe(false);
  });

  // The positive half, against the mutant that retires on ANY delivery row:
  // mail that landed BEFORE the strand says nothing about the box the strand
  // left behind, and must not spend a proof it predates.
  it('is NOT retired by a delivery that landed before the strand', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    delivered(s, 'demo-quiet-mesa', 1);   // epoch ms 1 — older than any strand
    expect(s.strandedClear('demo-quiet-mesa')).toBe(true);
  });

  it('is NOT retired by a queued delivery, nor by one that landed in ANOTHER box', () => {
    const s = store();
    dispatchedWith(s, 'demo-quiet-mesa', 'clear-refused:enter-ignored');
    delivered(s, 'demo-quiet-mesa', null);              // queued, never landed
    delivered(s, 'demo-other-mesa', Date.now() + 1_000); // landed, wrong box
    expect(s.strandedClear('demo-quiet-mesa')).toBe(true);
  });
});

// TASK 408 — a blocked delivery is visible on the wire BEFORE it is lost.
// `mail_deliveries.attempts` and `.lastError` are written on every back-off
// and read by nothing: `MailSummary` carried `state` alone, so a delivery
// blocked against a dirty input box for fifteen minutes was byte-identical to
// one merely waiting its turn.
describe('CoordStore: a blocked delivery is visible on the wire', () => {
  it('hydrateMail carries attempts and lastError straight off mail_deliveries', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'coordinator', toId: 'w1',
      runId: null, kind: 'status', subject: 'wave-brief', body: 'go', artifacts: [] });
    const d = s.queueDelivery(mail.id, 'w1', 'env');
    s.backOff(d.id, 'draft-present', Date.now() + 30_000);
    s.backOff(d.id, 'draft-present', Date.now() + 60_000);

    const [row] = s.outstandingMailFor('w1');
    expect(row!.attempts).toBe(2);
    expect(row!.lastError).toBe('draft-present');
    // The back-off leaves the row QUEUED — which is why `outstandingMailFor`'s
    // predicate needs no change, and why a strip can render a live count
    // rather than waiting for a park.
    expect(row!.state).toBe('queued');
  });

  it('a delivery that has never failed reports 0 and null, not a guess', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'w1', fromUuid: 'u1', toId: 'coordinator',
      runId: null, kind: 'status', subject: 'done', body: 'ok', artifacts: [] });
    s.queueDelivery(mail.id, 'coordinator', 'env');
    const [row] = s.outstandingMailFor('coordinator');
    expect(row!.attempts).toBe(0);
    expect(row!.lastError).toBeNull();
  });

  it('mailForRecipient reads the same two columns — one hydrator, not two', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'coordinator', toId: 'w1',
      runId: null, kind: 'status', subject: 's', body: 'b', artifacts: [] });
    const d = s.queueDelivery(mail.id, 'w1', 'env');
    s.backOff(d.id, 'dialog-open', Date.now() + 1000);
    expect(s.mailForRecipient('w1')[0]!.lastError).toBe('dialog-open');
    expect(s.mailForRecipient('w1')[0]!.attempts).toBe(1);
  });

  // The counter on the wire is the SEND-FAILURE budget, and `backOff`'s
  // `countsAsAttempt: false` arm exists precisely because one gate (a registry
  // row that could not be measured) must never ratchet toward the park. What
  // the wire shows has to agree with what the ceiling counts, or the number
  // becomes a second, disagreeing story about the same row.
  it('an attempt the lane deliberately did not count is not counted here either', () => {
    const s = store();
    const mail = s.insertMail({ fromId: 'coordinator', fromUuid: 'coordinator', toId: 'w1',
      runId: null, kind: 'status', subject: 's', body: 'b', artifacts: [] });
    const d = s.queueDelivery(mail.id, 'w1', 'env');
    s.backOff(d.id, 'registry row listed but unreadable (registry-unmeasurable)', Date.now() + 1000, false);
    const [row] = s.outstandingMailFor('w1');
    expect(row!.attempts).toBe(0);
    expect(row!.lastError).toBe('registry row listed but unreadable (registry-unmeasurable)');
  });
});

describe('CoordStore.recordRunEvent — the caller owns the moment', () => {
  it('stamps the moment it is given, and still reads the clock when it is not', () => {
    // `markDispatchStarted` (store.ts:832-835) already states the precedent this
    // widening applies: "the caller owns the moment being recorded." The default
    // is what keeps dispatch.ts:370/409/615 byte-identical.
    const s = store();
    const r = openRun(s) as { id: number };
    s.recordRunEvent(r.id, 'coordinator', 'skill-preflight:absent', 1_700_000_000_000);
    const before = Date.now();
    s.recordRunEvent(r.id, 'coordinator', 'skill-preflight:present');
    const [given, defaulted] = s.runEvents(r.id);
    expect(given!.at).toBe(1_700_000_000_000);
    expect(defaulted!.at).toBeGreaterThanOrEqual(before);
  });
});

describe('CoordStore.reclaimProgram — the whole program, in one transaction', () => {
  const DEAD = 'ccrc-pwa-old-coordinator';
  const LIVE = 'ccrc-pwa-new-coordinator';

  /** The program as the wedge is actually found: five waves opened by ONE
   *  coordinator, wave 1 already closed. The closed row is the LOWEST id, and
   *  lowest-id-claimed is exactly the row both `claimedBy` readers pick
   *  (store.ts:382 and store.ts:1283, both `ORDER BY id LIMIT 1` with no state
   *  predicate). A fixture whose waves were all still open could not tell a
   *  whole-program rewrite from a non-terminal-only one — it would pass both. */
  const fiveWaves = (s: CoordStore): number[] => {
    const ids: number[] = [];
    for (let w = 1; w <= 5; w++) {
      ids.push((openRun(s, { wave: w, waveOf: 5, claimedBy: DEAD }) as { id: number }).id);
    }
    expect(s.advance(ids[0]!, 'dispatched', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(ids[0]!, 'closing', 'coordinator')).toMatchObject({ ok: true });
    expect(s.advance(ids[0]!, 'done', 'coordinator')).toMatchObject({ ok: true });
    expect(okRun(s.run(ids[0]!))!.state).toBe('done');   // anti-vacuity: the fixture is really terminal
    return ids;
  };

  it('rewrites the TERMINAL run too, so the next wave stops being refused (R1)', () => {
    const s = store();
    const ids = fiveWaves(s);
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null))
      .toEqual({ ok: true, program: 'build4', runIds: ids, from: DEAD });
    // The closed wave-1 row is the whole assertion: it is the id both readers
    // reach first, and a rewrite that skipped it leaves them on the corpse.
    expect(okRun(s.run(ids[0]!))!.state).toBe('done');
    expect(ids.map((id) => okRun(s.run(id))!.claimedBy)).toEqual([LIVE, LIVE, LIVE, LIVE, LIVE]);
    expect(s.soleActiveCoordinator()).toBe(LIVE);
    expect(openRun(s, { wave: 6, waveOf: 6, claimedBy: LIVE })).toMatchObject({ state: 'planned' });
  });

  // FINAL WHOLE-BRANCH REVIEW, Important 2 (D-2922). `claimedBy` and
  // `coordProject` are two facts about ONE coordinator, and this statement used
  // to rewrite only the first — leaving every row of the program pointing at
  // the DISPLACED coordinator's project. Spec section 7: "Reclaim moves every
  // worker of a programme at once, because the programme genuinely has a new
  // coordinator. That is correct and is allowed to happen."
  it('restamps coordProject alongside claimedBy, across the whole program', () => {
    const s = store();
    const ids = fiveWaves(s);
    for (const id of ids) {
      s.db.prepare('UPDATE runs SET coordProject = ? WHERE id = ?').run('old-coord-project', id);
    }
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, 'new-coord-project'))
      .toMatchObject({ ok: true });
    const rows = okRuns(s.runs({ includeClosed: true }));
    expect(ids.map((id) => rows.find((r) => r.id === id)!.coordProject))
      .toEqual(['new-coord-project', 'new-coord-project', 'new-coord-project',
                'new-coord-project', 'new-coord-project']);
  });

  it('nulls the stamp when the heir\'s project could not be measured — absence never guesses', () => {
    const s = store();
    const ids = fiveWaves(s);
    for (const id of ids) {
      s.db.prepare('UPDATE runs SET coordProject = ? WHERE id = ?').run('old-coord-project', id);
    }
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });
    const rows = okRuns(s.runs({ includeClosed: true }));
    // NULL, not the displaced coordinator's project: `boardPlacement` reads a
    // null stamp as "place this row at home", which is the honest degenerate.
    // Keeping the old value would leave the board asserting a coordinator the
    // store has just recorded as displaced.
    expect(ids.map((id) => rows.find((r) => r.id === id)!.coordProject))
      .toEqual([null, null, null, null, null]);
  });

  // The claimedBy-NULL skip is the one rung that must NOT be restamped either:
  // a reconstructed row names no coordinator, so it is not this reclaim's to
  // move — the WHERE clause governs both columns or neither.
  it('leaves a reconstructed row NULL rather than inventing a claimant for it (D-12)', () => {
    const s = store();
    const ids = fiveWaves(s);
    // `reconstruct` mints every rebuilt run with `claimedBy` NULL — it cannot
    // know who will resume the program — and D-12's clause (store.ts:373-380)
    // exists to SKIP those rows. Written with the store's own handle, the shape
    // this file already uses at :67 for a row no public method can produce.
    s.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(ids[2]!);
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null))
      .toEqual({ ok: true, program: 'build4', runIds: [ids[0]!, ids[1]!, ids[3]!, ids[4]!], from: DEAD });
    expect(okRun(s.run(ids[2]!))!.claimedBy).toBeNull();
    expect(s.runEvents(ids[2]!)).toEqual([]);     // and no trail invented for it either
  });

  it('writes one attribution row per rewritten run, every one carrying the SAME moment', () => {
    const s = store();
    const ids = fiveWaves(s);
    const at = 1_777_000_123_456;
    s.reclaimProgram(ids[4]!, LIVE, at, null);
    for (const id of ids) {
      const mine = s.runEvents(id).filter((e) => e.causedBy === 'operator');
      expect(mine.length).toBe(1);
      expect(mine[0]!.at).toBe(at);
      expect(mine[0]!.detail).toBe(`reclaim:${DEAD} -> ${LIVE}`);
      // A non-transition encoded as one — `fromState === toState`, which is also
      // what keeps the row off the notify lane (store.ts:566-569).
      expect(mine[0]!.fromState).toBe(mine[0]!.toState);
    }
    const ats = ids.flatMap((id) =>
      s.runEvents(id).filter((e) => e.causedBy === 'operator').map((e) => e.at));
    expect(ats.length).toBe(5);
    expect(new Set(ats).size).toBe(1);           // one operator act, one moment, not five
  });

  it('a `to` that is already the claimant is a no-op SUCCESS — never a refusal, never a trail', () => {
    const s = store();
    const ids = fiveWaves(s);
    const before = ids.flatMap((id) => s.runEvents(id)).length;
    expect(s.reclaimProgram(ids[4]!, DEAD, 1_777_000_000_000, null))
      .toEqual({ ok: true, program: 'build4', runIds: [], from: DEAD });
    expect(ids.flatMap((id) => s.runEvents(id)).length).toBe(before);
    expect(ids.map((id) => okRun(s.run(id))!.claimedBy)).toEqual([DEAD, DEAD, DEAD, DEAD, DEAD]);
  });

  it('refuses an id no run carries, and a run whose claimant is NULL — writing nothing either way', () => {
    const s = store();
    const ids = fiveWaves(s);
    expect(s.reclaimProgram(ids[4]! + 999, LIVE, 1_777_000_000_000, null))
      .toEqual({ ok: false, kind: 'unknown-run' });
    s.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(ids[4]!);
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null))
      .toEqual({ ok: false, kind: 'no-claimant' });
    // The refusal returned BEFORE the UPDATE: the other four rows are untouched.
    expect(okRun(s.run(ids[0]!))!.claimedBy).toBe(DEAD);
  });

  it('is ONE transaction — an attribution row that throws rolls the whole rewrite back', () => {
    const s = store();
    const ids = fiveWaves(s);
    // The property `tx()` buys (db.ts:245-257, `BEGIN IMMEDIATE`) and the reason
    // this method may not be three public store calls in a row: a crash between
    // the UPDATE and the attribution rows leaves a program whose runs name a
    // coordinator no `run_events` row ever says arrived. Patched on the instance
    // because nothing else in this store can be made to fail on demand.
    const patched = s as unknown as { recordRunEvent: () => void };
    patched.recordRunEvent = () => { throw new Error('attribution failed'); };
    expect(() => s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toThrow('attribution failed');
    expect(ids.map((id) => okRun(s.run(id))!.claimedBy)).toEqual([DEAD, DEAD, DEAD, DEAD, DEAD]);
  });
});

// ─── program-leverage wave 5, fix round: the reclaim's MAIL half ────────────
//
// Blocking review MAJOR 1 (`D-1141`/`D-1142`) and MINOR 9 (`D-1143`). The
// reclaim used to rewrite `runs.claimedBy` and nothing else, so a wave-done the
// worker queued minutes earlier stayed addressed to the corpse — `GET /api/mail`
// is recipient-scoped, `mail_deliveries.toId` is frozen at queue time, and the
// heir's box read empty while the sweep walked the report to `undeliverable`.
//
// The four arms of the ruling are four CLAUSES of one statement, not four
// branches, so each one gets a test that dies when its clause is removed — the
// mutation table records which. `mail.toId` is what decides: it keeps the
// PRE-resolution addressing (`coordinator`, or a literal id) beside
// `mail_deliveries.toId`'s resolved answer.
describe('CoordStore.reclaimProgram — the mail follows the chair (D-1141/D-1142/D-1143)', () => {
  const DEAD = 'ccrc-pwa-old-coordinator';
  const LIVE = 'ccrc-pwa-new-coordinator';
  const WORKER = 'ccrc-pwa-wave-worker';

  /** The wedge as it is actually found: five waves under ONE coordinator, wave 1
   *  already closed — `fiveWaves` above, minus the export. Re-declared rather
   *  than shared because this block's fixtures also queue mail against those ids
   *  and a shared helper would have to grow a mail argument for one caller. */
  const waves = (s: CoordStore): number[] => {
    const ids: number[] = [];
    for (let w = 1; w <= 5; w++) {
      ids.push((openRun(s, { wave: w, waveOf: 5, claimedBy: DEAD }) as { id: number }).id);
    }
    return ids;
  };

  /** One mail plus its one delivery, the way `POST /api/mail` writes the pair:
   *  `mail.toId` is what the SENDER addressed (the role, or a literal id) and
   *  `mail_deliveries.toId` is the RESOLVED recipient. Handing both separately is
   *  the whole point — the fix turns on them being able to differ. */
  const queue = (
    s: CoordStore,
    m: { fromId?: string; toId: string; runId: number | null; subject?: string },
    deliverTo: string,
  ): number => {
    const mail = s.insertMail({
      fromId: m.fromId ?? WORKER, fromUuid: `u-${m.fromId ?? WORKER}`, toId: m.toId,
      runId: m.runId, kind: 'status', subject: m.subject ?? 'wave-done',
      body: 'the wave is done', artifacts: [],
    });
    return s.queueDelivery(mail.id, deliverTo, 'envelope rendered once, at queue time').id;
  };

  /** The delivery row's four load-bearing columns. Read with the store's own
   *  handle: no public method returns `rejectCode`, and `delivery(id)` narrows
   *  away exactly the columns these assertions are about. */
  const del = (s: CoordStore, id: number) =>
    s.db.prepare('SELECT toId, state, rejectCode, lastError FROM mail_deliveries WHERE id = ?')
      .get(id) as { toId: string; state: string; rejectCode: string | null; lastError: string | null };

  /** An outstanding `program-kickoff` to `toId`, keyed exactly as
   *  `queueProgramKickoff` keys it: sender `operator`, no run, the literal
   *  session id as `mail.toId`, and the shared subject constant. */
  const kickoff = (s: CoordStore, toId: string): number =>
    queue(s, { fromId: 'operator', toId, runId: null, subject: PROGRAM_KICKOFF_SUBJECT }, toId);

  it('ARM (a): a role-addressed wave-done for THIS program is repointed to the heir', () => {
    const s = store();
    const ids = waves(s);
    const d = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    // Anti-vacuity, in the direction the bug was actually reported: the heir's
    // box is EMPTY before the reclaim and the corpse holds the report.
    expect(s.outstandingMailFor(LIVE)).toEqual([]);
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId)).toEqual([d]);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    expect(del(s, d).toId).toBe(LIVE);
    // Repointed, NOT parked: the delivery is still exactly as outstanding as it
    // was, which is what makes it reachable at all.
    expect(del(s, d).state).toBe('queued');
    expect(del(s, d).lastError).toBeNull();
    expect(s.outstandingMailFor(LIVE).map((m) => m.deliveryId)).toEqual([d]);
    expect(s.outstandingMailFor(DEAD)).toEqual([]);
  });

  it('ARM (b): a mail addressed to a literal session id is LEFT — it was sent to a session', () => {
    const s = store();
    const ids = waves(s);
    // Identical in every way to arm (a)'s row except `mail.toId`, which is the
    // only column that distinguishes "sent to the chair" from "sent to you".
    const d = queue(s, { toId: DEAD, runId: ids[3]! }, DEAD);
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });
    expect(del(s, d)).toMatchObject({ toId: DEAD, state: 'queued' });
  });

  it('ARM (c): an acked delivery and an already-parked one are NEVER moved', () => {
    const s = store();
    const ids = waves(s);
    const acked = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    const parked = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    expect(s.markAcked(acked, 1_776_000_000_000)).toEqual({ ok: true, state: 'acked' });
    s.rejectDelivery(parked, 'undeliverable', 'recipient session is stopped');
    // …and one live row beside them, so a mutation that drops the state clause
    // cannot pass by moving nothing at all.
    const live = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    expect(del(s, acked)).toMatchObject({ toId: DEAD, state: 'acked' });
    expect(del(s, parked)).toMatchObject({ toId: DEAD, state: 'rejected' });
    expect(del(s, live).toId).toBe(LIVE);
  });

  it('ARM (d) — THE FOLD (D-1142), pinned as a decision: role-addressed with NO runId is LEFT', () => {
    const s = store();
    const ids = waves(s);
    // Reachable, not hypothetical: `POST /api/mail` accepts `{toId:'coordinator',
    // runId:null}` and resolves it through `soleActiveCoordinator()`'s
    // single-active-program arm. Once queued, nothing on the row records WHICH
    // program the sender meant — the resolution is spent — so repointing it would
    // be a guess on a door whose whole discipline is refusing to guess. The inner
    // JOIN drops it; this pins that as a decision rather than an accident.
    const d = queue(s, { toId: 'coordinator', runId: null }, DEAD);
    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });
    // Not repointed AND not cancelled: it is not a kickoff either.
    expect(del(s, d)).toMatchObject({ toId: DEAD, state: 'queued', lastError: null });
    // …and it is still visible to the party who CAN tell which program it meant.
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId)).toEqual([d]);
  });

  /** Abandonment parks a role-addressed report can wear, one per writer that
   *  actually writes one — all five `store.rejectDelivery` call sites in
   *  `server/src/watch.ts`'s mail lane, named rather than numbered (D-1445: the
   *  five line numbers that stood here were short by exactly 33 and had NEVER
   *  been right in this tree, because three wave-8 commits added those lines
   *  above them before the comment citing them was written): the registry-absent
   *  park, whose second string covers a purged-after-delivery row; the
   *  session-dead park, which writes a TEMPLATE — `recipient session is ${lc}`
   *  — of which this is one instantiation; the replay-ceiling park; and the two
   *  send-never-landed parks (`res.error`).
   *
   *  ONLY `MAIL_REPLAY_CEILING_ERROR` IS DRIFT-PROOF, and saying so is the
   *  point: it is imported from the store, the other four are literals typed
   *  from the writers named above. The list is BREADTH, not a contract — what
   *  the predicate actually keys on is a park NOT being one of the two
   *  deliberate cancels, so a sixth abandonment string would be re-queued by
   *  this arm whether or not it is listed here. */
  const ABANDONMENT_ERRORS = [
    'recipient not in registry',
    'recipient purged after this message was delivered, and never acked',
    'recipient session is stopped',
    MAIL_REPLAY_CEILING_ERROR,
    'enter-ignored',
  ] as const;

  /** A park wearing a REAL envelope, not the block's placeholder. M6 in the
   *  mutation table is "reuse the parked row's stored envelope", and against
   *  `queue()`'s placeholder string (`'envelope rendered once, at queue time'`)
   *  that mutant would red because the fixture never had a `to:` line at
   *  all — the right colour for the wrong reason. Rendered through
   *  `renderEnvelope`, the same function the ingress uses, so a reused envelope
   *  really does name the CORPSE and really does carry an `ack:` id `markAcked`
   *  refuses. */
  const parkRendered = (
    s: CoordStore, mailToId: string, runId: number, lastError: string,
  ): number => {
    const r = okRun(s.run(runId))!;
    const mail = s.insertMail({ fromId: WORKER, fromUuid: `u-${WORKER}`, toId: mailToId,
      runId, kind: 'status', subject: 'wave-done', body: 'the wave is done', artifacts: [] });
    const d = s.queueDelivery(mail.id, DEAD, '');
    s.setDeliveryEnvelope(d.id, renderEnvelope({
      id: d.id, fromId: WORKER, toId: DEAD, runId,
      program: r.program, wave: r.wave, waveOf: r.waveOf,
      kind: 'status', subject: 'wave-done', body: 'the wave is done', artifacts: [],
    }));
    s.rejectDelivery(d.id, 'undeliverable', lastError);
    return d.id;
  };

  /** The `park` the two `park(s, queue(s, …), …)` lines below use: a delivery
   *  the block already queued, walked to an abandonment park. Kept beside
   *  `parkRendered` rather than folded into it — those two rows are the ones
   *  whose envelope is never read, so the cheap placeholder is honest there. */
  const park = (s: CoordStore, id: number, lastError: string): number => {
    s.rejectDelivery(id, 'undeliverable', lastError);
    return id;
  };

  /** The state `reclaimProgram`'s own comment (store.ts:648-656) says is real: a
   *  program whose rows disagree about the claimant — "a hand-recovered row, a
   *  `reconstruct` a human finished by hand" — so `displaced` has two members.
   *  Written by hand because it is the only way: `openRun` REFUSES a second
   *  claimant (see `CoordStore: runs` → 'refuses a second coordinator rather
   *  than arbitrating'), which is exactly why this is a fixture and not a
   *  scenario. */
  const splitClaim = (s: CoordStore, runId: number, other: string): void => {
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(other, runId);
  };

  it('ARM (e): an ABANDONED role-addressed report reaches the heir as a NEW delivery', () => {
    const s = store();
    const ids = waves(s);
    const parked = ABANDONMENT_ERRORS.map((e) => parkRendered(s, 'coordinator', ids[3]!, e));

    // ANTI-VACUITY, in the direction the wedge was actually reported: every one
    // of these is visible on the CORPSE before the reclaim — that IS the leak —
    // and the heir's box is empty.
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId).sort((a, b) => a - b))
      .toEqual([...parked].sort((a, b) => a - b));
    expect(s.outstandingMailFor(LIVE)).toEqual([]);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    // The park is UNTOUCHED — this is a new delivery, not a reopen, and arm
    // (c)'s sentence stands exactly as it was written.
    parked.forEach((d, i) => {
      expect(del(s, d)).toMatchObject({
        toId: DEAD, state: 'rejected', rejectCode: 'undeliverable',
        lastError: ABANDONMENT_ERRORS[i]!,
      });
    });

    // …and the heir holds ONE queued delivery per parked mail, none of them the
    // parked row itself.
    const heir = s.outstandingMailFor(LIVE);
    expect(heir.map((m) => m.state)).toEqual(parked.map(() => 'queued'));
    expect(new Set(heir.map((m) => m.id)))
      .toEqual(new Set(parked.map((d) => s.delivery(d)!.mailId)));
    for (const m of heir) expect(parked).not.toContain(m.deliveryId);

    // The two lines a re-used envelope could never have carried: it names the
    // HEIR, and its `ack:` names its OWN delivery id (`mail.id` and
    // `mail_deliveries.id` are separate sequences — D-41). The parks above were
    // given REAL envelopes naming DEAD, so this measures the distinction rather
    // than the absence of a fixture.
    //
    // AND THE REST OF IT (D-1425 fix round). `to:` and `ack:` were the only two
    // fields under test, which left every other field of the re-rendered
    // envelope free: `fromId: r.fromId -> fromId: to`, `kind: … -> 'unknown'`
    // and dropping `runId` each passed 413 tests across 8 suites. `from:` is the
    // WORKER who wrote the report — a re-queue changes who READS a message,
    // never who sent it — and the `run:` line is what tells the heir which wave
    // of which program it is being handed.
    const wave = okRun(s.run(ids[3]!))!;
    for (const m of heir) {
      const env = s.deliveryEnvelope(m.deliveryId)!.envelope;
      expect(env).toContain(`to: ${LIVE}`);
      expect(env).toContain(`ack: ccrc-api mail ack ${m.deliveryId} `);
      expect(env).toContain(`from: ${WORKER}`);
      expect(env).toContain('kind: status');
      expect(env).toContain('subject: wave-done');
      expect(env).toContain(
        `run: ${ids[3]!} (program:${wave.program} wave ${wave.wave}/${wave.waveOf!})`);
    }
  });

  it('a stored `kind` that is not a MailKind is re-queued as `unknown`, never asserted', () => {
    // THE OTHER DIRECTION of `isMailKind(r.kind) ? r.kind : 'unknown'`, which
    // was measured in NEITHER. `insertMail`'s parameter is already `MailKind`,
    // so the false branch is dead through every typed path — which is exactly
    // why the method narrows instead of casting: a cast would have been this
    // writer asserting what it never checked. Reached the only way it can be,
    // by writing the column directly — a hand-repaired row, or one an older
    // build wrote — so the branch is measured rather than argued.
    const s = store();
    const ids = waves(s);
    const parked = parkRendered(s, 'coordinator', ids[3]!, 'recipient session is stopped');
    const mailId = s.delivery(parked)!.mailId;
    s.db.prepare('UPDATE mail SET kind = ? WHERE id = ?').run('not-a-kind', mailId);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    const heir = s.outstandingMailFor(LIVE);
    expect(heir.map((m) => m.id)).toEqual([mailId]);
    expect(s.deliveryEnvelope(heir[0]!.deliveryId)!.envelope).toContain('kind: unknown');
  });

  it('answers HOW MANY rows it re-queued — the count its only caller drops', () => {
    // `reclaimProgram` discards this method's return value, so `return 0` passes
    // every suite that reaches it through the door. Called directly instead —
    // the cast idiom the rollback test below already uses — because the method's
    // own contract is the only thing left that can hold the number honest.
    // Written down as a fact about the tree, not a complaint: the count has no
    // production reader yet, and this test is what would go red if one appeared
    // and got a constant.
    const s = store();
    const ids = waves(s);
    parkRendered(s, 'coordinator', ids[3]!, 'recipient session is stopped');
    parkRendered(s, 'coordinator', ids[3]!, MAIL_REPLAY_CEILING_ERROR);
    const reach = s as unknown as {
      requeueAbandonedMail: (role: { role: 'coordinator'; program: string },
                             to: string, d: readonly string[]) => number;
    };

    expect(reach.requeueAbandonedMail({ role: 'coordinator', program: 'build4' }, LIVE, [DEAD])).toBe(2);
    // Again, with nothing left to move: the `NOT EXISTS` guard sees the two rows
    // the first call minted, so the answer is 0 rather than 2 a second time —
    // which is also why the number cannot be pinned as a constant.
    expect(reach.requeueAbandonedMail({ role: 'coordinator', program: 'build4' }, LIVE, [DEAD])).toBe(0);
  });

  it('re-queues exactly the abandoned role mail this program owes the chair — nothing else', () => {
    const s = store();
    const ids = waves(s);
    const other = (openRun(s, { program: 'sibling', wave: 1, waveOf: 1, claimedBy: `${DEAD}-sibling` }) as
      { id: number }).id;
    // Programme lifecycle W1 (R11): one session no longer opens a second programme; an older build's claim is written here.
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(DEAD, other);

    // MOVES.
    const mine = parkRendered(s, 'coordinator', ids[3]!, 'recipient session is stopped');
    // STAYS (1): addressed to a literal session id — arm (b).
    const literal = parkRendered(s, DEAD, ids[3]!, 'recipient session is stopped');
    // STAYS (2): role-addressed with no run — arm (d), D-1142's fold, still shut.
    const noRun = park(s, queue(s, { toId: 'coordinator', runId: null }, DEAD),
      'recipient session is stopped');
    // STAYS (3): a sibling program's chair.
    const sibling = parkRendered(s, 'coordinator', other, 'recipient session is stopped');
    // STAYS (4): a third session this reclaim displaced nobody from.
    const bystander = park(s, queue(s, { toId: 'coordinator', runId: ids[3]! }, 'ccrc-pwa-uninvolved'),
      'recipient session is stopped');
    // STAYS (5): a DELIBERATE cancel. `cancelOutstandingDeliveries` is called
    //   from `closeRun`, which also advances the run — so in the field this park
    //   and a terminal run arrive TOGETHER and the two exclusion clauses double-
    //   cover the row. This calls the store's own public writer WITHOUT the
    //   advance (its docstring blesses the standalone call), so the row is
    //   excluded by the deliberate-cancel clause alone.
    const closedRunMail = queue(s, { toId: 'coordinator', runId: ids[0]! }, DEAD);
    s.cancelOutstandingDeliveries(ids[0]!);
    // STAYS (6): an ABANDONMENT park whose own run has since gone terminal.
    //   `planned -> failed` is a legal single transition (`RUN_TRANSITIONS`,
    //   shared/api.ts) and a bare `advance` does not park anything, so this
    //   reaches a terminal run without `closeRun` — the terminal-run clause is
    //   the only thing excluding it. The same trick the I2(a) case uses.
    const failedRunMail = parkRendered(s, 'coordinator', ids[1]!, 'recipient session is stopped');
    expect(s.advance(ids[1]!, 'failed', 'operator')).toMatchObject({ ok: true });

    // THE PREMISE, established rather than assumed: the corpse's own mailbox
    // already answers which parks still need a human — and it is that set, minus
    // what the ADDRESSING rules keep in place, that the heir must inherit.
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId).sort((a, b) => a - b))
      .toEqual([mine, literal, noRun, sibling].sort((a, b) => a - b));

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    const heir = s.outstandingMailFor(LIVE);
    expect(heir.map((m) => m.id)).toEqual([s.delivery(mine)!.mailId]);
    expect(heir[0]!.deliveryId).not.toBe(mine);
    for (const d of [mine, literal, noRun, sibling, bystander, closedRunMail, failedRunMail]) {
      expect(del(s, d).toId, `delivery ${d} was moved`).not.toBe(LIVE);
    }
    // Exactly one row addressed to the heir exists AT ALL — history read, not
    // the outstanding one — so no second delivery slipped in for a mail this arm
    // was supposed to leave alone.
    expect(s.mailForRecipient(LIVE).map((m) => m.deliveryId)).toEqual([heir[0]!.deliveryId]);
  });

  it('one mail parked against TWO displaced claimants reaches the heir once, not twice', () => {
    // THE HAZARD THIS TREE HAS NEVER HAD BEFORE. `mail_deliveries` has no unique
    // constraint on (mailId, toId) — neither of its two indexes is unique
    // (schema.ts) — and until this arm nothing ever wrote a second delivery
    // for one mail. Two claimants is the state reclaimProgram's own comment
    // (store.ts:648-656) says is reachable.
    const s = store();
    const ids = waves(s);
    const OTHER = 'ccrc-pwa-second-corpse';
    splitClaim(s, ids[0]!, OTHER);

    const mail = s.insertMail({ fromId: WORKER, fromUuid: `u-${WORKER}`, toId: 'coordinator',
      runId: ids[3]!, kind: 'status', subject: 'wave-done', body: 'the wave is done', artifacts: [] });
    const toDead = s.queueDelivery(mail.id, DEAD, 'envelope rendered once, at queue time').id;
    const toOther = s.queueDelivery(mail.id, OTHER, 'envelope rendered once, at queue time').id;
    s.rejectDelivery(toDead, 'undeliverable', 'recipient session is stopped');
    s.rejectDelivery(toOther, 'undeliverable', 'recipient session is stopped');

    // THE PREMISE: both parks are candidates before the reclaim — each is on a
    // displaced claimant's box and each reads as needing a human.
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId)).toEqual([toDead]);
    expect(s.outstandingMailFor(OTHER).map((m) => m.deliveryId)).toEqual([toOther]);

    const r = s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null);
    expect(r).toMatchObject({ ok: true });

    // ONE new delivery, for ONE mail — the heir is not told the same thing twice.
    expect(s.mailForRecipient(LIVE).map((m) => m.id)).toEqual([mail.id]);
  });

  it('never re-queues a mail the heir can already read — which is why it runs after the repoint', () => {
    // ANTI-REGRESSION, and flagged as such rather than dressed up: this case is
    // GREEN before the fifth arm exists (nothing re-queues anything), so its
    // red-first proof is the mutation table, where dropping the NOT EXISTS
    // clause and moving the call above `repointCoordinatorMail` are each
    // measured RED.
    const s = store();
    const ids = waves(s);
    const OTHER = 'ccrc-pwa-second-corpse';
    splitClaim(s, ids[0]!, OTHER);

    const mail = s.insertMail({ fromId: WORKER, fromUuid: `u-${WORKER}`, toId: 'coordinator',
      runId: ids[3]!, kind: 'status', subject: 'wave-done', body: 'the wave is done', artifacts: [] });
    // One delivery still OUTSTANDING on one displaced claimant — arm (c) moves
    // this one — and one PARKED on the other, which is arm (e)'s candidate.
    const live = s.queueDelivery(mail.id, OTHER, 'envelope rendered once, at queue time').id;
    const dead = s.queueDelivery(mail.id, DEAD, 'envelope rendered once, at queue time').id;
    s.rejectDelivery(dead, 'undeliverable', 'recipient session is stopped');

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    // The repoint moved the outstanding row; the park was left; and NO third row
    // was minted, because the heir can already read that message.
    expect(del(s, live).toId).toBe(LIVE);
    expect(del(s, dead)).toMatchObject({ toId: DEAD, state: 'rejected' });
    expect(s.mailForRecipient(LIVE).map((m) => m.deliveryId)).toEqual([live]);
  });

  it('the re-queue leaves the wave unread badge alone — unreadMail is keyed by the run session', () => {
    // THE READER THE NEW DOCSTRING NAMES, MEASURED. `unreadMailCount(runId,
    // sessionId)` is called from `hydrateRun` with `row.sessionId` — the run's
    // WORKER — never with `claimedBy`, so a delivery to the heir CHAIR must not
    // move it. A bare `toBe(0)` would be true for a reason that has nothing to
    // do with this arm (the counter short-circuits to 0 on a null sessionId), so
    // the premise is established first: give the wave its worker and one unread
    // message, and the badge reads 1.
    const s = store();
    const ids = waves(s);
    s.setSession(ids[3]!, WORKER);
    queue(s, { toId: WORKER, runId: ids[3]! }, WORKER);
    expect(okRun(s.run(ids[3]!))!.unreadMail).toBe(1);

    const parked = parkRendered(s, 'coordinator', ids[3]!, 'recipient session is stopped');
    expect(okRun(s.run(ids[3]!))!.unreadMail).toBe(1);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    // The heir really did get the report…
    expect(s.outstandingMailFor(LIVE).map((m) => m.id)).toEqual([s.delivery(parked)!.mailId]);
    // …and the wave's badge did not move.
    expect(okRun(s.run(ids[3]!))!.unreadMail).toBe(1);
  });

  it('the fifth arm is in the SAME transaction — a throw rolls back runs, mail AND the re-queue', () => {
    const s = store();
    const ids = waves(s);
    const parked = parkRendered(s, 'coordinator', ids[3]!, 'recipient session is stopped');
    const patched = s as unknown as { requeueAbandonedMail: () => void };
    patched.requeueAbandonedMail = () => { throw new Error('requeue failed'); };

    expect(() => s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toThrow('requeue failed');

    expect(ids.map((id) => okRun(s.run(id))!.claimedBy)).toEqual([DEAD, DEAD, DEAD, DEAD, DEAD]);
    expect(del(s, parked).toId).toBe(DEAD);
    expect(s.mailForRecipient(LIVE)).toEqual([]);
  });

  it('scopes the repoint to THIS program: a sibling program’s coordinator mail is untouched', () => {
    const s = store();
    const ids = waves(s);
    const other = (openRun(s, { program: 'sibling', wave: 1, waveOf: 1, claimedBy: `${DEAD}-sibling` }) as
      { id: number }).id;
    // Programme lifecycle W1 (R11): one session no longer opens a second programme; an older build's claim is written here.
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(DEAD, other);
    const mine = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    const theirs = queue(s, { toId: 'coordinator', runId: other }, DEAD);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    expect(del(s, mine).toId).toBe(LIVE);
    // The sibling program still names DEAD as its own coordinator — this door
    // hands over ONE program — so its mail must stay where its chair is.
    expect(okRun(s.run(other))!.claimedBy).toBe(DEAD);
    expect(del(s, theirs).toId).toBe(DEAD);
  });

  it('D-1143 + THE DISJOINTNESS: one reclaim repoints the report and CANCELS the kickoff', () => {
    // The two statements are disjoint BY CONSTRUCTION — the cancel matches only
    // `mail.runId IS NULL`, the repoint only rows that JOIN a `runs` row — and
    // this is the measurement rather than the claim: after ONE reclaim, each row
    // wears exactly one of the two outcomes and neither wears the other's.
    const s = store();
    const ids = waves(s);
    const report = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    const k = kickoff(s, DEAD);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    // The report moved and was NOT parked by the cancel.
    expect(del(s, report)).toMatchObject({ toId: LIVE, state: 'queued', lastError: null });
    // The kickoff was parked and was NOT moved by the repoint: it is an
    // instruction to take a chair that has just been given to somebody else, and
    // handing it to the heir would brief the heir to do what it is already doing.
    expect(del(s, k)).toMatchObject({
      toId: DEAD, state: 'rejected', rejectCode: 'undeliverable',
      lastError: MAIL_RECLAIM_CANCELLED_ERROR,
    });
    // …and the heir's box holds the report ALONE.
    expect(s.outstandingMailFor(LIVE).map((m) => m.deliveryId)).toEqual([report]);
  });

  it('D-1143 read side: the cancelled kickoff stops reading as mail that needs attention', () => {
    // The half a writer cannot fix. `OUTSTANDING_OR_ABANDONED_SQL` keeps a
    // `rejected` row VISIBLE unless its park is a deliberate one, and the
    // kickoff's `mail.runId` is NULL so the terminal-run arm cannot reach it
    // either. Without `MAIL_RECLAIM_CANCELLED_ERROR` in the exclusion, the corpse
    // — an id `ccd start`/`ws-restore` can bring back, and `_ws_slug_new` can
    // re-mint — would open its mail strip on a kickoff for a program somebody
    // else now holds: MINOR 9's own hazard, re-entered through the READ side.
    const s = store();
    const ids = waves(s);
    s.setSession(ids[4]!, DEAD);
    const k = kickoff(s, DEAD);
    expect(s.outstandingMailFor(DEAD).map((m) => m.deliveryId)).toEqual([k]);
    // …and it never reached `RunSummary.unreadMail` in the first place, before or
    // after: that count is `m.runId = ?`-scoped and a kickoff names no run.
    expect(okRun(s.run(ids[4]!))!.unreadMail).toBe(0);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    expect(s.outstandingMailFor(DEAD)).toEqual([]);
    expect(s.outstandingMailFor(LIVE)).toEqual([]);
    expect(okRun(s.run(ids[4]!))!.unreadMail).toBe(0);
    // The record itself survives — nothing DELETEs from `mail_deliveries` — so
    // the operator's own history read still finds it.
    expect(s.mailForRecipient(DEAD).map((m) => m.deliveryId)).toEqual([k]);
  });

  it('cancels ONLY the displaced claimant’s kickoff — never a bystander’s, never on a no-op', () => {
    const s = store();
    const ids = waves(s);
    const bystander = kickoff(s, 'ccrc-pwa-uninvolved');
    const heirs = kickoff(s, LIVE);
    const mine = kickoff(s, DEAD);

    // A `to` that already holds the chair displaces nobody: `moved` is empty, so
    // the mail half never runs at all and the current coordinator's own unread
    // kickoff survives the operator re-typing the id the board already shows.
    expect(s.reclaimProgram(ids[4]!, DEAD, 1_777_000_000_000, null))
      .toMatchObject({ ok: true, runIds: [] });
    expect(del(s, mine).state).toBe('queued');

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });
    expect(del(s, mine).state).toBe('rejected');
    // The heir's own kickoff is the one message that must survive: it is what
    // told this session to take the chair it is now taking.
    expect(del(s, heirs).state).toBe('queued');
    expect(del(s, bystander).state).toBe('queued');
  });

  it('a PEER mail that happens to carry the kickoff subject is not cancelled', () => {
    // `subject` on the peer lane is caller-chosen free text (D-1041's own
    // finding), so the cancel keys on the whole dedupe triple — sender, no run,
    // subject — and not on the subject alone. Without `fromId`, an operator
    // clearing a wedge would terminate an unrelated worker-to-worker message.
    const s = store();
    const ids = waves(s);
    const peer = queue(s,
      { fromId: WORKER, toId: DEAD, runId: null, subject: PROGRAM_KICKOFF_SUBJECT }, DEAD);
    const real = kickoff(s, DEAD);

    expect(s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toMatchObject({ ok: true });

    expect(del(s, peer).state).toBe('queued');
    expect(del(s, real).state).toBe('rejected');
  });

  it('the MAIL half is inside the SAME transaction — a throw rolls back runs AND mail', () => {
    // `DatabaseSync` transactions do not nest, so the mail statements had to be
    // plain statements inside `reclaimProgram`'s own `tx()` rather than public
    // methods holding one. This is the property that buys: patched on the
    // instance (the idiom the sibling suite above already uses for
    // `recordRunEvent`, because nothing else here can be made to fail on demand).
    const s = store();
    const ids = waves(s);
    const report = queue(s, { toId: 'coordinator', runId: ids[3]! }, DEAD);
    const k = kickoff(s, DEAD);
    const patched = s as unknown as { repointCoordinatorMail: () => void };
    patched.repointCoordinatorMail = () => { throw new Error('repoint failed'); };

    expect(() => s.reclaimProgram(ids[4]!, LIVE, 1_777_000_000_000, null)).toThrow('repoint failed');

    expect(ids.map((id) => okRun(s.run(id))!.claimedBy)).toEqual([DEAD, DEAD, DEAD, DEAD, DEAD]);
    expect(del(s, report).toId).toBe(DEAD);
    // The cancel ran BEFORE the throw and is gone with it: one commit, not three.
    expect(del(s, k).state).toBe('queued');
  });
});

// The sweep asks one question of this store and nothing else asked it before:
// which sessions are COORDINATING something live. Three of the four tests below
// exist for a direction the obvious implementation gets wrong — the worker
// column, a terminal row, a repeated coordinator (D-1241).
describe('CoordStore: the coord feed kind', () => {
  it('round-trips a coord feed event through the durable table', () => {
    // The absence half is what makes this worth a test: `feedEvents` reads
    // `kind` back through `isNotifyKind`, so before the union grew a seventh
    // member a 'coord' row came back as 'unknown' — a fixture asserting only
    // that the row lands would have passed against exactly that defect.
    const s = store();
    s.recordFeedEvent('epoch-1', { seq: 1, at: 10, kind: 'coord', sessionId: '',
      title: 'caps', body: 'workers 3 to 5', runId: null });
    expect(s.feedEvents(10)).toEqual([
      { seq: 1, at: 10, kind: 'coord', sessionId: '', title: 'caps', body: 'workers 3 to 5', runId: null },
    ]);
  });

  // Wave 8 item A: the same absence-half defect `isNotifyKind` guards against, for the eighth member
  // `NOTIFY_KINDS` gained (M-A7) — a row would otherwise come back 'unknown' rather than 'update'.
  it('round-trips an update feed event through the durable table', () => {
    const s = store();
    s.recordFeedEvent('epoch-1', { seq: 1, at: 10, kind: 'update', sessionId: '',
      title: 'update fleet: auto update to v0.0.10', body: 'lease held', runId: null });
    expect(s.feedEvents(10)).toEqual([
      { seq: 1, at: 10, kind: 'update', sessionId: '', title: 'update fleet: auto update to v0.0.10', body: 'lease held', runId: null },
    ]);
  });
});

describe('the durable feed carries the run it is about', () => {
  it('stores and returns runId, and answers null for an event about no run', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordinator' });
    if (!('id' in r)) throw new Error('open refused');
    s.recordFeedEvent('epoch-1', { seq: 1, at: 1000, kind: 'mail', sessionId: 'demo-quiet-mesa',
      title: 't', body: 'b', runId: r.id });
    // An `ask` is about a SESSION and belongs to no run. Programless, not
    // unmeasured — and it must still be in the unfiltered feed.
    s.recordFeedEvent('epoch-1', { seq: 2, at: 1001, kind: 'ask', sessionId: 'demo-quiet-mesa',
      title: 'q', body: '', runId: null });
    expect(s.feedEvents(10).map((e) => e.runId)).toEqual([r.id, null]);
  });
});

describe('programHome', () => {
  it('answers the stored home, and null for a programme that stores none', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordinator' });
    if (!('id' in r)) throw new Error('open refused');
    expect(s.programHome('build4')).toBeNull();
  });
});

describe('CoordStore: openCoordinatorIds', () => {
  it('names a session that is the claimedBy of a non-terminal run', () => {
    const s = store();
    openRun(s, { claimedBy: 'the-coordinator' });
    expect(s.openCoordinatorIds()).toEqual(['the-coordinator']);
  });

  it('does NOT name a session whose only claimed run is terminal', () => {
    // The reclaim trap. `reclaimProgram` rewrites `claimedBy` across EVERY run
    // of a programme, terminal rows included, so "appears in some claimedBy" is
    // not the fact this method answers.
    const s = store();
    const r = openRun(s, { claimedBy: 'the-corpse' }) as { id: number };
    expect(s.advance(r.id, 'dispatched', 'operator')).toMatchObject({ ok: true });
    expect(s.advance(r.id, 'closing', 'operator')).toMatchObject({ ok: true });
    expect(s.advance(r.id, 'done', 'operator')).toMatchObject({ ok: true });
    expect(s.openCoordinatorIds()).toEqual([]);
  });

  it('does NOT name a session whose only claimed run FAILED', () => {
    // The other terminal state, which the shipped predicate names explicitly
    // and a predicate derived from RUN_TRANSITIONS would too — but a predicate
    // that only excluded 'done' would not.
    const s = store();
    const r = openRun(s, { claimedBy: 'the-corpse' }) as { id: number };
    expect(s.advance(r.id, 'failed', 'operator')).toMatchObject({ ok: true });
    expect(s.openCoordinatorIds()).toEqual([]);
  });

  it('names the COORDINATOR and not the WORKER — sessionId is not claimedBy', () => {
    // The direction `openRunsForSession` would have got exactly backwards.
    const s = store();
    const r = openRun(s, { claimedBy: 'the-coordinator' }) as { id: number };
    s.markDispatched(r.id, 'the-worker', 'ws-1', 'ws/ws-1', false);
    expect(s.openCoordinatorIds()).toEqual(['the-coordinator']);
  });

  it('names one coordinator once, however many open runs it holds', () => {
    const s = store();
    openRun(s, { claimedBy: 'the-coordinator' });
    openRun(s, { claimedBy: 'the-coordinator', wave: 2 });
    expect(s.openCoordinatorIds()).toEqual(['the-coordinator']);
  });

  it('names two different coordinators when two programs are live', () => {
    // The fixture that could witness a scan collapsing to a single row.
    const s = store();
    openRun(s, { claimedBy: 'coordinator-a' });
    openRun(s, { program: 'other', title: 'Other', claimedBy: 'coordinator-b' });
    expect(s.openCoordinatorIds().sort()).toEqual(['coordinator-a', 'coordinator-b']);
  });

  it('skips a RECONSTRUCTED run, whose claimedBy is null — and does not answer [null]', () => {
    // The `claimedBy IS NOT NULL` half, and it needs this fixture because
    // `openRun` cannot produce the row: `reconstruct`'s disaster-recovery
    // INSERT is the one writer in the tree that binds `claimedBy` to null
    // (`store.ts:2406`), and it rebuilds a live, NON-terminal wave. Without the
    // guard the method answers `[null]` typed `string[]` — a null wearing a
    // session id's type, straight into a `Set` the mail lane then asks about.
    const s = store();
    const rebuilt = s.reconstruct({
      ledger: { slug: 'build4', title: 'Transcript surface',
                waves: [{ wave: 1, of: 5, handoffCommit: null }] },
      registry: { sessionId: 'ccrc-pwa-quiet-mesa', project: 'ccrc-pwa',
                  workspace: 'quiet-mesa', branch: 'ws/quiet-mesa',
                  held: 'program:build4 wave:1/5' },
      prHistory: [],
    });
    // The premise, established rather than assumed: a NON-terminal row exists,
    // and its claimedBy really is null.
    expect(rebuilt.map((r) => r.state)).toEqual(['working']);
    expect(okRun(s.run(rebuilt[0]!.id))!.claimedBy).toBeNull();
    expect(s.openCoordinatorIds()).toEqual([]);
  });

  it('is empty on a store with no runs at all', () => {
    expect(store().openCoordinatorIds()).toEqual([]);
  });
});

describe('CoordStore.childReclaimCoordinatorClaims — the displacement-row selection is case-sensitive', () => {
  // `reclaimProgram` writes its own displacement rows lower-case
  // (`reclaim:<from> -> <to>`), and both parsers' own `startsWith('reclaim:')`
  // check is case-sensitive. An operator can write ANY text into a run's own
  // trail by hand, so a row that merely starts with the same six letters in a
  // different case must never be read as this writer's own — reading it that
  // way would either add a session that never coordinated anything, or
  // (worse) throw and stop the whole reclaim lane fleet-wide for a run event
  // unrelated to reclamation.
  it('an operator row `RECLAIM:x -> y` adds neither side to the map, nor makes the read throw', () => {
    const s = store();
    const r = openRun(s, { claimedBy: 'the-coordinator' }) as { id: number };
    s.recordRunEvent(r.id, 'operator', 'RECLAIM:x -> y');
    expect(() => s.childReclaimCoordinatorClaims()).not.toThrow();
    const ids = [...s.childReclaimCoordinatorClaims().keys()];
    expect(ids).not.toContain('x');
    expect(ids).not.toContain('y');
  });

  it('mixed case is refused too — `Reclaim:x -> y`', () => {
    const s = store();
    const r = openRun(s, { claimedBy: 'the-coordinator' }) as { id: number };
    s.recordRunEvent(r.id, 'operator', 'Reclaim:x -> y');
    expect(() => s.childReclaimCoordinatorClaims()).not.toThrow();
    const ids = [...s.childReclaimCoordinatorClaims().keys()];
    expect(ids).not.toContain('x');
    expect(ids).not.toContain('y');
  });

  it('the CONTROL: a genuine lower-case `reclaim:x -> y` row does yield `x`, and its heir `y`', () => {
    const s = store();
    const r = openRun(s, { claimedBy: 'the-coordinator' }) as { id: number };
    s.recordRunEvent(r.id, 'operator', 'reclaim:x -> y');
    const ids = [...s.childReclaimCoordinatorClaims().keys()];
    expect(ids).toContain('x');
    expect(ids).toContain('y');
  });
});

// K3 — the ONE store read the coordination fence reads (spec §1 rule 4, with
// spec §5.6's recycled slugs: "has coordinated" is fenced to the workspace's
// current generation by `childReclaimCoordinated`, which needs WHEN each
// claim ended, not only that one existed). Per id: `'open'` over everything,
// then `'unplaced'` over any number, then the greatest instant.
describe('CoordStore.childReclaimCoordinatorClaims — the latest instant per id', () => {
  let progN = 0;
  /** A run claimed by `by`, in a programme of its own. */
  const claimed = (s: CoordStore, by: string): { id: number; program: string } => {
    const program = `k3-prog-${++progN}`;
    // Programme lifecycle W1 (R11): one session opens one programme, so the run is opened by a claimant of its own and
    // re-pointed at `by` as an older build's claims left it (the store's readers still see every claimed run).
    const r = openRun(s, { program, title: program, claimedBy: `${by}-opener-${progN}` });
    if (!('id' in r)) throw new Error(`openRun refused: ${JSON.stringify(r)}`);
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(by, r.id);
    return { id: r.id, program };
  };
  /** Abandon it (terminal), then — when given — pin its `closedAt` by direct SQL. */
  const closed = (s: CoordStore, by: string, at?: number | string | null): { id: number; program: string } => {
    const r = claimed(s, by);
    expect(s.closeRun({ runId: r.id, finalState: 'failed', causedBy: 'test', handoffCommit: null,
      program: r.program, viaClosing: false }).ok).toBe(true);
    if (at !== undefined) s.db.prepare('UPDATE runs SET closedAt = ? WHERE id = ?').run(at, r.id);
    return r;
  };

  it('(a) a run closed at 1 000 beside an open run, both claimed by X: open', () => {
    const s = store();
    closed(s, 'X', 1_000);
    claimed(s, 'X');
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('open');
  });

  it('(b) two terminal runs, closed at 1 000 and 5 000: the LATEST, 5 000', () => {
    const s = store();
    closed(s, 'X', 1_000);
    closed(s, 'X', 5_000);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe(5_000);
  });

  it('(c) a terminal run whose closedAt is NULL is unplaced — alone, and beside a run closed at 5 000', () => {
    const s = store();
    closed(s, 'X', null);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
    closed(s, 'X', 5_000);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
  });

  it('(d) a row whose state reads `unknown` counts as open — the predicate every open read here shares', () => {
    const s = store();
    const r = closed(s, 'X', 1_000);
    s.db.prepare("UPDATE runs SET state = 'unknown' WHERE id = ?").run(r.id);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('open');
  });

  it('(e) a reclaim dates BOTH sides at its own instant: the displaced from AND the heir', () => {
    const s = store();
    const r = closed(s, 'X');
    const c = okRun(s.run(r.id))!.closedAt!;
    const d = c + 60_000;
    expect(s.reclaimProgram(r.id, 'Y', d, null)).toMatchObject({ ok: true });
    const claims = s.childReclaimCoordinatorClaims();
    expect(claims.get('X')).toBe(d);
    expect(claims.get('Y')).toBe(d);
  });

  // The heir side walks EVERY ` -> ` suffix, not only the last: an heir id that
  // itself holds ` -> ` must still be dated at the reclaim's instant. `d > c`
  // keeps that visible — the runs read alone would date the rewritten
  // `claimedBy` at the run's `closedAt`, `c`.
  it('(e2) an heir id holding ` -> ` is dated at the reclaim, as is its last suffix', () => {
    const s = store();
    const r = closed(s, 'X');
    const c = okRun(s.run(r.id))!.closedAt!;
    const d = c + 60_000;
    expect(s.reclaimProgram(r.id, 'heir -> y', d, null)).toMatchObject({ ok: true });
    const claims = s.childReclaimCoordinatorClaims();
    expect(claims.get('heir -> y')).toBe(d);
    expect(claims.get('y')).toBe(d);
  });

  it('(f) a `reclaim:` row that does not parse THROWS, as before', () => {
    const s = store();
    const r = claimed(s, 'X');
    s.recordRunEvent(r.id, 'operator', 'reclaim:mangled-with-no-arrow');
    expect(() => s.childReclaimCoordinatorClaims()).toThrow(/unparseable reclaim-displacement row/);
  });

  it('(g) a closedAt that is not a positive safe integer is unplaced — TEXT or REAL, alone and beside 5 000', () => {
    const s = store();
    closed(s, 'X', 'x');
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
    closed(s, 'X', 5_000);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
    closed(s, 'Z', 1_000.5);
    expect(s.childReclaimCoordinatorClaims().get('Z')).toBe('unplaced');
  });

  it('(h) a `reclaim:` row whose at is not a positive safe integer leaves both its sides unplaced', () => {
    const s = store();
    const r = closed(s, 'X', 1_000);
    expect(s.reclaimProgram(r.id, 'Y', 2_000, null)).toMatchObject({ ok: true });
    s.db.prepare("UPDATE run_events SET at = 'x' WHERE substr(detail, 1, 8) = 'reclaim:'").run();
    const claims = s.childReclaimCoordinatorClaims();
    expect(claims.get('X')).toBe('unplaced');
    expect(claims.get('Y')).toBe('unplaced');
  });

  // A non-canonical TEXT stamp. `Number()` reads `0x10` as 16 and `0b1` as 1 —
  // instants before any workspace's birth, so a fold that took them would call
  // the coordinator "not coordinated" (fail-open). The canonical parse leaves
  // them unplaced, which keeps the child.
  it('(i) a closedAt in a non-canonical spelling (0x10, 0b1) is unplaced — alone, and beside a run closed at 5 000', () => {
    const s = store();
    closed(s, 'X', '0x10');
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
    closed(s, 'X', 5_000);
    expect(s.childReclaimCoordinatorClaims().get('X')).toBe('unplaced');
    closed(s, 'Z', '0b1');
    expect(s.childReclaimCoordinatorClaims().get('Z')).toBe('unplaced');
  });

  it('(j) a `reclaim:` row whose at is a non-canonical spelling (0x20) leaves both its sides unplaced', () => {
    const s = store();
    const r = closed(s, 'X', 1_000);
    expect(s.reclaimProgram(r.id, 'Y', 2_000, null)).toMatchObject({ ok: true });
    s.db.prepare("UPDATE run_events SET at = '0x20' WHERE substr(detail, 1, 8) = 'reclaim:'").run();
    const claims = s.childReclaimCoordinatorClaims();
    expect(claims.get('X')).toBe('unplaced');
    expect(claims.get('Y')).toBe('unplaced');
  });

  it('an id no run names and no displacement names is absent from the map', () => {
    const s = store();
    closed(s, 'X', 1_000);
    expect(s.childReclaimCoordinatorClaims().has('never-claimed')).toBe(false);
  });
});

describe('sessionProject — which repo a reused session belongs to', () => {
  it('answers the project of the FIRST run that ever named the session, and null for one no run has', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
    const a = s.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 2, claimedBy: 'ccrc-pwa-coordinator' });
    if (!('id' in a)) throw new Error('open refused');
    s.setSession(a.id, 'demo-existing');
    expect(s.sessionProject('demo-existing')).toBe('demo');
    // ORDER BY id LIMIT 1 and not "the newest": the question is which repo the
    // WORKSPACE was created in, and that is a fact about the session's first
    // run. A later row naming the same session cannot re-home a worktree.
    const b = s.openRun({ program: 'build5', title: 'U', project: 'other-project',
      wave: 1, waveOf: 1, claimedBy: 'ccrc-pwa-coordinator-two' });
    if (!('id' in b)) throw new Error('open refused');
    s.setSession(b.id, 'demo-existing');
    expect(s.sessionProject('demo-existing')).toBe('demo');
    // ABSENCE PERMITS, and it is a real answer rather than a failure: every
    // wave-1 open that adopts an operator-made workspace lands here.
    expect(s.sessionProject('demo-never-run')).toBeNull();
  });
});

describe('the programme row remembers its home', () => {
  const store = () => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
  const open = (s: CoordStore, over: Record<string, unknown> = {}) => {
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 2, claimedBy: 'ccrc-pwa-coordinator', ...over } as Parameters<CoordStore['openRun']>[0]);
    if (!('id' in r)) throw new Error('open refused');
    return r;
  };

  it('writes homeProject on the FIRST insert, and never rewrites it on a later open', () => {
    const s = store();
    open(s, { homeProject: 'demo' });
    expect(s.programHome('build4')).toBe('demo');
    // The ON CONFLICT arm updates `title` and nothing else — a second open of
    // the same programme cannot silently re-home it, which is the whole reason
    // `setProgramHome` exists as a separate, NULL-only write.
    open(s, { wave: 2, homeProject: 'other-project' });
    expect(s.programHome('build4')).toBe('demo');
  });

  it('leaves the column NULL when no home is given', () => {
    const s = store();
    open(s);
    expect(s.programHome('build4')).toBeNull();
  });

  it('setProgramHome backfills a NULL home and REFUSES to overwrite a stored one', () => {
    const s = store();
    open(s);
    s.setProgramHome('build4', 'demo');
    expect(s.programHome('build4')).toBe('demo');
    s.setProgramHome('build4', 'other-project');
    expect(s.programHome('build4'), 'setProgramHome overwrote a home that was already stored')
      .toBe('demo');
  });

  it('puts the home on the wire, null and non-null alike', () => {
    const s = store();
    const a = open(s, { homeProject: 'demo' });
    expect(toRunSummary(okRun(s.run(a.id))!).homeProject).toBe('demo');
    const t = store();
    const b = open(t);
    expect(toRunSummary(okRun(t.run(b.id))!).homeProject).toBeNull();
  });
});

describe('bindSession — the one writer of runs.sessionId, and the heir inherits the mail', () => {
  const store = () => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
  const openOne = (s: CoordStore): number => {
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo',
      wave: 1, waveOf: 1, claimedBy: 'demo-coordinator' });
    if (!('id' in r)) throw new Error('open refused');
    return r.id;
  };
  /** One `toId:'worker'` mail queued to the session that holds the run today —
   *  the shape `POST /api/mail` mints once the role resolves. */
  const workerMail = (s: CoordStore, runId: number, toId: string, subject: string): number =>
    tx(s.db, () => {
      const m = s.insertMail({ fromId: 'demo-coordinator', fromUuid: 'u', toId: 'worker', runId,
        kind: 'status', subject, body: 'b', artifacts: [] });
      const d = s.queueDelivery(m.id, toId, '');
      const stamped = s.setDeliveryEnvelope(d.id, `to: ${toId}\nack: ccrc-api mail ack ${d.id}\n`);
      if (!stamped.ok) throw new Error(stamped.why);
      return d.id;
    });

  it('a FIRST bind, from null, re-issues nothing', () => {
    const s = store();
    const runId = openOne(s);
    expect(s.bindSession(runId, 'demo-worker')).toEqual({ rebound: false, reissued: 0 });
    expect(okRun(s.run(runId))?.sessionId).toBe('demo-worker');
  });

  it('re-binding to the SAME session re-issues nothing', () => {
    const s = store();
    const runId = openOne(s);
    s.bindSession(runId, 'demo-worker');
    workerMail(s, runId, 'demo-worker', 'the wave brief');
    expect(s.bindSession(runId, 'demo-worker')).toEqual({ rebound: false, reissued: 0 });
    expect(s.mailForRecipient('demo-worker')).toHaveLength(1);
  });

  it('re-binding to a DIFFERENT session gives the heir a freshly rendered row and parks the predecessor', () => {
    const s = store();
    const runId = openOne(s);
    s.bindSession(runId, 'demo-worker');
    const oldDelivery = workerMail(s, runId, 'demo-worker', 'the wave brief');

    expect(s.bindSession(runId, 'demo-heir')).toEqual({ rebound: true, reissued: 1 });

    // The heir gets a NEW delivery of the SAME mail — two delivery rows for one
    // mail is what this schema has always meant by "delivered to two
    // recipients", and its counters are ZERO because they are true of it.
    const heirs = s.mailForRecipient('demo-heir');
    expect(heirs).toHaveLength(1);
    expect(heirs[0]!.subject).toBe('the wave brief');
    expect(heirs[0]!.attempts).toBe(0);
    expect(heirs[0]!.state).toBe('queued');
    expect(heirs[0]!.deliveryId).not.toBe(oldDelivery);

    // FRESHLY RENDERED — the envelope names the HEIR, not the corpse, and its
    // `ack:` line names its own delivery id. A replay may never be re-rendered;
    // this is a second delivery, so it renders its own.
    const env = s.deliveryEnvelope(heirs[0]!.deliveryId)!.envelope;
    expect(env).toContain('to: demo-heir');
    expect(env).not.toContain('to: demo-worker');
    expect(env).toContain(`ack: ccrc-api mail ack ${heirs[0]!.deliveryId}`);

    // …and the predecessor's row is PARKED, with a sentence that is true of it.
    const old = s.delivery(oldDelivery)!;
    expect(old.state).toBe('rejected');
    // A DELIBERATE cancel: it must not read as "this park still needs a human"
    // in a mailbox nobody is watching any more.
    expect(s.outstandingMailFor('demo-worker')).toHaveLength(0);
  });

  it('leaves mail addressed to a literal session id alone — it was sent to a session, not to a chair', () => {
    const s = store();
    const runId = openOne(s);
    s.bindSession(runId, 'demo-worker');
    tx(s.db, () => {
      const m = s.insertMail({ fromId: 'demo-coordinator', fromUuid: 'u', toId: 'demo-worker',
        runId, kind: 'status', subject: 'personal', body: 'b', artifacts: [] });
      const d = s.queueDelivery(m.id, 'demo-worker', '');
      s.setDeliveryEnvelope(d.id, 'to: demo-worker\n');
      return m;
    });
    expect(s.bindSession(runId, 'demo-heir')).toEqual({ rebound: true, reissued: 0 });
    expect(s.mailForRecipient('demo-heir')).toHaveLength(0);
    expect(s.outstandingMailFor('demo-worker')).toHaveLength(1);
  });

  it('scopes the predecessor park to the mails it actually re-issued — a session-addressed mail to the same predecessor stays OUTSTANDING', () => {
    // MUT-2 (PR #75 review round 1). `parkSupersededDeliveries` is `AND mailId
    // IN (…)` for a reason: the predecessor may hold a `toId:'worker'` brief AND
    // a mail sent to it BY NAME, and only the first is re-issued to the heir.
    // Without the scope the second is parked `recipient rebound` too — lost to
    // both sessions. The literal-session case above drives `reissued: 0`, so
    // the park never RUNS there and could never observe its own scope.
    const s = store();
    const runId = openOne(s);
    s.bindSession(runId, 'demo-worker');
    workerMail(s, runId, 'demo-worker', 'the wave brief');   // toId:'worker', delivered to demo-worker
    tx(s.db, () => {
      const m = s.insertMail({ fromId: 'demo-coordinator', fromUuid: 'u', toId: 'demo-worker',
        runId, kind: 'status', subject: 'personal', body: 'b', artifacts: [] });
      const d = s.queueDelivery(m.id, 'demo-worker', '');
      s.setDeliveryEnvelope(d.id, 'to: demo-worker\n');
      return m;
    });
    expect(s.bindSession(runId, 'demo-heir')).toEqual({ rebound: true, reissued: 1 });
    expect(s.outstandingMailFor('demo-heir').map((m) => m.subject)).toEqual(['the wave brief']);
    expect(s.outstandingMailFor('demo-worker').map((m) => m.subject)).toEqual(['personal']);
  });

  it('runs.sessionId has exactly ONE re-binding writer in the store, and it is bindSession', () => {
    // The funnel as a MECHANISM. `setSession` and `markDispatched` both wrote
    // this column directly before this wave, and either one restored would keep
    // every behavioural case above green while silently reopening the hole the
    // funnel exists to close: a re-bind that hands nobody the mail.
    //
    // ANY `UPDATE runs SET …` that mentions the column before its WHERE — not
    // one spelling of it (PR #75 review round 1, MUT-3): the old scan matched
    // `UPDATE runs SET sessionId` only, and a restored write with the column
    // LAST in its SET list walked straight past it, measured green.
    //
    // ARCH-06 (#554): the census reads the store's SQL by symbol (`sqlStatementsInFile`), and each statement's home by
    // the method whose span holds it, so a method that moves, or a statement that is re-indented, changes nothing here.
    const STORE = 'server/src/coord/store.ts';
    const sql = sqlStatementsInFile(STORE);
    const homeOf = (name: string): { start: number; end: number } => symbolOf(STORE, `CoordStore.${name}`);
    const within = (q: { start: number }, name: string): boolean => q.start >= homeOf(name).start && q.start < homeOf(name).end;
    const writes = sql.filter((q) => q.verb === 'UPDATE' && q.table === 'runs' && /\bsessionId\b/i.test(q.set ?? ''));
    // child-reclamation wave 2: an UNBIND is not a re-bind. It binds no value
    // to the column, so it can hand a run to nobody and has no mail to move —
    // but it is still a writer, so it is named here rather than let through by
    // a wider regex: exactly ONE statement may set the column to NULL, it must
    // mention the column nowhere else in its SET list, and it lives in
    // `clearSession`. Fix (F14): SQLite column names are case-insensitive and
    // it applies the rightmost duplicate SET, so `sessionId` here is matched
    // with the `i` flag — a statement that, case-insensitively, sets or later
    // re-touches the column with anything other than a LONE `NULL` (a `?`, an
    // empty string, or the reviewer's own probe, a later `SESSIONID = ?` in
    // the SAME statement) is a re-binder and lands in `updates` below, not a
    // silent UNBIND.
    const UNBIND = /^\s*sessionId\s*=\s*NULL\b(?![\s\S]*\bsessionId\b)/i;
    const unbinds = writes.filter((q) => UNBIND.test(q.set!));
    const updates = writes.filter((q) => !UNBIND.test(q.set!));
    expect(updates, 'runs.sessionId is written outside bindSession').toHaveLength(1);
    expect(unbinds, 'a second statement sets runs.sessionId to NULL').toHaveLength(1);
    expect(unbinds.every((q) => within(q, 'clearSession')), 'clearSession is gone — the unbind has no home').toBe(true);
    // The one that remains sits inside bindSession — the funnel, not a caller.
    expect(within(updates[0]!, 'bindSession')).toBe(true);
    // The OTHER writer, named and argued rather than hidden (store-4):
    // `reconstruct`'s `INSERT INTO runs (…, sessionId, …)` makes a FRESH row
    // from the registry — there is no predecessor to inherit mail from, so it
    // is not a re-bind and the funnel has nothing to do for it. Exactly one
    // such INSERT, and it lives in `reconstruct`.
    const inserts = sql.filter((q) => /\bsessionId\b/.test(/^\s*INSERT INTO runs \(([^)]*)\)/.exec(q.text)?.[1] ?? ''));
    expect(inserts, 'a second INSERT names runs.sessionId — argue it here or route it through bindSession').toHaveLength(1);
    expect(within(inserts[0]!, 'reconstruct')).toBe(true);
    // Premise: the widened regex recognises what it forbids — it finds the
    // funnel's own statement.
    expect(updates[0]!.text).toContain('sessionId');
    // A `+` chain with a non-literal part splits into fragments, and the fragment that opens with `UPDATE runs SET`
    // carries a `set` cut at the gap (PR #75 MUT-3's escape, through a conditional SET): any PARTIAL `UPDATE runs`
    // whose whole chain mentions the column is a writer this census cannot place, so it is red.
    expect(sql.filter((q) => q.verb === 'UPDATE' && q.table === 'runs' && q.partial && /\bsessionId\b/i.test(q.source)).map((q) => q.line),
      'a conditional `UPDATE runs SET …` chain mentions runs.sessionId — route it through bindSession').toEqual([]);
    // Superset tripwire (the pre-ARCH-06 raw-text census, kept for the spellings no string expression holds: a `.join`
    // of pieces, a variable): every `UPDATE runs` in the store's raw text whose text up to the next WHERE names the
    // column must sit inside bindSession (the funnel) or clearSession (the unbind).
    const raw = parsedFile(STORE).text;
    const stray = [...raw.matchAll(/UPDATE\s+runs\b/gi)].filter((m) => {
      const from = m.index!;
      const rest = raw.slice(from, from + 600);
      const upTo = rest.search(/\bWHERE\b/i);
      return /\bsessionId\b/i.test(upTo < 0 ? rest : rest.slice(0, upTo)) && !within({ start: from }, 'bindSession') && !within({ start: from }, 'clearSession');
    });
    expect(stray.map((m) => raw.slice(0, m.index).split('\n').length),
      'an `UPDATE runs` outside bindSession/clearSession names runs.sessionId in the raw text (a .join or variable spelling)').toEqual([]);
  });

  it('CONTROL (fixture): a template-substituted SET that may name sessionId is partial', () => {
    const dir = mkTmp('coord-store-census-');
    const file = path.join(dir, 'store.ts');
    writeFileSync(file, "class S { m(x: boolean) { return this.db.prepare(`UPDATE runs SET ${x ? 'sessionId = ?' : 'branch = ?'} WHERE id = ?`); } }\n");
    const [q] = sqlStatementsInFile(file);
    expect([q?.verb, q?.table, q?.partial, /\bsessionId\b/.test(q?.source ?? '')]).toEqual(['UPDATE', 'runs', true, true]);
  });

  it('CONTROL (fixture): a conditional-SET chain that names sessionId is partial and its source shows the column', () => {
    const dir = mkTmp('coord-store-census-');
    const file = path.join(dir, 'store.ts');
    writeFileSync(file, "class S { m(x: boolean) { return this.db.prepare('UPDATE runs SET workspace = ?, ' + (x ? 'sessionId = ?' : 'branch = ?') + ' WHERE id = ?'); } }\n");
    const [q] = sqlStatementsInFile(file);
    expect([q?.verb, q?.table, q?.partial, q?.set, /\bsessionId\b/.test(q?.source ?? '')]).toEqual(['UPDATE', 'runs', true, ' workspace = ?, ', true]);
    writeFileSync(file, "class S { m() { return this.db.prepare('UPDATE runs SET sessionId = ? ' + 'WHERE id = ?'); } }\n");
    expect(sqlStatementsInFile(file).map((x) => x.partial)).toEqual([false]);   // a wholly literal chain is not partial
  });

  // Migration 16, child-reclamation spec §5.1, §5.3: the child's BIRTH is
  // write-once PER BOUND SESSION, never a first stamp per run. `bindSession`
  // is where the logic lives — `setSession` only forwards — so these cases
  // drive `bindSession` directly, on the describe's own idiom above.
  describe('sessionBornAt / sessionBornFor (migration 16) — the write-once birth', () => {
    it('an explicit bornAt on a first bind writes it, and sessionBornFor names the bound session', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      const row = okRun(s.run(runId));
      expect(row?.sessionBornAt).toBe(1_000);
      expect(row?.sessionBornFor).toBe('demo-worker');
    });

    it('an explicit NULL bornAt (the adopted arm) writes null, not "unset" — and nulls sessionBornFor too, since there is no birth to attribute', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', null);
      const row = okRun(s.run(runId));
      expect(row?.sessionId).toBe('demo-worker');
      expect(row?.sessionBornAt).toBeNull();
      expect(row?.sessionBornFor).toBeNull();
    });

    it('two stamps, T1 then T2, with the bind on the second: sessionBornAt is T2, sessionBornFor stays the same session', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      s.bindSession(runId, 'demo-worker', 2_000);
      const row = okRun(s.run(runId));
      expect(row?.sessionBornAt).toBe(2_000);
      expect(row?.sessionBornFor).toBe('demo-worker');
    });

    it('omitting bornAt on a SAME-session re-bind leaves both birth columns untouched', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      s.bindSession(runId, 'demo-worker');
      const row = okRun(s.run(runId));
      expect(row?.sessionBornAt).toBe(1_000);
      expect(row?.sessionBornFor).toBe('demo-worker');
    });

    it('omitting bornAt on a DIFFERENT-session re-bind nulls both birth columns — a birth dated to the outgoing occupant is not the heir\'s', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      s.bindSession(runId, 'demo-heir');
      const row = okRun(s.run(runId));
      expect(row?.sessionId).toBe('demo-heir');
      expect(row?.sessionBornAt).toBeNull();
      expect(row?.sessionBornFor).toBeNull();
    });

    it('a bound session, then a direct markDispatchStarted: sessionBornAt/sessionBornFor unchanged and dispatchStartedAt moves — and childBirthOf now reads it as unplaceable (the accepted liveness cost)', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      s.markDispatchStarted(runId, 5_000);
      const row = okRun(s.run(runId));
      expect(row?.sessionBornAt).toBe(1_000);
      expect(row?.sessionBornFor).toBe('demo-worker');
      expect(row?.dispatchStartedAt).toBe(5_000);
      // `childBirthOf` requires `sessionBornAt === dispatchStartedAt`, so a
      // run whose dispatch was re-stamped by hand AFTER its birth — never a
      // shape a real dispatch produces, since the fresh arm always stamps
      // both from one measurement — now reads unplaceable rather than the
      // birth it recorded first. This is the fail-closed cost the check
      // accepts: the close would simply hold.
      expect(childBirthOf({ ok: true, run: row! }, 'demo-worker')).toEqual({
        kind: 'unplaceable', detail: "the minting run's dispatch was re-stamped after this session's birth",
      });
    });

    it('setSession forwards bornAt exactly as bindSession would — the two-argument form (the open route\'s) omits it', () => {
      const s = store();
      const runId = openOne(s);
      s.setSession(runId, 'demo-worker', 1_000);
      expect(okRun(s.run(runId))?.sessionBornAt).toBe(1_000);
      s.setSession(runId, 'demo-heir');
      const row = okRun(s.run(runId));
      expect(row?.sessionId).toBe('demo-heir');
      expect(row?.sessionBornAt).toBeNull();
      expect(row?.sessionBornFor).toBeNull();
    });

    it('clearSession nulls both birth columns alongside sessionId', () => {
      // `clearSession` only writes a `planned` row (its own docstring) —
      // `openOne` leaves the run exactly there, so no `advance` is needed.
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      const cleared = s.clearSession(runId, 42);
      expect(cleared).toEqual({ ok: true, cleared: true });
      const row = okRun(s.run(runId));
      expect(row?.sessionId).toBeNull();
      expect(row?.sessionBornAt).toBeNull();
      expect(row?.sessionBornFor).toBeNull();
    });

    it('toRunSummary strips both birth columns off the wire, alongside coordProject and prLineage', () => {
      const s = store();
      const runId = openOne(s);
      s.bindSession(runId, 'demo-worker', 1_000);
      const row = okRun(s.run(runId))!;
      expect(row.sessionBornAt).toBe(1_000);
      expect(row.sessionBornFor).toBe('demo-worker');
      expect(toRunSummary(row)).not.toHaveProperty('sessionBornAt');
      expect(toRunSummary(row)).not.toHaveProperty('sessionBornFor');
    });

    // A cross-build rollback across this migration can leave a stale birth on
    // a row an OLDER build has since rebound — that build's `clearSession`/
    // two-argument `setSession` never touch any of the three birth-adjacent
    // columns, so a roll-forward can find `sessionId` moved on while
    // `sessionBornAt`/`sessionBornFor` still name the outgoing occupant
    // (a DIFFERENT id — `sessionBornFor` catches this), or find `sessionId`
    // redrawn back to the SAME id (spec §5.5's recycled slug, extended across
    // a rollback — `sessionBornFor` cannot see this, since the id never
    // changed, but `dispatchStartedAt` moves on every genuine re-mint, so the
    // `sessionBornAt === dispatchStartedAt` check catches it instead).
    describe('childBirthOf and the cross-build rollback', () => {
      it('the normal path: both checks agree, so the birth places', () => {
        const s = store();
        const runId = openOne(s);
        // `markDispatchStarted` first, on `dispatch.ts`'s own fresh-arm order —
        // a real bind always pairs the two stamps.
        s.markDispatchStarted(runId, 1_000);
        s.bindSession(runId, 'demo-s1', 1_000);
        const row = okRun(s.run(runId))!;
        expect(childBirthOf({ ok: true, run: row }, 'demo-s1')).toEqual({ kind: 'at', ms: 1_000 });
      });

      it('a same-session keep still places — neither column was touched', () => {
        const s = store();
        const runId = openOne(s);
        s.markDispatchStarted(runId, 1_000);
        s.bindSession(runId, 'demo-s1', 1_000);
        s.bindSession(runId, 'demo-s1');   // omitted bornAt, same session: keep
        const row = okRun(s.run(runId))!;
        expect(childBirthOf({ ok: true, run: row }, 'demo-s1')).toEqual({ kind: 'at', ms: 1_000 });
      });

      it('the rollback shape: an OLD-BUILD rebind to a DIFFERENT id leaves the birth pointing at the outgoing occupant, and childBirthOf refuses it', () => {
        const s = store();
        const runId = openOne(s);
        // v15 binds S1 on run R, birth T1.
        s.bindSession(runId, 'demo-s1', 1_000);
        // Roll back, then forward: simulate an OLDER build's rebind — it knows
        // only `sessionId`, so it writes that column alone, exactly as
        // `clearSession`/two-argument `setSession` did before this migration.
        s.db.prepare('UPDATE runs SET sessionId = ? WHERE id = ?').run('demo-s2', runId);
        const row = okRun(s.run(runId))!;
        expect(row.sessionId).toBe('demo-s2');
        // The birth columns are UNTOUCHED by the simulated old-build write —
        // still S1's, dated T1 — which is exactly the stale pairing the guard
        // exists to catch.
        expect(row.sessionBornAt).toBe(1_000);
        expect(row.sessionBornFor).toBe('demo-s1');
        expect(childBirthOf({ ok: true, run: row }, 'demo-s2'))
          .toEqual({ kind: 'unplaceable', detail: "the minting run's birth does not belong to its current session" });
      });

      // The redraw shape: a rollback
      // followed by a SAME-id redraw (a recycled slug, spec §5.5, extended
      // across a rollback) leaves `sessionBornFor` matching, since the id
      // never changed — the `sessionBornFor` check alone cannot see it. The
      // `sessionBornAt === dispatchStartedAt` check closes it, because every
      // genuine re-mint — old build or new — always re-stamps
      // `dispatchStartedAt` first (`CoordStore.markDispatchStarted`'s one
      // call site, the fresh-spawn arm).
      it('the redraw shape: an old-build re-mint of the SAME session id re-stamps dispatchStartedAt, and childBirthOf refuses it', () => {
        const s = store();
        const runId = openOne(s);
        // v15 binds S1 at T1 — a real, paired bind.
        s.markDispatchStarted(runId, 1_000);
        s.bindSession(runId, 'demo-s1', 1_000);
        // Roll back: an OLDER build's `clearSession` — `sessionId` (plus
        // `workspace`/`branch`) alone, never the birth-adjacent columns.
        s.db.prepare(
          'UPDATE runs SET sessionId = NULL, workspace = NULL, branch = NULL WHERE id = ?',
        ).run(runId);
        // S1's workspace is fully removed and later redrawn for a DIFFERENT
        // workspace under the SAME id (a chosen name; a generated one came from a 12×12 pool before its random tail) —
        // an older build's fresh dispatch re-stamps `dispatchStartedAt` and
        // binds `sessionId` with its own two-argument (birth-blind) write.
        s.db.prepare('UPDATE runs SET sessionId = ?, dispatchStartedAt = ? WHERE id = ?')
          .run('demo-s1', 2_000, runId);
        const row = okRun(s.run(runId))!;
        expect(row.sessionId).toBe('demo-s1');
        expect(row.sessionBornAt).toBe(1_000);
        expect(row.sessionBornFor).toBe('demo-s1');   // matches — the id never changed
        expect(row.dispatchStartedAt).toBe(2_000);    // re-stamped — the re-mint is real
        expect(childBirthOf({ ok: true, run: row }, 'demo-s1')).toEqual({
          kind: 'unplaceable', detail: "the minting run's dispatch was re-stamped after this session's birth",
        });
      });
    });
  });
});

describe('the programme filters', () => {
  /** Two programmes, one mail each, plus one mail and one event that belong to
   *  no run at all — the population every assertion below turns on. */
  const seeded = () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-coord-'), '.ccrc', 'coord.db')));
    const mk = (program: string, project: string, claimedBy: string): number => {
      const r = s.openRun({ program, title: program, project, wave: 1, waveOf: 1, claimedBy });
      if (!('id' in r)) throw new Error('open refused');
      s.setSession(r.id, `${project}-worker`);
      return r.id;
    };
    const mine = mk('build4', 'demo', 'demo-coordinator');
    const theirs = mk('build5', 'other-project', 'other-project-coordinator');
    const mail = (runId: number | null, subject: string): void => {
      tx(s.db, () => {
        const m = s.insertMail({ fromId: 'demo-quiet-mesa', fromUuid: 'u', toId: 'coordinator',
          runId, kind: 'status', subject, body: 'b', artifacts: [] });
        const d = s.queueDelivery(m.id, 'demo-coordinator', '');
        s.setDeliveryEnvelope(d.id, `to: demo-coordinator\nack: ccrc-api mail ack ${d.id}\n`);
        return m;
      });
    };
    mail(mine, 'ours');
    mail(theirs, 'theirs');
    mail(null, 'peer chatter');           // programless — no run at all
    s.recordFeedEvent('e', { seq: 1, at: 1, kind: 'run', sessionId: 'demo-worker',
      title: 'ours', body: '', runId: mine });
    s.recordFeedEvent('e', { seq: 2, at: 2, kind: 'run', sessionId: 'other-project-worker',
      title: 'theirs', body: '', runId: theirs });
    s.recordFeedEvent('e', { seq: 3, at: 3, kind: 'ask', sessionId: 'demo-worker',
      title: 'a question', body: '', runId: null });
    return s;
  };

  it('mailForProgram answers this programme only — a programless mail is not in it, nor another programmeial row', () => {
    const s = seeded();
    expect(s.mailForProgram('build4', {}).map((m) => m.subject)).toEqual(['ours']);
    expect(s.mailForProgram('build5', {}).map((m) => m.subject)).toEqual(['theirs']);
  });

  it('mailForProgram honours `all` exactly as the recipient read does', () => {
    const s = seeded();
    // Park the one row this programme has; the default read drops a deliberate
    // cancel, `all` returns history.
    s.cancelOutstandingDeliveries(okRuns(s.runs())[0]!.id);
    expect(s.mailForProgram('build4', {})).toHaveLength(0);
    expect(s.mailForProgram('build4', { all: true }).map((m) => m.subject)).toEqual(['ours']);
  });

  it('feedEventsForProgram answers this programme only — a programless event is not in it', () => {
    const s = seeded();
    expect(s.feedEventsForProgram('build4', 100).map((e) => e.title)).toEqual(['ours']);
    expect(s.feedEventsForProgram('build5', 100).map((e) => e.title)).toEqual(['theirs']);
    // …and the unfiltered read still carries all three, which is where a
    // programless event belongs and the ONLY place it appears.
    expect(s.feedEvents(100).map((e) => e.title)).toEqual(['ours', 'theirs', 'a question']);
  });
});

describe('CoordStore: run kind (design 2026-09-14 §5.1)', () => {
  it('opens a work run by default and reads it back as kind work, reviews null', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    const row = okRun(s.run(a.id))!;
    expect(row.kind).toBe('work');
    expect(row.reviews).toBeNull();
  });

  it('persists kind review and the reviewed id, and hydrates both', () => {
    const s = store();
    const w = openRun(s) as { id: number };
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo', wave: 1, waveOf: 5,
      claimedBy: 'ccrc-pwa-coordinator', kind: 'review', reviews: w.id }) as { id: number };
    expect(r.id).not.toBe(w.id);   // the dup arm keys on kind too
    const row = okRun(s.run(r.id))!;
    expect(row.kind).toBe('review');
    expect(row.reviews).toBe(w.id);
    expect(okRun(s.run(w.id))!.reviews).toBeNull();
  });

  it('reads an out-of-vocabulary kind token as unknown, never as a raw string (D-2795)', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    s.db.prepare("UPDATE runs SET kind = 'x-from-a-newer-build' WHERE id = ?").run(a.id);
    expect(okRun(s.run(a.id))!.kind).toBe('unknown');
  });

  it('advances a review run working -> done directly, and refuses the work-only states (spec §5.2)', () => {
    const s = store();
    const w = openRun(s) as { id: number };
    const r = s.openRun({ program: 'build4', title: 'T', project: 'demo', wave: 1, waveOf: 3,
      claimedBy: 'ccrc-pwa-coordinator', kind: 'review', reviews: w.id }) as { id: number };
    expect(s.advance(r.id, 'dispatched', 'test').ok).toBe(true);
    expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
    expect(s.advance(r.id, 'awaiting-review', 'test'))
      .toEqual({ ok: false, error: 'bad-transition', from: 'working', to: 'awaiting-review' });
    expect(s.advance(r.id, 'closing', 'test').ok).toBe(false);
    expect(s.advance(r.id, 'done', 'test').ok).toBe(true);
    expect(okRun(s.run(r.id))!.closedAt).not.toBeNull();
  });

  it('refuses every advance on a run whose kind this build cannot name (D-2795)', () => {
    const s = store();
    const a = openRun(s) as { id: number };
    s.db.prepare("UPDATE runs SET kind = 'x-newer' WHERE id = ?").run(a.id);
    expect(s.advance(a.id, 'dispatched', 'test'))
      .toEqual({ ok: false, error: 'bad-transition', from: 'planned', to: 'dispatched' });
  });

  it('reviewInFlightFor: null with no reviewer, the review id while non-terminal, null again once terminal (Task 5 review m8)', () => {
    const s = store();
    const w = openRun(s) as { id: number };
    expect(s.reviewInFlightFor(w.id)).toBeNull();
    const r = s.openRun({ program: 'build4', title: 'T', project: 'ccrc-pwa', wave: 1, waveOf: 5,
      claimedBy: 'ccrc-pwa-coordinator', kind: 'review', reviews: w.id }) as { id: number };
    expect(s.reviewInFlightFor(w.id)).toBe(r.id);   // planned
    expect(s.advance(r.id, 'dispatched', 'test').ok).toBe(true);
    expect(s.reviewInFlightFor(w.id)).toBe(r.id);   // dispatched
    expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
    expect(s.reviewInFlightFor(w.id)).toBe(r.id);   // working
    expect(s.advance(r.id, 'failed', 'test').ok).toBe(true);
    expect(s.reviewInFlightFor(w.id)).toBeNull();
  });
});
