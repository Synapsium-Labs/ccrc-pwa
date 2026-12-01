// The coordinator's request doors' deciders (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-coordinator-doors.md
// §2 RD5 to RD11, §4 "The deciders", Task 1). The owning coordinator answers a relayed request through four typed doors (ack,
// decline, blocked, failed); this file reads each door's body, rules on the owner's counters and finds a dependency cycle.
//
// Ring: L1, context C5 Coordination. Pure: no clock, no I/O, no store. Each body decider is first match and total, and measures
// the text it is handed: the door masks every text first (RD5), so a bound is judged on the masked text. A refusal is a word and
// a detail word, never the text it refused. A counter's proposal goes through done tests A's `parseDoneTest`, the one shape check
// of a done test (review 2282, F8): nothing here restates it.
import {
  DECLINE_REASONS, READBACK_BOUNDS, REQUEST_BOUNDS, isDeclineReason, type DeclineReason,
} from '../../../shared/overlordRequests.js';
import type { DoneTest } from '../../../shared/doneTests.js';
import { isProgramSlug } from '../../../shared/ledgers.js';
import { DONE_TEST_REFUSALS, parseDoneTest, type DoneTestRefusal } from './doneTests.js';

/** The two words a body decider answers: a body the caller can fix, or a text past its bound. */
export type RequestAnswerWord = 'bad-request' | 'too-large';

/** The detail beside a refusal: the field it names, `body` for a body that is not an object, `<field>-not-allowed` for a field
 *  the answer does not take, and `done-test-<why>` for a counter's proposal the done test parser refused. */
const FIELD_DETAIL_MAP = {
  body: true, revision: true, outcome: true, 'done-test': true, 'first-news-in': true, why: true, proposed: true, reason: true,
  'duplicate-of': true, note: true, 'depends-on': true,
  'proposed-not-allowed': true, 'first-news-in-not-allowed': true, 'duplicate-of-not-allowed': true,
} as const;
type FieldDetail = keyof typeof FIELD_DETAIL_MAP;
export type RequestAnswerDetail = FieldDetail | `done-test-${DoneTestRefusal}`;
export const REQUEST_ANSWER_DETAILS: readonly RequestAnswerDetail[] = [
  ...(Object.keys(FIELD_DETAIL_MAP) as FieldDetail[]),
  ...DONE_TEST_REFUSALS.map((why) => `done-test-${why}` as const),
];

export type BodyRefusal<W extends RequestAnswerWord = RequestAnswerWord> = { ok: false; word: W; detail: RequestAnswerDetail };

/** The read-back (RD5): the revision read, the outcome in one line, and either an accept with its first news or a counter. */
export type AckBody = {
  revision: number;
  outcome: string;
  answer: { kind: 'accept'; firstNewsMs: number } | { kind: 'counter'; proposed: DoneTest; why: string };
};
export type DeclineBody = { revision: number; reason: DeclineReason; duplicateOf: number | null; note: string | null };
export type DependsOn = { kind: 'request'; id: number } | { kind: 'programme'; slug: string };

const MINUTE_MS = 60_000;
const DEPENDS_REQUEST_RE = /^request:([1-9][0-9]*)$/;
const PROGRAMME_PREFIX = 'programme:';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Absent is a missing key, `null` or `undefined`: an optional field the caller left out. */
const absent = (v: unknown): boolean => v === undefined || v === null;
const bad = (detail: RequestAnswerDetail): BodyRefusal<'bad-request'> => ({ ok: false, word: 'bad-request', detail });
const large = (detail: RequestAnswerDetail): BodyRefusal<'too-large'> => ({ ok: false, word: 'too-large', detail });

/** A text field: a string with something in it, at most `max` characters. */
const textOf = (v: unknown, max: number, detail: RequestAnswerDetail): { ok: true; text: string } | BodyRefusal => {
  if (typeof v !== 'string' || v.trim() === '') return bad(detail);
  if (v.length > max) return large(detail);
  return { ok: true, text: v };
};
const isRevision = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;

/** The `ack` door's body (RD5, RD6), first match: the body, the revision, the outcome, the answer's shape, then the accept's
 *  first news or the counter's why and proposal. The proposal's size is judged before its parse, so an oversize body is
 *  `too-large` whatever it holds, and an accepted proposal is the parse's test, never the caller's objects. */
