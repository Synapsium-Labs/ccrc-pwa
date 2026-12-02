/**
 * GET /api/docs/:project/where (W88 B4, spec 2026-12-02 section 2.2 and section 5): the query parse (exactly `section` and
 * `path`; the must-refuse set refused before any read), one flight per (node, project, section, path, generation), the
 * 30 s / 256-entry micro-cache keyed with the generation, a failure never cached, and the answer's envelope.
 *
 * Over the real adapter and a scripted `CcdRunner`, through Fastify's real query parser; every case counts the argv the
 * runner recorded. Fixtures carry placeholders only.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { DOCS_WHERE_CAP } from '../src/ccdargv.js';
import {
  DOCS_WHERE_CACHE_ENTRIES, DOCS_WHERE_CACHE_MS, docsProjectKey, docsWhereFlightKey, parseDocsApiQuery,
} from '../src/docs/policy.js';
import type { DocsWhereResponse } from '../../shared/docs.js';
import type { CcdResult } from '../src/lifecycle.js';
import { PWA_HEADERS, faultRes, line, nodeLanes, okRes, scripted, until, docsApp } from './docsRouteHelpers.js';

/** One held answer, settled by the case. */
function deferred(): { promise: Promise<CcdResult>; resolve: (r: CcdResult) => void } {
  let resolve: (r: CcdResult) => void = () => undefined;
  const promise = new Promise<CcdResult>((r) => { resolve = r; });
  return { promise, resolve };
}

const apps: FastifyInstance[] = [];
afterEach(async () => { for (const app of apps.splice(0)) await app.close(); });

const SHA = 'a'.repeat(40);
const enc = encodeURIComponent;

/** ccd's ok line for the ask its argv names (the adapter holds the answer to its echo). */
function whereFor(argv: string[], over: Record<string, unknown> = {}): string {
  const at = (flag: string): string => argv[argv.indexOf(flag) + 1];
  return line({
    v: 1, verb: 'docs-where', ok: true, elapsedMs: 3, project: at('--project'), section: at('--section'), path: at('--path'),
    default: { served: 'refs/remotes/origin/main', commit: SHA, carries: false },
    carriers: [{ name: 'branch-a', served: 'refs/heads/branch-a', commit: SHA, tip: 1700000000, touched: 1700000000 }],
    skipped: null, counts: { refs: 2, checked: 2, unaddressable: 0, sides: 0, touched: 1 }, bounded: false, ...over,
  });
}

async function open(handler: Parameters<typeof scripted>[0] = (argv) => okRes(whereFor(argv)), nowMs?: () => number) {
  const rec = scripted(handler);
  const made = await docsApp({ run: rec.run, verbs: ['caps', DOCS_WHERE_CAP], nowMs });
  apps.push(made.app);
  return { ...made, rec };
}

const url = (path = 'a.md', section = 'specs'): string => `/api/docs/project-a/where?section=${section}&path=${enc(path)}`;
const get = (app: FastifyInstance, u: string) => app.inject({ url: u, headers: PWA_HEADERS });
const bump = (made: { docs: Parameters<typeof nodeLanes>[0] }): void => {
  const docs = made.docs;
  nodeLanes(docs).gens.bump(docsProjectKey(docs.lanes.primary, 'project-a'));
};

