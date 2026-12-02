// Who owns a document (spec 2026-11-30-docs-section-comments-design.md §5; plan SC1.3): the store's read of the two ties
// (`docCommentsStore.ts#ownerFactsOf`), the deciders (`docCommentsPolicy.ts#ownerOf`, `#recipientOf`, `#tiesOf`,
// `#defaultBranchOf`), and `shared/docComments.ts#branchOfPin`. One row per line of §5's tables, and the plan's rows. Each
// filter has one home: the default-branch skip and the specs-only spec tie are `tiesOf`'s (L1); the open-run and not-in-place filters are the
// store's SQL; live, ambiguity and the order of the non-live words are `ownerOf`'s; the uuid rule is `recipientOf`'s, over
// `coordinatorLineOf`. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { ownerFactsOf } from '../src/coord/docCommentsStore.js';
import {
  defaultBranchOf, ownerOf, recipientOf, tiesOf, type DocOwnerQuery,
} from '../src/coord/docCommentsPolicy.js';
import { branchOfPin } from '../../shared/docComments.js';
import type { DocsIndexOk } from '../../shared/docs.js';
import { mkTmp } from './tmpHelpers.js';

const SPEC = 'docs/superpowers/specs/2026-11-30-x-design.md';
const db = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-doc-owner-'), '.ccrc', 'coord.db'));

interface Prog {
  slug: string; state?: string; spec?: string | null; home?: string | null; placeholder?: string | null;
  coordinator?: string | null; uuid?: string | null;
}
function prog(d: DatabaseSync, p: Prog): void {
  d.prepare('INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, placeholder, coordinator, coordinatorUuid) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)')
    .run(p.slug, p.slug, p.state ?? 'active', p.spec ?? null, p.home === undefined ? 'project-a' : p.home, p.placeholder ?? null,
      p.coordinator === undefined ? `lane-a-${p.slug}` : p.coordinator, p.uuid ?? null);
}
interface Run { program: string; branch: string | null; state?: string; project?: string; inPlace?: 1 | null; dispatched?: boolean }
function run(d: DatabaseSync, r: Run): void {
  const id = Number(d.prepare('INSERT INTO runs (program, wave, project, branch, state, openedAt, inPlace) VALUES (?, 1, ?, ?, ?, 1, ?)')
    .run(r.program, r.project ?? 'project-a', r.branch, r.state ?? 'working', r.inPlace ?? null).lastInsertRowid);
  if (r.dispatched !== false) {
    d.prepare("INSERT INTO run_events (runId, at, fromState, toState, causedBy) VALUES (?, 1, 'planned', 'dispatched', 'coordinator')").run(id);
  }
}
const q = (over: Partial<DocOwnerQuery> = {}): DocOwnerQuery => ({
  project: 'project-a', section: 'specs', path: '2026-11-30-x-design.md', branch: 'ws/x', defaultBranch: 'main', ...over,
});
const decide = (d: DatabaseSync, over: Partial<DocOwnerQuery> = {}) => ownerOf(ownerFactsOf(d, q(over)));

describe('tiesOf: which ties a document asks (L1)', () => {
  it('a branch view asks the run tie on that branch; the specs section asks the spec tie by its repository path', () => {
    expect(tiesOf(q())).toEqual({ runBranch: 'ws/x', specPath: SPEC });
  });
  it('a branch equal to the resolved default skips the run tie', () => {
    expect(tiesOf(q({ branch: 'main' }))).toEqual({ runBranch: null, specPath: SPEC });
  });
  it('no branch (a committed pin with no branch ref) asks no run tie', () => {
    expect(tiesOf(q({ branch: null }))).toEqual({ runBranch: null, specPath: SPEC });
  });
  it('the spec tie applies to the specs section only', () => {
    expect(tiesOf(q({ section: 'plans' }))).toEqual({ runBranch: 'ws/x', specPath: null });
    expect(tiesOf(q({ section: 'product-design' })).specPath).toBeNull();
  });
});

