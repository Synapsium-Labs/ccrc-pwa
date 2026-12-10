// L1, context C3 (Session Conversation): the probe door's decisions (Overlord spec §3.3.5 C41, §3.3.9 C52; plan
// `docs/superpowers/plans/2026-11-10-overlord/w1a-probes.md`, Task 4). Pure: the door (`routes.ts`, L4) reads the round, the
// masker and the session's last continuity read, and asks these what to serve, how each answer grades and what the book
// state is; it decides nothing itself.
//
// THE LATE ROUND IS LEGITIMATELY DIFFERENT (wave 356, review 5528 F5). A degraded generation's late start round opens on the
// lane's pass by the schedule's own rule (a read of the current card inside the stay, no round unanswered: `probeSchedule`'s
// `degraded` branch), which `noRoundAnswer` below does not share, so a degraded session that reads its card and asks this door
// before that pass is told `probe-none-open`, not `not-yet`. They stay apart: nothing prompts a degraded session to ask the
// door before a round exists, and the start round notice (`startNoticeOf`) announces the round a lane period after it opens,
// which recovers a session that asked too early.
//
// MASKED ONCE, GRADED MASKED (the notes review 2039, F12). A snapshot's facts are stored unmasked, so a round's question,
// choices and expected answer may hold a secret a session wrote. The door masks every one of them, once, with the card's
// masker, before it serves or grades: the session sees the masked choice, and an answer copied from it grades against the
// masked expected answer, so it matches, and no secret goes out.
//
// RAW WHEN NOTHING WAS COPIED (review 2068, F6). An answer that carries no mask placeholder was not copied from a masked
// text, so it is graded against the question as stored, unmasked: a wrong answer that differs from a choice only inside a
// masked secret then fails, where masked it would read as that choice. An answer that carries a placeholder is graded
// masked, as served, so a copied masked choice still passes.
//
// GRADABLE AS SERVED (review 2063, F1 and F6). Masking runs per text, so two choices that differ only inside a secret
// collapse to one served text, and the masker can change between the GET that served a round and the POST that answers it (a
// restart forgets a box token until its re-key). Neither is the session's: a question whose masked choices are not
// fold-distinct, or whose masked expected answer is not exactly one masked choice, grades `unmeasured`, and so does an answer
// that carries the mask placeholder and matches no masked choice. The round then reads `unmeasured` (`roundVerdict`).
//
// UNTRUSTED (review 1999, F11). A question names slugs, paths and a note's next act, all text a session or a person wrote,
// so each question and its choices are rendered as one untrusted block, the choices as JSON strings so that a newline in
// one can never read as another choice.
import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from '../../../shared/api.js';
import { hasSecretMaskNotice } from '../../../shared/docsTracker.js';
import type { ReadCaller } from '../../../shared/operatorMessages.js';
import { identityOf, type DesignationFact } from '../roleOf.js';
import type { Read } from './hookReports.js';
import { BOOK_STATES, PROBE_NONE, type BookState, type GenerationState, type ProbeGrade, type ProbeRoundKind } from '../../../shared/continuity.js';
import { PROBE_REFUSALS } from '../../../shared/refusal.js';
import { CARD_TEXT_PREFACE, untrustedBlock } from '../coord/untrusted.js';
import { cardPages } from './card.js';
import { fold, gradeProbe, type ProbeQuestion } from './probes.js';
import { startRoundOpens, type RoundSummary } from './probeSchedule.js';
import type { Reading } from './renewalDue.js';
import { cardReadEventOf } from './renewalFeed.js';

/** An answer longer than this is refused `bad-request`: the longest choice is a note's next act or a claimed path, each a few
 *  hundred characters, so an answer this long was never copied from one. */
export const PROBE_ANSWER_MAX_CHARS = 2_000;
/** Each question's untrusted block is cut at this many bytes, past any question a round can draw (a claimed path is at most
 *  512 bytes, a note's next act 500 characters), so no choice is ever cut and every one can be copied whole. */
export const PROBE_BLOCK_CAP_BYTES = 16_384;

/** One stored question as the door reads it (a `continuity_probes` row's columns). */
export interface StoredQuestion {
  readonly qid: string; readonly cls: ProbeQuestion['cls']; readonly question: string;
  readonly choices: readonly string[] | null; readonly expected: string;
}

/** The question as the session sees and is graded on it: every text field passed through `mask` once. */
export function maskedQuestion(q: StoredQuestion, mask: (text: string) => string): ProbeQuestion {
  return {
    id: q.qid, cls: q.cls, text: mask(q.question), choices: q.choices === null ? null : q.choices.map(mask), expected: mask(q.expected),
  };
}

/** One answer graded: the session's text (null when it gave none for that question) and its grade. */
export interface GradedAnswer { readonly qid: string; readonly answer: string | null; readonly grade: ProbeGrade }

