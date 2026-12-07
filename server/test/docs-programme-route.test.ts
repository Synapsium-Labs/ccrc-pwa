/**
 * GET /api/docs/:project/programme (W96 2.6, spec 2026-12-03 section 5.1 and section 4.3): the parse and the slug gate
 * refused before any read, the seventh section's capability word answered with no exec, one flight per (node, project,
 * slug, ref, generation), the 30 s micro-cache that a Refresh's generation retires and that never holds an unmeasured
 * answer, the scan memo by blob, the lane-job bound, and the rows of section 4.3 through the route.
 *
 * Over the real adapter and a scripted `CcdRunner` that records every argv (no ccd), through Fastify's real query parser.
 * The pure decisions themselves are pinned in `docs-programme-set.test.ts`; this file pins what the route reads and in what
 * order. Fixtures carry placeholders only.
 */
import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { DOCS_CAP, DOCS_SECTIONS_V3_CAP, DOCS_WHERE_CAP } from '../src/ccdargv.js';
import { installDocsRequestPolicy, installDocsResponsePolicy } from '../src/docs/hooks.js';
import { DOCS_PROGRAMME_CACHE_MS, docsProjectKey } from '../src/docs/policy.js';
import type { DocsProgrammeFacts } from '../src/docs/ports.js';
import { composeDocs, registerDocsReadRoutes } from '../src/docs/routes.js';
import type { CcdResult } from '../src/lifecycle.js';
import {
  DOCS_PROGRAMME_LEDGER_MAX_BYTES, type DocsEntry, type DocsProgrammeFactsAnswer, type DocsTreeOk,
} from '../../shared/docs.js';
import { FIXTURE_COMMIT, FIXTURE_SERVED, PWA_HEADERS, faultRes, line, nodeLanes, okRes, scripted, showLine, treeOk } from './docsRouteHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => { for (const app of apps.splice(0)) await app.close(); });

const PROJECT = 'project-a';
const SLUG = 'prog-a';
const LEDGER = `${SLUG}.md`;
const BLOB = 'b'.repeat(40);
const REF_COMMIT = 'c'.repeat(40);
const REF_SERVED = 'refs/heads/feature-a';
const V3 = ['caps', DOCS_CAP, DOCS_WHERE_CAP, DOCS_SECTIONS_V3_CAP];

const at = (argv: string[], flag: string): string => argv[argv.indexOf(flag) + 1];
/** A committed row; `size` null (not listed) by default, so the show's own bound reads the bytes it got. */
const committed = (section: DocsEntry['section'], path: string, size: number | null = null, blob = BLOB): DocsEntry =>
  ({ section, path, committed: { kind: 'file', blob, size }, draft: null });

/** The tree for the default view, or for `?ref=feature-a` when the argv names a ref. */
function treeFor(argv: string[], entries: DocsEntry[], refEntries: DocsEntry[] = entries): DocsTreeOk {
  if (!argv.includes('--ref')) return treeOk({ project: PROJECT, entries });
  const ref = {
    ...treeOk().ref, requested: 'feature-a', served: REF_SERVED, name: 'feature-a', side: 'local' as const, via: 'local' as const,
    commit: REF_COMMIT,
  };
  return treeOk({ project: PROJECT, entries: refEntries, ref });
}

/** The show line for the pin the argv names (a committed show), carrying `text`. */
function showFor(argv: string[], text: string): string {
  const pin = {
    kind: 'committed' as const, commit: at(argv, '--commit'), servedRef: at(argv, '--ref'),
    section: at(argv, '--section') as DocsEntry['section'], path: at(argv, '--path'),
  };
  return showLine(pin, Buffer.from(text, 'utf8'), { blob: BLOB });
}

/** ccd's where line for the ask its argv names; `over` replaces fields. */
function whereFor(argv: string[], over: Record<string, unknown> = {}): string {
  return line({
    v: 1, verb: 'docs-where', ok: true, elapsedMs: 3, project: at(argv, '--project'), section: at(argv, '--section'),
    path: at(argv, '--path'), default: { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, carries: false },
    carriers: [], skipped: null, counts: { refs: 2, checked: 2, unaddressable: 0, sides: 0, touched: 0 }, bounded: false,
    ...over,
  });
}

