// The Overlord authority journal's synchronous writer and reader (Overlord spec §7.6, H27; plan
// `docs/superpowers/plans/2026-11-14-overlord-w1/w1-authority-journal.md` Task 3, questions 1, 5, 9 and 12, rulings X1, X2, X3
// and X3b). Ring L3, context C5. It binds A0's shared chained-journal file adapter (`../chainedJournalFile.ts`) with
// `OVERLORD_AUTHORITY_FORMAT`, holds the transaction check (only it knows its database), and declares `AuthorityGuardPort`, the
// L2 port through which it reads the guard's state and reports a failure to it (`writer-reads-the-guard-by-port`). It imports
// no L4 module: the guard implements the port and the composition root passes it in.
//
// THE WRITER (`authority-writer-verifies-then-appends`). Synchronous, called only inside the caller's `tx()`, refused outside
// one. It runs on `journalKernel.ts#appendThenApply`, unchanged, with its phase tracked: decide reads the guard; append lets the
// adapter re-read and verify the whole file, checks its head against the head row, refuses unless they agree, and appends the
// next record (`chainNext`) with its fsync; apply writes the head row. It ANSWERS AND NEVER THROWS (X2): every caller checks the
// answer and writes no row when it is refused, and writes its own row after `appended` (or `row-only`), in the same transaction.
// A failure once the append was entered, or a refusal because the file is past the head row (a caller's row or commit that failed
// after an earlier answer), calls `writerFailed('trailing')` before it answers (`writer-failure-fences-trailing`). An operator
// narrowing is never refused by the journal's state (X3, X3b, `narrowing-row-only-while-incoherent`): it answers `row-only`, the
// caller writes its row, and nothing is appended.
import type { DatabaseSync } from 'node:sqlite';
import type { ChainedJournalRecord, ChainedPosition, ChainedTailHealPlan } from '../chainedJournal.js';
import type { AppendOnlyFsOps } from '../appendOnlyFile.js';
import { chainedJournalFileAt, type ChainedCutError, type ChainedJournalFile } from '../chainedJournalFile.js';
import type { Clock } from '../time/ports.js';
import { appendThenApply, type JournalPhase } from '../journalKernel.js';
import { tx } from './tx.js';
import {
  OVERLORD_AUTHORITY_BASENAME, OVERLORD_AUTHORITY_FORMAT, OVERLORD_AUTHORITY_KINDS, OVERLORD_AUTHORITY_TORN_DIR, OverlordAuthorityError,
  authorityAgainstFold, authorityDirection, authorityEntry, authorityFold, canonicalAuthorityMove,
  type OverlordAuthorityEntry, type OverlordAuthorityMove,
} from './overlordAuthority.js';
import {
  AUTHORITY_STATE_CAUSES, AUTHORITY_STATE_WHYS, AUTHORITY_STATE_WORDS, authorityCoherence, authorityTailHeal,
  type AuthorityFileSeen, type AuthorityRowsSeen, type AuthorityState, type CoherenceCause, type CoherenceVerdict, type OverlordJournalName,
} from './overlordAuthorityCoherence.js';
import { TERM_RAISED_WORDS, type ConfirmEntry } from './overlordRestore.js';

/** The journal's one file binding: A0's chained-journal adapter over `<ccrcDir>/overlord-authority.jsonl` with this journal's
 *  format. `ops` is the port's test seam; production passes the directory alone. */
export function overlordAuthorityFileAt(ccrcDir: string, ops?: AppendOnlyFsOps): ChainedJournalFile<OverlordAuthorityEntry> {
  return chainedJournalFileAt(OVERLORD_AUTHORITY_FORMAT, ccrcDir, OVERLORD_AUTHORITY_BASENAME, ops);
}

/** Every Overlord authority table whose rows say "this box has chosen something", read by boot coherence beside the head row
 *  (Table 7.6a's "missing, beside any Overlord row"). Designation A added `overlord_designation` (X2); the ladder added
 *  `overlord_ladder` and `overlord_latches`. Names only: each is a table this build's migrations create. */