describe('the run tie (a branch view)', () => {
  it('one open dispatched run of a live programme on the branch: that programme', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'ws/x' });
    expect(decide(d, { section: 'plans' })).toMatchObject({ ok: true, programme: 'programme-a' });
  });
  it('a run bound in place (inPlace = 1) on the pin\'s branch is no tie', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'ws/x', inPlace: 1 });
    expect(ownerFactsOf(d, q({ section: 'plans' }))).toMatchObject({ ok: true, runTie: [] });
    expect(decide(d, { section: 'plans' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('a terminal run is no tie', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'ws/x', state: 'done' });
    run(d, { program: 'programme-a', branch: 'ws/x', state: 'failed' });
    expect(decide(d, { section: 'plans' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('a run of another project, or on another branch, is no tie; the branch is compared byte for byte', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'ws/x', project: 'project-b' });
    run(d, { program: 'programme-a', branch: 'ws/X' });
    run(d, { program: 'programme-a', branch: 'ws/x ' });
    expect(decide(d, { section: 'plans' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('two open runs of one programme on one branch name that one programme', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'ws/x' });
    run(d, { program: 'programme-a', branch: 'ws/x', state: 'awaiting-review' });
    expect(decide(d, { section: 'plans' })).toMatchObject({ ok: true, programme: 'programme-a' });
  });
  it('runs of two live programmes on one branch: owner-ambiguous, naming both', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    prog(d, { slug: 'programme-b' });
    run(d, { program: 'programme-a', branch: 'ws/x' });
    run(d, { program: 'programme-b', branch: 'ws/x' });
    expect(decide(d, { section: 'plans' })).toEqual({ ok: false, why: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
  });
  it('ambiguity counts live programmes only: a run tie to one live and one paused-placeholder programme is the live one', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    prog(d, { slug: 'programme-b', placeholder: 'unfiled' });
    run(d, { program: 'programme-a', branch: 'ws/x' });
    run(d, { program: 'programme-b', branch: 'ws/x' });
    expect(decide(d, { section: 'plans' })).toMatchObject({ ok: true, programme: 'programme-a' });
  });
  it('the run tie wins over the spec tie: a branch run names its programme though another pins the spec', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    prog(d, { slug: 'programme-b', spec: SPEC });
    run(d, { program: 'programme-a', branch: 'ws/x' });
    expect(decide(d)).toMatchObject({ ok: true, programme: 'programme-a' });
  });
  it('a branch equal to the resolved default: the run tie is skipped though a run sits on it', () => {
    const d = db();
    prog(d, { slug: 'programme-a' });
    run(d, { program: 'programme-a', branch: 'main' });
    expect(ownerFactsOf(d, q({ section: 'plans', branch: 'main' }))).toMatchObject({ ok: true, runTie: [] });
    expect(decide(d, { section: 'plans', branch: 'main' })).toEqual({ ok: false, why: 'document-unowned' });
  });
});

describe('the spec tie', () => {
  it('a live programme whose specPath is the document\'s repository path and whose home is the project owns it, in any view', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC });
    expect(decide(d, { branch: 'main' })).toMatchObject({ ok: true, programme: 'programme-a' });
    expect(decide(d)).toMatchObject({ ok: true, programme: 'programme-a' });
  });
  it('a plans document whose path equals a pinned spec\'s: no spec tie', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: 'docs/superpowers/plans/2026-11-30-x-design.md' });
    prog(d, { slug: 'programme-b', spec: SPEC });
    expect(decide(d, { section: 'plans', branch: 'main' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('specPath is compared byte for byte: ./, a trailing space and another case each match nothing', () => {
    for (const spec of [`./${SPEC}`, `${SPEC} `, SPEC.toUpperCase(), 'docs/superpowers/specs/2026-11-30-X-design.md']) {
      const d = db();
      prog(d, { slug: 'programme-a', spec });
      expect(decide(d, { branch: 'main' }), spec).toEqual({ ok: false, why: 'document-unowned' });
    }
  });
  it('another homeProject, or none, is no tie', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC, home: 'project-b' });
    prog(d, { slug: 'programme-b', spec: SPEC, home: null });
    expect(decide(d, { branch: 'main' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('one ended and one live programme pinning one spec: the live one (a successor owns its predecessor\'s spec)', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC, state: 'done', coordinator: null });
    prog(d, { slug: 'programme-b', spec: SPEC });
    expect(decide(d, { branch: 'main' })).toMatchObject({ ok: true, programme: 'programme-b' });
  });
  it('two live programmes pinning one spec: owner-ambiguous', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC });
    prog(d, { slug: 'programme-b', spec: SPEC });
    expect(decide(d, { branch: 'main' })).toEqual({ ok: false, why: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
  });
});

