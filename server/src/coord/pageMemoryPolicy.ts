// L1 policy, context Coordination (C5): page memory's decisions (design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §5.3, §6.1, §6.3; plan M1.3). No I/O and no clock.
//
// One home for each decision of a write (the wave note's decisions A to L bind where they differ from the plan):
//   * `batchIdOk`, `parseBatch`  the shape of a batch, before any read: the id, the epoch, the place, the changes, each key
//                                by the key rule, each value as JSON within the value rule's shape. A failure is `bad-batch`
//                                and its `detail` is a fixed phrase that names the field and never a key, a value or any
//                                body text;
//   * `placeVerdict`             §5.3's server half: whether the place the page was served from fits its view and its row;
//   * `verdictOfBatch`           §6.3's seven steps in order (epoch, retried, place, seen, removals, values, record), key by
//                                key, with the answer AND what the row records: `landed`, the `anchor` or `defaultRef` to
//                                set, and the whole new `recentBatches` list. The store (L3) applies the verdict as given and
//                                never decides, and never rebuilds an answer;
//   * `parsePageQuery`, `parseClearBody`, `folderPlaceOf`, `asksFolders`, `listAnswer`, `wholeBatchAnswer`
//                                the doors' decisions (plan M1.4): the query and the clear body before any read, where a folder
//                                label stands in the folder list, what the list shows and marks, and the answer for a label the
//                                list no longer holds. Every refusal phrase is fixed and quotes nothing of the request.
// A key the masker would alter (`looksSecret(key)`) is answered with the keyless row at every step and is never applied, so
// no text of it reaches an answer or a stored `recentBatches`. Every limit is read from `shared/pageMemory.ts`, once.
import {
  DOCS_FOLDER_LABEL_RE, isDocsBareRef, isDocsCommit, isDocsProject, isDocsQualifiedRef, isDocsRelPath, isDocsSection,
  type DocsFolderListRow,
} from '../../../shared/docs.js';
import {
  DEFAULT_VIEW, FOLDER_VIEW, PAGE_MEMORY_BATCH_ID_RE, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_RECENT_BATCHES,
  admitPageMemoryKey, admitPageMemoryValue, branchView, pageMemoryUtf8Bytes,
  type PageMemoryAnswer, type PageMemoryBatch, type PageMemoryChange, type PageMemoryClear, type PageMemoryList, type PageMemoryListRow,
  type PageMemoryPlace, type PageMemoryResult, type PageMemoryWhy,
} from '../../../shared/pageMemory.js';

/** One remembered batch on a page's row: its id and the answer it was given, so a retry of it is answered the same,
 *  removals included (design §6.1, the `recentBatches` column; §6.3 step 2). A key refused as secret-looking is in `answer`
 *  as the keyless row, so no stored batch holds its text (the coordinator's ruling of 2026-12-05 on review 5052's F1). */
