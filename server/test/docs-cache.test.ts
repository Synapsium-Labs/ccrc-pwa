// `server/src/docs/cache.ts`, the native Docs reader's server-side caches (design 2026-10-01, section 6.5, section
// 3.12; W3 refinements (l) and (p)). Task 5 pins the units: M3.13 (every key carries the node: two node values give
// two entries in each cache, and two flights), the blob LRU (charged as BOTH stored representations, LRU not FIFO,
// never a value above the whole budget), the listing map (committed rows only, the three facts copied, whole
// commits evicted by file count, a re-record counted once, the served-ref ages), the draft size map and the index
// micro-cache. Task 6 appends the route-level describe (section 2 row 52, M6.11).
//
// Every bound is read from L1 (`policy.ts`), never typed here. Fixtures carry placeholders only.
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { CcdResult } from '../src/lifecycle.js';
import { docsCaches, type DocsCachedShow } from '../src/docs/cache.js';
import { docsFlights } from '../src/docs/lane.js';
import {
  DOCS_CACHE_BYTES, DOCS_DRAFT_SIZE_ENTRIES, DOCS_INDEX_CACHE_MS, DOCS_LANE_QUEUE, DOCS_LISTING_MAP_ENTRIES,
  DOCS_LISTING_PROVENANCE_MS, docsShowFlightKey, docsTreeFlightKey,
} from '../src/docs/policy.js';
import type { DocsComposition } from '../src/docs/routes.js';
import {
  DOCS_MAX_DOC_BYTES, type DocPin, type DocsEntry, type DocsIndexOk, type DocsShowOk, type DocsTreeOk,
} from '../../shared/docs.js';
import {
  PWA_HEADERS, blocker, committedEntry, docsApp, draftEntry, line, nodeLanes, okRes, scripted, sha256Hex, showLine,
  until,
} from './docsRouteHelpers.js';

const MIB = 1048576;
const REPO = 'a'.repeat(32);
const BLOB = 'b'.repeat(40);
const COMMIT = 'c'.repeat(40);
const MAIN = 'refs/remotes/origin/main';
const WS = 'refs/heads/ws/a';

/** A 40-hex commit or blob from an index: distinct per `i`. */
const hex40 = (i: number): string => i.toString(16).padStart(40, '0');
/** A 64-hex fingerprint from an index: distinct per `i`. */
const hex64 = (i: number): string => i.toString(16).padStart(64, '0');

/** An ok utf8 show answer carrying `text` (its `size` the text's UTF-8 length). */
function textAnswer(text: string): DocsShowOk {
  return {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: 'x.md',
    size: Buffer.byteLength(text), sha256: 'd'.repeat(64), encoding: 'utf8', text,
    commit: COMMIT, blob: BLOB, mode: '100644', onRef: 'contains',
  };
}

/** A cached show whose answer carries `text` and whose decoded bytes are `bytes`. */
function shown(bytes: Uint8Array, text = ''): DocsCachedShow {
  return { answer: textAnswer(text), bytes };
}

/** A committed listing row; `extra` rides beside the three facts, as an unknown key from ccd would. */
function committedRow(path: string, blob: string, size: number | null, kind: 'file' | 'symlink' = 'file'): DocsEntry {
  return { section: 'specs', path, committed: { kind, blob, size, extra: 1 } as DocsEntry['committed'], draft: null };
}

/** A draft-only row: no committed facts, a draft with `fp` and `size` as given. */
function draftRow(path: string, fp: string | null, size: number | null): DocsEntry {
  return {
    section: 'specs', path, committed: null,
    draft: { state: 'untracked', kind: 'file', size, fp, trust: 'hash' },
  };
}

/** A complete ok tree of `project` at `commit`, served from `served`, with `entries`. */
function treeOf(commit: string, served: string, entries: DocsEntry[], project = 'demo', repoKey = REPO): DocsTreeOk {
  return {
    v: 1, verb: 'docs-tree', ok: true, elapsedMs: 5, project,
    repo: { key: repoKey, objectFormat: 'sha1', shallow: false },
    github: { state: 'named', slug: 'example-org/example-repo' },
    ref: {
      requested: null, served, name: 'main', side: 'origin', commit, via: 'default:origin-head', tried: [],
      relation: 'equal', counterpart: null,
    },
    mainCheckout: { path: '/tmp/example', branch: 'main', head: commit },
    sections: [], entries, unlisted: { count: 0, byReason: {} },
    drafts: { state: 'none', branch: 'main', skipped: [] },
    freshness: { remote: 'origin', trackedRef: MAIN, stamp: null, fetchHead: null },
  };
}

/** A tree of `n` committed file rows (`f<i>.md`) at `commit`. */
function bigTree(commit: string, n: number): DocsTreeOk {
  const entries: DocsEntry[] = [];
  for (let i = 0; i < n; i += 1) entries.push(committedRow(`f${i}.md`, BLOB, 10));
  return treeOf(commit, MAIN, entries);
}

/** An ok index naming `project`. */
function indexOf(project: string): DocsIndexOk {
  return {
    v: 1, verb: 'docs-index', ok: true, elapsedMs: 2, unlisted: 0, duplicates: [],
    projects: [{ project, state: 'ready', github: { state: 'none' } }],
  };
}

const live = (): AbortSignal => new AbortController().signal;