describe('no live candidate: the first word that applies, in order', () => {
  it('only an ended programme: programme-ended (done and abandoned alike)', () => {
    for (const state of ['done', 'abandoned']) {
      const d = db();
      prog(d, { slug: 'programme-a', spec: SPEC, state, coordinator: null });
      expect(decide(d, { branch: 'main' }), state).toEqual({ ok: false, why: 'programme-ended' });
    }
  });
  it('only an unknown programme: programme-unknown (the stored unknown, and a value outside the vocabulary)', () => {
    for (const state of ['unknown', 'archived']) {
      const d = db();
      prog(d, { slug: 'programme-a', spec: SPEC, state });
      expect(decide(d, { branch: 'main' }), state).toEqual({ ok: false, why: 'programme-unknown' });
    }
  });
  it('only a placeholder: programme-provisional (unfiled, filed and withdrawn)', () => {
    for (const placeholder of ['unfiled', 'filed', 'withdrawn']) {
      const d = db();
      prog(d, { slug: 'programme-a', spec: SPEC, placeholder });
      expect(decide(d, { branch: 'main' }), placeholder).toEqual({ ok: false, why: 'programme-provisional' });
    }
  });
  it('ended before unknown before provisional', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC, placeholder: 'unfiled' });
    prog(d, { slug: 'programme-b', spec: SPEC, state: 'unknown' });
    expect(decide(d, { branch: 'main' })).toEqual({ ok: false, why: 'programme-unknown' });
    prog(d, { slug: 'programme-c', spec: SPEC, state: 'abandoned', coordinator: null });
    expect(decide(d, { branch: 'main' })).toEqual({ ok: false, why: 'programme-ended' });
  });
  it('no candidate at all: document-unowned', () => {
    expect(decide(db(), { branch: 'main' })).toEqual({ ok: false, why: 'document-unowned' });
  });
  it('an unreadable store: owner-unmeasured', () => {
    const d = db();
    d.close();
    expect(ownerFactsOf(d, q())).toEqual({ ok: false });
    const half = db();
    prog(half, { slug: 'programme-a', spec: SPEC });
    half.exec('DROP TABLE run_events');
    expect(ownerFactsOf(half, q({ branch: 'main' }))).toEqual({ ok: false });
    expect(ownerOf({ ok: false })).toEqual({ ok: false, why: 'owner-unmeasured' });
  });
});

describe('live: Open, Active, Idle and Paused all deliver', () => {
  it('each shown state of a real programme is a live owner', () => {
    const cases: [string, (d: DatabaseSync) => void][] = [
      ['open', (d) => prog(d, { slug: 'programme-a', spec: SPEC })],
      ['active', (d) => { prog(d, { slug: 'programme-a', spec: SPEC }); run(d, { program: 'programme-a', branch: 'ws/y' }); }],
      ['idle', (d) => { prog(d, { slug: 'programme-a', spec: SPEC }); run(d, { program: 'programme-a', branch: 'ws/y', state: 'done' }); }],
      ['paused', (d) => prog(d, { slug: 'programme-a', spec: SPEC, state: 'paused' })],
    ];
    for (const [name, seed] of cases) {
      const d = db();
      seed(d);
      expect(decide(d, { branch: 'main' }), name).toMatchObject({ ok: true, programme: 'programme-a' });
    }
  });
});