interface Script {
  entries?: DocsEntry[];
  refEntries?: DocsEntry[];
  ledgerText?: string;
  tree?: (argv: string[]) => CcdResult;
  where?: (argv: string[]) => CcdResult;
}

/** A scripted runner answering by verb. */
function runner(s: Script) {
  return scripted((argv) => {
    if (argv[0] === 'docs-tree') return (s.tree ?? ((a) => okRes(line(treeFor(a, s.entries ?? [], s.refEntries)))))(argv);
    if (argv[0] === 'docs-show') return okRes(showFor(argv, s.ledgerText ?? '# Ledger\n'));
    if (argv[0] === 'docs-where') return (s.where ?? ((a) => okRes(whereFor(a))))(argv);
    return faultRes();
  });
}

/** A facts port that counts its reads. */
function factsOf(answer: DocsProgrammeFactsAnswer): DocsProgrammeFacts & { reads: number } {
  const port = { reads: 0, read: (_slug: string) => { port.reads += 1; return answer; } };
  return port;
}

async function open(s: Script, o: { verbs?: string[] | null; facts?: DocsProgrammeFacts; nowMs?: () => number } = {}) {
  const rec = runner(s);
  const state = { ccdVerbs: o.verbs === undefined ? V3 : o.verbs };
  const docs = composeDocs({ runCcd: rec.run, fleetState: state }, { nowMs: o.nowMs, programmeFacts: o.facts });
  const app = Fastify({ logger: false });
  await app.register(async (app) => {
    installDocsRequestPolicy(app, o.nowMs);
    installDocsResponsePolicy(app);
    registerDocsReadRoutes(app, docs.readers, docs.lanes, docs.programmeFacts);
  });
  apps.push(app);
  return { app, rec, docs, state };
}

const url = (q = `slug=${SLUG}`): string => `/api/docs/${PROJECT}/programme?${q}`;
const get = (app: FastifyInstance, u: string) => app.inject({ url: u, headers: PWA_HEADERS });
const verbs = (calls: string[][], verb: string): string[][] => calls.filter((a) => a[0] === verb);

describe('the programme read: the parse and the slug gate refuse before any read', () => {
  it.each([
    ['an unknown key', `slug=${SLUG}&section=specs`, 'bad-query'],
    ['a repeated slug', `slug=${SLUG}&slug=other`, 'bad-query'],
    ['no slug', 'ref=main', 'bad-query'],
    ['the template\'s name', 'slug=TEMPLATE', 'bad-programme'],
    ['a leading dash', 'slug=-x', 'bad-programme'],
    ['a slash', 'slug=a%2Fb', 'bad-programme'],
    ['a bad ref', `slug=${SLUG}&ref=a..b`, 'bad-ref'],
  ])('%s answers 400 %s with zero execs', async (_n, q, failure) => {
    const { app, rec } = await open({});
    const res = await get(app, url(q));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, failure });
    expect(rec.calls).toEqual([]);
  });
});

describe('the programme read: the seventh section\'s capability word, with no exec', () => {
  it('a box without docs-sections-v3 answers unsupported', async () => {
    const { app, rec } = await open({}, { verbs: ['caps', DOCS_CAP, DOCS_WHERE_CAP] });
    const res = await get(app, url());
    expect(res.statusCode).toBe(501);
    expect(res.json()).toMatchObject({ ok: false, failure: 'unsupported' });
    expect(rec.calls).toEqual([]);
  });

  it('a box whose caps were never measured answers caps-unknown', async () => {
    const { app, rec } = await open({}, { verbs: null });
    const res = await get(app, url());
    expect(res.json()).toMatchObject({ ok: false, failure: 'caps-unknown' });
    expect(rec.calls).toEqual([]);
  });
});