export function ackBodyOf(raw: unknown): { ok: true; body: AckBody } | BodyRefusal {
  if (!isObj(raw)) return bad('body');
  if (!isRevision(raw.revision)) return bad('revision');
  const outcome = raw.outcome;
  if (typeof outcome === 'string' && /[\r\n]/.test(outcome)) return bad('outcome');
  const o = textOf(outcome, READBACK_BOUNDS.outcomeChars, 'outcome');
  if (!o.ok) return o;
  const dt = raw.doneTest;
  if (dt === 'accept') {
    if (!absent(raw.proposed)) return bad('proposed-not-allowed');
    const m = raw.firstNewsIn;
    if (!Number.isSafeInteger(m) || (m as number) < 1 || (m as number) > READBACK_BOUNDS.firstNewsMinutes) return bad('first-news-in');
    return { ok: true, body: { revision: raw.revision, outcome: o.text, answer: { kind: 'accept', firstNewsMs: (m as number) * MINUTE_MS } } };
  }
  if (!isObj(dt) || Object.keys(dt).length !== 1 || !isObj(dt.counter)) return bad('done-test');
  if (!absent(raw.firstNewsIn)) return bad('first-news-in-not-allowed');
  const c = dt.counter;
  const why = textOf(c.why, READBACK_BOUNDS.whyChars, 'why');
  if (!why.ok) return why;
  if (absent(c.proposed)) return bad('proposed');
  if (utf8Bytes(JSON.stringify(c.proposed)) > READBACK_BOUNDS.proposedBytes) return large('proposed');
  const parsed = parseDoneTest(c.proposed);
  if (!parsed.ok) return bad(`done-test-${parsed.why}`);
  return { ok: true, body: { revision: raw.revision, outcome: o.text, answer: { kind: 'counter', proposed: parsed.test, why: why.text } } };
}

/** The `decline` door's body (RD9), first match: the body, the revision, a closed reason, `duplicateOf` only with `duplicate`,
 *  then the optional note. */
export function declineBodyOf(raw: unknown): { ok: true; body: DeclineBody } | BodyRefusal {
  if (!isObj(raw)) return bad('body');
  if (!isRevision(raw.revision)) return bad('revision');
  if (!isDeclineReason(raw.reason)) return bad('reason');
  const reason = raw.reason;
  let duplicateOf: number | null = null;
  if (!absent(raw.duplicateOf)) {
    if (reason !== 'duplicate') return bad('duplicate-of-not-allowed');
    if (!Number.isSafeInteger(raw.duplicateOf) || (raw.duplicateOf as number) < 1) return bad('duplicate-of');
    duplicateOf = raw.duplicateOf as number;
  }
  let note: string | null = null;
  if (!absent(raw.note)) {
    const n = textOf(raw.note, READBACK_BOUNDS.noteChars, 'note');
    if (!n.ok) return n;
    note = n.text;
  }
  return { ok: true, body: { revision: raw.revision, reason, duplicateOf, note } };
}

/** The `blocked` door's body (RD10): one dependency, `request:<id>` or `programme:<slug>`. Whether it names a row is the door's
 *  read; whether it closes a cycle is `dependencyCycle`'s. */
export function blockedBodyOf(raw: unknown): { ok: true; dependsOn: DependsOn } | BodyRefusal<'bad-request'> {
  if (!isObj(raw)) return bad('body');
  const d = raw.dependsOn;
  if (typeof d !== 'string') return bad('depends-on');
  const r = DEPENDS_REQUEST_RE.exec(d);
  if (r !== null) {
    const id = Number(r[1]);
    return Number.isSafeInteger(id) ? { ok: true, dependsOn: { kind: 'request', id } } : bad('depends-on');
  }
  if (d.startsWith(PROGRAMME_PREFIX)) {
    const slug = d.slice(PROGRAMME_PREFIX.length);
    if (isProgramSlug(slug)) return { ok: true, dependsOn: { kind: 'programme', slug } };
  }
  return bad('depends-on');
}

