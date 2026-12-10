// L1 policy, context Coordination (C5): page memory's decisions (design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §5.3, §6.1, §6.3; plan M1.3). No I/O and no clock.
//
// One home for each decision of a write:
//   * `batchIdOk`, `parseBatch`  the shape of a batch, before any read: the id, the epoch, the place, at most
//                                `PAGE_MEMORY_MAX_CHANGES` changes, each key by the key rule, each value as JSON within the
//                                value rule's shape. A failure is `bad-batch` and its `detail` is a fixed phrase that names the
//                                field and never a key, a value or any body text;
//   * `placeVerdict`             §5.3's server half: whether the place the page was served from fits its view and its row;
//   * `verdictOfBatch`           §6.3's seven steps in order (epoch, retried, place, seen, removals, values, record), key by
//                                key, with the answer AND what the row records: `landed`, the `anchor` or `defaultRef` to
//                                set, and the whole new `recentBatches` list. The store (L3) applies the verdict as given and
//                                never decides, and never rebuilds an answer;
//   * `readRecentBatches`        what a row's stored `recentBatches` text means: the kept answers, in the shape this file
//                                writes or the shape the first build wrote, or nothing readable;
//   * `parsePageQuery`, `parseClearBody`, `projectPageKey`, `clearFormOf`, `folderPageKey`, `folderWriteStep`,
//     `asksFolders`, `listAnswer`
//                                the doors' decisions (plan M1.4): the query and the clear body before any read, the page key
//                                and the clear a project means, where a folder label stands in the folder list and what a
//                                folder door does about it, and what the list shows and marks. Every refusal phrase is fixed
//                                and quotes nothing of the request.
// A key the masker would alter (`looksSecret(key)`) is answered with the keyless row at every step and is never applied, so
// no text of it reaches an answer or a stored `recentBatches`. Every limit is read from `shared/pageMemory.ts`, once.
import { createHash } from 'node:crypto';
import {
  DOCS_FOLDER_LABEL_RE, isDocsBareRef, isDocsCommit, isDocsProject, isDocsQualifiedRef, isDocsRelPath, isDocsSection,
  type DocsFolderListRow,
} from '../../../shared/docs.js';
import {
  DEFAULT_VIEW, FOLDER_VIEW, PAGE_MEMORY_BATCH_ID_RE, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES,
  PAGE_MEMORY_MAX_PAGES, PAGE_MEMORY_RECENT_BATCHES, PAGE_MEMORY_WHY, admitPageMemoryKey, admitPageMemoryValue, branchView, folderScope, pageMemoryUtf8Bytes,
  type PageMemoryAnswer, type PageMemoryBatch, type PageMemoryChange, type PageMemoryClear, type PageMemoryList, type PageMemoryListRow,
  type PageMemoryPlace, type PageMemoryResult, type PageMemoryWhy,
} from '../../../shared/pageMemory.js';

// ===== The kept answers (design §6.1, the `recentBatches` column; §6.3 step 2, amended 2026-12-05; D-9433) =====

/** One remembered batch on a page's row: what is needed to answer a retry of it the same, removals included, and to tell a
 *  retry from another body sent under the same id. It keeps no key text: `codes` holds one letter per change, in the batch's
 *  order (`KEPT_CODE`), and a retry's answer is rebuilt from it with the retry's own keys, which are the first send's keys
 *  because the digest matched. `digest` is the first 16 hex characters of the SHA-256 of the batch's place and changes
 *  (`batchDigest`), so a reused id is told apart except with chance 2^-64; it is null on an answer the first build kept, which
 *  kept no digest, and such a retry is told by its number of changes. `revision` and `prev` are the answer's. */
export interface PageMemoryRecentBatch {
  readonly id: string;
  readonly digest: string | null;
  readonly revision: number;
  readonly prev: number;
  readonly codes: string;
}

/** The letter a kept answer holds for each result: a removal answered ok (rev 0), a set that landed (rev = the answer's
 *  revision), the keyless row, and one letter per `why`. A record over `PageMemoryWhy`, so a new word does not compile until
 *  it has a letter; `page-memory-batch.test.ts` pins that the letters are distinct. Never reorder or reuse a letter: a kept
 *  answer outlives a deploy. */
const KEPT_REMOVED = 'r';
const KEPT_SET = 's';
const KEPT_KEYLESS = 'k';
const KEPT_WHY: Readonly<Record<PageMemoryWhy, string>> = {
  'value-too-large': 'v', 'page-full': 'p', 'project-full': 'j', 'box-full': 'b', 'too-fast': 't', 'looks-secret': 'l',
  'changed-elsewhere': 'c', 'cleared-elsewhere': 'e', 'not-kept-here': 'n', 'no-memory-here': 'h', 'not-accepted': 'a',
};
/** Every letter a kept answer may hold, for the tests' distinctness pin and the reader. */
export const KEPT_CODE_LETTERS: readonly string[] = [KEPT_REMOVED, KEPT_SET, KEPT_KEYLESS, ...PAGE_MEMORY_WHY.map((w) => KEPT_WHY[w])];
const WHY_OF_LETTER: ReadonlyMap<string, PageMemoryWhy> = new Map(PAGE_MEMORY_WHY.map((w) => [KEPT_WHY[w], w]));
/** The digest's length in hex characters (64 bits). */
const KEPT_DIGEST_HEX = 16;
const KEPT_DIGEST_RE = /^[0-9a-f]{16}$/;

/** One kept answer, built in one place so the bound below measures the very shape `recorded` writes. */
const keptRow = (id: string, digest: string | null, revision: number, prev: number, codes: string): PageMemoryRecentBatch =>
  ({ id, digest, revision, prev, codes });