describe('docs caches — every key carries the node (spec 2026-10-01 M3.13, section 3.12)', () => {
  it('blob cache: the same (repoKey, blob) under two nodes is two entries, each answering its own value', () => {
    const { blobs } = docsCaches();
    const one = shown(new Uint8Array(3), 'one');
    const two = shown(new Uint8Array(3), 'two');
    blobs.set('n1', REPO, BLOB, one);
    blobs.set('n2', REPO, BLOB, two);
    expect(blobs.size()).toBe(2);
    expect(blobs.get('n1', REPO, BLOB)?.answer).toBe(one.answer);
    expect(blobs.get('n2', REPO, BLOB)?.answer).toBe(two.answer);
  });

  it('listing map: the same tree under two nodes is two commits, and a lookup under a node never recorded misses', () => {
    const { listing } = docsCaches();
    const tree = treeOf(COMMIT, MAIN, [committedRow('x.md', BLOB, 7)]);
    listing.record('n1', tree, 1000);
    expect(listing.lookup('n2', 'demo', COMMIT, 'specs', 'x.md')).toBeUndefined();
    expect(listing.servedRefAgeMs('n2', 'demo', COMMIT, MAIN, 1000)).toBeUndefined();
    listing.record('n2', tree, 1000);
    expect(listing.commits()).toBe(2);
    expect(listing.entries()).toBe(2);
  });

  it('draft sizes: one fingerprint under two nodes keeps two sizes', () => {
    const { draftSizes } = docsCaches();
    const fp = hex64(1);
    draftSizes.record('n1', treeOf(COMMIT, MAIN, [draftRow('d.md', fp, 5)]));
    draftSizes.record('n2', treeOf(COMMIT, MAIN, [draftRow('d.md', fp, 7)]));
    expect(draftSizes.size()).toBe(2);
    expect(draftSizes.get('n1', fp)).toBe(5);
    expect(draftSizes.get('n2', fp)).toBe(7);
  });

  it('index micro-cache: one node\'s index is not another\'s', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 0);
    expect(index.get('n2', 'base', 1)).toBeUndefined();
    expect(index.get('n1', 'base', 1)?.index.projects[0].project).toBe('a');
  });

  it('single-flight: the same tree or show under two nodes starts two flights; the same node twice starts one', () => {
    const flights = docsFlights();
    const b = blocker<number>();
    void flights.join(docsTreeFlightKey('n1', 'demo', null, 0, 'base'), live(), () => b.exec());
    void flights.join(docsTreeFlightKey('n2', 'demo', null, 0, 'base'), live(), () => b.exec());
    void flights.join(docsTreeFlightKey('n1', 'demo', null, 0, 'base'), live(), () => b.exec());
    expect(b.started()).toBe(2);
    const pin: DocPin = { kind: 'committed', commit: COMMIT, servedRef: MAIN, section: 'specs', path: 'x.md' };
    void flights.join(docsShowFlightKey('n1', 'demo', pin, 100), live(), () => b.exec());
    void flights.join(docsShowFlightKey('n2', 'demo', pin, 100), live(), () => b.exec());
    expect(b.started()).toBe(4);
    expect(flights.size()).toBe(4);
  });

  it('each docsCaches() call is its own set: nothing is shared at module scope', () => {
    const a = docsCaches();
    const b = docsCaches();
    a.blobs.set('n1', REPO, BLOB, shown(new Uint8Array(1)));
    a.listing.record('n1', treeOf(COMMIT, MAIN, [committedRow('x.md', BLOB, 1)]), 0);
    a.draftSizes.record('n1', treeOf(COMMIT, MAIN, [draftRow('d.md', hex64(1), 1)]));
    a.index.set('n1', 'base', indexOf('a'), 0);
    expect(b.blobs.size()).toBe(0);
    expect(b.listing.commits()).toBe(0);
    expect(b.draftSizes.size()).toBe(0);
    expect(b.index.get('n1', 'base', 1)).toBeUndefined();
  });
});