/** The `failed` door's body: the owner's note, required, which becomes the close note, so it is bounded by the store's own
 *  close-note bound (`REQUEST_BOUNDS.closeNoteChars`): a note the door takes is one the store takes. */
export function failedBodyOf(raw: unknown): { ok: true; note: string } | BodyRefusal {
  if (!isObj(raw)) return bad('body');
  const n = textOf(raw.note, REQUEST_BOUNDS.closeNoteChars, 'note');
  return n.ok ? { ok: true, note: n.text } : n;
}

/** The owner's counter rule (RD7): given the counters the request's CURRENT owner made before this one, this counter stays
 *  `routed` when it is the first and moves the request to `needs-you` when it is the second or later. */
export type CounterVerdict = 'stay' | 'needs-you';
export const counterVerdict = (countersOfOwner: number): CounterVerdict =>
  (Number.isFinite(countersOfOwner) && countersOfOwner >= 1 ? 'needs-you' : 'stay');

/** One wait of the dependency graph (RD11): a `blocked` request to what it waits on, or a programme to a `blocked` request it
 *  owns. A node is `request:<id>` or `programme:<slug>`. */
export type DependencyEdge = { from: string; to: string };
export type DependencyCycle = { kind: 'none' } | { kind: 'cycle'; path: readonly string[] };

/** Would blocking request `from`, owned by `owner`, on `to` close a cycle (RD11)? The graph is `edges` plus the two waits the
 *  block makes: `request:<from>` on `to`, and its owner's programme on `request:<from>` (the edge that catches a wait through
 *  the blocking request's own programme). The walk is breadth first from `to`, with a visited set, so a cycle already planted
 *  elsewhere is never a loop; the answer's path is the start, then the shortest walk from `to` back to it. */
export function dependencyCycle(edges: readonly DependencyEdge[], from: number, owner: string, to: string): DependencyCycle {
  const start = `request:${from}`;
  const all: readonly DependencyEdge[] = [{ from: start, to }, { from: `programme:${owner}`, to: start }, ...edges];
  const next = new Map<string, string[]>();
  for (const e of all) {
    const list = next.get(e.from);
    if (list === undefined) next.set(e.from, [e.to]);
    else list.push(e.to);
  }
  const parent = new Map<string, string | null>([[to, null]]);
  const queue: string[] = [to];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i] as string;
    if (node === start) {
      const walk: string[] = [];
      for (let n: string | null = node; n !== null; n = parent.get(n) ?? null) walk.push(n);
      return { kind: 'cycle', path: [start, ...walk.reverse()] };
    }
    for (const n of next.get(node) ?? []) {
      if (parent.has(n)) continue;
      parent.set(n, node);
      queue.push(n);
    }
  }
  return { kind: 'none' };
}

/** The graph node a dependency names, as `dependencyCycle` and the stored `dependsOn` spell it. */
export const dependsOnNode = (d: DependsOn): string => (d.kind === 'request' ? `request:${d.id}` : `programme:${d.slug}`);

/** One counter-proposal as the request's `counters` column keeps it (RD6): when, the owner it came from, the parsed proposal and
 *  its masked reason. */
export type CounterEntry = { at: number; owner: string; proposed: DoneTest; why: string };

/** How many counters the request's current owner has made (RD7), read from the stored `counters` JSON. A column that is not a
 *  JSON list is `unreadable`, never a count of none: two answers, never folded. An entry the owner did not make is not counted,
 *  so a route elsewhere starts the new owner at none. */
export function ownerCounterCount(stored: string, owner: string): { kind: 'count'; n: number } | { kind: 'unreadable' } {
  let list: unknown;
  try { list = JSON.parse(stored); } catch { return { kind: 'unreadable' }; }
  if (!Array.isArray(list)) return { kind: 'unreadable' };
  return { kind: 'count', n: list.filter((e) => isObj(e) && e.owner === owner).length };
}

/** The decline's line of news (RD9): the note, led by the duplicate it names, or null when neither is given. A move row holds
 *  no text, so this line is where the owner's words go. */
export function declineNewsOf(body: DeclineBody): string | null {
  const lead = body.duplicateOf === null ? null : `duplicate of request ${body.duplicateOf}`;
  if (lead === null) return body.note;
  return body.note === null ? lead : `${lead}: ${body.note}`;
}