export const OVERLORD_AUTHORITY_TABLES: readonly string[] = [
  'overlord_designation', 'overlord_ladder', 'overlord_latches',
  // Decision model B: a decision-model row's arming (`decisionModelStore.ts#moveDecisionRowInTx`). Never seeded: a row is
  // inserted by its first move, journal record first, so a box that upgrades with no head row still boots coherent.
  'decision_rows',
  // The start consent (auto-start PR 1, `overlordConsentStore.ts`). Never seeded: its row is written only after its first
  // `authority-consent` record, so a box that upgrades boots coherent. `overlord_autostart` holds no authority value and stays out.
  'overlord_consent',
];

/** A read the writer could not make, named by what it could not read (review F6: a head row it could not read keeps the
 *  `rows` word), and the guard's `unmeasured` word for each. */
export type AuthorityUnreadable = 'journal-unreadable' | 'rows-unreadable';
export const AUTHORITY_UNREADABLE: Readonly<Record<AuthorityUnreadable, 'journal' | 'rows'>> = {
  'journal-unreadable': 'journal', 'rows-unreadable': 'rows',
};
/** What the writer tells the guard: a failure at or after the append (`trailing`), the verdict of a head mismatch it measured
 *  (or `diverged` for a stated `from` the fold contradicts), or a file or head row it could not read. */
export type AuthorityWriterFailure = CoherenceCause | AuthorityUnreadable;

/** L2, declared here by its consumer; the guard implements it (review F10). */
export interface AuthorityGuardPort {
  state(): AuthorityState;
  /** The writer's failure at or after the append (`trailing`), or the verdict of a head mismatch it measured. The act journal's
   *  writer names itself (`'acts'`); the authority journal's writer passes no journal (Overlord W2, act journal question 12). */
  writerFailed(cause: AuthorityWriterFailure, journal?: OverlordJournalName): void;
  /** The writer's report after a successful append and head-row apply (never on `row-only` or a refusal). */
  appended?(): void;
}

/** `appendInTx`'s answer. None is an HTTP refusal: a door maps them (X2's door mapping). */
export type AuthorityAppend =
  /** The caller reports a later transaction failure through the same guard, if the durable record outlives its head row. */
  | { ok: true; kind: 'appended'; record: ChainedJournalRecord<OverlordAuthorityEntry>; postAppendFailed(): void }
  /** An operator narrowing while the journal is not coherent: write the row, append nothing, leave the head row. */
  | { ok: true; kind: 'row-only'; state: Exclude<AuthorityState, { kind: 'coherent' }> }
  | { ok: false; error: AuthorityAppendError; detail: string };
/** `bad-entry` is a caller's error, as `not-in-transaction` is: the entry the grammar refuses, never a journal state. */
export type AuthorityAppendError = 'not-in-transaction' | 'bad-entry' | 'authority-rolled-back' | 'authority-unmeasured' | 'journal-append';

/** THE post-append receipt, honoured (review 3646 F4, call 1216): `write` runs inside one `tx()` with an appender that remembers the
 *  receipt of each durable append; if the transaction throws, the receipt is called after rollback is attempted (best effort: a
 *  faulty receipt never replaces the transaction's error), and the error propagates. An ordinary refusal returns and commits. Every
 *  writer of a table in `OVERLORD_AUTHORITY_TABLES` that appends opens its transaction here: the designation's writers, the
 *  ladder's three door writers and the decision-model writer. */
export function txWithAuthorityReceipt<T>(db: DatabaseSync, journal: Pick<OverlordAuthorityJournal, 'appendInTx'>,
  write: (journal: Pick<OverlordAuthorityJournal, 'appendInTx'>) => T): T {
  let postAppendFailed: (() => void) | undefined;
  const held: Pick<OverlordAuthorityJournal, 'appendInTx'> = {
    appendInTx: (d, entry) => {
      const a = journal.appendInTx(d, entry);
      if (a.ok && a.kind === 'appended') postAppendFailed = a.postAppendFailed;
      return a;
    },
  };
  try {
    return tx(db, () => write(held));
  } catch (error) {
    try { postAppendFailed?.(); } catch { /* preserve the first error */ }
    throw error;
  }
}

/** Ladder fallback when the authority journal is unavailable. Narrowings land as unjournalled rows; widenings fail closed.
 *  The designation fallback remains separate: its doors require the designation store and journal together. */
