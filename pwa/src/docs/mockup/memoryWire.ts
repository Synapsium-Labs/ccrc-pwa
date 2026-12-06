// The memory port's wire decider (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2 "Rate" and
// "One write request", §6.3 the batch and its answers, §7.2 the crossing table; plan
// `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.1). Ring L1: every decision the memory port makes is
// a pure function here, and nothing here reads a clock, draws a random number, touches a page, a network, a timer or a port.
// The worker (M2a.2, ring L4) feeds each function what it measured (a message, the time it arrived, the status and body of
// an answer, sixteen random bytes) and acts on what the function answers; it decides nothing itself.
//
// What lives here, one home each:
//   * the message grammar the frame may speak (`parseFrameMessage`), and what the console answers a save by itself, key by
//     key, before anything is batched (`saveVerdict`);
//   * the rate verdict over a sliding span (`rateVerdict`), the count of dropped messages that closes a port (`dropVerdict`)
//     and whether a refusal word is new this mount (`firstNote`);
//   * the coalescing of saves into one pending change a key (`coalesce`), the cut of a pending set into batches that each
//     fit the body limit and the change cap (`cutAtBodyLimit`, `changesOf`), and the one batch a tick sends (`tickStep`);
//   * what an answer means: how its status and word sort (`sortAnswer`), which save each row settles (`answersByN`), what the
//     console now knows of each key's revision (`seenAfter`) and how long a retry waits (`retryDelay`);
//   * a batch id from sixteen bytes the caller drew (`batchIdOf`).
// Every number is read from `shared/pageMemory.ts` and the key and value rules are that file's own functions, so no second
// copy of a bound or a rule stands here; a count and a word of the vocabulary are read with the PWA's one wire-guard kit
// (`lib/wire.ts`). `isPlainObject` stays its own: a frame's message must have a prototype of `Object.prototype` or none,
// which the kit's `isRecord` does not ask, and that is the stricter check an untrusted message needs. The shapes the worker and the console share (`PageMemoryTarget`, `MemoryOpening`)
// are declared here, beside the wire they travel with.
import {
  PAGE_MEMORY_BATCH_ID_RE, PAGE_MEMORY_DROP_LIMIT, PAGE_MEMORY_MAX_BODY_BYTES, PAGE_MEMORY_MAX_CHANGES,
  PAGE_MEMORY_MAX_MESSAGE_UNITS, PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_RATE_MAX, PAGE_MEMORY_RATE_WINDOW_MS,
  PAGE_MEMORY_RETRY_CEILING_MS, PAGE_MEMORY_RETRY_FIRST_MS, PAGE_MEMORY_WHY, admitPageMemoryKey, admitPageMemoryValue,
  pageMemoryUtf8Bytes,
  type PageMemoryAnswer, type PageMemoryChange, type PageMemoryPlace, type PageMemoryResult, type PageMemorySeed,
  type PageMemoryWhy,
} from '../../../../shared/pageMemory';
// The PWA's one wire-guard kit (ARCH-30): a pure leaf that imports nothing, so this L1 file takes it.
import { isCount, isOneOf } from '../../lib/wire';

// ===== What an opening keeps, and where (design §4.1, §5.2 to §5.4, §7.2) =====

/** Which page an opening's memory belongs to: chosen by the view from its route and reads, never by a message. */
export type PageMemoryTarget =
  | { readonly kind: 'project'; readonly project: string; readonly view: string; readonly section: string; readonly path: string }
  | { readonly kind: 'folder'; readonly label: string; readonly section: string; readonly path: string };

/** What a scripted opening gets (design §4.1, §5.2, §5.3, §5.4). Every scripted opening gets one, so every one has the helper.
 *  `keep`: a seed and a port. `read-only`: an earlier version, a seed and no port; the helper answers each save
 *  `not-kept-here`, and nothing can write. `none`: no seed and no port; read answers undefined, save `no-memory-here`. */
export type MemoryOpening =
  | { readonly mode: 'keep'; readonly target: PageMemoryTarget; readonly place: PageMemoryPlace; readonly seed: PageMemorySeed }
  | { readonly mode: 'read-only'; readonly seed: PageMemorySeed }
  | { readonly mode: 'none' };

/** The one arm of an opening that holds a port. */
export type KeepOpening = Extract<MemoryOpening, { readonly mode: 'keep' }>;

// ===== The message grammar (design §7.2, "A message that fails") =====

/** The wire's one version: every message either way carries `v: 1`. */
export const MEMORY_WIRE_VERSION = 1;

