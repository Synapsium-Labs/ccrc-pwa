// `server/src/docs/policy.ts`, the native Docs reader's L1 file (design 2026-10-01, section 1's policy row): pure
// decisions that W3's routes and hooks apply and never re-decide. Each task of wave 2 appends its own describes.
//
// Task 2: section 2 row 53's L1 half (`DOCS_FAILURE_HTTP` exhaustive, the `refreshDue` table), M3.9
// (`fetchBranchFor`), M3.10 (`refreshDue` exists only on an ok tree, is false for a local ref, and keeps section
// 2 (g)'s stale and floor rules), the `Retry-After` verdict (spec refinement (p)), the two qualified prefixes
// derived from L0 (refinement (q)), and the file's L1 purity scan (its ring by imports; Task 8's ring guard in
// `single-definition.test.ts` is the cross-file half of M7.10).
//
// The status table below is HAND-TRANSCRIBED from the spec's tables (section 2 (i) and section 3.7), never derived
// from `DOCS_FAILURE_HTTP`: a table read back from the code would agree with any mistake in it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOCS_FAILURE_HTTP, DOCS_CAPS_UNKNOWN_RETRY_AFTER_S, DOCS_REF_PREFIXES, docsRetryAfterSeconds, docsRefTarget,
  fetchBranchFor, refreshDue, docsTreeEcho,
} from '../src/docs/policy.js';
import { DOCS_FAILURES } from '../../shared/docs.js';
import type { DocsFailure, DocsFailureBody, DocsFetchFailure, DocsTreeOk } from '../../shared/docs.js';

/** Section 2 (i)'s tables in their order, then section 3.7's four added words. The Argument group's status is its
 *  heading ("Argument (400; ...)"); every other row names its own. 58 rows. */
const SPEC_STATUS: readonly (readonly [word: string, status: number])[] = [
  // Argument (400).
  ['bad-project', 400], ['bad-ref', 400], ['bad-commit', 400], ['bad-section', 400], ['bad-path', 400],
  ['bad-fingerprint', 400],
  // Repository.
  ['unknown-project', 404], ['not-a-git-repo', 422], ['linked-worktree', 422], ['shared-repo', 422],
  ['partial-clone', 422], ['repo-unreadable', 502],
  // Refs.
  ['no-default-branch', 404], ['unresolved-ref', 404], ['ref-not-commit', 422],
  // Objects and paths.
  ['unknown-commit', 404], ['not-a-commit', 422], ['object-missing', 502], ['absent-path', 404], ['not-a-file', 422],
  ['symlink-in-path', 422], ['too-large', 413], ['too-many-entries', 413], ['unreadable-path', 502],
  // Draft pins (show).
  ['worktree-gone', 409], ['ambiguous-worktree', 409], ['untrusted-worktree', 422], ['worktree-moved', 409],
  ['draft-changed', 409],
  // Range reads (X2 P1.2).
  ['snapshot-gone', 409], ['range-too-large', 413], ['prepare-busy', 503],
  // Outside folders (X2 P2.3): each the closest analogue among the words above.
  ['bad-label', 400], ['unknown-folder', 404], ['label-exists', 409], ['absent', 404], ['not-a-directory', 422],
  ['foreign-owner', 422], ['protected', 422], ['unreadable', 502],
  // Fetch.
  ['remote-absent', 422], ['remote-branch-absent', 404], ['fetch-auth-failed', 502], ['fetch-rejected-objects', 502],
  ['fetch-transport', 502], ['ref-locked', 409], ['fetch-too-soon', 429], ['fetch-timeout', 504], ['fetch-failed', 502],
  // ccd generic.
  ['git-failed', 502], ['git-timeout', 504], ['helper-unavailable', 503], ['helper-failed', 502],
  // Server-only.
  ['unsupported', 501], ['caps-unknown', 503], ['not-granted', 501], ['link-failed', 503], ['link-timeout', 504],
  ['docs-busy', 503], ['ccd-timeout', 504], ['ccd-killed', 502], ['ccd-fault', 502], ['answer-overflow', 502],
  ['malformed-answer', 502], ['unknown-failure', 502],
  // Section 3.7 (the HTTP layer).
  ['foreign-request', 403], ['bad-query', 400], ['raster-mismatch', 422], ['response-type-refused', 500],
  // The outside-folder reads' sign-in gate (X2 P2.3): the account gate's own statuses for the same two words.
  ['auth-off', 501], ['unauthenticated', 401],
  // The programme read (W96, design 2026-12-03 section 5.3): a bad slug is a 400; a programme or ledger that is not there a
  // 404; a programme whose home is another project a 409; a ledger over the cap a 413; a read that could not be measured 503.
  ['bad-programme', 400], ['no-such-programme', 404], ['no-ledger', 404], ['programme-elsewhere', 409],
  ['ledger-too-large', 413], ['programme-unmeasured', 503],
];

describe('DOCS_FAILURE_HTTP (row 53, L1 half): every word has the status the spec gives it', () => {
  const words = SPEC_STATUS.map(([w]) => w);

  // W96: the programme read's six words took the table from 71 words to 77.
  it('the transcribed table is whole: 77 distinct words, exactly the vocabulary, in both directions', () => {
    expect(SPEC_STATUS).toHaveLength(77);
    expect(new Set(words).size, 'a word transcribed twice').toBe(77);
    expect([...words].sort()).toEqual(Object.keys(DOCS_FAILURES).sort());
  });

  it('the policy table holds exactly the vocabulary: no word missing, no extra key', () => {
    expect(Object.keys(DOCS_FAILURE_HTTP).sort()).toEqual(Object.keys(DOCS_FAILURES).sort());
  });

  it.each(SPEC_STATUS)("'%s' answers %i", (word, status) => {
    expect(DOCS_FAILURE_HTTP[word as DocsFailure]).toBe(status);
  });

  it('every status is a failure status: success is 200 only, so no 2xx and no 3xx (section 3.7)', () => {
    // 401 joined with the outside-folder sign-in gate's `unauthenticated` (X2 P2.3).
    const FAILURE_STATUSES = [400, 401, 403, 404, 409, 413, 422, 429, 500, 501, 502, 503, 504];
    for (const [word, status] of Object.entries(DOCS_FAILURE_HTTP)) {
      expect(FAILURE_STATUSES, `${word} answers ${status}`).toContain(status);
    }
  });

  it('ref-locked is a 409 of its own, never folded into the 502 of a failed fetch (section 3.7)', () => {
    expect(DOCS_FAILURE_HTTP['ref-locked']).toBe(409);
    expect(DOCS_FAILURE_HTTP['fetch-failed']).toBe(502);
  });
});

describe('docsRetryAfterSeconds: the Retry-After header, or none (spec refinement (p))', () => {
  const body = (failure: DocsFailure, extra: Partial<DocsFailureBody> = {}): DocsFailureBody =>
    ({ ok: false, failure, ...extra });

  it('caps-unknown answers 5 s (section 3.7: 503, Retry-After: 5)', () => {
    expect(DOCS_CAPS_UNKNOWN_RETRY_AFTER_S).toBe(5);
    expect(docsRetryAfterSeconds(body('caps-unknown'))).toBe(5);
  });

  it.each([[2000, 2], [5000, 5], [2001, 3]])('docs-busy with retryAfterMs %i answers %i s, rounded up', (ms, s) => {
    expect(docsRetryAfterSeconds(body('docs-busy', { lane: 'read', retryAfterMs: ms }))).toBe(s);
  });

  it('docs-busy without retryAfterMs answers null: no header, never a guessed wait', () => {
    expect(docsRetryAfterSeconds(body('docs-busy', { lane: 'fetch' }))).toBeNull();
  });

  it("fetch-too-soon's wait rides its body only (section 2 (i) names no header), and ref-locked has none", () => {
    expect(docsRetryAfterSeconds(body('fetch-too-soon', { retryAfterMs: 4000 }))).toBeNull();
    expect(docsRetryAfterSeconds(body('ref-locked', { lockAgeMs: 1000 }))).toBeNull();
  });

  it('every other word answers null even when its body carries a retryAfterMs', () => {
    for (const word of Object.keys(DOCS_FAILURES) as DocsFailure[]) {
      if (word === 'caps-unknown' || word === 'docs-busy') continue;
      expect(docsRetryAfterSeconds(body(word, { retryAfterMs: 2000 })), word).toBeNull();
    }
  });
});

describe('the qualified prefixes are derived from L0, and docsRefTarget reads a ref spec (refinement (q))', () => {
  it('DOCS_REF_PREFIXES is the local prefix, then the origin prefix', () => {
    expect(DOCS_REF_PREFIXES).toEqual(['refs/heads/', 'refs/remotes/origin/']);
  });

  it.each([
    [{ kind: 'bare', name: 'main' }, { side: 'bare', branch: 'main' }],
    [{ kind: 'bare', name: 'ws/a' }, { side: 'bare', branch: 'ws/a' }],
    [{ kind: 'qualified', ref: 'refs/heads/main' }, { side: 'local', branch: 'main' }],
    [{ kind: 'qualified', ref: 'refs/heads/ws/a' }, { side: 'local', branch: 'ws/a' }],
    [{ kind: 'qualified', ref: 'refs/remotes/origin/b' }, { side: 'origin', branch: 'b' }],
    [{ kind: 'qualified', ref: 'refs/remotes/origin/a/b' }, { side: 'origin', branch: 'a/b' }],
  ] as const)('%j targets %j', (spec, target) => {
    expect(docsRefTarget(spec)).toEqual(target);
  });

  it('refuses a qualified spec in neither grammar rather than guessing a side', () => {
    // `parseDocsRef` never builds one; a hand-built spec is a caller's bug, so it throws instead of answering.
    expect(() => docsRefTarget({ kind: 'qualified', ref: 'refs/tags/v1' })).toThrow(/neither qualified prefix/);
  });
});

describe('fetchBranchFor (M3.9): what a refresh fetches for the requested ref (section 3.4, section 2 (g) Flow)', () => {
  it('null (the default view) fetches with no --branch', () => {
    expect(fetchBranchFor(null)).toEqual({ kind: 'fetch', branch: null });
  });

  it.each([
    [{ kind: 'bare', name: 'b' }, 'b'],
    [{ kind: 'bare', name: 'ws/a' }, 'ws/a'],
    [{ kind: 'qualified', ref: 'refs/remotes/origin/b' }, 'b'],
    [{ kind: 'qualified', ref: 'refs/remotes/origin/a/b' }, 'a/b'],
  ] as const)('%j fetches --branch %s', (spec, branch) => {
    expect(fetchBranchFor(spec)).toEqual({ kind: 'fetch', branch });
  });

  it('a local ref is skipped, local-ref: a fetch cannot move it', () => {
    expect(fetchBranchFor({ kind: 'qualified', ref: 'refs/heads/b' })).toEqual({ kind: 'skipped', why: 'local-ref' });
    expect(fetchBranchFor({ kind: 'qualified', ref: 'refs/heads/ws/a' })).toEqual({ kind: 'skipped', why: 'local-ref' });
  });
});

describe('refreshDue (M3.10, row 53 L1 half): section 2 (g) "Stale on open", exactly', () => {
  type Stamp = NonNullable<DocsTreeOk['freshness']['stamp']>;
  const SHA = 'a'.repeat(40);
  /** A minimal ok tree, valid by type, placeholders only: the default view of `demo`, origin present, never fetched. */
  const BASE: DocsTreeOk = {
    v: 1, verb: 'docs-tree', ok: true, elapsedMs: 1, project: 'demo',
    repo: { key: 'b'.repeat(32), objectFormat: 'sha1', shallow: false },
    github: { state: 'none' },
    ref: {
      requested: null, served: 'refs/remotes/origin/main', name: 'main', side: 'origin', commit: SHA,
      via: 'default:origin-head', tried: [], relation: 'equal', counterpart: null,
    },
    mainCheckout: { path: '/srv/demo', branch: 'main', head: SHA },
    sections: [],
    entries: [],
    unlisted: { count: 0, byReason: {} },
    drafts: { state: 'none', branch: 'main', skipped: [] },
    freshness: { remote: 'origin', trackedRef: 'refs/remotes/origin/main', stamp: null, fetchHead: null },
  };
  const treeWith = (o: { requested?: string | null; remote?: 'origin' | null; stamp?: Stamp | null }): DocsTreeOk => ({
    ...BASE,
    ref: { ...BASE.ref, requested: o.requested !== undefined ? o.requested : BASE.ref.requested },
    freshness: {
      ...BASE.freshness,
      remote: o.remote !== undefined ? o.remote : BASE.freshness.remote,
      stamp: o.stamp !== undefined ? o.stamp : BASE.freshness.stamp,
    },
  });
  const stampAt = (lastOutcome: Stamp['lastOutcome'], attemptAgeMs: number): Stamp => ({
    okAgeMs: lastOutcome === 'ok' ? attemptAgeMs : null, attemptAgeMs, lastOutcome,
    okCommit: lastOutcome === 'ok' ? SHA : null,
  });

  /** Every outcome a stamp can record, and the wait the spec gives it. Typed by the vocabulary, so a new
   *  `DocsFetchFailure` does not compile here until it is placed. */
  const WAIT: Record<'ok' | DocsFetchFailure, 'stale' | 'floor'> = {
    'ok': 'stale',
    'remote-branch-absent': 'stale',
    'fetch-timeout': 'floor',
    'fetch-rejected-objects': 'floor',
    'fetch-auth-failed': 'floor',
    'ref-locked': 'floor',
    'fetch-transport': 'floor',
    'fetch-failed': 'floor',
  };
  // The spec's numbers, written out: 600 000 (DOCS_STALE_MS) and 60 000 (DOCS_RETRY_FLOOR_MS).
  const BOUNDARY = { stale: 600000, floor: 60000 } as const;

  it.each([
    ['a local ref with no stamp', false, treeWith({ requested: 'refs/heads/main', stamp: null })],
    ['a local ref with a long-stale stamp', false,
      treeWith({ requested: 'refs/heads/ws/a', stamp: stampAt('ok', 6000000) })],
    ['no origin remote, no stamp', false, treeWith({ remote: null, stamp: null })],
    ['no origin remote, a long-stale stamp', false,
      treeWith({ remote: null, stamp: stampAt('fetch-transport', 6000000) })],
    ['the default view, never fetched', true, treeWith({ requested: null, stamp: null })],
    ['a bare ref, never fetched', true, treeWith({ requested: 'main', stamp: null })],
    ['a bare ref that merely contains the local prefix, never fetched', true,
      treeWith({ requested: 'ws/refs/heads/a', stamp: null })],
    ['an origin ref, never fetched', true, treeWith({ requested: 'refs/remotes/origin/main', stamp: null })],
  ] as const)('%s: due %s', (_what, due, tree) => {
    expect(refreshDue(tree)).toBe(due);
  });

  const BOUNDARY_ROWS = (Object.keys(WAIT) as ('ok' | DocsFetchFailure)[]).flatMap((outcome) => {
    const edge = BOUNDARY[WAIT[outcome]];
    return [[outcome, edge - 1, false], [outcome, edge, true]] as const;
  });

  it.each(BOUNDARY_ROWS)("a last outcome of '%s' attempted %i ms ago is due: %s", (outcome, age, due) => {
    expect(refreshDue(treeWith({ stamp: stampAt(outcome, age) }))).toBe(due);
  });

  it.each([
    ['a bare ref', 'ws/a'],
    ['an origin ref', 'refs/remotes/origin/ws/a'],
  ] as const)('%s keeps the same stale and floor boundaries as the default view', (_what, requested) => {
    expect(refreshDue(treeWith({ requested, stamp: stampAt('ok', 599999) }))).toBe(false);
    expect(refreshDue(treeWith({ requested, stamp: stampAt('ok', 600000) }))).toBe(true);
    expect(refreshDue(treeWith({ requested, stamp: stampAt('fetch-transport', 59999) }))).toBe(false);
    expect(refreshDue(treeWith({ requested, stamp: stampAt('fetch-transport', 60000) }))).toBe(true);
  });

  it('exists only on an ok tree: a failure body is a compile error (checked by typecheck-tests)', () => {
    const failure: DocsFailureBody = { ok: false, failure: 'unresolved-ref' };
    // Never called: the proof is the compile error below, which `typecheck-tests` reds on if it disappears (TS2578).
    const wouldCall = (): boolean =>
      // @ts-expect-error -- refreshDue takes DocsTreeOk only, so an unresolved ref can never be due.
      refreshDue(failure);
    expect(typeof wouldCall).toBe('function');
  });
});