describe('docs caches — the committed blob LRU (section 6.5; refinement (l))', () => {
  const one = new Uint8Array(MIB);

  it('65 values of 1 MiB stay within DOCS_CACHE_BYTES: the first is evicted, the second kept', () => {
    const { blobs } = docsCaches();
    for (let i = 0; i < 65; i += 1) blobs.set('n1', REPO, hex40(i), shown(one));
    expect(blobs.bytes()).toBeLessThanOrEqual(DOCS_CACHE_BYTES);
    expect(blobs.bytes()).toBe(64 * MIB);
    expect(blobs.size()).toBe(64);
    expect(blobs.get('n1', REPO, hex40(0))).toBeUndefined();
    expect(blobs.get('n1', REPO, hex40(1))).toBeDefined();
    expect(blobs.get('n1', REPO, hex40(64))).toBeDefined();
  });

  it('LRU, not FIFO: a get on the second before the 65th set keeps it, and the third goes instead', () => {
    const { blobs } = docsCaches();
    for (let i = 0; i < 64; i += 1) blobs.set('n1', REPO, hex40(i), shown(one));
    expect(blobs.get('n1', REPO, hex40(0))).toBeDefined();
    blobs.set('n1', REPO, hex40(64), shown(one));
    expect(blobs.get('n1', REPO, hex40(0))).toBeDefined();
    expect(blobs.get('n1', REPO, hex40(1))).toBeUndefined();
    expect(blobs.get('n1', REPO, hex40(2))).toBeDefined();
  });

  it('a value charged exactly the budget is stored and evicts everything else', () => {
    const { blobs } = docsCaches();
    blobs.set('n1', REPO, hex40(1), shown(new Uint8Array(10)));
    blobs.set('n1', REPO, hex40(2), shown(new Uint8Array(DOCS_CACHE_BYTES - 4), 'abcd'));
    expect(blobs.size()).toBe(1);
    expect(blobs.bytes()).toBe(DOCS_CACHE_BYTES);
    expect(blobs.get('n1', REPO, hex40(2))).toBeDefined();
  });

  it('a value of DOCS_CACHE_BYTES + 1 in bytes alone is never stored and evicts nothing', () => {
    const { blobs } = docsCaches();
    blobs.set('n1', REPO, hex40(1), shown(new Uint8Array(10)));
    blobs.set('n1', REPO, hex40(2), shown(new Uint8Array(DOCS_CACHE_BYTES + 1)));
    expect(blobs.size()).toBe(1);
    expect(blobs.bytes()).toBe(10);
    expect(blobs.get('n1', REPO, hex40(2))).toBeUndefined();
    expect(blobs.get('n1', REPO, hex40(1))).toBeDefined();
  });

  it('the text counts toward the charge: bytes of budget - 4 and 5 bytes of text are never stored', () => {
    const { blobs } = docsCaches();
    blobs.set('n1', REPO, hex40(1), shown(new Uint8Array(10)));
    blobs.set('n1', REPO, hex40(2), shown(new Uint8Array(DOCS_CACHE_BYTES - 4), 'abcde'));
    expect(blobs.size()).toBe(1);
    expect(blobs.bytes()).toBe(10);
  });

  it('a value whose utf8 text is n bytes (and n decoded bytes) is charged 2n, by byte length, not by length', () => {
    const { blobs } = docsCaches();
    const text = 'é'.repeat(3);
    blobs.set('n1', REPO, BLOB, shown(new Uint8Array(Buffer.from(text, 'utf8')), text));
    expect(blobs.bytes()).toBe(12);
  });

  it('a base64 answer is charged its decoded bytes plus its b64 text', () => {
    const { blobs } = docsCaches();
    const answer: DocsShowOk = {
      v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: 'x.png',
      size: 4, sha256: 'd'.repeat(64), encoding: 'base64', b64: 'AAECAw==', commit: COMMIT, blob: BLOB,
      mode: '100644', onRef: 'contains',
    };
    blobs.set('n1', REPO, BLOB, { answer, bytes: new Uint8Array([0, 1, 2, 3]) });
    expect(blobs.bytes()).toBe(12);
  });

  it('re-setting a key replaces its charge, never adds to it', () => {
    const { blobs } = docsCaches();
    blobs.set('n1', REPO, BLOB, shown(new Uint8Array(10)));
    blobs.set('n1', REPO, hex40(1), shown(new Uint8Array(5)));
    blobs.set('n1', REPO, BLOB, shown(new Uint8Array(20)));
    expect(blobs.size()).toBe(2);
    expect(blobs.bytes()).toBe(25);
    expect(blobs.get('n1', REPO, BLOB)?.bytes.byteLength).toBe(20);
  });
});

describe('docs caches — the listing map (section 6.5; refinement (l))', () => {
  it('records committed rows only, copying exactly {blob, size, kind}; a listed null size stays null', () => {
    const { listing } = docsCaches();
    const tree = treeOf(COMMIT, MAIN, [
      committedRow('x.md', BLOB, null),
      committedRow('link.md', hex40(9), 12, 'symlink'),
      draftRow('new.md', hex64(1), 3),
    ]);
    listing.record('n1', tree, 1000);
    expect(listing.entries()).toBe(2);
    expect(listing.commits()).toBe(1);
    expect(listing.lookup('n1', 'demo', COMMIT, 'specs', 'x.md'))
      .toEqual({ repoKey: REPO, file: { blob: BLOB, size: null, kind: 'file' } });
    expect(listing.lookup('n1', 'demo', COMMIT, 'specs', 'link.md'))
      .toEqual({ repoKey: REPO, file: { blob: hex40(9), size: 12, kind: 'symlink' } });
    expect(listing.lookup('n1', 'demo', COMMIT, 'specs', 'new.md')).toBeUndefined();
    expect(listing.lookup('n1', 'demo', COMMIT, 'plans', 'x.md')).toBeUndefined();
    expect(listing.lookup('n1', 'b', COMMIT, 'specs', 'x.md')).toBeUndefined();
  });

  it('11 trees of 5000 committed rows: at most DOCS_LISTING_MAP_ENTRIES, 10 commits, the first evicted', () => {
    const { listing } = docsCaches();
    for (let i = 0; i < 11; i += 1) listing.record('n1', bigTree(hex40(i), 5000), 0);
    expect(listing.entries()).toBeLessThanOrEqual(DOCS_LISTING_MAP_ENTRIES);
    expect(listing.entries()).toBe(50000);
    expect(listing.commits()).toBe(10);
    expect(listing.lookup('n1', 'demo', hex40(0), 'specs', 'f0.md')).toBeUndefined();
    expect(listing.lookup('n1', 'demo', hex40(1), 'specs', 'f0.md')).toBeDefined();
    expect(listing.lookup('n1', 'demo', hex40(10), 'specs', 'f0.md')).toBeDefined();
  });

  it('LRU by commit: a lookup on the first before the 11th record keeps it, and the second goes instead', () => {
    const { listing } = docsCaches();
    for (let i = 0; i < 10; i += 1) listing.record('n1', bigTree(hex40(i), 5000), 0);
    expect(listing.lookup('n1', 'demo', hex40(0), 'specs', 'f0.md')).toBeDefined();
    listing.record('n1', bigTree(hex40(10), 5000), 0);
    expect(listing.lookup('n1', 'demo', hex40(0), 'specs', 'f0.md')).toBeDefined();
    expect(listing.lookup('n1', 'demo', hex40(1), 'specs', 'f0.md')).toBeUndefined();
    expect(listing.commits()).toBe(10);
  });

  it('a commit alone above the bound is kept by its own record (the newest is never evicted)', () => {
    const { listing } = docsCaches();
    listing.record('n1', bigTree(hex40(1), 10), 0);
    listing.record('n1', bigTree(hex40(2), DOCS_LISTING_MAP_ENTRIES + 1), 0);
    expect(listing.commits()).toBe(1);
    expect(listing.entries()).toBe(DOCS_LISTING_MAP_ENTRIES + 1);
    expect(listing.lookup('n1', 'demo', hex40(2), 'specs', 'f0.md')).toBeDefined();
  });

  it('re-recording a known commit counts its rows once and stamps each served ref; ages are nowMs - recordedAt', () => {
    const { listing } = docsCaches();
    const rows = [committedRow('x.md', BLOB, 7), committedRow('y.md', hex40(3), 8)];
    listing.record('n1', treeOf(COMMIT, MAIN, rows), 1000);
    listing.record('n1', treeOf(COMMIT, WS, rows), 1100);
    expect(listing.entries()).toBe(2);
    expect(listing.commits()).toBe(1);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, MAIN, 1500)).toBe(500);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, WS, 1500)).toBe(400);
    listing.record('n1', treeOf(COMMIT, MAIN, rows), 1400);
    expect(listing.entries()).toBe(2);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, MAIN, 1500)).toBe(100);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, WS, 1500)).toBe(400);
  });

  it('a re-record takes the new tree\'s repository key and rows', () => {
    const { listing } = docsCaches();
    listing.record('n1', treeOf(COMMIT, MAIN, [committedRow('x.md', BLOB, 7)]), 0);
    listing.record('n1', treeOf(COMMIT, MAIN, [committedRow('z.md', BLOB, 9)], 'demo', 'e'.repeat(32)), 0);
    expect(listing.entries()).toBe(1);
    expect(listing.lookup('n1', 'demo', COMMIT, 'specs', 'x.md')).toBeUndefined();
    expect(listing.lookup('n1', 'demo', COMMIT, 'specs', 'z.md'))
      .toEqual({ repoKey: 'e'.repeat(32), file: { blob: BLOB, size: 9, kind: 'file' } });
  });

  it('servedRefAgeMs: 599999 at t0 + 599999; an unrecorded ref or commit is undefined', () => {
    const { listing } = docsCaches();
    listing.record('n1', treeOf(COMMIT, MAIN, [committedRow('x.md', BLOB, 7)]), 5000);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, MAIN, 5000 + 599999)).toBe(599999);
    expect(listing.servedRefAgeMs('n1', 'demo', COMMIT, WS, 5000)).toBeUndefined();
    expect(listing.servedRefAgeMs('n1', 'demo', hex40(1), MAIN, 5000)).toBeUndefined();
  });

  it('a commit with no committed rows is charged at least one: DOCS_LISTING_MAP_ENTRIES + 1 of them evict the oldest', () => {
    const { listing } = docsCaches();
    for (let i = 0; i <= DOCS_LISTING_MAP_ENTRIES; i += 1) listing.record('n1', treeOf(hex40(i), MAIN, []), i);
    expect(listing.commits()).toBe(DOCS_LISTING_MAP_ENTRIES);
    expect(listing.entries()).toBeLessThanOrEqual(DOCS_LISTING_MAP_ENTRIES);
    expect(listing.servedRefAgeMs('n1', 'demo', hex40(0), MAIN, 0)).toBeUndefined();
    expect(listing.servedRefAgeMs('n1', 'demo', hex40(1), MAIN, 1)).toBe(0);
    expect(listing.servedRefAgeMs('n1', 'demo', hex40(DOCS_LISTING_MAP_ENTRIES), MAIN, DOCS_LISTING_MAP_ENTRIES)).toBe(0);
  });
});