/** A message the frame sent, once parsed. */
export type FrameOp =
  | { readonly t: 'ready'; readonly nonce: string }
  | { readonly t: 'save'; readonly n: number; readonly key: string; readonly value: string | undefined };

/** The `save` arm of a frame message. */
export type SaveOp = Extract<FrameOp, { readonly t: 'save' }>;

/** What the console posts to the frame on the port. */
export type ConsoleOp =
  | { readonly t: 'saved'; readonly v: 1; readonly n: number; readonly revision: number }
  | { readonly t: 'refused'; readonly v: 1; readonly n: number; readonly why: PageMemoryWhy };

/** The arrival times the rate verdict has admitted inside the rate span, oldest first. */
export interface RateWindow { readonly arrivals: readonly number[] }

/** One key's pending change: its latest value (undefined for a removal) and the number of every save it stands for, so each
 *  gets the key's verdict when the answer comes. */
export interface PendingSave { readonly key: string; readonly value: string | undefined; readonly ns: readonly number[] }

/** A save number is a whole number below this: the helper counts from zero and a page never saves this many in a mount. */
const SAVE_NUMBER_LIMIT = 2 ** 31;

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Is `data` a plain object: a prototype of `Object.prototype` or none? An array, a primitive, a null and a class instance
 *  are not. */
function isPlainObject(data: unknown): data is Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return false;
  const proto = Object.getPrototypeOf(data) as unknown;
  return proto === Object.prototype || proto === null;
}

/** Parse one message the frame sent on the port. Answers null for every message the console drops (and counts as one drop):
 *  a message that carried ports, one that is not a plain object, one with an own `__proto__`, one whose string fields add up
 *  past `PAGE_MEMORY_MAX_MESSAGE_UNITS` (measured first, before any other field is read), a wrong version, an unknown op, a
 *  `ready` whose nonce is wrong or that is not the first, a `save` before `ready`, and any op whose own keys are not exactly
 *  its grammar's. Every field is read as an own property, never through the prototype chain. A key the key rule refuses and a
 *  value the value rule refuses are NOT drops: the parse passes them and `saveVerdict` answers them. */
export function parseFrameMessage(data: unknown, nonce: string, ready: boolean, ports: number): FrameOp | null {
  if (ports > 0) return null;
  if (!isPlainObject(data)) return null;
  if (has(data, '__proto__')) return null;
  const keys = Object.keys(data);
  let units = 0;
  for (const k of keys) {
    const v = data[k];
    if (typeof v === 'string') units += v.length;
  }
  if (units > PAGE_MEMORY_MAX_MESSAGE_UNITS) return null;
  if (data.v !== MEMORY_WIRE_VERSION) return null;
  if (data.t === 'ready') {
    if (keys.length !== 3 || !has(data, 'nonce')) return null;
    const given = data.nonce;
    if (typeof given !== 'string' || !PAGE_MEMORY_BATCH_ID_RE.test(given) || given !== nonce) return null;
    if (ready) return null;
    return { t: 'ready', nonce: given };
  }
  if (data.t === 'save') {
    if (!ready) return null;
    const hasValue = has(data, 'value');
    if (keys.length !== (hasValue ? 5 : 4)) return null;
    if (!has(data, 'n') || !has(data, 'key')) return null;
    const n = data.n;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n >= SAVE_NUMBER_LIMIT) return null;
    const key = data.key;
    if (typeof key !== 'string') return null;
    if (!hasValue) return { t: 'save', n, key, value: undefined };
    const value = data.value;
    if (typeof value !== 'string') return null;
    return { t: 'save', n, key, value };
  }
  return null;
}

/** What the console answers a save by itself: it is a change to batch, or a word the frame is told at once. A removal (no
 *  value) is admitted when its key is. A key the key rule refuses, or a value that is not JSON or is nested too deep, is
 *  `not-accepted`: the server refuses a batch holding one whole, `bad-batch`, the same way on every retry (design §4.2's
 *  `not-accepted` row, D-9435), so the console answers it key by key here and never batches it. The helper in the frame keeps
 *  no key rule of its own: the page's own mistakes come back to it as this word. A value past the value limit is
 *  `value-too-large`, counted without a byte count because UTF-16 units never exceed UTF-8 bytes. The change carries the
 *  canonical JSON text the value rule wrote, so the console sends what the server measures. */