describe('policy.ts is L1: pure, and imports shared/docs.ts alone (M7.10, this file\'s half)', () => {
  const SRC = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'docs', 'policy.ts'), 'utf8');
  /** Comments blanked, positions preserved (`coord-caps-policy.test.ts`'s helper): the file's header names what it
   *  refuses, and prose is not code. */
  const code = (): string => SRC
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

  it('the scan is over real code, not an empty string', () => {
    expect(code()).toContain('export const DOCS_FAILURE_HTTP');
    expect(code().replace(/\s/g, '').length).toBeGreaterThan(400);
  });

  it('has no clock and no timer', () => {
    expect(code()).not.toMatch(/\bDate\s*\.\s*now\s*\(|\bnew\s+Date\b|\bperformance\s*\.\s*now/);
    expect(code()).not.toMatch(/\bset(?:Timeout|Interval|Immediate)\b/);
  });

  it('has no node builtin, no require, no dynamic import and no Buffer', () => {
    expect(code()).not.toMatch(/(['"])node:/);
    expect(code()).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    expect(code()).not.toMatch(/\bBuffer\b/);
  });

  it('has no fastify, no reply and no console: an L1 verdict neither answers HTTP nor logs', () => {
    expect(code()).not.toMatch(/fastify/i);
    expect(code()).not.toMatch(/\breply\b/);
    expect(code()).not.toMatch(/\bconsole\b/);
  });

  it('every import specifier is ../../../shared/docs.js, and there is at least one', () => {
    const specifiers = [...code().matchAll(/\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3/g)]
      .map((m) => m[2] ?? m[4]);
    expect(specifiers.length, 'no import found: the scan is over nothing').toBeGreaterThan(0);
    for (const s of specifiers) expect(s).toBe('../../../shared/docs.js');
  });
});

// ===== Task 3: the API query, :project and refresh-body parsers, and request provenance =====
// M3.4's L1 half (section 3.4 "Parameter rules", refinement (n)) and section 3.8's three provenance clauses
// (refinement (o)). W3's `docs-routes.test.ts` carries M3.4's other half: the same refusals reach no exec. Every
// expected body below is written out by hand from the spec; none is read back from `policy.ts`.
//
// This task's imports sit here, beside its describes, rather than in the block at the top: everything above keeps
// its line number, and Task 2's W2-T2-M14 row cites `docs-policy.test.ts(242,7)`. ES module imports are hoisted, so
// placement changes nothing at run time.
import type { IncomingHttpHeaders } from 'node:http';
import {
  docsProvenance, parseDocsApiQuery, parseDocsProjectParam, parseDocsRefreshBody,
  type DocsApiRoute, type DocsHeaderBag,
} from '../src/docs/policy.js';
import { DOCS_REQUEST_HEADER, DOCS_REQUEST_HEADER_VALUE, docsApi, type DocPin } from '../../shared/docs.js';

/** A query decoded as Fastify's default parser decodes it (fast-querystring 1.1.2, measured in W1's ledger, Task 5):
 *  form-style, so a bare `+` is a space and `%2B` a plus, and a repeated key folds to an array of its values. */
function form(search: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    const had = Object.hasOwn(out, key) ? out[key] : undefined;
    out[key] = had === undefined ? value : Array.isArray(had) ? [...had, value] : [had, value];
  }
  return out;
}

const T3_COMMIT = 'a'.repeat(40);
const T3_HEAD = 'b'.repeat(40);
const T3_FP = 'c'.repeat(64);
/** A complete committed pin and a complete draft pin, in docsApi's key order. */
const COMMITTED_Q = `commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&section=specs&path=a.md`;
const DRAFT_Q = `branch=ws/a&head=${T3_HEAD}&section=plans&path=dir/b.md&fp=${T3_FP}`;
const COMMITTED_PIN: DocPin =
  { kind: 'committed', commit: T3_COMMIT, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'a.md' };
const DRAFT_PIN: DocPin =
  { kind: 'draft', branch: 'ws/a', head: T3_HEAD, section: 'plans', path: 'dir/b.md', fp: T3_FP };

const badQuery = (why: 'unknown' | 'repeated' | 'pin-shape' | 'body', key?: string): DocsFailureBody =>
  key === undefined ? { ok: false, failure: 'bad-query', why } : { ok: false, failure: 'bad-query', key, why };
const refusal = (failure: DocsFailure): DocsFailureBody => ({ ok: false, failure });

describe('parseDocsApiQuery (M3.4, L1 half): a docs API query, parsed or refused before any exec', () => {
  type Row = readonly [what: string, route: DocsApiRoute, search: string, want: unknown];
  const ROWS: readonly Row[] = [
    // projects: no query keys at all.
    ['projects, no keys', 'projects', '', { ok: true, req: { route: 'projects' } }],
    ['projects, an unknown key', 'projects', 'x=1', badQuery('unknown', 'x')],
    ['projects, ref (only the tree takes one)', 'projects', 'ref=main', badQuery('unknown', 'ref')],
    // tree: ref, bare or qualified.
    ['tree, no ref: the default view', 'tree', '', { ok: true, req: { route: 'tree', ref: null } }],
    ['tree, a bare ref', 'tree', 'ref=main', { ok: true, req: { route: 'tree', ref: { kind: 'bare', name: 'main' } } }],
    ['tree, a local qualified ref', 'tree', 'ref=refs/heads/main',
      { ok: true, req: { route: 'tree', ref: { kind: 'qualified', ref: 'refs/heads/main' } } }],
    ['tree, an origin qualified ref', 'tree', 'ref=refs/remotes/origin/ws/a',
      { ok: true, req: { route: 'tree', ref: { kind: 'qualified', ref: 'refs/remotes/origin/ws/a' } } }],
    ['tree, a repeated ref', 'tree', 'ref=a&ref=b', badQuery('repeated', 'ref')],
    ['tree, an empty ref', 'tree', 'ref=', refusal('bad-ref')],
    ['tree, a ref starting with a dash', 'tree', 'ref=-x', refusal('bad-ref')],
    ['tree, a ref with ..', 'tree', 'ref=a..b', refusal('bad-ref')],
    ['tree, a node key (section 3.12 reserves it)', 'tree', 'node=a', badQuery('unknown', 'node')],
    ['tree, a node key beside a good ref', 'tree', 'ref=main&node=a', badQuery('unknown', 'node')],
    // file: a whole pin of one kind.
    ['file, a complete committed pin', 'file', COMMITTED_Q, { ok: true, req: { route: 'file', pin: COMMITTED_PIN } }],
    ['file, a complete draft pin', 'file', DRAFT_Q, { ok: true, req: { route: 'file', pin: DRAFT_PIN } }],
    ['file, a committed pin in another key order', 'file',
      `path=a.md&section=specs&servedRef=refs/remotes/origin/main&commit=${T3_COMMIT}`,
      { ok: true, req: { route: 'file', pin: COMMITTED_PIN } }],
    ['file, a committed pin served from a local ref', 'file',
      `commit=${T3_COMMIT}&servedRef=refs/heads/main&section=specs&path=a.md`,
      { ok: true, req: { route: 'file', pin: { ...COMMITTED_PIN, servedRef: 'refs/heads/main' } } }],
    ['file, a complete committed pin plus branch: mixed', 'file', `${COMMITTED_Q}&branch=main`, badQuery('pin-shape')],
    ['file, a complete draft pin plus commit: mixed', 'file', `${DRAFT_Q}&commit=${T3_COMMIT}`, badQuery('pin-shape')],
    ['file, commit and branch only: mixed and incomplete', 'file',
      `commit=${T3_COMMIT}&branch=main&section=specs&path=a.md`, badQuery('pin-shape')],
    ['file, a committed pin missing path', 'file',
      `commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&section=specs`, badQuery('pin-shape')],
    ['file, a committed pin missing section', 'file',
      `commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&path=a.md`, badQuery('pin-shape')],
    ['file, a committed pin missing servedRef', 'file', `commit=${T3_COMMIT}&section=specs&path=a.md`,
      badQuery('pin-shape')],
    ['file, a draft pin missing fp', 'file', `branch=ws/a&head=${T3_HEAD}&section=plans&path=dir/b.md`,
      badQuery('pin-shape')],
    ['file, no pin keys at all', 'file', 'section=specs&path=a.md', badQuery('pin-shape')],
    ['file, no keys at all', 'file', '', badQuery('pin-shape')],
    // Keys the server derives or reserves are unknown, never ignored.
    ['file, a client size', 'file', `${COMMITTED_Q}&size=1`, badQuery('unknown', 'size')],
    ['file, a client maxBytes', 'file', `${COMMITTED_Q}&maxBytes=1`, badQuery('unknown', 'maxBytes')],
    ['file, a node key', 'file', `${COMMITTED_Q}&node=a`, badQuery('unknown', 'node')],
    ['file, a ref key (the pin carries servedRef)', 'file', `${COMMITTED_Q}&ref=main`, badQuery('unknown', 'ref')],
    // Value faults, one at a time.
    ['file, a bare servedRef (qualified only: it is ref.served)', 'file',
      `commit=${T3_COMMIT}&servedRef=main&section=specs&path=a.md`, refusal('bad-ref')],
    ['file, a qualified draft branch (bare only)', 'file',
      `branch=refs/heads/main&head=${T3_HEAD}&section=plans&path=dir/b.md&fp=${T3_FP}`, refusal('bad-ref')],
    ['file, a short commit', 'file', 'commit=abc&servedRef=refs/remotes/origin/main&section=specs&path=a.md',
      refusal('bad-commit')],
    ['file, an upper-case commit', 'file',
      `commit=${'A'.repeat(40)}&servedRef=refs/remotes/origin/main&section=specs&path=a.md`, refusal('bad-commit')],
    ['file, a short head', 'file', `branch=ws/a&head=abc&section=plans&path=dir/b.md&fp=${T3_FP}`,
      refusal('bad-commit')],
    ['file, an unknown section', 'file',
      `commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&section=notes&path=a.md`, refusal('bad-section')],
    ['file, a short fp', 'file', `branch=ws/a&head=${T3_HEAD}&section=plans&path=dir/b.md&fp=abc`,
      refusal('bad-fingerprint')],
    ['file, a 40-hex fp (a fingerprint is 64)', 'file',
      `branch=ws/a&head=${T3_HEAD}&section=plans&path=dir/b.md&fp=${'c'.repeat(40)}`, refusal('bad-fingerprint')],
    // Precedence: unknown > repeated > pin-shape > values, values in ccd's argv order.
    ['precedence: an unknown key beats a repeated one', 'tree', 'zz=1&ref=a&ref=b', badQuery('unknown', 'zz')],
    ['precedence: the first unknown key in code-unit order, not arrival order', 'tree', 'zz=1&aa=1',
      badQuery('unknown', 'aa')],
    ['precedence: a repeated key beats pin-shape', 'file', 'commit=a&commit=b&branch=x', badQuery('repeated', 'commit')],
    ["precedence: the first repeated key in the route's key order, not arrival order", 'file',
      `path=a.md&path=b.md&commit=${T3_COMMIT}&commit=${T3_COMMIT}`, badQuery('repeated', 'commit')],
    ['precedence: pin-shape beats a bad value', 'file',
      `commit=abc&servedRef=refs/remotes/origin/main&section=specs&path=a.md&head=${T3_HEAD}`, badQuery('pin-shape')],
    ['precedence: committed, commit before path', 'file',
      'commit=abc&servedRef=refs/remotes/origin/main&section=specs&path=../a.md', refusal('bad-commit')],
    ['precedence: committed, servedRef before section', 'file',
      `commit=${T3_COMMIT}&servedRef=main&section=notes&path=a.md`, refusal('bad-ref')],
    ['precedence: committed, section before path', 'file',
      `commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&section=notes&path=../a.md`, refusal('bad-section')],
    ['precedence: draft, branch before head', 'file',
      `branch=refs/heads/main&head=abc&section=plans&path=dir/b.md&fp=${T3_FP}`, refusal('bad-ref')],
    ['precedence: draft, head before fp', 'file', `branch=ws/a&head=abc&section=plans&path=dir/b.md&fp=abc`,
      refusal('bad-commit')],
    ['precedence: draft, path before fp', 'file', `branch=ws/a&head=${T3_HEAD}&section=plans&path=a//b.md&fp=abc`,
      refusal('bad-path')],
  ];

  it.each(ROWS)('%s', (_what, route, search, want) => {
    expect(parseDocsApiQuery(route, form(search))).toStrictEqual(want);
  });

  it.each([
    ['a parent step', '../a.md'],
    ['an empty component', 'a//b.md'],
    ['a trailing slash', 'a/'],
    ['an empty path', ''],
    ['a format character (U+202E)', '‮.md'],
  ])('file, %s in path is bad-path', (_what, bad) => {
    const search = new URLSearchParams(
      { commit: T3_COMMIT, servedRef: 'refs/remotes/origin/main', section: 'specs', path: bad }).toString();
    expect(parseDocsApiQuery('file', form(search))).toStrictEqual(refusal('bad-path'));
  });

  const ROUND_TRIP_PATHS = ['a b.md', 'a+b.md', 'c%d.md', 'dir/e.md', 'café/ü.md'];

  it.each(ROUND_TRIP_PATHS)('docsApi.file round-trips the path %j, committed and draft', (p) => {
    for (const pin of [{ ...COMMITTED_PIN, path: p }, { ...DRAFT_PIN, path: p }] satisfies DocPin[]) {
      const search = new URL(docsApi.file('demo', pin), 'http://example.invalid').search;
      expect(parseDocsApiQuery('file', form(search))).toStrictEqual({ ok: true, req: { route: 'file', pin } });
    }
  });

  it('docsApi.tree round-trips a bare and a qualified ref', () => {
    for (const ref of [{ kind: 'bare', name: 'ws/a' }, { kind: 'qualified', ref: 'refs/remotes/origin/main' }] as const) {
      const search = new URL(docsApi.tree('demo', ref), 'http://example.invalid').search;
      expect(parseDocsApiQuery('tree', form(search))).toStrictEqual({ ok: true, req: { route: 'tree', ref } });
    }
  });

  it('a hand-typed bare + arrives as a space (form decoding), so it names a different path: documented, not refused', () => {
    expect(parseDocsApiQuery('file', form(`commit=${T3_COMMIT}&servedRef=refs/remotes/origin/main&section=specs&path=a+b.md`)))
      .toStrictEqual({ ok: true, req: { route: 'file', pin: { ...COMMITTED_PIN, path: 'a b.md' } } });
  });

  it('reads own keys only: a null-prototype record parses, an inherited key is no key', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { ref: 'main' });
    expect(parseDocsApiQuery('tree', bare)).toStrictEqual(
      { ok: true, req: { route: 'tree', ref: { kind: 'bare', name: 'main' } } });
    const inherited = Object.create({ ref: 'main' }) as Record<string, unknown>;
    expect(parseDocsApiQuery('tree', inherited)).toStrictEqual({ ok: true, req: { route: 'tree', ref: null } });
  });
});

describe('parseDocsProjectParam: a :project failing the grammar is bad-project (section 3.4)', () => {
  it.each(['demo', 'a.b_c-1', '_x', 'x'.repeat(100)])('%j is a project', (p) => {
    expect(parseDocsProjectParam(p)).toStrictEqual({ ok: true, project: p });
  });

  it.each([
    ['a leading dash', '-x'], ['dot-dot', '..'], ['dot', '.'], ['a leading dot', '.a'], ['empty', ''],
    ['a slash', 'a/b'], ['101 characters', 'x'.repeat(101)], ['an array', ['demo']], ['undefined', undefined],
    ['a number', 7],
  ])('%s is bad-project', (_what, p) => {
    expect(parseDocsProjectParam(p)).toStrictEqual(refusal('bad-project'));
  });
});

describe('parseDocsRefreshBody: exactly {ref, reason} (section 3.4, refinement (n))', () => {
  it.each([
    [{ ref: null, reason: 'auto' }, { ref: null, reason: 'auto' }],
    [{ ref: 'main', reason: 'manual' }, { ref: { kind: 'bare', name: 'main' }, reason: 'manual' }],
    [{ reason: 'auto', ref: 'refs/heads/ws/a' }, { ref: { kind: 'qualified', ref: 'refs/heads/ws/a' }, reason: 'auto' }],
  ])('%j parses', (body, req) => {
    expect(parseDocsRefreshBody(body)).toStrictEqual({ ok: true, req });
  });

  it.each([
    ['a string (Fastify parses text/plain too)', 'x'],
    ['an empty array', []],
    ['an array holding a good body', [{ ref: null, reason: 'auto' }]],
    ['null', null],
    ['a number', 7],
    ['a boolean', true],
    ['undefined (no body)', undefined],
  ])('%s is bad-query body', (_what, body) => {
    expect(parseDocsRefreshBody(body)).toStrictEqual(badQuery('body'));
  });

  it.each([
    ['an empty object: ref is checked first', {}, badQuery('body', 'ref')],
    ['ref missing', { reason: 'auto' }, badQuery('body', 'ref')],
    ['reason missing', { ref: null }, badQuery('body', 'reason')],
    ['an extra key', { ref: null, reason: 'auto', x: 1 }, badQuery('unknown', 'x')],
    ['reason later', { ref: null, reason: 'later' }, badQuery('body', 'reason')],
    ['reason in upper case', { ref: null, reason: 'AUTO' }, badQuery('body', 'reason')],
    ['ref a number', { ref: 7, reason: 'auto' }, badQuery('body', 'ref')],
    ['ref an array', { ref: ['main'], reason: 'auto' }, badQuery('body', 'ref')],
    ['ref outside both grammars', { ref: 'a..b', reason: 'auto' }, refusal('bad-ref')],
    ['a tag is readable but not a refresh ref', { ref: 'refs/tags/release', reason: 'manual' }, refusal('bad-ref')],
    ['ref empty', { ref: '', reason: 'auto' }, refusal('bad-ref')],
    ['precedence: a bad reason beats a bad ref string', { ref: 'a..b', reason: 'later' }, badQuery('body', 'reason')],
    ['precedence: an extra key beats a bad shape', { ref: 7, x: 1 }, badQuery('unknown', 'x')],
    ['precedence: the first extra key in code-unit order', { zz: 1, aa: 1, ref: null, reason: 'auto' },
      badQuery('unknown', 'aa')],
  ])('%s', (_what, body, want) => {
    expect(parseDocsRefreshBody(body)).toStrictEqual(want);
  });
});