export const NO_LADDER_AUTHORITY = {
  appendInTx(db: DatabaseSync, entry: OverlordAuthorityMove): AuthorityAppend {
    let inTx: boolean;
    try { inTx = db.isTransaction; } catch { inTx = false; }
    if (!inTx) return { ok: false, error: 'not-in-transaction', detail: 'an authority record requires a transaction' };
    let move: OverlordAuthorityMove;
    try {
      const parsed = authorityEntry(canonicalAuthorityMove(entry));
      if (parsed.kind === 'authority-restore-confirmed') throw new Error('confirm is not a move');
      move = parsed;
    } catch (err) { return { ok: false, error: 'bad-entry', detail: err instanceof Error ? err.message : String(err) }; }
    return authorityDirection(move) === 'narrows'
      ? { ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } }
      : { ok: false, error: 'authority-unmeasured', detail: 'the authority journal is unavailable' };
  },
};

/** The whole file, verified, for boot coherence and Confirm. */
export type AuthorityFileRead = AuthorityFileSeen<OverlordAuthorityEntry>;

/** What the torn-tail heal did. */
export type AuthorityHeal =
  | { kind: 'no-tail' }
  | { kind: 'healed'; name: string }
  | { kind: 'not-healable' }
  | { kind: 'unmeasured' }
  | { kind: 'cut-failed'; error: ChainedCutError; mayApply: boolean };

const AUTHORITY_APPEND_ERRORS: Readonly<Record<AuthorityAppendError, true>> = {
  'not-in-transaction': true, 'bad-entry': true, 'authority-rolled-back': true, 'authority-unmeasured': true, 'journal-append': true,
};
const AUTHORITY_APPEND_KINDS: Readonly<Record<Extract<AuthorityAppend, { ok: true }>['kind'], true>> = { appended: true, 'row-only': true };
const AUTHORITY_HEAL_KINDS: Readonly<Record<AuthorityHeal['kind'], true>> = {
  'no-tail': true, healed: true, 'not-healable': true, unmeasured: true, 'cut-failed': true,
};

/** Every kebab word the Overlord authority journal's files spell, for `mail-routes.test.ts`'s scan of `server/src/coord`: the entry
 *  kinds, the writer's answers and errors, the heal's outcomes, the guard's states, causes and whys, and the quarantine
 *  directory's name. Derived from tables, so a word added to a union is admitted and a typo is not. None is a mail rejection or a
 *  run refusal. */
export function isOverlordAuthorityKebab(w: string): boolean {
  const own = (o: object): boolean => Object.hasOwn(o, w);
  return own(OVERLORD_AUTHORITY_KINDS) || own(AUTHORITY_APPEND_ERRORS) || own(AUTHORITY_APPEND_KINDS) || own(AUTHORITY_HEAL_KINDS)
    || own(CONFIRM_APPEND_ERRORS) || own(TERM_RAISED_WORDS)
    || own(AUTHORITY_STATE_WORDS) || own(AUTHORITY_STATE_CAUSES) || own(AUTHORITY_STATE_WHYS) || own(AUTHORITY_UNREADABLE)
    || w === OVERLORD_AUTHORITY_TORN_DIR;
}

/** Why `appendThenApply`'s append step stopped: the caller's answer, carried out of the kernel by a throw it rethrows unchanged. */
class Halt {
  constructor(readonly answer: AuthorityAppend, readonly afterAppend: boolean) {}
}

const HEAD_READ = 'SELECT sequence, journalId, digest FROM overlord_authority_head WHERE id = 1';
const HEX64 = /^[0-9a-f]{64}$/;

/** The head row's one writer: `appendInTx`'s apply step and `appendConfirmInTx`, each in the caller's transaction, after the
 *  record is durable. */
function writeHeadRow(db: DatabaseSync, rec: ChainedJournalRecord<OverlordAuthorityEntry>): void {
  db.prepare(`INSERT INTO overlord_authority_head (id, sequence, journalId, digest, at) VALUES (1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET sequence = excluded.sequence, journalId = excluded.journalId, digest = excluded.digest,
    at = excluded.at`).run(rec.sequence, rec.journalId, rec.digest, Date.parse(rec.acceptedAt));
}

