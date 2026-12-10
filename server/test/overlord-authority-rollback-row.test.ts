// Table 11.5's rollback row for the start consent (Overlord spec §3.2.1, C84; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 3). A build from before the consent rolled back over a
// journal that holds an `authority-consent` record reads the file `malformed`: boot coherence answers `rolled-back`, every
// widening writer refuses `authority-rolled-back`, and Retire still lands row-only and takes the body off. This test writes no
// production code: it pins today's fail-closed behaviour, through the previous release's format, so no later PR loosens it.
// A real `coord.db` and a real authority journal in a fixture directory; never the live HOME.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { chainedJournalFileAt } from '../src/chainedJournalFile.js';
import type { ChainedJournalFormat } from '../src/chainedJournal.js';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  OVERLORD_AUTHORITY_BASENAME, OVERLORD_AUTHORITY_FORMAT, type OverlordAuthorityEntry, type OverlordAuthorityError,
} from '../src/coord/overlordAuthority.js';
import { OverlordAuthorityGuard } from '../src/coord/overlordAuthorityGuard.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt } from '../src/coord/overlordAuthorityJournal.js';
import { designatePending, goLive, retire, setAccountSet, setModelClass } from '../src/coord/overlordDesignationStore.js';
import { clearLatchInTx, raiseLatchInTx, setRungInTx } from '../src/coord/overlordLadderStore.js';
import { moveDecisionRowInTx } from '../src/coord/decisionModelStore.js';
import { DECISION_ROW_DEFAULT, type DecisionRowSide } from '../../shared/decisionModel.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => removeTmpFixtures());

const AT = 1_800_000_000_000;
const BOUND = 'overlord-quiet-otter';
const GEN = '11111111-2222-3333-4444-555555555555';
const OPERATOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
  .operator(gateActorOf('operator-a', '0123456789abcdef'));
const OFF: DecisionRowSide = DECISION_ROW_DEFAULT;

/** The authority kinds of the release before the consent (`main` at `d8350f510e`), pinned as a literal: the grammar that
 *  build reads. Its Confirm record had no `consent` key either. */
const KINDS_BEFORE_CONSENT = [
  'authority-designate', 'authority-rebind', 'authority-retire', 'authority-rung', 'authority-latch-raise', 'authority-latch-clear',
  'authority-account-set', 'authority-model-class', 'authority-decision-row', 'authority-restore-confirmed',
] as const;

/** The previous release's format: this build's grammar, narrowed to the kinds and keys that release knew. */
const FORMAT_BEFORE_CONSENT: ChainedJournalFormat<OverlordAuthorityEntry, OverlordAuthorityError> = {
  ...OVERLORD_AUTHORITY_FORMAT,
  kinds: [...KINDS_BEFORE_CONSENT],
  entry: (raw) => {
    const o = raw !== null && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    if (!(KINDS_BEFORE_CONSENT as readonly unknown[]).includes(o['kind'])) {
      throw OVERLORD_AUTHORITY_FORMAT.fail('bad-field', `the entry kind ${JSON.stringify(o['kind'])} is not an Overlord authority kind`);
    }
    if (o['kind'] === 'authority-restore-confirmed' && Object.hasOwn(o, 'consent')) {
      throw OVERLORD_AUTHORITY_FORMAT.fail('bad-field', 'an authority-restore-confirmed entry has an unknown key consent');
    }
    return OVERLORD_AUTHORITY_FORMAT.entry(raw);
  },
};

/** One migrated `coord.db`, made once and copied for each case (each fresh `openCoordDb` costs fsyncs). */
let template: Buffer;
beforeAll(() => {
  const file = path.join(mkTmp('ccrc-rollback-row-template-'), 'coord.db');
  openCoordDb(file).close();
  template = readFileSync(file);
});
function freshDb(): { dir: string; db: DatabaseSync } {
  const dir = path.join(mkTmp('ccrc-rollback-row-'), '.ccrc');
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'coord.db'), template);
  return { dir, db: openCoordDb(path.join(dir, 'coord.db')) };
}

/** A journal and a guard over `dir`, told the boot verdict, read through `format`. */
function boot(dir: string, db: DatabaseSync, format: ChainedJournalFormat<OverlordAuthorityEntry, OverlordAuthorityError> | null) {
  const clock = fakeTime({ wallMs: AT }).ports.clock;
  let journal!: OverlordAuthorityJournal;
  const guard = new OverlordAuthorityGuard({ healTornTail: () => journal.healTornTail(db), measure: () => journal.measure(db) });
  const file = format === null ? overlordAuthorityFileAt(dir) : chainedJournalFileAt(format, dir, OVERLORD_AUTHORITY_BASENAME);
  journal = new OverlordAuthorityJournal(file, { clock }, guard);
  guard.bootVerdict(journal.measure(db));
  return { journal, guard };
}

/** This build: a live Overlord on `opus` over one pool, the rung braked to `off`, a latch standing, and, with `consent`, one
 *  `authority-consent` record appended last. Then the previous release boots over the same directory. */