/** The most UTF-8 bytes one kept answer's JSON text can take: a 32-character id, a digest, the largest revision and prev a
 *  row can hold, and one ASCII letter per change of the largest batch. Derived from the shape and the bounds, never typed. */
export const PAGE_MEMORY_KEPT_BATCH_MAX_BYTES =
  JSON.stringify(keptRow('0'.repeat(32), '0'.repeat(KEPT_DIGEST_HEX), Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, '')).length
  + PAGE_MEMORY_MAX_CHANGES;
/** The most UTF-8 bytes a row's whole `recentBatches` column can take once this build has written it: the brackets, the
 *  newest `PAGE_MEMORY_RECENT_BATCHES` kept answers at their largest, and the commas between them (design §4.2, amended
 *  2026-12-05; D-9433). About 17 KB, so a read or a write parses and rewrites at most that. */
export const PAGE_MEMORY_MAX_KEPT_BYTES = 2 + PAGE_MEMORY_RECENT_BATCHES * PAGE_MEMORY_KEPT_BATCH_MAX_BYTES + (PAGE_MEMORY_RECENT_BATCHES - 1);

/** A batch's digest: its place and its changes, as one canonical text, hashed. The id is left out (it is what is compared
 *  against), and the epoch is too: a clear empties the kept answers, and a batch refused for its epoch is not kept (step 1,
 *  review 5105's F2; D-9457), so every kept answer this build writes is of the row's own epoch. A row written before that
 *  fix can still hold the kept answer of a batch refused for its epoch, until eight newer batches push it out or a clear
 *  empties the list: the same id and changes sent again at the row's epoch then match it at step 2 and are answered as it
 *  was, every key refused `cleared-elsewhere` (a key that looks secret keyless), rather than decided afresh (plan wave
 *  M2b's carried finding 5). */
export function batchDigest(batch: PageMemoryBatch): string {
  const p = batch.place;
  const place = p.kind === 'default' ? [p.kind, p.servedRef, p.servedVia] : p.kind === 'branch' ? [p.kind, p.servedAt ?? null] : [p.kind];
  const changes = batch.changes.map((c) => [c.key, c.value ?? null, c.seenRev]);
  return createHash('sha256').update(JSON.stringify([place, changes])).digest('hex').slice(0, KEPT_DIGEST_HEX);
}

/** The letter for one result of an answer this file built. */
function codeOf(r: PageMemoryResult): string {
  if (!('key' in r)) return KEPT_KEYLESS;
  if (r.ok) return r.rev === 0 ? KEPT_REMOVED : KEPT_SET;
  return KEPT_WHY[r.why];
}

/** The letter for one result of an answer the first build kept, read from JSON: null when it is no result that build wrote. */
function codeOfStored(r: unknown): string | null {
  if (!isRecord(r)) return null;
  if (!('key' in r)) return r.ok === false && r.why === 'looks-secret' ? KEPT_KEYLESS : null;
  if (typeof r.key !== 'string') return null;
  if (r.ok === true) return isCount(r.rev) ? (r.rev === 0 ? KEPT_REMOVED : KEPT_SET) : null;
  return r.ok === false && typeof r.why === 'string' && (PAGE_MEMORY_WHY as readonly string[]).includes(r.why) ? KEPT_WHY[r.why as PageMemoryWhy] : null;
}

/** What `keptOf` answers for a first-build kept answer that no retry can reach: it is left out of the list (review 5105's F1). */
const UNREACHABLE = 'unreachable';

/** One stored kept answer: this build's shape, or the first build's `{id, answer}` (whose keys are dropped here, so the next
 *  write of the row stores this shape), or `UNREACHABLE` for a first-build answer of more results than a batch may hold, or
 *  null for anything else. The first build had no batch cap; read as letters, such an answer would be written back over the
 *  column's bound and the row would no longer read. A retry of it has more changes than `parseBatch` admits, so it never
 *  reaches step 2, and leaving it out changes no answer (D-9456). */
function keptOf(e: unknown): PageMemoryRecentBatch | typeof UNREACHABLE | null {
  if (!isRecord(e) || !batchIdOk(e.id)) return null;
  const id = e.id as string;
  if ('codes' in e) {
    if (!hasKeys(e, ['id', 'digest', 'revision', 'prev', 'codes'])) return null;
    if (!(e.digest === null || (typeof e.digest === 'string' && KEPT_DIGEST_RE.test(e.digest)))) return null;
    if (!isCount(e.revision) || !isCount(e.prev) || typeof e.codes !== 'string' || e.codes.length > PAGE_MEMORY_MAX_CHANGES) return null;
    for (const c of e.codes) if (!KEPT_CODE_LETTERS.includes(c)) return null;
    return keptRow(id, e.digest as string | null, e.revision, e.prev, e.codes);
  }
  if (!hasKeys(e, ['id', 'answer']) || !isRecord(e.answer)) return null;
  const a = e.answer;
  if (!isCount(a.revision) || !isCount(a.prev) || !Array.isArray(a.results)) return null;
  if (a.results.length > PAGE_MEMORY_MAX_CHANGES) return UNREACHABLE;
  const codes: string[] = [];
  for (const r of a.results as readonly unknown[]) {
    const c = codeOfStored(r);
    if (c === null) return null;
    codes.push(c);
  }
  return keptRow(id, null, a.revision, a.prev, codes.join(''));
}

/** What a row's stored `recentBatches`, parsed from its JSON text, means: the kept answers, less any first-build answer no
 *  retry can reach, or null when any part of it is not a kept answer of either shape. The store throws on null: an unreadable
 *  list read as "nothing remembered" would let a retried batch be applied twice (design §6.3 step 2). */