describe('the programme read: the rows of section 4.3 through the route', () => {
  it('row 1: the view\'s listing failed, and its body goes out as the tree route sends it', async () => {
    const { app, rec } = await open({ tree: () => faultRes() });
    const res = await get(app, url());
    const tree = await get(app, `/api/docs/${PROJECT}/tree`);
    expect(res.json()).toMatchObject({ ok: false });
    expect(res.json()).toEqual(tree.json());
    expect(res.statusCode).toBe(tree.statusCode);
    expect(verbs(rec.calls, 'docs-show')).toEqual([]);
    expect(verbs(rec.calls, 'docs-where')).toEqual([]);
  });

  it('row 2: a listed ledger is shown by its committed pin, scanned, and answered; a key heading needs no facts', async () => {
    const facts = factsOf({ state: 'recorded', homeProject: PROJECT, specPath: null });
    const text = '# P\n\n## Key documents\n\n- [The spec](../specs/s.md)\n\nSee `docs/superpowers/plans/2026-01-02-p.md`.\n';
    const { app, rec } = await open({
      entries: [committed('programs', LEDGER), committed('specs', 's.md'), committed('plans', '2026-01-02-p.md')], ledgerText: text,
    }, { facts });
    const res = await get(app, url());
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ ok: true, cacheAgeMs: null, programme: { project: PROJECT, slug: SLUG, keyFrom: 'heading', facts: 'not-asked', count: 3 } });
    expect(body.programme.ledger).toMatchObject({ path: LEDGER, served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, draft: false, onDefault: 'yes' });
    const spec = body.programme.groups.flatMap((g: { entries: unknown[] }) => g.entries)
      .find((e: { path: string }) => e.path === 's.md');
    expect(spec).toMatchObject({ section: 'specs', title: 'The spec', key: true, keyRank: 1, where: { word: 'default' } });
    expect(facts.reads).toBe(0);
    expect(verbs(rec.calls, 'docs-show')).toEqual([[
      'docs-show', '--project', PROJECT, '--commit', FIXTURE_COMMIT, '--ref', FIXTURE_SERVED, '--section', 'programs', '--path',
      LEDGER, '--max-bytes', expect.any(String),
    ]]);
    expect(verbs(rec.calls, 'docs-where')).toEqual([]);
  });

  it('row 2: a ledger past the size cap is ledger-too-large (413), with no show', async () => {
    const { app, rec } = await open({ entries: [committed('programs', LEDGER, DOCS_PROGRAMME_LEDGER_MAX_BYTES + 1)] });
    const res = await get(app, url());
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ ok: false, failure: 'ledger-too-large', size: DOCS_PROGRAMME_LEDGER_MAX_BYTES + 1 });
    expect(verbs(rec.calls, 'docs-show')).toEqual([]);
  });

  it('row 4: a listed ledger that opens nothing is no-ledger opens-none', async () => {
    const entry: DocsEntry = { section: 'programs', path: LEDGER, committed: { kind: 'submodule', blob: BLOB, size: null }, draft: null };
    const { app } = await open({ entries: [entry] });
    expect((await get(app, url())).json()).toMatchObject({ ok: false, failure: 'no-ledger', why: 'opens-none' });
  });

  it('row 5: under ?ref= the view lacks it and the default listing has it: no-ledger default-has, with no lookup', async () => {
    const { app, rec } = await open({ entries: [committed('programs', LEDGER)], refEntries: [] });
    expect((await get(app, url(`slug=${SLUG}&ref=feature-a`))).json()).toMatchObject({ ok: false, failure: 'no-ledger', why: 'default-has' });
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(2);
    expect(verbs(rec.calls, 'docs-where')).toEqual([]);
  });

  it('row 6: neither listing has it and a branch does: no-ledger branch, with that branch', async () => {
    const carrier = { name: 'feature-b', served: 'refs/heads/feature-b', commit: REF_COMMIT, tip: 1, touched: 1 };
    const { app, rec } = await open({ where: (a) => okRes(whereFor(a, { carriers: [carrier] })) });
    expect((await get(app, url())).json()).toMatchObject({ ok: false, failure: 'no-ledger', why: 'branch', branch: 'feature-b' });
    expect(verbs(rec.calls, 'docs-where')).toEqual([['docs-where', '--project', PROJECT, '--section', 'programs', '--path', LEDGER]]);
  });

  it('row 7: the default branch carries it: no-ledger default-carries', async () => {
    const { app } = await open({ where: (a) => okRes(whereFor(a, { carriers: null, skipped: 'default-carries', default: { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, carries: true } })) });
    expect((await get(app, url())).json()).toMatchObject({ ok: false, failure: 'no-ledger', why: 'default-carries' });
  });

  it('row 8: a lookup cut short with no find, and a failed lookup, are programme-unmeasured with their word', async () => {
    const cut = await open({ where: (a) => okRes(whereFor(a, { bounded: true })) });
    expect((await get(cut.app, url())).json()).toMatchObject({ ok: false, failure: 'programme-unmeasured', why: 'cut' });
    const failed = await open({ where: () => faultRes() });
    const body = (await get(failed.app, url())).json();
    expect(body).toMatchObject({ ok: false, failure: 'programme-unmeasured' });
    expect(body.why).not.toBe('cut');
  });

  it.each([
    ['row 9', { state: 'recorded', homeProject: 'project-b', specPath: null }, { failure: 'programme-elsewhere', project: 'project-b' }],
    ['row 10', { state: 'recorded', homeProject: PROJECT, specPath: null }, { failure: 'no-ledger', why: 'none' }],
    ['row 11 (no row)', { state: 'unrecorded' }, { failure: 'no-such-programme' }],
    ['row 11 (no store)', { state: 'unavailable' }, { failure: 'no-such-programme' }],
    ['row 12', { state: 'unreadable' }, { failure: 'programme-unmeasured', why: 'facts' }],
  ] as const)('%s: a measured none reaches the facts once', async (_n, answer, want) => {
    const facts = factsOf(answer as DocsProgrammeFactsAnswer);
    const { app } = await open({}, { facts });
    expect((await get(app, url())).json()).toMatchObject({ ok: false, ...want });
    expect(facts.reads).toBe(1);
  });

  it('a cut lookup never reads the facts', async () => {
    const facts = factsOf({ state: 'unrecorded' });
    const { app } = await open({ where: (a) => okRes(whereFor(a, { bounded: true })) }, { facts });
    await get(app, url());
    expect(facts.reads).toBe(0);
  });
});