describe('docs caches — the draft size map (section 6.5, section 3.12)', () => {
  /** One tree whose `n` draft rows carry fingerprints `hex64(from) ..`, each its index as its size. */
  const drafts = (from: number, n: number): DocsTreeOk => {
    const rows: DocsEntry[] = [];
    for (let i = from; i < from + n; i += 1) rows.push(draftRow(`d${i}.md`, hex64(i), i));
    return treeOf(COMMIT, MAIN, rows);
  };

  it('10001 distinct fingerprints keep DOCS_DRAFT_SIZE_ENTRIES; the first is gone, the last kept', () => {
    const { draftSizes } = docsCaches();
    draftSizes.record('n1', drafts(0, DOCS_DRAFT_SIZE_ENTRIES + 1));
    expect(draftSizes.size()).toBe(DOCS_DRAFT_SIZE_ENTRIES);
    expect(draftSizes.get('n1', hex64(0))).toBeUndefined();
    expect(draftSizes.get('n1', hex64(1))).toBe(1);
    expect(draftSizes.get('n1', hex64(DOCS_DRAFT_SIZE_ENTRIES))).toBe(DOCS_DRAFT_SIZE_ENTRIES);
  });

  it('LRU: a get on the first before one more record keeps it, and the second goes instead', () => {
    const { draftSizes } = docsCaches();
    draftSizes.record('n1', drafts(0, DOCS_DRAFT_SIZE_ENTRIES));
    expect(draftSizes.get('n1', hex64(0))).toBe(0);
    draftSizes.record('n1', drafts(DOCS_DRAFT_SIZE_ENTRIES, 1));
    expect(draftSizes.get('n1', hex64(0))).toBe(0);
    expect(draftSizes.get('n1', hex64(1))).toBeUndefined();
  });

  it('a draft whose fp or size is null, and a committed-only row, record nothing; a listed 0 is a size', () => {
    const { draftSizes } = docsCaches();
    draftSizes.record('n1', treeOf(COMMIT, MAIN, [
      draftRow('a.md', null, 5), draftRow('b.md', hex64(2), null), committedRow('c.md', BLOB, 4),
      draftRow('e.md', hex64(3), 0),
    ]));
    expect(draftSizes.size()).toBe(1);
    expect(draftSizes.get('n1', hex64(2))).toBeUndefined();
    expect(draftSizes.get('n1', hex64(3))).toBe(0);
  });
});