export function readRecentBatches(parsed: unknown): PageMemoryRecentBatch[] | null {
  if (!Array.isArray(parsed)) return null;
  const out: PageMemoryRecentBatch[] = [];
  for (const e of parsed as readonly unknown[]) {
    const k = keptOf(e);
    if (k === null) return null;
    if (k !== UNREACHABLE) out.push(k);
  }
  return out;
}

/** A retry's answer, rebuilt from its kept answer in the retry's order, with the retry's keys (design §6.3 step 2). */
function answerOfKept(kept: PageMemoryRecentBatch, batch: PageMemoryBatch): PageMemoryAnswer {
  const results = [...kept.codes].map((c, i): PageMemoryResult => {
    const key = batch.changes[i]!.key;
    if (c === KEPT_KEYLESS) return KEYLESS;
    if (c === KEPT_REMOVED) return { key, ok: true, rev: 0 };
    if (c === KEPT_SET) return { key, ok: true, rev: kept.revision };
    return { key, ok: false, why: WHY_OF_LETTER.get(c)! };
  });
  return { ok: true, revision: kept.revision, prev: kept.prev, results };
}

/** The `bad-batch` detail for an id sent before with another body: the client's fault, a fixed phrase (design §6.3 step 2,
 *  amended 2026-12-05). */
export const REUSED_ID_DETAIL = 'the id was sent before with another batch';

/** A page's row as the store reads it (design §6.1). Declared here, in L1, because the batch verdict reads it and L1 imports
 *  no adapter; the store (L3) imports it from here. `anchor` and `defaultRef` are null when empty. The plan's sketch also
 *  listed a `servedAt`; design §6.1 has no such column (a branch write's `servedAt` becomes the `anchor`), so it is not here. */
export interface PageRow {
  readonly handle: string;
  readonly revision: number;
  readonly epoch: number;
  readonly anchor: string | null;
  readonly defaultRef: string | null;
  readonly recentBatches: readonly PageMemoryRecentBatch[];
  /** The page's totals: its keys' and values' UTF-8 bytes together, and its number of keys (design §4.2 "One page"). */
  readonly bytes: number;
  readonly keys: number;
  /** When a value last landed, or null when none has since the row was made or cleared. */
  readonly savedAt: number | null;
}

/** One set the verdict lets land: the key, the value's canonical JSON text, and its item bytes (key and text, design §6.1). */
export interface PageMemorySet {
  readonly key: string;
  readonly value: string;
  readonly bytes: number;
}

/** A batch's verdict (design §6.3), which the store applies as given and never re-decides:
 *  - `retried`: a retried batch (step 2), the same body under a kept id; its answer rebuilt from the kept answer in the
 *    batch's order, nothing applied and nothing recorded. (The plan's sketch called it `answered-before`; a one-word kind
 *    keeps it out of the coordination directory's kebab-code census.)
 *  - `reused`: a kept id sent with another body (step 2, amended 2026-12-05): the client's fault, which the door answers
 *    400 `bad-batch` with `detail`; nothing is applied, recorded or logged, and the store is never asked.
 *  - `apply`: the answer (one result per change, in the batch's order), the removals that land, then the sets that land, and
 *    what the row records in the same transaction (step 7): `landed` says whether anything landed (the revision rises by one
 *    and `savedAt` moves only then; a missing row is created only then, at revision 0 and epoch 0, before the batch raises
 *    it); `anchor` and `defaultRef` are the values to record on a row that has none (null: record nothing); and
 *    `recentBatches` is the row's whole new list, this batch's answer appended and only the newest
 *    `PAGE_MEMORY_RECENT_BATCHES` kept; for a batch refused for its epoch (step 1), the row's list as it was, since that
 *    refusal is not recorded (D-9457). The store writes `recentBatches` only on a row that exists after the batch. */
export type BatchVerdict =
  | { readonly kind: 'retried'; readonly answer: PageMemoryAnswer }
  | { readonly kind: 'reused'; readonly detail: string }
  | {
    readonly kind: 'apply';
    readonly answer: PageMemoryAnswer;
    readonly removals: readonly string[];
    readonly sets: readonly PageMemorySet[];
    readonly landed: boolean;
    readonly anchor: string | null;
    readonly defaultRef: string | null;
    readonly recentBatches: readonly PageMemoryRecentBatch[];
  };
/** The verdicts the store applies: every kind but `reused`, which the door refuses before the store is asked. */
export type AppliedVerdict = Exclude<BatchVerdict, { readonly kind: 'reused' }>;

// ===== The shape of a batch (design §6.3; plan M1.3) =====

/** The batch id's one check (design §6.3: "`pageMemoryPolicy.ts` owns the check"): 32 lowercase hex characters. */
export function batchIdOk(id: unknown): boolean {
  return typeof id === 'string' && PAGE_MEMORY_BATCH_ID_RE.test(id);
}

/** What `parseBatch` answers: the batch, or one short fixed phrase naming the field that failed. The phrase is chosen from a
 *  closed list and never carries a key, a value or any text of the body, because a malformed batch's body is the one thing
 *  the answer must not echo (a key refused as secret-looking is kept out of every answer for the same reason). */
export type ParsedBatch = { readonly ok: true; readonly batch: PageMemoryBatch } | { readonly ok: false; readonly detail: string };

const bad = (detail: string): ParsedBatch => ({ ok: false, detail });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Exactly these own keys (a required set and, optionally, one more), no other: a body with an extra field is refused. */
function hasKeys(o: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(o);
  return required.every((k) => keys.includes(k)) && keys.every((k) => required.includes(k) || optional.includes(k));
}
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

