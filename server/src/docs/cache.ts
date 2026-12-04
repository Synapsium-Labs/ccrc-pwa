// The native Docs reader's server-side caches (design 2026-10-01, section 6.5, section 3.12; W3 refinements (l) and
// (p)): L4. The committed blob LRU, the listing map, the draft `fp -> size` map and the per-node index micro-cache,
// every key carrying the node. The routes (Tasks 6 and 7) build one set per composition through `docsCaches()`,
// never at module scope, so two compositions (two `buildServer` calls, two tests) share nothing.
//
// Ring (M7.10; the ring guard in `single-definition.test.ts`): this file holds no clock (every caller passes
// `nowMs`) and DECIDES NOTHING. Every key is an L1 builder (`docsBlobKey`, `docsListingKey`, `docsDraftSizeKey`; the
// index micro-cache's key is the node itself), every bound an L1 constant, and whether a committed hit may be served
// or a show may fill is L1's `docsCacheVerdict` and `docsCacheFill`, applied by the routes. What stays here is
// bookkeeping: insertion-ordered `Map`s used as LRUs (a read or a write moves its key to the end; eviction takes the
// first key), the charges, the counts, and the comparisons of a running total or an age against an L1 bound.
import type { DocSectionSlug, DocsIndexOk, DocsSectionsAsk, DocsTreeOk, DocsWhereOk } from '../../../shared/docs.js';
import {
  DOCS_CACHE_BYTES, DOCS_DRAFT_SIZE_ENTRIES, DOCS_INDEX_CACHE_MS, DOCS_LISTING_MAP_ENTRIES, DOCS_WHERE_CACHE_ENTRIES,
  DOCS_WHERE_CACHE_MS, docsBlobKey, docsDraftSizeKey, docsListingKey, type DocsListedFile, type DocsStoredShow,
} from './policy.js';

/** One cached committed show: the verified content (`docsStoredShow`'s projection, never the raw adapter answer) and
 *  its decoded bytes (section 6.5: filled only from an ok committed answer that passed checks 8 and 9, and the
 *  routes' `docsShowBound`). */
export interface DocsCachedShow {
  answer: DocsStoredShow;
  bytes: Uint8Array;
}

/** The committed blob LRU (section 6.5), keyed `node NUL repoKey NUL blob`, within `DOCS_CACHE_BYTES`. `get`
 *  answers `undefined` for one meaning: not cached. `bytes()` is the running charge, `size()` the entry count. */
export interface DocsBlobCache {
  get(node: string, repoKey: string, blob: string): DocsCachedShow | undefined;
  set(node: string, repoKey: string, blob: string, value: DocsCachedShow): void;
  bytes(): number;
  size(): number;
}

/**
 * The listing map (section 6.5): `(node, project, commit) -> {repoKey, files, refsAt}`, fed from every ok tree answer
 * the routes forward, AFTER `docsAnswerShape` passed it. `lookup` answers `undefined` for one meaning: no listing
 * entry for that (node, project, commit, section, path). `servedRefAgeMs` answers `undefined` for one meaning: that
 * `servedRef` was never recorded for that commit. `entries()` is the summed charge the bound applies to (each
 * commit's committed-entry count, at least one); `commits()` the number of commits held.
 */
export interface DocsListingMap {
  record(node: string, tree: DocsTreeOk, nowMs: number): void;
  lookup(node: string, project: string, commit: string, section: DocSectionSlug, path: string):
    { repoKey: string; file: DocsListedFile } | undefined;
  servedRefAgeMs(node: string, project: string, commit: string, servedRef: string, nowMs: number): number | undefined;
  entries(): number;
  commits(): number;
}

/** The draft `fp -> size` map (section 6.5, section 3.12), node-keyed, LRU within `DOCS_DRAFT_SIZE_ENTRIES`. `get`
 *  answers `undefined` for one meaning: no size recorded for that fingerprint on that node. */
export interface DocsDraftSizes {
  record(node: string, tree: DocsTreeOk): void;
  get(node: string, fp: string): number | undefined;
  size(): number;
}

/** The per-node index micro-cache (section 6.5), one entry per node and sections word (spec 2026-12-03 section 3.2, N13), so
 *  an index read with today's six sections is never served as the seven-section one, nor the reverse. `get` answers
 *  `undefined` for one meaning: nothing usable (absent, dropped, or not within `0 <= age < DOCS_INDEX_CACHE_MS`); a hit
 *  carries its age for `cacheAgeMs`. `drop` forgets every entry of the node. */
export interface DocsIndexCache {
  get(node: string, sections: DocsSectionsAsk, nowMs: number): { index: DocsIndexOk; ageMs: number } | undefined;
  set(node: string, sections: DocsSectionsAsk, index: DocsIndexOk, nowMs: number): void;
  drop(node: string): void;
}