export interface PageMemoryRecentBatch {
  readonly id: string;
  readonly answer: PageMemoryAnswer;
}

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
 *  - `retried`: a retried batch (step 2); its stored answer verbatim, nothing applied and nothing recorded. (The plan's
 *    sketch called it `answered-before`; a one-word kind keeps it out of the coordination directory's kebab-code census.)
 *  - `apply`: the answer (one result per change, in the batch's order), the removals that land, then the sets that land, and
 *    what the row records in the same transaction (step 7): `landed` says whether anything landed (the revision rises by one
 *    and `savedAt` moves only then; a missing row is created only then, at revision 0 and epoch 0, before the batch raises
 *    it); `anchor` and `defaultRef` are the values to record on a row that has none (null: record nothing); and
 *    `recentBatches` is the row's whole new list, this batch's answer appended and only the newest
 *    `PAGE_MEMORY_RECENT_BATCHES` kept. The store writes `recentBatches` only on a row that exists after the batch. */
export type BatchVerdict =
  | { readonly kind: 'retried'; readonly answer: PageMemoryAnswer }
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

/** Read the write's body (design §6.3, decision F of the wave note): exactly `{id, epoch, place, changes}`, each part of its
 *  shape, every key admitted by the key rule, no key twice, and every value a string of JSON the value rule's SHAPE admits (a
 *  nesting past the bound is the frame's helper's refusal, so a batch carrying one is malformed). The value's SIZE is not
 *  judged here: a value over the limit is a verdict for its own key (step 6), not a refusal of the batch. Never throws. */
export function parseBatch(body: unknown): ParsedBatch {
  if (!isRecord(body) || !hasKeys(body, ['id', 'epoch', 'place', 'changes'])) return bad('the body is not exactly id, epoch, place and changes');
  if (!batchIdOk(body.id)) return bad('the id is not 32 lowercase hex characters');
  if (!isCount(body.epoch)) return bad('the epoch is not a non-negative whole number');
  const place = parsePlace(body.place);
  if (place === null) return bad('the place is not one of the three forms, or one of its fields is wrong');
  if (!Array.isArray(body.changes) || body.changes.length === 0) return bad('the changes are not a non-empty list');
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

// ===== Where the page was served from (design §5.3, "On the wire"; decision C) =====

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
 *  computed here from `stored`), and `looksSecret` the masker's probe, asked of each key and of each value's canonical text.
 *
 *  A key the probe takes for secret is answered at every step with the keyless row `{ok: false, why: 'looks-secret'}`, at its
 *  place in the batch, and is never applied, so no text of it reaches the answer, `recentBatches`, `coord.db` or a backup
 *  (the coordinator's ruling of 2026-12-05 on review 5052's F1). It takes no room and frees none, and the batch's other keys
 *  are answered as they would be without it. */
export function verdictOfBatch(
  view: string, page: PageRow | null, stored: StoredItems, batch: PageMemoryBatch,
  room: { readonly project: number; readonly box: number }, looksSecret: (text: string) => boolean,
): BatchVerdict {
  const revision = page?.revision ?? 0;
  const secretKey = batch.changes.map((c) => looksSecret(c.key));
  /** An answer in which nothing lands: every key `why`, except a secret-looking key's keyless row. */
  const refuseAll = (why: PageMemoryWhy): BatchVerdict => {
    const refused = batch.changes.map((c, i): PageMemoryResult => (secretKey[i] ? KEYLESS : { key: c.key, ok: false, why }));
    return recorded(page, batch, { ok: true, revision, prev: revision, results: refused }, { removals: [], sets: [], anchor: null, defaultRef: null });
  };

  // 1. Epoch: a batch of another epoch is refused whole (a page with no row has epoch 0).
  if (batch.epoch !== (page?.epoch ?? 0)) return refuseAll('cleared-elsewhere');

  // 2. Retried: an id the row remembers is answered with its stored answer, and nothing is applied or recorded.
  const before = page?.recentBatches.find((r) => r.id === batch.id);
  if (before !== undefined) return { kind: 'retried', answer: before.answer };

  // 3. Place: a batch served from a place the row does not hold is refused whole.
  if (placeVerdict(view, page, batch.place) === 'no-memory-here') return refuseAll('no-memory-here');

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
    page, batch, { ok: true, revision: landed ? newRevision : revision, prev: revision, results: results as PageMemoryResult[] },
    { removals, sets, anchor, defaultRef },
  );
}

/** The keyless row a secret-looking key is answered with, wherever the batch is decided (decision I). */
export const KEYLESS: PageMemoryResult = { ok: false, why: 'looks-secret' };

/** Build the `apply` verdict: the answer, what lands, and the row's new `recentBatches` (this batch's id and answer appended,
 *  only the newest `PAGE_MEMORY_RECENT_BATCHES` kept: this function owns "keep eight", and the store writes the list as
 *  given and never rebuilds an answer). `landed` is whether anything lands, from the same two lists. */
function recorded(
  page: PageRow | null, batch: PageMemoryBatch, answer: PageMemoryAnswer,
  lands: { removals: readonly string[]; sets: readonly PageMemorySet[]; anchor: string | null; defaultRef: string | null },
): BatchVerdict {
  const recentBatches = [...(page?.recentBatches ?? []), { id: batch.id, answer }].slice(-PAGE_MEMORY_RECENT_BATCHES);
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

/** Where a folder label stands in the folder list (design §5.1; review 5050's N24): registered at a path, no longer in the list,
 *  or present but not measured (an unreadable row, or one with no path: the folder may still be registered, so it is never
 *  read as a label that is not held). */
export type FolderPlace = { readonly kind: 'held'; readonly path: string } | { readonly kind: 'not-held' } | { readonly kind: 'unmeasured' };

export function folderPlaceOf(rows: readonly DocsFolderListRow[], label: string): FolderPlace {
  const row = rows.find((r) => r.label === label);
  if (row === undefined) return { kind: 'not-held' };
  return row.state === 'ok' && row.path !== null ? { kind: 'held', path: row.path } : { kind: 'unmeasured' };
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

/** What the door learnt of the folder list for the list answer: each held label's digest, or that it could not be read, or
 *  that it was not asked (while dark, or when no row is a folder's). */
export type ListFolders =
  | { readonly kind: 'read'; readonly digestOf: ReadonlyMap<string, string> }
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
 *  While dark the folder rows are dropped and counted in `folderPages`; armed with the folder list unmeasured the rows stay
 *  unmarked and `foldersUnchecked` says so. */
export function listAnswer(rows: readonly PageListFact[], dark: boolean, folders: ListFolders): PageMemoryList {
  const out: PageMemoryListRow[] = [];
  let folderPages = 0;
  for (const r of rows) {
    const common = { view: r.view, section: r.section, path: r.path, keys: r.keys, bytes: r.bytes, savedAt: r.savedAt };
    if (!r.scope.startsWith(FOLDER_SCOPE_PREFIX)) { out.push({ handle: r.handle, project: r.scope, ...common }); continue; }
    if (dark) { folderPages += 1; continue; }
    const rest = r.scope.slice(FOLDER_SCOPE_PREFIX.length);
    const at = rest.lastIndexOf('@');
    const label = at < 0 ? rest : rest.slice(0, at);
    const now = folders.kind === 'read' ? folders.digestOf.get(label) : undefined;
    const earlier = now !== undefined && now !== rest.slice(at + 1);
    out.push({ handle: r.handle, label, ...(earlier ? { earlierFolder: true } : {}), ...common });
  }
  return {
    ok: true, rows: out, ...(dark ? { folderPages } : {}), ...(!dark && folders.kind === 'unmeasured' ? { foldersUnchecked: true as const } : {}),
  };
}

/** A batch for a folder label the list no longer holds: nothing is recorded (there is no page to record on), every key is
 *  answered `no-memory-here` at its place, and a key the masker would change keeps the keyless row (decision I). */
export function wholeBatchAnswer(batch: PageMemoryBatch, why: 'no-memory-here', looksSecret: (text: string) => boolean): PageMemoryAnswer {
  return {
    ok: true, revision: 0, prev: 0,
    results: batch.changes.map((c): PageMemoryResult => (looksSecret(c.key) ? KEYLESS : { key: c.key, ok: false, why })),
  };
}