/** Read the write's body (design §6.3): exactly `{id, epoch, place, changes}`, each part of its shape, at most
 *  `PAGE_MEMORY_MAX_CHANGES` changes (D-9433), every key admitted by the key rule, no key twice, and every value a string of
 *  JSON the value rule's SHAPE admits. A key the key rule refuses, or a value nested past the bound, refuses the WHOLE batch
 *  `bad-batch`, not that key alone: the frame's helper refuses both before it posts, so a batch carrying one did not come from
 *  it (the plan named only a malformed id here; D-9435). The value's SIZE is not judged here: a value over the limit is a
 *  verdict for its own key (step 6), not a refusal of the batch. Never throws. */
export function parseBatch(body: unknown): ParsedBatch {
  if (!isRecord(body) || !hasKeys(body, ['id', 'epoch', 'place', 'changes'])) return bad('the body is not exactly id, epoch, place and changes');
  if (!batchIdOk(body.id)) return bad('the id is not 32 lowercase hex characters');
  if (!isCount(body.epoch)) return bad('the epoch is not a non-negative whole number');
  const place = parsePlace(body.place);
  if (place === null) return bad('the place is not one of the three forms, or one of its fields is wrong');
  if (!Array.isArray(body.changes) || body.changes.length === 0) return bad('the changes are not a non-empty list');
  if (body.changes.length > PAGE_MEMORY_MAX_CHANGES) return bad('the changes are more than one batch may hold');
  const changes: PageMemoryChange[] = [];
  const seen = new Set<string>();
  for (const c of body.changes as readonly unknown[]) {
    if (!isRecord(c) || !hasKeys(c, ['key', 'seenRev'], ['value'])) return bad('a change is not a key and a seen revision, with a value for a save');
    if (!admitPageMemoryKey(c.key)) return bad('a change has a key the key rule refuses');
    const key = c.key as string;
    if (seen.has(key)) return bad('a key is in the batch twice');
    seen.add(key);
    if (!isCount(c.seenRev)) return bad('a change has a seen revision that is not a non-negative whole number');
    if (!('value' in c)) { changes.push({ key, seenRev: c.seenRev }); continue; }
    if (typeof c.value !== 'string') return bad('a change has a value that is not a string of JSON');
    let parsed: unknown;
    try { parsed = JSON.parse(c.value); } catch { return bad('a change has a value that is not JSON'); }
    const admitted = admitPageMemoryValue(parsed);
    // The value rule's other refusal is a size, which is the key's own verdict at step 6; a shape refusal is the batch's.
    if (!admitted.ok && admitted.why !== 'value-too-large') return bad('a change has a value the value rule refuses');
    changes.push({ key, value: c.value, seenRev: c.seenRev });
  }
  return { ok: true, batch: { id: body.id as string, epoch: body.epoch, place, changes } };
}

/** The place: exactly one arm of `PageMemoryPlace`, no extra field. A `servedRef` must be a qualified ref and a `servedAt` a
 *  commit, wherever the row will use it (design §5.3): a malformed one is a malformed batch, never a place refusal. */
function parsePlace(p: unknown): PageMemoryPlace | null {
  if (!isRecord(p)) return null;
  if (p.kind === 'default') {
    if (!hasKeys(p, ['kind', 'servedRef', 'servedVia'])) return null;
    if (typeof p.servedRef !== 'string' || !isDocsQualifiedRef(p.servedRef) || typeof p.servedVia !== 'string') return null;
    return { kind: 'default', servedRef: p.servedRef, servedVia: p.servedVia };
  }
  if (p.kind === 'branch') {
    if (!hasKeys(p, ['kind'], ['servedAt'])) return null;
    if (!('servedAt' in p)) return { kind: 'branch' };
    return typeof p.servedAt === 'string' && isDocsCommit(p.servedAt) ? { kind: 'branch', servedAt: p.servedAt } : null;
  }
  if (p.kind === 'folder') return hasKeys(p, ['kind']) ? { kind: 'folder' } : null;
  return null;
}

// ===== Where the page was served from (design §5.3, "On the wire") =====

/** The only `via`s that may name the default view's ref: an origin's. A local `main` or `master` (`default:local-main`,
 *  `default:local-master`), and any word not listed, never do (design §5.3: "Only an origin `via` may set it"). */
const ORIGIN_VIAS: readonly string[] = ['default:origin-head', 'default:origin-main', 'default:origin-master'];
const BRANCH_VIEW_PREFIX = branchView('');

/** The server's half of §5.3: does the write's place fit this page's view and its row? The default view takes a `default`
 *  place from an origin `via`, held to the row's `defaultRef` once it has one; a branch view takes a `branch` place, which
 *  needs a `servedAt` on a row with no anchor (the anchor is recorded from it) and ignores it on a row with one; the folder
 *  view takes a `folder` place. Any other pairing is `no-memory-here`. A missing row has no `defaultRef` and no anchor. */
export function placeVerdict(view: string, page: PageRow | null, place: PageMemoryPlace): 'ok' | 'no-memory-here' {
  switch (place.kind) {
    case 'default':
      if (view !== DEFAULT_VIEW || !ORIGIN_VIAS.includes(place.servedVia)) return 'no-memory-here';
      return page !== null && page.defaultRef !== null && place.servedRef !== page.defaultRef ? 'no-memory-here' : 'ok';
    case 'branch':
      if (!view.startsWith(BRANCH_VIEW_PREFIX)) return 'no-memory-here';
      return (page === null || page.anchor === null) && place.servedAt === undefined ? 'no-memory-here' : 'ok';
    case 'folder':
      return view === FOLDER_VIEW ? 'ok' : 'no-memory-here';
  }
}