describe('docs caches — the index micro-cache (section 6.5)', () => {
  it('a hit carries its age until DOCS_INDEX_CACHE_MS; at the bound it is gone', () => {
    const { index } = docsCaches();
    const ix = indexOf('a');
    index.set('n1', 'base', ix, 1000);
    expect(index.get('n1', 'base', 1000)).toEqual({ index: ix, ageMs: 0 });
    expect(index.get('n1', 'base', 1000 + DOCS_INDEX_CACHE_MS - 1)).toEqual({ index: ix, ageMs: DOCS_INDEX_CACHE_MS - 1 });
    expect(index.get('n1', 'base', 1000 + DOCS_INDEX_CACHE_MS)).toBeUndefined();
  });

  it('a clock that went back vouches for nothing', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 1000);
    expect(index.get('n1', 'base', 999)).toBeUndefined();
  });

  it('drop forgets the node at once and leaves every other node; a set after it is a fresh entry', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 0);
    index.set('n2', 'base', indexOf('b'), 0);
    index.drop('n1');
    expect(index.get('n1', 'base', 1)).toBeUndefined();
    expect(index.get('n2', 'base', 1)?.index.projects[0].project).toBe('b');
    index.set('n1', 'base', indexOf('c'), 10);
    expect(index.get('n1', 'base', 10)).toEqual({ index: indexOf('c'), ageMs: 0 });
  });

  // The sections word is part of the key (spec 2026-12-03 section 3.2, N13): an index read with six sections is never
  // served as the seven-section one, nor the reverse.
  it('an index cached under base is not a hit for v3', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 0);
    expect(index.get('n1', 'v3', 1)).toBeUndefined();
    expect(index.get('n1', 'base', 1)?.index.projects[0].project).toBe('a');
  });

  it('an index cached under v3 is not a hit for base', () => {
    const { index } = docsCaches();
    index.set('n1', 'v3', indexOf('a'), 0);
    expect(index.get('n1', 'base', 1)).toBeUndefined();
    expect(index.get('n1', 'v3', 1)?.index.projects[0].project).toBe('a');
  });

  it('the two words of one node hold two entries, each keeping its own index', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 0);
    index.set('n1', 'v3', indexOf('b'), 0);
    expect(index.get('n1', 'base', 1)?.index.projects[0].project).toBe('a');
    expect(index.get('n1', 'v3', 1)?.index.projects[0].project).toBe('b');
  });

  it('drop(node) clears both words of that node and leaves another node', () => {
    const { index } = docsCaches();
    index.set('n1', 'base', indexOf('a'), 0);
    index.set('n1', 'v3', indexOf('b'), 0);
    index.set('n2', 'v3', indexOf('c'), 0);
    index.drop('n1');
    expect(index.get('n1', 'base', 1)).toBeUndefined();
    expect(index.get('n1', 'v3', 1)).toBeUndefined();
    expect(index.get('n2', 'v3', 1)?.index.projects[0].project).toBe('c');
  });
});