/** The plan's refusal words the owner doors can meet (the request record's store, `RequestMovePlanRefusal`), as one decider
 *  reads them: a stale revision is `bad-transition` with the detail `stale-revision` (RD8, slug
 *  `owner-stale-revision-is-bad-transition`); a row the plan cannot find is `request-not-yours`, the one rule for a request
 *  that is not the caller's (RD3); a plan asked outside its transaction or with a field the door built wrong is a programming
 *  error (`bug`), answered 500; every other word is the move's own `bad-transition` with that word as its detail. */
export type OwnerMoveAnswer =
  | { kind: 'refuse'; word: 'bad-transition'; detail: string }
  | { kind: 'refuse'; word: 'request-not-yours' }
  | { kind: 'bug'; why: string };
export function ownerMoveAnswer(why: string): OwnerMoveAnswer {
  if (why === 'not-found') return { kind: 'refuse', word: 'request-not-yours' };
  if (why === 'not-in-transaction' || why === 'bad-field') return { kind: 'bug', why };
  return { kind: 'refuse', word: 'bad-transition', detail: why };
}

/** The body with each text the owner doors store masked (RD5, fix round 1 F20): the ack's outcome and a counter's why, and a
 *  decline's or a failure's note. Only a string is masked; anything else is left for the body decider to refuse. The masker is
 *  handed in, so this stays pure; the door runs it before the decider, which then measures the masked text. */
export function maskAnswerBody(raw: unknown, mask: (text: string) => string): unknown {
  if (!isObj(raw)) return raw;
  const out: Obj = { ...raw };
  for (const k of ['outcome', 'note'] as const) if (typeof out[k] === 'string') out[k] = mask(out[k] as string);
  const dt = out.doneTest;
  if (isObj(dt) && isObj(dt.counter) && typeof dt.counter.why === 'string') {
    out.doneTest = { ...dt, counter: { ...dt.counter, why: mask(dt.counter.why) } };
  }
  return out;
}

/** The read-back's ask of the decision model (RD12), keyed by the catalogue's field names: `request` refs the request's cited
 *  message ids and carries its current done test as a fact; `readback` refs the request and the revision it answers, and quotes
 *  the outcome and, on a counter, its why and its proposal. Ids and stored text only: the door read them and masked the body. */
export function readbackAsk(a: { id: number; revision: number; doneTest: string | null; cited: readonly number[]; body: AckBody }):
  { fields: Record<string, string | readonly string[]>; refs: Record<string, string | readonly string[]> } {
  const quoted = a.body.answer.kind === 'counter'
    ? [a.body.outcome, a.body.answer.why, JSON.stringify(a.body.answer.proposed)] : [a.body.outcome];
  const cited = a.cited.map(String);
  const fields: Record<string, string | readonly string[]> = { request: cited, readback: quoted };
  if (a.doneTest !== null) fields.doneTest = a.doneTest;
  return { fields, refs: { request: cited, readback: `request:${a.id}@${a.revision}` } };
}

/** The words this file quotes as literals, for the coordination directory's kebab-token census: the body words, the details,
 *  the decline reasons (L0's), the counter verdicts, the cycle answer kinds, the dependency kinds and the owner move answers. */
const VERDICT_WORD_MAP = {
  stay: true, 'needs-you': true, none: true, cycle: true, 'bad-request': true, 'too-large': true, count: true, unreadable: true,
  request: true, programme: true, refuse: true, bug: true, 'bad-transition': true, 'request-not-yours': true, 'not-found': true,
  'not-in-transaction': true, 'bad-field': true, accept: true, counter: true,
  // The doors' refusal words they quote (`requestRoutes.ts`): a dependency that names no row, and the cycle it would close.
  'reference-unknown': true, 'dependency-cycle': true,
} as const;
export const isRequestAnswerKebab = (word: string): boolean =>
  Object.hasOwn(VERDICT_WORD_MAP, word) || (REQUEST_ANSWER_DETAILS as readonly string[]).includes(word)
  || (DECLINE_REASONS as readonly string[]).includes(word);