// ===== A batch's verdict (design §6.3, steps 1 to 7) =====

type StoredItems = ReadonlyMap<string, { rev: number; bytes: number }>;

/** Decide one batch for one page, key by key, in design §6.3's seven steps. `stored` is the page's kept values (revision and
 *  item bytes each), `room` the bytes LEFT for the project and for the box (the store computes them; a page's own room is
 *  computed here from `stored`), `pages` the page rows the box holds now (the store's count), and `looksSecret` the masker's
 *  probe, asked of each key and of each value's canonical text.
 *
 *  A key the probe takes for secret is answered at every step with the keyless row `{ok: false, why: 'looks-secret'}`, at its
 *  place in the batch, and is never applied, so no text of it reaches the answer, `recentBatches`, `coord.db` or a backup
 *  (the coordinator's ruling of 2026-12-05 on review 5052's F1). It takes no room and frees none, and the batch's other keys
 *  are answered as they would be without it. */
export function verdictOfBatch(
  view: string, page: PageRow | null, stored: StoredItems, batch: PageMemoryBatch,
  room: { readonly project: number; readonly box: number; readonly pages: number }, looksSecret: (text: string) => boolean,
): BatchVerdict {
  const revision = page?.revision ?? 0;
  const digest = batchDigest(batch);
  const secretKey = batch.changes.map((c) => looksSecret(c.key));
  /** An answer in which nothing lands: every key `why`, except a secret-looking key's keyless row. */
  const refuseAll = (why: PageMemoryWhy): PageMemoryAnswer => ({
    ok: true, revision, prev: revision,
    results: batch.changes.map((c, i): PageMemoryResult => (secretKey[i] ? KEYLESS : { key: c.key, ok: false, why })),
  });
  const nothingLands = { removals: [], sets: [], anchor: null, defaultRef: null } as const;

  // 1. Epoch: a batch of another epoch is refused whole (a page with no row has epoch 0), and is not recorded: the row's
  //    kept answers are left as they are, so the same stale send, repeated, is refused the same way again, and its id never
  //    makes the same body sent at the row's epoch read as a retry (review 5105's F2; design §6.3, amended 2026-12-06;
  //    D-9457). Nothing about the page changes in this verdict: no value, no revision, no epoch, no anchor or default ref, no
  //    kept answer. On a row that exists the store still runs its one update with it (`pageMemoryStore.ts#applyBatch`): it
  //    writes back the same revision, the totals counted again from the values, and the kept answers serialised again, so a
  //    first build's kept shape is written back in this build's shape, its keys dropped (design §6.3 step 1, amended
  //    2026-12-07).
  if (batch.epoch !== (page?.epoch ?? 0)) {
    return { kind: 'apply', answer: refuseAll('cleared-elsewhere'), ...nothingLands, landed: false, recentBatches: page?.recentBatches ?? [] };
  }

  // 2. Retried: an id the row remembers, with the same body, is answered as it was, rebuilt from the kept answer in the
  //    batch's order, and nothing is applied or recorded. The same id with another body is `reused`, the client's fault. A
  //    kept answer of the first build has no digest: there, the same number of changes is the same batch.
  const before = page?.recentBatches.find((r) => r.id === batch.id);
  if (before !== undefined) {
    const same = before.digest === null ? before.codes.length === batch.changes.length : before.digest === digest;
    return same ? { kind: 'retried', answer: answerOfKept(before, batch) } : { kind: 'reused', detail: REUSED_ID_DETAIL };
  }

  // 3. Place: a batch served from a place the row does not hold is refused whole.
  if (placeVerdict(view, page, batch.place) === 'no-memory-here') return recorded(page, batch.id, digest, refuseAll('no-memory-here'), nothingLands);

  // 3b. Rows: a set on a page with no row, with the box already holding `PAGE_MEMORY_MAX_PAGES` rows, would make one more, so
  //    the batch is refused whole `not-accepted` (the coordinator's ruling of 2026-12-08). The word is the one that is the same
  //    on every retry: nothing lands and no row is made, so the next send is decided afresh and is refused the same way, until
  //    a row is gone. It is not the byte words, which say a ceiling of bytes. A row that exists is never refused here, and a
  //    batch of removals only on a page with no row is answered as before, since it would make no row.
  if (page === null && room.pages >= PAGE_MEMORY_MAX_PAGES && batch.changes.some((c) => c.value !== undefined)) {
    return recorded(page, batch.id, digest, refuseAll('not-accepted'), nothingLands);
  }

  // 4. Seen: a key whose stored revision (0 for absent) is not the one the batch saw is refused; the others go on.
  const results: (PageMemoryResult | null)[] = batch.changes.map((c, i): PageMemoryResult | null => {
    if (secretKey[i]) return KEYLESS;
    return (stored.get(c.key)?.rev ?? 0) === c.seenRev ? null : { key: c.key, ok: false, why: 'changed-elsewhere' };
  });

  // The page's own room, from what it stores; the project's and the box's are the room left, handed in.
  let pageBytes = 0;
  for (const item of stored.values()) pageBytes += item.bytes;
  let pageKeys = stored.size;
  let projectLeft = room.project;
  let boxLeft = room.box;

  // 5. Removals land first, freeing room. An absent key (its seen revision 0) is answered ok and is not a landing.
  const removals: string[] = [];
  batch.changes.forEach((c, i) => {
    if (results[i] !== null || c.value !== undefined) return;
    const was = stored.get(c.key);
    if (was !== undefined) {
      removals.push(c.key);
      pageBytes -= was.bytes;
      pageKeys -= 1;
      projectLeft += was.bytes;
      boxLeft += was.bytes;
    }
    results[i] = { key: c.key, ok: true, rev: 0 };
  });

  // 6. Values, in the batch's order, each alone against the room left after the keys before it.
  const newRevision = revision + 1;
  const sets: PageMemorySet[] = [];
  batch.changes.forEach((c, i) => {
    if (results[i] !== null || c.value === undefined) return;
    results[i] = setVerdict(c.key, c.value);
  });
  function setVerdict(key: string, text: string): PageMemoryResult {
    let json: string | null = null;
    let valueBytes = 0;
    let tooLarge = false;
    try {
      const admitted = admitPageMemoryValue(JSON.parse(text));
      if (admitted.ok) { json = admitted.json; valueBytes = admitted.bytes; } else if (admitted.why === 'value-too-large') tooLarge = true;
      else return { key, ok: false, why: 'not-accepted' }; // parseBatch refuses it first; a caller that skipped it is not trusted
    } catch {
      return { key, ok: false, why: 'not-accepted' };
    }
    if (looksSecret(json ?? text)) return { key, ok: false, why: 'looks-secret' };
    if (tooLarge || json === null) return { key, ok: false, why: 'value-too-large' };
    const bytes = pageMemoryUtf8Bytes(key) + valueBytes;
    const old = stored.get(key); // a key in this batch twice is refused by parseBatch, so it is never also a removal
    const replaced = old !== undefined;
    const delta = bytes - (old?.bytes ?? 0);
    if (pageBytes + delta > PAGE_MEMORY_MAX_PAGE_BYTES || (!replaced && pageKeys + 1 > PAGE_MEMORY_MAX_KEYS)) return { key, ok: false, why: 'page-full' };
    if (delta > projectLeft) return { key, ok: false, why: 'project-full' };
    if (delta > boxLeft) return { key, ok: false, why: 'box-full' };
    pageBytes += delta;
    projectLeft -= delta;
    boxLeft -= delta;
    if (!replaced) pageKeys += 1;
    sets.push({ key, value: json, bytes });
    return { key, ok: true, rev: newRevision };
  }

  // 7. Record: anything landed raises the revision by one; the answer carries the revision before and after.
  const landed = removals.length > 0 || sets.length > 0;
  const place = batch.place;
  const anchor = landed && place.kind === 'branch' && (page === null || page.anchor === null) ? place.servedAt ?? null : null;
  const defaultRef = landed && place.kind === 'default' && (page === null || page.defaultRef === null) ? place.servedRef : null;
  return recorded(
    page, batch.id, digest, { ok: true, revision: landed ? newRevision : revision, prev: revision, results: results as PageMemoryResult[] },
    { removals, sets, anchor, defaultRef },
  );
}