describe('docs caches at the routes — row 52 and M6.11 (section 6.5; refinements (k) and (l))', () => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    for (const app of apps.splice(0)) await app.close();
  });

  const C2 = 'e'.repeat(40);
  const TEXT = Buffer.from('# a\n', 'utf8');

  /** A committed file GET of `path` at `commit`, served from `MAIN`. */
  const committedUrl = (path: string, commit = COMMIT): string =>
    `/api/docs/demo/file?commit=${commit}&servedRef=${encodeURIComponent(MAIN)}&section=specs&path=${encodeURIComponent(path)}`;

  /** The pin a `docs-show` argv names, read back from its flags. */
  function pinOf(argv: readonly string[]): DocPin {
    const flag = (name: string): string => argv[argv.indexOf(name) + 1] ?? '';
    return argv.includes('--commit')
      ? { kind: 'committed', commit: flag('--commit'), servedRef: flag('--ref'), section: 'specs', path: flag('--path') }
      : {
        kind: 'draft', branch: flag('--draft-branch'), head: flag('--head'), section: 'specs', path: flag('--path'),
        fp: flag('--fingerprint'),
      };
  }

  /**
   * One app over a scripted world: `docs-tree` answers `world.tree` (or waits on `held` while `world.holdTrees`);
   * `docs-show` answers a valid show of the pin its argv names, with `world.bytes`' bytes for that path (default
   * `TEXT`) under `world.blobs`' blob (default `BLOB`), or ccd's `absent-path` while `world.showFails`.
   */
  async function scene(): Promise<{
    app: FastifyInstance; docs: DocsComposition; shows: () => number; clock: { ms: number };
    world: { tree: DocsTreeOk; bytes: Map<string, Uint8Array>; blobs: Map<string, string>; showFails: boolean;
      holdTrees: boolean };
    held: ReturnType<typeof blocker<CcdResult>>;
  }> {
    const clock = { ms: 1000 };
    const world = {
      tree: treeOf(COMMIT, MAIN, [committedEntry('a.md', BLOB, TEXT.byteLength)]),
      bytes: new Map<string, Uint8Array>(), blobs: new Map<string, string>(), showFails: false, holdTrees: false,
    };
    const held = blocker<CcdResult>();
    const rec = scripted((argv) => {
      if (argv[0] === 'docs-tree') return world.holdTrees ? held.exec() : okRes(line(world.tree));
      if (world.showFails) return okRes(line({ v: 1, verb: 'docs-show', ok: false, elapsedMs: 1, failure: 'absent-path' }));
      const pin = pinOf(argv);
      return okRes(showLine(pin, world.bytes.get(pin.path) ?? TEXT, { blob: world.blobs.get(pin.path) ?? BLOB }));
    });
    const { app, docs } = await docsApp({ run: rec.run, nowMs: () => clock.ms });
    apps.push(app);
    return { app, docs, shows: () => rec.calls.filter((argv) => argv[0] === 'docs-show').length, clock, world, held };
  }

  const get = (app: FastifyInstance, url: string) => app.inject({ url, headers: PWA_HEADERS });

  it('row 52: a second committed GET costs zero execs and is marked from: cache, onRef: contains, with no mode', async () => {
    const { app, shows } = await scene();
    expect((await get(app, '/api/docs/demo/tree')).statusCode).toBe(200);
    const first = await get(app, committedUrl('a.md'));
    expect(first.json()).toMatchObject({ ok: true, from: 'ccd', show: { mode: '100644' } });
    expect(shows()).toBe(1);
    const second = await get(app, committedUrl('a.md'));
    expect(second.statusCode).toBe(200);
    expect(shows()).toBe(1);
    const hit = second.json();
    expect(hit).toMatchObject({ ok: true, contentClass: 'markdown', from: 'cache' });
    expect(hit.show).toMatchObject({ onRef: 'contains', elapsedMs: 0, commit: COMMIT, blob: BLOB, path: 'a.md' });
    expect(Object.hasOwn(hit.show, 'mode')).toBe(false);
    expect(hit.show.b64).toBe(first.json().show.b64);
  });

  it('row 52: the same blob under a new commit, and under a new path, costs zero execs and answers that commit and path', async () => {
    const { app, shows, world } = await scene();
    await get(app, '/api/docs/demo/tree');
    await get(app, committedUrl('a.md'));
    expect(shows()).toBe(1);
    world.tree = treeOf(C2, MAIN, [committedEntry('a.md', BLOB, TEXT.byteLength), committedEntry('b.md', BLOB, TEXT.byteLength)]);
    await get(app, '/api/docs/demo/tree?ref=main');
    const moved = await get(app, committedUrl('a.md', C2));
    const renamed = await get(app, committedUrl('b.md', C2));
    expect(shows()).toBe(1);
    expect(moved.json()).toMatchObject({ from: 'cache', show: { commit: C2, path: 'a.md', blob: BLOB } });
    expect(renamed.json()).toMatchObject({ from: 'cache', show: { commit: C2, path: 'b.md', blob: BLOB } });
  });

  it('row 52: a draft always execs', async () => {
    const { app, shows, world } = await scene();
    const fp = sha256Hex(TEXT);
    world.tree = treeOf(COMMIT, MAIN, [draftEntry('d.md', fp, TEXT.byteLength)]);
    await get(app, '/api/docs/demo/tree');
    const url = `/api/docs/demo/file?branch=ws%2Fa&head=${COMMIT}&section=specs&path=d.md&fp=${fp}`;
    for (let i = 0; i < 2; i += 1) expect((await get(app, url)).json()).toMatchObject({ ok: true, from: 'ccd' });
    expect(shows()).toBe(2);
  });

  it('M6.11: a failure is never cached; the success after it is', async () => {
    const { app, shows, world } = await scene();
    await get(app, '/api/docs/demo/tree');
    world.showFails = true;
    expect((await get(app, committedUrl('a.md'))).statusCode).toBe(404);
    world.showFails = false;
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'ccd' });
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'cache' });
    expect(shows()).toBe(2);
  });

  it('M6.11: a served ref recorded DOCS_LISTING_PROVENANCE_MS ago vouches for nothing: ccd again', async () => {
    const { app, shows, clock } = await scene();
    await get(app, '/api/docs/demo/tree');
    await get(app, committedUrl('a.md'));
    clock.ms = 1000 + DOCS_LISTING_PROVENANCE_MS - 1;
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'cache' });
    expect(shows()).toBe(1);
    clock.ms = 1000 + DOCS_LISTING_PROVENANCE_MS;
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'ccd' });
    expect(shows()).toBe(2);
  });

  it('M6.11: with no listing entry the answer is served but not cached; after the tree it fills, then hits', async () => {
    const { app, shows } = await scene();
    for (let i = 0; i < 2; i += 1) expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'ccd' });
    expect(shows()).toBe(2);
    await get(app, '/api/docs/demo/tree');
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'ccd' });
    expect((await get(app, committedUrl('a.md'))).json()).toMatchObject({ from: 'cache' });
    expect(shows()).toBe(3);
  });

  it('the listing\'s blob rides the ask: a show answering another blob is 502 malformed-answer {why: pin}, never cached', async () => {
    const { app, shows, world } = await scene();
    await get(app, '/api/docs/demo/tree');
    world.blobs.set('a.md', 'd'.repeat(40));
    for (let i = 0; i < 2; i += 1) {
      const res = await get(app, committedUrl('a.md'));
      expect(res.statusCode).toBe(502);
      expect(res.json()).toStrictEqual({ ok: false, failure: 'malformed-answer', why: 'pin' });
    }
    expect(shows()).toBe(2);
  });

  it('refinement (l): a symlink entry sharing a cached file\'s blob never hits and never fills', async () => {
    const { app, shows, world } = await scene();
    world.tree = treeOf(COMMIT, MAIN, [
      committedEntry('a.md', BLOB, TEXT.byteLength), committedEntry('link.md', BLOB, TEXT.byteLength, 'symlink'),
    ]);
    await get(app, '/api/docs/demo/tree');
    await get(app, committedUrl('a.md'));
    expect(shows()).toBe(1);
    for (let i = 0; i < 2; i += 1) expect((await get(app, committedUrl('link.md'))).json()).toMatchObject({ from: 'ccd' });
    expect(shows()).toBe(3);
  });

  it('M6.11: the blob LRU evicts at DOCS_CACHE_BYTES, least recently used first', async () => {
    const { app, docs, shows, world } = await scene();
    const size = DOCS_MAX_DOC_BYTES;
    const charge = size + Buffer.byteLength(Buffer.alloc(size).toString('base64'));
    const fits = Math.floor(DOCS_CACHE_BYTES / charge);
    const names = Array.from({ length: fits + 2 }, (_, i) => `f${i}.md`);
    names.forEach((name, i) => {
      world.bytes.set(name, Buffer.alloc(size, i + 1));
      world.blobs.set(name, hex40(i + 1));
    });
    world.tree = treeOf(COMMIT, MAIN, names.map((name, i) => committedEntry(name, hex40(i + 1), size)));
    await get(app, '/api/docs/demo/tree');
    for (const name of names.slice(0, fits)) await get(app, committedUrl(name));
    expect(shows()).toBe(fits);
    expect(nodeLanes(docs).caches.blobs.size()).toBe(fits);
    expect((await get(app, committedUrl('f0.md'))).json()).toMatchObject({ from: 'cache' });
    expect((await get(app, committedUrl(names[fits]!))).json()).toMatchObject({ from: 'ccd' });
    expect(nodeLanes(docs).caches.blobs.bytes()).toBeLessThanOrEqual(DOCS_CACHE_BYTES);
    expect((await get(app, committedUrl('f1.md'))).json()).toMatchObject({ from: 'ccd' });
    expect((await get(app, committedUrl('f0.md'))).json()).toMatchObject({ from: 'cache' });
    expect(shows()).toBe(fits + 2);
  });

  it('refinement (k): a cache hit is served under a full read lane, before any flight or lane', async () => {
    const { app, docs, shows, world, held } = await scene();
    await get(app, '/api/docs/demo/tree');
    await get(app, committedUrl('a.md'));
    world.holdTrees = true;
    const trees = ['x', 'y'].map((ref) => get(app, `/api/docs/demo/tree?ref=${ref}`));
    await until(() => held.started() === 2, 'two held tree execs');
    const lane = nodeLanes(docs).read;
    const queued = Array.from({ length: DOCS_LANE_QUEUE }, (_, i) => get(app, committedUrl(`q${i}.md`)));
    await until(() => lane.load().queued === DOCS_LANE_QUEUE, 'a full queue');
    const hit = await get(app, committedUrl('a.md'));
    expect(hit.statusCode).toBe(200);
    expect(hit.json()).toMatchObject({ from: 'cache' });
    expect(shows()).toBe(1);
    await app.close();
    held.release(0, okRes(line(world.tree)));
    held.release(1, okRes(line(world.tree)));
    await Promise.all([...trees, ...queued]);
  });
});