/** `appendConfirmInTx`'s answer. `changed` is a file that no longer holds what the plan read (the door's facts are stale). */
export type ConfirmAppend =
  | { ok: true; record: ChainedJournalRecord<OverlordAuthorityEntry> }
  | { ok: false; error: ConfirmAppendError; detail: string };
/** `cut-failed`: the torn tail's cut failed after it began, so the tail may be cut; nothing was appended. */
export type ConfirmAppendError = 'not-in-transaction' | 'bad-entry' | 'changed' | 'journal-unreadable' | 'cut-failed' | 'journal-append';
const CONFIRM_APPEND_ERRORS: Readonly<Record<ConfirmAppendError, true>> = {
  'not-in-transaction': true, 'bad-entry': true, changed: true, 'journal-unreadable': true, 'cut-failed': true, 'journal-append': true,
};
/** What the Confirm append must still find: the torn tail to set aside first (the kernel's plan, or none), and the head it
 *  appends after. */
export interface ConfirmExpect { readonly cutTail: ChainedTailHealPlan | null; readonly head: ChainedPosition | null }

export class OverlordAuthorityJournal {
  constructor(
    private readonly file: ChainedJournalFile<OverlordAuthorityEntry>,
    private readonly time: { clock: Clock },
    private readonly guard: AuthorityGuardPort,
  ) {}

  /** The whole file, verified: a fresh read, holding no snapshot. */
  readVerified(): AuthorityFileRead {
    const r = this.file.read();
    return r.kind === 'unmeasured' ? { kind: 'unmeasured', why: 'unreadable' } : r;
  }