/** The keyless row a secret-looking key is answered with, wherever the batch is decided: the one row, with no `key`
 *  property at all, so no text of the key reaches an answer or a kept answer (review 5052's F1). */
export const KEYLESS: PageMemoryResult = { ok: false, why: 'looks-secret' };

/** Build the `apply` verdict: the answer, what lands, and the row's new `recentBatches` (this batch's kept answer appended,
 *  only the newest `PAGE_MEMORY_RECENT_BATCHES` kept: this function owns "keep eight", and the store writes the list as
 *  given and never rebuilds an answer). The kept answer holds the id, the digest, the revisions and one letter per result,
 *  never a key. `landed` is whether anything lands, from the same two lists. */
function recorded(
  page: PageRow | null, id: string, digest: string, answer: PageMemoryAnswer,
  lands: { removals: readonly string[]; sets: readonly PageMemorySet[]; anchor: string | null; defaultRef: string | null },
): BatchVerdict {
  const kept = keptRow(id, digest, answer.revision, answer.prev, answer.results.map(codeOf).join(''));
  const recentBatches = [...(page?.recentBatches ?? []), kept].slice(-PAGE_MEMORY_RECENT_BATCHES);
  return { kind: 'apply', answer, ...lands, landed: lands.removals.length > 0 || lands.sets.length > 0, recentBatches };
}

// ===== The doors' decisions (design §5.1, §6.2; plan M1.4) =====
//
// What a door asks before it reads or writes, and how a list is shaped. Every refusal phrase below is fixed: it names the
// parameter or the field that failed and never quotes any text of the request, because a page wrote it.

/** A page memory door's query, read: a project page's four parts, or an outside folder's label with the folder view. */
export type ProjectPageQuery = { readonly ok: true; readonly project: string; readonly view: string; readonly section: string; readonly path: string };
export type FolderPageQuery = { readonly ok: true; readonly label: string; readonly view: string; readonly section: string; readonly path: string };
export type PageQueryRefused = { readonly ok: false; readonly detail: string };

/** Exactly these own keys, each a single string. A repeated query parameter arrives as an array, so it is refused here. */
function exactStrings(q: unknown, names: readonly string[]): Record<string, string> | string {
  if (!isRecord(q)) return 'the query is not a set of parameters';
  const keys = Object.keys(q);
  if (keys.length !== names.length || !names.every((n) => keys.includes(n))) return `the query is not exactly ${names.join(', ')}`;
  for (const n of names) if (typeof q[n] !== 'string') return `${n} is missing or given more than once`;
  return q as Record<string, string>;
}

/** The view a project page's query names: the default view, or `refs/heads/<bare branch>`. */
function projectViewOk(view: string): boolean {
  return view === DEFAULT_VIEW || (view.startsWith(BRANCH_VIEW_PREFIX) && isDocsBareRef(view.slice(BRANCH_VIEW_PREFIX.length)));
}