describe('T11 review 3-2: the blob cache holds and charges only the verified content', () => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    for (const app of apps.splice(0)) await app.close();
  });

  const url = (path: string): string =>
    `/api/docs/demo/file?commit=${COMMIT}&servedRef=${encodeURIComponent(MAIN)}&section=specs&path=${encodeURIComponent(path)}`;

  /** One app whose `docs-show` answers `answers[path]` (a ccd line built per pin), and whose tree lists `rows`. */
  async function world(rows: DocsEntry[], answer: (pin: DocPin) => string) {
    const rec = scripted((argv) => {
      if (argv[0] === 'docs-tree') return okRes(line(treeOf(COMMIT, MAIN, rows)));
      const flag = (name: string): string => argv[argv.indexOf(name) + 1] ?? '';
      return okRes(answer({ kind: 'committed', commit: flag('--commit'), servedRef: flag('--ref'), section: 'specs', path: flag('--path') }));
    });
    const { app, docs } = await docsApp({ run: rec.run });
    apps.push(app);
    await app.inject({ url: '/api/docs/demo/tree', headers: PWA_HEADERS });
    return { app, blobs: nodeLanes(docs).caches.blobs, node: docs.lanes.primary };
  }

  it('an empty file whose show answer carries a large unknown key: the entry holds no such key', async () => {
    const empty = new Uint8Array(0);
    const { app, blobs, node } = await world([committedEntry('e.md', BLOB, null)], (pin) =>
      showLine(pin, empty, { blob: BLOB, encoding: 'utf8', text: '', b64: undefined, junk: 'x'.repeat(2_500_000) }));
    const res = await app.inject({ url: url('e.md'), headers: PWA_HEADERS });
    expect(res.statusCode).toBe(200);
    const held = blobs.get(node, REPO, BLOB);
    expect(held).toBeDefined();
    expect(Object.keys(held!.answer).sort()).toStrictEqual(['encoding', 'sha256', 'size', 'text']);
    expect(blobs.bytes()).toBe(0);
  });

  it('a non-empty file with an unknown key: the charge is the bytes plus the one content field held', async () => {
    const body = Buffer.from('# a\n', 'utf8');
    const { app, blobs, node } = await world([committedEntry('a.md', BLOB, null)], (pin) =>
      showLine(pin, body, { blob: BLOB, encoding: 'utf8', text: '# a\n', b64: undefined, junk: 'x'.repeat(1_000_000) }));
    await app.inject({ url: url('a.md'), headers: PWA_HEADERS });
    const held = blobs.get(node, REPO, BLOB)!;
    expect(Object.keys(held.answer).sort()).toStrictEqual(['encoding', 'sha256', 'size', 'text']);
    expect(blobs.bytes()).toBe(body.byteLength + Buffer.byteLength('# a\n'));
  });

  it('a base64 answer with a stray text: "" is charged bytes plus its b64 length, and holds no text', async () => {
    const body = Buffer.alloc(1_000_000, 0x61);
    const { app, blobs, node } = await world([committedEntry('b.md', BLOB, body.byteLength)], (pin) =>
      showLine(pin, body, { blob: BLOB, text: '' }));
    expect((await app.inject({ url: url('b.md'), headers: PWA_HEADERS })).statusCode).toBe(200);
    const held = blobs.get(node, REPO, BLOB)!;
    expect(Object.hasOwn(held.answer, 'text')).toBe(false);
    expect(held.answer.b64!.length).toBe(1_333_336);
    expect(blobs.bytes()).toBe(2_333_336);
    expect((await app.inject({ url: url('b.md'), headers: PWA_HEADERS })).json()).toMatchObject({ from: 'cache' });
  });
});