describe('the programme read: lookups, the pin and the bound', () => {
  /** A ledger linking nine plans that no listing has, two of them in the key section. */
  const nine = [
    '# P', '', '## Key documents', '', '- [k1](../plans/2026-01-01-k1.md)', '- [k2](../plans/2026-01-02-k2.md)', '', '## Notes', '',
    ...Array.from({ length: 7 }, (_, i) => `- [n${i}](../plans/2026-02-0${i + 1}-n${i}.md)`),
  ].join('\n');

  it('the worst case books at most 11 lane jobs: two listings, one show and eight lookups, key entries first', async () => {
    const { app, rec } = await open({ entries: [committed('programs', LEDGER)], refEntries: [committed('programs', LEDGER)], ledgerText: nine });
    const body = (await get(app, url(`slug=${SLUG}&ref=feature-a`))).json();
    expect(body.ok).toBe(true);
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(2);
    expect(verbs(rec.calls, 'docs-show')).toHaveLength(1);
    const wheres = verbs(rec.calls, 'docs-where').map((a) => at(a, '--path'));
    expect(wheres).toHaveLength(8);
    expect(wheres.slice(0, 2)).toEqual(['2026-01-01-k1.md', '2026-01-02-k2.md']);
    expect(rec.calls.length).toBeLessThanOrEqual(11);
    expect(body.programme.bounded.lookups).toBe(1);
  });

  it('a read that finds no ledger makes at most two listings and the ledger\'s own lookup', async () => {
    const { app, rec } = await open({}, { facts: factsOf({ state: 'unrecorded' }) });
    await get(app, url(`slug=${SLUG}&ref=feature-a`));
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(2);
    expect(verbs(rec.calls, 'docs-where')).toHaveLength(1);
    expect(rec.calls).toHaveLength(3);
  });

  it('with no key heading the facts lend the pinned spec, read once, and the set is decided with it', async () => {
    const facts = factsOf({ state: 'recorded', homeProject: PROJECT, specPath: 'docs/superpowers/specs/s.md' });
    const { app } = await open({ entries: [committed('programs', LEDGER), committed('specs', 's.md')], ledgerText: '# P\n' }, { facts });
    const body = (await get(app, url())).json();
    expect(body.programme).toMatchObject({ keyFrom: 'fallback', pin: 'used', facts: 'recorded' });
    expect(facts.reads).toBe(1);
  });

  it('a pin whose row is homed in another project is never applied', async () => {
    const facts = factsOf({ state: 'recorded', homeProject: 'project-b', specPath: 'docs/superpowers/specs/s.md' });
    const { app } = await open({ entries: [committed('programs', LEDGER), committed('specs', 's.md')], ledgerText: '# P\n' }, { facts });
    expect((await get(app, url())).json().programme).toMatchObject({ keyFrom: 'none', pin: 'none' });
  });
});