function rolledBackOver(consent: boolean) {
  const { dir, db } = freshDb();
  const now = boot(dir, db, null);
  expect(now.guard.state()).toEqual({ kind: 'coherent' });
  expect(designatePending(db, now.journal, {
    sessionId: BOUND, deadlineAt: AT + 60_000, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false },
    actor: OPERATOR, at: AT, opKey: 'op-designate',
  })).toEqual({ ok: true, changed: true });
  expect(goLive(db, now.journal, BOUND, GEN, AT + 1)).toMatchObject({ ok: true, changed: true });
  expect(tx(db, () => setRungInTx(db, now.journal, { from: 'chat', to: 'off', actor: OPERATOR, at: AT, opKey: 'op-rung' })))
    .toMatchObject({ ok: true, changed: true, journalled: true });
  expect(tx(db, () => raiseLatchInTx(db, now.journal, { cause: 'shared-user', cap: 'off', detail: 'why', raisedBy: OPERATOR, at: AT, opKey: 'op-latch' })))
    .toMatchObject({ ok: true, changed: true, journalled: true });
  if (consent) {
    expect(tx(db, () => now.journal.appendInTx(db, {
      kind: 'authority-consent', opKey: 'op-consent', state: 'on', modelClass: 'opus',
      accountSet: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot', 'continuity'],
    }))).toMatchObject({ ok: true, kind: 'appended' });
  }
  expect(now.guard.state()).toEqual({ kind: 'coherent' });
  const before = boot(dir, db, FORMAT_BEFORE_CONSENT);
  const leaf = path.join(dir, OVERLORD_AUTHORITY_BASENAME);
  const lines = () => readFileSync(leaf, 'utf8').split('\n').filter((l) => l !== '').length;
  return { db, ...before, lines };
}

const widenings = (db: DatabaseSync, journal: OverlordAuthorityJournal) => ({
  // Run after Retire (a bound body answers `exists` first); its class widens, so its first record is a widening.
  designate: () => designatePending(db, journal, {
    sessionId: 'overlord-brisk-heron', deadlineAt: AT + 60_000, model: 'fable', accountPools: { pools: ['pool-a'], untagged: false },
    actor: OPERATOR, at: AT + 2, opKey: 'op-designate-2',
  }),
  rungUp: () => tx(db, () => setRungInTx(db, journal, { from: 'off', to: 'chat', actor: OPERATOR, at: AT + 2, opKey: 'op-rung-up' })),
  latchClear: () => tx(db, () => clearLatchInTx(db, journal, { cause: 'shared-user', actor: OPERATOR, at: AT + 2, opKey: 'op-clear' })),
  classToFable: () => setModelClass(db, journal, { model: 'fable', actor: OPERATOR, at: AT + 2, opKey: 'op-fable' }),
  setWidened: () => setAccountSet(db, journal, { accountPools: { pools: ['pool-a', 'pool-b'], untagged: true }, actor: OPERATOR, at: AT + 2, opKey: 'op-set' }),
  gateArmed: () => tx(db, () => moveDecisionRowInTx(db, journal, {
    row: 'scope.widens', expected: OFF, to: { ...OFF, mode: 'armed', armedLine: { id: 4, line: 0.9 } }, heldCause: null,
    actor: 'device-a', at: AT + 2, opKey: 'op-gate',
  })),
});

/** Each writer's refusal, in its own result shape, read as one word. */
function refusalOf(r: unknown): string | null {
  const o = r as Record<string, unknown>;
  if (o['ok'] !== false) return null;
  return (o['authority'] ?? o['error'] ?? o['reason']) as string;
}

describe('a build from before the consent, over a journal holding an authority-consent record (Table 11.5)', () => {
  it('reads the file malformed, so boot coherence answers rolled-back', () => {
    const f = rolledBackOver(true);
    try {
      expect(f.guard.state()).toEqual({ kind: 'rolled-back', cause: 'malformed' });
    } finally { f.db.close(); }
  });

  it('every widening writer refuses authority-rolled-back and writes nothing', () => {
    const f = rolledBackOver(true);
    try {
      expect(retire(f.db, f.journal, { actor: OPERATOR, at: AT + 1, opKey: 'op-retire' })).toMatchObject({ ok: true, changed: true });
      const before = f.lines();
      const row = () => f.db.prepare('SELECT * FROM overlord_designation').get();
      const ladder = () => [f.db.prepare('SELECT * FROM overlord_ladder').all(), f.db.prepare('SELECT * FROM overlord_latches').all()];
      const decisions = () => f.db.prepare('SELECT * FROM decision_rows').all();
      const snap = () => JSON.stringify([row(), ladder(), decisions()]);
      const was = snap();
      for (const [name, write] of Object.entries(widenings(f.db, f.journal))) {
        expect(refusalOf(write()), name).toBe('authority-rolled-back');
      }
      expect(f.lines()).toBe(before);
      expect(snap()).toBe(was);
    } finally { f.db.close(); }
  });

  it('Retire answers row-only: nothing is appended and the row binds no session, so the body is taken off', () => {
    const f = rolledBackOver(true);
    try {
      const before = f.lines();
      const r = retire(f.db, f.journal, { actor: OPERATOR, at: AT + 3, opKey: 'op-retire' });
      expect(r).toMatchObject({ ok: true, changed: true, owed: [BOUND] });
      expect(f.lines()).toBe(before);
      expect(f.db.prepare('SELECT sessionId, generation FROM overlord_designation').get()).toEqual({ sessionId: null, generation: null });
      expect(f.guard.state()).toEqual({ kind: 'rolled-back', cause: 'malformed' });
    } finally { f.db.close(); }
  });

  it('CONTROL: the same journal without the consent record reads coherent, and a widening lands', () => {
    const f = rolledBackOver(false);
    try {
      expect(f.guard.state()).toEqual({ kind: 'coherent' });
      expect(widenings(f.db, f.journal).classToFable()).toEqual({ ok: true, changed: true, journalled: true });
    } finally { f.db.close(); }
  });
});