describe('docsProvenance: section 3.8\'s three clauses, in order (refinement (o))', () => {
  const MARKER = { [DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE };

  it.each([
    ['navigate with a same-origin site and the marker', { 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin', ...MARKER },
      { ok: false, why: 'navigation' }],
    ['navigate with no site and the marker', { 'sec-fetch-mode': 'navigate', ...MARKER }, { ok: false, why: 'navigation' }],
    ['cors from a cross-site page, with the marker', { 'sec-fetch-mode': 'cors', 'sec-fetch-site': 'cross-site', ...MARKER },
      { ok: false, why: 'site', site: 'cross-site' }],
    ['a same-site sibling, with the marker', { 'sec-fetch-site': 'same-site', ...MARKER },
      { ok: false, why: 'site', site: 'same-site' }],
    ['a user-initiated load (none), with the marker', { 'sec-fetch-site': 'none', ...MARKER },
      { ok: false, why: 'site', site: 'none' }],
    ['an empty site is present and not same-origin', { 'sec-fetch-site': '', ...MARKER }, { ok: false, why: 'site', site: '' }],
    ['a doubled same-origin site reads as its join, never as same-origin',
      { 'sec-fetch-site': ['same-origin', 'same-origin'], ...MARKER },
      { ok: false, why: 'site', site: 'same-origin, same-origin' }],
    ['the PWA: cors, same-origin, the marker', { 'sec-fetch-mode': 'cors', 'sec-fetch-site': 'same-origin', ...MARKER },
      { ok: true }],
    ['a browser that sends no Sec-Fetch-*, with the marker', { ...MARKER }, { ok: true }],
    ['no marker', { 'sec-fetch-site': 'same-origin' }, { ok: false, why: 'marker' }],
    ['no headers at all', {}, { ok: false, why: 'marker' }],
    ['the marker 0', { [DOCS_REQUEST_HEADER]: '0' }, { ok: false, why: 'marker' }],
    ['an empty marker', { [DOCS_REQUEST_HEADER]: '' }, { ok: false, why: 'marker' }],
    ['a doubled marker reads as its join', { [DOCS_REQUEST_HEADER]: ['1', '1'] }, { ok: false, why: 'marker' }],
    ['navigation beats site and marker', { 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'cross-site' },
      { ok: false, why: 'navigation' }],
    ['site beats marker', { 'sec-fetch-site': 'cross-site' }, { ok: false, why: 'site', site: 'cross-site' }],
    ['a long site is carried cut to 64 characters', { 'sec-fetch-site': 'x'.repeat(200), ...MARKER },
      { ok: false, why: 'site', site: 'x'.repeat(64) }],
  ] as const)('%s', (_what, headers, want) => {
    // toStrictEqual: `site` must be ABSENT on navigation and marker refusals, not present and undefined.
    expect(docsProvenance(headers)).toStrictEqual(want);
  });

  it("takes node's IncomingHttpHeaders as it is (checked by typecheck-tests)", () => {
    const incoming: IncomingHttpHeaders = { 'sec-fetch-site': 'same-origin', [DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE };
    const bag: DocsHeaderBag = incoming;
    expect(docsProvenance(bag)).toStrictEqual({ ok: true });
  });
});

// ===== Task 3 fix round 1: the own-key guard (G8) =====
// `own` is the one reader of a parsed value, and its `Object.hasOwn` guard is what makes an inherited name no key.
// The tree route checks `Object.hasOwn(query, 'ref')` itself before it reads, so these two cases reach the guard on
// the paths that rely on `own` alone: the refresh body's `ref` and `reason`, and the repeated-key scan.
describe('own keys only (the guard behind every parsed value)', () => {
  it('a refresh body whose ref and reason are inherited has neither: ref is the first missing key', () => {
    const inherited = Object.create({ ref: null, reason: 'auto' }) as Record<string, unknown>;
    expect(parseDocsRefreshBody(inherited)).toStrictEqual(badQuery('body', 'ref'));
  });

  it('a tree query whose ref is inherited as an array is not a repeated key: it parses as the default view', () => {
    const inherited = Object.create({ ref: ['a', 'b'] }) as Record<string, unknown>;
    expect(parseDocsApiQuery('tree', inherited)).toStrictEqual({ ok: true, req: { route: 'tree', ref: null } });
  });
});

// ===== Task 4: read-lane admission, wire estimates, cache-control and the response-header verdict =====
// M6.1 (`laneAdmit`, section 6.3's four clauses), M6.4 (a wire estimate reads server facts only, section 6.2),
// section 6.6's browser-cache table (`cacheControlFor`) and section 5.3's onSend hook as an L1 verdict
// (`docsSendPolicy`, refinement (m)). The lane constants are refinement (l)'s; their derived inequalities
// (`showWire(class cap) <= DOCS_LANE_BYTES`, `DOCS_LANE_QUEUE >= DOCS_MAX_IMAGES_PER_PAGE + 2`) are Task 5's
// `docs-budget.test.ts`. Every expected number and string below is written out from the spec, never read back from
// `policy.ts`; the four L0 response headers are read from `shared/docs.ts`, their one home.
//
// Imports sit here for Task 3's reason: no line above this block moves.
import {
  DOCS_CACHE_IMMUTABLE, DOCS_CACHE_NO_STORE, DOCS_JSON_CONTENT_TYPE, DOCS_LANE_BYTES, DOCS_LANE_EXECS,
  DOCS_LANE_LARGE_RAW, DOCS_LANE_MAX_WAIT_MS, DOCS_LANE_QUEUE, LISTING_JOB, cacheControlFor, docsSendPolicy,
  docsShowPlan, laneAdmit, showRawBound, showWire,
  type DocsJob, type DocsSendVerdict, type LaneLoad,
} from '../src/docs/policy.js';
import {
  DOCS_ALLOWED_CONTENT_TYPES, DOCS_CLASS_CAP, DOCS_RESPONSE_HEADERS, type DocContentClass,
} from '../../shared/docs.js';

/** `policy.ts`'s text, for the two source pins below (a constant's own literal, the class-cap lookup). */
const T4_POLICY_SRC = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'docs', 'policy.ts'), 'utf8');

describe('the read-lane constants (refinement (l), section 6.3)', () => {
  it('each has the value the spec gives it', () => {
    expect(DOCS_LANE_EXECS).toBe(2);
    expect(DOCS_LANE_BYTES).toBe(3145728);
    expect(DOCS_LANE_LARGE_RAW).toBe(1048576);
    expect(DOCS_LANE_QUEUE).toBe(32);
    expect(DOCS_LANE_MAX_WAIT_MS).toBe(10000);
  });

  it('each is its own integer literal, never an alias of a neighbour that holds the same number', () => {
    // DOCS_LANE_LARGE_RAW equals DOCS_MAX_LISTING_WIRE_BYTES today; tying them would let a listing-bound change move
    // the lane's large-answer threshold (W1's rule for the caps in shared/docs.ts, section (B)).
    const lines = T4_POLICY_SRC.split('\n');
    for (const line of [
      'export const DOCS_LANE_EXECS = 2;',
      'export const DOCS_LANE_BYTES = 3145728;',
      'export const DOCS_LANE_LARGE_RAW = 1048576;',
      'export const DOCS_LANE_QUEUE = 32;',
      'export const DOCS_LANE_MAX_WAIT_MS = 10000;',
    ]) expect(lines, line).toContain(line);
  });
});

describe("laneAdmit (M6.1): section 6.3's five clauses, in order", () => {
  const load = (execs: number, bytes: number, large: number, prepares = 0): LaneLoad => ({ execs, bytes, large, prepares });
  const job = (raw: number, wire: number, prepare?: true): DocsJob => (prepare === undefined ? { raw, wire } : { raw, wire, prepare });

  it.each([
    ['an idle lane admits one job over the byte budget and over the large threshold', load(0, 0, 0),
      job(4194304, 5657944), true],
    ['one exec in flight admits a small job (the control for the next row)', load(1, 0, 0), job(1, 65540), true],
    ['execs at DOCS_LANE_EXECS refuse', load(2, 0, 0), job(1, 65540), false],
    ['execs past DOCS_LANE_EXECS refuse', load(3, 0, 0), job(1, 65540), false],
    ['bytes plus wire exactly at DOCS_LANE_BYTES admit', load(1, 3145728 - 65540, 0), job(1, 65540), true],
    ['bytes plus wire one byte over DOCS_LANE_BYTES refuse', load(1, 3145728 - 65539, 0), job(1, 65540), false],
    ['a second answer over 1 MiB refuses', load(1, 0, 1), job(1048577, 1463640), false],
    ['an answer of exactly 1 MiB beside a large one admits (over, not at)', load(1, 0, 1), job(1048576, 1463640), true],
    ['a large answer with no large one running admits', load(1, 0, 0), job(1048577, 1463640), true],
    ['a second range prepare refuses, though an exec is free', load(1, 65536, 0, 1), job(0, 65536, true), false],
    ['a prepare beside an ordinary job admits', load(1, 65540, 0, 0), job(0, 65536, true), true],
    ['an ordinary job beside a running prepare admits', load(1, 65536, 0, 1), job(1, 65540), true],
    ['an idle lane admits a prepare (clause 1 comes first)', load(0, 0, 0, 0), job(0, 65536, true), true],
  ] as const)('%s', (_what, l, j, want) => {
    expect(laneAdmit(l, j)).toBe(want);
  });
});

describe('wire estimates read server facts only (M6.4, section 6.2)', () => {
  it.each([
    ['an unknown size is the class cap', 2097152, undefined, 2097152],
    ['a listed size lowers it', 2097152, 100, 100],
    ['a listed size of 0 is a fact, not an unknown', 2097152, 0, 0],
    ['a listed size over the cap never raises it', 2097152, 5000000, 2097152],
    ['a listed size equal to the cap is the cap', 2097152, 2097152, 2097152],
  ] as const)('showRawBound: %s', (_what, cap, size, want) => {
    expect(showRawBound(cap, size)).toBe(want);
  });

  it.each([
    [0, 65536], [1, 65540], [3, 65540], [4, 65544], [1000, 66872], [1048576, 1463640], [2097152, 2861740],
    [4194304, 5657944],
  ] as const)('showWire(%i) = %i: 4 * ceil(raw / 3) plus the 64 KiB envelope', (raw, wire) => {
    expect(showWire(raw)).toBe(wire);
  });

  it('LISTING_JOB is the framed listing bound on both sides, and frozen: one shared object, never a caller\'s', () => {
    expect(LISTING_JOB).toStrictEqual({ raw: 1048576, wire: 1048576 });
    expect(Object.isFrozen(LISTING_JOB)).toBe(true);
  });

  it.each([
    ['a.md', undefined, { cls: 'markdown', maxBytes: 2097152, job: { raw: 2097152, wire: 2861740 } }],
    ['a.png', 1000, { cls: 'raster', maxBytes: 2097152, job: { raw: 1000, wire: 66872 } }],
    ['dir/b.svg', 5000000, { cls: 'svg', maxBytes: 2097152, job: { raw: 2097152, wire: 2861740 } }],
    ['a.html', 0, { cls: 'html', maxBytes: 2097152, job: { raw: 0, wire: 65536 } }],
    ['a.json', 3, { cls: 'text', maxBytes: 2097152, job: { raw: 3, wire: 65540 } }],
    ['a.pdf', undefined, { cls: 'pdf', maxBytes: 2097152, job: { raw: 2097152, wire: 2861740 } }],
    ['a.zip', undefined, { cls: 'other', maxBytes: 2097152, job: { raw: 2097152, wire: 2861740 } }],
  ] as const)('docsShowPlan(%j, %j)', (p, size, want) => {
    expect(docsShowPlan(p, size)).toStrictEqual(want);
  });

  it("docsShowPlan's --max-bytes is the path's class cap, for every class", () => {
    const byClass: readonly (readonly [string, DocContentClass])[] = [
      ['a.md', 'markdown'], ['a.png', 'raster'], ['a.svg', 'svg'], ['a.html', 'html'], ['a.txt', 'text'],
      ['a.pdf', 'pdf'], ['a.zip', 'other'],
    ];
    for (const [p, cls] of byClass) expect(docsShowPlan(p, undefined).maxBytes, p).toBe(DOCS_CLASS_CAP[cls]);
  });

  it('reads the cap through DOCS_CLASS_CAP[cls]: the class caps are equal today, so no value tells them apart', () => {
    expect(T4_POLICY_SRC.split('\n')).toContain('  const maxBytes = DOCS_CLASS_CAP[cls];');
  });

  it('a size sent by the client never reaches an estimate: the query refuses it, and a parsed pin carries none', () => {
    expect(parseDocsApiQuery('file', form(`${COMMITTED_Q}&size=1`))).toStrictEqual(badQuery('unknown', 'size'));
    expect(parseDocsApiQuery('file', form(`${COMMITTED_Q}&maxBytes=1`))).toStrictEqual(badQuery('unknown', 'maxBytes'));
    const parsed = parseDocsApiQuery('file', form(COMMITTED_Q));
    if (!parsed.ok || parsed.req.route !== 'file') throw new Error('the complete committed pin did not parse');
    expect(Object.keys(parsed.req.pin).sort()).toEqual(['commit', 'kind', 'path', 'section', 'servedRef']);
    expect(docsShowPlan(parsed.req.pin.path, undefined).job).toStrictEqual({ raw: 2097152, wire: 2861740 });
  });
});

describe("cacheControlFor (section 6.6, section 5.2): immutable only for a committed pin's raster", () => {
  it('the two values are the spec strings', () => {
    expect(DOCS_CACHE_IMMUTABLE).toBe('private, max-age=31536000, immutable');
    expect(DOCS_CACHE_NO_STORE).toBe('no-store');
  });

  it.each([
    ['committed', 'raster', 'private, max-age=31536000, immutable'],
    ['committed', 'markdown', 'no-store'],
    ['committed', 'svg', 'no-store'],
    ['committed', 'html', 'no-store'],
    ['committed', 'text', 'no-store'],
    ['committed', 'other', 'no-store'],
    ['draft', 'raster', 'no-store'],
    ['draft', 'markdown', 'no-store'],
    ['draft', 'svg', 'no-store'],
    ['draft', 'html', 'no-store'],
    ['draft', 'text', 'no-store'],
    ['draft', 'other', 'no-store'],
  ] as const)('a %s pin of class %s: %s', (kind, cls, want) => {
    expect(cacheControlFor(kind === 'committed' ? COMMITTED_PIN : DRAFT_PIN, cls)).toBe(want);
  });
});

describe("docsSendPolicy (section 5.3's onSend hook as an L1 verdict, refinement (m))", () => {
  const H: Readonly<Record<string, string>> = DOCS_RESPONSE_HEADERS;
  const NO_STORE = { ...H, 'cache-control': 'no-store' };
  const IMMUTABLE = 'private, max-age=31536000, immutable';
  const JSON_CT = 'application/json; charset=utf-8';

  it('the JSON content type is the spec string, and an allowed one (the refusal answers in it)', () => {
    expect(DOCS_JSON_CONTENT_TYPE).toBe('application/json; charset=utf-8');
    expect(DOCS_ALLOWED_CONTENT_TYPES).toContain(DOCS_JSON_CONTENT_TYPE);
  });

  it.each([
    ['a 200 JSON answer with no cache-control gets no-store', 200, JSON_CT, undefined, NO_STORE],
    ['a 200 JSON answer whose route set no-store keeps it (no override)', 200, JSON_CT, 'no-store', H],
    ['a 200 committed PNG keeps its immutable header', 200, 'image/png', IMMUTABLE, H],
    ['a 200 JPEG keeps its header', 200, 'image/jpeg', IMMUTABLE, H],
    ['a 200 GIF keeps its header', 200, 'image/gif', IMMUTABLE, H],
    ['a 200 WebP keeps its header', 200, 'image/webp', IMMUTABLE, H],
    ['a 200 PNG with no cache-control gets no-store', 200, 'image/png', undefined, NO_STORE],
    ['a 404 failure is no-store even when immutable was set', 404, JSON_CT, IMMUTABLE, NO_STORE],
    ["the gate's 401 gets no-store", 401, JSON_CT, undefined, NO_STORE],
    ['a 403 foreign-request gets no-store over a set value', 403, JSON_CT, 'no-store', NO_STORE],
    ['a 503 docs-busy gets no-store', 503, JSON_CT, undefined, NO_STORE],
    ['any status but 200 is no-store: a 206 PNG', 206, 'image/png', IMMUTABLE, NO_STORE],
  ] as const)('%s', (_what, status, ct, cc, headers) => {
    expect(docsSendPolicy(status, ct, cc)).toStrictEqual({ kind: 'pass', headers });
  });

  const refused = (contentType: string): DocsSendVerdict => ({
    kind: 'refuse',
    status: 500,
    headers: { ...H, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    remove: ['content-length', 'content-disposition'],
    body: { ok: false, failure: 'response-type-refused' },
    contentType,
  });

  it.each([
    'text/html', 'text/html; charset=utf-8', 'image/svg+xml', 'application/xml', 'text/xml', 'text/plain',
    'application/octet-stream', 'application/json', 'application/json; charset=UTF-8', 'image/PNG', '',
  ])('content type %j is refused: 500 response-type-refused, whatever the status', (ct) => {
    expect(docsSendPolicy(200, ct, undefined)).toStrictEqual(refused(ct));
    expect(docsSendPolicy(404, ct, IMMUTABLE)).toStrictEqual(refused(ct));
  });

  it('a refused content type is carried cut to 80 characters, the length the log line quotes', () => {
    expect(docsSendPolicy(200, 'x'.repeat(200), undefined)).toStrictEqual(refused('x'.repeat(80)));
  });

  it('never writes into the L0 table, and answers a fresh header object each time', () => {
    const a = docsSendPolicy(404, JSON_CT, undefined);
    const b = docsSendPolicy(404, JSON_CT, undefined);
    expect(Object.keys(DOCS_RESPONSE_HEADERS).sort()).toEqual([
      'content-security-policy', 'cross-origin-resource-policy', 'referrer-policy', 'x-content-type-options',
    ]);
    if (a.kind !== 'pass' || b.kind !== 'pass') throw new Error('a JSON 404 was refused');
    expect(a.headers).not.toBe(b.headers);
    expect(a.headers).not.toBe(DOCS_RESPONSE_HEADERS);
  });
});

// ===== W3 Task 1: the routes' L1, part 1 =====
// The fetch-lane, cache, index and log constants (W3 refinement (b), section 6.4, section 6.5), the docs-busy,
// foreign-request and body-error bodies (section 3.7, section 3.8; refinements (e), (h)), the refusal-log cadence
// (refinement (o)), the refresh's fetch half (refinement (m)), the hardened Retry-After (W2's carry) and the
// node-first keys (refinement (p), section 3.12; M3.13's L1 half). Every expected value below is written out from the
// spec, never read back from `policy.ts`; a qualified ref is built from `DOCS_REF_PREFIXES`, never typed.
//
// Imports sit here for W2 Task 3's reason: no line above this block moves.
import {
  DOCS_CACHE_BYTES, DOCS_DEFECT_MESSAGE, DOCS_DRAFT_SIZE_ENTRIES, DOCS_FETCH_BUSY_RETRY_MS, DOCS_FETCH_GLOBAL,
  DOCS_FETCH_MAX_WAIT_MS, DOCS_FETCH_QUEUE, DOCS_INDEX_CACHE_MS, DOCS_LISTING_MAP_ENTRIES, DOCS_LISTING_PROVENANCE_MS,
  DOCS_PRIMARY_NODE, DOCS_READ_BUSY_RETRY_MS, DOCS_REFRESH_SKIPPED, DOCS_REFUSAL_LOG_MS, DOCS_SECTION_GATED, docsBlobKey,
  docsBodyErrorVerdict, docsBusyBody, docsDraftSizeKey, docsForeignRequestBody, docsIndexCacheable, docsIndexFlightKey,
  docsListingKey, docsLogDue, docsNodeKey, docsProjectKey, docsRefreshAnswer, docsRefreshFetchHalf,
  docsRefreshFlightKey, docsShowFlightKey, docsTreeFlightKey,
  type DocsBodyError, type DocsLaneName, type DocsProvenance, type DocsRefreshAnswer, type DocsRefreshHalf,
} from '../src/docs/policy.js';
import {
  DOCS_STALE_MS, docsRefText, type DocsFetchOk, type DocsRefSpec, type DocsTreeResponse,
} from '../../shared/docs.js';

describe('W3 T1: the fetch-lane, cache, index and log constants (refinement (b), section 6.4, section 6.5)', () => {
  const lines = T4_POLICY_SRC.split('\n');

  it('each has the value the spec gives it', () => {
    expect(DOCS_READ_BUSY_RETRY_MS).toBe(2000);
    expect(DOCS_FETCH_GLOBAL).toBe(2);
    expect(DOCS_FETCH_QUEUE).toBe(8);
    expect(DOCS_FETCH_MAX_WAIT_MS).toBe(20000);
    expect(DOCS_FETCH_BUSY_RETRY_MS).toBe(5000);
    expect(DOCS_CACHE_BYTES).toBe(64 * 1024 * 1024);
    expect(DOCS_LISTING_MAP_ENTRIES).toBe(50000);
    expect(DOCS_INDEX_CACHE_MS).toBe(30000);
    expect(DOCS_DRAFT_SIZE_ENTRIES).toBe(10000);
    expect(DOCS_REFUSAL_LOG_MS).toBe(60000);
  });

  it('each numeric constant is its own integer literal, on exactly one line', () => {
    for (const line of [
      'export const DOCS_READ_BUSY_RETRY_MS = 2000;',
      'export const DOCS_FETCH_GLOBAL = 2;',
      'export const DOCS_FETCH_QUEUE = 8;',
      'export const DOCS_FETCH_MAX_WAIT_MS = 20000;',
      'export const DOCS_FETCH_BUSY_RETRY_MS = 5000;',
      'export const DOCS_CACHE_BYTES = 67108864;',
      'export const DOCS_LISTING_MAP_ENTRIES = 50000;',
      'export const DOCS_INDEX_CACHE_MS = 30000;',
      'export const DOCS_DRAFT_SIZE_ENTRIES = 10000;',
      'export const DOCS_REFUSAL_LOG_MS = 60000;',
    ]) expect(lines.filter((l) => l === line), line).toHaveLength(1);
  });

  it('DOCS_LISTING_PROVENANCE_MS is DOCS_STALE_MS by definition (section 6.5): derived, never a literal of its own', () => {
    expect(DOCS_LISTING_PROVENANCE_MS).toBe(600000);
    expect(DOCS_LISTING_PROVENANCE_MS).toBe(DOCS_STALE_MS);
    expect(lines.filter((l) => l === 'export const DOCS_LISTING_PROVENANCE_MS = DOCS_STALE_MS;')).toHaveLength(1);
  });

  it('DOCS_PRIMARY_NODE is the one node value: a non-empty string with no NUL (section 3.12)', () => {
    expect(typeof DOCS_PRIMARY_NODE).toBe('string');
    expect(DOCS_PRIMARY_NODE.length).toBeGreaterThan(0);
    expect(DOCS_PRIMARY_NODE.includes(String.fromCharCode(0))).toBe(false);
    expect(lines.filter((l) => l === "export const DOCS_PRIMARY_NODE = 'primary';")).toHaveLength(1);
  });
});

describe('W3 T1: docsBusyBody, the one docs-busy producer (section 6.3, section 6.4, section 3.7)', () => {
  it.each([
    ['read', { ok: false, failure: 'docs-busy', lane: 'read', retryAfterMs: 2000 }, 2],
    ['fetch', { ok: false, failure: 'docs-busy', lane: 'fetch', retryAfterMs: 5000 }, 5],
  ] as const)('the %s lane answers %j, Retry-After %i s, status 503', (lane, want, seconds) => {
    const name: DocsLaneName = lane;
    expect(docsBusyBody(name)).toStrictEqual(want);
    expect(docsRetryAfterSeconds(docsBusyBody(name))).toBe(seconds);
    expect(DOCS_FAILURE_HTTP[docsBusyBody(name).failure]).toBe(503);
  });

  it("answers a fresh object each call, so no caller can change another caller's body", () => {
    expect(docsBusyBody('read')).not.toBe(docsBusyBody('read'));
  });
});

describe("W3 T1: docsRetryAfterSeconds is finite and positive or absent (refinement (h), W2's carry)", () => {
  const busy = (retryAfterMs: number): DocsFailureBody =>
    ({ ok: false, failure: 'docs-busy', lane: 'read', retryAfterMs });

  it.each([NaN, Infinity, -Infinity, -5000, -1, 0, -0])('docs-busy with retryAfterMs %s sends no header', (ms) => {
    expect(docsRetryAfterSeconds(busy(ms))).toBeNull();
  });

  it.each([[0.5, 1], [1, 1], [999, 1], [1000, 1], [1001, 2], [2000, 2], [5000, 5]] as const)(
    'docs-busy with retryAfterMs %s answers %i s, rounded up', (ms, seconds) => {
      expect(docsRetryAfterSeconds(busy(ms))).toBe(seconds);
    });

  it('docs-busy with no retryAfterMs at all sends no header', () => {
    expect(docsRetryAfterSeconds({ ok: false, failure: 'docs-busy', lane: 'fetch' })).toBeNull();
  });

  it('caps-unknown is 5 s whatever its body carries', () => {
    for (const retryAfterMs of [NaN, -1, 0, 9000]) {
      expect(docsRetryAfterSeconds({ ok: false, failure: 'caps-unknown', retryAfterMs }), String(retryAfterMs)).toBe(5);
    }
  });

  it("fetch-too-soon's wait still rides its body only: no header", () => {
    expect(docsRetryAfterSeconds({ ok: false, failure: 'fetch-too-soon', retryAfterMs: 9000 })).toBeNull();
  });
});

describe('W3 T1: docsForeignRequestBody, the 403 for a refused provenance verdict (section 3.7, section 3.8)', () => {
  type Refused = Exclude<DocsProvenance, { ok: true }>;
  const ROWS: readonly (readonly [what: string, verdict: Refused, want: DocsFailureBody])[] = [
    ['navigation', { ok: false, why: 'navigation' }, { ok: false, failure: 'foreign-request', why: 'navigation' }],
    ['marker', { ok: false, why: 'marker' }, { ok: false, failure: 'foreign-request', why: 'marker' }],
    ['site, cross-site', { ok: false, why: 'site', site: 'cross-site' },
      { ok: false, failure: 'foreign-request', why: 'site', site: 'cross-site' }],
    ['site, an empty value', { ok: false, why: 'site', site: '' },
      { ok: false, failure: 'foreign-request', why: 'site', site: '' }],
  ];

  it.each(ROWS)('%s', (_what, verdict, want) => {
    const body = docsForeignRequestBody(verdict);
    expect(body).toStrictEqual(want);
    expect(Object.hasOwn(body, 'site'), 'site rides only a verdict that carries one').toBe(Object.hasOwn(want, 'site'));
    expect(Object.hasOwn(body, 'verdict'), 'never a verdict key: no login overlay').toBe(false);
    expect(DOCS_FAILURE_HTTP[body.failure]).toBe(403);
  });

  it("carries docsProvenance's own refusals: a bare request is marker, a sibling is site", () => {
    const marker = docsProvenance({});
    const site = docsProvenance({ 'sec-fetch-site': 'same-site' });
    if (marker.ok || site.ok) throw new Error('docsProvenance admitted a request with no marker');
    expect(docsForeignRequestBody(marker)).toStrictEqual({ ok: false, failure: 'foreign-request', why: 'marker' });
    expect(docsForeignRequestBody(site))
      .toStrictEqual({ ok: false, failure: 'foreign-request', why: 'site', site: 'same-site' });
  });
});

describe('W3 T1: docsBodyErrorVerdict, a refused request body (refinement (e))', () => {
  const BODY: DocsBodyError = { kind: 'body', body: { ok: false, failure: 'bad-query', why: 'body' } };

  it.each([
    'FST_ERR_CTP_INVALID_JSON_BODY', 'FST_ERR_CTP_EMPTY_JSON_BODY', 'FST_ERR_CTP_BODY_TOO_LARGE',
    'FST_ERR_CTP_INVALID_MEDIA_TYPE', 'FST_ERR_CTP_INVALID_CONTENT_LENGTH',
  ])('%s is bad-query {why:body}, status 400', (code) => {
    const v = docsBodyErrorVerdict(code);
    expect(v).toStrictEqual(BODY);
    if (v.kind !== 'body') throw new Error('not a body verdict');
    expect(DOCS_FAILURE_HTTP[v.body.failure]).toBe(400);
  });

  it.each([
    ['FST_ERR_BAD_URL'], ['FST_ERR_NOT_FOUND'], ['ERR_X'], [''], ['fst_err_ctp_invalid_json_body'],
    ['X_FST_ERR_CTP_INVALID_JSON_BODY'], [undefined], [null], [42], [{ code: 'FST_ERR_CTP_BODY_TOO_LARGE' }],
  ])('%j is a defect: re-thrown to the default handler', (code) => {
    expect(docsBodyErrorVerdict(code)).toStrictEqual({ kind: 'defect' });
  });

  it('answers a fresh body each call', () => {
    const a = docsBodyErrorVerdict('FST_ERR_CTP_BODY_TOO_LARGE');
    const b = docsBodyErrorVerdict('FST_ERR_CTP_BODY_TOO_LARGE');
    if (a.kind !== 'body' || b.kind !== 'body') throw new Error('not a body verdict');
    expect(a.body).not.toBe(b.body);
  });

  it("a defect's 500 carries DOCS_DEFECT_MESSAGE, fixed text naming no path and no stderr", () => {
    expect(DOCS_DEFECT_MESSAGE).toBe('docs route defect');
  });
});

describe('W3 T1: docsLogDue, at most one refusal line a minute per reason (refinement (o), section 3.8)', () => {
  it.each([
    ['never logged, at time 0', undefined, 0, true],
    ['never logged, later', undefined, 123456, true],
    ['one ms short of a minute', 0, 59999, false],
    ['exactly a minute', 0, 60000, true],
    ['a minute after a later line', 1000, 61000, true],
    ['one ms short after a later line', 1000, 60999, false],
    ['the same instant', 5000, 5000, false],
  ] as const)('%s', (_what, last, now, want) => {
    expect(docsLogDue(last, now)).toBe(want);
  });
});

describe("W3 T1: docsRefreshFetchHalf, the refresh's fetch half (refinement (m), section 3.4)", () => {
  const fail = (failure: DocsFailure, extra: Partial<DocsFailureBody> = {}): DocsFailureBody =>
    ({ ok: false, failure, ...extra });
  const PRE_EXEC: readonly DocsFailure[] = ['caps-unknown', 'unsupported', 'docs-busy'];

  it.each([
    ['caps-unknown', fail('caps-unknown')],
    ['unsupported', fail('unsupported')],
    ['docs-busy', fail('docs-busy', { lane: 'fetch', retryAfterMs: 5000 })],
  ] as const)('%s ends the request with its own status: refuse, carrying the body itself', (_word, body) => {
    const half: DocsRefreshHalf = docsRefreshFetchHalf(body);
    expect(half).toStrictEqual({ kind: 'refuse', body });
    if (half.kind !== 'refuse') throw new Error('not a refusal');
    expect(half.body).toBe(body);
  });

  it.each([
    ['fetch-too-soon with its wait', fail('fetch-too-soon', { retryAfterMs: 9000 })],
    ['remote-branch-absent', fail('remote-branch-absent', { branch: 'ws/a' })],
    ['ref-locked, the lock already gone (null)', fail('ref-locked', { lockAgeMs: null })],
    ['ref-locked, unmeasured (ABSENT)', fail('ref-locked')],
    ['link-failed', fail('link-failed', { cause: 'closed' })],
    ['not-granted', fail('not-granted')],
    ['malformed-answer', fail('malformed-answer', { why: 'schema' })],
  ] as const)('%s is a failed half carrying its body verbatim', (_what, body) => {
    const half = docsRefreshFetchHalf(body);
    expect(half).toStrictEqual({ kind: 'half', fetch: { state: 'failed', failure: body } });
    if (half.kind !== 'half' || half.fetch.state !== 'failed') throw new Error('not a failed half');
    expect(half.fetch.failure).toBe(body);
  });

  it('absent stays absent and null stays null: ref-locked\'s lockAgeMs as ccd said it', () => {
    const absent = docsRefreshFetchHalf(fail('ref-locked'));
    const gone = docsRefreshFetchHalf(fail('ref-locked', { lockAgeMs: null }));
    if (absent.kind !== 'half' || absent.fetch.state !== 'failed') throw new Error('not a failed half');
    if (gone.kind !== 'half' || gone.fetch.state !== 'failed') throw new Error('not a failed half');
    expect(Object.hasOwn(absent.fetch.failure, 'lockAgeMs')).toBe(false);
    expect(gone.fetch.failure.lockAgeMs).toBeNull();
  });

  it('every word but the three pre-exec ones is a failed half, never a refusal', () => {
    for (const word of Object.keys(DOCS_FAILURES) as DocsFailure[]) {
      expect(docsRefreshFetchHalf(fail(word)).kind, word).toBe(PRE_EXEC.includes(word) ? 'refuse' : 'half');
    }
  });

  it('an ok run is a ran half carrying the answer itself', () => {
    const answer: DocsFetchOk = {
      v: 1, verb: 'docs-fetch', ok: true, elapsedMs: 12, branch: 'main', trackedRef: DOCS_REF_PREFIXES[1] + 'main',
      before: null, after: 'a'.repeat(40), moved: 'created', stamp: 'written',
    };
    const half = docsRefreshFetchHalf({ ok: true, answer });
    expect(half).toStrictEqual({ kind: 'half', fetch: { state: 'ran', answer } });
    if (half.kind !== 'half' || half.fetch.state !== 'ran') throw new Error('not a ran half');
    expect(half.fetch.answer).toBe(answer);
  });

  it('DOCS_REFRESH_SKIPPED is the local-ref half, frozen', () => {
    expect(DOCS_REFRESH_SKIPPED).toStrictEqual({ state: 'skipped', why: 'local-ref' });
    expect(Object.isFrozen(DOCS_REFRESH_SKIPPED)).toBe(true);
  });
});

describe("W3 T1: docsRefreshAnswer, a refresh that ran no exec at all (refinement (m), section 3.4)", () => {
  const fail = (failure: DocsFailure, extra: Partial<DocsFailureBody> = {}): DocsFailureBody =>
    ({ ok: false, failure, ...extra });
  const TREE: DocsTreeResponse = { ok: true, tree: {} as DocsTreeOk, refreshDue: false };
  const RAN = { state: 'ran', answer: {} as DocsFetchOk } as const;
  const FAILED = { state: 'failed', failure: fail('fetch-too-soon', { retryAfterMs: 9000 }) } as const;
  const PRE_EXEC: readonly DocsFailure[] = ['caps-unknown', 'unsupported', 'docs-busy'];

  it.each([
    ['caps-unknown', fail('caps-unknown')],
    ['unsupported', fail('unsupported')],
    ['docs-busy', fail('docs-busy', { lane: 'read', retryAfterMs: 2000 })],
  ] as const)('a skipped fetch and a %s tree half: no exec ran, so refuse, carrying the body itself', (_word, body) => {
    const out: DocsRefreshAnswer = docsRefreshAnswer(DOCS_REFRESH_SKIPPED, body);
    expect(out).toStrictEqual({ kind: 'refuse', body });
    if (out.kind !== 'refuse') throw new Error('not a refusal');
    expect(out.body).toBe(body);
  });

  it.each([
    ['an ok tree', TREE],
    ['a tree that failed after its exec (unresolved-ref)', fail('unresolved-ref')],
    ['not-granted (the agent refused an exec it was sent)', fail('not-granted')],
  ] as const)('a skipped fetch and %s: send the 200 {ok, fetch: skipped, tree}', (_what, tree) => {
    expect(docsRefreshAnswer(DOCS_REFRESH_SKIPPED, tree))
      .toStrictEqual({ kind: 'send', body: { ok: true, fetch: { state: 'skipped', why: 'local-ref' }, tree } });
  });

  it.each([['a ran fetch', RAN], ['a failed fetch', FAILED]] as const)(
    '%s made an exec: a pre-exec tree word rides the 200 as the tree half', (_what, fetch) => {
      for (const word of PRE_EXEC) {
        const tree = fail(word);
        expect(docsRefreshAnswer(fetch, tree), word).toStrictEqual({ kind: 'send', body: { ok: true, fetch, tree } });
      }
    });

  it('a skipped fetch: every word but the three pre-exec ones rides the 200, never a refusal', () => {
    for (const word of Object.keys(DOCS_FAILURES) as DocsFailure[]) {
      expect(docsRefreshAnswer(DOCS_REFRESH_SKIPPED, fail(word)).kind, word)
        .toBe(PRE_EXEC.includes(word) ? 'refuse' : 'send');
    }
  });
});

describe("W3 T1: docsIndexCacheable, a micro-cache fill only at the flight's own generation (section 6.5)", () => {
  it.each([
    ['no refresh since the flight began', 0, 0, true],
    ['no refresh since, at a later generation', 3, 3, true],
    ['a refresh settled after the flight began', 0, 1, false],
    ['three refreshes settled after it began', 2, 5, false],
  ] as const)('%s', (_what, atStart, now, want) => {
    expect(docsIndexCacheable(atStart, now)).toBe(want);
  });
});

describe('W3 T1: the node-first keys (refinement (p), section 3.12, section 6.4, section 6.5; M3.13 L1 half)', () => {
  const NUL = String.fromCharCode(0);
  const N = DOCS_PRIMARY_NODE;
  const OTHER = 'other-node';
  const BARE_A: DocsRefSpec = { kind: 'bare', name: 'a' };
  const LOCAL_A: DocsRefSpec = { kind: 'qualified', ref: DOCS_REF_PREFIXES[0] + 'a' };
  const MAIN: DocsRefSpec = { kind: 'bare', name: 'main' };
  const REPO = 'r'.repeat(64);
  const BLOB = 'b'.repeat(40);

  it('every key is its kind tag, the node, then its fields, joined by NUL and nothing else', () => {
    expect(docsIndexFlightKey('n', 0, 'base').split(NUL)).toEqual(['index', 'n', '0', 'base']);
    expect(docsIndexFlightKey('n', 4, 'v3').split(NUL)).toEqual(['index', 'n', '4', 'v3']);
    expect(docsNodeKey('n').split(NUL)).toEqual(['node', 'n']);
    expect(docsTreeFlightKey('n', 'demo', null, 0, 'base').split(NUL)).toEqual(['tree', 'n', 'demo', '', '0', 'base']);
    expect(docsTreeFlightKey('n', 'demo', LOCAL_A, 3, 'v3').split(NUL))
      .toEqual(['tree', 'n', 'demo', docsRefText(LOCAL_A), '3', 'v3']);
    expect(docsShowFlightKey('n', 'demo', COMMITTED_PIN, 2097152).split(NUL)).toEqual([
      'show', 'n', 'demo', 'committed', T3_COMMIT, COMMITTED_PIN.servedRef, 'specs', 'a.md', '2097152',
    ]);
    expect(docsShowFlightKey('n', 'demo', DRAFT_PIN, 2097152).split(NUL)).toEqual([
      'show', 'n', 'demo', 'draft', 'ws/a', T3_HEAD, 'plans', 'dir/b.md', T3_FP, '2097152',
    ]);
    expect(docsRefreshFlightKey('n', 'demo', null).split(NUL)).toEqual(['refresh', 'n', 'demo', '']);
    expect(docsRefreshFlightKey('n', 'demo', 'main').split(NUL)).toEqual(['refresh', 'n', 'demo', 'main']);
    expect(docsProjectKey('n', 'demo').split(NUL)).toEqual(['project', 'n', 'demo']);
    expect(docsBlobKey('n', REPO, BLOB).split(NUL)).toEqual(['blob', 'n', REPO, BLOB]);
    expect(docsListingKey('n', 'demo', T3_COMMIT).split(NUL)).toEqual(['listing', 'n', 'demo', T3_COMMIT]);
    expect(docsDraftSizeKey('n', T3_FP).split(NUL)).toEqual(['fp', 'n', T3_FP]);
  });

  it.each([
    ['index', (node: string) => docsIndexFlightKey(node, 0, 'base')],
    ['node', (node: string) => docsNodeKey(node)],
    ['tree', (node: string) => docsTreeFlightKey(node, 'demo', MAIN, 0, 'base')],
    ['show', (node: string) => docsShowFlightKey(node, 'demo', COMMITTED_PIN, 2097152)],
    ['refresh', (node: string) => docsRefreshFlightKey(node, 'demo', 'main')],
    ['project', (node: string) => docsProjectKey(node, 'demo')],
    ['blob', (node: string) => docsBlobKey(node, REPO, BLOB)],
    ['listing', (node: string) => docsListingKey(node, 'demo', T3_COMMIT)],
    ['fp', (node: string) => docsDraftSizeKey(node, T3_FP)],
  ] as const)('the %s key changes when ONLY its node changes (M3.13: no entry is shared across nodes)', (_k, key) => {
    expect(key(N)).not.toBe(key(OTHER));
  });

  it('a tree key tells the default view, a bare ref, a local ref and the generation apart', () => {
    const keys = [
      docsTreeFlightKey(N, 'demo', null, 0, 'base'),
      docsTreeFlightKey(N, 'demo', MAIN, 0, 'base'),
      docsTreeFlightKey(N, 'demo', BARE_A, 0, 'base'),
      docsTreeFlightKey(N, 'demo', LOCAL_A, 0, 'base'),
      docsTreeFlightKey(N, 'demo', null, 1, 'base'),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('a generation bump alone makes a new tree flight (section 6.4: a refresh never joins an older tree)', () => {
    expect(docsTreeFlightKey(N, 'demo', MAIN, 0, 'base')).not.toBe(docsTreeFlightKey(N, 'demo', MAIN, 1, 'base'));
  });

  it('a node generation bump alone makes a new index flight (section 6.5: a GET after a refresh never joins an older index)', () => {
    expect(docsIndexFlightKey(N, 0, 'base')).not.toBe(docsIndexFlightKey(N, 1, 'base'));
    expect(docsNodeKey(N)).not.toBe(docsProjectKey(N, ''));
    expect(docsNodeKey(N)).not.toBe(docsIndexFlightKey(N, 0, 'base'));
  });

  // The sections word (spec 2026-12-03 section 3.2, N13): a read that asked for six sections never joins one that asked
  // for seven, in any of the three flight keys that carry it.
  it('the index, tree and folder tree keys each differ for base and v3 with every other field equal', () => {
    expect(docsIndexFlightKey(N, 2, 'base')).not.toBe(docsIndexFlightKey(N, 2, 'v3'));
    expect(docsTreeFlightKey(N, 'demo', MAIN, 2, 'base')).not.toBe(docsTreeFlightKey(N, 'demo', MAIN, 2, 'v3'));
    expect(docsTreeFlightKey(N, 'demo', null, 2, 'base')).not.toBe(docsTreeFlightKey(N, 'demo', null, 2, 'v3'));
    expect(docsFolderTreeFlightKey(N, 'notes', 2, 'base')).not.toBe(docsFolderTreeFlightKey(N, 'notes', 2, 'v3'));
    // and equal words give equal keys: the word is the only thing that moved.
    expect(docsIndexFlightKey(N, 2, 'v3')).toBe(docsIndexFlightKey(N, 2, 'v3'));
    expect(docsTreeFlightKey(N, 'demo', MAIN, 2, 'v3')).toBe(docsTreeFlightKey(N, 'demo', MAIN, 2, 'v3'));
    expect(docsFolderTreeFlightKey(N, 'notes', 2, 'v3')).toBe(docsFolderTreeFlightKey(N, 'notes', 2, 'v3'));
  });

  it('DOCS_SECTION_GATED is exactly the table: the four old sections ungated, two on sections-v2, programs on sections-v3', () => {
    expect(DOCS_SECTION_GATED).toStrictEqual({
      specs: null, plans: null, 'product-design': null, conventions: null,
      vision: 'sections-v2', promise: 'sections-v2', programs: 'sections-v3',
    });
  });

  it('a show key tells a committed pin from a draft pin with the same section and path, and N apart', () => {
    const committed: DocPin = { ...COMMITTED_PIN, section: 'plans', path: 'dir/b.md' };
    expect(docsShowFlightKey(N, 'demo', committed, 2097152))
      .not.toBe(docsShowFlightKey(N, 'demo', DRAFT_PIN, 2097152));
    expect(docsShowFlightKey(N, 'demo', COMMITTED_PIN, 1)).not.toBe(docsShowFlightKey(N, 'demo', COMMITTED_PIN, 2));
  });

  it('a refresh key tells the default branch from a named one', () => {
    expect(docsRefreshFlightKey(N, 'demo', null)).not.toBe(docsRefreshFlightKey(N, 'demo', 'main'));
  });

  it('no field can shift into its neighbour: adjacent fields split differently give different keys', () => {
    const pairs: readonly (readonly [string, string])[] = [
      [docsTreeFlightKey(N, 'ab', { kind: 'bare', name: 'c' }, 0, 'base'),
        docsTreeFlightKey(N, 'a', { kind: 'bare', name: 'bc' }, 0, 'base')],
      [docsShowFlightKey(N, 'demo', { ...COMMITTED_PIN, path: 'a.md1' }, 2),
        docsShowFlightKey(N, 'demo', { ...COMMITTED_PIN, path: 'a.md' }, 12)],
      [docsRefreshFlightKey(N, 'ab', 'c'), docsRefreshFlightKey(N, 'a', 'bc')],
      [docsProjectKey('n1', 'demo'), docsProjectKey('n', '1demo')],
      [docsBlobKey(N, 'a', 'bc'), docsBlobKey(N, 'ab', 'c')],
      [docsListingKey(N, 'ab', 'c'), docsListingKey(N, 'a', 'bc')],
      [docsDraftSizeKey('na', 'b'), docsDraftSizeKey('n', 'ab')],
    ];
    for (const [a, b] of pairs) expect(a).not.toBe(b);
  });

  it('the kind tag alone tells two kinds over the same fields apart', () => {
    const same = [
      docsBlobKey(N, 'demo', 'c'), docsListingKey(N, 'demo', 'c'), docsRefreshFlightKey(N, 'demo', 'c'),
    ];
    expect(new Set(same).size).toBe(3);
    expect(docsProjectKey(N, 'demo')).not.toBe(docsDraftSizeKey(N, 'demo'));
  });
});

// ===== W3 Task 2: the routes' L1, part 2 =====
// The ok-answer shape guard (refinement (f), W2's carry), the show-bytes bound (refinement (g), W2's carry), the raster
// check and the file representation (section 3.6, section 5.2 steps 2, 5 and 6; M5.2's L1 half), the known size
// (section 6.2) and the cache verdicts and hit answer (section 6.5; refinement (l)). Every expected value below is
// written out from the spec, never read back from `policy.ts`. Raster bytes are built from L0's `DOCS_RASTER_TYPES`,
// never typed: the PNG signature has one home (`single-definition.test.ts`).
//
// Imports sit here for W2 Task 3's reason: no line above this block moves.
import {
  DOCS_ANSWER_MAX_DEPTH, docsAnswerShape, docsCacheFill, docsCacheHitAnswer, docsCacheVerdict, docsFileReply,
  docsKnownSize, docsRasterType, docsShowBound, rasterVerdict,
  type DocsCacheVerdict, type DocsFileReply, type DocsListedFile,
} from '../src/docs/policy.js';
import {
  DOCS_RASTER_EXT, DOCS_RASTER_TYPES, contentClass, type DocsShowOk, type DocsVerb, type RasterType,
} from '../../shared/docs.js';

const T2_COMMIT = 'a'.repeat(40);
const T2_FP = 'b'.repeat(64);
const T2_SERVED = DOCS_REF_PREFIXES[1] + 'main';
const T2_SCHEMA: DocsFailureBody = { ok: false, failure: 'malformed-answer', why: 'schema' };
const T2_OVERSIZE: DocsFailureBody = { ok: false, failure: 'malformed-answer', why: 'oversize' };

/** A COMPLETE ok tree: every `DocsTreeOk` field present, placeholders only. `demo` on its origin default, fetched 5 s
 *  ago; two committed entries (a file, and an exec of size 0) and one untracked draft. `over` replaces top-level
 *  fields; a fresh object every call. */
function t2Tree(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const tree: DocsTreeOk = {
    v: 1, verb: 'docs-tree', ok: true, elapsedMs: 3, project: 'demo',
    repo: { key: 'a'.repeat(32), objectFormat: 'sha1', shallow: false },
    github: { state: 'named', slug: 'example-org/example-repo' },
    ref: {
      requested: null, served: T2_SERVED, name: 'main', side: 'origin', commit: T2_COMMIT,
      via: 'default:origin-head', tried: [{ ref: T2_SERVED, result: 'resolved' }], relation: 'equal',
      counterpart: { ref: DOCS_REF_PREFIXES[0] + 'main', commit: T2_COMMIT, ahead: 0, behind: 0, count: 'measured' },
    },
    mainCheckout: { path: '/srv/demo', branch: 'main', head: T2_COMMIT },
    sections: [
      { slug: 'specs', path: 'docs/superpowers/specs', state: 'present', count: 2 },
      { slug: 'plans', path: 'docs/superpowers/plans', state: 'present', count: 1 },
      { slug: 'product-design', path: 'docs/product-design', state: 'absent', count: 0 },
      { slug: 'conventions', path: 'docs/conventions', state: 'absent', count: 0 },
    ],
    entries: [
      { section: 'specs', path: 'a.md', committed: { kind: 'file', blob: 'c'.repeat(40), size: 12 }, draft: null },
      { section: 'plans', path: 'dir/run.sh', committed: { kind: 'exec', blob: 'd'.repeat(40), size: 0 }, draft: null },
      {
        section: 'specs', path: 'new.md', committed: null,
        draft: { state: 'untracked', kind: 'file', size: 7, fp: T2_FP, trust: 'hash' },
      },
    ],
    unlisted: { count: 0, byReason: {} },
    drafts: {
      state: 'holder', branch: 'main', worktree: { path: '/srv/demo', head: T2_COMMIT, class: 'main' },
      baseEqual: true, base: null, caveats: [], opaque: [],
    },
    freshness: {
      remote: 'origin', trackedRef: T2_SERVED,
      stamp: { okAgeMs: 5000, attemptAgeMs: 5000, lastOutcome: 'ok', okCommit: T2_COMMIT },
      fetchHead: { ageMs: 5000, bytes: 90 },
    },
  };
  return { ...structuredClone(tree), ...over };
}

/** `t2Tree()` with one nested change, made on a fresh copy (`any`: the change is meant to break the type). */
function t2TreeWith(change: (t: any) => void): Record<string, unknown> {
  const t = t2Tree();
  change(t);
  return t;
}

/** `n` containers nested inside one another, alternating array and object, the innermost empty: `t2Nest(1)` is `[]`,
 *  `t2Nest(2)` is `{k: []}`, `t2Nest(3)` is `[{k: []}]`. Held under a top-level key, its innermost container sits at
 *  depth `n` (the answer itself is depth 0). */
function t2Nest(n: number): unknown {
  let v: unknown = [];
  for (let level = 2; level <= n; level++) v = level % 2 === 0 ? { k: v } : [v];
  return v;
}

describe('W3 T2: docsAnswerShape, the depth bound (refinement (f), W2 carry)', () => {
  it('DOCS_ANSWER_MAX_DEPTH is 16, its own literal on exactly one line', () => {
    expect(DOCS_ANSWER_MAX_DEPTH).toBe(16);
    expect(T4_POLICY_SRC.split('\n').filter((l) => l === 'export const DOCS_ANSWER_MAX_DEPTH = 16;')).toHaveLength(1);
  });

  it('the complete tree fixture is ok, and serialises', () => {
    const tree = t2Tree();
    expect(docsAnswerShape('docs-tree', tree)).toStrictEqual({ ok: true });
    expect(() => JSON.stringify(tree)).not.toThrow();
  });

  it('a 16-deep nest under an unknown key is ok: the boundary', () => {
    expect(docsAnswerShape('docs-tree', t2Tree({ extra: t2Nest(16) }))).toStrictEqual({ ok: true });
  });

  it.each(['docs-tree', 'docs-index', 'docs-show', 'docs-fetch'] as const)(
    '%s: a 17-deep nest under an unknown key is schema', (verb: DocsVerb) => {
      const base = verb === 'docs-tree' ? t2Tree() : { v: 1, verb, ok: true, elapsedMs: 1, projects: [], duplicates: [] };
      expect(docsAnswerShape(verb, { ...base, extra: t2Nest(17) })).toStrictEqual(T2_SCHEMA);
    });

  it('a 17-deep nest of arrays only, and of objects only, is schema', () => {
    let arrays: unknown = [];
    let objects: unknown = {};
    for (let i = 1; i < 17; i++) {
      arrays = [arrays];
      objects = { k: objects };
    }
    expect(docsAnswerShape('docs-fetch', { v: 1, extra: arrays })).toStrictEqual(T2_SCHEMA);
    expect(docsAnswerShape('docs-fetch', { v: 1, extra: objects })).toStrictEqual(T2_SCHEMA);
  });

  it('a 500 000-deep listing value is schema, and the guard itself never throws', () => {
    const deep: unknown = JSON.parse('['.repeat(500000) + ']'.repeat(500000));
    const tree = t2Tree({ extra: deep });
    // The threat the guard exists for: a reply carrying this value cannot be serialised.
    expect(() => JSON.stringify(tree)).toThrow(RangeError);
    let verdict: unknown;
    expect(() => { verdict = docsAnswerShape('docs-tree', tree); }).not.toThrow();
    expect(verdict).toStrictEqual(T2_SCHEMA);
  });

  it.each(['docs-fetch', 'docs-show'] as const)('%s: a flat answer is ok (depth is all it checks)', (verb) => {
    expect(docsAnswerShape(verb, { v: 1, verb, ok: true, elapsedMs: 1, anything: 'at all' })).toStrictEqual({ ok: true });
  });

  it.each([
    ['an array', []], ['null', null], ['a string', 'x'], ['a number', 7],
  ] as const)('the answer itself must be a plain object: %s is schema for every verb', (_what, answer) => {
    for (const verb of ['docs-tree', 'docs-index', 'docs-show', 'docs-fetch'] as const) {
      expect(docsAnswerShape(verb, answer), verb).toStrictEqual(T2_SCHEMA);
    }
  });
});

describe('W3 T2: docsAnswerShape, the tree fields W3 reads (refinement (f), W2 carry)', () => {
  it.each([
    ['freshness deleted', t2TreeWith((t) => { delete t.freshness; })],
    ['ref deleted', t2TreeWith((t) => { delete t.ref; })],
    ['repo deleted', t2TreeWith((t) => { delete t.repo; })],
    ["freshness.remote 'upstream'", t2TreeWith((t) => { t.freshness.remote = 'upstream'; })],
    ['freshness.stamp {} (no attemptAgeMs)', t2TreeWith((t) => { t.freshness.stamp = {}; })],
    ["stamp.attemptAgeMs the string '1'", t2TreeWith((t) => { t.freshness.stamp.attemptAgeMs = '1'; })],
    ['stamp.lastOutcome 7', t2TreeWith((t) => { t.freshness.stamp.lastOutcome = 7; })],
    ['ref.requested 7', t2TreeWith((t) => { t.ref.requested = 7; })],
    ['ref.served absent', t2TreeWith((t) => { delete t.ref.served; })],
    ['ref.served empty', t2TreeWith((t) => { t.ref.served = ''; })],
    ['ref.served holding a NUL', t2TreeWith((t) => { t.ref.served = T2_SERVED + String.fromCharCode(0); })],
    ['ref.commit absent', t2TreeWith((t) => { delete t.ref.commit; })],
    ['ref.commit not a sha', t2TreeWith((t) => { t.ref.commit = 'main'; })],
    ['repo.key absent', t2TreeWith((t) => { delete t.repo.key; })],
    ['repo.key holding a NUL', t2TreeWith((t) => { t.repo.key = 'a' + String.fromCharCode(0) + 'b'; })],
    ['entries not an array', t2TreeWith((t) => { t.entries = {}; })],
    ['an entry that is null', t2TreeWith((t) => { t.entries.push(null); })],
    ['an entry with section 9', t2TreeWith((t) => { t.entries[0].section = 9; })],
    ["an entry with section 'docs'", t2TreeWith((t) => { t.entries[0].section = 'docs'; })],
    ['an entry with no path', t2TreeWith((t) => { delete t.entries[0].path; })],
    ['an entry whose committed is {} (no kind, no blob)', t2TreeWith((t) => { t.entries[0].committed = {}; })],
    ['an entry with no committed key at all', t2TreeWith((t) => { delete t.entries[0].committed; })],
    ["an entry whose committed kind is 'tree'", t2TreeWith((t) => { t.entries[0].committed.kind = 'tree'; })],
    ['an entry whose committed blob is not a sha', t2TreeWith((t) => { t.entries[0].committed.blob = 'x'; })],
    ['an entry whose committed size is -1', t2TreeWith((t) => { t.entries[0].committed.size = -1; })],
    ["an entry whose committed size is '12'", t2TreeWith((t) => { t.entries[0].committed.size = '12'; })],
    ['an entry whose draft.fp is 7', t2TreeWith((t) => { t.entries[2].draft.fp = 7; })],
    ["an entry whose draft.fp is 'x', not a fingerprint", t2TreeWith((t) => { t.entries[2].draft.fp = 'x'; })],
    ['an entry whose draft.size is 1.5', t2TreeWith((t) => { t.entries[2].draft.size = 1.5; })],
    ['an entry with no draft key at all', t2TreeWith((t) => { delete t.entries[2].draft; })],
  ])('%s is schema', (_what, tree) => {
    expect(docsAnswerShape('docs-tree', tree)).toStrictEqual(T2_SCHEMA);
  });

  it.each([
    ['ref.requested a string', t2TreeWith((t) => { t.ref.requested = 'main'; })],
    ['no origin remote and no stamp', t2TreeWith((t) => { t.freshness.remote = null; t.freshness.stamp = null; })],
    ['a listed size of null and a draft with no fp', t2TreeWith((t) => {
      t.entries[0].committed.size = null;
      t.entries[2].draft.fp = null;
      t.entries[2].draft.size = null;
    })],
    ['no entries at all', t2TreeWith((t) => { t.entries = []; })],
    ['a stamp with a failed last outcome', t2TreeWith((t) => { t.freshness.stamp.lastOutcome = 'fetch-transport'; })],
  ])('%s is ok', (_what, tree) => {
    expect(docsAnswerShape('docs-tree', tree)).toStrictEqual({ ok: true });
  });

  it('the order the routes keep: refreshDue is reached only after an ok shape', () => {
    // The carry: `refreshDue` over a tree with no freshness throws a TypeError, so the shape comes first.
    const broken = t2TreeWith((t) => { delete t.freshness; });
    expect(() => refreshDue(broken as unknown as DocsTreeOk)).toThrow(TypeError);
    expect(docsAnswerShape('docs-tree', broken)).toStrictEqual(T2_SCHEMA);
    const tree = t2Tree();
    expect(docsAnswerShape('docs-tree', tree)).toStrictEqual({ ok: true });
    expect(refreshDue(tree as unknown as DocsTreeOk)).toBe(false);
  });
});

describe('W3 T2: docsAnswerShape, the index (refinement (f), W2 carry)', () => {
  const index = (projects: unknown): Record<string, unknown> =>
    ({ v: 1, verb: 'docs-index', ok: true, elapsedMs: 1, unlisted: 0, duplicates: [], projects });

  it('an empty project list is ok, and so is a list of rows', () => {
    expect(docsAnswerShape('docs-index', index([]))).toStrictEqual({ ok: true });
    expect(docsAnswerShape('docs-index', index([{ project: 'demo', state: 'ready', github: { state: 'none' } }])))
      .toStrictEqual({ ok: true });
  });

  it.each([
    ['projects not an array', index({})],
    ['projects absent', { v: 1, verb: 'docs-index', ok: true, elapsedMs: 1 }],
    ['projects [7]', index([7])],
    ['projects [null]', index([null])],
    ['projects [[]]', index([[]])],
  ])('%s is schema', (_what, answer) => {
    expect(docsAnswerShape('docs-index', answer)).toStrictEqual(T2_SCHEMA);
  });
});

describe('W3 T2: docsShowBound, decoded show bytes held to the bound the server declared (refinement (g))', () => {
  const job: DocsJob = { raw: 10, wire: 65552 };

  it('exactly raw bytes is ok; one more is malformed-answer {why:oversize}', () => {
    expect(docsShowBound(job, new Uint8Array(10))).toStrictEqual({ ok: true });
    expect(docsShowBound(job, new Uint8Array(11))).toStrictEqual(T2_OVERSIZE);
  });

  it("the class cap's plan: 2 097 152 bytes ok, 2 097 153 oversize", () => {
    const plan = docsShowPlan('a.md', undefined);
    expect(plan.job.raw).toBe(2097152);
    expect(docsShowBound(plan.job, new Uint8Array(2097152))).toStrictEqual({ ok: true });
    expect(docsShowBound(plan.job, new Uint8Array(2097153))).toStrictEqual(T2_OVERSIZE);
  });

  it('a listed size lowers the bound: a 5-byte listing answered with 6 bytes is oversize', () => {
    const plan = docsShowPlan('a.md', 5);
    expect(docsShowBound(plan.job, new Uint8Array(5))).toStrictEqual({ ok: true });
    expect(docsShowBound(plan.job, new Uint8Array(6))).toStrictEqual(T2_OVERSIZE);
  });

  it('a listed size of 0 holds the answer to no bytes at all', () => {
    expect(docsShowBound(docsShowPlan('a.png', 0).job, new Uint8Array(1))).toStrictEqual(T2_OVERSIZE);
  });
});

/** `type`'s first magic alternative, read from L0's table. */
function t2Runs(type: RasterType): readonly { readonly at: number; readonly bytes: readonly number[] }[] {
  return DOCS_RASTER_TYPES[type].magic[0];
}

/** Bytes that are `type` by L0's table: its first magic alternative's runs, written into 16 zero bytes. */
function t2Magic(type: RasterType): Uint8Array {
  if (type === 'ico') return Uint8Array.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 1, 0, 0, 0, 22, 0, 0, 0, 42]);
  const out = new Uint8Array(16);
  for (const run of t2Runs(type)) out.set(run.bytes, run.at);
  return out;
}

/** `type`'s magic cut one byte short of its last run's end: too short to hold it. */
function t2Short(type: RasterType): Uint8Array {
  const end = Math.max(...t2Runs(type).map((run) => run.at + run.bytes.length));
  return t2Magic(type).slice(0, end - 1);
}

const T2_RASTER_TYPES = Object.keys(DOCS_RASTER_TYPES) as RasterType[];
const T2_SVG_BYTES = new TextEncoder().encode('<svg/>');

describe('W3 T2: docsRasterType, the declared raster type of a path (section 5.2 step 5)', () => {
  it.each([
    ['a.png', 'png'], ['A.PNG', 'png'], ['dir/x.Png', 'png'], ['x.jpg', 'jpeg'], ['x.JPEG', 'jpeg'],
    ['x.jpeg', 'jpeg'], ['x.gif', 'gif'], ['x.webp', 'webp'], ['x.WebP', 'webp'],
    ['x.png.html', null], ['x.svg', null], ['.png', null], ['dir/.png', null], ['x.', null], ['x', null],
    ['dir.png/readme', null], ['x.pngx', null], ['x.md', null],
  ] as const)('%s is %s, agreeing with contentClass', (p, want) => {
    expect(docsRasterType(p)).toBe(want);
    expect(docsRasterType(p) === null).toBe(contentClass(p) !== 'raster');
  });
});

describe("W3 T2: rasterVerdict, the declared type against the bytes (section 5.2 step 5; M5.2's L1 half)", () => {
  it('the table holds the five raster types the spec names', () => {
    expect(T2_RASTER_TYPES).toEqual(['png', 'jpeg', 'gif', 'webp', 'ico']);
  });

  it.each(T2_RASTER_TYPES.flatMap((declared) => T2_RASTER_TYPES.map((actual) => [declared, actual] as const)))(
    'declared %s over the bytes of %s: match only on the diagonal', (declared, actual) => {
      expect(rasterVerdict(declared, t2Magic(actual))).toBe(declared === actual ? 'match' : 'mismatch');
    });

  it.each(T2_RASTER_TYPES)('declared %s: SVG text, no bytes, three bytes and its own magic cut short are mismatch', (d) => {
    expect(rasterVerdict(d, T2_SVG_BYTES)).toBe('mismatch');
    expect(rasterVerdict(d, new Uint8Array(0))).toBe('mismatch');
    expect(rasterVerdict(d, new Uint8Array([0, 1, 2]))).toBe('mismatch');
    expect(rasterVerdict(d, t2Short(d))).toBe('mismatch');
  });
});

/** A show answer for `path`, committed, base64: L1 never re-checks it (the adapter's check 8 did). */
function t2Show(p: string, bytes: Uint8Array): DocsShowOk {
  return {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 4, source: 'committed', section: 'specs', path: p,
    size: bytes.byteLength, sha256: 'f'.repeat(64), encoding: 'base64', b64: Buffer.from(bytes).toString('base64'),
    commit: T2_COMMIT, blob: 'c'.repeat(40), mode: '100644', onRef: 'contains',
  };
}
const t2Committed = (p: string): Extract<DocPin, { kind: 'committed' }> =>
  ({ kind: 'committed', commit: T2_COMMIT, servedRef: T2_SERVED, section: 'specs', path: p });
const t2Draft = (p: string): DocPin =>
  ({ kind: 'draft', branch: 'ws/a', head: T2_COMMIT, section: 'specs', path: p, fp: T2_FP });

describe('W3 T2: docsFileReply, the representation by contentClass(path) alone (section 3.6, section 5.2)', () => {
  it.each([
    ['a.png', 'png', 'image/png'], ['x.jpg', 'jpeg', 'image/jpeg'], ['x.GIF', 'gif', 'image/gif'],
    ['x.webp', 'webp', 'image/webp'], ['x.ico', 'ico', 'image/x-icon'],
  ] as const)('a committed %s holding %s bytes is raw bytes, %s, immutable', (p, type, mime) => {
    const bytes = t2Magic(type);
    const reply: DocsFileReply = docsFileReply(t2Committed(p), t2Show(p, bytes), bytes, 'ccd');
    expect(reply).toStrictEqual({ kind: 'bytes', mime, cacheControl: DOCS_CACHE_IMMUTABLE, bytes });
    if (reply.kind !== 'bytes') throw new Error('not bytes');
    expect(reply.bytes).toBe(bytes);
  });

  it('a draft a.png holding PNG bytes is raw bytes, no-store', () => {
    const bytes = t2Magic('png');
    expect(docsFileReply(t2Draft('a.png'), t2Show('a.png', bytes), bytes, 'ccd'))
      .toStrictEqual({ kind: 'bytes', mime: 'image/png', cacheControl: DOCS_CACHE_NO_STORE, bytes });
  });

  it('a cache hit on a committed raster is the same bytes reply', () => {
    const bytes = t2Magic('gif');
    expect(docsFileReply(t2Committed('x.gif'), t2Show('x.gif', bytes), bytes, 'cache'))
      .toStrictEqual({ kind: 'bytes', mime: 'image/gif', cacheControl: DOCS_CACHE_IMMUTABLE, bytes });
  });

  it.each([
    ['JPEG bytes', t2Magic('jpeg')],
    ['GIF bytes', t2Magic('gif')],
    ['SVG text', T2_SVG_BYTES],
    ['no bytes', new Uint8Array(0)],
    ['three bytes', new Uint8Array([0, 1, 2])],
    ['its own magic cut short', t2Short('png')],
  ] as const)('a.png holding %s is refused: raster-mismatch {declared, size}, no bytes', (_what, bytes) => {
    for (const pin of [t2Committed('a.png'), t2Draft('a.png')]) {
      expect(docsFileReply(pin, t2Show('a.png', bytes), bytes, 'ccd')).toStrictEqual({
        kind: 'refuse', body: { ok: false, failure: 'raster-mismatch', declared: 'png', size: bytes.byteLength },
      });
    }
  });

  it("x.jpg holding PNG bytes names its declared type as the table's key: jpeg", () => {
    const bytes = t2Magic('png');
    expect(docsFileReply(t2Committed('x.jpg'), t2Show('x.jpg', bytes), bytes, 'ccd')).toStrictEqual({
      kind: 'refuse', body: { ok: false, failure: 'raster-mismatch', declared: 'jpeg', size: 16 },
    });
  });

  it.each([
    ['a.md', 'markdown'], ['a.svg', 'svg'], ['a.html', 'html'], ['a.json', 'text'], ['a.woff2', 'other'],
    ['a.pdf', 'pdf'], ['a', 'other'], ['a.png.html', 'html'],
  ] as const)('%s is DocsFileResponse JSON of class %s, from carried', (p, cls) => {
    const bytes = t2Magic('png');
    for (const from of ['ccd', 'cache'] as const) {
      const answer = t2Show(p, bytes);
      const reply = docsFileReply(t2Committed(p), answer, bytes, from);
      expect(reply).toStrictEqual({ kind: 'json', body: { ok: true, contentClass: cls, show: answer, from } });
      if (reply.kind !== 'json') throw new Error('not json');
      expect(reply.body.show).not.toBe(answer);
    }
  });

  it.each(['a.svg', 'a.html', 'a.htm', 'a.md'])('%s never yields raw bytes, even holding PNG bytes, committed or draft', (p) => {
    const bytes = t2Magic('png');
    for (const pin of [t2Committed(p), t2Draft(p)]) {
      expect(docsFileReply(pin, t2Show(p, bytes), bytes, 'ccd').kind).toBe('json');
    }
  });
});

describe("W3 T2: the JSON show is the verified bytes, never the answer's content field (W2 review, check 8)", () => {
  /** A committed utf8 answer for a.md whose `text` is `text`, over `bytes` (the bytes check 8 decoded). */
  function t2Utf8(text: string, bytes: Uint8Array): DocsShowOk {
    const { b64: _b64, ...facts } = t2Show('a.md', bytes);
    return { ...facts, encoding: 'utf8', text };
  }
  const shown = (answer: DocsShowOk, bytes: Uint8Array): DocsShowOk => {
    const reply = docsFileReply(t2Committed('a.md'), answer, bytes, 'ccd');
    if (reply.kind !== 'json') throw new Error('not json');
    return reply.body.show;
  };

  it("a lone-surrogate text (its UTF-8 is the replacement character's bytes) is served as U+FFFD", () => {
    const bytes = new Uint8Array([0xef, 0xbf, 0xbd]);
    const answer = t2Utf8('\ud800', bytes);
    expect(shown(answer, bytes)).toStrictEqual({ ...answer, text: '\ufffd' });
  });

  it('a stray text beside a canonical b64 is dropped: the show carries the b64 alone', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const show = shown({ ...t2Show('a.md', bytes), text: 'not the bytes' }, bytes);
    expect(Object.hasOwn(show, 'text')).toBe(false);
    expect(show).toStrictEqual(t2Show('a.md', bytes));
  });

  it('a stray b64 beside a utf8 text is dropped: the show carries the text alone', () => {
    const bytes = Buffer.from('hi', 'utf8');
    const show = shown({ ...t2Utf8('hi', bytes), b64: 'AAAA' }, bytes);
    expect(Object.hasOwn(show, 'b64')).toBe(false);
    expect(show.text).toBe('hi');
  });

  it('a leading byte-order mark is one of the bytes: the text keeps it', () => {
    const bytes = Buffer.from('\ufeff' + 'hi', 'utf8');
    expect(shown(t2Utf8('\ufeff' + 'hi', bytes), bytes).text).toBe('\ufeff' + 'hi');
  });
});

describe('W3 T2: the raster extension rule in its two homes, held to one table (carried to W7)', () => {
  const spellings = (ext: string): string[] => [ext, ext.toUpperCase(), ext.charAt(0).toUpperCase() + ext.slice(1)];

  it.each(Object.keys(DOCS_RASTER_EXT))(
    '.%s in every ASCII case: raster to contentClass, its type to docsRasterType', (ext) => {
      const want = DOCS_RASTER_EXT[ext as keyof typeof DOCS_RASTER_EXT];
      for (const s of spellings(ext)) {
        const p = `dir/x.${s}`;
        expect(contentClass(p), p).toBe('raster');
        expect(docsRasterType(p), p).toBe(want);
      }
    });

  it.each(['x.' + '\uff50\uff4e\uff47', 'x.p' + '\u0274' + 'g', 'x.' + '\u212a' + 'png'])(
    'a non-ASCII spelling (%s) is raster to neither home', (p) => {
      expect(contentClass(p)).not.toBe('raster');
      expect(docsRasterType(p)).toBeNull();
    });
});

describe('W3 T2: docsKnownSize, a size the server holds (section 6.2: never the request)', () => {
  const listed = (size: number | null): DocsListedFile => ({ blob: 'c'.repeat(40), size, kind: 'file' });
  const COMMITTED = t2Committed('a.md');
  const DRAFT = t2Draft('a.md');

  it.each([
    ['committed, listed size 0: a fact', COMMITTED, listed(0), undefined, 0],
    ['committed, listed size 12', COMMITTED, listed(12), undefined, 12],
    ['committed, listed size null: no fact', COMMITTED, listed(null), undefined, undefined],
    ['committed, unlisted: no fact', COMMITTED, undefined, undefined, undefined],
    ['committed: a draft size is ignored', COMMITTED, listed(12), 9, 12],
    ['committed, unlisted: a draft size is still ignored', COMMITTED, undefined, 9, undefined],
    ['draft with a size of 9', DRAFT, undefined, 9, 9],
    ['draft with a size of 0', DRAFT, undefined, 0, 0],
    ['draft: a listed size is ignored', DRAFT, listed(12), 9, 9],
    ['draft without a size', DRAFT, listed(12), undefined, undefined],
  ] as const)('%s', (_what, pin, entry, draftSize, want) => {
    expect(docsKnownSize(pin, entry, draftSize)).toBe(want);
  });

  it('a listed size of 0 reaches the show plan as a bound of 0', () => {
    expect(docsShowPlan('a.md', docsKnownSize(COMMITTED, listed(0), undefined)).job.raw).toBe(0);
  });
});

describe('W3 T2: docsCacheVerdict and docsCacheFill (section 6.5; refinement (l))', () => {
  const entry = (kind: DocsListedFile['kind']): DocsListedFile => ({ blob: 'c'.repeat(40), size: 12, kind });

  it.each([
    ['unlisted', undefined, 1000, { eligible: false, why: 'unlisted' }],
    ['unlisted, no provenance either', undefined, undefined, { eligible: false, why: 'unlisted' }],
    ['a symlink entry', entry('symlink'), 1000, { eligible: false, why: 'kind' }],
    ['a submodule entry', entry('submodule'), 1000, { eligible: false, why: 'kind' }],
    ['a symlink entry with no provenance: kind first', entry('symlink'), undefined, { eligible: false, why: 'kind' }],
    ['a file whose servedRef was never recorded', entry('file'), undefined, { eligible: false, why: 'provenance' }],
    ['a file recorded 0 ms ago', entry('file'), 0, { eligible: true }],
    ['a file recorded 599 999 ms ago', entry('file'), 599999, { eligible: true }],
    ['a file recorded 600 000 ms ago', entry('file'), 600000, { eligible: false, why: 'provenance' }],
    ['an exec recorded 1000 ms ago', entry('exec'), 1000, { eligible: true }],
    ['a clock that went back: a negative age', entry('file'), -1, { eligible: false, why: 'provenance' }],
    ['a NaN age', entry('file'), NaN, { eligible: false, why: 'provenance' }],
  ] as const)('%s', (_what, listed, age, want) => {
    const verdict: DocsCacheVerdict = docsCacheVerdict(listed, age);
    expect(verdict).toStrictEqual(want);
  });

  it.each([
    ['committed, file', t2Committed('a.md'), entry('file'), true],
    ['committed, exec', t2Committed('a.md'), entry('exec'), true],
    ['committed, symlink', t2Committed('a.md'), entry('symlink'), false],
    ['committed, submodule', t2Committed('a.md'), entry('submodule'), false],
    ['committed, unlisted', t2Committed('a.md'), undefined, false],
    ['draft, listed file', t2Draft('a.md'), entry('file'), false],
    ['draft, unlisted', t2Draft('a.md'), undefined, false],
  ] as const)('fill: %s', (_what, pin, listed, want) => {
    expect(docsCacheFill(pin, listed)).toBe(want);
  });
});

describe("W3 T2: docsCacheHitAnswer, the request's pin over the stored content (section 6.5; refinement (l))", () => {
  const STORED: DocsShowOk = {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 9, source: 'committed', section: 'specs', path: 'old.md', size: 5,
    sha256: 'e'.repeat(64), encoding: 'utf8', text: 'hello', commit: 'c'.repeat(40), blob: '1'.repeat(40),
    mode: '100644', onRef: 'not-contained',
  };
  const PIN = { kind: 'committed', commit: 'd'.repeat(40), servedRef: T2_SERVED, section: 'plans', path: 'new.md' } as const;
  const BLOB = '2'.repeat(40);

  it("answers the pin's commit, section and path, the listing's blob, onRef contains, elapsedMs 0, no mode", () => {
    const hit = docsCacheHitAnswer(STORED, PIN, BLOB);
    expect(hit).toStrictEqual({
      v: 1, verb: 'docs-show', ok: true, elapsedMs: 0, source: 'committed', section: 'plans', path: 'new.md', size: 5,
      sha256: 'e'.repeat(64), encoding: 'utf8', text: 'hello', commit: 'd'.repeat(40), blob: BLOB, onRef: 'contains',
    });
    for (const key of ['mode', 'b64', 'worktree', 'branch', 'head', 'fp']) {
      expect(Object.hasOwn(hit, key), key).toBe(false);
    }
  });

  it('a base64 stored answer keeps b64 and carries no text key', () => {
    const stored: DocsShowOk = { ...STORED, encoding: 'base64', b64: 'aGVsbG8=' };
    delete stored.text;
    const hit = docsCacheHitAnswer(stored, PIN, BLOB);
    expect(hit.encoding).toBe('base64');
    expect(hit.b64).toBe('aGVsbG8=');
    expect(Object.hasOwn(hit, 'text')).toBe(false);
  });

  it('never mutates the stored answer, and answers a new object', () => {
    const before = structuredClone(STORED);
    const hit = docsCacheHitAnswer(STORED, PIN, BLOB);
    expect(STORED).toStrictEqual(before);
    expect(hit).not.toBe(STORED);
  });
});

// ===== Task 11 review 2-1: a bodiless response is not a content type to refuse =====
import { docsHookVerdict } from '../src/docs/policy.js';

describe('T11 review 2-1: docsHookVerdict passes a response with no payload and no content type, decorated', () => {
  const NO_STORE = { ...DOCS_RESPONSE_HEADERS, 'cache-control': 'no-store' };
  const IMMUTABLE = 'private, max-age=31536000, immutable';
  const JSON_CT = 'application/json; charset=utf-8';

  it.each([
    ["the gate's bodiless 401", 401], ["the gate's bodiless 403", 403], ['a bodiless 500', 500],
  ] as const)('%s passes with the four headers and no-store', (_what, status) => {
    expect(docsHookVerdict(true, status, '', undefined)).toStrictEqual({ kind: 'pass', headers: NO_STORE });
  });

  it('a bodiless 200 with no cache-control is no-store too, and a route-set value is kept', () => {
    expect(docsHookVerdict(true, 200, '', undefined)).toStrictEqual({ kind: 'pass', headers: NO_STORE });
    expect(docsHookVerdict(true, 200, '', 'no-store')).toStrictEqual({ kind: 'pass', headers: DOCS_RESPONSE_HEADERS });
  });

  it.each([200, 401, 403, 500])('a response WITH a body and no content type is still refused (%i)', (status) => {
    expect(docsHookVerdict(false, status, '', undefined)).toStrictEqual(docsSendPolicy(status, '', undefined));
    expect(docsHookVerdict(false, status, '', undefined).kind).toBe('refuse');
  });

  it.each(['text/html', 'text/plain; charset=utf-8', 'image/svg+xml'])(
    'a bodiless response that DOES carry the forbidden type %j is still refused', (ct) => {
      expect(docsHookVerdict(true, 200, ct, undefined)).toStrictEqual(docsSendPolicy(200, ct, undefined));
      expect(docsHookVerdict(true, 200, ct, undefined).kind).toBe('refuse');
    });

  it.each([
    [200, JSON_CT, undefined], [200, 'image/png', IMMUTABLE], [404, JSON_CT, IMMUTABLE], [200, 'text/html', undefined],
  ] as const)('a response with a body answers exactly docsSendPolicy: %i %j', (status, ct, cc) => {
    expect(docsHookVerdict(false, status, ct, cc)).toStrictEqual(docsSendPolicy(status, ct, cc));
  });

  it('a bodiless pass carries no content-type header: it decorates, it does not type', () => {
    const v = docsHookVerdict(true, 401, '', undefined);
    expect(v.kind).toBe('pass');
    expect(Object.keys(v.headers)).not.toContain('content-type');
  });
});

describe('T11 review 3-1: a tree answer naming another project is refused, never filed under it', () => {
  const PIN = { ok: false, failure: 'malformed-answer', why: 'pin' };

  it.each([
    ['the requested project', 'a', 'a', true],
    ['another project', 'demo', 'a', false],
    ['a case-different project', 'Demo', 'demo', false],
    ['a padded project', 'a ', 'a', false],
    ['an empty project', '', 'a', false],
    ['an absent project', undefined, 'a', false],
    ['null', null, 'a', false],
    ['an array holding the project', ['a'], 'a', false],
    ['a number', 1, '1', false],
  ] as const)('%s: ok is %s only for exactly the requested project', (_label, echoed, requested, ok) => {
    const verdict = docsTreeEcho({ project: echoed } as unknown as DocsTreeOk, requested);
    expect(verdict).toStrictEqual(ok ? { ok: true } : PIN);
  });

  it('each refusal is a fresh body', () => {
    const one = docsTreeEcho({ project: 'x' } as unknown as DocsTreeOk, 'a');
    const two = docsTreeEcho({ project: 'x' } as unknown as DocsTreeOk, 'a');
    expect(one).not.toBe(two);
  });
});

// ===== Task 11 review 3-2: the blob cache holds only the verified content =====
import { docsStoredShow } from '../src/docs/policy.js';

describe('T11 review 3-2: docsStoredShow keeps the three facts and the one content field the encoding names', () => {
  const FACTS = { v: 1, verb: 'docs-show', ok: true, elapsedMs: 9, source: 'committed', section: 'specs', path: 'a.md' } as const;
  const SHA = 'e'.repeat(64);
  const keys = (v: object): string[] => Object.keys(v).sort();

  it('utf8: text rebuilt from the bytes; every other key, a stray b64 and an unknown one included, is dropped', () => {
    const answer = { ...FACTS, size: 4, sha256: SHA, encoding: 'utf8', text: 'stale', b64: 'AAAA', junk: 'x'.repeat(100),
      commit: 'c'.repeat(40), blob: 'b'.repeat(40), onRef: 'contains' } as unknown as DocsShowOk;
    const stored = docsStoredShow(answer, new TextEncoder().encode('# a\n'));
    expect(stored).toStrictEqual({ size: 4, sha256: SHA, encoding: 'utf8', text: '# a\n' });
  });

  it('base64: the answer\'s b64 only; a stray text, even empty, is dropped', () => {
    const answer = { ...FACTS, size: 3, sha256: SHA, encoding: 'base64', b64: 'AQID', text: '', junk: 1 } as unknown as DocsShowOk;
    const stored = docsStoredShow(answer, new Uint8Array([1, 2, 3]));
    expect(stored).toStrictEqual({ size: 3, sha256: SHA, encoding: 'base64', b64: 'AQID' });
    expect(keys(stored)).toStrictEqual(['b64', 'encoding', 'sha256', 'size']);
  });

  it('answers a new object and never writes the answer', () => {
    const answer = { ...FACTS, size: 0, sha256: SHA, encoding: 'utf8', text: '', junk: 1 } as unknown as DocsShowOk;
    const before = structuredClone(answer);
    const stored = docsStoredShow(answer, new Uint8Array(0));
    expect(answer).toStrictEqual(before);
    expect(stored).not.toBe(answer);
    expect(stored).toStrictEqual({ size: 0, sha256: SHA, encoding: 'utf8', text: '' });
  });
});

describe('FR1 review F4: the tree shape guard refuses a non-finite attemptAgeMs and an entry path that is not key text', () => {
  it.each([
    ['stamp.attemptAgeMs Infinity (what 1e999 parses to)', t2TreeWith((t) => { t.freshness.stamp.attemptAgeMs = Infinity; })],
    ['stamp.attemptAgeMs NaN', t2TreeWith((t) => { t.freshness.stamp.attemptAgeMs = NaN; })],
    ['an entry whose path is empty', t2TreeWith((t) => { t.entries[0].path = ''; })],
    ['an entry whose path holds a NUL', t2TreeWith((t) => { t.entries[0].path = 'a' + String.fromCharCode(0) + 'b'; })],
  ])('%s is schema', (_what, tree) => {
    expect(docsAnswerShape('docs-tree', tree)).toStrictEqual(T2_SCHEMA);
  });

  it('1e999 in a JSON text is Infinity, so the first case is reachable from a ccd line', () => {
    expect(JSON.parse('{"attemptAgeMs":1e999}').attemptAgeMs).toBe(Infinity);
  });
});

import { fetchAdmit, laneLarge, laneOverflow } from '../src/docs/policy.js';

describe('FR1 review F8: lane verdicts are L1\'s', () => {
  it.each([
    [DOCS_LANE_LARGE_RAW - 1, false],
    [DOCS_LANE_LARGE_RAW, false],
    [DOCS_LANE_LARGE_RAW + 1, true],
  ])('laneLarge: raw %i is large=%s (exactly at the bound is not large)', (raw, large) => {
    expect(laneLarge({ raw, wire: 0 })).toBe(large);
  });

  it.each([
    ['read', DOCS_LANE_QUEUE - 1, false],
    ['read', DOCS_LANE_QUEUE, false],
    ['read', DOCS_LANE_QUEUE + 1, true],
    ['fetch', DOCS_FETCH_QUEUE - 1, false],
    ['fetch', DOCS_FETCH_QUEUE, false],
    ['fetch', DOCS_FETCH_QUEUE + 1, true],
  ] as const)('laneOverflow: the %s lane with %i waiting overflows=%s', (lane, waiting, over) => {
    expect(laneOverflow(lane, waiting)).toBe(over);
  });

  it.each([
    [0, false, 'start'],
    [0, true, 'skip'],
    [DOCS_FETCH_GLOBAL - 1, false, 'start'],
    [DOCS_FETCH_GLOBAL - 1, true, 'skip'],
    [DOCS_FETCH_GLOBAL, false, 'full'],
    [DOCS_FETCH_GLOBAL, true, 'full'],
    [DOCS_FETCH_GLOBAL + 1, true, 'full'],
  ] as const)('fetchAdmit: %i running, key running=%s is %s (full wins over skip)', (running, keyRunning, word) => {
    expect(fetchAdmit(running, keyRunning)).toBe(word);
  });
});

// ===== W5b-1 Task 9: the history read's L1 (rich-docs spec G4, M9.7, refinement (f)) =====
// The history query, the log shape check, the history job and the log flight key. Every expected value is written out
// from the spec; the caps come from L0, never typed.
//
// Imports sit here for W2 Task 3's reason: no line above this block moves.
import { HISTORY_JOB, docsLogFlightKey } from '../src/docs/policy.js';
import {
  DOCS_LOG_AUTHOR_MAX_CHARS, DOCS_LOG_MAX_ENTRIES, DOCS_LOG_MAX_WIRE_BYTES, DOCS_LOG_SUBJECT_MAX_CHARS, redactDocsText,
} from '../../shared/docs.js';

describe('W5b-1 T9: parseDocsApiQuery history (rich-docs spec G4)', () => {
  const OK = `commit=${T3_COMMIT}&section=vision&path=a.md`;
  const WANT = { ok: true, req: { route: 'history', ask: { commit: T3_COMMIT, section: 'vision', path: 'a.md' } } };

  it.each([
    ['commit, section, path', OK],
    ['path, section, commit', `path=a.md&section=vision&commit=${T3_COMMIT}`],
    ['section, path, commit', `section=vision&path=a.md&commit=${T3_COMMIT}`],
  ])('the three keys parse in any order: %s', (_what, search) => {
    expect(parseDocsApiQuery('history', form(search))).toStrictEqual(WANT);
  });

  it.each([
    ['commit', `section=vision&path=a.md`],
    ['section', `commit=${T3_COMMIT}&path=a.md`],
    ['path', `commit=${T3_COMMIT}&section=vision`],
    ['all three', ''],
  ])('a missing %s is bad-query pin-shape', (_what, search) => {
    expect(parseDocsApiQuery('history', form(search))).toStrictEqual(badQuery('pin-shape'));
  });

  it.each(['commit', 'section', 'path'])('a repeated %s is bad-query repeated', (key) => {
    expect(parseDocsApiQuery('history', form(`${OK}&${key}=x`))).toStrictEqual(badQuery('repeated', key));
  });

  it.each([
    ['servedRef', 'servedRef=refs/remotes/origin/main'],
    ['branch', 'branch=ws/a'],
    ['maxBytes', 'maxBytes=10'],
  ])('an unknown key (%s) is bad-query unknown', (key, extra) => {
    expect(parseDocsApiQuery('history', form(`${OK}&${extra}`))).toStrictEqual(badQuery('unknown', key));
  });

  it('a short commit is bad-commit', () => {
    expect(parseDocsApiQuery('history', form(`commit=abc&section=vision&path=a.md`))).toStrictEqual(refusal('bad-commit'));
  });

  it('an uppercase commit of 40 hex digits is bad-commit', () => {
    const upper = T3_COMMIT.toUpperCase();
    expect(upper).not.toBe(T3_COMMIT);   // CONTROL: the fixture commit holds letters, so the upper form differs
    expect(parseDocsApiQuery('history', form(`commit=${upper}&section=vision&path=a.md`))).toStrictEqual(refusal('bad-commit'));
  });

  it('a section outside the six, wiki, is bad-section', () => {
    expect(parseDocsApiQuery('history', form(`commit=${T3_COMMIT}&section=wiki&path=a.md`)))
      .toStrictEqual(refusal('bad-section'));
  });

  it('a parent step in the path is bad-path', () => {
    expect(parseDocsApiQuery('history', form(`commit=${T3_COMMIT}&section=vision&path=../a`))).toStrictEqual(refusal('bad-path'));
  });

  it("the first fault wins in ccd's argv order: commit, then section, then path", () => {
    expect(parseDocsApiQuery('history', form('commit=abc&section=wiki&path=../a'))).toStrictEqual(refusal('bad-commit'));
    expect(parseDocsApiQuery('history', form(`commit=${T3_COMMIT}&section=wiki&path=../a`)))
      .toStrictEqual(refusal('bad-section'));
  });
});

describe('W5b-1 T9: docsAnswerShape docs-log (rich-docs spec G4, M9.7)', () => {
  const sha = (c: string): string => c.repeat(40);
  const entry = (over: Record<string, unknown> = {}): Record<string, unknown> =>
    ({ sha: sha('a'), parent: sha('b'), date: '2026-11-01T10:00:00+00:00', author: 'Ann Author', subject: 'Reword intro', ...over });
  const log = (over: Record<string, unknown> = {}): Record<string, unknown> =>
    ({ v: 1, verb: 'docs-log', ok: true, elapsedMs: 3, commit: sha('c'), section: 'vision', path: 'a.md',
      entries: [entry(), entry({ sha: sha('b'), parent: null })], truncated: false, ...over });
  /** A subject the docs redactor rewrites; the precondition is measured in the case below. */
  const SECRET = 'see https://user:pass@example.invalid/x';

  it('a good answer passes, and so does an empty history and exactly the entries cap', () => {
    expect(docsAnswerShape('docs-log', log())).toStrictEqual({ ok: true });
    expect(docsAnswerShape('docs-log', log({ entries: [] }))).toStrictEqual({ ok: true });
    expect(docsAnswerShape('docs-log', log({ entries: Array.from({ length: DOCS_LOG_MAX_ENTRIES }, () => entry()) })))
      .toStrictEqual({ ok: true });
  });

  it('the redactor does rewrite the unredacted fixture (the precondition of the case below)', () => {
    expect(redactDocsText(SECRET)).not.toBe(SECRET);
  });

  it.each([
    ['one entry over the cap', log({ entries: Array.from({ length: DOCS_LOG_MAX_ENTRIES + 1 }, () => entry()) })],
    ['a short sha', log({ entries: [entry({ sha: 'abc' })] })],
    ['a short parent', log({ entries: [entry({ parent: 'abc' })] })],
    ['a non-hex parent', log({ entries: [entry({ parent: 'z'.repeat(40) })] })],
    ['an undefined parent', log({ entries: [entry({ parent: undefined })] })],
    ['a non-text date', log({ entries: [entry({ date: 5 })] })],
    ['a subject of one code point over the cap', log({ entries: [entry({ subject: 'x'.repeat(DOCS_LOG_SUBJECT_MAX_CHARS + 1) })] })],
    ['an author of one code point over the cap', log({ entries: [entry({ author: 'x'.repeat(DOCS_LOG_AUTHOR_MAX_CHARS + 1) })] })],
    ['a non-boolean truncated', log({ truncated: 'no' })],
    ['a missing truncated', log({ truncated: undefined })],
    ['entries that are not an array', log({ entries: {} })],
    ['an entry that is not an object', log({ entries: [null] })],
    ['an unredacted subject', log({ entries: [entry({ subject: SECRET })] })],
    ['an unredacted author', log({ entries: [entry({ author: SECRET })] })],
  ])('%s is schema', (_what, answer) => {
    expect(docsAnswerShape('docs-log', answer)).toStrictEqual(T2_SCHEMA);
  });

  it('a token mask that the cap cut inside still passes: the check is redact-then-cut, not a fixed point', () => {
    // ccd redacts, then cuts to the cap in code points, so a `?token=***` mask can end at the cap as `?token=*`.
    const cutAt = (text: string, max: number): string => [...redactDocsText(text)].slice(0, max).join('');
    const subject = cutAt(`${'s'.repeat(192)}?token=abcdef`, DOCS_LOG_SUBJECT_MAX_CHARS);
    const author = cutAt(`${'a'.repeat(92)}?token=xyz`, DOCS_LOG_AUTHOR_MAX_CHARS);
    // The cut shape: it ends inside the mask, at exactly the cap.
    expect(subject.endsWith('?token=*')).toBe(true);
    expect([...subject]).toHaveLength(DOCS_LOG_SUBJECT_MAX_CHARS);
    expect(author.endsWith('?token=*')).toBe(true);
    expect([...author]).toHaveLength(DOCS_LOG_AUTHOR_MAX_CHARS);
    // POSITIVE CONTROL: neither cut is a fixed point of the redactor (it would lengthen the mask), so a check that only
    // re-ran the redactor would refuse both, which is the defect this case guards.
    expect(redactDocsText(subject)).not.toBe(subject);
    expect(redactDocsText(author)).not.toBe(author);
    expect(docsAnswerShape('docs-log', log({ entries: [entry({ subject, author })] }))).toStrictEqual({ ok: true });
    // The same texts as ccd would NOT have produced them are still refused: the unredacted token inside the cap.
    expect(docsAnswerShape('docs-log', log({ entries: [entry({ subject: `${'s'.repeat(100)}?token=abcdef` })] })))
      .toStrictEqual(T2_SCHEMA);
  });

  it('the caps count code points, not UTF-16 units: a subject of exactly the cap in astral characters passes', () => {
    const subject = '\u{1F600}'.repeat(DOCS_LOG_SUBJECT_MAX_CHARS);
    expect(docsAnswerShape('docs-log', log({ entries: [entry({ subject })] }))).toStrictEqual({ ok: true });
  });
});

describe('W5b-1 T9: the history flight key and job (rich-docs spec G4)', () => {
  const ASK = { commit: 'a'.repeat(40), section: 'vision', path: 'a.md' } as const;
  const base = docsLogFlightKey('n', 'demo', ASK);

  it.each([
    ['node', docsLogFlightKey('m', 'demo', ASK)],
    ['project', docsLogFlightKey('n', 'other', ASK)],
    ['commit', docsLogFlightKey('n', 'demo', { ...ASK, commit: 'b'.repeat(40) })],
    ['section', docsLogFlightKey('n', 'demo', { ...ASK, section: 'promise' })],
    ['path', docsLogFlightKey('n', 'demo', { ...ASK, path: 'b.md' })],
  ])('differs when only the %s differs', (_what, other) => {
    expect(other).not.toBe(base);
  });

  it('is the same for the same ask, and is no other lane key', () => {
    expect(docsLogFlightKey('n', 'demo', { ...ASK })).toBe(base);
    expect(base).not.toBe(docsShowFlightKey('n', 'demo', { kind: 'committed', commit: ASK.commit,
      servedRef: 'refs/remotes/origin/main', section: ASK.section, path: ASK.path }, 0));
  });

  it("HISTORY_JOB is ccd's framed log bound on both sides, and frozen", () => {
    expect(HISTORY_JOB).toStrictEqual({ raw: DOCS_LOG_MAX_WIRE_BYTES, wire: DOCS_LOG_MAX_WIRE_BYTES });
    expect(DOCS_LOG_MAX_WIRE_BYTES).toBe(131072);
    expect(Object.isFrozen(HISTORY_JOB)).toBe(true);
  });
});

// ===== X2 P1.3: the range query, its plan, its flight key and its gate =====
import {
  RANGE_PREPARE_JOB, docsRangeAnswerShape, docsRangeFlightKey, docsRangePlan, rangeFrameJob, type DocsRangeQuery,
} from '../src/docs/policy.js';
import { DOCS_CAP, DOCS_RANGE_CAP, type CcdArgv } from '../src/ccdargv.js';
import { ccdDocsReader } from '../src/docs/ccdsource.js';
import type { CcdResult } from '../src/lifecycle.js';
import {
  DOCS_ENVELOPE_RESERVE, DOCS_RANGE_FRAME_BYTES, DOCS_RANGE_MAX_BYTES, docsRangePinText, parseDocsRangeCount,
  parseDocsRangePinText, type DocsRangePin,
} from '../../shared/docs.js';

describe('X2 P1.3: the range plan, query and gate', () => {
  const C = 'a'.repeat(40);
  const SNAP = 'e'.repeat(32);
  const BLOB: DocsRangePin = { kind: 'blob', sha: 'b'.repeat(40) };
  const FP: DocsRangePin = { kind: 'fp', sha: 'c'.repeat(64) };
  const STAT: DocsRangePin = { kind: 'stat', size: 10, mtimeNs: '1700000000000000000' };
  const committed = (pin: DocsRangePin = BLOB): DocsRangeQuery['target'] =>
    ({ where: { commit: C }, section: 'specs', path: 'a.md', pin });
  const draft = (pin: DocsRangePin = FP): DocsRangeQuery['target'] =>
    ({ where: { branch: 'ws/a', head: C }, section: 'specs', path: 'a.md', pin });
  const frame = (offset: number, length: number): NonNullable<DocsRangeQuery['frame']> => ({ snapshot: SNAP, offset, length });

  it('docs-policy: range plan refuses length above DOCS_RANGE_FRAME_BYTES', () => {
    expect(DOCS_RANGE_FRAME_BYTES).toBe(524288);
    expect(docsRangePlan({ target: committed(), frame: frame(0, DOCS_RANGE_FRAME_BYTES) })).toMatchObject({ ok: true });
    expect(docsRangePlan({ target: committed(), frame: frame(0, DOCS_RANGE_FRAME_BYTES + 1) }))
      .toStrictEqual({ ok: false, failure: 'range-too-large', size: DOCS_RANGE_FRAME_BYTES + 1, cap: DOCS_RANGE_FRAME_BYTES });
  });

  it('a frame may end at the range ceiling and not one byte past it', () => {
    expect(docsRangePlan({ target: committed(), frame: frame(DOCS_RANGE_MAX_BYTES - 1, 1) })).toMatchObject({ ok: true });
    expect(docsRangePlan({ target: committed(), frame: frame(DOCS_RANGE_MAX_BYTES, 1) }))
      .toStrictEqual({ ok: false, failure: 'range-too-large', size: DOCS_RANGE_MAX_BYTES + 1, cap: DOCS_RANGE_MAX_BYTES });
  });

  it('a stat pin of the ceiling\'s size plans, and one byte more is range-too-large for a prepare and a frame alike', () => {
    const at = { kind: 'stat', size: DOCS_RANGE_MAX_BYTES, mtimeNs: '1' } as const;
    const over = { kind: 'stat', size: DOCS_RANGE_MAX_BYTES + 1, mtimeNs: '1' } as const;
    expect(docsRangePlan({ target: draft(at), frame: null })).toMatchObject({ ok: true });
    for (const step of [null, frame(0, 1)]) {
      expect(docsRangePlan({ target: draft(over), frame: step }))
        .toStrictEqual({ ok: false, failure: 'range-too-large', size: DOCS_RANGE_MAX_BYTES + 1, cap: DOCS_RANGE_MAX_BYTES });
    }
  });

  it('a committed leaf takes a blob pin only, a draft an fp or a stat pin (ccd\'s own bad-fingerprint otherwise)', () => {
    const word = { ok: false, failure: 'bad-fingerprint' };
    expect(docsRangePlan({ target: committed(FP), frame: null })).toStrictEqual(word);
    expect(docsRangePlan({ target: committed(STAT), frame: null })).toStrictEqual(word);
    expect(docsRangePlan({ target: draft(BLOB), frame: null })).toStrictEqual(word);
    expect(docsRangePlan({ target: committed(BLOB), frame: null })).toMatchObject({ ok: true });
    expect(docsRangePlan({ target: draft(FP), frame: null })).toMatchObject({ ok: true });
    expect(docsRangePlan({ target: draft(STAT), frame: null })).toMatchObject({ ok: true });
  });

  it('the jobs: a prepare carries no content, a frame its own length framed as base64', () => {
    expect(RANGE_PREPARE_JOB).toStrictEqual({ raw: 0, wire: DOCS_ENVELOPE_RESERVE, prepare: true });
    expect(Object.isFrozen(RANGE_PREPARE_JOB)).toBe(true);
    expect(rangeFrameJob(DOCS_RANGE_FRAME_BYTES)).toStrictEqual({ raw: 524288, wire: showWire(524288) });
    expect(docsRangePlan({ target: committed(), frame: null })).toMatchObject({ job: RANGE_PREPARE_JOB });
    expect(docsRangePlan({ target: committed(), frame: frame(0, 100) })).toMatchObject({ job: { raw: 100, wire: showWire(100) } });
    expect(laneLarge(rangeFrameJob(DOCS_RANGE_FRAME_BYTES))).toBe(false);
  });

  it('the pin text round-trips through its one writer and its one reader, and each form refuses its near miss', () => {
    for (const pin of [BLOB, FP, STAT, { kind: 'stat', size: 0, mtimeNs: '0' } as const]) {
      expect(parseDocsRangePinText(docsRangePinText(pin))).toStrictEqual(pin);
    }
    for (const bad of ['', 'blob:', `blob:${'b'.repeat(39)}`, `fp:${'c'.repeat(63)}`, `fp:${'C'.repeat(64)}`, 'stat:1', 'stat:01:1',
      'stat:12345678901:1', 'stat:1:01', 'stat:-1:1', 'stat:1:1:1', `sha:${'b'.repeat(40)}`, `blob:${'b'.repeat(40)}:`]) {
      expect(parseDocsRangePinText(bad), bad).toBeNull();
    }
    expect(parseDocsRangeCount('0')).toBe(0);
    expect(parseDocsRangeCount('9999999999')).toBe(9999999999);
    for (const bad of ['', '00', '01', '10000000000', '-1', '1.5', ' 1', '1e3']) expect(parseDocsRangeCount(bad), bad).toBeNull();
  });

  const Q = { commit: C, section: 'specs', path: 'a.md', pin: docsRangePinText(BLOB) };
  it('the query parser reads a prepare and a frame, and a repeated or an unknown key first', () => {
    expect(parseDocsApiQuery('range', { ...Q, prepare: '1' })).toStrictEqual({
      ok: true, req: { route: 'range', query: { target: committed(), frame: null } },
    });
    expect(parseDocsApiQuery('range', { ...Q, snapshot: SNAP, offset: '5', length: '6' })).toStrictEqual({
      ok: true, req: { route: 'range', query: { target: committed(), frame: frame(5, 6) } },
    });
    expect(parseDocsApiQuery('range', { ...Q, prepare: '1', node: 'x' })).toStrictEqual(
      { ok: false, failure: 'bad-query', key: 'node', why: 'unknown' });
    expect(parseDocsApiQuery('range', { ...Q, prepare: ['1', '1'] })).toStrictEqual(
      { ok: false, failure: 'bad-query', key: 'prepare', why: 'repeated' });
  });

  it('docs-policy: no range for a ccd without docs-range-v1 (unsupported, zero execs)', async () => {
    const calls: string[][] = [];
    const run = async (argv: CcdArgv): Promise<CcdResult> => {
      calls.push([...argv]);
      return { ran: true, ok: true, stdout: '', stderr: '', killed: false, signal: null };
    };
    const src = { node: 'n', project: 'demo' };
    for (const verbs of [['caps', DOCS_CAP], ['caps', 'docs-show-range'], ['caps']]) {
      const reader = ccdDocsReader({ runCcd: run, fleetState: { ccdVerbs: verbs } });
      const unsupported = { ok: false, failure: 'unsupported' };
      expect(await reader.range.prepare(src, committed()), verbs.join()).toStrictEqual(unsupported);
      expect(await reader.range.frame(src, committed(), frame(0, 1)), verbs.join()).toStrictEqual(unsupported);
    }
    for (const fleetState of [{ ccdVerbs: null }, undefined]) {
      const reader = ccdDocsReader({ runCcd: run, fleetState });
      expect(await reader.range.prepare(src, committed())).toStrictEqual({ ok: false, failure: 'caps-unknown' });
    }
    expect(calls).toEqual([]);
    // With the token, each call is one exec.
    const ready = ccdDocsReader({ runCcd: run, fleetState: { ccdVerbs: ['caps', DOCS_CAP, DOCS_RANGE_CAP] } });
    await ready.range.prepare(src, committed());
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe('docs-show-range');
  });

  it('the answer shape: a prepare and a frame each need their fields, and nothing deeper than the answer bound', () => {
    const prepare = { snapshot: SNAP, size: 5, digest: 'c'.repeat(64) };
    const framed = { snapshot: SNAP, offset: 0, bytesB64: 'AAAA', digest: 'c'.repeat(64), total: 5 };
    expect(docsRangeAnswerShape('prepare', prepare)).toStrictEqual({ ok: true });
    expect(docsRangeAnswerShape('frame', framed)).toStrictEqual({ ok: true });
    for (const bad of [{ ...prepare, size: DOCS_RANGE_MAX_BYTES + 1 }, { ...prepare, size: 1.5 }, { ...prepare, snapshot: 'x' },
      { ...prepare, digest: 'x' }, { ...prepare, size: undefined }, 5, null, []]) {
      expect(docsRangeAnswerShape('prepare', bad), JSON.stringify(bad)).toMatchObject({ failure: 'malformed-answer', why: 'schema' });
    }
    for (const bad of [{ ...framed, offset: -1 }, { ...framed, total: 'x' }, { ...framed, bytesB64: 5 }, { ...framed, digest: 'x' },
      { ...framed, bytesB64: 'A'.repeat(699053) }]) {
      expect(docsRangeAnswerShape('frame', bad), JSON.stringify(bad)).toMatchObject({ failure: 'malformed-answer', why: 'schema' });
    }
    expect(docsRangeAnswerShape('frame', { ...framed, bytesB64: 'A'.repeat(699052) })).toStrictEqual({ ok: true });
  });

  it('the flight key differs by each field, and by prepare against frame', () => {
    const base = docsRangeFlightKey('n', 'demo', committed(), null);
    const others = [
      docsRangeFlightKey('m', 'demo', committed(), null), docsRangeFlightKey('n', 'other', committed(), null),
      docsRangeFlightKey('n', 'demo', draft(), null),
      docsRangeFlightKey('n', 'demo', { ...committed(), where: { commit: 'b'.repeat(40) } }, null),
      docsRangeFlightKey('n', 'demo', { ...committed(), section: 'plans' }, null),
      docsRangeFlightKey('n', 'demo', { ...committed(), path: 'b.md' }, null),
      docsRangeFlightKey('n', 'demo', committed({ kind: 'blob', sha: 'd'.repeat(40) }), null),
      docsRangeFlightKey('n', 'demo', committed(), frame(0, 1)),
    ];
    expect(new Set([base, ...others]).size).toBe(others.length + 1);
    const framed = docsRangeFlightKey('n', 'demo', committed(), frame(0, 1));
    expect(docsRangeFlightKey('n', 'demo', committed(), frame(1, 1))).not.toBe(framed);
    expect(docsRangeFlightKey('n', 'demo', committed(), frame(0, 2))).not.toBe(framed);
    expect(docsRangeFlightKey('n', 'demo', committed(), { ...frame(0, 1), snapshot: 'f'.repeat(32) })).not.toBe(framed);
    expect(docsRangeFlightKey('n', 'demo', committed(), frame(0, 1))).toBe(framed);
  });
});

// ===== X2 P2.3: the outside-folder gate, label, path, Add body, queries and plan =====
import {
  DOCS_FOLDER_PATH_MAX_BYTES, docsFolderAnswerShape, docsFolderFileReply, docsFolderKey, docsFolderLabelRows,
  docsFolderListFlightKey, docsFolderRangeFlightKey, docsFolderRangePlan, docsFolderShowFlightKey, docsFolderTreeFlightKey,
  docsFolderFailureBody, docsFolderPathRows, docsFolderTreeBody, folderGateRefusal, folderReadGate, folderRemoveGate, isDocsFolderPath,
  parseDocsFolderAddBody, parseDocsFolderLabel, type DocsFolderRangeQuery,
} from '../src/docs/policy.js';
import { DOCS_FOLDER_LABEL_RE, type DocsFolderShowOk } from '../../shared/docs.js';

describe('X2 P2.3: folderReadGate (M11.6) and the refusal it answers with', () => {
  it('folderReadGate: dark is auth-off whatever the session, armed without a session is unauthenticated, armed with one allows', () => {
    expect(folderReadGate('dark', true)).toBe('auth-off');
    expect(folderReadGate('dark', false)).toBe('auth-off');
    expect(folderReadGate('armed', false)).toBe('unauthenticated');
    expect(folderReadGate('armed', true)).toBe('allow');
  });

  it('the refusal is a docs failure body of the gate\'s own word, at the account gate\'s status for it', () => {
    expect(folderGateRefusal('auth-off')).toStrictEqual({ ok: false, failure: 'auth-off' });
    expect(folderGateRefusal('unauthenticated')).toStrictEqual({ ok: false, failure: 'unauthenticated' });
    expect(DOCS_FAILURE_HTTP['auth-off']).toBe(501);
    expect(DOCS_FAILURE_HTTP['unauthenticated']).toBe(401);
  });
});

describe('X2 P2.3: the label and the Add path are decided here, before any verb', () => {
  it('parseDocsFolderLabel: the grammar of shared/docs.ts, nothing else, and the refusal never echoes the text', () => {
    for (const ok of ['a', '0', 'notes', 'team-a', 'a-', 'a'.repeat(32)]) {
      expect(parseDocsFolderLabel(ok), ok).toStrictEqual({ ok: true, label: ok });
      expect(DOCS_FOLDER_LABEL_RE.test(ok), ok).toBe(true);
    }
    for (const bad of ['', '..', '.', 'a/b', '.x', '-a', 'A', 'a b', 'a.b', 'a_b', 'a'.repeat(33), 'a\u0001', 'a\n', 'café', 5, null, undefined, ['a']]) {
      const got = parseDocsFolderLabel(bad);
      expect(got, String(bad)).toStrictEqual({ ok: false, failure: 'bad-label' });
    }
  });

  it('isDocsFolderPath: absolute, no dot or dot-dot component, no empty component, no control, bounded', () => {
    for (const ok of ['/a', '/a/b', '/home/user/notes', '/a b/c', '/a.b/.hidden/c', '/café', '/a/..b', '/a/b.']) {
      expect(isDocsFolderPath(ok), ok).toBe(true);
    }
    for (const bad of ['', '/', 'a', 'a/b', './a', '../a', '/a/', '/a//b', '//a', '/a/./b', '/a/..', '/..', '/a/../b', '/a\u0000b', '/a\u001fb',
      '/a\u007fb', '/a\u0085b', '/a\nb', '/a\ud800b']) {
      expect(isDocsFolderPath(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('isDocsFolderPath: the bound is in UTF-8 bytes, 4096 passes and 4097 does not', () => {
    expect(DOCS_FOLDER_PATH_MAX_BYTES).toBe(4096);
    expect(isDocsFolderPath('/' + 'x'.repeat(4095))).toBe(true);
    expect(isDocsFolderPath('/' + 'x'.repeat(4096))).toBe(false);
    // 2048 two-byte letters after the slash are 4096 bytes plus one, though only 2049 characters.
    expect(isDocsFolderPath('/' + 'é'.repeat(2048))).toBe(false);
    expect(isDocsFolderPath('/' + 'é'.repeat(2047) + 'x')).toBe(true);
  });

  it('parseDocsFolderAddBody: a plain object with exactly label and path, each in its grammar, refusing without the path', () => {
    expect(parseDocsFolderAddBody({ label: 'notes', path: '/a/b' })).toStrictEqual({ ok: true, req: { label: 'notes', path: '/a/b' } });
    expect(parseDocsFolderAddBody('x')).toStrictEqual({ ok: false, failure: 'bad-query', why: 'body' });
    expect(parseDocsFolderAddBody(null)).toStrictEqual({ ok: false, failure: 'bad-query', why: 'body' });
    expect(parseDocsFolderAddBody([])).toStrictEqual({ ok: false, failure: 'bad-query', why: 'body' });
    expect(parseDocsFolderAddBody({ label: 'n', path: '/a', z: 1, y: 2 })).toStrictEqual({ ok: false, failure: 'bad-query', key: 'y', why: 'unknown' });
    expect(parseDocsFolderAddBody({ path: '/a' })).toStrictEqual({ ok: false, failure: 'bad-query', key: 'label', why: 'body' });
    expect(parseDocsFolderAddBody({ label: 'n' })).toStrictEqual({ ok: false, failure: 'bad-query', key: 'path', why: 'body' });
    expect(parseDocsFolderAddBody({ label: 'N', path: '/a' })).toStrictEqual({ ok: false, failure: 'bad-label' });
    const hostile = parseDocsFolderAddBody({ label: 'n', path: '/a/../hostile' });
    expect(hostile).toStrictEqual({ ok: false, failure: 'bad-path' });
    expect(JSON.stringify(hostile)).not.toContain('hostile');
  });

  it('docsFolderLabelRows keeps a label and its state and drops the path', () => {
    expect(docsFolderLabelRows([{ label: 'a', path: '/x', state: 'ok' }, { label: 'b', path: null, state: 'unreadable' }]))
      .toStrictEqual([{ label: 'a', state: 'ok' }, { label: 'b', state: 'unreadable' }]);
  });
});

describe('X2 P2.3: the folder queries, plan and flight keys', () => {
  const FPR = 'c'.repeat(64);
  const SNAP = 'e'.repeat(32);
  const q = (route: 'folder-list' | 'folder-tree' | 'folder-file' | 'folder-range', query: Record<string, unknown>) =>
    parseDocsApiQuery(route, query);

  it('folder-list and folder-tree take no key', () => {
    expect(q('folder-list', {})).toStrictEqual({ ok: true, req: { route: 'folder-list' } });
    expect(q('folder-tree', {})).toStrictEqual({ ok: true, req: { route: 'folder-tree' } });
    expect(q('folder-tree', { ref: 'main' })).toMatchObject({ ok: false, failure: 'bad-query', key: 'ref', why: 'unknown' });
    expect(q('folder-list', { x: '1' })).toMatchObject({ failure: 'bad-query', key: 'x', why: 'unknown' });
  });

  it('folder-file: section, path and fp, in ccd\'s order, and nothing a project pin carries', () => {
    expect(q('folder-file', { section: 'specs', path: 'a.md', fp: FPR }))
      .toStrictEqual({ ok: true, req: { route: 'folder-file', ask: { section: 'specs', path: 'a.md', fp: FPR } } });
    expect(q('folder-file', { section: 'specs', path: 'a.md' })).toMatchObject({ failure: 'bad-query', why: 'pin-shape' });
    expect(q('folder-file', { section: 'x', path: '../a', fp: 'z' })).toMatchObject({ failure: 'bad-section' });
    expect(q('folder-file', { section: 'specs', path: '../a', fp: 'z' })).toMatchObject({ failure: 'bad-path' });
    expect(q('folder-file', { section: 'specs', path: 'a', fp: 'z' })).toMatchObject({ failure: 'bad-fingerprint' });
    for (const key of ['commit', 'servedRef', 'branch', 'head', 'maxBytes', 'size']) {
      expect(q('folder-file', { section: 'specs', path: 'a.md', fp: FPR, [key]: 'x' }), key)
        .toMatchObject({ failure: 'bad-query', key, why: 'unknown' });
    }
    expect(q('folder-file', { section: 'specs', path: 'a.md', fp: [FPR, FPR] })).toMatchObject({ failure: 'bad-query', why: 'repeated', key: 'fp' });
  });

  it('folder-range: the project range grammar over a place with no commit, branch or head', () => {
    const base = { section: 'specs', path: 'a.md', pin: `fp:${FPR}` };
    expect(q('folder-range', { ...base, prepare: '1' })).toStrictEqual({
      ok: true, req: { route: 'folder-range', query: { target: { section: 'specs', path: 'a.md', pin: { kind: 'fp', sha: FPR } }, frame: null } },
    });
    expect(q('folder-range', { ...base, snapshot: SNAP, offset: '0', length: '7' })).toMatchObject({
      ok: true, req: { query: { frame: { snapshot: SNAP, offset: 0, length: 7 } } },
    });
    expect(q('folder-range', { ...base })).toMatchObject({ failure: 'bad-query', why: 'range-step' });
    expect(q('folder-range', { ...base, prepare: '2' })).toMatchObject({ failure: 'bad-query', why: 'range-step', key: 'prepare' });
    expect(q('folder-range', { ...base, snapshot: 'x', offset: '0', length: '1' })).toMatchObject({ failure: 'snapshot-gone' });
    expect(q('folder-range', { ...base, snapshot: SNAP, offset: '0', length: '0' })).toMatchObject({ failure: 'bad-query', why: 'range-number', key: 'length' });
    expect(q('folder-range', { section: 'specs', path: 'a.md', prepare: '1' })).toMatchObject({ failure: 'bad-query', why: 'pin-shape' });
    expect(q('folder-range', { ...base, pin: 'x', prepare: '1' })).toMatchObject({ failure: 'bad-fingerprint' });
    expect(q('folder-range', { ...base, prepare: '1', commit: 'a'.repeat(40) })).toMatchObject({ failure: 'bad-query', key: 'commit', why: 'unknown' });
  });

  const target = (pin: DocsRangePin): DocsFolderRangeQuery['target'] => ({ section: 'specs', path: 'a.md', pin });
  it('docsFolderRangePlan: a blob pin is bad-fingerprint, and the bounds are the project range read\'s', () => {
    const fp: DocsRangePin = { kind: 'fp', sha: FPR };
    expect(docsFolderRangePlan({ target: target({ kind: 'blob', sha: 'b'.repeat(40) }), frame: null })).toStrictEqual({ ok: false, failure: 'bad-fingerprint' });
    expect(docsFolderRangePlan({ target: target(fp), frame: null })).toStrictEqual({ ok: true, target: target(fp), frame: null, job: RANGE_PREPARE_JOB });
    expect(docsFolderRangePlan({ target: target({ kind: 'stat', size: DOCS_RANGE_MAX_BYTES + 1, mtimeNs: '1' }), frame: null }))
      .toStrictEqual({ ok: false, failure: 'range-too-large', size: DOCS_RANGE_MAX_BYTES + 1, cap: DOCS_RANGE_MAX_BYTES });
    const asked = { snapshot: SNAP, offset: 0, length: DOCS_RANGE_FRAME_BYTES };
    expect(docsFolderRangePlan({ target: target(fp), frame: asked })).toMatchObject({ ok: true, job: rangeFrameJob(DOCS_RANGE_FRAME_BYTES) });
    expect(docsFolderRangePlan({ target: target(fp), frame: { ...asked, length: DOCS_RANGE_FRAME_BYTES + 1 } }))
      .toMatchObject({ failure: 'range-too-large', cap: DOCS_RANGE_FRAME_BYTES });
    expect(docsFolderRangePlan({ target: target(fp), frame: { ...asked, offset: DOCS_RANGE_MAX_BYTES - DOCS_RANGE_FRAME_BYTES + 1 } }))
      .toMatchObject({ failure: 'range-too-large', cap: DOCS_RANGE_MAX_BYTES });
  });

  it('the folder flight keys differ by each field, and by the folder\'s generation', () => {
    const ask = { section: 'specs' as const, path: 'a.md', fp: FPR };
    const keys = [
      docsFolderListFlightKey('n', 0), docsFolderListFlightKey('n', 1), docsFolderListFlightKey('m', 0),
      docsFolderTreeFlightKey('n', 'a', 0, 'base'), docsFolderTreeFlightKey('n', 'b', 0, 'base'),
      docsFolderTreeFlightKey('n', 'a', 1, 'base'), docsFolderTreeFlightKey('n', 'a', 0, 'v3'),
      docsFolderShowFlightKey('n', 'a', ask, 5, 0), docsFolderShowFlightKey('n', 'a', ask, 6, 0),
      docsFolderShowFlightKey('n', 'a', { ...ask, path: 'b.md' }, 5, 0), docsFolderShowFlightKey('n', 'a', ask, 5, 1),
      docsFolderRangeFlightKey('n', 'a', target({ kind: 'fp', sha: FPR }), null, 0),
      docsFolderRangeFlightKey('n', 'a', target({ kind: 'fp', sha: FPR }), null, 1),
      docsFolderRangeFlightKey('n', 'b', target({ kind: 'fp', sha: FPR }), null, 0),
      docsFolderRangeFlightKey('n', 'a', target({ kind: 'stat', size: 1, mtimeNs: '2' }), null, 0),
      docsFolderRangeFlightKey('n', 'a', target({ kind: 'fp', sha: FPR }), { snapshot: SNAP, offset: 0, length: 1 }, 0),
      docsFolderKey('n', 'a'), docsFolderKey('n', ''),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(docsFolderRangeFlightKey('n', 'a', target({ kind: 'fp', sha: FPR }), null, 0)).toBe(
      docsFolderRangeFlightKey('n', 'a', target({ kind: 'fp', sha: FPR }), null, 0));
  });
});

describe('X2 P2.3: the folder answer shapes and the file reply', () => {
  const FPR = 'c'.repeat(64);
  const env = (verb: string) => ({ v: 1, verb, ok: true, elapsedMs: 1 });
  it('docsFolderAnswerShape: list, add, remove and tree hold their rows and refuse the rest as schema', () => {
    const list = { ...env('docs-folder'), folders: [{ label: 'a', path: '/x', state: 'ok' }, { label: 'b', path: null, state: 'unreadable' }] };
    expect(docsFolderAnswerShape('list', list)).toStrictEqual({ ok: true });
    for (const bad of [
      { ...list, folders: 'x' }, { ...list, folders: [{ label: 'A', path: '/x', state: 'ok' }] },
      { ...list, folders: [{ label: 'a', path: null, state: 'ok' }] }, { ...list, folders: [{ label: 'a', path: '/x', state: 'unreadable' }] },
      { ...list, folders: [{ label: 'a', path: '/x', state: 'gone' }] }, { ...list, folders: [5] }, 5, null, [],
    ]) {
      expect(docsFolderAnswerShape('list', bad), JSON.stringify(bad)).toMatchObject({ failure: 'malformed-answer', why: 'schema' });
    }
    expect(docsFolderAnswerShape('add', { ...env('docs-folder'), label: 'a' })).toStrictEqual({ ok: true });
    expect(docsFolderAnswerShape('add', { ...env('docs-folder'), label: '..' })).toMatchObject({ why: 'schema' });
    expect(docsFolderAnswerShape('remove', { ...env('docs-folder'), label: 'a', removed: true })).toStrictEqual({ ok: true });
    expect(docsFolderAnswerShape('remove', { ...env('docs-folder'), label: 'a', removed: false })).toMatchObject({ why: 'schema' });
    const file = { section: 'specs', path: 'a.md', kind: 'file', size: 5, mtimeNs: '1700000000000000000', fp: FPR };
    const tree = { ...env('docs-folder-read'), label: 'a', entries: [file, { section: 'plans', path: 'l', kind: 'symlink', size: null, mtimeNs: null, fp: null },
      { section: 'plans', path: 'u', kind: 'unreadable', size: null, mtimeNs: null, fp: null, errno: 'EACCES' }], unlisted: { count: 1, byReason: { 'too-deep': 1 } } };
    expect(docsFolderAnswerShape('tree', tree)).toStrictEqual({ ok: true });
    for (const bad of [
      { ...tree, entries: [{ ...file, kind: 'dir' }] }, { ...tree, entries: [{ ...file, mtimeNs: 5 }] }, { ...tree, entries: [{ ...file, mtimeNs: '01' }] },
      { ...tree, entries: [{ ...file, size: -1 }] }, { ...tree, entries: [{ ...file, fp: 'z' }] }, { ...tree, entries: [{ ...file, section: 'nope' }] },
      { ...tree, entries: [{ ...file, kind: 'symlink' }] }, { ...tree, entries: [{ ...file, errno: 'EACCES' }] },
      { ...tree, entries: [{ section: 'plans', path: 'u', kind: 'unreadable', size: null, mtimeNs: null, fp: null }] },
      { ...tree, unlisted: { count: 1 } }, { ...tree, unlisted: { count: 1, byReason: { x: 'y' } } }, { ...tree, label: 'A' }, { ...tree, entries: {} },
    ]) {
      expect(docsFolderAnswerShape('tree', bad), JSON.stringify(bad)).toMatchObject({ failure: 'malformed-answer', why: 'schema' });
    }
  });

  const show = (path: string, over: Partial<DocsFolderShowOk> = {}): DocsFolderShowOk => ({
    v: 1, verb: 'docs-folder-read', ok: true, elapsedMs: 1, label: 'a', source: 'folder', section: 'specs', path, size: 3,
    sha256: FPR, fp: FPR, mtimeNs: '1', encoding: 'utf8', text: 'abc', ...over,
  });
  it('docsFolderFileReply: JSON for every class but raster, the raster as its type with no-store, a mismatch refused', () => {
    const bytes = new TextEncoder().encode('abc');
    const json = docsFolderFileReply(show('a.md', { text: 'STRAY' }), bytes);
    expect(json).toMatchObject({ kind: 'json', body: { ok: true, contentClass: 'markdown', show: { text: 'abc', label: 'a', source: 'folder' } } });
    expect(JSON.stringify(json)).not.toContain('STRAY');
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(docsFolderFileReply(show('i.png', { encoding: 'base64', b64: 'x' }), png)).toMatchObject({ kind: 'bytes', mime: 'image/png', cacheControl: 'no-store' });
    expect(docsFolderFileReply(show('i.png', { encoding: 'base64', b64: 'x' }), bytes)).toMatchObject({
      kind: 'refuse', body: { failure: 'raster-mismatch', declared: 'png', size: 3 },
    });
  });

  it('docsFolderFileReply builds the show from the known fields: an unknown key never rides, the one content field is the verified bytes', () => {
    const bytes = new TextEncoder().encode('abc');
    const leaky = { ...show('a.md'), worktree: '/leak', abs: '/leak' } as DocsFolderShowOk;
    const got = docsFolderFileReply(leaky, bytes);
    expect(got.kind).toBe('json');
    expect(JSON.stringify(got)).not.toContain('/leak');
    expect(got).toMatchObject({ body: { show: { v: 1, verb: 'docs-folder-read', ok: true, label: 'a', source: 'folder', text: 'abc' } } });
    const b64 = docsFolderFileReply(show('a.bin', { encoding: 'base64', b64: 'YWJj', text: 'STRAY' }), bytes);
    expect(b64).toMatchObject({ body: { show: { encoding: 'base64', b64: 'YWJj' } } });
    expect(JSON.stringify(b64)).not.toContain('STRAY');
  });
});

describe('X2 P2.3 review round 1: the Remove gate, the refusal filter and the tree body', () => {
  it('folderRemoveGate: dark allows, armed without a session is unauthenticated, armed with one allows', () => {
    expect(folderRemoveGate('dark', true)).toBe('allow');
    expect(folderRemoveGate('dark', false)).toBe('allow');
    expect(folderRemoveGate('armed', false)).toBe('unauthenticated');
    expect(folderRemoveGate('armed', true)).toBe('allow');
  });

  it('folder-remove takes no key, like the listings', () => {
    expect(parseDocsApiQuery('folder-remove', {})).toStrictEqual({ ok: true, req: { route: 'folder-remove' } });
    expect(parseDocsApiQuery('folder-remove', { x: '1' })).toMatchObject({ failure: 'bad-query', key: 'x', why: 'unknown' });
  });

  it('docsFolderFailureBody keeps the word and the structured fields and drops every free-text field', () => {
    const P = '/fixture/leak';
    expect(docsFolderFailureBody({ ok: false, failure: 'helper-failed', detail: P, stderrHead: P, cause: P, word: P, site: P } as DocsFailureBody))
      .toStrictEqual({ ok: false, failure: 'helper-failed' });
    expect(docsFolderFailureBody({ ok: false, failure: 'unreadable', reason: 'EACCES', errno: 'ENOENT', detail: P } as DocsFailureBody))
      .toStrictEqual({ ok: false, failure: 'unreadable', reason: 'EACCES', errno: 'ENOENT' });
    expect(docsFolderFailureBody({ ok: false, failure: 'protected', reason: 'dot-config' }))
      .toStrictEqual({ ok: false, failure: 'protected', reason: 'dot-config' });
    for (const bad of [P, 'Upper', '', 'a'.repeat(41), 'a b', 5, null]) {
      expect(docsFolderFailureBody({ ok: false, failure: 'protected', reason: bad } as unknown as DocsFailureBody), String(bad))
        .toStrictEqual({ ok: false, failure: 'protected' });
    }
    expect(docsFolderFailureBody({ ok: false, failure: 'unreadable', errno: P } as DocsFailureBody)).toStrictEqual({ ok: false, failure: 'unreadable' });
    expect(docsFolderFailureBody({ ok: false, failure: 'too-large', size: 5, cap: 4 })).toStrictEqual({ ok: false, failure: 'too-large', size: 5, cap: 4 });
    expect(docsFolderFailureBody({ ok: false, failure: 'docs-busy', lane: 'read', retryAfterMs: 2000 }))
      .toStrictEqual({ ok: false, failure: 'docs-busy', lane: 'read', retryAfterMs: 2000 });
    expect(docsFolderFailureBody({ ok: false, failure: 'draft-changed', now: 'present' })).toStrictEqual({ ok: false, failure: 'draft-changed', now: 'present' });
    expect(docsFolderFailureBody({ ok: false, failure: 'draft-changed', now: P } as unknown as DocsFailureBody)).toStrictEqual({ ok: false, failure: 'draft-changed' });
  });

  it('docsFolderTreeBody keeps the known fields of a tree and the four unlisted reasons, and nothing else', () => {
    const tree = {
      v: 1, verb: 'docs-folder-read', ok: true, elapsedMs: 7, label: 'a', leak: '/leak',
      entries: [
        { section: 'specs', path: 'a.md', kind: 'file', size: 1, mtimeNs: '2', fp: 'c'.repeat(64), abs: '/leak' },
        { section: 'plans', path: 'u', kind: 'unreadable', size: null, mtimeNs: null, fp: null, errno: 'EACCES', abs: '/leak' },
        { section: 'plans', path: 'l', kind: 'symlink', size: null, mtimeNs: null, fp: null, errno: 'EACCES' },
      ],
      unlisted: { count: 3, byReason: { 'too-deep': 1, 'too-long': 2, '/leak': 4 }, abs: '/leak' },
    } as unknown as Parameters<typeof docsFolderTreeBody>[0];
    const got = docsFolderTreeBody(tree);
    expect(JSON.stringify(got)).not.toContain('/leak');
    expect(got).toStrictEqual({
      v: 1, verb: 'docs-folder-read', ok: true, elapsedMs: 7, label: 'a',
      entries: [
        { section: 'specs', path: 'a.md', kind: 'file', size: 1, mtimeNs: '2', fp: 'c'.repeat(64) },
        { section: 'plans', path: 'u', kind: 'unreadable', size: null, mtimeNs: null, fp: null, errno: 'EACCES' },
        { section: 'plans', path: 'l', kind: 'symlink', size: null, mtimeNs: null, fp: null },
      ],
      unlisted: { count: 3, byReason: { 'too-deep': 1, 'too-long': 2 } },
    });
  });

  it('docsFolderAnswerShape: an entry path must be section-relative, else the answer is a schema fault; docsFolderPathRows keeps three fields', () => {
    const base = { v: 1, verb: 'docs-folder-read', ok: true, elapsedMs: 1, label: 'a', unlisted: { count: 0, byReason: {} } };
    const file = (path: string) => ({ section: 'specs', path, kind: 'file', size: 1, mtimeNs: '2', fp: null });
    expect(docsFolderAnswerShape('tree', { ...base, entries: [file('a/b.md')] })).toStrictEqual({ ok: true });
    for (const bad of ['/abs/a.md', '../a.md', 'a//b', 'a/', '']) {
      expect(docsFolderAnswerShape('tree', { ...base, entries: [file(bad)] }), bad).toMatchObject({ why: 'schema' });
    }
    expect(docsFolderPathRows([{ label: 'a', path: '/x', state: 'ok', extra: 'E' } as never, { label: 'b', path: null, state: 'unreadable' }]))
      .toStrictEqual([{ label: 'a', path: '/x', state: 'ok' }, { label: 'b', path: null, state: 'unreadable' }]);
  });

  it('docsFolderAnswerShape: an unreadable row\'s errno must be an errno name, else the answer is a schema fault', () => {
    const base = { v: 1, verb: 'docs-folder-read', ok: true, elapsedMs: 1, label: 'a', unlisted: { count: 0, byReason: {} } };
    const row = (errno: unknown) => ({ section: 'plans', path: 'u', kind: 'unreadable', size: null, mtimeNs: null, fp: null, errno });
    for (const ok of ['EACCES', 'ENOENT', 'E75']) expect(docsFolderAnswerShape('tree', { ...base, entries: [row(ok)] }), ok).toStrictEqual({ ok: true });
    for (const bad of ['/leak', 'eacces', 'E', 'E' + 'A'.repeat(16), '', 5, undefined]) {
      expect(docsFolderAnswerShape('tree', { ...base, entries: [row(bad)] }), String(bad)).toMatchObject({ why: 'schema' });
    }
  });
});

describe('the where parse after W96 2.2: its answers are unchanged', () => {
  it('a path with a leading dash stays bad-path', () => {
    expect(parseDocsApiQuery('where', { section: 'specs', path: '-x.md' })).toStrictEqual(refusal('bad-path'));
  });

  it('the programs section with a plain path stays ok', () => {
    expect(parseDocsApiQuery('where', { section: 'programs', path: 'a.md' }))
      .toStrictEqual({ ok: true, req: { route: 'where', section: 'programs', path: 'a.md' } });
  });
});

// X5-FU item 1 (x5-fu-console-prepare-waits): the console range prepare's own lane wait. Appended, with its own import.
import { DOCS_LANE_PREPARE_MAX_WAIT_MS } from '../src/docs/policy.js';

describe('the console prepare\'s lane wait (X5-FU, D-9146\'s residual)', () => {
  // Its value only: a pin of the source line would be a new literal source pin over policy.ts, which ARCH-06's ratchet refuses.
  it('is 30 s', () => {
    expect(DOCS_LANE_PREPARE_MAX_WAIT_MS).toBe(30000);
  });
});

// W96 2.6 (spec 2026-12-03 section 5.1): the programme read's parse, flight key and cache rule. Appended, with its own import.
import { docsProgrammeCacheable, docsProgrammeFlightKey } from '../src/docs/policy.js';
import type { DocsProgrammeEntry, DocsProgrammeOk } from '../../shared/docs.js';

describe('the programme read: parse, flight key and cache rule (W96 2.6)', () => {
  it('admits exactly slug and ref: any other key is bad-query unknown, a repeated one bad-query repeated', () => {
    expect(parseDocsApiQuery('programme', { slug: 'p', x: '1' })).toStrictEqual(badQuery('unknown', 'x'));
    expect(parseDocsApiQuery('programme', { slug: 'p', section: 'specs' })).toStrictEqual(badQuery('unknown', 'section'));
    expect(parseDocsApiQuery('programme', { slug: ['p', 'q'] })).toStrictEqual(badQuery('repeated', 'slug'));
    expect(parseDocsApiQuery('programme', { slug: 'p', ref: ['a', 'b'] })).toStrictEqual(badQuery('repeated', 'ref'));
  });

  it('slug is required; a slug that is no string is bad-programme', () => {
    expect(parseDocsApiQuery('programme', {})).toStrictEqual(badQuery('pin-shape'));
    expect(parseDocsApiQuery('programme', { ref: 'main' })).toStrictEqual(badQuery('pin-shape'));
    expect(parseDocsApiQuery('programme', { slug: 5 })).toStrictEqual(refusal('bad-programme'));
  });

  it('the default view has no ref; a ref is parsed by parseDocsRef, else bad-ref', () => {
    expect(parseDocsApiQuery('programme', { slug: 'p' }))
      .toStrictEqual({ ok: true, req: { route: 'programme', slug: 'p', ref: null } });
    expect(parseDocsApiQuery('programme', { slug: 'p', ref: 'feature/x' }))
      .toStrictEqual({ ok: true, req: { route: 'programme', slug: 'p', ref: { kind: 'bare', name: 'feature/x' } } });
    for (const bad of ['', '-x', 'a..b', 5]) {
      expect(parseDocsApiQuery('programme', { slug: 'p', ref: bad }), String(bad)).toStrictEqual(refusal('bad-ref'));
    }
  });

  it('the slug text is carried as it came: its grammar is the set decision\'s gate, asked next by the route', () => {
    expect(parseDocsApiQuery('programme', { slug: '-x' })).toStrictEqual({ ok: true, req: { route: 'programme', slug: '-x', ref: null } });
  });

  it('the flight key carries the node, the project, the slug, the ref and the generation, each apart', () => {
    const base = docsProgrammeFlightKey('n', 'p', 's', null, 1);
    const others = [
      docsProgrammeFlightKey('m', 'p', 's', null, 1), docsProgrammeFlightKey('n', 'q', 's', null, 1),
      docsProgrammeFlightKey('n', 'p', 't', null, 1), docsProgrammeFlightKey('n', 'p', 's', { kind: 'bare', name: 'b' }, 1),
      docsProgrammeFlightKey('n', 'p', 's', null, 2),
    ];
    for (const k of others) expect(k).not.toBe(base);
    expect(new Set(others).size).toBe(others.length);
    expect(docsProgrammeFlightKey('n', 'p', 's', null, 1)).toBe(base);
  });

  const entry = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
    section: 'plans', path: 'a.md', title: null, titleFrom: 'file', key: false, keyRank: null,
    where: { word: 'default' }, onDefault: 'yes', ...over,
  });
  const ok = (over: Partial<DocsProgrammeOk> = {}, entries: DocsProgrammeEntry[] = [entry()]): DocsProgrammeOk => ({
    project: 'p', slug: 's', facts: 'not-asked',
    ledger: { path: 's.md', served: 'main', commit: 'a'.repeat(40), draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'not-needed', groups: [{ group: 'Plans', entries }], count: entries.length, listed: entries.length,
    bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  });

  it('a measured answer is cacheable, a cut lookup bound and an unchecked row included', () => {
    expect(docsProgrammeCacheable(ok())).toBe(true);
    expect(docsProgrammeCacheable(ok({ facts: 'unrecorded', pin: 'none', keyFrom: 'none' }))).toBe(true);
    expect(docsProgrammeCacheable(ok({ bounded: { references: true, entries: true, lookups: 1 } },
      [entry({ where: { word: 'unchecked' } }), entry({ where: { word: 'nowhere' }, onDefault: 'no' })]))).toBe(true);
  });

  it('an answer with a lookup, the facts read or a default listing left unmeasured is not cached', () => {
    expect(docsProgrammeCacheable(ok({}, [entry(), entry({ where: { word: 'unmeasured', cause: 'cut' } })]))).toBe(false);
    expect(docsProgrammeCacheable(ok({}, [entry({ onDefault: 'unmeasured' })]))).toBe(false);
    expect(docsProgrammeCacheable(ok({ facts: 'unreadable' }))).toBe(false);
    expect(docsProgrammeCacheable(ok({ pin: 'unmeasured' }))).toBe(false);
    expect(docsProgrammeCacheable(ok({ keyFrom: 'unmeasured' }))).toBe(false);
    expect(docsProgrammeCacheable(ok({ ledger: { ...ok().ledger, onDefault: 'unmeasured' } }))).toBe(false);
  });
});