/** Read a page memory door's query string before any read (design §6.2): the project doors take exactly `project, view,
 *  section, path`; the folder twins exactly `label, section, path`, with the folder view, which has no query parameter.
 *  Each part is held to the Docs reader's own predicate, so a page the reader could not serve has no memory. */
export function parsePageQuery(kind: 'project', q: unknown): ProjectPageQuery | PageQueryRefused;
export function parsePageQuery(kind: 'folder', q: unknown): FolderPageQuery | PageQueryRefused;
export function parsePageQuery(kind: 'project' | 'folder', q: unknown): ProjectPageQuery | FolderPageQuery | PageQueryRefused {
  const p = exactStrings(q, kind === 'project' ? ['project', 'view', 'section', 'path'] : ['label', 'section', 'path']);
  if (typeof p === 'string') return { ok: false, detail: p };
  const { section, path } = p;
  if (!isDocsSection(section)) return { ok: false, detail: 'section is not a docs section' };
  if (!isDocsRelPath(path)) return { ok: false, detail: 'path is not a docs path' };
  if (kind === 'folder') {
    return DOCS_FOLDER_LABEL_RE.test(p.label) ? { ok: true, label: p.label, view: FOLDER_VIEW, section, path }
      : { ok: false, detail: 'label is not a folder label' };
  }
  if (!isDocsProject(p.project)) return { ok: false, detail: 'project is not a docs project' };
  if (!projectViewOk(p.view)) return { ok: false, detail: 'view is not the default view or a branch view' };
  return { ok: true, project: p.project, view: p.view, section, path };
}

/** A page's handle as the store mints it: 128 bits, 32 lower-case hex characters (`pageMemoryStore.ts#mintHandle`). */
const HANDLE_RE = /^[0-9a-f]{32}$/;

export type ParsedClear = { readonly ok: true; readonly form: PageMemoryClear } | { readonly ok: false; readonly detail: string };

/** Read the clear door's body (design §6.2): exactly one of `{handles}` (each well formed; an empty list is allowed and
 *  clears nothing), `{project}` or `{all: true}`. Anything else is refused with a fixed phrase. */
export function parseClearBody(body: unknown): ParsedClear {
  if (!isRecord(body)) return { ok: false, detail: 'the body is not an object' };
  const keys = Object.keys(body);
  if (keys.length !== 1) return { ok: false, detail: 'the body is not exactly one of handles, project and all' };
  if (keys[0] === 'handles') {
    const h = body.handles;
    return Array.isArray(h) && h.every((x) => typeof x === 'string' && HANDLE_RE.test(x))
      ? { ok: true, form: { handles: h as string[] } } : { ok: false, detail: 'handles is not a list of page handles' };
  }
  if (keys[0] === 'project') {
    return typeof body.project === 'string' && isDocsProject(body.project) ? { ok: true, form: { project: body.project } }
      : { ok: false, detail: 'project is not a docs project' };
  }
  if (keys[0] === 'all') return body.all === true ? { ok: true, form: { all: true } } : { ok: false, detail: 'all is not true' };
  return { ok: false, detail: 'the body is not exactly one of handles, project and all' };
}

/** A page's key, by structure: the store's `PageKey`, declared here because L1 imports no adapter (design §5.1). */
export interface PageKeyFact {
  readonly scope: string;
  readonly view: string;
  readonly section: string;
  readonly path: string;
}

/** The page key a project door's query names: the project is the page's scope (design §5.1). */
export function projectPageKey(q: ProjectPageQuery): PageKeyFact {
  return { scope: q.project, view: q.view, section: q.section, path: q.path };
}

/** Which pages a clear takes, by structure (the store's `ClearForm`): some by handle, every page of one scope, or all. */
export type ClearFact = { readonly handles: readonly string[] } | { readonly scope: string } | { readonly all: true };

/** The clear a parsed body means: a project's pages are the pages of that scope. */
export function clearFormOf(form: PageMemoryClear): ClearFact {
  return 'project' in form ? { scope: form.project } : form;
}

/** Is a folder list row a usable place: read, and with a path? The one test of it (review 5086's N7): a row that is not is
 *  a folder that may still be registered, so it is never read as a label the list does not hold. */
export function usableFolderRow(row: DocsFolderListRow): row is DocsFolderListRow & { readonly state: 'ok'; readonly path: string } {
  return row.state === 'ok' && row.path !== null;
}

/** The first 16 hex characters of the SHA-256 of a folder's registered path (design §5.1): the scope's digest. It stays in
 *  the server and the store's scope text; no answer carries it. */
function folderDigest(path: string): string {
  return createHash('sha256').update(path).digest('hex').slice(0, 16);
}

/** Where a folder label stands in the folder list (design §5.1; review 5050's N24): registered at a path, no longer in the list,
 *  or present but not measured (a row `usableFolderRow` refuses). */
export type FolderPlace = { readonly kind: 'held'; readonly path: string } | { readonly kind: 'not-held' } | { readonly kind: 'unmeasured' };

export function folderPlaceOf(rows: readonly DocsFolderListRow[], label: string): FolderPlace {
  const row = rows.find((r) => r.label === label);
  if (row === undefined) return { kind: 'not-held' };
  return usableFolderRow(row) ? { kind: 'held', path: row.path } : { kind: 'unmeasured' };
}

/** A folder door's page key, or ruling b's refusal, decided in this one place for every folder door (review 5086's N8): a
 *  label the folder list does not hold is `no-memory-here`; a list that could not be read (`rows` null) or a label's row that
 *  is not usable is `folder-unmeasured`. A held label's scope is `folder:<label>@<digest16>` of its registered path. */