describe('the where query parse (W88 B4)', () => {
  it.each([
    ['ref', `${url()}&ref=main`],
    ['at', `${url()}&at=1`],
    ['an unknown key', `${url()}&node=primary`],
  ])('%s is bad-request-class (bad-query), with zero reads', async (_n, u) => {
    const { app, rec } = await open();
    const res = await get(app, u);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, failure: 'bad-query', why: 'unknown' });
    expect(rec.calls).toEqual([]);
  });

  it.each([
    ['a path beginning with a dash', url('-a.md')],
    ['a section beginning with a dash', url('a.md', '-specs')],
    ['an empty path', url('')],
    ['an empty section', url('a.md', '')],
    ['a missing path', '/api/docs/project-a/where?section=specs'],
    ['a missing section', '/api/docs/project-a/where?path=a.md'],
    ['a path with a newline', url('a\nb.md')],
    ['a path with a control character', url('a\u0001b.md')],
    ['an absolute path', url('/a.md')],
    ['a dotdot path', url('../a.md')],
  ])('%s is refused with zero reads', async (_n, u) => {
    const { app, rec } = await open();
    const res = await get(app, u);
    expect(res.statusCode).toBe(400);
    expect(res.json().ok).toBe(false);
    expect(rec.calls).toEqual([]);
  });

  it('a repeated key is refused', async () => {
    const { app, rec } = await open();
    const res = await get(app, `${url()}&path=b.md`);
    expect(res.statusCode).toBe(400);
    expect(rec.calls).toEqual([]);
  });

  it('the parse admits exactly section and path, and leads with neither ref nor at', () => {
    expect(parseDocsApiQuery('where', { section: 'specs', path: 'a.md' })).toEqual({
      ok: true, req: { route: 'where', section: 'specs', path: 'a.md' },
    });
    expect(parseDocsApiQuery('where', { section: 'specs', path: '-a.md' })).toMatchObject({ ok: false });
  });
});