describe('recipientOf: the coordinator, proven by one registry reading', () => {
  const owner = (uuid: string | null, session: string | null = 'lane-a-one') =>
    ({ ok: true as const, programme: 'programme-a', binding: { session, uuid } });
  const present = (uuid: string | null, archived = false) => ({ kind: 'present' as const, uuid, archived, carrying: false });
  it('present with the stored uuid: the recipient, with the uuid the registry read', () => {
    expect(recipientOf(owner('u-1'), present('u-1'))).toEqual({ ok: true, session: 'lane-a-one', uuid: 'u-1' });
  });
  it('no stored uuid with a readable registry uuid: delivered with it', () => {
    expect(recipientOf(owner(null), present('u-9'))).toEqual({ ok: true, session: 'lane-a-one', uuid: 'u-9' });
  });
  it('a stored uuid other than the registry\'s: no-coordinator', () => {
    expect(recipientOf(owner('u-1'), present('u-2'))).toEqual({ ok: false, why: 'no-coordinator' });
  });
  it('no binding, an absent session, or an archived one: no-coordinator', () => {
    expect(recipientOf(owner(null, null), present('u-1'))).toEqual({ ok: false, why: 'no-coordinator' });
    expect(recipientOf(owner('u-1'), { kind: 'absent' })).toEqual({ ok: false, why: 'no-coordinator' });
    expect(recipientOf(owner('u-1'), present('u-1', true))).toEqual({ ok: false, why: 'no-coordinator' });
  });
  it('an unreadable registry, or no readable uuid: coordinator-unmeasured, never no-coordinator', () => {
    expect(recipientOf(owner('u-1'), { kind: 'unreadable' })).toEqual({ ok: false, why: 'coordinator-unmeasured' });
    expect(recipientOf(owner(null), present(null))).toEqual({ ok: false, why: 'coordinator-unmeasured' });
  });
  it('the owner read carries the binding the store holds', () => {
    const d = db();
    prog(d, { slug: 'programme-a', spec: SPEC, coordinator: 'lane-a-one', uuid: 'u-1' });
    expect(decide(d, { branch: 'main' })).toEqual({ ok: true, programme: 'programme-a', binding: { session: 'lane-a-one', uuid: 'u-1' } });
  });
});

describe('branchOfPin', () => {
  const committed = (servedRef: string) => ({ kind: 'committed' as const, commit: 'a'.repeat(40), servedRef, section: 'specs' as const, path: 'x.md' });
  it('a draft pin\'s branch is its branch', () => {
    expect(branchOfPin({ kind: 'draft', branch: 'ws/x', head: 'a'.repeat(40), section: 'specs', path: 'x.md', fp: 'b'.repeat(64) })).toBe('ws/x');
  });
  it('a committed pin removes exactly one of refs/heads/ or refs/remotes/origin/', () => {
    expect(branchOfPin(committed('refs/heads/ws/x'))).toBe('ws/x');
    expect(branchOfPin(committed('refs/remotes/origin/main'))).toBe('main');
    expect(branchOfPin(committed('refs/heads/refs/heads/x'))).toBe('refs/heads/x');
    expect(branchOfPin(committed('refs/remotes/origin/refs/heads/x'))).toBe('refs/heads/x');
  });
  it('a served ref that names no branch (a tag, a bare name) has none', () => {
    expect(branchOfPin(committed('refs/tags/v1'))).toBeNull();
    expect(branchOfPin(committed('main'))).toBeNull();
    expect(branchOfPin(committed('refs/heads/'))).toBeNull();
  });
});

describe('defaultBranchOf: the project\'s default branch from the server\'s own read of the Docs index', () => {
  const index = (rows: DocsIndexOk['projects']): { ok: true; answer: DocsIndexOk } =>
    ({ ok: true, answer: { v: 1, verb: 'docs-index', ok: true, elapsedMs: 1, unlisted: 0, duplicates: [], projects: rows } });
  const row = (over: Partial<DocsIndexOk['projects'][number]>): DocsIndexOk['projects'][number] =>
    ({ project: 'project-a', state: 'ready', github: null as never, ...over });
  it('a ready row with a default names it', () => {
    expect(defaultBranchOf(index([row({ default: { name: 'main', via: 'origin-head', commit: 'a'.repeat(40) } })]), 'project-a'))
      .toEqual({ ok: true, name: 'main' });
  });
  it('a failed read, no row, a row with no default, or a row in another state cannot be measured', () => {
    expect(defaultBranchOf({ ok: false }, 'project-a')).toEqual({ ok: false });
    expect(defaultBranchOf(index([]), 'project-a')).toEqual({ ok: false });
    expect(defaultBranchOf(index([row({})]), 'project-a')).toEqual({ ok: false });
    expect(defaultBranchOf(index([row({ state: 'no-default-branch' })]), 'project-a')).toEqual({ ok: false });
    expect(defaultBranchOf(index([row({ state: 'repo-unreadable', default: { name: 'main', via: 'x', commit: 'a'.repeat(40) } })]), 'project-a'))
      .toEqual({ ok: false });
  });
  it('two rows for the project cannot be measured', () => {
    const d = { name: 'main', via: 'origin-head', commit: 'a'.repeat(40) };
    expect(defaultBranchOf(index([row({ default: d }), row({ default: { ...d, name: 'trunk' } })]), 'project-a')).toEqual({ ok: false });
  });
});