export function saveVerdict(op: SaveOp):
  | { readonly ok: true; readonly change: { readonly key: string; readonly value: string | undefined } }
  | { readonly ok: false; readonly why: PageMemoryWhy } {
  if (!admitPageMemoryKey(op.key)) return { ok: false, why: 'not-accepted' };
  if (op.value === undefined) return { ok: true, change: { key: op.key, value: undefined } };
  if (op.value.length > PAGE_MEMORY_MAX_VALUE_BYTES) return { ok: false, why: 'value-too-large' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(op.value);
  } catch {
    return { ok: false, why: 'not-accepted' };
  }
  const verdict = admitPageMemoryValue(parsed);
  if (verdict.ok) return { ok: true, change: { key: op.key, value: verdict.json } };
  return { ok: false, why: verdict.why === 'value-too-large' ? 'value-too-large' : 'not-accepted' };
}

// ===== Rate, drops and notes (design §4.2 "Rate", §7.2) =====

/** The rate verdict over a sliding span (design §4.2, "Rate"): keep the arrivals later than `now` less the span, and admit
 *  `now` when fewer than `PAGE_MEMORY_RATE_MAX` are kept. A refused message does not grow the span, so it stays bounded by
 *  the cap. Answers a new object and never changes its input. */
export function rateVerdict(rate: RateWindow, now: number): { readonly window: RateWindow; readonly verdict: 'ok' | 'too-fast' } {
  const from = now - PAGE_MEMORY_RATE_WINDOW_MS;
  // The arrivals are oldest first, so those inside the span are a suffix.
  let first = 0;
  while (first < rate.arrivals.length && !(rate.arrivals[first]! > from)) first += 1;
  const kept = rate.arrivals.slice(first);
  if (kept.length >= PAGE_MEMORY_RATE_MAX) return { window: { arrivals: kept }, verdict: 'too-fast' };
  return { window: { arrivals: [...kept, now] }, verdict: 'ok' };
}

/** After `PAGE_MEMORY_DROP_LIMIT` dropped messages in one mount the port closes (design §7.2; threat T10). */
export function dropVerdict(count: number): 'keep' | 'close' {
  return count >= PAGE_MEMORY_DROP_LIMIT ? 'close' : 'keep';
}

/** Is `why` a refusal word the worker has not yet told the main thread of this mount? The worker answers each refusal it
 *  decides itself, and tells the main thread of each word once, so a flood of refusals never floods the main thread. It
 *  decides here and the caller adds the word to its set. */
export function firstNote(noted: ReadonlySet<PageMemoryWhy>, why: PageMemoryWhy): boolean {
  return !noted.has(why);
}

// ===== Coalescing and the cut (design §4.2 "One write request", §6.3) =====

/** Add one save to the pending set: a key already pending keeps its place (the order of each key's first save) and takes the
 *  new value, with `n` appended to the numbers it stands for; a new key goes last. Answers a new map, the input untouched. */
export function coalesce(
  pending: ReadonlyMap<string, PendingSave>,
  save: { readonly n: number; readonly key: string; readonly value: string | undefined },
): Map<string, PendingSave> {
  const next = new Map(pending);
  const earlier = pending.get(save.key);
  next.set(save.key, { key: save.key, value: save.value, ns: earlier === undefined ? [save.n] : [...earlier.ns, save.n] });
  return next;
}

/** The changes of one part, as the batch carries them: `key`, then `value` when the save sets one (a removal has no `value`
 *  property at all), then `seenRev`, the revision the console last saw for the key (0 for a key it has not seen). */
export function changesOf(part: readonly PendingSave[], seen: ReadonlyMap<string, number>): PageMemoryChange[] {
  return part.map((p): PageMemoryChange => {
    const seenRev = seen.get(p.key) ?? 0;
    return p.value === undefined ? { key: p.key, seenRev } : { key: p.key, value: p.value, seenRev };
  });
}

/** Any 32-character id: the cut measures a body with one, and the real id has the same length. */
const MEASURE_ID = '0'.repeat(32);

/** Cut a pending set into batches that each fit one write request (design §4.2, "One write request"). Removals go first, then
 *  sets, each group in the set's order; a part closes before the next change would take its body past
 *  `PAGE_MEMORY_MAX_BODY_BYTES`, or would make it hold more than `PAGE_MEMORY_MAX_CHANGES` changes. A body's size is the
 *  UTF-8 byte count of `JSON.stringify({id, epoch, place, changes})`, measured as the envelope's bytes plus each change's own
 *  JSON bytes plus one comma between changes, so it equals what the server measures. A change that would not fit even alone
 *  still goes alone in a part (it cannot happen for a change `saveVerdict` passed: the largest one, an 800-byte key and a
 *  value of 65 536 bytes of quote marks, is about 132 000 bytes). An empty set answers no part. */