describe('the where read, flight and cache (W88 B4)', () => {
  it('answers 200 {ok, where, cacheAgeMs: null} from one docs-where read', async () => {
    const { app, rec } = await open();
    const res = await get(app, url());
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as DocsWhereResponse;
    expect(body.ok).toBe(true);
    expect(body.cacheAgeMs).toBeNull();
    expect(body.where.carriers?.[0]?.name).toBe('branch-a');
    expect(rec.calls).toEqual([['docs-where', '--project', 'project-a', '--section', 'specs', '--path', 'a.md']]);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('two concurrent asks make one reader call', async () => {
    const hold = deferred();
    const { app, rec } = await open(() => hold.promise);
    const both = Promise.all([get(app, url()), get(app, url())]);
    await until(() => rec.calls.length === 1, 'the one docs-where call');
    for (let turn = 0; turn < 50; turn++) await new Promise<void>((resolve) => setImmediate(resolve));
    hold.resolve(okRes(whereFor(rec.calls[0])));
    const answers = await both;
    expect(answers.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(rec.calls).toHaveLength(1);
  });

  it('a hit within 30 s makes no call and carries a numeric cacheAgeMs; at 30 s it reads again', async () => {
    let now = 1000;
    const { app, rec } = await open(undefined, () => now);
    await get(app, url());
    now += 5000;
    const hit = await get(app, url());
    expect(hit.statusCode).toBe(200);
    expect((hit.json() as DocsWhereResponse).cacheAgeMs).toBe(5000);
    expect(rec.calls).toHaveLength(1);
    now += DOCS_WHERE_CACHE_MS;
    const again = await get(app, url());
    expect((again.json() as DocsWhereResponse).cacheAgeMs).toBeNull();
    expect(rec.calls).toHaveLength(2);
  });

  it('another path or section is another entry', async () => {
    const { app, rec } = await open();
    await get(app, url('a.md'));
    await get(app, url('b.md'));
    await get(app, url('a.md', 'plans'));
    expect(rec.calls).toHaveLength(3);
  });

  it('after a Refresh (a generation bump) the next ask reads again, not from the cache', async () => {
    const made = await open();
    await get(made.app, url());
    bump(made);
    const res = await get(made.app, url());
    expect((res.json() as DocsWhereResponse).cacheAgeMs).toBeNull();
    expect(made.rec.calls).toHaveLength(2);
  });

  it('W88-M6: the generation is part of the flight key', () => {
    expect(docsWhereFlightKey('n', 'project-a', 'specs', 'a.md', 0))
      .not.toBe(docsWhereFlightKey('n', 'project-a', 'specs', 'a.md', 1));
    expect(docsWhereFlightKey('n', 'project-a', 'specs', 'a.md', 0))
      .not.toBe(docsWhereFlightKey('n', 'project-a', 'specs', 'b.md', 0));
  });

  it('an ask begun before a bump never joins the flight an ask after it starts', async () => {
    const hold = deferred();
    let asked = 0;
    const made = await open((argv) => (asked++ === 0 ? hold.promise : okRes(whereFor(argv))));
    const first = get(made.app, url());
    await until(() => made.rec.calls.length === 1, 'the first call');
    bump(made);
    const second = await get(made.app, url());
    expect(second.statusCode).toBe(200);
    expect(made.rec.calls).toHaveLength(2);
    hold.resolve(okRes(whereFor(made.rec.calls[0])));
    await first;
  });

  it('a failure is not cached: the second ask calls again', async () => {
    let n = 0;
    const { app, rec } = await open((argv) => (n++ === 0 ? faultRes() : okRes(whereFor(argv))));
    const bad = await get(app, url());
    expect(bad.statusCode).not.toBe(200);
    expect(bad.json().ok).toBe(false);
    const good = await get(app, url());
    expect(good.statusCode).toBe(200);
    expect(rec.calls).toHaveLength(2);
  });

  it('an answer with a relation it could not measure is not cached: the reader\'s Retry asks ccd again (F2)', async () => {
    const unmeasured = { bounded: true, shallow: false, counts: { refs: 2, checked: 2, unaddressable: 0, sides: 1, touched: 0, unmeasured: 1 } };
    let n = 0;
    const { app, rec } = await open((argv) => okRes(whereFor(argv, n++ === 0 ? unmeasured : {})));
    const first = await get(app, url());
    expect(first.statusCode).toBe(200);
    expect((first.json() as DocsWhereResponse).where.counts.unmeasured).toBe(1);
    const second = await get(app, url());
    expect((second.json() as DocsWhereResponse).cacheAgeMs).toBeNull();
    expect(rec.calls).toHaveLength(2);
    // CONTROL: a measured answer is cached as before.
    await get(app, url());
    expect(rec.calls).toHaveLength(2);
  });

  it('entry 257 evicts the oldest; a hit moves its entry to the newest', async () => {
    const { app, rec } = await open();
    for (let i = 0; i < DOCS_WHERE_CACHE_ENTRIES; i++) await get(app, url(`p${i}.md`));
    expect(rec.calls).toHaveLength(DOCS_WHERE_CACHE_ENTRIES);
    await get(app, url('p0.md')); // a hit: p0 is now the newest
    expect(rec.calls).toHaveLength(DOCS_WHERE_CACHE_ENTRIES);
    await get(app, url('extra.md')); // entry 257: p1, the least recently used, goes
    expect(rec.calls).toHaveLength(DOCS_WHERE_CACHE_ENTRIES + 1);
    await get(app, url('p0.md'));
    expect(rec.calls).toHaveLength(DOCS_WHERE_CACHE_ENTRIES + 1);
    await get(app, url('p1.md'));
    expect(rec.calls).toHaveLength(DOCS_WHERE_CACHE_ENTRIES + 2);
  }, 60000);

  it('a box without docs-where-v1 answers unsupported (501) with zero execs, as history does', async () => {
    const rec = scripted((argv) => okRes(whereFor(argv)));
    const made = await docsApp({ run: rec.run, verbs: ['caps'] });
    apps.push(made.app);
    const res = await get(made.app, url());
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ ok: false, failure: 'unsupported' });
    expect(rec.calls).toEqual([]);
  });

  it('a bad :project is refused before any read', async () => {
    const { app, rec } = await open();
    const res = await get(app, '/api/docs/-x/where?section=specs&path=a.md');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ ok: false, failure: 'bad-project' });
    expect(rec.calls).toEqual([]);
  });
});