describe('the programme read: the micro-cache and the scan memo', () => {
  const ledgerOnly = { entries: [committed('programs', LEDGER)], ledgerText: '# P\n\n## Key documents\n' };

  it('a second request inside 30 s is a cache hit with its age and no read; at 30 s it reads again', async () => {
    let now = 1000;
    const { app, rec } = await open(ledgerOnly, { nowMs: () => now });
    expect((await get(app, url())).json()).toMatchObject({ ok: true, cacheAgeMs: null });
    const reads = rec.calls.length;
    now += 500;
    expect((await get(app, url())).json()).toMatchObject({ ok: true, cacheAgeMs: 500 });
    expect(rec.calls).toHaveLength(reads);
    now += DOCS_PROGRAMME_CACHE_MS;
    expect((await get(app, url())).json()).toMatchObject({ ok: true, cacheAgeMs: null });
    expect(rec.calls.length).toBeGreaterThan(reads);
  });

  it('the slug and the ref are each part of the key: another slug or the ref view is not a hit', async () => {
    const { app, rec } = await open({ ...ledgerOnly, refEntries: [committed('programs', LEDGER)] });
    await get(app, url());
    const reads = rec.calls.length;
    expect((await get(app, url(`slug=${SLUG}&ref=feature-a`))).json()).toMatchObject({ cacheAgeMs: null });
    expect(rec.calls.length).toBeGreaterThan(reads);
    const after = rec.calls.length;
    expect((await get(app, url('slug=prog-b'))).json()).toMatchObject({ ok: false, failure: 'no-such-programme' });
    expect(rec.calls.length).toBeGreaterThan(after);
  });

  it('a Refresh\'s generation retires the answer; the scan memo then reads the same blob without a second show', async () => {
    const { app, rec, docs } = await open(ledgerOnly);
    await get(app, url());
    expect(verbs(rec.calls, 'docs-show')).toHaveLength(1);
    nodeLanes(docs).gens.bump(docsProjectKey(docs.lanes.primary, PROJECT));
    expect((await get(app, url())).json()).toMatchObject({ ok: true, cacheAgeMs: null });
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(2);
    expect(verbs(rec.calls, 'docs-show')).toHaveLength(1);
  });

  it('an answer with an unmeasured lookup is not cached: the next request reads again', async () => {
    const { app, rec } = await open({
      entries: [committed('programs', LEDGER)], ledgerText: '# P\n\n## Key documents\n\n- [x](../plans/2026-01-01-x.md)\n',
      where: () => faultRes(),
    });
    const first = (await get(app, url())).json();
    expect(first.programme.groups.flatMap((g: { entries: { where: { word: string } }[] }) => g.entries)
      .some((e: { where: { word: string } }) => e.where.word === 'unmeasured')).toBe(true);
    const reads = rec.calls.length;
    expect((await get(app, url())).json()).toMatchObject({ cacheAgeMs: null });
    expect(rec.calls.length).toBeGreaterThan(reads);
  });

  it('a failure is never cached: the next request lists again, and its lookup comes from the where cache', async () => {
    const { app, rec } = await open({}, { facts: factsOf({ state: 'unrecorded' }) });
    await get(app, url());
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(1);
    expect((await get(app, url())).json()).toMatchObject({ ok: false, failure: 'no-such-programme' });
    expect(verbs(rec.calls, 'docs-tree')).toHaveLength(2);
    expect(verbs(rec.calls, 'docs-where')).toHaveLength(1);
  });

  it('the entry lookups go through the where read\'s cache: the ref view\'s lookups of the same paths make no second where', async () => {
    const text = '# P\n\n## Key documents\n\n- [x](../plans/2026-01-01-x.md)\n';
    const { app, rec } = await open({ entries: [committed('programs', LEDGER)], refEntries: [committed('programs', LEDGER)], ledgerText: text });
    const first = (await get(app, url())).json();
    expect(first.programme.groups.flatMap((g: { entries: { where: unknown }[] }) => g.entries.map((e) => e.where)))
      .toContainEqual({ word: 'nowhere' });
    expect(verbs(rec.calls, 'docs-where')).toHaveLength(1);
    expect((await get(app, url(`slug=${SLUG}&ref=feature-a`))).json()).toMatchObject({ ok: true, cacheAgeMs: null });
    expect(verbs(rec.calls, 'docs-where')).toHaveLength(1);
  });
});