export function cutAtBodyLimit(
  set: readonly PendingSave[],
  seen: ReadonlyMap<string, number>,
  frame: { readonly epoch: number; readonly place: PageMemoryPlace },
): readonly (readonly PendingSave[])[] {
  if (set.length === 0) return [];
  const ordered = [...set.filter((p) => p.value === undefined), ...set.filter((p) => p.value !== undefined)];
  const envelope = pageMemoryUtf8Bytes(JSON.stringify({ id: MEASURE_ID, epoch: frame.epoch, place: frame.place, changes: [] }));
  const parts: PendingSave[][] = [];
  let part: PendingSave[] = [];
  let size = envelope;
  for (const save of ordered) {
    const own = pageMemoryUtf8Bytes(JSON.stringify(changesOf([save], seen)[0]));
    // The first change of a part adds its own bytes; each later one adds a comma too.
    const added = part.length === 0 ? own : own + 1;
    if (part.length > 0 && (size + added > PAGE_MEMORY_MAX_BODY_BYTES || part.length >= PAGE_MEMORY_MAX_CHANGES)) {
      parts.push(part);
      part = [];
      size = envelope;
    }
    size += part.length === 0 ? own : own + 1;
    part.push(save);
  }
  parts.push(part);
  return parts;
}

// ===== Answers (design §6.3, §4.2 "What the page is told at a limit") =====

/** Why a batch is tried again: the console shows these, and the owner waits `retryDelay` between tries. */
export type RetryReason = 'no-answer' | 'expired' | 'folder-dark' | 'folder-unchecked' | 'server-error';

/** What an answer's status and body say to do: take it as a verdict, give up on the batch as `not-accepted` (the same on
 *  every retry), or try the same batch again. */
export type AnswerSort =
  | { readonly kind: 'verdict'; readonly answer: PageMemoryAnswer }
  | { readonly kind: 'not-accepted' }
  | { readonly kind: 'retry'; readonly reason: RetryReason };

const isWhy = (v: unknown): v is PageMemoryWhy => isOneOf(PAGE_MEMORY_WHY, v);

/** The word an answer's body carries: its `error` when that is a string, else its `failure`, else none. A body that is not a
 *  plain object, or whose property cannot be read, has none. */
function wordOf(body: unknown): string | null {
  try {
    if (!isPlainObject(body)) return null;
    if (typeof body.error === 'string') return body.error;
    if (typeof body.failure === 'string') return body.failure;
  } catch {
    return null;
  }
  return null;
}

/** One row of an answer, by the three shapes the server writes, or null for anything else. */
function resultOf(row: unknown): PageMemoryResult | null {
  if (!isPlainObject(row)) return null;
  if (row.ok === true) return typeof row.key === 'string' && isCount(row.rev) ? { key: row.key, ok: true, rev: row.rev } : null;
  if (row.ok !== false || !isWhy(row.why)) return null;
  if (has(row, 'key')) return typeof row.key === 'string' ? { key: row.key, ok: false, why: row.why } : null;
  return row.why === 'looks-secret' ? { ok: false, why: 'looks-secret' } : null;
}

/** A body that reads as a `PageMemoryAnswer`, or null. */
function answerOf(body: unknown): PageMemoryAnswer | null {
  try {
    if (!isPlainObject(body) || body.ok !== true || !isCount(body.revision) || !isCount(body.prev) || !Array.isArray(body.results)) return null;
    const results: PageMemoryResult[] = [];
    for (const row of body.results as readonly unknown[]) {
      const r = resultOf(row);
      if (r === null) return null;
      results.push(r);
    }
    return { ok: true, revision: body.revision, prev: body.prev, results };
  } catch {
    return null;
  }
}

/** Sort one write's answer, by its word first and its status second (design §6.3). `bad-batch`, the docs plugin's `bad-query`
 *  and `foreign-request` are `not-accepted`: each would be the same on every retry. `unauthenticated` is `expired`,
 *  `auth-off` is `folder-dark` and `folder-unmeasured` is `folder-unchecked`. Then by status: no answer (null), 401, and a 5xx
 *  retry; a 2xx whose body reads as an answer is a `verdict`, and one whose body does not (a cut-off body) is retried with the
 *  same id, which the server answers from its kept answers; any other status is `not-accepted`. Never throws. */
