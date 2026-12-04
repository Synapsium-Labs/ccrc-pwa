// Overlord W1, answer marks (spec 2026-11-09 §9.2.1, C70; plan docs/superpowers/plans/2026-11-14-overlord-w1/w1-delegation-marks.md):
// the operator's two marks on a question they were shown on Waiting on you. `could-answer` says "the Overlord could answer
// this", and `unsure` says "I'm not sure of my answer". Ring: L0, context Coordination. The server's deciders
// (`server/src/coord/answerMarks.ts`), its store (`answerMarkStore.ts`) and the console read this one file, so it imports
// nothing, not even types.
//
// A MARK GRANTS NOTHING AND IS NEVER AN ANSWER. It is a label the operator keeps for the Overlord to learn from later (W3, W4).
// Only the operator's door (`POST /api/answer-marks`) writes one, through the one writer
// (`answerMarkStore.ts#recordAnswerMark`), and nothing that decides authority reads it.
//
// FOUR ANSWERS, NONE OF THEM NULL (plan question 14). On an item's view: the field absent means "this server cannot mark this
// row" (an older server, or a row that carries no box); `never` means markable with no record; `marked` and `withdrawn` are
// the newest record, ticked or unticked; `unmeasured` means the mark read failed. A `do` item (a task) carries `couldAnswer`
// alone, its `unsure` key absent: a task has no answer to be unsure of (answer marks C, #2900); the optional note its tick
// may carry (D-8931) says what was done, and is no answer to a question.

/** The kind of row a mark names: an operator item, or an ask the operator has (PR B, plan Task 5). */
export type AnswerMarkKind = 'item' | 'ask';
export const ANSWER_MARK_KIND_MAP: Record<AnswerMarkKind, true> = { item: true, ask: true };
export const ANSWER_MARK_KINDS = Object.keys(ANSWER_MARK_KIND_MAP) as readonly AnswerMarkKind[];
export const isAnswerMarkKind = (v: unknown): v is AnswerMarkKind =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ANSWER_MARK_KIND_MAP, v);

/** The two marks, independent of each other (plan question 2): the operator may hand a question over and be sure of their
 *  answer, or be unsure and keep it. */
export type AnswerMarkName = 'could-answer' | 'unsure';
export const ANSWER_MARK_NAME_MAP: Record<AnswerMarkName, true> = { 'could-answer': true, unsure: true };
export const ANSWER_MARK_NAMES = Object.keys(ANSWER_MARK_NAME_MAP) as readonly AnswerMarkName[];
export const isAnswerMarkName = (v: unknown): v is AnswerMarkName =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ANSWER_MARK_NAME_MAP, v);

/** One mark on the wire. `id` is the record's id, the store's order of a row's records (the console settles by it, never by
 *  `at`). `signedIn` is false for a mark written while sign-in was dark (actor `flag-off`): kept and shown, and the weaker
 *  basis in the operator model (§9.2.1), because no cookie says who made it. */
export type AnswerMarkView =
  | { state: 'never' }
  | { state: 'marked' | 'withdrawn'; id: number; at: number; signedIn: boolean }
  | { state: 'unmeasured'; detail: string };
export type AnswerMarkState = AnswerMarkView['state'];
export const ANSWER_MARK_STATE_MAP: Record<AnswerMarkState, true> = { never: true, marked: true, withdrawn: true, unmeasured: true };

/** The marks of one row: both on a question (a `decide` or `value` item) or an ask, `couldAnswer` alone on a task (`do`),
 *  whose `unsure` is absent (answer marks C, #2900). Additive on the wire: an older console reads a view with no `unsure` as
 *  unsupported and draws no box, failing closed. */
export interface AnswerMarksView { couldAnswer: AnswerMarkView; unsure?: AnswerMarkView }
/** Both marks of one row: a question or an ask. */
export interface BothMarksView extends AnswerMarksView { unsure: AnswerMarkView }

/** What the door writes: one mark of one row, ticked (`true`) or unticked (`false`). */
export interface AnswerMarkWrite { kind: AnswerMarkKind; id: number; mark: AnswerMarkName; value: boolean }

const WRITE_KEYS: Record<keyof AnswerMarkWrite, true> = { kind: true, id: true, mark: true, value: true };

/** The door's body, read once: exactly `{ kind, id, mark, value }`, with no other key. */
export function parseAnswerMarkWrite(body: unknown): { ok: true; write: AnswerMarkWrite } | { ok: false; detail: string } {
  const bad = (detail: string) => ({ ok: false as const, detail });
  if (typeof body !== 'object' || body === null) return bad('the body is { kind, id, mark, value }');
  const keys = Object.keys(body);
  if (keys.some((k) => !Object.prototype.hasOwnProperty.call(WRITE_KEYS, k))) return bad('the body carries only kind, id, mark and value');
  const { kind, id, mark, value } = body as { kind?: unknown; id?: unknown; mark?: unknown; value?: unknown };
  if (!isAnswerMarkKind(kind)) return bad(`kind is one of ${ANSWER_MARK_KINDS.join(', ')}`);
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return bad('id is a positive integer');
  if (!isAnswerMarkName(mark)) return bad(`mark is one of ${ANSWER_MARK_NAMES.join(', ')}`);
  if (typeof value !== 'boolean') return bad('value is true or false');
  return { ok: true, write: { kind, id, mark, value } };
}

/** How an ask reached the operator (plan Task 5, slug ask-marks-follow-todays-ask-states): `declined`, its parent handed it
 *  over; `lapsed`, released with no mint reason (the parent's window ran out); `released-at-mint`, minted `released` with a
 *  reason, carried as the row's `reason`; `answered`, the operator answered it. An ask in any other state is not listed. */
export type AskMarkHow = 'declined' | 'lapsed' | 'released-at-mint' | 'answered';
export const ASK_MARK_HOW_MAP: Record<AskMarkHow, true> = { declined: true, lapsed: true, 'released-at-mint': true, answered: true };

/** One ask the operator has, on the waiting view (plan Task 5). `at` is its last change of state (`releasedAt`, or
 *  `answeredAt` for `answered`). `live` is `true` while its child's newest hook state waits on this ask's own key, `false` when
 *  it waits on another or none, and `'unmeasured'` when the live-ask port could not say; an `answered` row is never live.
 *  `question` is the ask's first line, which a child wrote (masked on the way out, as item titles are), and empty after the
 *  retention. `reason` is the mint reason of a `released-at-mint` row, and null for every other. A listed ask is markable by
 *  construction, and is a question, so it always carries both marks. */
export interface AskMarkRow {
  id: number; childId: string; program: string | null; question: string; how: AskMarkHow; reason: string | null;
  at: number; live: boolean | 'unmeasured'; answerMarks: BothMarksView;
  /** The class it shows (the ask list, collaboration spec 2026-12-01 §4.3): the class its parent released it with, `unchecked`
   *  when nobody checked it (its window lapsed, or it was minted released), `unknown` for a stored word this build cannot read.
   *  ABSENT for an ask its parent declined before the class column, and from a server before it: the console draws no label.
   *  A word of `shared/overlord.ts`'s `ShownClass` or `unknown`, typed as a string because this file imports nothing; its
   *  readers go through `overlord.ts#readShownClass`. */
  askClass?: string;
  /** O7's `notInferable` or O8's `reservedBy`, the proof its parent released it with (D-9314), shown under the label as an
   *  item's `classProof` is. A coordinator's text, masked on the way out as the question is. ABSENT for every other class. */
  askClassProof?: string;
}