export type FolderPageKey =
  | { readonly ok: true; readonly key: PageKeyFact }
  | { readonly ok: false; readonly refusal: 'no-memory-here' | 'folder-unmeasured' };

export function folderPageKey(rows: readonly DocsFolderListRow[] | null, q: FolderPageQuery): FolderPageKey {
  if (rows === null) return { ok: false, refusal: 'folder-unmeasured' };
  const place = folderPlaceOf(rows, q.label);
  if (place.kind === 'held') return { ok: true, key: { scope: folderScope(q.label, folderDigest(place.path)), view: q.view, section: q.section, path: q.path } };
  return { ok: false, refusal: place.kind === 'not-held' ? 'no-memory-here' : 'folder-unmeasured' };
}

/** What the folder write does (design §6.3 for a folder page; ruling b): write at the held label's page; refuse
 *  `folder-unmeasured`; or, for a label the list no longer holds, answer every key `no-memory-here` and store nothing. */
export type FolderWriteStep =
  | { readonly kind: 'write'; readonly key: PageKeyFact }
  | { readonly kind: 'refuse'; readonly refusal: 'folder-unmeasured' }
  | { readonly kind: 'answer'; readonly answer: PageMemoryAnswer };

export function folderWriteStep(
  rows: readonly DocsFolderListRow[] | null, q: FolderPageQuery, batch: PageMemoryBatch, looksSecret: (text: string) => boolean,
): FolderWriteStep {
  const at = folderPageKey(rows, q);
  if (at.ok) return { kind: 'write', key: at.key };
  if (at.refusal === 'folder-unmeasured') return { kind: 'refuse', refusal: at.refusal };
  return { kind: 'answer', answer: wholeBatchAnswer(batch, at.refusal, looksSecret) };
}

/** A stored page as the list reads it: the store's `PageListRow`, declared here by structure because L1 imports no adapter. */
export interface PageListFact {
  readonly handle: string;
  readonly scope: string;
  readonly view: string;
  readonly section: string;
  readonly path: string;
  readonly keys: number;
  readonly bytes: number;
  readonly savedAt: number | null;
}

/** What the door learnt of the folder list for the list answer: its rows, or that it could not be read, or that it was not
 *  asked (while dark, or when no row is a folder's). */
export type ListFolders =
  | { readonly kind: 'read'; readonly rows: readonly DocsFolderListRow[] }
  | { readonly kind: 'unmeasured' }
  | { readonly kind: 'not-asked' };

const FOLDER_SCOPE_PREFIX = 'folder:';

/** Does the list need the folder list? Only when sign-in is armed (dark hides the folder rows) and some page is a folder's. */
export function asksFolders(rows: readonly PageListFact[], dark: boolean): boolean {
  return !dark && rows.some((r) => r.scope.startsWith(FOLDER_SCOPE_PREFIX));
}

/** The settings list (design §6.2). A scope that starts `folder:` names an outside folder by label: its row carries `label`, and
 *  `earlierFolder` when the folder list holds that label and its current digest is not the scope's (a label the list no
 *  longer holds is not marked); any other scope is a project's. A row never carries the scope's text, a digest or a path.
 *  While dark the folder rows are dropped and counted in `folderPages`. Armed, a folder list that could not be read, or a
 *  label's row in it that is not usable (`usableFolderRow`), leaves that label's rows unmarked and sets `foldersUnchecked`
 *  (ruling c, and the coordinator's ruling on review 5086's N7): absence means "checked, or not needed", never "unreadable". */
export function listAnswer(rows: readonly PageListFact[], dark: boolean, folders: ListFolders): PageMemoryList {
  const digestOf = new Map<string, string>();
  const unusable = new Set<string>();
  if (folders.kind === 'read') {
    for (const f of folders.rows) if (usableFolderRow(f)) digestOf.set(f.label, folderDigest(f.path)); else unusable.add(f.label);
  }
  let unchecked = folders.kind === 'unmeasured';
  const out: PageMemoryListRow[] = [];
  let folderPages = 0;
  for (const r of rows) {
    const common = { view: r.view, section: r.section, path: r.path, keys: r.keys, bytes: r.bytes, savedAt: r.savedAt };
    if (!r.scope.startsWith(FOLDER_SCOPE_PREFIX)) { out.push({ handle: r.handle, project: r.scope, ...common }); continue; }
    if (dark) { folderPages += 1; continue; }
    const rest = r.scope.slice(FOLDER_SCOPE_PREFIX.length);
    const at = rest.lastIndexOf('@');
    const label = at < 0 ? rest : rest.slice(0, at);
    if (unusable.has(label)) unchecked = true;
    const now = digestOf.get(label);
    const earlier = now !== undefined && now !== rest.slice(at + 1);
    out.push({ handle: r.handle, label, ...(earlier ? { earlierFolder: true } : {}), ...common });
  }
  return {
    ok: true, rows: out, ...(dark ? { folderPages } : {}), ...(!dark && unchecked ? { foldersUnchecked: true as const } : {}),
  };
}

/** A batch for a folder label the list no longer holds: nothing is recorded (there is no page to record on), every key is
 *  answered `no-memory-here` at its place, and a key the masker would change keeps the keyless row. */
export function wholeBatchAnswer(batch: PageMemoryBatch, why: 'no-memory-here', looksSecret: (text: string) => boolean): PageMemoryAnswer {
  return {
    ok: true, revision: 0, prev: 0,
    results: batch.changes.map((c): PageMemoryResult => (looksSecret(c.key) ? KEYLESS : { key: c.key, ok: false, why })),
  };
}