export function sortAnswer(status: number | null, body: unknown): AnswerSort {
  const word = wordOf(body);
  if (word === 'bad-batch' || word === 'bad-query' || word === 'foreign-request') return { kind: 'not-accepted' };
  if (word === 'unauthenticated') return { kind: 'retry', reason: 'expired' };
  if (word === 'auth-off') return { kind: 'retry', reason: 'folder-dark' };
  if (word === 'folder-unmeasured') return { kind: 'retry', reason: 'folder-unchecked' };
  if (status === null) return { kind: 'retry', reason: 'no-answer' };
  if (status === 401) return { kind: 'retry', reason: 'expired' };
  if (status >= 500) return { kind: 'retry', reason: 'server-error' };
  if (status >= 200 && status <= 299) {
    const answer = answerOf(body);
    return answer === null ? { kind: 'retry', reason: 'no-answer' } : { kind: 'verdict', answer };
  }
  return { kind: 'not-accepted' };
}

/** What one save is told. */
export type SaveAnswer = { readonly ok: true; readonly revision: number } | { readonly ok: false; readonly why: PageMemoryWhy };

/** The answer for each save number of a part. The rows are matched to the part's changes BY ORDER, never by key (a key refused
 *  as secret-looking comes back with no key at all): row `i` belongs to `part[i]`, and every number it stands for gets it, so a
 *  superseded earlier save of a key is answered as its key was. A results array of another length than the part is
 *  `mismatch`, and the caller does not settle anything from it. */
export function answersByN(part: readonly PendingSave[], answer: PageMemoryAnswer): ReadonlyMap<number, SaveAnswer> | 'mismatch' {
  if (answer.results.length !== part.length) return 'mismatch';
  const byN = new Map<number, SaveAnswer>();
  part.forEach((save, i) => {
    const row = answer.results[i]!;
    const told: SaveAnswer = row.ok ? { ok: true, revision: row.rev } : { ok: false, why: row.why };
    for (const n of save.ns) byN.set(n, told);
  });
  return byN;
}

/** The revision the console has seen of each key after an answer: a landed set takes its row's revision, a landed removal 0
 *  (the key is now absent), and a refused key keeps its old value. A results array of another length leaves it unchanged.
 *  Answers a new map. */
export function seenAfter(seen: ReadonlyMap<string, number>, part: readonly PendingSave[], answer: PageMemoryAnswer): Map<string, number> {
  const next = new Map(seen);
  if (answer.results.length !== part.length) return next;
  part.forEach((save, i) => {
    const row = answer.results[i]!;
    if (row.ok) next.set(save.key, save.value === undefined ? 0 : row.rev);
  });
  return next;
}

/** How long to wait before trying a batch again: the first wait doubled for each earlier try, at most the ceiling (design
 *  §6.3). `attempt` counts from zero. */
export function retryDelay(attempt: number): number {
  return Math.min(PAGE_MEMORY_RETRY_FIRST_MS * 2 ** attempt, PAGE_MEMORY_RETRY_CEILING_MS);
}

/** A batch id from the bytes the caller drew: every byte as two lower-case hex digits, so sixteen bytes give 32 characters. */
export function batchIdOf(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ===== One tick, one batch (design §4.2 "Rate", §6.3) =====

/** What the port owner does on a tick: wait, or send one part. */
export type TickStep =
  | { readonly kind: 'wait' }
  | {
    readonly kind: 'send';
    readonly part: readonly PendingSave[];
    readonly parts: readonly (readonly PendingSave[])[];
    readonly pending: ReadonlyMap<string, PendingSave>;
  };

/** What one flush tick does (design §4.2: each part after the first waits for the next tick as well as for the answer to the
 *  part before it; §6.3: one batch in flight per opening). While a batch is in flight, wait. Otherwise send the next queued
 *  part, and when none is queued cut the pending set and send the first of its parts, queueing the rest. With nothing to
 *  send, wait. */
export function tickStep(s: {
  readonly inFlight: boolean;
  readonly parts: readonly (readonly PendingSave[])[];
  readonly pending: ReadonlyMap<string, PendingSave>;
  readonly seen: ReadonlyMap<string, number>;
  readonly frame: { readonly epoch: number; readonly place: PageMemoryPlace };
}): TickStep {
  if (s.inFlight) return { kind: 'wait' };
  if (s.parts.length > 0) return { kind: 'send', part: s.parts[0]!, parts: s.parts.slice(1), pending: s.pending };
  if (s.pending.size === 0) return { kind: 'wait' };
  const [first, ...rest] = cutAtBodyLimit([...s.pending.values()], s.seen, s.frame);
  return { kind: 'send', part: first!, parts: rest, pending: new Map() };
}