  /** The head row and whether any Overlord authority table holds a row; `unmeasured` when either cannot be read, or the head
   *  row holds a value no writer of it would write. */
  readRows(db: DatabaseSync): AuthorityRowsSeen {
    try {
      const row = db.prepare(HEAD_READ).get() as { sequence: unknown; journalId: unknown; digest: unknown } | undefined;
      let head: ChainedPosition | null = null;
      if (row !== undefined) {
        const { sequence, journalId, digest } = row;
        if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1
          || typeof journalId !== 'string' || !HEX64.test(journalId) || typeof digest !== 'string' || !HEX64.test(digest)) {
          return { kind: 'unmeasured' };
        }
        head = { sequence, journalId, digest };
      }
      const anyAuthorityRow = OVERLORD_AUTHORITY_TABLES.some((t) => db.prepare(`SELECT 1 FROM "${t}" LIMIT 1`).get() !== undefined);
      return { kind: 'measured', head, anyAuthorityRow };
    } catch {
      return { kind: 'unmeasured' };
    }
  }

  /** Table 7.6a over the file and the rows as they stand now: the guard's `measure`. */
  measure(db: DatabaseSync): CoherenceVerdict {
    return authorityCoherence(this.readVerified(), this.readRows(db));
  }

  /** The torn-tail heal (Task 4): when the file ends in a tail the heal rule takes, keep its bytes under the plan's name in
   *  `~/.ccrc/overlord-authority-torn/` and cut, through the adapter's one cut. Any other tail is left for coherence to read
   *  `malformed`. */
  healTornTail(db: DatabaseSync): AuthorityHeal {
    const file = this.readVerified();
    if (file.kind === 'unmeasured') return { kind: 'unmeasured' };
    if (file.kind !== 'records' || file.tail === null) return { kind: 'no-tail' };
    const rows = this.readRows(db);
    if (rows.kind === 'unmeasured') return { kind: 'unmeasured' };
    const plan: ChainedTailHealPlan | null = authorityTailHeal(file, rows);
    if (plan === null) return { kind: 'not-healable' };
    const cut = this.file.cutAside({ kind: 'tail', plan }, OVERLORD_AUTHORITY_TORN_DIR);
    return cut.ok ? { kind: 'healed', name: plan.name } : { kind: 'cut-failed', error: cut.error, mayApply: cut.mayApply };
  }

  /**
   * One authority move, inside the caller's `tx()`, never outside, and it never throws. First match, after the transaction check:
   *
   * | # | the guard | the file against the head row | the entry | answer |
   * |---|---|---|---|---|
   * | 1 | unmeasured | any | narrows | row-only |
   * | 2 | unmeasured | any | widens | authority-unmeasured |
   * | 3 | rolled-back | any | narrows | row-only |
   * | 4 | rolled-back | any | widens | authority-rolled-back |
   * | 5 | coherent | unreadable | narrows | row-only, and writerFailed('journal-unreadable' or 'rows-unreadable') |
   * | 5w | coherent | unreadable | widens | authority-unmeasured; the guard is not told |
   * | 6 | coherent | they disagree | narrows | row-only, and writerFailed(verdict) |
   * | 7 | coherent | they disagree | widens | authority-rolled-back, and writerFailed(verdict) |
   * | 8 | coherent | they agree | any | append, then the head row: appended; on a failure at or after the append, writerFailed('trailing'), then row-only for a narrowing and journal-append for a widening |
   *
   * Row 8 holds a stated `from` against the journal's fold first (review F2, `stated-from-against-the-fold`): when the fold
   * holds a value for the field and `from` differs, the move's direction is read from the fold's value, the guard is told
   * `diverged`, and the move answers as rows 6 and 7 do (row-only for a narrowing against the fold, authority-rolled-back for a
   * widening). While the guard is not coherent (rows 1 to 4) no fold is trusted and the stated `from` decides the direction.
   *
   * THE CALLER'S DUTIES. Pass as `from` the row's own value, read in the same `tx()`: over an incoherent journal nothing else
   * checks it, so a `from` stated wider than the row reads a widening as a narrowing and lands it row-only (a documented
   * residual; the ladder and designation PRs pin the duty with a test). Append before writing any row of a table in
   * `OVERLORD_AUTHORITY_TABLES` in the same transaction: a listed table's row with no record before it reads `missing` (review
   * F9). An account set's pool lists are sorted and de-duplicated here, so their order is the row's, never the journal's.
   * A writer whose transaction throws after `appended` calls `postAppendFailed` after rollback is attempted, then propagates the
   * original error: the designation's writers, the ladder's three door writers and the decision-model writer do it by opening their
   * transaction through `txWithAuthorityReceipt`. The receipt fences the guard while the durable record outlives its head row.
   *
   * The ONE retained-origin exception (ladder Q20): `journalPendingInTx` may state the retained `recordFrom` when recording
   * an already-applied narrowing. The fold must see the chain from its last recorded value. Catch-up only stamps the record's
   * sequence and clears its pending-origin marker; it never changes the rung, a latch's cap or any other authority value.
   * Every ordinary writer still states the current row's value, read in this transaction.
   */
  appendInTx(db: DatabaseSync, entry: OverlordAuthorityMove): AuthorityAppend {
    let inTx: boolean;
    try { inTx = db.isTransaction; } catch { inTx = false; }
    if (!inTx) return { ok: false, error: 'not-in-transaction', detail: 'an authority record is appended only inside the caller\'s tx()' };
    let move: OverlordAuthorityMove;
    try {
      const e = authorityEntry(canonicalAuthorityMove(entry));
      if (e.kind === 'authority-restore-confirmed') throw new OverlordAuthorityError('bad-field', 'the Confirm record is appendConfirmInTx\'s');
      move = e;
    } catch (err) {
      return { ok: false, error: 'bad-entry', detail: err instanceof Error ? err.message : String(err) };
    }
    let narrows = authorityDirection(move) === 'narrows';
    let fromDiverged = false;
    // A narrowing always lands (X3b): its answer carries the guard's state, or, should the guard not have moved, the state the
    // writer just reported, so a narrowing is never answered with a refusal.
    const failed = (cause: AuthorityWriterFailure, widenError: AuthorityAppendError, detail: string): AuthorityAppend => {
      this.guard.writerFailed(cause);
      if (!narrows) return { ok: false, error: widenError, detail };
      const s = this.guard.state();
      const reported: Exclude<AuthorityState, { kind: 'coherent' }> = Object.hasOwn(AUTHORITY_UNREADABLE, cause)
        ? { kind: 'unmeasured', why: AUTHORITY_UNREADABLE[cause as AuthorityUnreadable] }
        : { kind: 'rolled-back', cause: cause as CoherenceCause };
      return { ok: true, kind: 'row-only', state: s.kind === 'coherent' ? reported : s };
    };

    const phase: { at: JournalPhase } = { at: 'decide' };
    let appendEntered = false;
    let appended: ChainedJournalRecord<OverlordAuthorityEntry> | null = null;
    try {
      return appendThenApply<OverlordAuthorityMove, AuthorityAppend, AuthorityAppend>({
        decide: () => {
          const s = this.guard.state();
          if (s.kind === 'coherent') return { go: move };
          if (narrows) return { stop: { ok: true, kind: 'row-only', state: s } };
          return s.kind === 'unmeasured'
            ? { stop: { ok: false, error: 'authority-unmeasured', detail: `the guard reads unmeasured: ${s.why}` } }
            : { stop: { ok: false, error: 'authority-rolled-back', detail: `the guard reads rolled-back: ${s.cause}` } };
        },
        append: (m) => {
          const r = this.file.appendNext<CoherenceVerdict>((seen) => {
            const verdict = authorityCoherence(seen, this.readRows(db));
            if (verdict.kind !== 'coherent') return { stop: verdict };
            const held = seen.kind === 'records' ? authorityAgainstFold(m, authorityFold(seen.records)) : null;
            if (held !== null && !held.matches) {
              narrows = held.direction === 'narrows';
              fromDiverged = true;
              return { stop: { kind: 'rolled-back', cause: 'diverged' } };
            }
            const acceptedAt = new Date(this.time.clock.wall()).toISOString();
            appendEntered = true;
            return { go: { entry: m, acceptedAt } };
          });
          if (r.ok) { appended = r.record; return; }
          if ('stopped' in r) {
            const v = r.stopped;
            if (v.kind === 'unmeasured') {
              throw new Halt(narrows ? failed(v.why === 'rows' ? 'rows-unreadable' : 'journal-unreadable', 'authority-unmeasured', '') : {
                ok: false, error: 'authority-unmeasured', detail: `the ${v.why === 'rows' ? 'head row' : 'journal'} could not be read`,
              }, false);
            }
            if (v.kind === 'rolled-back') {
              throw new Halt(failed(v.cause, 'authority-rolled-back', fromDiverged
                ? 'the stated from differs from the journal\'s fold' : `the journal against the head row reads ${v.cause}`), false);
            }
            throw new Halt({ ok: false, error: 'journal-append', detail: 'the check stopped on a coherent verdict' }, false);
          }
          if (!r.mayApply) {
            // The file could not be read (or, past a coherent check, was not appendable): nothing was written.
            throw new Halt(narrows ? failed('journal-unreadable', 'authority-unmeasured', '') : {
              ok: false, error: 'authority-unmeasured', detail: `the journal could not be read (${r.error})`,
            }, false);
          }
          throw new Halt(failed('trailing', 'journal-append', `the append failed (${r.error}); the record may stand`), true);
        },
        apply: () => {
          const rec = appended;
          if (rec === null) throw new Error('apply reached with no appended record');
          writeHeadRow(db, rec);
          this.guard.appended?.();
          return { ok: true, kind: 'appended', record: rec, postAppendFailed: () => this.guard.writerFailed('trailing') };
        },
      }, phase);
    } catch (err) {
      if (err instanceof Halt) return err.answer;
      // Anything else is a throw the kernel rethrew unchanged: before the append nothing was written; at or after it the record
      // may stand with no head row, so the guard reads it as trailing at once.
      const detail = err instanceof Error ? err.message : String(err);
      if (phase.at === 'apply' || appendEntered) return failed('trailing', 'journal-append', `failed after the append: ${detail}`);
      // Before the append nothing was written: a narrowing lands row-only and tells the guard; a widening is refused and the
      // guard is not told (row 5w, review F6).
      if (!narrows) return { ok: false, error: 'authority-unmeasured', detail: `failed before the append: ${detail}` };
      return failed('journal-unreadable', 'authority-unmeasured', `failed before the append: ${detail}`);
    }
  }

  /**
   * Confirm the restore's one append (Task 8, step 3; ruling F5): the only append allowed over an incoherent journal, and only
   * of `authority-restore-confirmed`, inside the caller's `tx()`, never outside, and it never throws. It does not read the guard:
   * the door's plan (`overlordRestore.ts#confirmRestorePlan`) already did. With `cutTail` it first sets the torn tail aside under
   * `~/.ccrc/overlord-authority-torn/` through the adapter's one cut, the kernel's tail cut, which re-reads and refuses `changed`
   * unless the file still ends in exactly that tail; the verified records stay. The append re-reads and verifies the file and
   * refuses `changed` unless its head is still `expect.head` (null: an empty file), so a plan read over other bytes never appends.
   * Then the head row moves to the record. It never sets the whole file aside: a file Confirm cannot bound is refused before this.
   *
   * A failure before the cut or the append writes nothing. A tail cut that failed after it began answers `cut-failed`: the tail
   * may be cut, and nothing was appended. A failure after a cut and before the append keeps the cut (the tail was never a record)
   * and appends nothing. A failure at or after the append tells the guard `trailing` and answers `journal-append`: the record may
   * stand, so the next Confirm folds it in and counts its generation (review F14). Details are fixed sentences and closed words.
   */
  appendConfirmInTx(db: DatabaseSync, entry: ConfirmEntry, expect: ConfirmExpect): ConfirmAppend {
    let inTx: boolean;
    try { inTx = db.isTransaction; } catch { inTx = false; }
    if (!inTx) return { ok: false, error: 'not-in-transaction', detail: 'the Confirm record is appended only inside the caller\'s tx()' };
    let e: OverlordAuthorityEntry;
    try {
      e = authorityEntry(entry);
      if (e.kind !== 'authority-restore-confirmed') throw new OverlordAuthorityError('bad-field', 'only the Confirm record is appendConfirmInTx\'s');
    } catch {
      return { ok: false, error: 'bad-entry', detail: 'the entry is not a valid Confirm record' };
    }
    const afterAppend = (detail: string): ConfirmAppend => {
      this.guard.writerFailed('trailing');
      return { ok: false, error: 'journal-append', detail };
    };
    let cutDone = false;
    if (expect.cutTail !== null) {
      const cut = this.file.cutAside({ kind: 'tail', plan: expect.cutTail }, OVERLORD_AUTHORITY_TORN_DIR);
      if (!cut.ok) {
        if (cut.mayApply) return { ok: false, error: 'cut-failed', detail: `the torn tail's cut failed after it began (${cut.error}); the tail may be cut, and nothing was appended` };
        return { ok: false, error: cut.error === 'changed' ? 'changed' : 'journal-unreadable', detail: `the torn tail's cut failed (${cut.error}); nothing was written` };
      }
      cutDone = true;
    }
    const kept = cutDone ? 'the torn tail was set aside, and nothing was appended' : 'nothing was written';
    const want = expect.head;
    let entered = false;
    try {
      const r = this.file.appendNext<'changed'>((seen) => {
        if (seen.kind === 'malformed' || (seen.kind === 'records' && seen.tail !== null)) return { stop: 'changed' };
        const last = seen.kind === 'records' ? seen.records[seen.records.length - 1] : undefined;
        const same = last === undefined ? want === null
          : want !== null && last.sequence === want.sequence && last.journalId === want.journalId && last.digest === want.digest;
        if (!same) return { stop: 'changed' };
        entered = true;
        return { go: { entry: e, acceptedAt: new Date(this.time.clock.wall()).toISOString() } };
      });
      if (r.ok) {
        writeHeadRow(db, r.record);
        return { ok: true, record: r.record };
      }
      if ('stopped' in r) return { ok: false, error: 'changed', detail: `the journal no longer holds the head the plan read; ${kept}` };
      if (!r.mayApply) return { ok: false, error: 'journal-unreadable', detail: `the journal could not be read (${r.error}); ${kept}` };
      return afterAppend(`the append failed (${r.error}); the record may stand`);
    } catch {
      return entered ? afterAppend('a step at or after the append failed; the record may stand')
        : { ok: false, error: 'journal-unreadable', detail: `the journal could not be read; ${kept}` };
    }
  }
}