/** The question can be graded as served: its masked choices are fold-distinct and its masked expected answer is exactly one
 *  of them (a question with no choices, an id or `none`, always can). */
export function gradableAsServed(q: ProbeQuestion): boolean {
  if (q.choices === null) return true;
  const folded = q.choices.map(fold);
  return new Set(folded).size === folded.length && folded.filter((c) => c === fold(q.expected)).length === 1;
}

/** The answer carries a mask placeholder: it was copied from a masked text. The check is the one owner's. */
const hasPlaceholder = hasSecretMaskNotice;

/** A regular expression's literal text. */
const literal = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Each placeholder in an answer, as the text to split it at. */
const PLACEHOLDERS = new RegExp(`${literal(fold(SECRET_MASK))}|${literal(fold(SECRET_MASK_TOO_LARGE))}`);
/** The answer, read with each placeholder as a wildcard, is the whole of the stored choice `raw` (both folded). */
const wildcardMatches = (answer: string, raw: string): boolean =>
  new RegExp(`^${fold(answer).split(PLACEHOLDERS).map(literal).join('[\\s\\S]*')}$`).test(fold(raw));

/** The answer carries a mask placeholder, is none of the served choices, and, reading each placeholder as a wildcard, is
 *  still one of the stored choices: it was copied from a text the masker has since changed, so it proves nothing either way.
 *  One that matches no stored choice even so is a wrong answer, and fails (review 2103 F3): a placeholder never turns a
 *  failed round into an unmeasured one. Only a question with choices can be masked away (review 2068 F2): an answer to an id
 *  or `none` question copies no choice, so one that carries a secret's shape is graded, and fails unless it is the expected
 *  one. */
const maskedAway = (q: ProbeQuestion, answer: string, stored: readonly string[] | null): boolean =>
  q.choices !== null && hasPlaceholder(answer) && !q.choices.some((c) => fold(c) === fold(answer))
  && (stored ?? []).some((c) => wildcardMatches(answer, c));

/** The question as stored, unmasked: what an answer with no placeholder is graded against (review 2068 F6). */
const rawQuestion = (q: StoredQuestion): ProbeQuestion => ({ id: q.qid, cls: q.cls, text: q.question, choices: q.choices, expected: q.expected });

/** Every question of a round graded against the session's answers by question id, each answer as it was given. A question
 *  the door cannot grade as served (`gradableAsServed`, over the masked question), or an answer masked away, is
 *  `unmeasured`; otherwise a question with no answer fails: closed-form, an answer that is not given is not the expected one.
 *  An answer with no placeholder is graded against the stored question, one with a placeholder against the masked one
 *  (review 2068 F6). The answer is recorded masked. */
export function gradeAnswers(rows: readonly StoredQuestion[], answers: ReadonlyMap<string, string>, mask: (text: string) => string): readonly GradedAnswer[] {
  return rows.map((row) => {
    const q = maskedQuestion(row, mask);
    const a = answers.get(row.qid);
    const grade: ProbeGrade = !gradableAsServed(q) ? 'unmeasured' : a === undefined ? 'fail'
      : !hasPlaceholder(a) ? gradeProbe(rawQuestion(row), a) : maskedAway(q, mask(a), row.choices) ? 'unmeasured' : gradeProbe(q, mask(a));
    return { qid: row.qid, answer: a === undefined ? null : mask(a), grade };
  });
}

/** The session's newest card or notes read, or that it could not be read. */
export type LastRead = { readonly kind: 'read'; readonly at: number | null } | { readonly kind: 'unmeasured' };

/** The server's read ledger as closed-book reads it for one session (plan `w1-door-process.md` Task 9, ruled F10): whether
 *  the ledger covers the session, and how many of its lines fall between the ask and the answer. The plan's rule makes the
 *  designated session `covered`, on the premise that every read it makes goes through an Overlord read door that writes a
 *  ledger line. That premise holds only while such a door writes one (`READ_LEDGER_WRITTEN`): were none to, `covered` would be false for
 *  every session, so no spot probe could answer `closed` from card and notes stamps alone. A coordinator, a worker and a plain
 *  session are never covered (slugs `closed-book-reads-the-ledger`, `closed-book-waits-for-a-ledger-writer`). */
export type LedgerFacts = Read<{ readonly covered: boolean; readonly reads: number }>;

/** The port this door declares for the count (L2, declared by its consumer, built from the private store at composition; no
 *  C3 file imports the store). `callers` are the ledger's caller words for the designated session and its readers. A read
 *  that failed answers `unmeasured`, never zero. */