/** The where micro-cache (W88, spec 2026-12-02 section 2.2), keyed by `docsWhereFlightKey`, which carries the node and the
 *  project's generation: a Refresh or a Fetch from origin bumps the generation, so no older answer is ever read again.
 *  `get` answers `undefined` for one meaning: nothing usable (absent, or not within `0 <= age < DOCS_WHERE_CACHE_MS`; an
 *  expired entry is dropped); a hit moves its entry to the newest and carries its age for `cacheAgeMs`. Only a believed
 *  ok answer is ever `set`: a failure never reaches this cache. */
export interface DocsWhereCache {
  get(key: string, nowMs: number): { answer: DocsWhereOk; ageMs: number } | undefined;
  set(key: string, answer: DocsWhereOk, nowMs: number): void;
  size(): number;
}

/** One composition's caches (Task 6's `DocsNodeLanes.caches`). */
export interface DocsCaches {
  blobs: DocsBlobCache;
  listing: DocsListingMap;
  draftSizes: DocsDraftSizes;
  index: DocsIndexCache;
  where: DocsWhereCache;
}

/** A blob entry and the charge it was admitted with, so a replacement or an eviction gives back exactly that. */
interface BlobSlot {
  value: DocsCachedShow;
  charge: number;
}

/**
 * The committed blob LRU. A value's charge is `Buffer.byteLength` of BOTH stored representations: the decoded bytes
 * and the stored show's one content field (the one its `encoding` names), since the cache holds both. A value charged above the whole
 * budget is never stored and evicts nothing; re-setting a key gives its old charge back first; after a set, the
 * least recently used entries go until the total is within the budget, so the value just set (charged at most the
 * budget) is never evicted by its own set. The stored bytes are the cache's own copy (its own unpooled buffer), so an
 * entry never pins a pooled allocation and the budget bounds the memory held, not only the charge.
 */
function docsBlobCache(): DocsBlobCache {
  const slots = new Map<string, BlobSlot>();
  let total = 0;

  const charge = (value: DocsCachedShow): number => {
    const { encoding, b64, text } = value.answer;
    return value.bytes.byteLength + Buffer.byteLength((encoding === 'base64' ? b64 : text) ?? '');
  };

  return {
    get(node, repoKey, blob) {
      const key = docsBlobKey(node, repoKey, blob);
      const slot = slots.get(key);
      if (slot === undefined) return undefined;
      slots.delete(key);
      slots.set(key, slot);
      return slot.value;
    },
    set(node, repoKey, blob, value) {
      const c = charge(value);
      if (c > DOCS_CACHE_BYTES) return;
      const at = docsBlobKey(node, repoKey, blob);
      const old = slots.get(at);
      if (old !== undefined) {
        slots.delete(at);
        total -= old.charge;
      }
      const own = Buffer.allocUnsafeSlow(value.bytes.byteLength);
      own.set(value.bytes);
      slots.set(at, { value: { answer: value.answer, bytes: own }, charge: c });
      total += c;
      while (total > DOCS_CACHE_BYTES) {
        const oldest = slots.keys().next().value as string;
        total -= (slots.get(oldest) as BlobSlot).charge;
        slots.delete(oldest);
      }
    },
    bytes: () => total,
    size: () => slots.size,
  };
}

/** One commit's listing: its repository key, its committed facts by section then path, what it is charged toward the
 *  bound (its committed entries, and at least one), and when
 *  each served ref was last recorded at this commit. Nested maps, so this file builds no key of its own. */
interface ListedCommit {
  repoKey: string;
  files: Map<DocSectionSlug, Map<string, DocsListedFile>>;
  count: number;
  refsAt: Map<string, number>;
}

/** The committed facts of one tree: exactly `{blob, size, kind}` per entry whose `committed` is not `null` (a
 *  draft-only row has no committed facts), copied, so no other field ccd sent rides into the map. */
function listedFiles(tree: DocsTreeOk): { files: Map<DocSectionSlug, Map<string, DocsListedFile>>; count: number } {
  const files = new Map<DocSectionSlug, Map<string, DocsListedFile>>();
  let count = 0;
  for (const e of tree.entries) {
    const c = e.committed;
    if (c === null) continue;
    let inSection = files.get(e.section);
    if (inSection === undefined) {
      inSection = new Map<string, DocsListedFile>();
      files.set(e.section, inSection);
    }
    if (!inSection.has(e.path)) count += 1;
    inSection.set(e.path, { blob: c.blob, size: c.size, kind: c.kind });
  }
  return { files, count };
}

/**
 * The listing map. A record of a commit already held replaces its repository key and files with the new tree's (the
 * count is given back first, so nothing is counted twice), keeps the served refs it had, stamps the new one, and
 * moves the commit to the end. After a record, whole commits go, least recently used first, until the summed count
 * is within `DOCS_LISTING_MAP_ENTRIES`; the commit just recorded is never evicted by its own record. A `lookup` that
 * finds the commit moves it to the end; `servedRefAgeMs` reads without moving.
 */