describe('FR1 review F9: a stored entry owns its bytes', () => {
  it('a small pooled source is stored as the cache\'s own copy: its buffer is exactly its length, and the source is not shared', () => {
    const src = Buffer.from('hello docs');
    expect(src.buffer.byteLength).toBeGreaterThan(src.byteLength);
    const { blobs } = docsCaches();
    const value = shown(src, 'hello docs');
    blobs.set('n', REPO, BLOB, value);
    const got = blobs.get('n', REPO, BLOB)!;
    expect(got.bytes.buffer.byteLength).toBe(got.bytes.byteLength);
    expect(Buffer.from(got.bytes).toString('utf8')).toBe('hello docs');
    expect(blobs.bytes()).toBe(src.byteLength + Buffer.byteLength('hello docs'));
    src.fill(0x7a);
    expect(Buffer.from(got.bytes).toString('utf8')).toBe('hello docs');
  });
});

// W96 2.6 (spec 2026-12-03 section 5.1): the programme micro-cache and the ledger scan memo. Appended, with its own imports.
import {
  DOCS_PROGRAMME_CACHE_ENTRIES, DOCS_PROGRAMME_CACHE_MS, DOCS_PROGRAMME_SCAN_MEMO, DOCS_WHERE_CACHE_ENTRIES, DOCS_WHERE_CACHE_MS,
} from '../src/docs/policy.js';
import type { DocsProgrammeOk, DocsWhereOk } from '../../shared/docs.js';
import type { LedgerScan } from '../src/docs/ledgerScan.js';

describe('W96: the programme micro-cache and the ledger scan memo', () => {
  const answer = (slug: string) => ({ slug }) as unknown as DocsProgrammeOk;
  const scan = (n: number): LedgerScan => ({ refs: [], keyHeading: false, capped: false, steps: n });

  it('a programme hit carries its age until DOCS_PROGRAMME_CACHE_MS (30 s); at the bound it is gone', () => {
    expect(DOCS_PROGRAMME_CACHE_MS).toBe(30000);
    const { programme } = docsCaches();
    programme.set('k', answer('a'), 1000);
    expect(programme.get('k', 1000 + DOCS_PROGRAMME_CACHE_MS - 1)).toEqual({ answer: answer('a'), ageMs: DOCS_PROGRAMME_CACHE_MS - 1 });
    expect(programme.get('k', 1000 + DOCS_PROGRAMME_CACHE_MS)).toBeUndefined();
    expect(programme.size()).toBe(0);
  });

  it('a clock that went back vouches for nothing', () => {
    const { programme } = docsCaches();
    programme.set('k', answer('a'), 1000);
    expect(programme.get('k', 999)).toBeUndefined();
  });

  it('holds at most DOCS_PROGRAMME_CACHE_ENTRIES (64), least recently used out first', () => {
    expect(DOCS_PROGRAMME_CACHE_ENTRIES).toBe(64);
    const { programme } = docsCaches();
    for (let i = 0; i < DOCS_PROGRAMME_CACHE_ENTRIES; i++) programme.set(`k${i}`, answer(`s${i}`), 0);
    expect(programme.get('k0', 1)).toBeDefined();
    programme.set('extra', answer('x'), 0);
    expect(programme.size()).toBe(DOCS_PROGRAMME_CACHE_ENTRIES);
    expect(programme.get('k1', 1)).toBeUndefined();
    expect(programme.get('k0', 1)).toBeDefined();
  });

  it('the where cache keeps its own bounds (256 answers for 30 s), apart from the programme cache', () => {
    const { where, programme } = docsCaches();
    for (let i = 0; i < DOCS_PROGRAMME_CACHE_ENTRIES + 1; i++) where.set(`w${i}`, {} as DocsWhereOk, 0);
    expect(where.size()).toBe(DOCS_PROGRAMME_CACHE_ENTRIES + 1);
    for (let i = 0; i < DOCS_WHERE_CACHE_ENTRIES + 1; i++) where.set(`v${i}`, {} as DocsWhereOk, 0);
    expect(where.size()).toBe(DOCS_WHERE_CACHE_ENTRIES);
    expect(where.get('v256', DOCS_WHERE_CACHE_MS - 1)).toBeDefined();
    expect(programme.size()).toBe(0);
  });

  it('the scan memo holds one scan per blob, at most DOCS_PROGRAMME_SCAN_MEMO (16), least recently used out first, with no age', () => {
    expect(DOCS_PROGRAMME_SCAN_MEMO).toBe(16);
    const { ledgerScans } = docsCaches();
    for (let i = 0; i < DOCS_PROGRAMME_SCAN_MEMO; i++) ledgerScans.set(`b${i}`, scan(i));
    expect(ledgerScans.get('b0')).toEqual(scan(0));
    ledgerScans.set('b-new', scan(99));
    expect(ledgerScans.size()).toBe(DOCS_PROGRAMME_SCAN_MEMO);
    expect(ledgerScans.get('b1')).toBeUndefined();
    expect(ledgerScans.get('b0')).toEqual(scan(0));
    expect(ledgerScans.get('b-new')).toEqual(scan(99));
  });

  it('two compositions share nothing', () => {
    const a = docsCaches();
    const b = docsCaches();
    a.programme.set('k', answer('a'), 0);
    a.ledgerScans.set('b', scan(1));
    expect(b.programme.get('k', 0)).toBeUndefined();
    expect(b.ledgerScans.get('b')).toBeUndefined();
  });
});