export interface ReadLedgerCount {
  readsBetween(callers: readonly ReadCaller[], from: number, to: number):
    { readonly kind: 'measured'; readonly value: number } | { readonly kind: 'unmeasured'; readonly why: string };
}
/** Whether any read door in this build writes the read ledger (the private store's one writer of it). True since the Overlord's
 *  read runner (`coord/overlordRead.ts`), which every Overlord read door goes through, calls it; `probeDoorSets.ts` holds it equal
 *  to whether `server/src` has such a caller, so a build that removes the last caller turns it false and the designated session's
 *  spot probes answer `unmeasured` again, never `closed` on a count nobody wrote (review 2870 F1). */
export const READ_LEDGER_WRITTEN = true;
/** Whether every read the designated session can make leaves evidence closed-book reads: a read-ledger line, or the card's and
 *  notes' read stamps (C41's measured evidence). False: the timer list (`GET /api/sessions/:id/timers`, which answers a timer's
 *  note to its own session) writes neither, so a ledger count of 0 does not prove the session read nothing (review 3389 F2). While
 *  it is false a counted read still makes the book `open`, and no count makes it `closed`: incomplete coverage answers
 *  `unmeasured`. The change that gives the timer list its evidence turns it true, with its pin in `probeDoorSets.ts`. */
export const READ_LEDGER_COMPLETE = false;
/** The ledger's caller words that are the designated session's own reads: itself and the readers it starts. */
export const LEDGER_SESSION_CALLERS: readonly ReadCaller[] = ['overlord', 'reader'];

/** Who the ledger covers, and what its count was (`ReadLedgerCount`'s answer, or `null` when it was not asked). Counted only
 *  for the designated session (`identityOf` names it `overlord`), and only while a read door writes the ledger
 *  (`ledgerWritten`, `READ_LEDGER_WRITTEN` at the route); covered only when, besides, every read the session can make leaves
 *  evidence (`ledgerComplete`, `READ_LEDGER_COMPLETE` unless the caller says otherwise). An unreadable designation or count is
 *  unmeasured. For a session the ledger does not count, the ledger attributes nothing to it, so `reads` is 0 by construction and
 *  `covered: false` is what keeps `bookOf` from answering `closed`; an incomplete ledger still counts, so a read it holds is `open`. */
export function ledgerFactsOf(i: { designation: DesignationFact | 'unmeasured'; callerId: string; ledgerWritten: boolean; ledgerComplete?: boolean; reads: ReturnType<ReadLedgerCount['readsBetween']> | null }): LedgerFacts {
  if (i.designation === 'unmeasured') return { ok: false, detail: 'the designation could not be read' };
  if (identityOf(i.callerId, i.designation) !== 'overlord') return { ok: true, value: { covered: false, reads: 0 } };
  if (!i.ledgerWritten) return { ok: true, value: { covered: false, reads: 0 } };
  if (i.reads === null) return { ok: false, detail: 'the read ledger was not asked' };
  const covered = i.ledgerComplete ?? READ_LEDGER_COMPLETE;
  return i.reads.kind === 'measured' ? { ok: true, value: { covered, reads: i.reads.value } } : { ok: false, detail: i.reads.why };
}

/** Closed-book, recorded honestly (Review Focus 3; C41). `open` when the session read its card or notes at or after the round
 *  was asked, or when the ledger holds a read of its between ask and answer. `closed` only when the ledger covers the session,
 *  was measured, holds no such read, and the card and notes were measured with no read at or after the ask. `unmeasured`
 *  otherwise: a session the ledger does not cover, an unreadable ledger, and a card or notes read that could not be measured
 *  prove nothing either way. */
export function bookOf(last: LastRead, askedAt: number, ledger: LedgerFacts): BookState {
  if (last.kind === 'read' && last.at !== null && last.at >= askedAt) return 'open';
  if (!ledger.ok) return 'unmeasured';
  if (ledger.value.reads > 0) return 'open';
  if (ledger.value.covered && last.kind === 'read') return 'closed';
  return 'unmeasured';
}
/** The states this build can record (`bookOf`'s answers): all three. */
export const BOOK_STATES_RECORDED: readonly BookState[] = BOOK_STATES;

/** What the read door answers when no round of the caller's is open (wave 350, the start probe race). A renewed session reads
 *  its card and asks for its probes at once, but its start round opens only on the generations lane's pass that feeds the
 *  card read (`generationsLane.ts`, THE PROBES), up to a lane period later. So the door answers `not-yet`, so that a client can
 *  wait for it, while the caller's generation, by its `state` column (never `shadowState`: a shadow walk prompts nobody, as the
 *  mail gate reads it), is in one of two windows, each decided by the lane's own rule:
 *  - `carded` with a full read of its current card made before its deadline (the read the lane feeds as a matching `card-read`,
 *    `cardReadEventOf`, wave 351 F2; review 5311), and no start round past the failed ones it counts (`probeRounds`);
 *  - `probing` when the schedule would open its start round, bar the lane's empty-try memo (`startRoundOpens`, wave 351 A):
 *    none failed yet, or the card was read again after the failed one was answered, and none past the failed ones stands or
 *    is open. The lane remembers an empty start round over the snapshot that already failed its reads and skips it until the
 *    probing deadline; the door does not read that memo, so in that window it still answers `not-yet`.
 *  Anything else is `none`: nothing is open and nothing is about to be. That covers a generation at rest, none at all, a `carded`
 *  one whose session has not read its current card (the card re-nudge is what reaches it, so the client must not sit in a wait),
 *  a `probing` one whose session has not read its card again since its failed round (the round opens only after that re-read,
 *  so a wait would only hold it), and a start round answered that the lane has not fed yet. */