function docsListingMap(): DocsListingMap {
  const commits = new Map<string, ListedCommit>();
  let total = 0;

  return {
    record(node, tree, nowMs) {
      const key = docsListingKey(node, tree.project, tree.ref.commit);
      const listed = listedFiles(tree);
      const files = listed.files;
      // Every recorded commit is charged at least one toward the bound, so a tree with no committed rows (a
      // doc-less project) is still evictable and the map cannot grow without limit.
      const count = Math.max(1, listed.count);
      const known = commits.get(key);
      const refsAt = known === undefined ? new Map<string, number>() : known.refsAt;
      if (known !== undefined) {
        commits.delete(key);
        total -= known.count;
      }
      refsAt.set(tree.ref.served, nowMs);
      commits.set(key, { repoKey: tree.repo.key, files, count, refsAt });
      total += count;
      while (total > DOCS_LISTING_MAP_ENTRIES && commits.size > 1) {
        const oldest = commits.keys().next().value as string;
        total -= (commits.get(oldest) as ListedCommit).count;
        commits.delete(oldest);
      }
    },
    lookup(node, project, commit, section, path) {
      const key = docsListingKey(node, project, commit);
      const held = commits.get(key);
      if (held === undefined) return undefined;
      commits.delete(key);
      commits.set(key, held);
      const file = held.files.get(section)?.get(path);
      return file === undefined ? undefined : { repoKey: held.repoKey, file };
    },
    servedRefAgeMs(node, project, commit, servedRef, nowMs) {
      const at = commits.get(docsListingKey(node, project, commit))?.refsAt.get(servedRef);
      return at === undefined ? undefined : nowMs - at;
    },
    entries: () => total,
    commits: () => commits.size,
  };
}

/** The draft size map: every entry whose draft carries a string `fp` and a number `size` (a `null` either way is no
 *  size fact, so it is not recorded); a record or a read moves its key to the end; past `DOCS_DRAFT_SIZE_ENTRIES`
 *  the least recently used go. */
function docsDraftSizes(): DocsDraftSizes {
  const sizes = new Map<string, number>();

  return {
    record(node, tree) {
      for (const e of tree.entries) {
        const d = e.draft;
        if (d === null || typeof d.fp !== 'string' || typeof d.size !== 'number') continue;
        const key = docsDraftSizeKey(node, d.fp);
        sizes.delete(key);
        sizes.set(key, d.size);
      }
      while (sizes.size > DOCS_DRAFT_SIZE_ENTRIES) sizes.delete(sizes.keys().next().value as string);
    },
    get(node, fp) {
      const key = docsDraftSizeKey(node, fp);
      const size = sizes.get(key);
      if (size === undefined) return undefined;
      sizes.delete(key);
      sizes.set(key, size);
      return size;
    },
    size: () => sizes.size,
  };
}

/** The index micro-cache: one `{index, atMs}` per node and sections word. A hit needs `0 <= age < DOCS_INDEX_CACHE_MS` (a
 *  clock that went back vouches for nothing, as in `docsCacheVerdict`); `drop` forgets every entry of the node at once. */
function docsIndexCache(): DocsIndexCache {
  const held = new Map<string, Map<DocsSectionsAsk, { index: DocsIndexOk; atMs: number }>>();

  return {
    get(node, sections, nowMs) {
      const e = held.get(node)?.get(sections);
      if (e === undefined) return undefined;
      const ageMs = nowMs - e.atMs;
      if (!(ageMs >= 0 && ageMs < DOCS_INDEX_CACHE_MS)) return undefined;
      return { index: e.index, ageMs };
    },
    set(node, sections, index, nowMs) {
      const of = held.get(node) ?? new Map<DocsSectionsAsk, { index: DocsIndexOk; atMs: number }>();
      of.set(sections, { index, atMs: nowMs });
      held.set(node, of);
    },
    drop(node) {
      held.delete(node);
    },
  };
}

/** The where micro-cache: insertion-ordered `Map` as an LRU (a hit or a write moves its key to the end; past
 *  `DOCS_WHERE_CACHE_ENTRIES` the first key goes). A hit needs `0 <= age < DOCS_WHERE_CACHE_MS`, as the index cache's. */
function docsWhereCache(): DocsWhereCache {
  const held = new Map<string, { answer: DocsWhereOk; atMs: number }>();

  return {
    get(key, nowMs) {
      const e = held.get(key);
      if (e === undefined) return undefined;
      const ageMs = nowMs - e.atMs;
      held.delete(key);
      if (!(ageMs >= 0 && ageMs < DOCS_WHERE_CACHE_MS)) return undefined;
      held.set(key, e);
      return { answer: e.answer, ageMs };
    },
    set(key, answer, nowMs) {
      held.delete(key);
      held.set(key, { answer, atMs: nowMs });
      while (held.size > DOCS_WHERE_CACHE_ENTRIES) held.delete(held.keys().next().value as string);
    },
    size: () => held.size,
  };
}

/** A fresh set of caches for one composition (refinement (i)): nothing here lives at module scope. */
export function docsCaches(): DocsCaches {
  return {
    blobs: docsBlobCache(),
    listing: docsListingMap(),
    draftSizes: docsDraftSizes(),
    index: docsIndexCache(),
    where: docsWhereCache(),
  };
}