interface NoRoundCounts {
  /** The failed start rounds of this carded generation (`GenView.probeRounds`). */
  readonly probeRounds: number;
  /** How many start rounds the generation has been asked. */
  readonly startRounds: number;
}
/** A `carded` generation's card read (`cardReadOfStart`): the newest full read by the conversation its start reported, made
 *  since the start was received, with whether it was of the session's current card. */
export interface CardReadFact { readonly current: boolean; readonly at: number }
export type NoRoundFacts =
  | NoRoundCounts & { readonly state: 'carded'; readonly deadlineAt: number | null; readonly cardRead: CardReadFact | null }
  | {
    readonly state: 'probing';
    /** The failed start rounds of this `probing` (`GenView.probeRounds`). */
    readonly probeRounds: number;
    /** The generation's rounds (`roundsOf`), in the order they opened. */
    readonly rounds: readonly RoundSummary[];
    /** When its card was last read in full (`cardReadOfStart`'s `at`, as the lane reads it); asked only after a failed round. */
    readonly cardReadAt: Reading<number | null>;
  }
  | { readonly state: Exclude<GenerationState, 'carded' | 'probing'> };
export type NoRoundAnswer = { readonly kind: 'not-yet'; readonly code: typeof PROBE_REFUSALS.notYet; readonly detail: string }
  | { readonly kind: 'none'; readonly code: typeof PROBE_REFUSALS.noneOpen; readonly detail: string };
export const PROBE_NOT_YET_DETAIL = 'your start round is not open yet: it opens on the renewal lane\'s next pass after your card read';
export const PROBE_NONE_OPEN_DETAIL = 'no probe round of yours is open';
export function noRoundAnswer(gen: NoRoundFacts | null): NoRoundAnswer {
  const opening = gen === null ? false
    : gen.state === 'probing' ? startRoundOpens(gen.probeRounds, gen.rounds, gen.cardReadAt)
    : gen.state === 'carded' ? cardReadEventOf(gen.cardRead, gen.deadlineAt)?.hashMatches === true && gen.startRounds <= gen.probeRounds
    : false;
  return opening ? { kind: 'not-yet', code: PROBE_REFUSALS.notYet, detail: PROBE_NOT_YET_DETAIL }
    : { kind: 'none', code: PROBE_REFUSALS.noneOpen, detail: PROBE_NONE_OPEN_DETAIL };
}

/** The page text of one round: what to do, each question as one untrusted block with its choices, and the command that
 *  answers. Split into pages by the card's own pager (`cardPages`), so a page stays under the tool result cut. `door` (the
 *  client's `--door`, the door process's reads: Overlord W1 door process A2) names the `probe_answer` door and its input in
 *  place of the shell command, for a session that has no shell. */
export function probePages(roundId: string, kind: ProbeRoundKind, questions: readonly ProbeQuestion[], door = false): readonly string[] {
  const head = [
    `Probe round ${roundId} (${kind}): ${questions.length} question(s), closed-book. Answer from memory, without reading your card,`
      + ' your notes or any file first.',
    `Answer each question with exactly one of its choices, copied as shown (the JSON string's text), or \`${PROBE_NONE}\`.`
      + ` A question with no choices takes an id, or \`${PROBE_NONE}\` when nothing is on record.`,
  ];
  const blocks = questions.map((q) => {
    const body = q.choices === null ? q.text : `${q.text}\nchoices: ${JSON.stringify(q.choices)}`;
    return `${q.id} (${q.cls})\n${untrustedBlock(body, PROBE_BLOCK_CAP_BYTES, 'not shown in full', CARD_TEXT_PREFACE)}`;
  });
  const example = JSON.stringify({ roundId, answers: questions.map((q) => ({ id: q.id, answer: '<your answer>' })) });
  const tail = door ? `Answer them all in one call with the probe_answer door, its input:\n${example}`
    : `Answer them all in one call: ccrc-api probe answer --json - <<'JSON'\n${example}\nJSON`;
  return cardPages([...head, '', ...blocks, '', tail].join('\n'));
}
