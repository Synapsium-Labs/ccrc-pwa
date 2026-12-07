// `docs-tree`'s ref resolution, pinned as helper units (docs reader spec 2026-10-01 §2 (c); §2 (j) rows 17-23 and
// R11's shallow case). Each case builds a fixture project, finds it with the shipped helper's own `discover`, and
// calls `resolve` (or one of its parts) directly through `unitJson`, which imports `_docs_py` out of `ccd/ccd` as a
// module. The assembled verb lands later in the plan, with the end-to-end samples.
//
// Later tasks APPEND below, each under import names of its own. What this header gives every appended block:
// `describe`/`it`/`expect`, and `h`, a fresh `makeCcdHarness('ccd-docs-')` per test from the top-level hooks.
// Fixture refs are moved with `h.git` (the real binary, the fixture identity, the host PATH), never through the
// PATH recorder, so a recorder planted here sees only the helper's own calls.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { docsHelperSource, pyLiteral, unitJson } from './docsHelperPy.js';
import { commitOn, danglingOriginHead, plantGitRecorder, setOriginHead, shapeBranch } from './ccdDocsHelpers.js';

type Tried = { ref: string; result: string };
type Counterpart = { ref: string; commit: string; ahead: number | null; behind: number | null; count: string };
type Ref = {
  requested: string | null; served: string; name: string; side: 'local' | 'origin'; commit: string;
  via: string; tried: Tried[]; relation: string; counterpart: Counterpart | null;
};
type Failed = {
  ok: false; failure: string; tried?: Tried[]; suggest?: string; hint?: string; ref?: string; type?: string;
  step?: string; rc?: number; stderrHead?: string;
};
type Answer = { ok: true; value: Ref } | Failed;

const ORIGIN_HEAD = 'refs/remotes/origin/HEAD';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-docs-'); });
afterEach(() => { h.cleanup(); });

/** A python string literal, or None. Every value these units pass is ASCII. */
const pyStr = (s: string | null): string => (s === null ? 'None' : JSON.stringify(s));

/** Python that discovers `project` in `h`'s fixture HOME exactly as a verb does, then prints `{ok:true, value:
 *  <expr>}` (`expr` may read `repo` and `dl`), or the `Fail` it raised as `{ok:false, failure, ...ctx}`. `pre` runs
 *  first, after `H` is loaded (a `Sys` swap). */
const unitBody = (project: string, expr: string, pre: readonly string[] = []): string => [
  ...pre,
  `ctx = H.Ctx('docs-tree', ${pyStr(path.join(h.home, 'projects'))}, ${pyStr(path.join(h.home, 'worktrees'))},`,
  `            ${pyStr(path.join(h.home, '.cc-sessions'))}, H.SYS.monotonic())`,
  "dl = H.Deadline(H.HELPER_DEADLINE_S['docs-tree'])",
  'try:',
  `    repo = H.discover(ctx, ${pyStr(project)}, dl)`,
  `    out({'ok': True, 'value': ${expr}})`,
  'except H.Fail as e:',
  '    out(dict(e.ctx, ok=False, failure=e.word))',
  '',
].join('\n');

/** A `Sys` whose `spawn` answers every git call whose argv carries `subcommand` as one that ran out (what the real
 *  spawn reports after its killpg), and runs every other call for real. */
const timesOut = (subcommand: string): string[] => [
  'class RunsOut(H.Sys):',
  '    def spawn(self, argv, *a, **k):',
  `        if ${pyStr(subcommand)} in argv:`,
  "            return H.Spawned(rc=-15, out=b'', err=b'', timed_out=True, overflow=False)",
  '        return H.Sys.spawn(self, argv, *a, **k)',
  'H.SYS = RunsOut()',
];

const resolveIn = (project: string, ref: string | null, pre: readonly string[] = []): Answer =>
  unitJson<Answer>(h.home, unitBody(project, `H.resolve(repo, ${pyStr(ref)}, dl)`, pre));
const served = (a: Answer): Ref => {
  expect(a, JSON.stringify(a)).toMatchObject({ ok: true });
  return (a as { ok: true; value: Ref }).value;
};
const refused = (a: Answer): Failed => {
  expect(a, JSON.stringify(a)).toMatchObject({ ok: false });
  return a as Failed;
};
const rev = (dir: string, ref: string): string => h.git(dir, 'rev-parse', ref);
const fer = (dir: string, fmt: string, pattern: string): string =>
  h.git(dir, 'for-each-ref', `--format=${fmt}`, pattern);

describe('docs ref resolution: the literal and the pure parts', () => {
  it('FER_FORMAT is §2 (c) 1\'s format, one line, bound once', () => {
    expect(pyLiteral(docsHelperSource(), 'FER_FORMAT'))
      .toBe("'%(refname)%00%(objecttype)%00%(objectname)%00%(*objecttype)%00%(*objectname)'");
  });

  it('parse_for_each_ref keys by exact refname; usable_commit peels a tag of a commit and nothing else', () => {
    const got = unitJson<{
      rows: Record<string, string[]>; usable: Record<string, string | null>; peeled: Record<string, string>;
      results: Record<string, string>; broken: [string, Record<string, unknown>] | null;
      counterparts: string[]; wire: string[];
    }>(h.home, String.raw`
canned = (b'refs/heads/a\x00commit\x00' + b'1' * 40 + b'\x00\x00\n'
          + b'refs/remotes/origin/t\x00tag\x00' + b'2' * 40 + b'\x00commit\x00' + b'3' * 40 + b'\n'
          + b'refs/remotes/origin/u\x00tag\x00' + b'4' * 40 + b'\x00blob\x00' + b'5' * 40 + b'\n'
          + b'refs/remotes/origin/v\x00tree\x00' + b'6' * 40 + b'\x00\x00\n')
rows = H.parse_for_each_ref(canned)
try:
    H.parse_for_each_ref(b'refs/heads/a\x00commit\n')
    broken = None
except H.Fail as e:
    broken = [e.word, e.ctx]
out({'rows': rows,
     'usable': dict((k, H.usable_commit(v)) for k, v in rows.items()),
     'peeled': dict((k, H.peeled_type(v)) for k, v in rows.items()),
     'results': dict((k, H.ref_result(rows.get(k))) for k in list(rows) + ['refs/heads/none']),
     'broken': broken,
     'counterparts': [H.counterpart_ref('refs/heads/ws/a'), H.counterpart_ref('refs/remotes/origin/ws/a')],
     'wire': [H.wire_relation('local', 'behind'), H.wire_relation('local', 'ahead'),
              H.wire_relation('origin', 'behind'), H.wire_relation('origin', 'ahead'),
              H.wire_relation('origin', 'diverged'), H.wire_relation('local', 'unmeasured')]})
`);
    const [c1, c2, c3, c4, c5, c6] = ['1', '2', '3', '4', '5', '6'].map((d) => d.repeat(40));
    expect(got.rows).toEqual({
      'refs/heads/a': ['commit', c1, '', ''],
      'refs/remotes/origin/t': ['tag', c2, 'commit', c3],
      'refs/remotes/origin/u': ['tag', c4, 'blob', c5],
      'refs/remotes/origin/v': ['tree', c6, '', ''],
    });
    expect(got.usable).toEqual({
      'refs/heads/a': c1, 'refs/remotes/origin/t': c3, 'refs/remotes/origin/u': null, 'refs/remotes/origin/v': null,
    });
    expect(got.peeled).toEqual({
      'refs/heads/a': 'commit', 'refs/remotes/origin/t': 'commit', 'refs/remotes/origin/u': 'blob',
      'refs/remotes/origin/v': 'tree',
    });
    expect(got.results).toEqual({
      'refs/heads/a': 'resolved', 'refs/remotes/origin/t': 'resolved', 'refs/remotes/origin/u': 'not-a-commit',
      'refs/remotes/origin/v': 'not-a-commit', 'refs/heads/none': 'absent',
    });
    expect(got.broken).toEqual(['git-failed', { step: 'for-each-ref', detail: 'a for-each-ref record with 2 fields' }]);
    expect(got.counterparts).toEqual(['refs/remotes/origin/ws/a', 'refs/heads/ws/a']);
    expect(got.wire).toEqual(['local-behind', 'local-ahead', 'local-ahead', 'local-behind', 'diverged', 'unmeasured']);
  });
});

describe('docs ref resolution: the default chain (row 19, MM4)', () => {
  it('origin/HEAD set: serves its target via default:origin-head; tried names origin/HEAD alone', () => {
    const main = h.makeRepo('demo');
    expect(served(resolveIn('demo', null))).toEqual({
      requested: null, served: 'refs/remotes/origin/main', name: 'main', side: 'origin',
      commit: rev(main, 'refs/remotes/origin/main'), via: 'default:origin-head',
      tried: [{ ref: ORIGIN_HEAD, result: 'resolved' }], relation: 'equal',
      counterpart: { ref: 'refs/heads/main', commit: rev(main, 'refs/heads/main'), ahead: 0, behind: 0, count: 'measured' },
    });
  });

  it('origin/HEAD at a branch that is not main: rung 1 serves the target, whose counterpart gets its own lookup', () => {
    const main = h.makeRepo('demo');
    const trunk = commitOn(h, main, rev(main, 'refs/heads/main'), 'trunk');
    h.git(main, 'update-ref', 'refs/remotes/origin/trunk', trunk);
    setOriginHead(h, main, 'refs/remotes/origin/trunk');
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/trunk', name: 'trunk', commit: trunk, via: 'default:origin-head',
      tried: [{ ref: ORIGIN_HEAD, result: 'resolved' }], relation: 'origin-only', counterpart: null,
    });
    // refs/heads/trunk is outside the chain's one for-each-ref, so only its own call can find it.
    h.git(main, 'update-ref', 'refs/heads/trunk', trunk);
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/trunk', relation: 'equal',
      counterpart: { ref: 'refs/heads/trunk', commit: trunk, ahead: 0, behind: 0, count: 'measured' },
    });
  });

  it('after `remote set-head -d`: default:origin-main, with tried[0] absent', () => {
    const main = h.makeRepo('demo');
    setOriginHead(h, main, null);
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/main', side: 'origin', via: 'default:origin-main',
      tried: [{ ref: ORIGIN_HEAD, result: 'absent' }, { ref: 'refs/remotes/origin/main', result: 'resolved' }],
    });
  });

  it('a dangling origin/HEAD: tried[0] dangling, then origin/main (MM4: only symbolic-ref sees it)', () => {
    const main = h.makeRepo('demo');
    danglingOriginHead(h, main);
    // CONTROL: for-each-ref omits the dangling symref without a word, so it alone could never say `dangling`.
    expect(fer(main, '%(refname)', ORIGIN_HEAD)).toBe('');
    expect(h.git(main, 'symbolic-ref', '-q', ORIGIN_HEAD)).toBe('refs/remotes/origin/gone');
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/main', via: 'default:origin-main',
      tried: [{ ref: ORIGIN_HEAD, result: 'dangling' }, { ref: 'refs/remotes/origin/main', result: 'resolved' }],
    });
  });

  it.each([
    ['outside refs/remotes/origin/', 'refs/heads/main'],
    ['outside the bare grammar, though git accepts it (R11)', 'refs/remotes/origin/x@y'],
  ])('an origin/HEAD target %s is malformed, and the chain moves on', (_what, target) => {
    const main = h.makeRepo('demo');
    setOriginHead(h, main, target);
    // CONTROL: git stored exactly that target.
    expect(h.git(main, 'symbolic-ref', '-q', ORIGIN_HEAD)).toBe(target);
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/main', via: 'default:origin-main',
      tried: [{ ref: ORIGIN_HEAD, result: 'malformed' }, { ref: 'refs/remotes/origin/main', result: 'resolved' }],
    });
  });

  it('master rungs: origin/master before any local rung, then local master', () => {
    const main = h.makeRepo('demo');
    setOriginHead(h, main, null);
    h.git(main, 'update-ref', 'refs/remotes/origin/master', rev(main, 'refs/remotes/origin/main'));
    h.git(main, 'update-ref', '-d', 'refs/remotes/origin/main');
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/master', via: 'default:origin-master' });
    h.git(main, 'remote', 'remove', 'origin');
    h.git(main, 'branch', '-m', 'main', 'master');
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/heads/master', side: 'local', via: 'default:local-master', relation: 'local-only', counterpart: null,
    });
  });

  it('no remotes: default:local-main, local-only, with every origin rung tried first', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'remote', 'remove', 'origin');
    expect(served(resolveIn('demo', null))).toEqual({
      requested: null, served: 'refs/heads/main', name: 'main', side: 'local', commit: rev(main, 'refs/heads/main'),
      via: 'default:local-main',
      tried: [
        { ref: ORIGIN_HEAD, result: 'absent' },
        { ref: 'refs/remotes/origin/main', result: 'absent' },
        { ref: 'refs/remotes/origin/master', result: 'absent' },
        { ref: 'refs/heads/main', result: 'resolved' },
      ],
      relation: 'local-only', counterpart: null,
    });
  });

  it('nothing at all: no-default-branch {tried} naming all five rungs', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'remote', 'remove', 'origin');
    h.git(main, 'branch', '-m', 'main', 'trunk');
    expect(refused(resolveIn('demo', null))).toEqual({
      ok: false, failure: 'no-default-branch',
      tried: [
        { ref: ORIGIN_HEAD, result: 'absent' },
        { ref: 'refs/remotes/origin/main', result: 'absent' },
        { ref: 'refs/remotes/origin/master', result: 'absent' },
        { ref: 'refs/heads/main', result: 'absent' },
        { ref: 'refs/heads/master', result: 'absent' },
      ],
    });
  });

  it('a local main ahead of origin/main is never served while an origin rung resolves', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'commit', '-q', '--allow-empty', '-m', 'local only');
    expect(served(resolveIn('demo', null))).toMatchObject({
      served: 'refs/remotes/origin/main', commit: rev(main, 'refs/remotes/origin/main'), relation: 'local-ahead',
      counterpart: { ref: 'refs/heads/main', commit: rev(main, 'refs/heads/main'), ahead: 0, behind: 1, count: 'measured' },
    });
  });

  it('default_branch_name answers [name, via], or None when no rung resolves', () => {
    const main = h.makeRepo('demo');
    const pick = (): unknown => unitJson(h.home, unitBody('demo', 'H.default_branch_name(repo, dl)'));
    expect(pick()).toEqual({ ok: true, value: ['main', 'default:origin-head'] });
    setOriginHead(h, main, null);
    expect(pick()).toEqual({ ok: true, value: ['main', 'default:origin-main'] });
    h.git(main, 'remote', 'remove', 'origin');
    h.git(main, 'branch', '-m', 'main', 'trunk');
    expect(pick()).toEqual({ ok: true, value: null });
  });
});

describe('docs ref resolution: the default ignores the checkout (row 20)', () => {
  it('with the main checkout on feat/x, the served ref is still refs/remotes/origin/main', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'checkout', '-q', '-b', 'feat/x');
    h.git(main, 'commit', '-q', '--allow-empty', '-m', 'on feat/x');
    expect(h.git(main, 'symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x');
    const r = served(resolveIn('demo', null));
    expect(r).toMatchObject({ served: 'refs/remotes/origin/main', via: 'default:origin-head',
      commit: rev(main, 'refs/remotes/origin/main') });
    expect(r.commit).not.toBe(rev(main, 'HEAD'));
  });
});

describe('docs ref resolution: legacy tag and commit spellings (M11.36, M11.48)', () => {
  it('returns a canonical commit hint for tags and unique abbreviated commits, after branches', () => {
    const main = h.makeRepo('demo');
    const commit = rev(main, 'HEAD');
    h.git(main, 'tag', '-a', 'release', '-m', 'release', commit);
    for (const ref of ['release', 'refs/tags/release']) {
      expect(refused(resolveIn('demo', ref))).toMatchObject({
        failure: 'unresolved-ref', resolved: { commit, via: 'tag' },
      });
    }
    const short = commit.slice(0, 9);
    expect(refused(resolveIn('demo', short))).toMatchObject({
      failure: 'unresolved-ref', resolved: { commit, via: 'commit' },
    });
    h.git(main, 'branch', short, commit);
    expect(served(resolveIn('demo', short))).toMatchObject({ served: `refs/heads/${short}` });
  });

  it('an abbreviated annotated tag object is not a commit, even when it peels to one', () => {
    const main = h.makeRepo('demo');
    const commit = rev(main, 'HEAD');
    h.git(main, 'tag', '-a', 'release', '-m', 'release', commit);
    const tag = rev(main, 'refs/tags/release');
    const prefix = tag.slice(0, 12);
    expect(h.git(main, 'rev-parse', `--disambiguate=${prefix}`).trim()).toBe(tag);
    expect(rev(main, `${tag}^{commit}`)).toBe(commit);
    const result = refused(resolveIn('demo', prefix));
    expect(result.failure).toBe('unresolved-ref');
    expect(result).not.toHaveProperty('resolved');
    expect(result).not.toHaveProperty('hint');
  });

  it('refuses an ambiguous object prefix, even when one candidate is a commit', () => {
    h.makeRepo('demo');
    const pre = [
      'class Ambiguous(H.Sys):',
      '    def spawn(self, argv, *a, **k):',
      "        if '--disambiguate=abcdef0' in argv:",
      "            return H.Spawned(rc=0, out=(b'abcdef0' + b'1'*33 + b'\\n' + b'abcdef0' + b'2'*33 + b'\\n'), err=b'', timed_out=False, overflow=False)",
      "        if 'abcdef0' + '1'*33 + '^{commit}' in argv:",
      "            return H.Spawned(rc=0, out=(b'abcdef0' + b'1'*33 + b'\\n'), err=b'', timed_out=False, overflow=False)",
      '        return H.Sys.spawn(self, argv, *a, **k)',
      'H.SYS = Ambiguous()',
    ];
    const result = refused(resolveIn('demo', 'abcdef0', pre));
    expect(result.failure).toBe('unresolved-ref');
    expect(result).not.toHaveProperty('resolved');
    expect(result).not.toHaveProperty('hint');
  });
});

describe('docs ref resolution: fully qualified, exact names (rows 17, 18)', () => {
  it('row 17: a tag x and a branch x at different commits; --ref x serves the branch', () => {
    const main = h.makeRepo('demo');
    const base = rev(main, 'refs/heads/main');
    const branch = commitOn(h, main, base, 'x');
    h.git(main, 'update-ref', 'refs/heads/x', branch);
    h.git(main, 'tag', 'x', base);
    expect(served(resolveIn('demo', 'x'))).toEqual({
      requested: 'x', served: 'refs/heads/x', name: 'x', side: 'local', commit: branch, via: 'local',
      tried: [{ ref: 'refs/heads/x', result: 'resolved' }, { ref: 'refs/remotes/origin/x', result: 'absent' }],
      relation: 'local-only', counterpart: null,
    });
  });

  it('row 18: local ws2/foo beside origin ws2; --ref ws2 serves origin ws2, never ws2/foo as its local side', () => {
    const main = h.makeRepo('demo');
    const base = rev(main, 'refs/heads/main');
    const foo = commitOn(h, main, base, 'ws2/foo');
    const ws2 = commitOn(h, main, base, 'ws2');
    // refs/heads/ws2 and refs/heads/ws2/foo cannot both exist (git refuses the directory/file conflict,
    // measured), so the two names sit on the two sides.
    h.git(main, 'update-ref', 'refs/heads/ws2/foo', foo);
    h.git(main, 'update-ref', 'refs/remotes/origin/ws2', ws2);
    // CONTROL: the pattern refs/heads/ws2 DOES match refs/heads/ws2/foo (MM3), so only an exact name is safe.
    expect(fer(main, '%(refname)', 'refs/heads/ws2')).toBe('refs/heads/ws2/foo');
    expect(served(resolveIn('demo', 'ws2'))).toMatchObject({
      served: 'refs/remotes/origin/ws2', side: 'origin', commit: ws2, relation: 'origin-only', counterpart: null,
      tried: [{ ref: 'refs/heads/ws2', result: 'absent' }, { ref: 'refs/remotes/origin/ws2', result: 'resolved' }],
    });
  });

  it('row 18, the other way round: local ws2 beside origin ws2/foo; --ref ws2 serves ws2, with no counterpart', () => {
    const main = h.makeRepo('demo');
    const base = rev(main, 'refs/heads/main');
    const ws2 = commitOn(h, main, base, 'ws2');
    h.git(main, 'update-ref', 'refs/heads/ws2', ws2);
    h.git(main, 'update-ref', 'refs/remotes/origin/ws2/foo', commitOn(h, main, base, 'ws2/foo'));
    expect(served(resolveIn('demo', 'ws2'))).toMatchObject({
      served: 'refs/heads/ws2', side: 'local', commit: ws2, relation: 'local-only', counterpart: null,
    });
  });
});

describe('docs ref resolution: Q2, the newer side wins (row 21)', () => {
  it.each([
    ['local-behind', 'refs/remotes/origin/feat', 'origin', { ahead: 1, behind: 0 }],
    ['local-ahead', 'refs/heads/feat', 'local', { ahead: 1, behind: 0 }],
    ['diverged', 'refs/heads/feat', 'local', { ahead: 1, behind: 1 }],
    ['equal', 'refs/heads/feat', 'local', { ahead: 0, behind: 0 }],
  ] as const)('%s serves %s, with the counts measured from the served side', (shape, want, side, counts) => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', shape);
    const other = side === 'local' ? 'refs/remotes/origin/feat' : 'refs/heads/feat';
    expect(served(resolveIn('demo', 'feat'))).toEqual({
      requested: 'feat', served: want, name: 'feat', side, commit: side === 'local' ? c.local : c.origin, via: side,
      tried: [{ ref: 'refs/heads/feat', result: 'resolved' }, { ref: 'refs/remotes/origin/feat', result: 'resolved' }],
      relation: shape,
      counterpart: { ref: other, commit: side === 'local' ? c.origin : c.local, ...counts, count: 'measured' },
    });
  });

  it.each([
    ['local-only', 'refs/heads/feat', 'local'],
    ['origin-only', 'refs/remotes/origin/feat', 'origin'],
  ] as const)('%s serves the one side, with counterpart null', (shape, want, side) => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', shape);
    expect(served(resolveIn('demo', 'feat'))).toMatchObject({
      served: want, side, via: side, relation: shape, counterpart: null });
  });

  it('a qualified ref never falls back: refs/remotes/origin/ws/local-only answers unresolved-ref, tried of one', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'ws/local-only', 'local-only');
    const f = refused(resolveIn('demo', 'refs/remotes/origin/ws/local-only'));
    expect(f).toEqual({ ok: false, failure: 'unresolved-ref',
      tried: [{ ref: 'refs/remotes/origin/ws/local-only', result: 'absent' }] });
    expect(f.tried).toHaveLength(1);
  });

  it('a qualified ref picks the side and nothing else: relation is still measured against the counterpart', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'local-behind');
    expect(served(resolveIn('demo', 'refs/heads/feat'))).toEqual({
      requested: 'refs/heads/feat', served: 'refs/heads/feat', name: 'feat', side: 'local', commit: c.local,
      via: 'qualified', tried: [{ ref: 'refs/heads/feat', result: 'resolved' }], relation: 'local-behind',
      counterpart: { ref: 'refs/remotes/origin/feat', commit: c.origin, ahead: 0, behind: 1, count: 'measured' },
    });
    expect(served(resolveIn('demo', 'refs/remotes/origin/feat'))).toMatchObject({
      served: 'refs/remotes/origin/feat', side: 'origin', commit: c.origin, via: 'qualified', relation: 'local-behind',
      counterpart: { ref: 'refs/heads/feat', commit: c.local, ahead: 1, behind: 0, count: 'measured' },
    });
  });
});

describe('docs ref resolution: the peel (row 22, MM3)', () => {
  it('a remote-tracking ref holding a tag of a blob answers ref-not-commit {ref, type}, qualified or bare', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'tag', '-a', 'blob-tag', '-m', 'a blob', rev(main, 'refs/heads/main:README.md'));
    h.git(main, 'update-ref', 'refs/remotes/origin/t', rev(main, 'refs/tags/blob-tag'));
    expect(refused(resolveIn('demo', 'refs/remotes/origin/t')))
      .toEqual({ ok: false, failure: 'ref-not-commit', ref: 'refs/remotes/origin/t', type: 'blob' });
    expect(refused(resolveIn('demo', 't')))
      .toEqual({ ok: false, failure: 'ref-not-commit', ref: 'refs/remotes/origin/t', type: 'blob' });
  });

  it('an annotated tag of a commit resolves, to the commit it peels to', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'tag', '-a', 'commit-tag', '-m', 'a commit', 'refs/heads/main');
    h.git(main, 'update-ref', 'refs/remotes/origin/at', rev(main, 'refs/tags/commit-tag'));
    // CONTROL: the ref names the TAG object, so serving it at all is the peel's doing.
    expect(fer(main, '%(objecttype)', 'refs/remotes/origin/at')).toBe('tag');
    expect(served(resolveIn('demo', 'refs/remotes/origin/at'))).toMatchObject({
      served: 'refs/remotes/origin/at', commit: rev(main, 'refs/heads/main'), via: 'qualified', relation: 'origin-only',
    });
    expect(served(resolveIn('demo', 'at'))).toMatchObject({ served: 'refs/remotes/origin/at', relation: 'origin-only' });
  });

  it('a remote side that is not a commit is excluded: the local side is served, as local-only', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'local-only');
    h.git(main, 'tag', '-a', 'blob-tag', '-m', 'a blob', rev(main, 'refs/heads/main:README.md'));
    h.git(main, 'update-ref', 'refs/remotes/origin/feat', rev(main, 'refs/tags/blob-tag'));
    expect(served(resolveIn('demo', 'feat'))).toMatchObject({
      served: 'refs/heads/feat', commit: c.local, relation: 'local-only', counterpart: null,
      tried: [{ ref: 'refs/heads/feat', result: 'resolved' }, { ref: 'refs/remotes/origin/feat', result: 'not-a-commit' }],
    });
  });
});

describe('docs ref resolution: unresolved names (row 23)', () => {
  it('origin/feat serves origin/feat unless a local branch of that name exists', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'origin-only');
    expect(served(resolveIn('demo', 'origin/feat'))).toMatchObject({
      requested: 'origin/feat', served: 'refs/remotes/origin/feat',
    });
    h.git(main, 'branch', 'origin/feat', 'main');
    expect(served(resolveIn('demo', 'origin/feat'))).toMatchObject({ served: 'refs/heads/origin/feat' });
  });

  it('suggest is set only when the remainder resolves on origin', () => {
    h.makeRepo('demo');
    expect(refused(resolveIn('demo', 'origin/nothing'))).toEqual({
      ok: false, failure: 'unresolved-ref',
      tried: [{ ref: 'refs/heads/origin/nothing', result: 'absent' }, { ref: 'refs/remotes/origin/origin/nothing', result: 'absent' }],
    });
  });

  it('a tag hint is reserved for a tag not pointing to a commit', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'tag', 'v1', 'HEAD^{tree}');
    expect(refused(resolveIn('demo', 'v1'))).toMatchObject({ failure: 'unresolved-ref', hint: 'tag' });
    expect(refused(resolveIn('demo', 'refs/tags/v1'))).toMatchObject({ failure: 'unresolved-ref', hint: 'tag' });
  });
});

describe('docs ref resolution: the counterpart (§2 (c) 4-5, R11)', () => {
  it('a rev-list that runs out gives count:timeout with null counts; the relation is still measured', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'diverged');
    expect(served(resolveIn('demo', 'feat', timesOut('rev-list')))).toMatchObject({
      served: 'refs/heads/feat', relation: 'diverged',
      counterpart: { ref: 'refs/remotes/origin/feat', commit: c.origin, ahead: null, behind: null, count: 'timeout' },
    });
  });

  it('a merge-base that runs out gives unmeasured, and Q2 then serves local', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'local-behind');
    expect(served(resolveIn('demo', 'feat', timesOut('merge-base')))).toMatchObject({
      served: 'refs/heads/feat', commit: c.local, relation: 'unmeasured',
      counterpart: { ref: 'refs/remotes/origin/feat', commit: c.origin, ahead: 0, behind: 1, count: 'measured' },
    });
  });

  it('a rev-list that fails without running out is git-failed {step:rev-list}, never a count word', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'diverged');
    plantGitRecorder(h.home, { failWhen: ['rev-list'] });
    expect(refused(resolveIn('demo', 'feat'))).toEqual({
      ok: false, failure: 'git-failed', step: 'rev-list', rc: 128, stderrHead: 'git recorder: planted failure',
    });
  });

  it('the ref calls are hard: a for-each-ref that fails is git-failed, and a symbolic-ref that runs out is git-timeout', () => {
    h.makeRepo('demo');
    plantGitRecorder(h.home, { failWhen: ['for-each-ref'] });
    expect(refused(resolveIn('demo', 'feat'))).toEqual({
      ok: false, failure: 'git-failed', step: 'for-each-ref', rc: 128, stderrHead: 'git recorder: planted failure',
    });
    plantGitRecorder(h.home);
    expect(refused(resolveIn('demo', null, timesOut('symbolic-ref'))))
      .toEqual({ ok: false, failure: 'git-timeout', step: 'symbolic-ref' });
  });

  it('a --depth 1 clone: relation unmeasured, count shallow, and neither merge-base nor rev-list runs', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'commit', '-q', '--allow-empty', '-m', 'second');
    h.git(main, 'push', '-q', 'origin', 'main');
    const shallow = path.join(h.home, 'projects', 'shallow');
    h.git(h.home, 'clone', '-q', '--depth', '1', `file://${path.join(h.home, 'origins', 'demo.git')}`, shallow);
    h.git(shallow, 'commit', '-q', '--allow-empty', '-m', 'local');
    // CONTROL: the clone really is shallow, and its two sides really differ.
    expect(h.git(shallow, 'rev-parse', '--is-shallow-repository')).toBe('true');
    expect(rev(shallow, 'refs/heads/main')).not.toBe(rev(shallow, 'refs/remotes/origin/main'));
    const rec = plantGitRecorder(h.home);
    expect(served(resolveIn('shallow', null))).toMatchObject({
      served: 'refs/remotes/origin/main', relation: 'unmeasured',
      counterpart: { ref: 'refs/heads/main', ahead: null, behind: null, count: 'shallow' },
    });
    expect(served(resolveIn('shallow', 'main'))).toMatchObject({ served: 'refs/heads/main', relation: 'unmeasured' });
    const argvs = rec.calls().map((c) => c.argv);
    expect(argvs.some((a) => a.includes('for-each-ref'))).toBe(true);
    expect(argvs.filter((a) => a.includes('merge-base') || a.includes('rev-list'))).toEqual([]);
  });

  it('an EQUAL pair in a --depth 1 clone: relation is equal (equality is checked first), count is shallow (shallowness is checked first)', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'commit', '-q', '--allow-empty', '-m', 'second');
    h.git(main, 'push', '-q', 'origin', 'main');
    const shallow = path.join(h.home, 'projects', 'shallow');
    h.git(h.home, 'clone', '-q', '--depth', '1', `file://${path.join(h.home, 'origins', 'demo.git')}`, shallow);
    // CONTROL: the clone really is shallow, and its two sides really are one commit.
    expect(h.git(shallow, 'rev-parse', '--is-shallow-repository')).toBe('true');
    expect(rev(shallow, 'refs/heads/main')).toBe(rev(shallow, 'refs/remotes/origin/main'));
    expect(served(resolveIn('shallow', null))).toMatchObject({
      served: 'refs/remotes/origin/main', relation: 'equal',
      counterpart: { ref: 'refs/heads/main', ahead: null, behind: null, count: 'shallow' },
    });
  });

  it('a second remote is never read: no recorded call names refs/remotes/upstream', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'remote', 'add', 'upstream', path.join(h.home, 'origins', 'demo.git'));
    const up = commitOn(h, main, rev(main, 'refs/heads/main'), 'upstream');
    h.git(main, 'update-ref', 'refs/remotes/upstream/main', up);
    h.git(main, 'update-ref', 'refs/remotes/upstream/feat', up);
    h.git(main, 'symbolic-ref', 'refs/remotes/upstream/HEAD', 'refs/remotes/upstream/main');
    shapeBranch(h, main, 'feat', 'local-only');
    const rec = plantGitRecorder(h.home);
    expect(served(resolveIn('demo', null))).toMatchObject({ served: 'refs/remotes/origin/main', relation: 'equal' });
    expect(served(resolveIn('demo', 'feat'))).toMatchObject({ served: 'refs/heads/feat', relation: 'local-only', counterpart: null });
    const argvs = rec.calls().map((c) => c.argv);
    // CONTROL: the recorder saw the helper's own git, so an empty match below is not an empty log.
    expect(argvs.some((a) => a.includes('for-each-ref'))).toBe(true);
    expect(argvs.filter((a) => a.some((t) => t.includes('upstream')))).toEqual([]);
  });

  it('every for-each-ref pattern is a full refname under heads, origin or tags', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'diverged');
    const rec = plantGitRecorder(h.home);
    served(resolveIn('demo', 'feat'));
    served(resolveIn('demo', null));
    served(resolveIn('demo', 'refs/heads/feat'));
    const patterns = rec.calls().map((c) => c.argv).filter((a) => a.includes('for-each-ref'))
      .flatMap((a) => a.slice(a.indexOf('--end-of-options') + 1));
    expect(patterns.length).toBeGreaterThan(0);
    expect(patterns.filter((p) => !/^refs\/(heads|remotes\/origin|tags)\//.test(p))).toEqual([]);
  });
});

// Guards this task adds that the table above leaves open (controller ruling G8): each case below goes red when its
// guard is deleted or mutated (measured in a scratch copy; the rows are R9-1..R9-16 in the plan's Task 19 table).
describe('docs ref resolution: the guards the table leaves open', () => {
  /** A `Sys` whose `spawn` answers the `nth` (1-based) git call carrying `subcommand` with `spawned` (a python
   *  `H.Spawned(...)` expression) and runs every other call for real. */
  const nthAnswers = (subcommand: string, nth: number, spawned: string): string[] => [
    'class Nth(H.Sys):',
    '    seen = 0',
    '    def spawn(self, argv, *a, **k):',
    `        if ${pyStr(subcommand)} in argv:`,
    '            Nth.seen += 1',
    `            if Nth.seen == ${nth}:`,
    `                return ${spawned}`,
    '        return H.Sys.spawn(self, argv, *a, **k)',
    'H.SYS = Nth()',
  ];
  const spawned = (rc: number, out: string): string =>
    `H.Spawned(rc=${rc}, out=${out}, err=b'', timed_out=False, overflow=False)`;

  it('a first merge-base at rc 2 and up is unmeasured, never read as "not an ancestor"', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'local-behind');
    expect(served(resolveIn('demo', 'feat', nthAnswers('merge-base', 1, spawned(128, "b''"))))).toMatchObject({
      served: 'refs/heads/feat', commit: c.local, relation: 'unmeasured' });
  });

  it('a first merge-base that overflows is unmeasured', () => {
    const main = h.makeRepo('demo');
    const c = shapeBranch(h, main, 'feat', 'local-behind');
    const over = "H.Spawned(rc=0, out=b'', err=b'', timed_out=False, overflow=True)";
    expect(served(resolveIn('demo', 'feat', nthAnswers('merge-base', 1, over)))).toMatchObject({
      served: 'refs/heads/feat', commit: c.local, relation: 'unmeasured' });
  });

  it('a SECOND merge-base at rc 2 and up is unmeasured, never read as diverged', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'local-ahead');
    // CONTROL: unswapped, the same fixture measures local-ahead, so `unmeasured` below is the swap's doing.
    expect(served(resolveIn('demo', 'feat'))).toMatchObject({ relation: 'local-ahead' });
    expect(served(resolveIn('demo', 'feat', nthAnswers('merge-base', 2, spawned(128, "b''"))))).toMatchObject({
      served: 'refs/heads/feat', relation: 'unmeasured' });
  });

  it('a SECOND merge-base that runs out of its bound is unmeasured, never git-timeout (it is a soft call)', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'local-ahead');
    // CONTROL: unswapped, the same fixture measures local-ahead, so `unmeasured` below is the swap's doing.
    expect(served(resolveIn('demo', 'feat'))).toMatchObject({ relation: 'local-ahead' });
    const out = "H.Spawned(rc=-15, out=b'', err=b'', timed_out=True, overflow=False)";
    expect(served(resolveIn('demo', 'feat', nthAnswers('merge-base', 2, out)))).toMatchObject({
      served: 'refs/heads/feat', relation: 'unmeasured' });
  });

  /** Every git call's (subcommand, timeout_s) as the helper hands it to the one door, over one `resolve`: a `Sys`
   *  that records and then runs the call for real. The subcommand is the word after `-C <path>`. */
  const bounds = (ref: string | null): [string, number][] => {
    const pre = [
      'REC = []',
      'class Records(H.Sys):',
      '    def spawn(self, argv, env, cwd, timeout_s, *a, **k):',
      "        REC.append([argv[argv.index('-C') + 2], timeout_s])",
      '        return H.Sys.spawn(self, argv, env, cwd, timeout_s, *a, **k)',
      'H.SYS = Records()',
    ];
    const a = unitJson<{ ok: true; value: [string, number][] } | Failed>(h.home,
      unitBody('demo', `(H.resolve(repo, ${pyStr(ref)}, dl), REC)[1]`, pre));
    expect(a, JSON.stringify(a)).toMatchObject({ ok: true });
    return (a as { ok: true; value: [string, number][] }).value;
  };
  const of = (calls: [string, number][], sub: string): number[] => calls.filter(([s]) => s === sub).map(([, t]) => t);

  it('the ref calls run under the 5 s ref class and the relation and count calls under the 2 s count class', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'diverged');
    const calls = bounds('feat');
    // CONTROLS: the diverged shape reaches both merge-bases and the rev-list, so the lists below are not vacuous.
    expect(of(calls, 'merge-base')).toHaveLength(2);
    expect(of(calls, 'rev-list')).toHaveLength(1);
    expect(of(calls, 'for-each-ref')).toEqual([5]);
    expect(of(calls, 'merge-base')).toEqual([2, 2]);
    expect(of(calls, 'rev-list')).toEqual([2]);
    // The default path reads origin/HEAD with symbolic-ref, under the ref class.
    expect(of(bounds(null), 'symbolic-ref')).toEqual([5]);
  });

  it('a rev-list that answers rc 0 with output that is not two counts is git-failed {step:rev-list}', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'diverged');
    expect(refused(resolveIn('demo', 'feat', nthAnswers('rev-list', 1, spawned(0, "b'garbage\\n'")))))
      .toMatchObject({ ok: false, failure: 'git-failed', step: 'rev-list' });
  });

  it('a rev-list that overflows is git-failed {step:rev-list}, even with well-formed counts', () => {
    const main = h.makeRepo('demo');
    shapeBranch(h, main, 'feat', 'diverged');
    const over = "H.Spawned(rc=0, out=b'1\\t1\\n', err=b'', timed_out=False, overflow=True)";
    expect(refused(resolveIn('demo', 'feat', nthAnswers('rev-list', 1, over))))
      .toMatchObject({ ok: false, failure: 'git-failed', step: 'rev-list' });
  });

  it('a symbolic-ref that fails at rc 128 is git-failed {step:symbolic-ref}, never an unset origin/HEAD', () => {
    h.makeRepo('demo');
    plantGitRecorder(h.home, { failWhen: ['symbolic-ref'] });
    expect(refused(resolveIn('demo', null))).toEqual({
      ok: false, failure: 'git-failed', step: 'symbolic-ref', rc: 128, stderrHead: 'git recorder: planted failure',
    });
  });

  it('an origin/HEAD target that is not UTF-8 is malformed, and the chain moves on', () => {
    h.makeRepo('demo');
    const bad = String.raw`H.Spawned(rc=0, out=b'refs/remotes/origin/\xff\n', err=b'', timed_out=False, overflow=False)`;
    expect(served(resolveIn('demo', null, nthAnswers('symbolic-ref', 1, bad)))).toMatchObject({
      served: 'refs/remotes/origin/main', via: 'default:origin-main',
      tried: [{ ref: ORIGIN_HEAD, result: 'malformed' }, { ref: 'refs/remotes/origin/main', result: 'resolved' }],
    });
  });

  it('resolve itself refuses a ref the grammar does not admit as bad-ref, never serving nothing', () => {
    h.makeRepo('demo');
    expect(refused(resolveIn('demo', 'a..b'))).toEqual({ ok: false, failure: 'bad-ref' });
  });

  it('a LOCAL side that is not a commit answers ref-not-commit naming the local ref', () => {
    const main = h.makeRepo('demo');
    h.git(main, 'tag', '-a', 'blob-tag', '-m', 'a blob', rev(main, 'refs/heads/main:README.md'));
    // git's own update-ref refuses a non-commit under refs/heads, so the loose ref is written the way a corrupt or
    // hand-edited repository would hold it.
    fs.writeFileSync(path.join(main, '.git', 'refs', 'heads', 't'), `${rev(main, 'refs/tags/blob-tag')}\n`);
    // CONTROL: git itself lists it, as a tag object.
    expect(fer(main, '%(objecttype)', 'refs/heads/t')).toBe('tag');
    expect(refused(resolveIn('demo', 't')))
      .toEqual({ ok: false, failure: 'ref-not-commit', ref: 'refs/heads/t', type: 'blob' });
  });
});

// ===========================================================================
// Task 10: the committed listing and the listing wire guard (spec 2026-10-01
// §2 (f) Committed steps 2-3, §2 (b) final guards, §2 (h) 7, §6.1 "Listing
// bound"; rows 15 (listing half), 25 (tree half), 30, and M6.8 as a unit).
//
// APPENDED to this file, so it imports under names of its own: a second
// import that binds a local name an earlier block already bound is a
// SyntaxError, and this block neither restates nor leans on those imports.
// Every top-level name it declares ends in T10 for the same reason.
import * as vT10 from 'vitest';
import * as cpT10 from 'node:child_process';
import * as fsT10 from 'node:fs';
import * as pathT10 from 'node:path';
import { makeCcdHarness as makeHarnessT10, type CcdHarness as HarnessT10 } from './ccdWsHelpers.js';
import { unitJson as unitJsonT10 } from './docsHelperPy.js';
import { plantGitRecorder as plantGitRecorderT10 } from './ccdDocsHelpers.js';

/** git for the fixtures below, in the fixture HOME, with `h.git`'s identity plus stdin and extra env. It runs the
 *  real binary off this process's PATH, so the PATH recorder never sees a fixture call. */
const gitT10 = (h: HarnessT10, dir: string, args: readonly string[], input?: Buffer, env: NodeJS.ProcessEnv = {}): string =>
  cpT10.execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    ...(input === undefined ? {} : { input }),
    env: {
      ...process.env, HOME: h.home, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x',
      GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@x', ...env,
    },
  }).trim();

const blobT10 = (h: HarnessT10, dir: string, content: string): string =>
  gitT10(h, dir, ['hash-object', '-w', '--stdin'], Buffer.from(content, 'utf8'));

type RowT10 = readonly [mode: string, oid: string, repoPath: string | Buffer];

/** One commit whose tree holds exactly `rows`, written through a scratch index: a name no checkout could hold (a
 *  `\xff` byte, a 256-byte component) commits as easily as `a.md`. No ref names the commit, and neither the work
 *  tree nor the repository's own index is touched. */
const commitRowsT10 = (h: HarnessT10, dir: string, rows: readonly RowT10[]): string => {
  const index = pathT10.join(h.home, 'docs-listing.index');
  fsT10.rmSync(index, { force: true });
  const input = Buffer.concat(rows.map(([mode, oid, p]) => Buffer.concat([
    Buffer.from(`${mode} ${oid}\t`, 'utf8'), Buffer.isBuffer(p) ? p : Buffer.from(p, 'utf8'), Buffer.from([0]),
  ])));
  gitT10(h, dir, ['update-index', '-z', '--add', '--index-info'], input, { GIT_INDEX_FILE: index });
  const tree = gitT10(h, dir, ['write-tree'], undefined, { GIT_INDEX_FILE: index });
  return gitT10(h, dir, ['commit-tree', tree, '-m', 'docs listing fixture']);
};

/** A helper-unit prologue: the Ctx a docs-tree call carries, a fresh deadline, and `repo` discovered for `project`
 *  exactly as every verb discovers it. */
const prologueT10 = (h: HarnessT10, project: string): string => String.raw`import json
ctx = H.Ctx('docs-tree', ${JSON.stringify(pathT10.join(h.home, 'projects'))}, ${JSON.stringify(pathT10.join(h.home, 'worktrees'))}, ${JSON.stringify(pathT10.join(h.home, '.cc-sessions'))}, H.SYS.monotonic())
dl = H.Deadline(12)
repo = H.discover(ctx, ${JSON.stringify(project)}, dl)
`;

interface ListedT10 {
  sections: { slug: string; path: string; state: string; count: number }[];
  entries: { section: string; path: string; committed: { kind: string; blob: string; size: number | null }; draft: null }[];
  unlisted: { count: number; byReason: Record<string, number> };
  blobs: [string, string, string, string, number | null][];
}
interface FailedT10 { failure: string; ctx: Record<string, unknown> }

/** `H.list_committed(repo, commit, dl<extraArgs>)` after `setup` (python run between discovery and the call): the
 *  four results, `blobs` as sorted [section, rel, kind, blob, size] rows, or the Fail's word and context. */
const listT10 = (h: HarnessT10, project: string, commit: string, opts: { setup?: string; extraArgs?: string } = {}): ListedT10 & Partial<FailedT10> =>
  unitJsonT10<ListedT10 & Partial<FailedT10>>(h.home, prologueT10(h, project) + String.raw`${opts.setup ?? ''}
try:
    sections, entries, unlisted, blobs = H.list_committed(repo, ${JSON.stringify(commit)}, dl, H.listed_sections(False)${opts.extraArgs ?? ''})
except H.Fail as e:
    out({'failure': e.word, 'ctx': e.ctx})
else:
    out({'sections': sections, 'entries': entries, 'unlisted': unlisted,
         'blobs': sorted([k[0], k[1], v[0], v[1], v[2]] for k, v in blobs.items())})
`);

const S_T10 = 'docs/superpowers/specs';
const SECTION_PATHS_T10 = ['docs/superpowers/specs', 'docs/superpowers/plans', 'docs/product-design', 'docs/conventions', 'docs/vision', 'docs/promise'];

vT10.describe('docs listing: parse_ls_tree_long (§2 (f) Committed step 2)', () => {
  let h: HarnessT10;
  vT10.beforeAll(() => { h = makeHarnessT10('ccd-docs-'); });
  vT10.afterAll(() => { h.cleanup(); });

  /** Canned `ls-tree -r -z --long` records, built the way git writes them: size right-aligned in 7 columns. */
  const REC = String.raw`OID = b'ce013625030ba8dba906f756967f9e9ca394464a'
SUB = b'4b1ba40adc15533292cd1689591bd1e8af49a6c2'
def rec(mode, typ, oid, size, path):
    return mode + b' ' + typ + b' ' + oid + b' ' + size.rjust(7) + b'\t' + path + b'\0'
`;

  vT10.it('parses file, exec, symlink and gitlink records, splitting each at its FIRST tab', () => {
    const got = unitJsonT10<unknown[]>(h.home, REC + String.raw`buf = (rec(b'100644', b'blob', OID, b'6', b'docs/superpowers/specs/a.md')
       + rec(b'100755', b'blob', OID, b'12', b'docs/superpowers/specs/run.sh')
       + rec(b'120000', b'blob', OID, b'4', b'docs/superpowers/specs/link.md')
       + rec(b'160000', b'commit', SUB, b'-', b'docs/superpowers/specs/sub')
       + rec(b'100644', b'blob', OID, b'6', b'docs/superpowers/specs/t\tab\nnl.md'))
out([[m, t, o, s, p.decode('utf-8')] for m, t, o, s, p in H.parse_ls_tree_long(buf)])
`);
    const OID = 'ce013625030ba8dba906f756967f9e9ca394464a';
    vT10.expect(got).toEqual([
      ['100644', 'blob', OID, 6, `${S_T10}/a.md`],
      ['100755', 'blob', OID, 12, `${S_T10}/run.sh`],
      ['120000', 'blob', OID, 4, `${S_T10}/link.md`],
      ['160000', 'commit', '4b1ba40adc15533292cd1689591bd1e8af49a6c2', null, `${S_T10}/sub`],
      ['100644', 'blob', OID, 6, `${S_T10}/t\tab\nnl.md`],
    ]);
  });

  vT10.it('reads empty output as no records: an empty listing is not malformed', () => {
    vT10.expect(unitJsonT10<unknown[]>(h.home, String.raw`out(H.parse_ls_tree_long(b''))`)).toEqual([]);
  });

  vT10.it.each([
    ["a '-' size on a blob", String.raw`rec(b'100644', b'blob', OID, b'-', b'docs/a.md')`],
    ['a digit size on a gitlink', String.raw`rec(b'160000', b'commit', SUB, b'0', b'docs/sub')`],
    ['a record with no tab', String.raw`b'100644 blob ' + OID + b'       6 docs/a.md\0'`],
    ['output that does not end on a NUL', String.raw`rec(b'100644', b'blob', OID, b'6', b'docs/a.md')[:-1]`],
    ['a tree record, which -r without -t never writes', String.raw`rec(b'040000', b'tree', OID, b'-', b'docs/d')`],
    ['a type that disagrees with its mode', String.raw`rec(b'100644', b'commit', OID, b'6', b'docs/a.md')`],
    ['a 39-hex object name', String.raw`rec(b'100644', b'blob', OID[:39], b'6', b'docs/a.md')`],
  ])('refuses %s as git-failed {step:ls-tree}, never a guess', (_label, expr) => {
    const got = unitJsonT10<FailedT10 | { parsed: unknown }>(h.home, REC + String.raw`try:
    out({'parsed': [list(r[:4]) for r in H.parse_ls_tree_long(${expr})]})
except H.Fail as e:
    out({'failure': e.word, 'ctx': e.ctx})
`);
    vT10.expect(got).toMatchObject({ failure: 'git-failed', ctx: { step: 'ls-tree' } });
  });

  // Guards the brief's table leaves unreached (controller ruling G8): each goes red when its test is dropped.
  vT10.it.each([
    ['an empty path', String.raw`rec(b'100644', b'blob', OID, b'6', b'')`],
    ['a header of five fields', String.raw`b'100644 blob ' + OID + b'       6 extra\tdocs/a.md\0'`],
    ['a mode outside the four git prints', String.raw`rec(b'100664', b'blob', OID, b'6', b'docs/a.md')`],
  ])('refuses %s as git-failed {step:ls-tree}', (_label, expr) => {
    const got = unitJsonT10<FailedT10 | { parsed: unknown }>(h.home, REC + String.raw`try:
    out({'parsed': [list(r[:4]) for r in H.parse_ls_tree_long(${expr})]})
except H.Fail as e:
    out({'failure': e.word, 'ctx': e.ctx})
`);
    vT10.expect(got).toMatchObject({ failure: 'git-failed', ctx: { step: 'ls-tree' } });
  });

  vT10.it('reads a 64-hex object name (a sha256 repository) as it reads a 40-hex one', () => {
    const got = unitJsonT10<unknown[]>(h.home, REC + String.raw`o64 = b'ab' * 32
out([[m, t, o, s] for m, t, o, s, _p in H.parse_ls_tree_long(rec(b'100644', b'blob', o64, b'6', b'docs/a.md'))])
`);
    vT10.expect(got).toEqual([['100644', 'blob', 'ab'.repeat(32), 6]]);
  });
});

vT10.describe('docs listing: list_committed at a commit (§2 (f) Committed steps 2-3, §2 (h) 7)', () => {
  let h: HarnessT10;
  let demo: string;
  let B: string;
  vT10.beforeAll(() => {
    h = makeHarnessT10('ccd-docs-');
    demo = h.makeRepo('demo');
    B = blobT10(h, demo, 'hello\n');
  });
  vT10.afterAll(() => { h.cleanup(); });

  vT10.it('answers every section in SECTIONS order, each present or absent, and never lists a path outside them', () => {
    const c = commitRowsT10(h, demo, [
      ['100644', B, `${S_T10}/a.md`],
      ['100644', B, 'docs/product-design/m.html'],
      ['100644', B, 'README.md'],
      ['100644', B, 'docs/other.md'],
      ['100644', B, 'docs/superpowers/specs.md'],
      ['100644', B, 'docs/superpowers/specsX/b.md'],
      ['100644', B, 'docs/conventions-old/c.md'],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.sections).toEqual([
      { slug: 'specs', path: 'docs/superpowers/specs', state: 'present', count: 1 },
      { slug: 'plans', path: 'docs/superpowers/plans', state: 'absent', count: 0 },
      { slug: 'product-design', path: 'docs/product-design', state: 'present', count: 1 },
      { slug: 'conventions', path: 'docs/conventions', state: 'absent', count: 0 },
      { slug: 'vision', path: 'docs/vision', state: 'absent', count: 0 },
      { slug: 'promise', path: 'docs/promise', state: 'absent', count: 0 },
    ]);
    vT10.expect(r.entries.map((e) => [e.section, e.path])).toEqual([['specs', 'a.md'], ['product-design', 'm.html']]);
    vT10.expect(r.blobs.map((b) => [b[0], b[1]])).toEqual([['product-design', 'm.html'], ['specs', 'a.md']]);
    vT10.expect(r.unlisted).toEqual({ count: 0, byReason: {} });
  });

  vT10.it('answers a commit with no docs at all as every section absent and no entries: not an error (§2 (h) 7)', () => {
    const r = listT10(h, 'demo', commitRowsT10(h, demo, [['100644', B, 'README.md']]));
    vT10.expect(r.failure).toBeUndefined();
    vT10.expect(r.sections.map((s) => [s.slug, s.state, s.count])).toEqual([
      ['specs', 'absent', 0], ['plans', 'absent', 0], ['product-design', 'absent', 0], ['conventions', 'absent', 0],
      ['vision', 'absent', 0], ['promise', 'absent', 0],
    ]);
    vT10.expect(r.entries).toEqual([]);
    vT10.expect(r.blobs).toEqual([]);
  });

  vT10.it('answers a section under an ancestor that is not a directory as absent: git holds nothing at that path', () => {
    // A symlinked docs/superpowers: git lists neither it nor anything under the two sections it would hold, so
    // specs and plans are absent (docs-show answers absent-path there alike), and the other two are untouched.
    const c = commitRowsT10(h, demo, [
      ['120000', blobT10(h, demo, 'elsewhere'), 'docs/superpowers'],
      ['100644', B, 'docs/product-design/m.html'],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.sections.map((s) => [s.slug, s.state, s.count])).toEqual([
      ['specs', 'absent', 0], ['plans', 'absent', 0], ['product-design', 'present', 1], ['conventions', 'absent', 0],
      ['vision', 'absent', 0], ['promise', 'absent', 0],
    ]);
    vT10.expect(r.entries.map((e) => [e.section, e.path])).toEqual([['product-design', 'm.html']]);
  });

  vT10.it('answers a section committed as a symlink, a gitlink or a file as not-a-directory, listing nothing in it (row 25, tree half)', () => {
    const head = gitT10(h, demo, ['rev-parse', 'HEAD']);
    const c = commitRowsT10(h, demo, [
      ['100644', B, S_T10],
      ['100644', B, 'docs/superpowers/plans/p.md'],
      ['160000', head, 'docs/product-design'],
      ['120000', blobT10(h, demo, 'superpowers/specs'), 'docs/conventions'],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.sections.map((s) => [s.slug, s.state, s.count])).toEqual([
      ['specs', 'not-a-directory', 0], ['plans', 'present', 1],
      ['product-design', 'not-a-directory', 0], ['conventions', 'not-a-directory', 0],
      ['vision', 'absent', 0], ['promise', 'absent', 0],
    ]);
    vT10.expect(r.entries.map((e) => [e.section, e.path])).toEqual([['plans', 'p.md']]);
    vT10.expect(r.blobs.map((b) => [b[0], b[1]])).toEqual([['plans', 'p.md']]);
  });

  vT10.it('carries kind, blob and size on every entry; a submodule names its commit and has size null', () => {
    const head = gitT10(h, demo, ['rev-parse', 'HEAD']);
    const link = blobT10(h, demo, '../x');
    const c = commitRowsT10(h, demo, [
      ['100644', B, `${S_T10}/a.md`],
      ['100755', B, `${S_T10}/run.sh`],
      ['120000', link, `${S_T10}/link.md`],
      ['160000', head, `${S_T10}/sub`],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.entries).toEqual([
      { section: 'specs', path: 'a.md', committed: { kind: 'file', blob: B, size: 6 }, draft: null },
      { section: 'specs', path: 'link.md', committed: { kind: 'symlink', blob: link, size: 4 }, draft: null },
      { section: 'specs', path: 'run.sh', committed: { kind: 'exec', blob: B, size: 6 }, draft: null },
      { section: 'specs', path: 'sub', committed: { kind: 'submodule', blob: head, size: null }, draft: null },
    ]);
    vT10.expect(r.blobs).toEqual([
      ['specs', 'a.md', 'file', B, 6],
      ['specs', 'link.md', 'symlink', link, 4],
      ['specs', 'run.sh', 'exec', B, 6],
      ['specs', 'sub', 'submodule', head, null],
    ]);
  });

  vT10.it('counts a name docs-show could never be asked for under its reason, and never lists it', () => {
    const deep17 = 'a/'.repeat(16) + 'deep.md';
    const deep16 = 'b/'.repeat(15) + 'ok.md';
    const long1034 = ('z'.repeat(250) + '/').repeat(4) + 'e'.repeat(30);
    const c = commitRowsT10(h, demo, [
      ['100644', B, `${S_T10}/a.md`],
      ['100644', B, Buffer.concat([Buffer.from(`${S_T10}/`), Buffer.from([0xff]), Buffer.from('.md')])],
      ['100644', B, `${S_T10}/${String.fromCodePoint(0x202e)}.md`],
      ['100644', B, `${S_T10}/${'x'.repeat(256)}`],
      ['100644', B, `${S_T10}/${long1034}`],
      ['100644', B, `${S_T10}/${deep17}`],
      ['100644', B, `${S_T10}/${'y'.repeat(255)}`],
      ['100644', B, `${S_T10}/${deep16}`],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.unlisted).toEqual({
      count: 5, byReason: { 'invalid-utf8': 1, 'unsafe-char': 1, 'too-long': 2, 'too-deep': 1 },
    });
    // The two boundary names, 255 bytes in one component and 16 components deep, ARE listed: the reasons above
    // are not wider than the grammar docs-show validates --path with.
    vT10.expect(r.entries.map((e) => e.path).sort()).toEqual(['a.md', deep16, 'y'.repeat(255)].sort());
    vT10.expect(r.sections[0]).toEqual({ slug: 'specs', path: S_T10, state: 'present', count: 3 });
    vT10.expect(r.blobs.map((b) => b[1]).sort()).toEqual(['a.md', deep16, 'y'.repeat(255)].sort());
  });

  vT10.it('counts a name that is both too deep and over the path bound as too-long: the reasons keep their order', () => {
    const both = `${'q'.repeat(70)}/`.repeat(16) + 'q'.repeat(70);
    const c = commitRowsT10(h, demo, [['100644', B, `${S_T10}/${both}`]]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.unlisted).toEqual({ count: 1, byReason: { 'too-long': 1 } });
    vT10.expect(r.entries).toEqual([]);
  });

  vT10.it('makes ONE git call, the fixed ls-tree over the section paths, under the read env', () => {
    const g = makeHarnessT10('ccd-docs-');
    try {
      const dir = g.makeRepo('demo');
      const c = commitRowsT10(g, dir, [['100644', blobT10(g, dir, 'x\n'), `${S_T10}/a.md`]]);
      const rec = plantGitRecorderT10(g.home);
      const r = listT10(g, 'demo', c);
      vT10.expect(r.entries.map((e) => e.path)).toEqual(['a.md']);
      const lsTree = rec.calls().filter((k) => k.argv.includes('ls-tree'));
      vT10.expect(lsTree).toHaveLength(1);
      const argv = lsTree[0]!.argv;
      // The caller's commit is the one value in it, after --end-of-options; the pathspecs are this file's own.
      vT10.expect(argv.slice(argv.indexOf('ls-tree'))).toEqual([
        'ls-tree', '-r', '-z', '--long', '--full-tree', '--end-of-options', c, '--', ...SECTION_PATHS_T10,
      ]);
      vT10.expect(lsTree[0]!.env).toMatchObject({
        GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', LC_ALL: 'C',
        GIT_CEILING_DIRECTORIES: fsT10.realpathSync(pathT10.join(g.home, 'projects')),
      });
    } finally { g.cleanup(); }
  });

  vT10.it('lists the committed object after `git replace`, never the replacement (row 15, listing half)', () => {
    const dir = h.makeRepo('replace-demo');
    const original = blobT10(h, dir, 'original\n');
    const swapped = blobT10(h, dir, 'replacement bytes, longer\n');
    const c = commitRowsT10(h, dir, [['100644', original, `${S_T10}/a.md`]]);
    gitT10(h, dir, ['replace', '-f', original, swapped]);
    // CONTROL: plain git follows the replace ref, so ls-tree --long reports the replacement's 26 bytes.
    vT10.expect(gitT10(h, dir, ['ls-tree', '-r', '--long', c, '--', S_T10])).toMatch(/ 26\tdocs\/superpowers\/specs\/a\.md$/);
    const r = listT10(h, 'replace-demo', c);
    vT10.expect(r.entries).toEqual([
      { section: 'specs', path: 'a.md', committed: { kind: 'file', blob: original, size: 9 }, draft: null },
    ]);
    // A replaced COMMIT: plain git lists the replacement's tree; the helper lists C's own.
    const c2 = commitRowsT10(h, dir, [['100644', original, `${S_T10}/a.md`], ['100644', swapped, 'docs/superpowers/plans/swapped.md']]);
    gitT10(h, dir, ['replace', '-f', c, c2]);
    vT10.expect(gitT10(h, dir, ['ls-tree', '-r', '--name-only', c, '--', 'docs/superpowers'])).toContain('swapped.md');
    const again = listT10(h, 'replace-demo', c);
    vT10.expect(again.entries.map((e) => [e.section, e.path])).toEqual([['specs', 'a.md']]);
    vT10.expect(again.sections[1]).toMatchObject({ slug: 'plans', state: 'absent' });
  });

  vT10.it('answers an unknown commit as git-failed {step:ls-tree, rc, stderrHead}', () => {
    const r = listT10(h, 'demo', '1'.repeat(40));
    vT10.expect(r.failure).toBe('git-failed');
    vT10.expect(r.ctx).toMatchObject({ step: 'ls-tree', rc: 128 });
    vT10.expect(String(r.ctx!['stderrHead'])).toMatch(/fatal/);
  });

  vT10.it('answers ls-tree output over its stdout cap as too-many-entries {count, bytes}, never a partial listing', () => {
    const rows: RowT10[] = Array.from({ length: 200 }, (_v, i) => ['100644', B, `${S_T10}/f${i}.md`] as const);
    const r = listT10(h, 'demo', commitRowsT10(h, demo, rows), { extraArgs: ', stdout_cap=1024' });
    vT10.expect(r.failure).toBe('too-many-entries');
    vT10.expect(r.entries).toBeUndefined();
    vT10.expect(r.ctx!['bytes']).toBe(1024);
    // The records read before the cap: a lower bound, so more than none and fewer than the 200 committed.
    vT10.expect(r.ctx!['count']).toBeGreaterThan(0);
    vT10.expect(r.ctx!['count']).toBeLessThan(200);
  });

  vT10.it('answers an ls-tree past its bound as git-timeout {step:ls-tree} (a Sys whose spawn runs out)', () => {
    const c = commitRowsT10(h, demo, [['100644', B, `${S_T10}/a.md`]]);
    const r = listT10(h, 'demo', c, {
      setup: String.raw`class _SlowLsTree(H.Sys):
    def spawn(self, argv, *args, **kw):
        if 'ls-tree' in argv:
            return H.Spawned(rc=-15, out=b'', err=b'', timed_out=True, overflow=False)
        return H.Sys.spawn(self, argv, *args, **kw)
H.SYS = _SlowLsTree()`,
    });
    vT10.expect(r.failure).toBe('git-timeout');
    vT10.expect(r.ctx).toEqual({ step: 'ls-tree' });
    vT10.expect(r.entries).toBeUndefined();
  });
});

vT10.describe('docs listing: the wire guard (§2 (b) final guards, §6.1 Listing bound)', () => {
  let h: HarnessT10;
  let demo: string;
  vT10.beforeAll(() => {
    h = makeHarnessT10('ccd-docs-');
    demo = h.makeRepo('demo');
  });
  vT10.afterAll(() => { h.cleanup(); });

  vT10.it('refuses 5001 committed files in specs as too-many-entries {count:5001}; 5000 passes unchanged (row 30)', () => {
    const B = blobT10(h, demo, 'x\n');
    const many = (n: number): RowT10[] => Array.from({ length: n }, (_v, i) => ['100644', B, `${S_T10}/f${i}.md`] as const);
    const c5001 = commitRowsT10(h, demo, many(5001));
    const c5000 = commitRowsT10(h, demo, many(5000));
    type Res = { listed: number; same: boolean; framed: number; answer: Record<string, unknown> | null };
    const got = unitJsonT10<Record<'c5001' | 'c5000', Res>>(h.home, prologueT10(h, 'demo') + String.raw`res = {}
for name, c in (('c5001', ${JSON.stringify(c5001)}), ('c5000', ${JSON.stringify(c5000)})):
    sections, entries, unlisted, blobs = H.list_committed(repo, c, H.Deadline(12), H.listed_sections(False))
    obj = {'v': 1, 'verb': 'docs-tree', 'ok': True, 'elapsedMs': 0, 'project': 'demo',
           'sections': sections, 'entries': entries, 'unlisted': unlisted}
    line = H.line_of(obj)
    g = H.guard_listing(obj, line)
    res[name] = {'listed': len(entries), 'same': g == line, 'framed': H.framed_len(line),
                 'answer': None if g == line else json.loads(g.decode('utf-8'))}
out(res)
`);
    vT10.expect(got.c5001.listed).toBe(5001);
    vT10.expect(got.c5001.same).toBe(false);
    vT10.expect(got.c5001.answer).toEqual({
      v: 1, verb: 'docs-tree', ok: false, elapsedMs: 0, failure: 'too-many-entries', count: 5001, bytes: got.c5001.framed,
    });
    // The COUNT refused it: the framed line is inside the byte bound.
    vT10.expect(got.c5001.framed).toBeLessThanOrEqual(1048576);
    vT10.expect(got.c5000).toMatchObject({ listed: 5000, same: true, answer: null });
  });

  vT10.it('measures the FRAMED length: quote-heavy paths under 1 MiB raw but over it framed give too-many-entries {bytes} (M6.8)', () => {
    type Res = { raw: number; framed: number; same: boolean; answer: Record<string, unknown> };
    const got = unitJsonT10<Res>(h.home, String.raw`import json
ents = [{'section': 'specs', 'path': 'q%04d/' % i + '"' * 200 + '.md',
         'committed': {'kind': 'file', 'blob': '0' * 40, 'size': 1}, 'draft': None} for i in range(1500)]
obj = {'v': 1, 'verb': 'docs-tree', 'ok': True, 'elapsedMs': 7, 'project': 'demo', 'entries': ents}
line = H.line_of(obj)
g = H.guard_listing(obj, line)
out({'raw': len(line), 'framed': H.framed_len(line), 'same': g == line, 'answer': json.loads(g.decode('utf-8'))})
`);
    // CONTROL: the raw line alone is inside the bound, so a guard that measured it would have admitted this answer.
    vT10.expect(got.raw).toBeLessThan(1048576);
    vT10.expect(got.framed).toBeGreaterThan(1048576);
    vT10.expect(got.same).toBe(false);
    vT10.expect(got.answer).toEqual({
      v: 1, verb: 'docs-tree', ok: false, elapsedMs: 7, failure: 'too-many-entries', count: 1500, bytes: got.framed,
    });
  });

  vT10.it('counts an index answer by its projects: 5001 rows refused, 5000 unchanged', () => {
    type Res = Record<'n5001' | 'n5000', { same: boolean; answer: Record<string, unknown> | null }>;
    const got = unitJsonT10<Res>(h.home, String.raw`import json
res = {}
for n in (5001, 5000):
    obj = {'v': 1, 'verb': 'docs-index', 'ok': True, 'elapsedMs': 0, 'unlisted': 0, 'duplicates': [],
           'projects': [{'project': 'demo', 'state': 'ready', 'github': {'state': 'none'}}] * n}
    line = H.line_of(obj)
    g = H.guard_listing(obj, line)
    res['n%d' % n] = {'same': g == line, 'answer': None if g == line else json.loads(g.decode('utf-8'))}
out(res)
`);
    vT10.expect(got.n5001.answer).toMatchObject({ verb: 'docs-index', ok: false, failure: 'too-many-entries', count: 5001 });
    vT10.expect(got.n5000).toEqual({ same: true, answer: null });
  });

  vT10.it('admits a framed length of exactly 1048576 and refuses one byte more: the bound is inclusive', () => {
    type Res = Record<'at' | 'over', { framed: number; same: boolean }>;
    const got = unitJsonT10<Res>(h.home, String.raw`res = {}
base = {'v': 1, 'verb': 'docs-tree', 'ok': True, 'elapsedMs': 0, 'project': 'demo', 'entries': [], 'pad': ''}
room = H.DOCS_MAX_LISTING_WIRE_BYTES - H.framed_len(H.line_of(base))
for name, extra in (('at', 0), ('over', 1)):
    obj = dict(base, pad='x' * (room + extra))
    line = H.line_of(obj)
    res[name] = {'framed': H.framed_len(line), 'same': H.guard_listing(obj, line) == line}
out(res)
`);
    vT10.expect(got.at).toEqual({ framed: 1048576, same: true });
    vT10.expect(got.over).toEqual({ framed: 1048577, same: false });
  });

  vT10.it('passes a failure answer through untouched: a failure line is never a listing', () => {
    const got = unitJsonT10<{ same: boolean }>(h.home, String.raw`obj = {'v': 1, 'verb': 'docs-tree', 'ok': False, 'elapsedMs': 0, 'failure': 'bad-ref'}
line = H.line_of(obj)
out({'same': H.guard_listing(obj, line) == line})
`);
    vT10.expect(got).toEqual({ same: true });
  });

  vT10.it('is applied by run to docs-tree and docs-index answers', () => {
    type Ans = { ok: boolean; failure: string | null; count: number | null; rows: number };
    const root = pathT10.join(h.home, 'projects');
    const wt = pathT10.join(h.home, 'worktrees');
    const reg = pathT10.join(h.home, '.cc-sessions');
    // Each stand-in verb answers a BODY, as a real verb does: run adds the envelope, then the guard.
    const got = unitJsonT10<Record<string, Ans>>(h.home, String.raw`import json
ROW = {'section': 'specs', 'path': 'a.md', 'committed': {'kind': 'file', 'blob': '0' * 40, 'size': 1}, 'draft': None}
PROJ = {'project': 'demo', 'state': 'ready', 'github': {'state': 'none'}}
def fake(verb, n):
    def answer(ctx, a):
        if verb == 'docs-tree':
            return {'project': 'demo', 'entries': [ROW] * n}
        return {'unlisted': 0, 'duplicates': [], 'projects': [PROJ] * n}
    return answer
def ask(verb, n, rest):
    H.VERBS[verb] = fake(verb, n)
    a = json.loads(H.run([verb, ${JSON.stringify(root)}, ${JSON.stringify(wt)}, ${JSON.stringify(reg)}] + rest).decode('utf-8'))
    return {'ok': a['ok'], 'failure': a.get('failure'), 'count': a.get('count'),
            'rows': len(a.get('entries', a.get('projects', [])))}
out({'tree5001': ask('docs-tree', 5001, ['--project', 'demo']), 'tree5000': ask('docs-tree', 5000, ['--project', 'demo']),
     'index5001': ask('docs-index', 5001, ['--all']), 'index5000': ask('docs-index', 5000, ['--all'])})
`);
    vT10.expect(got['tree5001']).toEqual({ ok: false, failure: 'too-many-entries', count: 5001, rows: 0 });
    vT10.expect(got['index5001']).toEqual({ ok: false, failure: 'too-many-entries', count: 5001, rows: 0 });
    // CONTROL: the same run, at the bound, answers the verb's own line.
    vT10.expect(got['tree5000']).toEqual({ ok: true, failure: null, count: null, rows: 5000 });
    vT10.expect(got['index5000']).toEqual({ ok: true, failure: null, count: null, rows: 5000 });
  });
});

// ── docs W1a Task 13: draft holders and holder trust (spec 2026-10-01 §2 (d)) ──
// Rows 31, 32, 33 and the tree half of 55, and R15. Helper units over fixture worktrees in the file's
// own per-test harness `h`; what a fixture HOME cannot create (another uid, a dev/ino swap, dubious
// ownership) is a `Sys` subclass swapped in as `H.SYS`, never an env or argv hook. This block is
// APPENDED below the file's own imports: it uses their `describe`/`it`/`expect`, `h`, `unitJson` and
// `plantGitRecorder`, and imports what else it needs under a `t13` alias no earlier block binds.
import * as t13fs from 'node:fs';
import * as t13path from 'node:path';

type T13Facts = Record<string, unknown>;

/** A python body written indented in this file, moved to column 0 and newline-terminated. */
const t13py = (s: string): string => {
  const lines = s.split('\n');
  while (lines.length > 0 && lines[0]!.trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === '') lines.pop();
  const pad = Math.min(...lines.filter((l) => l.trim() !== '').map((l) => l.length - l.trimStart().length));
  return `${lines.map((l) => l.slice(pad)).join('\n')}\n`;
};
const t13projects = (): string => t13path.join(h.home, 'projects');
const t13worktrees = (): string => t13path.join(h.home, 'worktrees');
const t13real = (p: string): string => t13fs.realpathSync(p);
/** What git records for a path whose own directory may be gone: the real path of its parent, plus its name. */
const t13recorded = (p: string): string => t13path.join(t13real(t13path.dirname(p)), t13path.basename(p));

/** The helper's context over this fixture HOME's roots, a 12 s deadline, and `os`/`stat`/`time`. */
const t13ctx = (): string => t13py(`
  import os, stat, time
  WT = ${JSON.stringify(t13worktrees())}
  CTX = H.Ctx(verb='docs-tree', root=${JSON.stringify(t13projects())}, worktrees=WT,
              reg=${JSON.stringify(t13path.join(h.home, '.cc-sessions'))}, t0=H.SYS.monotonic())
  DL = H.Deadline(12)
`);
/** ...plus `demo` discovered as REPO, and `holders_of(bd)`, which closes any Trusted fd it is handed. */
const t13repo = (): string => t13ctx() + t13py(`
  REPO = H.discover(CTX, 'demo', DL)
  def holders_of(bd, **kw):
      e = H.enumerate_drafts_holder(CTX, REPO, bd, DL, **kw)
      if e.trusted is not None:
          os.close(e.trusted.fd)
      return e
`);
/** The DraftsFacts `enumerate_drafts_holder` gives for `bd` in `demo`, after `pre` (a `Sys` swap). */
const t13facts = (bd: string, pre = ''): T13Facts =>
  unitJson<T13Facts>(h.home, `${t13repo()}${t13py(pre)}out(holders_of(${JSON.stringify(bd)}).facts)\n`);

/** `demo` with a second branch `ws/a` at the same commit; returns M. */
const t13demo = (): string => {
  const m = h.makeRepo('demo');
  h.git(m, 'branch', 'ws/a');
  return m;
};
/** `demo` with `ws/a` held by one linked worktree under the worktrees root; returns W. */
const t13heldA = (): string => {
  const m = t13demo();
  const w = t13path.join(t13worktrees(), 'demo', 'a');
  h.git(m, 'worktree', 'add', w, 'ws/a');
  return w;
};
/** A `Sys` subclass whose fstat answers with one stat field moved by +1 (1 = st_ino, 2 = st_dev, 4 = st_uid). */
const t13fstatShift = (index: number): string => `
  class Shifted(H.Sys):
      def fstat(self, fd):
          f = list(super().fstat(fd)[:10])
          f[${index}] = f[${index}] + 1
          return os.stat_result(f)
  H.SYS = Shifted()
`;

describe('docs draft holders and holder trust (docs W1a Task 13)', () => {
  describe('parse_worktrees and find_holders, on canned records', () => {
    it('parse_worktrees reads each NUL record into path_bytes, head, branch, detached, prunable and bare', () => {
      const r = unitJson<T13Facts[]>(h.home, t13ctx() + t13py(String.raw`
        Z = b'\x00'
        A = b'a' * 40
        buf = (b'worktree /x/main' + Z + b'HEAD ' + A + Z + b'branch refs/heads/main' + Z + Z +
               b'worktree /x/det' + Z + b'HEAD ' + A + Z + b'detached' + Z + Z +
               b'worktree /x/gone wt' + Z + b'HEAD ' + A + Z + b'branch refs/heads/ws/a' + Z +
               b'prunable gitdir file points to non-existent location' + Z + Z +
               b'worktree /x/locked' + Z + b'HEAD ' + A + Z + b'branch refs/heads/ws/b' + Z + b'locked my reason' + Z + Z +
               b'worktree /x/unborn' + Z + b'HEAD ' + b'0' * 40 + Z + b'branch refs/heads/orph' + Z + Z +
               b'worktree /x/bare.git' + Z + b'bare' + Z + Z)
        recs = H.parse_worktrees(buf)
        for rec in recs:
            rec['path_bytes'] = rec['path_bytes'].decode()
        out(recs)
      `));
      const base = { head: 'a'.repeat(40), branch: null, detached: false, prunable: false, bare: false };
      expect(r).toEqual([
        { ...base, path_bytes: '/x/main', branch: 'refs/heads/main' },
        { ...base, path_bytes: '/x/det', detached: true },
        { ...base, path_bytes: '/x/gone wt', branch: 'refs/heads/ws/a', prunable: true },
        { ...base, path_bytes: '/x/locked', branch: 'refs/heads/ws/b' },
        { ...base, path_bytes: '/x/unborn', head: '0'.repeat(40), branch: 'refs/heads/orph' },
        { ...base, path_bytes: '/x/bare.git', head: null, bare: true },
      ]);
    });

    it('parse_worktrees refuses a list it cannot read whole, so a cut list never reads as fewer holders', () => {
      const r = unitJson<T13Facts>(h.home, t13ctx() + t13py(String.raw`
        Z = b'\x00'
        A = b'a' * 40
        def verdict(b):
            try:
                H.parse_worktrees(b)
                return 'parsed'
            except ValueError:
                return 'ValueError'
        out({
            'no-worktree-line': verdict(b'HEAD ' + A + Z + Z),
            'two-worktree-lines': verdict(b'worktree /a' + Z + b'worktree /b' + Z + b'HEAD ' + A + Z + Z),
            'no-head': verdict(b'worktree /a' + Z + b'branch refs/heads/x' + Z + Z),
            'bad-head': verdict(b'worktree /a' + Z + b'HEAD xyz' + Z + Z),
            'empty-path': verdict(b'worktree ' + Z + b'HEAD ' + A + Z + Z),
            'unterminated': verdict(b'worktree /a' + Z + b'HEAD ' + A + Z),
            'no-final-nul': verdict(b'worktree /a' + Z + b'HEAD ' + A),
            'well-formed': verdict(b'worktree /a' + Z + b'HEAD ' + A + Z + Z),
            'empty': H.parse_worktrees(b''),
        })
      `));
      expect(r).toEqual({
        'no-worktree-line': 'ValueError', 'two-worktree-lines': 'ValueError', 'no-head': 'ValueError',
        'bad-head': 'ValueError', 'empty-path': 'ValueError', unterminated: 'ValueError', 'no-final-nul': 'ValueError',
        'well-formed': 'parsed', empty: [],
      });
    });

    it('find_holders takes exactly refs/heads/<Bd> and skips prunable, unsafe-path and missing-dir records (row 31)', () => {
      const r = unitJson<T13Facts>(h.home, t13ctx() + t13py(String.raw`
        Z = b'\x00'
        A = b'a' * 40
        HOME_B = os.fsencode(${JSON.stringify(h.home)})
        def rec(path, *attrs):
            return b'worktree ' + path + Z + b'HEAD ' + A + Z + b''.join(a + Z for a in attrs) + Z
        buf = (rec(b'/x/main', b'branch refs/heads/main') +
               rec(b'/x/\xff-wt', b'branch refs/heads/ws/a') +
               rec(b'rel/wt', b'branch refs/heads/ws/a') +
               rec(b'/x/gone', b'branch refs/heads/ws/a', b'prunable gitdir file points to non-existent location') +
               rec(HOME_B, b'branch refs/heads/ws/a') +
               rec(b'/nowhere/at/all', b'branch refs/heads/ws/a') +
               rec(b'/x/twin', b'branch refs/heads/ws/ab') +
               rec(b'/x/det', b'detached') +
               rec(b'/x/other-gone', b'branch refs/heads/ws/b', b'prunable gitdir file points to non-existent location'))
        holders, skipped, main = H.find_holders(CTX, H.parse_worktrees(buf), 'ws/a')
        out({'holders': [x['path'] for x in holders], 'skipped': skipped, 'main': main['path_bytes'].decode(),
             'none': H.find_holders(CTX, [], 'ws/a')})
      `));
      expect(r).toEqual({
        holders: [h.home],
        skipped: [
          { path: '/x/\\xff-wt', why: 'unsafe-path' },
          { path: 'rel/wt', why: 'unsafe-path' },
          { path: '/x/gone', why: 'prunable' },
          { path: '/nowhere/at/all', why: 'missing-dir' },
        ],
        main: '/x/main',
        none: [[], [], null],
      });
    });
  });

  describe('row 31: holder rules, on fixture worktrees', () => {
    it('a holder whose directory was removed is skipped as prunable, and the branch has no holder', () => {
      const w = t13heldA();
      t13fs.rmSync(w, { recursive: true, force: true });
      expect(t13facts('ws/a')).toEqual({ state: 'none', branch: 'ws/a', skipped: [{ path: t13recorded(w), why: 'prunable' }] });
    });

    it('a locked holder whose directory moved away is skipped as missing-dir (git does not call it prunable)', () => {
      const w = t13heldA();
      const m = t13path.join(t13projects(), 'demo');
      h.git(m, 'worktree', 'lock', w);
      t13fs.renameSync(w, t13path.join(h.home, 'moved-away'));
      // CONTROL: git's own record says locked, not prunable, so only the directory probe can skip it.
      const list = h.git(m, 'worktree', 'list', '--porcelain');
      expect(list).toContain('locked');
      expect(list).not.toContain('prunable');
      expect(t13facts('ws/a')).toEqual({ state: 'none', branch: 'ws/a', skipped: [{ path: t13recorded(w), why: 'missing-dir' }] });
    });

    // APFS refuses a filename that is not UTF-8 (EILSEQ), so this fixture cannot exist on macOS. The canned
    // find_holders case above pins the same rule on every platform; this one proves it on a real record.
    it.skipIf(process.platform === 'darwin')('a holder whose path is not strict UTF-8 is skipped as unsafe-path, shown backslash-escaped', () => {
      const m = t13demo();
      const scratch = t13path.join(h.home, 'scratch');
      t13fs.mkdirSync(scratch);
      // A JS string cannot carry the byte 0xff in an argv, so python adds the worktree, with the host's real git.
      const r = unitJson<T13Facts>(h.home, t13repo() + t13py(String.raw`
        import subprocess
        W = os.fsencode(${JSON.stringify(scratch)}) + b'/\xff-wt'
        added = subprocess.run([b'git', b'-C', os.fsencode(${JSON.stringify(m)}), b'worktree', b'add', b'-q', W, b'ws/a'],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode
        out({'added': added, 'isdir': os.path.isdir(W), 'facts': holders_of('ws/a').facts})
      `));
      expect(r).toEqual({
        added: 0, isdir: true,
        facts: { state: 'none', branch: 'ws/a', skipped: [{ path: `${t13real(scratch)}/\\xff-wt`, why: 'unsafe-path' }] },
      });
    });

    it('a detached worktree at the branch tip is never a holder', () => {
      const m = t13demo();
      const w = t13path.join(t13worktrees(), 'demo', 'det');
      h.git(m, 'worktree', 'add', '--detach', w, 'ws/a');
      // CONTROL: it sits exactly at the tip; only its detached HEAD keeps it out.
      expect(h.git(w, 'rev-parse', 'HEAD')).toBe(h.git(m, 'rev-parse', 'refs/heads/ws/a'));
      expect(t13facts('ws/a')).toEqual({ state: 'none', branch: 'ws/a', skipped: [] });
    });

    it('two holders via `worktree add --force` are ambiguous with both candidates, and neither is picked', () => {
      const w1 = t13heldA();
      const w2 = t13path.join(h.home, 'scratch', 'b');
      h.git(t13path.join(t13projects(), 'demo'), 'worktree', 'add', '--force', w2, 'ws/a');
      const r = unitJson<T13Facts>(h.home, t13repo() + t13py(`
        e = holders_of('ws/a')
        out({'facts': e.facts, 'trusted': e.trusted is not None})
      `));
      const facts = r['facts'] as { state: string; branch: string; candidates: string[] };
      expect({ ...facts, candidates: [...facts.candidates].sort() }).toEqual({
        state: 'ambiguous', branch: 'ws/a', candidates: [t13real(w1), t13real(w2)].sort(),
      });
      expect(r['trusted']).toBe(false);
    });

    it('holders are found wherever git records them, and only their class says where: main, workspace, other', () => {
      const m = t13demo();
      const agent = t13path.join(m, '.claude', 'worktrees', 'agent-x');
      const scratch = t13path.join(h.home, 'scratch', 'c');
      const ws = t13path.join(t13worktrees(), 'demo', 'quiet-mesa');
      h.git(m, 'worktree', 'add', '-b', 'ws/b', agent);
      h.git(m, 'worktree', 'add', '-b', 'ws/c', scratch);
      h.git(m, 'worktree', 'add', '-b', 'ws/quiet-mesa', ws);
      const head = h.git(m, 'rev-parse', 'HEAD');
      const r = unitJson<T13Facts>(h.home, t13repo() + t13py(`
        got = dict((bd, holders_of(bd).facts) for bd in ('main', 'ws/b', 'ws/c', 'ws/quiet-mesa'))
        got['root-itself'] = H.holder_class(CTX, REPO, WT)
        got['prefix-twin'] = H.holder_class(CTX, REPO, WT + '-old/demo/x')
        out(got)
      `));
      const holder = (branch: string, p: string, cls: string): T13Facts => ({
        state: 'holder', branch, worktree: { path: t13real(p), head, class: cls },
      });
      expect(r).toEqual({
        main: holder('main', m, 'main'),
        'ws/b': holder('ws/b', agent, 'other'),
        'ws/c': holder('ws/c', scratch, 'other'),
        'ws/quiet-mesa': holder('ws/quiet-mesa', ws, 'workspace'),
        'root-itself': 'other',
        'prefix-twin': 'other',
      });
    });
  });

  describe('rows 32 and 55: holder trust, every check in order', () => {
    it('one holder that passes every check is Trusted: its record HEAD, an O_DIRECTORY fd at stat(W), and W\'s own ceiling', () => {
      const w = t13heldA();
      const rec = plantGitRecorder(h.home);
      const r = unitJson<T13Facts>(h.home, t13repo() + t13py(`
        W = ${JSON.stringify(t13real(w))}
        records, detail = H.worktree_records(REPO, DL)
        holders, skipped, main = H.find_holders(CTX, records, 'ws/a')
        t = H.trust_holder(REPO, holders[0], DL)
        st = os.stat(W)
        fd_is_dir = stat.S_ISDIR(os.fstat(t.fd).st_mode)
        os.close(t.fd)
        out({'detail': detail, 'holders': len(holders), 'skipped': skipped, 'trusted': isinstance(t, H.Trusted),
             'path': t.path, 'head': t.head, 'sameAsStat': [t.dev, t.ino] == [st.st_dev, st.st_ino],
             'fdIsDir': fd_is_dir, 'main': main['path_bytes'].decode()})
      `));
      expect(r).toEqual({
        detail: null, holders: 1, skipped: [], trusted: true, path: t13real(w),
        head: h.git(w, 'rev-parse', 'HEAD'), sameAsStat: true, fdIsDir: true,
        main: t13real(t13path.join(t13projects(), 'demo')),
      });
      // The list runs in M under M's ceiling; the trust rev-parse runs in W with the ceiling at W's parent.
      const list = rec.calls().filter((c) => c.argv.join(' ').includes('worktree list --porcelain -z'));
      expect(list).toHaveLength(1);
      expect(list[0]!.env['GIT_CEILING_DIRECTORIES']).toBe(t13real(t13projects()));
      const trust = rec.calls().filter((c) => c.argv.join(' ').includes(`-C ${t13real(w)} rev-parse`));
      expect(trust.map((c) => c.argv.slice(c.argv.indexOf('rev-parse')))).toEqual([
        ['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'],
      ]);
      expect(trust[0]!.env['GIT_CEILING_DIRECTORIES']).toBe(t13real(t13path.dirname(w)));
    });

    it('a stray `git init` where a holder was is untrusted {why:common-dir} (row 32)', () => {
      const w = t13heldA();
      t13fs.rmSync(w, { recursive: true, force: true });
      h.git(h.home, 'init', '-q', w);
      // CONTROL: git still records W as a live holder of ws/a, and W now answers for a repository of its own.
      expect(h.git(t13path.join(t13projects(), 'demo'), 'worktree', 'list', '--porcelain')).not.toContain('prunable');
      expect(h.git(w, 'rev-parse', '--path-format=absolute', '--git-common-dir')).toBe(t13path.join(t13real(w), '.git'));
      expect(t13facts('ws/a')).toEqual({ state: 'untrusted', branch: 'ws/a', worktree: t13real(w), why: 'common-dir' });
    });

    it('a per-worktree core.worktree pointing W elsewhere is untrusted {why:toplevel-mismatch} (row 55, MM9)', () => {
      const w = t13heldA();
      const other = t13path.join(h.home, 'elsewhere');
      t13fs.mkdirSync(other);
      t13fs.writeFileSync(t13path.join(other, 'README.md'), 'SENTINEL-OTHER-DIR\n');
      h.git(w, 'config', 'extensions.worktreeConfig', 'true');
      h.git(w, 'config', '--worktree', 'core.worktree', other);
      // CONTROL: a plain status in W reads the OTHER directory. W's own README is untouched, so the
      // modification git reports is the other directory's bytes.
      expect(t13fs.readFileSync(t13path.join(w, 'README.md'), 'utf8')).toBe('hi\n');
      expect(h.git(w, 'status', '--porcelain')).toContain('README.md');
      expect(h.git(w, 'rev-parse', '--show-toplevel')).toBe(t13real(other));
      const facts = t13facts('ws/a');
      expect(facts).toEqual({ state: 'untrusted', branch: 'ws/a', worktree: t13real(w), why: 'toplevel-mismatch' });
      expect(JSON.stringify(facts)).not.toContain('SENTINEL-OTHER-DIR');
    });

    it('`detected dubious ownership` on the trust rev-parse is untrusted {why:dubious-ownership} (row 32, R15: canned)', () => {
      const w = t13heldA();
      const r = unitJson<T13Facts>(h.home, t13repo() + t13py(`
        W = ${JSON.stringify(t13real(w))}
        plain = holders_of('ws/a').facts['state']
        class Dubious(H.Sys):
            def spawn(self, argv, *args, **kw):
                if 'rev-parse' in argv and '--show-toplevel' in argv and W in argv:
                    err = b"fatal: detected dubious ownership in repository at '" + os.fsencode(W) + b"'\\n"
                    return H.Spawned(rc=128, out=b'', err=err, timed_out=False, overflow=False)
                return super().spawn(argv, *args, **kw)
        H.SYS = Dubious()
        out({'plain': plain, 'canned': holders_of('ws/a').facts})
      `));
      expect(r).toEqual({
        plain: 'holder',
        canned: { state: 'untrusted', branch: 'ws/a', worktree: t13real(w), why: 'dubious-ownership' },
      });
    });

    it('an fstat whose st_uid is not geteuid() is untrusted {why:foreign-owner} (row 55, R15: injected)', () => {
      const w = t13heldA();
      expect(t13facts('ws/a')['state']).toBe('holder');
      expect(t13facts('ws/a', t13fstatShift(4)))
        .toEqual({ state: 'untrusted', branch: 'ws/a', worktree: t13real(w), why: 'foreign-owner' });
    });

    it('an fd whose st_dev or st_ino is not stat(W)\'s is untrusted {why:identity-changed} (row 55, R15: injected)', () => {
      const w = t13heldA();
      const changed = { state: 'untrusted', branch: 'ws/a', worktree: t13real(w), why: 'identity-changed' };
      expect(t13facts('ws/a')['state']).toBe('holder');
      expect(t13facts('ws/a', t13fstatShift(1))).toEqual(changed);
      expect(t13facts('ws/a', t13fstatShift(2))).toEqual(changed);
    });

    it('a trust rev-parse that fails without the dubious-ownership answer measured nothing: unreadable, never a verdict', () => {
      const w = t13heldA();
      t13fs.writeFileSync(t13path.join(w, '.git'), 'not a gitfile\n');
      // CONTROL: git still lists W as a live holder; only W's own rev-parse refuses.
      expect(h.git(t13path.join(t13projects(), 'demo'), 'worktree', 'list', '--porcelain')).not.toContain('prunable');
      const facts = t13facts('ws/a');
      expect(facts).toMatchObject({ state: 'unreadable', branch: 'ws/a', worktree: t13real(w), step: 'worktree-list' });
      expect(String(facts['detail'])).toMatch(/^rev-parse rc 128: /);
    });

    it('trust_verdict is pure and checks in order: common-dir, toplevel-mismatch, dubious-ownership, foreign-owner, identity-changed (R15)', () => {
      const r = unitJson<T13Facts>(h.home, t13ctx() + t13py(`
        base = {'common_dir': '/r/.git', 'project_common_dir': '/r/.git', 'toplevel': '/w', 'realpath': '/w',
                'dubious': False, 'uid': 1000, 'euid': 1000, 'stat_id': [1, 2], 'fd_id': [1, 2]}
        def v(**kw):
            d = dict(base)
            d.update(kw)
            return H.trust_verdict(d)
        out({
            'clean': v(),
            'common-dir': v(common_dir='/elsewhere/.git'),
            'toplevel-mismatch': v(toplevel='/other'),
            'dubious-ownership': v(common_dir=None, toplevel=None, dubious=True, uid=None, fd_id=None),
            'foreign-owner': v(uid=1001),
            'identity-ino': v(fd_id=[1, 3]),
            'identity-dev': v(fd_id=[9, 2]),
            'no-fd': v(fd_id=None),
            'common-dir-before-toplevel': v(common_dir='/x/.git', toplevel='/other'),
            'toplevel-before-dubious': v(toplevel='/other', dubious=True),
            'dubious-before-owner': v(common_dir=None, toplevel=None, dubious=True, uid=1001),
            'owner-before-identity': v(uid=1001, fd_id=[1, 3]),
            'unmeasured-common-dir': v(common_dir=None),
            'unmeasured-toplevel': v(toplevel=None),
        })
      `));
      expect(r).toEqual({
        clean: null,
        'common-dir': 'common-dir',
        'toplevel-mismatch': 'toplevel-mismatch',
        'dubious-ownership': 'dubious-ownership',
        'foreign-owner': 'foreign-owner',
        'identity-ino': 'identity-changed',
        'identity-dev': 'identity-changed',
        'no-fd': 'identity-changed',
        'common-dir-before-toplevel': 'common-dir',
        'toplevel-before-dubious': 'toplevel-mismatch',
        'dubious-before-owner': 'dubious-ownership',
        'owner-before-identity': 'foreign-owner',
        'unmeasured-common-dir': 'common-dir',
        'unmeasured-toplevel': 'toplevel-mismatch',
      });
    });
  });

  describe('row 33: an enumeration that failed is never "none"', () => {
    it('a `worktree list` that fails is unreadable {step:worktree-list}, from exactly one list call', () => {
      t13heldA();
      const rec = plantGitRecorder(h.home, { failWhen: ['worktree list'] });
      const r = unitJson<{ facts: T13Facts; main: unknown }>(h.home, t13repo() + t13py(`
        e = holders_of('ws/a')
        out({'facts': e.facts, 'main': e.main})
      `));
      expect(r.facts).toEqual({
        state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list',
        detail: 'worktree list rc 128: git recorder: planted failure',
      });
      expect(r.main).toBeNull();
      expect(rec.calls().filter((c) => c.argv.join(' ').includes('worktree list'))).toHaveLength(1);
    });

    it('a sleeping `worktree list` under a lowered call_s is unreadable {detail:timeout} within the bound', () => {
      t13heldA();
      plantGitRecorder(h.home, { sleepWhen: ['worktree list'], sleepS: 5 });
      const r = unitJson<{ facts: T13Facts; elapsed: number }>(h.home, t13repo() + t13py(`
        t0 = time.monotonic()
        e = holders_of('ws/a', call_s=1)
        out({'facts': e.facts, 'elapsed': time.monotonic() - t0})
      `));
      expect(r.facts).toEqual({ state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list', detail: 'timeout' });
      expect(r.elapsed).toBeLessThan(4);
    });
  });
});

// ── docs W1a Task 13, ruling G8: the failure arms the block above leaves to the type checker ──
// Each case swaps `H.SYS` for a `Sys` subclass that answers one outcome the fixture HOME cannot make
// (an overflowing or cut `worktree list`, a timed-out or malformed trust rev-parse, an OSError on W,
// a raising fstat) and pins the word or the closed fd that outcome must produce.
const t13holder = (): string => t13py(`
  import errno
  records, detail = H.worktree_records(REPO, DL)
  holders, skipped, main = H.find_holders(CTX, records, 'ws/a')
  REC = holders[0]
  W = REC['path']
  class Canned(H.Sys):
      match = ()
      result = None
      def spawn(self, argv, *args, **kw):
          if all(m in argv for m in self.match):
              return self.result
          return super().spawn(argv, *args, **kw)
  def canned(match, **kw):
      c = Canned()
      c.match = match
      c.result = H.Spawned(**dict({'rc': 0, 'out': b'', 'err': b'', 'timed_out': False, 'overflow': False}, **kw))
      return c
  opened = []
  closed = []
  class Track(H.Sys):
      def open(self, path, flags, dir_fd=None):
          fd = super().open(path, flags, dir_fd)
          if path == W:
              opened.append(fd)
          return fd
      def close(self, fd):
          closed.append(fd)
          return super().close(fd)
  def leaked():
      return [fd for fd in opened if fd not in closed]
`);
const t13trustUnit = (body: string): unknown =>
  unitJson<unknown>(h.home, t13repo() + t13holder() + t13py(body));

describe('docs draft holders and holder trust: failure arms (docs W1a Task 13, G8)', () => {
  const listOutcome = (spawned: string): unknown => t13trustUnit(`
    control = H.worktree_records(REPO, DL)[1]
    H.SYS = canned(('worktree', 'list'), ${spawned})
    e = H.enumerate_drafts_holder(CTX, REPO, 'ws/a', DL)
    out({'control': control, 'got': H.worktree_records(REPO, DL), 'facts': e.facts})
  `);
  const unreadable = (detail: string): T13Facts => ({
    state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list', detail,
  });

  it('a `worktree list` that overflowed the stdout cap is unreadable {detail:overflow}, never none', () => {
    t13heldA();
    expect(listOutcome('overflow=True')).toEqual({ control: null, got: [null, 'overflow'], facts: unreadable('overflow') });
  });

  it('a `worktree list` cut before its last NUL is unreadable {detail:malformed}, never fewer holders', () => {
    t13heldA();
    expect(listOutcome("out=b'worktree /x' + b'\\x00' + b'HEAD ' + b'a' * 40 + b'\\x00'"))
      .toEqual({ control: null, got: [null, 'malformed'], facts: unreadable('malformed') });
  });

  it('an empty `worktree list` is unreadable {detail:malformed}: git always prints the main checkout', () => {
    t13heldA();
    expect(listOutcome("out=b''")).toEqual({ control: null, got: [null, 'malformed'], facts: unreadable('malformed') });
  });

  it('a trust rev-parse that timed out is unreadable {detail:timeout}, never a verdict', () => {
    t13heldA();
    expect(t13trustUnit(`
      H.SYS = canned(('rev-parse', '--show-toplevel'), rc=None, timed_out=True)
      out(H.trust_holder(REPO, REC, DL))
    `)).toEqual(['unreadable', 'worktree-list', 'timeout']);
  });

  it('a trust rev-parse that overflowed is unreadable {detail:overflow}, never a verdict', () => {
    t13heldA();
    expect(t13trustUnit(`
      H.SYS = canned(('rev-parse', '--show-toplevel'), overflow=True)
      out(H.trust_holder(REPO, REC, DL))
    `)).toEqual(['unreadable', 'worktree-list', 'overflow']);
  });

  it('a stat(W) that fails is unreadable {detail:"stat: ..."}', () => {
    t13heldA();
    expect(t13trustUnit(`
      class NoStat(H.Sys):
          def stat(self, p):
              if p == W:
                  raise OSError(errno.EACCES, 'denied')
              return super().stat(p)
      H.SYS = NoStat()
      out(H.trust_holder(REPO, REC, DL))
    `)).toEqual(['unreadable', 'worktree-list', 'stat: denied']);
  });

  it('an open(W) that fails is unreadable {detail:"open: ..."}', () => {
    t13heldA();
    expect(t13trustUnit(`
      class NoOpen(H.Sys):
          def open(self, path, flags, dir_fd=None):
              if path == W:
                  raise OSError(errno.EACCES, 'denied')
              return super().open(path, flags, dir_fd)
      H.SYS = NoOpen()
      out(H.trust_holder(REPO, REC, DL))
    `)).toEqual(['unreadable', 'worktree-list', 'open: denied']);
  });

  it('a trust rev-parse answer that is not exactly two paths fails closed as untrusted {common-dir}', () => {
    t13heldA();
    expect(t13trustUnit(`
      two = os.fsencode(REPO.common_dir) + b'\\n' + os.fsencode(W) + b'\\n'
      def verdict(raw):
          H.SYS = canned(('rev-parse', '--show-toplevel'), out=raw)
          got = H.trust_holder(REPO, REC, DL)
          if isinstance(got, H.Trusted):
              os.close(got.fd)
              return 'trusted'
          return got
      out({'exactly-two': verdict(two), 'one': verdict(b'/only-one-line\\n'), 'three': verdict(two + b'/extra-line\\n')})
    `)).toEqual({ 'exactly-two': 'trusted', one: ['untrusted', 'common-dir'], three: ['untrusted', 'common-dir'] });
  });

  it('an untrusted verdict closes the fd it opened; the Trusted control keeps its fd open for the caller', () => {
    t13heldA();
    expect(t13trustUnit(`
      class Foreign(Track):
          def fstat(self, fd):
              f = list(super().fstat(fd)[:10])
              f[4] = f[4] + 1
              return os.stat_result(f)
      H.SYS = Track()
      t = H.trust_holder(REPO, REC, DL)
      control = [isinstance(t, H.Trusted), len(opened), len(leaked())]
      os.close(t.fd)
      del opened[:]
      H.SYS = Foreign()
      got = H.trust_holder(REPO, REC, DL)
      out({'control': control, 'got': got, 'opened': len(opened), 'leaked': leaked()})
    `)).toEqual({ control: [true, 1, 1], got: ['untrusted', 'foreign-owner'], opened: 1, leaked: [] });
  });

  it('an fstat that raises closes the fd it opened before the error propagates', () => {
    t13heldA();
    expect(t13trustUnit(`
      class Boom(Track):
          def fstat(self, fd):
              raise RuntimeError('boom')
      H.SYS = Boom()
      try:
          H.trust_holder(REPO, REC, DL)
          raised = False
      except RuntimeError:
          raised = True
      out({'raised': raised, 'opened': len(opened), 'leaked': leaked()})
    `)).toEqual({ raised: true, opened: 1, leaked: [] });
  });

  it('a dubious-ownership answer opens no fd on W: the holder is never entered', () => {
    t13heldA();
    expect(t13trustUnit(`
      err = b"fatal: detected dubious ownership in repository at '" + os.fsencode(W) + b"'\\n"
      class DubiousTrack(Track):
          def spawn(self, argv, *args, **kw):
              if 'rev-parse' in argv and '--show-toplevel' in argv and W in argv:
                  return H.Spawned(rc=128, out=b'', err=err, timed_out=False, overflow=False)
              return super().spawn(argv, *args, **kw)
      H.SYS = DubiousTrack()
      got = H.trust_holder(REPO, REC, DL)
      out({'got': got, 'opened': len(opened)})
    `)).toEqual({ got: ['untrusted', 'dubious-ownership'], opened: 0 });
  });

  it('parse_worktrees refuses a list cut before any NUL and a record that does not open with its worktree line', () => {
    // Each refused input is paired with the same bytes completed (the control), so only the guard tells them apart:
    // the cut list parses as ONE record without the NUL guard (the cut second record is silently dropped), and the
    // mis-spelled line parses as a record without the worktree-line guard.
    const r = unitJson<unknown>(h.home, t13ctx() + t13py(String.raw`
      Z = b'\x00'
      A = b'a' * 40
      def count(buf):
          try:
              return len(H.parse_worktrees(buf))
          except ValueError:
              return 'ValueError'
      first = b'worktree /a' + Z + b'HEAD ' + A + Z + Z
      out({
          'cut-before-nul': count(first + b'worktree /b'),
          'cut-control': count(first + b'worktree /b' + Z + b'HEAD ' + A + Z + Z),
          'no-worktree-line': count(b'xxxxxxxxx/b' + Z + b'HEAD ' + A + Z + b'branch refs/heads/ws/a' + Z + Z),
          'line-control': count(b'worktree /b' + Z + b'HEAD ' + A + Z + b'branch refs/heads/ws/a' + Z + Z),
      })
    `));
    expect(r).toEqual({
      'cut-before-nul': 'ValueError', 'cut-control': 2, 'no-worktree-line': 'ValueError', 'line-control': 1,
    });
  });

  it('the list runs under the 8 s list class and the holder trust rev-parse under the 5 s ref class', () => {
    t13heldA();
    // A `Sys` that records (subcommand, timeout_s) for each spawn and then runs it for real. The deadline is 12 s,
    // so dl.bound clips neither value. The subcommand is the word after `-C <path>`.
    const got = t13trustUnit(`
      REC = []
      class Records(H.Sys):
          def spawn(self, argv, env, cwd, timeout_s, *a, **k):
              REC.append([argv[argv.index('-C') + 2], timeout_s])
              return H.Sys.spawn(self, argv, env, cwd, timeout_s, *a, **k)
      H.SYS = Records()
      e = H.enumerate_drafts_holder(CTX, REPO, 'ws/a', DL)
      if e.trusted is not None:
          os.close(e.trusted.fd)
      out({'state': e.facts.get('state'), 'worktree': [t for s, t in REC if s == 'worktree'],
           'rev-parse': [t for s, t in REC if s == 'rev-parse']})
    `);
    expect(got).toEqual({ state: 'holder', worktree: [8], 'rev-parse': [5] });
  });
});

// ── Task 14: the draft snapshot (spec 2026-10-01 §2 (d) Snapshot, Classification, Lie-mode hashing, Draft facts,
// Race guards; the walk of §2 (f); rows 12, 13, 14, 27, 28, 34, 35, 36, 39, 40, 56 and 64, tree halves) ─────────
// Units on fixture holders: each case builds `demo` in the file's own per-test harness `h` (the top-level
// beforeEach/afterEach) and calls the SHIPPED helper's functions through unitJson. What a fixture HOME cannot create
// is a canned `H.Sys` subclass or a lowered function parameter, never an env var or an argv flag. APPENDED below the
// file's earlier blocks, so it uses the header's `describe`/`it`/`expect`/`h` and imports everything else under a
// `t14` alias that no earlier block binds.
import * as t14fs from 'node:fs';
import * as t14path from 'node:path';
import { createHash as t14createHash } from 'node:crypto';
import { execFileSync as t14execFile } from 'node:child_process';
import { hostFilterCaveat as t14hostFilterCaveat, unitJson as t14unitJson } from './docsHelperPy.js';
import { plantGitRecorder as t14plantGitRecorder } from './ccdDocsHelpers.js';

const T14_S = 'docs/superpowers/specs/';
const T14_SECTION_PATHS = ['docs/superpowers/specs', 'docs/superpowers/plans', 'docs/product-design', 'docs/conventions', 'docs/vision', 'docs/promise'];
const t14sha = (b: string | Buffer): string => t14createHash('sha256').update(b).digest('hex');
/** A python string literal for an ASCII value (every fixture path here is ASCII). */
const t14q = (s: string): string => JSON.stringify(s);

interface T14Phase {
  facts: Record<string, unknown>;
  rows: Record<string, Record<string, unknown>>;
  unlisted: Record<string, number>;
  entries: number;
  main: string | null;
}

/** `demo` with `files` committed on main and pushed, plus W: a worktree on `ws/a` under `$HOME/worktrees` (ws-add's
 *  shape). Returns the main checkout and W as git records them (real paths), and W's HEAD. */
function t14holder(files: Record<string, string>): { main: string; wt: string; head: string } {
  const main = h.makeRepo('demo');
  for (const [rel, body] of Object.entries(files)) {
    t14fs.mkdirSync(t14path.dirname(t14path.join(main, rel)), { recursive: true });
    t14fs.writeFileSync(t14path.join(main, rel), body);
  }
  h.git(main, 'add', '-A');
  h.git(main, 'commit', '-m', 'docs');
  h.git(main, 'push', 'origin', 'main');
  const wt = t14path.join(h.home, 'worktrees', 'demo', 'a');
  h.git(main, 'worktree', 'add', '-b', 'ws/a', wt);
  return { main: t14fs.realpathSync(main), wt: t14fs.realpathSync(wt), head: h.git(wt, 'rev-parse', 'HEAD') };
}

/** Write `body` at `rel` under `dir` and push its mtime 5 s ahead, so the index's stat data no longer matches and
 *  status has to look at the content. */
function t14statDirty(dir: string, rel: string, body: string): void {
  const p = t14path.join(dir, rel);
  t14fs.writeFileSync(p, body);
  const t = Date.now() / 1000 + 5;
  t14fs.utimesSync(p, t, t);
}

/** The python lines that build ctx, a deadline and demo's Repo: docs-tree's own order. */
function t14prelude(): string[] {
  return [
    'import os',
    `ctx = H.Ctx(verb='docs-tree', root=${t14q(t14path.join(h.home, 'projects'))}, worktrees=${t14q(t14path.join(h.home, 'worktrees'))}, reg=${t14q(t14path.join(h.home, '.cc-sessions'))}, t0=0)`,
    'dl = H.Deadline(60)',
    "repo = H.discover(ctx, 'demo', dl)",
  ];
}

/** draft_phase through the shipped helper, as docs-tree calls it: discover demo, list the served commit's blobs,
 *  then the phase for `bd`. `pre` is python run first (a canned Sys goes there); `kw` passes lowered bounds BY
 *  PARAMETER. */
function t14phase(o: { served: string; bd?: string; pre?: string[]; kw?: string; env?: NodeJS.ProcessEnv }): T14Phase {
  const bd = o.bd ?? 'ws/a';
  const body = [
    ...t14prelude(),
    ...(o.pre ?? []),
    `listed = H.list_committed(repo, ${t14q(o.served)}, dl, H.listed_sections(False))`,
    `ph = H.draft_phase(ctx, repo, ${t14q(bd)}, {'name': ${t14q(bd)}, 'commit': ${t14q(o.served)}}, listed[3], dl, H.listed_sections(False)${o.kw ? `, ${o.kw}` : ''})`,
    "out({'facts': ph.facts, 'rows': dict((k[0] + ':' + k[1], v) for k, v in ph.rows.items()),",
    "     'unlisted': ph.unlisted, 'entries': len(listed[1]),",
    "     'main': None if ph.main is None else os.fsdecode(ph.main['path_bytes'])})",
  ].join('\n');
  return t14unitJson<T14Phase>(h.home, body, { env: o.env });
}

/** A Sys whose `spawn` answers every `status` call with `canned` (python bytes source) and counts them in `calls`;
 *  every other spawn runs for real. */
function t14cannedStatus(canned: string): string[] {
  return [
    'calls = []',
    'class Canned(H.Sys):',
    '    def spawn(self, argv, *a, **k):',
    "        if 'status' in argv:",
    '            calls.append(1)',
    `            return H.Spawned(rc=0, out=${canned}, err=b'', timed_out=False, overflow=False)`,
    '        return H.Sys.spawn(self, argv, *a, **k)',
    'H.SYS = Canned()',
  ];
}

const t14row = (state: string, facts: Record<string, unknown>, trust = 'status'): Record<string, unknown> =>
  ({ state, ...facts, trust });
const T14_ABSENT = { kind: 'absent', size: null, fp: null };
/** A regular file's facts carry its modified time (X2 P1.5, `mtimeNs`): a decimal string, whatever its value. The value
 *  itself is pinned against `fstat` in "docs-tree draft entries carry mtimeNs" at the end of this file. */
const T14_MTIME = expect.stringMatching(/^(?:0|[1-9][0-9]{0,18})$/);
const t14file = (body: string): Record<string, unknown> =>
  ({ kind: 'file', size: Buffer.byteLength(body), fp: t14sha(body), mtimeNs: T14_MTIME });
const t14withheld = (kind: string): Record<string, unknown> => ({ kind, size: null, fp: null });

describe('docs draft snapshot (docs W1a Task 14)', () => {
  describe('status shapes and classification (row 34)', () => {
    it('classifies a staged rename as deleted + added, .D, D., .T, u and .A; drops 1 AD; a nested repo is opaque', () => {
      const files: Record<string, string> = {};
      for (const n of ['a', 'c', 'd', 'e', 'f', 'i']) files[`${T14_S}${n}.md`] = `${n}.md body\n`;
      const { main, wt } = t14holder(files);
      // A real merge conflict on f.md: one side on `side`, the other on ws/a, merged in W.
      h.git(main, 'checkout', '-b', 'side');
      t14fs.writeFileSync(t14path.join(main, T14_S, 'f.md'), 'side\n');
      h.git(main, 'commit', '-am', 'side');
      h.git(main, 'checkout', 'main');
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'f.md'), 'ours\n');
      h.git(wt, 'commit', '-am', 'ours');
      const head = h.git(wt, 'rev-parse', 'HEAD');
      expect(() => h.git(wt, 'merge', 'side')).toThrow();
      expect(h.git(wt, 'ls-files', '-u')).not.toBe('');
      h.git(main, 'config', 'status.renames', 'true');
      h.git(wt, 'mv', `${T14_S}a.md`, `${T14_S}b.md`);
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'c.md'));
      h.git(wt, 'rm', '-q', `${T14_S}d.md`);
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'e.md'));
      t14fs.symlinkSync('elsewhere', t14path.join(wt, T14_S, 'e.md'));
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'g.md'), 'g new\n');
      h.git(wt, 'add', '-N', `${T14_S}g.md`);
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'h.md'), 'h new\n');
      h.git(wt, 'add', `${T14_S}h.md`);
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'h.md'));
      h.git(wt, 'rm', '-q', '--cached', `${T14_S}i.md`);
      h.git(wt, 'init', '-q', t14path.join(wt, T14_S, 'nested'));
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'nested', 'x.md'), 'x\n');
      // CONTROL: this repo's own status reports the rename as a `2` record, so --no-renames is load-bearing.
      expect(h.git(wt, 'status', '--porcelain=v2').split('\n').some((l) => l.startsWith('2 '))).toBe(true);
      expect(h.git(wt, 'status', '--porcelain=v2', '--', `${T14_S}h.md`)).toMatch(/^1 AD /);

      const o = t14phase({ served: head });
      const conflicted = t14fs.readFileSync(t14path.join(wt, T14_S, 'f.md'));
      expect(conflicted.toString()).toContain('<<<<<<<');
      expect(o.rows).toEqual({
        'specs:a.md': t14row('deleted', T14_ABSENT),
        'specs:b.md': t14row('added', t14file('a.md body\n')),
        'specs:c.md': t14row('deleted', T14_ABSENT),
        'specs:d.md': t14row('deleted', T14_ABSENT),
        'specs:e.md': t14row('typechange', t14withheld('symlink')),
        'specs:f.md': t14row('conflicted', { kind: 'file', size: conflicted.length, fp: t14sha(conflicted), mtimeNs: T14_MTIME }),
        'specs:g.md': t14row('added', t14file('g new\n')),
        'specs:i.md': t14row('untracked', t14file('i.md body\n')),
      });
      expect(o.facts).toEqual({
        state: 'holder', branch: 'ws/a', worktree: { path: wt, head, class: 'workspace' },
        baseEqual: true, base: null, caveats: t14hostFilterCaveat(h.home), opaque: [`${T14_S}nested`],
      });
      expect(o.unlisted).toEqual({});
      expect(o.main).toBe(main);
    }, 60000);

    it('a `2` record from a canned status makes the whole result unreadable {step:status, detail:unexpected-record}', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'a\n' });
      const canned = String.raw`b'# branch.oid ' + ${t14q(head)}.encode() + b'\x00# branch.head ws/a\x00' + b'2 R. N... 100644 100644 100644 ' + b'0' * 40 + b' ' + b'0' * 40 + b' R100 docs/superpowers/specs/b.md\x00docs/superpowers/specs/a.md\x00'`;
      const o = t14phase({ served: head, pre: t14cannedStatus(canned) });
      expect(o.facts).toEqual({ state: 'unreadable', branch: 'ws/a', worktree: wt, step: 'status', detail: 'unexpected-record' });
      expect(o.rows).toEqual({});
      expect(o.entries).toBe(1);
    }, 60000);

    // APFS rejects non-UTF-8 names (EILSEQ); the Linux run covers this.
    it.skipIf(process.platform === 'darwin')('a new draft whose name the rel grammar refuses is counted in unlisted by its reason, and never a row', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      const dir = Buffer.from(t14path.join(wt, T14_S));
      t14fs.writeFileSync(Buffer.concat([dir, Buffer.from([0x62, 0xff, 0x2e, 0x6d, 0x64])]), 'bad utf-8\n');
      t14fs.writeFileSync(t14path.join(wt, T14_S, `rlo-${String.fromCodePoint(0x202e)}.md`), 'bidi\n');
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'ok.md'), 'fine\n');
      const o = t14phase({ served: head });
      expect(o.rows).toEqual({ 'specs:ok.md': t14row('untracked', t14file('fine\n')) });
      expect(o.unlisted).toEqual({ 'invalid-utf8': 1, 'unsafe-char': 1 });
    }, 60000);

    it('classify_records follows the table, and parse_status_v2 keeps only whole fields of a cut buffer (pure)', () => {
      const got = t14unitJson<{ entries: [string, string][]; opaque: string[]; unknown: boolean[]; parsed: unknown }>(h.home, [
        "recs = [('1', 'M.', b'm1'), ('1', '.M', b'm2'), ('1', 'A.', b'a1'), ('1', '.A', b'a2'), ('1', 'AM', b'a3'),",
        "        ('1', 'D.', b'd1'), ('1', '.D', b'd2'), ('1', 'MD', b'd3'), ('1', 'AD', b'x'), ('1', '.T', b't1'),",
        "        ('u', 'UU', b'c1'), ('?', None, b'u1'), ('?', None, b'n/')]",
        'e, op, unk = H.classify_records(recs)',
        "bad = [H.classify_records([r])[2] for r in [('2', None, b'x'), ('1', '..', b'x'), ('1', None, b'x'), ('u', None, b'x'), ('empty', None, b'')]]",
        String.raw`buf = b'# branch.oid ' + b'a' * 40 + b'\x00# branch.head ws/a\x00# branch.upstream origin/ws/a\x00' + b'1 .M N... 100644 100644 100644 ' + b'b' * 40 + b' ' + b'b' * 40 + b' docs/x y.md\x00? docs/u.md\x00? docs/cut'`,
        'oid, head, rs = H.parse_status_v2(buf)',
        "out({'entries': [[p.decode(), s] for p, s in e], 'opaque': [d.decode() for d in op], 'unknown': [unk] + bad,",
        "     'parsed': [oid, head, [[t, x, p.decode()] for t, x, p in rs]]})",
      ].join('\n'));
      expect(got.entries).toEqual([
        ['m1', 'modified'], ['m2', 'modified'], ['a1', 'added'], ['a2', 'added'], ['a3', 'added'],
        ['d1', 'deleted'], ['d2', 'deleted'], ['d3', 'deleted'], ['t1', 'typechange'], ['c1', 'conflicted'], ['u1', 'untracked'],
      ]);
      expect(got.opaque).toEqual(['n']);
      expect(got.unknown).toEqual([false, true, true, true, true, true]);
      expect(got.parsed).toEqual(['a'.repeat(40), 'ws/a', [['1', '.M', 'docs/x y.md'], ['?', null, 'docs/u.md']]]);
    });
  });

  describe('git hygiene in the draft phase (rows 12, 13, 14)', () => {
    it('row 14: clean and process drivers, both required, never run; the stat-dirty docs classify; filters-bypassed', () => {
      const { main, wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}p-b.md`]: 'bbbb\n' });
      const cleanMarker = t14path.join(h.home, 'clean-marker');
      const processMarker = t14path.join(h.home, 'process-marker');
      h.git(main, 'config', 'filter.probe.clean', `touch ${cleanMarker}; cat`);
      h.git(main, 'config', 'filter.probe.required', 'true');
      h.git(main, 'config', 'filter.pdrv.process', `touch ${processMarker}`);
      h.git(main, 'config', 'filter.pdrv.required', 'true');
      t14fs.writeFileSync(t14path.join(wt, '.gitattributes'), 'a.md filter=probe\np-*.md filter=pdrv\n');
      // Same size, new bytes, new mtime: status must read the content, through the driver unless neutralised.
      t14statDirty(wt, `${T14_S}a.md`, 'cccc\n');
      t14statDirty(wt, `${T14_S}p-b.md`, 'dddd\n');

      const o = t14phase({ served: head });
      expect(t14fs.existsSync(cleanMarker)).toBe(false);
      expect(t14fs.existsSync(processMarker)).toBe(false);
      expect(o.rows).toEqual({
        'specs:a.md': t14row('modified', t14file('cccc\n')),
        'specs:p-b.md': t14row('modified', t14file('dddd\n')),
      });
      expect(o.facts).toMatchObject({ state: 'holder', caveats: ['filters-bypassed'] });
      // CONTROL: a plain status runs the drivers, and the required process driver kills it with rc 128.
      let rc = 0;
      try { h.git(wt, 'status', '--porcelain'); } catch (e) { rc = (e as { status?: number }).status ?? -1; }
      expect(rc === 128 || t14fs.existsSync(cleanMarker) || t14fs.existsSync(processMarker)).toBe(true);
    }, 60000);

    it('row 14: a driver in the HOME gitconfig (git-lfs\'s shape) is neutralised too and adds filters-bypassed; the host baseline is measured', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      // The baseline the other cases append: the helper's own probe, before this case plants anything.
      const base = t14hostFilterCaveat(h.home);
      const plain = t14phase({ served: head });
      expect(plain.facts).toMatchObject({ state: 'holder', caveats: base });
      // On a host with no system filter driver, the plain holder carries no caveat at all.
      if (base.length === 0) expect(plain.facts['caveats']).toEqual([]);
      // git-lfs's own `git lfs install` lines, in the fixture HOME's ~/.gitconfig (the global layer).
      const gitconfig = t14path.join(h.home, '.gitconfig');
      t14fs.appendFileSync(gitconfig, [
        '[filter "lfs"]',
        '\tclean = git-lfs clean -- %f',
        '\tsmudge = git-lfs smudge -- %f',
        '\tprocess = git-lfs filter-process',
        '\trequired = true',
        '',
      ].join('\n'));
      expect(t14hostFilterCaveat(h.home)).toEqual(['filters-bypassed']);
      t14fs.writeFileSync(t14path.join(wt, '.gitattributes'), 'a.md filter=lfs\n');
      t14statDirty(wt, `${T14_S}a.md`, 'cccc\n');
      const o = t14phase({ served: head });
      expect(o.rows).toEqual({ 'specs:a.md': t14row('modified', t14file('cccc\n')) });
      expect(o.facts).toMatchObject({ state: 'holder', caveats: ['filters-bypassed'] });
    }, 60000);

    it('row 14: a driver named `a b` is unreadable {step:filter-config} and status never runs', () => {
      const { main, wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      h.git(main, 'config', 'filter.a b.clean', 'cat');
      const rec = t14plantGitRecorder(h.home);
      const o = t14phase({ served: head });
      expect(o.facts).toEqual({ state: 'unreadable', branch: 'ws/a', worktree: wt, step: 'filter-config', detail: 'driver-name' });
      const calls = rec.calls();
      // The recorder saw the phase's own filter read, so the empty status list below is not vacuous.
      expect(calls.some((c) => c.argv.includes('^filter\\..*\\.(clean|process|required)$'))).toBe(true);
      expect(calls.filter((c) => c.argv.includes('status'))).toEqual([]);
    }, 60000);

    it('filter_neutralisers gives every driver clean=, process= and required=false (pure)', () => {
      const got = t14unitJson<{ two: [string[], boolean]; none: [string[], boolean]; refused: string[] }>(h.home, [
        String.raw`two = H.filter_neutralisers(b'filter.probe.clean\ntouch m; cat\x00filter.probe.required\x00filter.a.b.process\nx\x00filter.probe.process\ny\x00')`,
        "none = H.filter_neutralisers(b'')",
        'refused = []',
        String.raw`for cfg in (b'filter.a b.clean\ncat\x00', b'filter..clean\ncat\x00', b'filter.\xc3\xa9.clean\ncat\x00', b'filter.x\x00'):`,
        '    try:',
        '        H.filter_neutralisers(cfg)',
        "        refused.append('accepted')",
        '    except H.DraftUnreadable as e:',
        "        refused.append(e.step + ':' + e.detail)",
        "out({'two': two, 'none': none, 'refused': refused})",
      ].join('\n'));
      expect(got.two).toEqual([[
        '-c', 'filter.probe.clean=', '-c', 'filter.probe.process=', '-c', 'filter.probe.required=false',
        '-c', 'filter.a.b.clean=', '-c', 'filter.a.b.process=', '-c', 'filter.a.b.required=false',
      ], true]);
      expect(got.none).toEqual([[], false]);
      expect(got.refused).toEqual(Array(4).fill('filter-config:driver-name'));
    });

    it('row 13: core.fsmonitor never fires; CONTROL: a plain status fires it', () => {
      const { main, wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      const marker = t14path.join(h.home, 'fsmonitor-marker');
      const hook = t14path.join(h.home, 'fsmonitor-hook');
      t14fs.writeFileSync(hook, `#!/bin/sh\ntouch "${marker}"\nexit 1\n`, { mode: 0o755 });
      h.git(main, 'config', 'core.fsmonitor', hook);
      const o = t14phase({ served: head });
      expect(o.facts).toMatchObject({ state: 'holder' });
      expect(t14fs.existsSync(marker)).toBe(false);
      h.git(wt, 'status', '--porcelain');
      expect(t14fs.existsSync(marker)).toBe(true);
    }, 60000);

    it('row 12: a touched doc leaves .git/index (inode, mtime) and every .git file untouched; CONTROL: a plain status rewrites it', () => {
      const { main } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      const head = h.git(main, 'rev-parse', 'HEAD');
      const index = t14path.join(main, '.git', 'index');
      const before = t14fs.statSync(index, { bigint: true });
      const marker = t14path.join(h.home, 'index-marker');
      t14fs.writeFileSync(marker, 'm\n');
      const since = t14fs.statSync(marker, { bigint: true }).mtimeNs;
      t14statDirty(main, `${T14_S}a.md`, 'aaaa\n');
      const newer = (dir: string): string[] => t14fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = t14path.join(dir, e.name);
        const mine = t14fs.lstatSync(p, { bigint: true }).mtimeNs > since ? [p] : [];
        return e.isDirectory() ? [...mine, ...newer(p)] : mine;
      });

      // The main checkout holds `main` itself: class main, and no draft (the bytes are unchanged).
      const o = t14phase({ served: head, bd: 'main' });
      expect(o.facts).toMatchObject({ state: 'holder', branch: 'main', worktree: { path: main, head, class: 'main' } });
      expect(o.rows).toEqual({});
      const after = t14fs.statSync(index, { bigint: true });
      expect([after.ino, after.mtimeNs]).toEqual([before.ino, before.mtimeNs]);
      expect(newer(t14path.join(main, '.git'))).toEqual([]);
      h.git(main, 'status', '--porcelain');
      const ctl = t14fs.statSync(index, { bigint: true });
      expect([ctl.ino, ctl.mtimeNs]).not.toEqual([before.ino, before.mtimeNs]);
    }, 60000);
  });

  describe('lie modes and ignored files (rows 36, 35)', () => {
    it('row 36: assume-unchanged + edit is modified {trust:hash}; skip-worktree + rm is no draft; CONTROL: status is silent', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}b.md`]: 'bbbb\n' });
      h.git(wt, 'update-index', '--assume-unchanged', `${T14_S}a.md`);
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'a.md'), 'edited\n');
      h.git(wt, 'update-index', '--skip-worktree', `${T14_S}b.md`);
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'b.md'));
      expect(h.git(wt, 'status', '--porcelain', '--', 'docs')).toBe('');
      const o = t14phase({ served: head });
      expect(o.rows).toEqual({ 'specs:a.md': t14row('modified', t14file('edited\n'), 'hash') });
      expect(o.facts).toMatchObject({ state: 'holder', caveats: ['assume-unchanged', 'skip-worktree', ...t14hostFilterCaveat(h.home)] });
    }, 60000);

    it('row 36: assume-unchanged + rm is deleted {trust:hash}; an unedited assume-unchanged doc is no draft but keeps its caveat', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}b.md`]: 'bbbb\n' });
      h.git(wt, 'update-index', '--assume-unchanged', `${T14_S}a.md`, `${T14_S}b.md`);
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'a.md'));
      expect(h.git(wt, 'status', '--porcelain', '--', 'docs')).toBe('');
      const o = t14phase({ served: head });
      expect(o.rows).toEqual({ 'specs:a.md': t14row('deleted', T14_ABSENT, 'hash') });
      expect(o.facts).toMatchObject({ state: 'holder', caveats: ['assume-unchanged', ...t14hostFilterCaveat(h.home)] });
    }, 60000);

    it('row 35, tree half: a gitignored .md in a section is never listed; CONTROL: git calls it ignored', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14fs.writeFileSync(t14path.join(wt, '.gitignore'), 'ignored.md\n');
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'ignored.md'), 'not a draft\n');
      expect(h.git(wt, 'status', '--porcelain', '--ignored')).toContain(`!! ${T14_S}ignored.md`);
      const o = t14phase({ served: head });
      expect(o.facts).toMatchObject({ state: 'holder' });
      expect(o.rows).toEqual({});
    }, 60000);
  });

  describe('the openat walk and the leaf checks (rows 27, 28, 56)', () => {
    it('an untracked symlink is kind symlink, a hard link kind hardlink, a FIFO kind special within 5 s; no sentinel byte or hash on the answer', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}q.md`]: 'q\n' });
      const sentinel = t14path.join(h.home, 'sentinel.txt');
      const secret = 'SENTINEL-BYTES-OUTSIDE-THE-TREE\n';
      t14fs.writeFileSync(sentinel, secret);
      t14fs.symlinkSync(sentinel, t14path.join(wt, T14_S, 'link.md'));
      t14fs.linkSync(sentinel, t14path.join(wt, T14_S, 'hard.md'));
      // git status never lists an untracked FIFO, so the FIFO replaces a tracked doc (status: .M).
      t14fs.unlinkSync(t14path.join(wt, T14_S, 'q.md'));
      t14execFile('mkfifo', [t14path.join(wt, T14_S, 'q.md')]);
      const t0 = Date.now();
      const o = t14phase({ served: head });
      expect(Date.now() - t0).toBeLessThan(5000);
      expect(o.rows).toEqual({
        'specs:link.md': t14row('untracked', t14withheld('symlink')),
        'specs:hard.md': t14row('untracked', t14withheld('hardlink')),
        'specs:q.md': t14row('modified', t14withheld('special')),
      });
      const wire = JSON.stringify(o);
      expect(wire).not.toContain('SENTINEL');
      expect(wire).not.toContain(t14sha(secret));
    }, 60000);

    it('leaf_kind is pure: special, hardlink, foreign-owner, other-device, or None', () => {
      const got = t14unitJson<(string | null)[]>(h.home, [
        'import os, stat',
        'e = os.geteuid()',
        'R = stat.S_IFREG | 0o644',
        'out([H.leaf_kind(R, 1, e, 7, 7, e), H.leaf_kind(R, 2, e, 7, 7, e), H.leaf_kind(R, 1, e + 1, 7, 7, e),',
        '     H.leaf_kind(R, 1, e, 8, 7, e), H.leaf_kind(stat.S_IFIFO | 0o644, 1, e, 7, 7, e),',
        '     H.leaf_kind(stat.S_IFDIR | 0o755, 2, e, 7, 7, e), H.leaf_kind(R, 2, e + 1, 8, 7, e)])',
      ].join('\n'));
      expect(got).toEqual([null, 'hardlink', 'foreign-owner', 'other-device', 'special', 'special', 'hardlink']);
    });

    it('walk_leaf: other-device by w_dev, foreign-owner by an injected euid, symlink-in-path, file-in-path, absent, an injected EACCES', () => {
      const { wt } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14fs.symlinkSync(t14path.join(wt, 'docs', 'superpowers'), t14path.join(wt, 'docs', 'sp-link'));
      const got = t14unitJson<unknown[][]>(h.home, [
        'import errno, os',
        `wfd = os.open(${t14q(wt)}, os.O_RDONLY | os.O_DIRECTORY)`,
        'dev = os.fstat(wfd).st_dev',
        'def walk(rel, w_dev):',
        '    fd, kind, err, st = H.walk_leaf(wfd, rel, w_dev)',
        '    if fd is not None:',
        '        os.close(fd)',
        '    return [fd is not None, kind, err]',
        `A = ${t14q(`${T14_S}a.md`)}`,
        'rows = [walk(A, dev), walk(A, dev + 1)]',
        'class Other(H.Sys):',
        '    def geteuid(self):',
        '        return os.geteuid() + 1',
        'H.SYS = Other()',
        'rows.append(walk(A, dev))',
        'class Denied(H.Sys):',
        '    def open(self, path, flags, dir_fd=None):',
        "        if path in ('a.md', 'plans'):",
        "            raise OSError(errno.EACCES, 'denied')",
        '        return H.Sys.open(self, path, flags, dir_fd=dir_fd)',
        'H.SYS = Denied()',
        'rows.append(walk(A, dev))',
        "rows.append(walk('docs/superpowers/plans/x.md', dev))",
        'H.SYS = H.Sys()',
        `rows += [walk('docs/sp-link/specs/a.md', dev), walk(${t14q(`${T14_S}a.md/x`)}, dev), walk(${t14q(`${T14_S}nope.md`)}, dev)]`,
        'out(rows)',
      ].join('\n'));
      expect(got).toEqual([
        [true, 'file', null],
        [false, 'other-device', null],
        [false, 'foreign-owner', null],
        [false, 'unreadable', 'EACCES'],
        [false, 'unreadable', 'EACCES'],
        [false, 'symlink-in-path', null],
        [false, 'file-in-path', null],
        [false, 'absent', null],
      ]);
    });
  });

  describe('budgets and bounds (rows 40, 64)', () => {
    it('row 40: 1000 untracked drafts are listed; 1001 are too-many {count, bytes}', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      for (let i = 0; i < 1000; i++) t14fs.writeFileSync(t14path.join(wt, T14_S, `n${String(i).padStart(4, '0')}.md`), 'n\n');
      const ok = t14phase({ served: head });
      expect(ok.facts).toMatchObject({ state: 'holder' });
      expect(Object.keys(ok.rows)).toHaveLength(1000);
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'n1000.md'), 'n\n');
      const over = t14phase({ served: head });
      expect(over.facts).toEqual({ state: 'too-many', branch: 'ws/a', worktree: wt, count: 1001, bytes: 0 });
      expect(over.rows).toEqual({});
      expect(over.entries).toBe(1);   // the committed listing beside it is whole
    }, 120000);

    it('row 40: a lowered `budget` parameter past the aggregate read budget is too-many; CONTROL: the default hashes it', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'big.md'), 'x'.repeat(100));
      const low = t14phase({ served: head, kw: 'budget=10' });
      expect(low.facts).toEqual({ state: 'too-many', branch: 'ws/a', worktree: wt, count: 1, bytes: 0 });
      const ctl = t14phase({ served: head });
      expect(ctl.rows['specs:big.md']).toEqual(t14row('untracked', t14file('x'.repeat(100))));
    }, 60000);

    it('rows 40 and 26 (the env knob): a draft above CCD_DOCS_MAX_FILE_BYTES=1000 keeps its size with fp null; CONTROL: unset, it is hashed', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14fs.writeFileSync(t14path.join(wt, T14_S, 'big.md'), 'y'.repeat(2000));
      const low = t14phase({ served: head, env: { CCD_DOCS_MAX_FILE_BYTES: '1000' } });
      expect(low.rows['specs:big.md']).toEqual(t14row('untracked', { kind: 'file', size: 2000, fp: null, mtimeNs: T14_MTIME }));
      const ctl = t14phase({ served: head });
      expect(ctl.rows['specs:big.md']).toEqual(t14row('untracked', t14file('y'.repeat(2000))));
    }, 60000);

    it('row 26 (the env knob, 999999999 included): file_ceiling: the one env knob only lowers, and only an all-ASCII-digit value counts', () => {
      const got = t14unitJson<number[]>(h.home, [
        'import os',
        'vals = []',
        "for v in (None, '1000', '0', '0001000', '9999999', '999999999', '9' * 5000, 'abc', '', '12a', ' 12', '\\u00b2'):",
        "    os.environ.pop('CCD_DOCS_MAX_FILE_BYTES', None)",
        '    if v is not None:',
        "        os.environ['CCD_DOCS_MAX_FILE_BYTES'] = v",
        '    vals.append(H.file_ceiling())',
        'out(vals)',
      ].join('\n'));
      expect(got).toEqual([4194304, 1000, 0, 1000, 4194304, 4194304, 4194304, 4194304, 4194304, 4194304, 4194304, 4194304]);
    });

    it('row 64: a status stdout overflow under a lowered `stdout_cap` is too-many; the committed listing is intact', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      for (let i = 0; i < 20; i++) t14fs.writeFileSync(t14path.join(wt, T14_S, `long-name-${i}-${'x'.repeat(40)}.md`), 'n\n');
      const o = t14phase({ served: head, kw: 'stdout_cap=200' });
      // The message carries the whole facts: an `unreadable` here names its step and detail (wave 20 follow-up).
      expect(o.facts, JSON.stringify(o.facts)).toMatchObject({ state: 'too-many', branch: 'ws/a', worktree: wt });
      expect(o.facts['bytes']).toBe(200);
      expect(o.facts['count']).toBeLessThan(20);
      expect(o.entries).toBe(1);
    }, 60000);

    it('row 64: a lowered `call_s` against a sleeping status is unreadable {step:status, detail:timeout}', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14plantGitRecorder(h.home, { sleepWhen: ['status --porcelain=v2'], sleepS: 5 });
      const t0 = Date.now();
      const o = t14phase({ served: head, kw: 'call_s=1' });
      expect(o.facts).toEqual({ state: 'unreadable', branch: 'ws/a', worktree: wt, step: 'status', detail: 'timeout' });
      expect(o.entries).toBe(1);
      expect(Date.now() - t0).toBeLessThan(5000);
    }, 60000);

    it('row 64: the recorded status argv is exact, --no-ahead-behind and --no-renames included, filter flags before it', () => {
      const { main, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      h.git(main, 'config', 'filter.probe.clean', 'cat');
      const rec = t14plantGitRecorder(h.home);
      t14phase({ served: head });
      const status = rec.calls().filter((c) => c.argv.includes('status'));
      expect(status).toHaveLength(1);
      const argv = status[0]!.argv;
      expect(argv.slice(argv.indexOf('status'))).toEqual([
        'status', '--porcelain=v2', '-z', '--branch', '--no-ahead-behind', '--no-renames',
        '--untracked-files=all', '--ignore-submodules=all', '--', ...T14_SECTION_PATHS,
      ]);
      const before = argv.slice(0, argv.indexOf('-C'));
      expect(before.slice(-6)).toEqual([
        '-c', 'filter.probe.clean=', '-c', 'filter.probe.process=', '-c', 'filter.probe.required=false',
      ]);
      expect(argv.some((a) => a.startsWith('--attr-source'))).toBe(false);
    }, 60000);

    it('a `worktree list` that fails is unreadable {step:worktree-list, worktree:null}, never none, and has no main record', () => {
      const { head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14plantGitRecorder(h.home, { failWhen: ['worktree list'] });
      const o = t14phase({ served: head });
      expect(o.facts).toMatchObject({ state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list' });
      expect(typeof o.facts['detail']).toBe('string');
      expect(o.rows).toEqual({});
      expect(o.main).toBeNull();
    }, 60000);
  });

  describe('race guards and base facts (rows 39, 64)', () => {
    it('row 39: a branch.oid that is not H, a branch.head that is not Bd, or a HEAD bracket that is not H retries once, then is unsettled', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      const z = '0'.repeat(40);
      const body = [
        ...t14prelude(),
        `HEAD_SHA = ${t14q(head)}`,
        `listed = H.list_committed(repo, HEAD_SHA, dl, H.listed_sections(False))`,
        'class Canned(H.Sys):',
        '    def __init__(self, oid, branch, bracket):',
        '        self.oid, self.branch, self.bracket, self.status, self.heads = oid, branch, bracket, 0, 0',
        '    def spawn(self, argv, *a, **k):',
        "        if 'status' in argv:",
        '            self.status += 1',
        String.raw`            out = b'# branch.oid ' + self.oid.encode() + b'\x00# branch.head ' + self.branch.encode() + b'\x00'`,
        "            return H.Spawned(rc=0, out=out, err=b'', timed_out=False, overflow=False)",
        "        if '--verify' in argv:",
        '            self.heads += 1',
        String.raw`            return H.Spawned(rc=0, out=self.bracket.encode() + b'\n', err=b'', timed_out=False, overflow=False)`,
        '        return H.Sys.spawn(self, argv, *a, **k)',
        'got = {}',
        `for name, oid, branch, bracket in (('oid', ${t14q(z)}, 'ws/a', HEAD_SHA), ('branch', HEAD_SHA, 'ws/b', HEAD_SHA),`,
        `                                   ('bracket', HEAD_SHA, 'ws/a', ${t14q(z)}), ('control', HEAD_SHA, 'ws/a', HEAD_SHA)):`,
        '    H.SYS = Canned(oid, branch, bracket)',
        "    ph = H.draft_phase(ctx, repo, 'ws/a', {'name': 'ws/a', 'commit': HEAD_SHA}, listed[3], dl, H.listed_sections(False))",
        "    got[name] = {'state': ph.facts['state'], 'facts': ph.facts if ph.facts['state'] == 'unsettled' else None,",
        "                 'rows': len(ph.rows), 'status': H.SYS.status, 'heads': H.SYS.heads}",
        'out(got)',
      ].join('\n');
      const o = t14unitJson<Record<string, unknown>>(h.home, body);
      const unsettled = { state: 'unsettled', branch: 'ws/a', worktree: wt };
      expect(o).toEqual({
        oid: { state: 'unsettled', facts: unsettled, rows: 0, status: 2, heads: 0 },
        branch: { state: 'unsettled', facts: unsettled, rows: 0, status: 2, heads: 0 },
        bracket: { state: 'unsettled', facts: unsettled, rows: 0, status: 2, heads: 2 },
        control: { state: 'holder', facts: null, rows: 0, status: 1, heads: 1 },
      });
    }, 60000);

    it('row 39: with baseEqual, a modified draft whose blob equals C\'s is dropped; CONTROL: baseEqual false keeps it, with base counts', () => {
      const { wt, head: c0 } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
      t14fs.writeFileSync(t14path.join(wt, 'notes.txt'), 'n\n');
      h.git(wt, 'add', 'notes.txt');
      h.git(wt, 'commit', '-m', 'outside the sections');
      const head = h.git(wt, 'rev-parse', 'HEAD');
      const blob = h.git(wt, 'rev-parse', `HEAD:${T14_S}a.md`);
      // A status that says a.md is modified while its bytes are C's: reverted after status ran.
      const canned = String.raw`b'# branch.oid ' + ${t14q(head)}.encode() + b'\x00# branch.head ws/a\x00' + ${t14q(`1 .M N... 100644 100644 100644 ${blob} ${blob} ${T14_S}a.md`)}.encode() + b'\x00'`;
      const equal = t14phase({ served: head, pre: t14cannedStatus(canned) });
      expect(equal.facts).toMatchObject({ state: 'holder', baseEqual: true, base: null });
      expect(equal.rows).toEqual({});
      const behind = t14phase({ served: c0, pre: t14cannedStatus(canned) });
      expect(behind.facts).toMatchObject({ state: 'holder', baseEqual: false, base: { ahead: 1, behind: 0, count: 'measured' } });
      expect(behind.rows).toEqual({ 'specs:a.md': t14row('modified', t14file('aaaa\n')) });
    }, 60000);

    it('canned races: a draft gone before its walk, a symlink or a file met on the way, and `?` beside `D.` in either order', () => {
      const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}x.md`]: 'x\n' });
      const real = t14path.join(h.home, 'real-dir');
      t14fs.mkdirSync(real);
      t14fs.writeFileSync(t14path.join(real, 'y.md'), 'SENTINEL-THROUGH-A-LINK\n');
      t14fs.symlinkSync(real, t14path.join(wt, T14_S, 'sub'));
      const z = '0'.repeat(40);
      const rec = (r: string): string => `${t14q(r)}.encode() + b'\\x00'`;
      const canned = [
        String.raw`b'# branch.oid ' + ${t14q(head)}.encode() + b'\x00# branch.head ws/a\x00'`,
        rec(`1 .M N... 100644 100644 100644 ${z} ${z} ${T14_S}gone.md`),
        rec(`? ${T14_S}gone-new.md`),
        rec(`? ${T14_S}x.md`),
        rec(`1 D. N... 100644 000000 000000 ${z} ${z} ${T14_S}x.md`),
        rec(`? ${T14_S}sub/y.md`),
        rec(`? ${T14_S}a.md/inner.md`),
      ].join(' + ');
      const o = t14phase({ served: head, pre: t14cannedStatus(canned) });
      expect(o.facts).toMatchObject({ state: 'holder' });
      expect(o.rows).toEqual({
        // .M, then gone: deleted. `? path`, then gone, and a file met on the way: nothing.
        'specs:gone.md': t14row('deleted', T14_ABSENT),
        // `D.` printed after `? x.md`: the file is on disk, so untracked still wins.
        'specs:x.md': t14row('untracked', t14file('x\n')),
        // A symlinked directory on the way: withheld as a symlink, never followed.
        'specs:sub/y.md': t14row('untracked', t14withheld('symlink')),
      });
      expect(JSON.stringify(o)).not.toContain('SENTINEL');
    }, 60000);

    it('blob_id hashes the way git hashes a blob', () => {
      const { main } = t14holder({ [`${T14_S}a.md`]: 'hello\n' });
      const got = t14unitJson<string>(h.home, "out(H.blob_id(b'hello\\n', 'sha1'))");
      expect(got).toBe(h.git(main, 'hash-object', `${T14_S}a.md`));
    }, 60000);
  });
});

// ── Task 14, controller ruling G8: the guards the cases above leave unpinned. Each case goes red when its guard is
// deleted (measured in a scratch copy; the rows are R14-1..R14-n in Task 19's table). ─────────────────────────────
/** A Sys whose `spawn` answers every call whose argv holds `token` with `Spawned(<kw>)`; the rest run for real. */
function t14cannedSpawn(token: string, kw: string): string[] {
  return [
    'class Canned(H.Sys):',
    '    def spawn(self, argv, *a, **k):',
    `        if ${t14q(token)} in argv:`,
    `            return H.Spawned(${kw})`,
    '        return H.Sys.spawn(self, argv, *a, **k)',
    'H.SYS = Canned()',
  ];
}

describe('docs draft snapshot guards (docs W1a Task 14, G8)', () => {
  it('each failing step of the phase degrades to its own DraftsFacts word, never a failure', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const ok = 'timed_out=False';
    const cases: [string, string, Record<string, unknown>][] = [
      ['--get-regexp', `rc=0, out=b'', err=b'', ${ok}, overflow=True`, { step: 'filter-config', detail: 'overflow' }],
      ['--get-regexp', `rc=128, out=b'', err=b'fatal: boom\\n', ${ok}, overflow=False`, { step: 'filter-config' }],
      ['status', `rc=128, out=b'', err=b'fatal: boom\\n', ${ok}, overflow=False`, { step: 'status' }],
      ['ls-files', `rc=128, out=b'', err=b'fatal: boom\\n', ${ok}, overflow=False`, { step: 'ls-files' }],
    ];
    const details: string[] = [];
    for (const [token, kw, want] of cases) {
      const o = t14phase({ served: head, pre: t14cannedSpawn(token, kw) });
      expect(o.facts).toMatchObject({ state: 'unreadable', branch: 'ws/a', worktree: wt, ...want });
      expect(o.rows).toEqual({});
      expect(o.entries).toBe(1);
      details.push(String(o.facts['detail']));
    }
    expect(details[1]).toMatch(/^config rc 128/);
    expect(details[2]).toMatch(/^status rc 128/);
    expect(details[3]).toMatch(/^ls-files rc 128/);
    // An ls-files that runs out of stdout is too-many, with the whole records it had.
    const over = t14phase({ served: head, pre: t14cannedSpawn('ls-files', `rc=0, out=b'', err=b'', ${ok}, overflow=True`) });
    expect(over.facts).toEqual({ state: 'too-many', branch: 'ws/a', worktree: wt, count: 0, bytes: 0 });
    expect(over.rows).toEqual({});
  }, 120000);

  it('a closing HEAD bracket that cannot answer (rc, expiry or overflow) is a disagreement: unsettled, after one retry', () => {
    const { head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const body = [
      ...t14prelude(),
      `HEAD_SHA = ${t14q(head)}`,
      'listed = H.list_committed(repo, HEAD_SHA, dl, H.listed_sections(False))',
      'class Canned(H.Sys):',
      '    def __init__(self, kw):',
      '        self.kw, self.heads = kw, 0',
      '    def spawn(self, argv, *a, **k):',
      "        if '--verify' in argv:",
      '            self.heads += 1',
      '            return H.Spawned(**self.kw)',
      '        return H.Sys.spawn(self, argv, *a, **k)',
      'got = {}',
      'ok = HEAD_SHA.encode() + b"\\n"',
      "for name, kw in (('rc', dict(rc=128, out=ok, err=b'', timed_out=False, overflow=False)),",
      "                 ('expiry', dict(rc=0, out=ok, err=b'', timed_out=True, overflow=False)),",
      "                 ('overflow', dict(rc=0, out=ok, err=b'', timed_out=False, overflow=True)),",
      "                 ('control', dict(rc=0, out=ok, err=b'', timed_out=False, overflow=False))):",
      '    H.SYS = Canned(kw)',
      "    ph = H.draft_phase(ctx, repo, 'ws/a', {'name': 'ws/a', 'commit': HEAD_SHA}, listed[3], dl, H.listed_sections(False))",
      "    got[name] = [ph.facts['state'], H.SYS.heads]",
      'out(got)',
    ].join('\n');
    const o = t14unitJson<Record<string, [string, number]>>(h.home, body);
    expect(o).toEqual({ rc: ['unsettled', 2], expiry: ['unsettled', 2], overflow: ['unsettled', 2], control: ['holder', 1] });
  }, 60000);

  it('a base count that fails without running out is unreadable {step:status, detail:base counts: git-failed}', () => {
    const { wt, head: c0 } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    t14fs.writeFileSync(t14path.join(wt, 'notes.txt'), 'n\n');
    h.git(wt, 'add', 'notes.txt');
    h.git(wt, 'commit', '-m', 'outside the sections');
    t14plantGitRecorder(h.home, { failWhen: ['rev-list'] });
    const o = t14phase({ served: c0 });
    expect(o.facts).toEqual({ state: 'unreadable', branch: 'ws/a', worktree: wt, step: 'status', detail: 'base counts: git-failed' });
    expect(o.rows).toEqual({});
  }, 60000);

  it('the trusted fd is closed on every path out of the phase (a holder, and a snapshot that degrades)', () => {
    const { head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const body = [
      ...t14prelude(),
      `HEAD_SHA = ${t14q(head)}`,
      'listed = H.list_committed(repo, HEAD_SHA, dl, H.listed_sections(False))',
      'class Rec(H.Sys):',
      '    def __init__(self, fail_status):',
      '        self.fail_status, self.opened, self.closed = fail_status, 0, 0',
      '    def open(self, path, flags, dir_fd=None):',
      '        fd = H.Sys.open(self, path, flags, dir_fd=dir_fd)',
      '        self.opened += 1',
      '        return fd',
      '    def close(self, fd):',
      '        self.closed += 1',
      '        H.Sys.close(self, fd)',
      '    def spawn(self, argv, *a, **k):',
      "        if self.fail_status and 'status' in argv:",
      "            return H.Spawned(rc=128, out=b'', err=b'', timed_out=False, overflow=False)",
      '        return H.Sys.spawn(self, argv, *a, **k)',
      'got = {}',
      "for name, fs in (('holder', False), ('degraded', True)):",
      '    H.SYS = Rec(fs)',
      "    ph = H.draft_phase(ctx, repo, 'ws/a', {'name': 'ws/a', 'commit': HEAD_SHA}, listed[3], dl, H.listed_sections(False))",
      "    got[name] = [ph.facts['state'], H.SYS.opened > 0, H.SYS.opened == H.SYS.closed]",
      'out(got)',
    ].join('\n');
    const o = t14unitJson<Record<string, [string, boolean, boolean]>>(h.home, body);
    expect(o).toEqual({ holder: ['holder', true, true], degraded: ['unreadable', true, true] });
  }, 60000);

  it('lie modes: a tagged symlink is never hashed but keeps its caveat; a tagged doc whose name is refused adds none', () => {
    const { wt } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}rlo-${String.fromCodePoint(0x202e)}.md`]: 'bidi\n' });
    t14fs.symlinkSync('a.md', t14path.join(wt, T14_S, 'l.md'));
    h.git(wt, 'add', `${T14_S}l.md`);
    h.git(wt, 'commit', '-m', 'a link');
    const head = h.git(wt, 'rev-parse', 'HEAD');
    h.git(wt, 'update-index', '--assume-unchanged', `${T14_S}l.md`);
    h.git(wt, 'update-index', '--skip-worktree', `${T14_S}rlo-${String.fromCodePoint(0x202e)}.md`);
    t14fs.unlinkSync(t14path.join(wt, T14_S, 'l.md'));
    t14fs.symlinkSync('elsewhere', t14path.join(wt, T14_S, 'l.md'));
    t14fs.writeFileSync(t14path.join(wt, T14_S, `rlo-${String.fromCodePoint(0x202e)}.md`), 'edited\n');
    const o = t14phase({ served: head });
    expect(o.rows).toEqual({});
    expect(o.facts).toMatchObject({ state: 'holder', caveats: ['assume-unchanged', ...t14hostFilterCaveat(h.home)] });
    expect(o.unlisted).toEqual({});
  }, 60000);

  it('row 40: 1001 hidden (assume-unchanged) edits are too-many {count, bytes}; CONTROL: 1000 are listed', () => {
    const files: Record<string, string> = {};
    const names: string[] = [];
    for (let i = 0; i < 1001; i++) {
      const rel = `${T14_S}l${String(i).padStart(4, '0')}.md`;
      files[rel] = 'x\n';
      names.push(rel);
    }
    const { wt, head } = t14holder(files);
    h.git(wt, 'update-index', '--assume-unchanged', ...names);
    for (const rel of names.slice(0, 1000)) t14fs.writeFileSync(t14path.join(wt, rel), 'z\n');
    const ok = t14phase({ served: head });
    expect(ok.facts).toMatchObject({ state: 'holder', caveats: ['assume-unchanged', ...t14hostFilterCaveat(h.home)] });
    expect(Object.keys(ok.rows)).toHaveLength(1000);
    t14fs.writeFileSync(t14path.join(wt, names[1000]!), 'z\n');
    const over = t14phase({ served: head });
    expect(over.facts).toEqual({ state: 'too-many', branch: 'ws/a', worktree: wt, count: 1001, bytes: 2002 });
    expect(over.rows).toEqual({});
  }, 180000);

  it('unlisted counts only paths NEW in W: a refused tracked doc is not counted, a refused nested repo is', () => {
    const bidi = String.fromCodePoint(0x202e);
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}rlo-${bidi}.md`]: 'bidi\n' });
    t14fs.writeFileSync(t14path.join(wt, T14_S, `rlo-${bidi}.md`), 'a longer edit\n');
    h.git(wt, 'init', '-q', t14path.join(wt, T14_S, `nest${bidi}dir`));
    t14fs.writeFileSync(t14path.join(wt, T14_S, `nest${bidi}dir`, 'x.md'), 'x\n');
    const o = t14phase({ served: head });
    expect(o.rows).toEqual({});
    expect(o.unlisted).toEqual({ 'unsafe-char': 1 });
    expect(o.facts).toMatchObject({ state: 'holder', opaque: [] });
  }, 60000);

  it('parse_ls_files keeps the first stage of a path and only whole records, and refuses a record of another shape (pure)', () => {
    const got = t14unitJson<{ parsed: Record<string, string[]>; refused: string }>(h.home, [
      "a, b, c = b'a' * 40, b'b' * 40, b'c' * 40",
      "buf = (b'H 100644 ' + a + b' 0\\tdocs/x y.md\\0' + b'S 100644 ' + b + b' 1\\tdocs/u.md\\0' +",
      "       b'S 100644 ' + c + b' 2\\tdocs/u.md\\0' + b'h 120000 ' + a + b' 0\\tdocs/cut')",
      "parsed = H.parse_ls_files(buf)",
      "try:",
      "    H.parse_ls_files(b'junk\\0')",
      "    refused = 'accepted'",
      "except H.DraftUnreadable as e:",
      "    refused = e.step + ':' + e.detail",
      "out({'parsed': dict((p.decode(), list(v)) for p, v in parsed.items()), 'refused': refused})",
    ].join('\n'));
    expect(got.parsed).toEqual({
      'docs/x y.md': ['H', '100644', 'a'.repeat(40), '0'],
      'docs/u.md': ['S', '100644', 'b'.repeat(40), '1'],
    });
    expect(got.refused).toBe('ls-files:unexpected-record');
  });

  it('draft_facts: a read that fails is unreadable with its errno; a file that outgrew the ceiling or the budget while read is refused', () => {
    const { wt } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const got = t14unitJson<unknown[]>(h.home, [
      'import errno, os',
      `wfd = os.open(${t14q(wt)}, os.O_RDONLY | os.O_DIRECTORY)`,
      'st = os.fstat(wfd)',
      "trusted = H.Trusted('w', 'x', wfd, st.st_dev, st.st_ino)",
      `REL = ${t14q(`${T14_S}a.md`)}`,
      'class ReadFails(H.Sys):',
      '    def read(self, fd, n):',
      "        raise OSError(errno.EIO, 'io')",
      'class Grows(H.Sys):',
      '    def read(self, fd, n):',
      "        return b'x' * n",
      'res = []',
      'H.SYS = ReadFails()',
      "res.append(H.draft_facts(trusted, REL, H.HashBudget(10 ** 6), 'sha1'))",
      "os.environ['CCD_DOCS_MAX_FILE_BYTES'] = '10'",
      'H.SYS = Grows()',
      "res.append(H.draft_facts(trusted, REL, H.HashBudget(10 ** 6), 'sha1'))",
      "del os.environ['CCD_DOCS_MAX_FILE_BYTES']",
      'try:',
      "    H.draft_facts(trusted, REL, H.HashBudget(5), 'sha1')",
      "    res.append('accepted')",
      'except H.DraftBudgetSpent:',
      "    res.append('budget-spent')",
      'out(res)',
    ].join('\n'));
    expect(got).toEqual([
      [{ kind: 'unreadable', size: null, fp: null, errno: 'EIO' }, null],
      [{ kind: 'file', size: 11, fp: null, mtimeNs: T14_MTIME }, null],
      'budget-spent',
    ]);
  }, 60000);

  it('walk_leaf: ENXIO is special, a failing fstat is unreadable, and a missing middle directory is absent', () => {
    const { wt } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const got = t14unitJson<unknown[][]>(h.home, [
      'import errno, os',
      `wfd = os.open(${t14q(wt)}, os.O_RDONLY | os.O_DIRECTORY)`,
      'dev = os.fstat(wfd).st_dev',
      'def walk(rel):',
      '    fd, kind, err, st = H.walk_leaf(wfd, rel, dev)',
      '    if fd is not None:',
      '        os.close(fd)',
      '    return [kind, err]',
      `A = ${t14q(`${T14_S}a.md`)}`,
      'class Socket(H.Sys):',
      '    def open(self, path, flags, dir_fd=None):',
      "        if path == 'a.md':",
      "            raise OSError(errno.ENXIO, 'no such device or address')",
      '        return H.Sys.open(self, path, flags, dir_fd=dir_fd)',
      'class NoFstat(H.Sys):',
      '    def fstat(self, fd):',
      "        raise OSError(errno.EIO, 'io')",
      'rows = []',
      'H.SYS = Socket()',
      'rows.append(walk(A))',
      'H.SYS = NoFstat()',
      'rows.append(walk(A))',
      'H.SYS = H.Sys()',
      "rows.append(walk('docs/nothere/x.md'))",
      'out(rows)',
    ].join('\n'));
    expect(got).toEqual([['special', null], ['unreadable', 'EIO'], ['absent', null]]);
  });

  it('lie modes: a doc staged, THEN tagged, then edited again is one status row {trust:status}, never hashed a second time', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n', [`${T14_S}b.md`]: 'bbbb\n' });
    // Staged bytes first, so status prints `1 M.` for the path; the tag then hides only the worktree side.
    t14fs.writeFileSync(t14path.join(wt, T14_S, 'a.md'), 'staged\n');
    t14fs.writeFileSync(t14path.join(wt, T14_S, 'b.md'), 'staged too\n');
    h.git(wt, 'add', `${T14_S}a.md`, `${T14_S}b.md`);
    h.git(wt, 'update-index', '--assume-unchanged', `${T14_S}a.md`);
    h.git(wt, 'update-index', '--skip-worktree', `${T14_S}b.md`);
    t14fs.writeFileSync(t14path.join(wt, T14_S, 'a.md'), 'edited again\n');
    t14fs.writeFileSync(t14path.join(wt, T14_S, 'b.md'), 'edited again, too\n');
    // CONTROL: status does print both paths, and ls-files -v shows both tags.
    expect(h.git(wt, 'status', '--porcelain', '--', 'docs').split('\n').sort()).toEqual([`M  ${T14_S}a.md`, `M  ${T14_S}b.md`]);
    expect(h.git(wt, 'ls-files', '-v', '--', `${T14_S}a.md`, `${T14_S}b.md`).split('\n').map((l) => l[0]).sort()).toEqual(['S', 'h']);
    const o = t14phase({ served: head });
    expect(o.rows).toEqual({
      'specs:a.md': t14row('modified', t14file('edited again\n')),
      'specs:b.md': t14row('modified', t14file('edited again, too\n')),
    });
    expect(Object.values(o.rows).filter((r) => r['trust'] === 'hash')).toEqual([]);
    expect(o.facts).toMatchObject({ state: 'holder', caveats: ['assume-unchanged', 'skip-worktree', ...t14hostFilterCaveat(h.home)] });
  }, 60000);

  it('opaque: a nested repo AT a section path is opaque as that section path (Decided item 13)', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const plans = t14path.join(wt, 'docs', 'superpowers', 'plans');
    t14fs.mkdirSync(plans, { recursive: true });
    h.git(wt, 'init', '-q', plans);
    t14fs.writeFileSync(t14path.join(plans, 'x.md'), 'x\n');
    expect(h.git(wt, 'status', '--porcelain', '--', 'docs')).toBe('?? docs/superpowers/plans/');
    const o = t14phase({ served: head });
    expect(o.rows).toEqual({});
    expect(o.facts).toMatchObject({ state: 'holder', opaque: ['docs/superpowers/plans'] });
  }, 60000);

  it('revert race: a regular file whose bytes equal a committed SYMLINK\'s target is a typechange, never dropped as reverted', () => {
    const { wt } = t14holder({ [`${T14_S}t.md`]: 't\n' });
    t14fs.symlinkSync('t.md', t14path.join(wt, T14_S, 'l.md'));
    h.git(wt, 'add', `${T14_S}l.md`);
    h.git(wt, 'commit', '-m', 'a link');
    const head = h.git(wt, 'rev-parse', 'HEAD');
    t14fs.unlinkSync(t14path.join(wt, T14_S, 'l.md'));
    t14fs.writeFileSync(t14path.join(wt, T14_S, 'l.md'), 't.md');
    // CONTROL: git calls it a typechange, and the regular file hashes to the symlink's own blob.
    expect(h.git(wt, 'status', '--porcelain', '--', 'docs')).toBe(`T ${T14_S}l.md`); // h.git trims the leading space of ` T`
    expect(h.git(wt, 'hash-object', `${T14_S}l.md`)).toBe(h.git(wt, 'rev-parse', `HEAD:${T14_S}l.md`));
    const o = t14phase({ served: head });
    expect(o.facts).toMatchObject({ state: 'holder', baseEqual: true });
    expect(o.rows).toEqual({ 'specs:l.md': t14row('typechange', t14file('t.md')) });
  }, 60000);

  it('a git spawn that fails (EMFILE, any of the phase\'s six calls) degrades the phase to unreadable and never raises', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    const body = [
      ...t14prelude(),
      `HEAD_SHA = ${t14q(head)}`,
      'listed = H.list_committed(repo, HEAD_SHA, dl, H.listed_sections(False))',
      'import errno',
      'class Fails(H.Sys):',
      '    def __init__(self, nth):',
      '        self.nth, self.n, self.opened, self.closed = nth, 0, 0, 0',
      '    def spawn(self, argv, *a, **k):',
      '        self.n += 1',
      '        if self.n == self.nth:',
      "            raise OSError(errno.EMFILE, 'Too many open files')",
      '        return H.Sys.spawn(self, argv, *a, **k)',
      '    def open(self, path, flags, dir_fd=None):',
      '        fd = H.Sys.open(self, path, flags, dir_fd=dir_fd)',
      '        self.opened += 1',
      '        return fd',
      '    def close(self, fd):',
      '        self.closed += 1',
      '        H.Sys.close(self, fd)',
      'got = []',
      'for nth in (1, 2, 3, 4, 5, 6, 7):',
      '    H.SYS = Fails(nth)',
      "    ph = H.draft_phase(ctx, repo, 'ws/a', {'name': 'ws/a', 'commit': HEAD_SHA}, listed[3], dl, H.listed_sections(False))",
      "    got.append([nth, ph.facts, len(ph.rows), ph.main is None, H.SYS.opened == H.SYS.closed])",
      'out(got)',
    ].join('\n');
    const got = t14unitJson<[number, Record<string, unknown>, number, boolean, boolean][]>(h.home, body);
    const head1 = 'spawn: Too many open files';
    const early = { state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list', detail: head1 };
    const late = { state: 'unreadable', branch: 'ws/a', worktree: wt, step: 'status', detail: head1 };
    expect(got.map(([n, f, rows, mainNone, closed]) => [n, f, rows, mainNone, closed])).toEqual([
      [1, early, 0, true, true],
      [2, early, 0, true, true],
      [3, late, 0, false, true],
      [4, late, 0, false, true],
      [5, late, 0, false, true],
      [6, late, 0, false, true],
      // CONTROL: the phase makes six spawns, so a fault on the seventh never fires.
      [7, expect.objectContaining({ state: 'holder' }), 0, false, true],
    ]);
  }, 120000);
});

// ---- docs W1a Task 15: docs-tree assembled, end to end through the dispatcher ----
// Spec 2026-10-01 section 2: (b) DocsTreeOk, (e) "Snapshot", (g) "The signal docs-tree reports", rows 11, 12,
// 16, 20, 23 and 64, and M6.8. Every case runs the SHIPPED verb, `bash ccd/ccd docs-tree ...`, in this file's
// fixture HOME `h`: the units above pin each phase precisely, and this block pins that the verb assembles them in
// the snapshot's order and that the line the agent would relay says what the units say. Fixture git runs through
// `h.git` (the real binary, the fixture identity), never the PATH recorder, so the recorder sees only the helper.
// The imports carry a `t15` alias because this block is appended below the file's own imports.
import * as t15fs from 'node:fs';
import * as t15path from 'node:path';
import { createHash as t15createHash } from 'node:crypto';
import { execFileSync as t15execFile } from 'node:child_process';
import {
  commitOn as t15commitOn, docsRepo as t15docsRepo, parseOneLine as t15parse,
  plantGitRecorder as t15recorder, runCcdDocs as t15runCcd,
} from './ccdDocsHelpers.js';
import { hostFilterCaveat as t15hostFilterCaveat, unitJson as t15unitJson } from './docsHelperPy.js';
import {
  DOCS_MAX_ENTRIES as T15_MAX_ENTRIES, DOCS_MAX_LISTING_WIRE_BYTES as T15_MAX_WIRE_BYTES,
} from '../../shared/docs.js';

const T15_SPECS = 'docs/superpowers/specs';
const T15_PLANS = 'docs/superpowers/plans';
/** demo's committed docs: two specs and a plan; product-design and conventions are absent at C. */
const T15_FILES: Record<string, string> = {
  [`${T15_SPECS}/a.md`]: '# A\n',
  [`${T15_SPECS}/b.md`]: '# B\n',
  [`${T15_PLANS}/p.md`]: '# P\n',
};
/** The holder on ws/a: one modified spec and one untracked spec. */
const T15_WT_A = '# A, edited in ws/a\n';
const T15_WT_NEW = '# New in ws/a\n';
/** The main checkout, on main: two modified docs and one untracked doc in a section absent at C. */
const T15_MAIN_B = '# B, edited on main\n';
const T15_MAIN_P = '# P, edited on main\n';
const T15_MAIN_C = '# C, new on main\n';
/** Subcommands a read verb must never run (row 16); `worktree` is allowed only as `worktree list`. */
const T15_FORBIDDEN = ['fetch', 'remote', 'gc', 'maintenance', 'update-ref', 'checkout', 'show', 'diff', 'archive'];

interface T15Entry {
  section: string; path: string;
  committed: { kind: string; blob: string; size: number | null } | null;
  draft: Record<string, unknown> | null;
}
interface T15Stamp { okAgeMs: number | null; attemptAgeMs: number; lastOutcome: string; okCommit: string | null }
interface T15Freshness {
  remote: string | null; trackedRef: string | null; stamp: T15Stamp | null;
  fetchHead: { ageMs: number; bytes: number } | null;
}
type T15Answer = Record<string, unknown> & {
  ok: boolean; ref: Record<string, unknown>; mainCheckout: Record<string, unknown>; entries: T15Entry[];
  drafts: Record<string, unknown>; freshness: T15Freshness;
};

const t15sha = (b: string): string => t15createHash('sha256').update(b).digest('hex');
/** A draft row for a regular file the snapshot read whole, as `status` classified it. */
const t15row = (state: string, body: string): Record<string, unknown> =>
  ({ state, kind: 'file', size: Buffer.byteLength(body), fp: t15sha(body), mtimeNs: T14_MTIME, trust: 'status' });
const t15write = (dir: string, rel: string, body: string): void => {
  t15fs.mkdirSync(t15path.dirname(t15path.join(dir, rel)), { recursive: true });
  t15fs.writeFileSync(t15path.join(dir, rel), body);
};
const t15key = (e: T15Entry): string => `${e.section}:${e.path}`;
/** The entries that carry a draft, as `<section>:<path>` -> the draft facts. */
const t15drafted = (t: T15Answer): Record<string, unknown> =>
  Object.fromEntries(t.entries.filter((e) => e.draft !== null).map((e) => [t15key(e), e.draft]));

/** `ccd docs-tree --project demo [args]` through the dispatcher: rc 0 and exactly one line, parsed. */
function t15tree(args: string[] = [], env: NodeJS.ProcessEnv = {}): T15Answer {
  return t15parse(t15runCcd(h, ['docs-tree', '--project', 'demo', ...args], env)) as T15Answer;
}

/** A recorded git argv with the runner's global options (`--no-pager`, `--no-optional-locks`, `-c k=v`,
 *  `-C dir`, and the draft phase's filter `-c` flags) stripped: the subcommand and its arguments. */
function t15sub(argv: string[]): string[] {
  let i = 0;
  while (i < argv.length) {
    const a = argv[i];
    if (a === '-c' || a === '-C') i += 2;
    else if (a === '--no-pager' || a === '--no-optional-locks') i += 1;
    else break;
  }
  return argv.slice(i);
}

/** Every entry under `dir`, by path relative to it, as `ino:mtimeNs:size` from an lstat. Two equal snapshots
 *  mean nothing under `dir` was created, removed, renamed or written in between. */
function t15snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (rel: string): void => {
    const st = t15fs.lstatSync(t15path.join(dir, rel), { bigint: true });
    out[rel] = `${st.ino}:${st.mtimeNs}:${st.size}`;
    if (st.isDirectory()) {
      for (const n of t15fs.readdirSync(t15path.join(dir, rel)).sort()) walk(rel === '' ? n : `${rel}/${n}`);
    }
  };
  walk('');
  return out;
}

/** demo with T15_FILES committed on main and pushed; a holder on ws/a at `$HOME/worktrees/demo/a` (ws-add's
 *  shape) with 2 drafts; and the main checkout, on main, with 3 dirty docs. No FETCH_HEAD anywhere. */
function t15fixture(): { main: string; wt: string } {
  const main = t15docsRepo(h, 'demo', T15_FILES);
  const wt = t15path.join(h.home, 'worktrees', 'demo', 'a');
  h.git(main, 'worktree', 'add', '-q', '-b', 'ws/a', wt);
  t15write(wt, `${T15_SPECS}/a.md`, T15_WT_A);
  t15write(wt, `${T15_SPECS}/new.md`, T15_WT_NEW);
  t15write(main, `${T15_SPECS}/b.md`, T15_MAIN_B);
  t15write(main, `${T15_PLANS}/p.md`, T15_MAIN_P);
  t15write(main, 'docs/conventions/c.md', T15_MAIN_C);
  t15fs.rmSync(t15path.join(main, '.git', 'FETCH_HEAD'), { force: true });
  return { main, wt };
}

/** docs-fetch's stamp path for `branch` in demo, computed by the SHIPPED helper's own `stamp_path` over the
 *  repository `discover` finds, so this file holds no second copy of the layout. */
function t15stampPath(branch: string): string {
  return t15unitJson<string>(h.home, [
    'import os',
    "HOME = os.environ['HOME']",
    "ctx = H.Ctx(verb='docs-tree', root=os.path.join(HOME, 'projects'), worktrees=os.path.join(HOME, 'worktrees'),",
    "            reg=os.path.join(HOME, '.cc-sessions'), t0=0)",
    "repo = H.discover(ctx, 'demo', H.Deadline(12))",
    `out(H.stamp_path(ctx.reg, repo.key, ${JSON.stringify(branch)}))`,
  ].join('\n'));
}

describe('docs-tree end to end (docs W1a Task 15)', () => {
  describe('the snapshot in both views (section 2 (d), (e))', () => {
    it('default view: origin/main is served, and the main checkout holding main gives n=3 drafted entries (the facts behind the hint)', () => {
      const { main } = t15fixture();
      const real = t15fs.realpathSync(main);
      const head = h.git(main, 'rev-parse', 'HEAD');
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({
        v: 1, verb: 'docs-tree', ok: true, project: 'demo',
        repo: { objectFormat: 'sha1', shallow: false }, github: { state: 'none' },
      });
      expect((t['repo'] as { key: string }).key).toMatch(/^[0-9a-f]{32}$/);
      expect(t.ref).toMatchObject({
        requested: null, served: 'refs/remotes/origin/main', name: 'main', side: 'origin', commit: head,
        via: 'default:origin-head', relation: 'equal',
      });
      expect(t.mainCheckout).toEqual({ path: real, branch: 'main', head });
      expect(t['sections']).toEqual([
        { slug: 'specs', path: 'docs/superpowers/specs', state: 'present', count: 2 },
        { slug: 'plans', path: 'docs/superpowers/plans', state: 'present', count: 1 },
        { slug: 'product-design', path: 'docs/product-design', state: 'absent', count: 0 },
        { slug: 'conventions', path: 'docs/conventions', state: 'absent', count: 0 },
        { slug: 'vision', path: 'docs/vision', state: 'absent', count: 0 },
        { slug: 'promise', path: 'docs/promise', state: 'absent', count: 0 },
      ]);
      expect(t.drafts).toEqual({
        state: 'holder', branch: 'main', worktree: { path: real, head, class: 'main' },
        baseEqual: true, base: null, caveats: t15hostFilterCaveat(h.home), opaque: [],
      });
      // Committed rows in SECTIONS order, the draft-only row where a listing puts it; ws/a's drafts are not
      // main's, so none of them is here.
      expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'plans:p.md', 'conventions:c.md']);
      expect(t15drafted(t)).toEqual({
        'specs:b.md': t15row('modified', T15_MAIN_B),
        'plans:p.md': t15row('modified', T15_MAIN_P),
        'conventions:c.md': t15row('untracked', T15_MAIN_C),
      });
      expect(t.entries.find((e) => t15key(e) === 'conventions:c.md')!.committed).toBeNull();
      expect(t.entries.find((e) => t15key(e) === 'specs:b.md')!.committed)
        .toEqual({ kind: 'file', blob: h.git(main, 'rev-parse', `HEAD:${T15_SPECS}/b.md`), size: 4 });
      expect(t['unlisted']).toEqual({ count: 0, byReason: {} });
      expect(t.freshness).toEqual({ remote: 'origin', trackedRef: 'refs/remotes/origin/main', stamp: null, fetchHead: null });
    });

    it('ref view --ref refs/heads/ws/a: the workspace holder overlays with baseEqual true, and mainCheckout is still M', () => {
      const { main, wt } = t15fixture();
      const head = h.git(wt, 'rev-parse', 'HEAD');
      const t = t15tree(['--ref', 'refs/heads/ws/a']);
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect(t.ref).toMatchObject({
        requested: 'refs/heads/ws/a', served: 'refs/heads/ws/a', name: 'ws/a', side: 'local', commit: head,
        via: 'qualified', relation: 'local-only', counterpart: null,
      });
      expect(t.drafts).toEqual({
        state: 'holder', branch: 'ws/a', worktree: { path: t15fs.realpathSync(wt), head, class: 'workspace' },
        baseEqual: true, base: null, caveats: t15hostFilterCaveat(h.home), opaque: [],
      });
      expect(t15drafted(t)).toEqual({
        'specs:a.md': t15row('modified', T15_WT_A),
        'specs:new.md': t15row('untracked', T15_WT_NEW),
      });
      // The draft-only row sorts into its section, by path bytes, not after every committed row.
      expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'specs:new.md', 'plans:p.md']);
      expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'main', head: h.git(main, 'rev-parse', 'HEAD') });
      expect(t.freshness).toMatchObject({ remote: 'origin', trackedRef: 'refs/remotes/origin/ws/a' });
    });

    it('local behind: --ref ws/a serves origin, and the holder reports baseEqual false with its base counts', () => {
      const { main, wt } = t15fixture();
      h.git(main, 'push', '-q', 'origin', 'ws/a');
      const local = h.git(main, 'rev-parse', 'refs/heads/ws/a');
      const ahead = t15commitOn(h, main, local, 'origin moved on');
      h.git(main, 'update-ref', 'refs/remotes/origin/ws/a', ahead);
      const t = t15tree(['--ref', 'ws/a']);
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect(t.ref).toMatchObject({
        requested: 'ws/a', served: 'refs/remotes/origin/ws/a', name: 'ws/a', side: 'origin', commit: ahead,
        via: 'origin', relation: 'local-behind',
        counterpart: { ref: 'refs/heads/ws/a', commit: local, ahead: 1, behind: 0, count: 'measured' },
      });
      expect(t.drafts).toEqual({
        state: 'holder', branch: 'ws/a', worktree: { path: t15fs.realpathSync(wt), head: local, class: 'workspace' },
        baseEqual: false, base: { ahead: 0, behind: 1, count: 'measured' }, caveats: t15hostFilterCaveat(h.home), opaque: [],
      });
      // Facts only: the drafts are still reported; whether they overlay is entryView's call, not ccd's.
      expect(Object.keys(t15drafted(t))).toEqual(['specs:a.md', 'specs:new.md']);
    });
  });

  it('unlisted sums the listing\'s refusals and the draft phase\'s, and neither refused name is listed', () => {
    // U+200B (Cf) in a committed name, U+202E (Cf) in an untracked one: both are unsafe-char.
    const main = t15docsRepo(h, 'demo', { ...T15_FILES, [`${T15_SPECS}/zw​.md`]: '# committed, refused\n' });
    t15write(main, `${T15_SPECS}/rtl‮.md`, '# untracked, refused\n');
    const t = t15tree();
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true, drafts: { state: 'holder' } });
    expect(t['unlisted']).toEqual({ count: 2, byReason: { 'unsafe-char': 2 } });
    expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'plans:p.md']);
  });

  it('github names the origin\'s GitHub slug, read once from remote.origin.url', () => {
    const main = h.makeGhRepo('demo', 'example-org/example-repo');
    const t = t15tree();
    expect(t, JSON.stringify(t)).toMatchObject({
      ok: true, github: { state: 'named', slug: 'example-org/example-repo' },
      ref: { served: 'refs/remotes/origin/main', commit: h.git(main, 'rev-parse', 'HEAD') },
      freshness: { remote: 'origin', trackedRef: 'refs/remotes/origin/main' },
    });
  });

  describe('mainCheckout: the first worktree record, or M itself when the list failed', () => {
    it('a --separate-git-dir checkout: path is the checkout, though git names its first record by the git dir', () => {
      const main = t15path.join(h.home, 'projects', 'demo');
      const sep = t15path.join(h.home, 'demo-git-dir');
      h.git(h.home, 'init', '-q', '-b', 'main', `--separate-git-dir=${sep}`, main);
      t15write(main, `${T15_SPECS}/a.md`, '# A\n');
      h.git(main, 'add', '-A');
      h.git(main, 'commit', '-q', '-m', 'docs');
      // CONTROL: the record's path is the git dir, so a mainCheckout that copied it would name no checkout.
      expect(h.git(main, 'worktree', 'list', '--porcelain').split('\n')[0]).toBe(`worktree ${t15fs.realpathSync(sep)}`);
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ref: { served: 'refs/heads/main', via: 'default:local-main' } });
      expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'main', head: h.git(main, 'rev-parse', 'HEAD') });
    });

    it('worktree list fails: drafts is unreadable {step:worktree-list}, and M answers for itself (rev-parse, symbolic-ref)', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      h.git(main, 'checkout', '-q', '-b', 'feat/x');
      const rec = t15recorder(h.home, { failWhen: ['worktree list'] });
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({
        ok: true, drafts: { state: 'unreadable', branch: 'main', worktree: null, step: 'worktree-list' },
      });
      expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'feat/x', head: h.git(main, 'rev-parse', 'HEAD') });
      const subs = rec.calls().map((c) => t15sub(c.argv));
      expect(subs).toContainEqual(['rev-parse', '--verify', '--end-of-options', 'HEAD']);
      expect(subs).toContainEqual(['symbolic-ref', '-q', 'HEAD']);
      // The committed listing still answers in full beside the degraded draft phase.
      expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'plans:p.md']);
    });

    it('an unborn HEAD in M answers repo-unreadable {step:main-checkout}: mainCheckout.head is a commit', () => {
      t15docsRepo(h, 'seed', T15_FILES);
      const main = t15path.join(h.home, 'projects', 'demo');
      h.git(h.home, 'init', '-q', '-b', 'main', main);
      h.git(main, 'remote', 'add', 'origin', t15path.join(h.home, 'origins', 'seed.git'));
      h.git(main, 'fetch', '-q', 'origin');
      h.git(main, 'remote', 'set-head', 'origin', '-a');
      // CONTROL: origin/main resolves, so the refusal is M's HEAD and not the ref.
      expect(h.git(main, 'rev-parse', 'refs/remotes/origin/main')).toMatch(/^[0-9a-f]{40}$/);
      const t = t15tree();
      expect(t).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'repo-unreadable', step: 'main-checkout' });
      expect(t).not.toHaveProperty('entries');
    });
  });

  describe('refs end to end (rows 20 and 23)', () => {
    it('row 20: with the main checkout on feat/x the default view still serves origin/main, and lists nothing of feat/x', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      const served = h.git(main, 'rev-parse', 'refs/remotes/origin/main');
      h.git(main, 'checkout', '-q', '-b', 'feat/x');
      t15write(main, `${T15_SPECS}/x.md`, '# X, only on feat/x\n');
      h.git(main, 'add', '-A');
      h.git(main, 'commit', '-q', '-m', 'feat/x only');
      const head = h.git(main, 'rev-parse', 'HEAD');
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect(t.ref).toMatchObject({ served: 'refs/remotes/origin/main', name: 'main', commit: served, via: 'default:origin-head' });
      expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'feat/x', head });
      expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'plans:p.md']);
      // Nobody holds main now, so the default view's draft facts are none.
      expect(t.drafts).toEqual({ state: 'none', branch: 'main', skipped: [] });
    });

    it('row 23: an unresolved ref answers ok:false with no listing at all', () => {
      t15docsRepo(h, 'demo', T15_FILES);
      const rec = t15recorder(h.home);
      const t = t15tree(['--ref', 'origin/gone']);
      expect(t).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'unresolved-ref' });
      expect(t['tried']).toEqual([
        { ref: 'refs/heads/origin/gone', result: 'absent' },
        { ref: 'refs/remotes/origin/origin/gone', result: 'absent' },
      ]);
      for (const k of ['entries', 'sections', 'drafts', 'mainCheckout', 'freshness']) expect(t).not.toHaveProperty(k);
      // Never a listing: no ls-tree ran, and no draft phase either.
      const subs = rec.calls().map((c) => t15sub(c.argv));
      expect(subs.length).toBeGreaterThan(0);
      expect(subs.filter((s) => ['ls-tree', 'worktree', 'status', 'ls-files'].includes(s[0] ?? ''))).toEqual([]);
    });
  });

  describe('git hygiene end to end (rows 11, 12, 16 and 64)', () => {
    it('row 11: GIT_DIR and GIT_CONFIG_PARAMETERS aimed at a decoy in the run env change nothing; demo is what is listed', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      const decoy = t15path.join(h.home, 'decoy');
      h.git(h.home, 'init', '-q', '-b', 'main', decoy);
      t15write(decoy, `${T15_SPECS}/decoy.md`, '# decoy\n');
      h.git(decoy, 'add', '-A');
      h.git(decoy, 'commit', '-q', '-m', 'decoy');
      const hostile = {
        GIT_DIR: t15path.join(decoy, '.git'),
        GIT_CONFIG_PARAMETERS: "'remote.origin.url=https://github.com/example-org/decoy'",
      };
      // CONTROL: under that env a plain git in demo reads the decoy, so the scrub is what the case below measures.
      expect(t15execFile('git', ['-C', main, 'ls-tree', '-r', '--name-only', 'HEAD'],
        { encoding: 'utf8', env: { ...process.env, HOME: h.home, ...hostile } })).toContain('decoy.md');
      const rec = t15recorder(h.home);
      const t = t15tree([], hostile);
      expect(t, JSON.stringify(t)).toMatchObject({
        ok: true, github: { state: 'none' }, ref: { commit: h.git(main, 'rev-parse', 'refs/remotes/origin/main') },
      });
      expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'specs:b.md', 'plans:p.md']);
      const calls = rec.calls();
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) {
        expect(c.env, c.argv.join(' ')).not.toHaveProperty('GIT_DIR');
        expect(c.env, c.argv.join(' ')).not.toHaveProperty('GIT_CONFIG_PARAMETERS');
      }
    });

    it('row 12: docs-tree on a holder with a touched doc writes nothing under .git, the index included (ctl: a plain status rewrites it)', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      // Stat-dirty, same bytes: exactly what an opportunistic index refresh would rewrite.
      const later = Math.floor(Date.now() / 1000) + 5;
      t15fs.utimesSync(t15path.join(main, T15_SPECS, 'a.md'), later, later);
      const gitDir = t15path.join(main, '.git');
      const index = t15path.join(gitDir, 'index');
      const before = t15snapshot(gitDir);
      const ix = t15fs.statSync(index, { bigint: true });
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true, drafts: { state: 'holder', worktree: { class: 'main' } } });
      expect(t15drafted(t)).toEqual({});
      const ix2 = t15fs.statSync(index, { bigint: true });
      expect([ix2.ino, ix2.mtimeNs]).toEqual([ix.ino, ix.mtimeNs]);
      expect(t15snapshot(gitDir)).toEqual(before);
      // CONTROL: the same status without --no-optional-locks takes the lock and writes a new index.
      h.git(main, 'status');
      expect(t15fs.statSync(index, { bigint: true }).ino).not.toBe(ix.ino);
    });

    it('rows 16 and 64: in both views the recorder sees no forbidden subcommand, and status ran with --no-ahead-behind', () => {
      t15fixture();
      const rec = t15recorder(h.home);
      for (const args of [[], ['--ref', 'refs/heads/ws/a']]) {
        rec.reset();
        const t = t15tree(args);
        expect(t, JSON.stringify(t)).toMatchObject({ ok: true, drafts: { state: 'holder' } });
        const calls = rec.calls().map((c) => c.argv);
        const subs = calls.map(t15sub);
        // The scan covered a whole verb: a listing and a holder snapshot ran.
        expect(subs.filter((s) => s[0] === 'ls-tree')).toHaveLength(1);
        expect(subs.filter((s) => s[0] === 'worktree')).toEqual([['worktree', 'list', '--porcelain', '-z']]);
        const status = subs.filter((s) => s[0] === 'status');
        expect(status.length).toBeGreaterThan(0);
        for (const s of status) expect(s).toContain('--no-ahead-behind');
        for (const s of subs) expect(T15_FORBIDDEN, s.join(' ')).not.toContain(s[0]);
        for (const argv of calls) {
          // Row 12's mechanism on every call the verb made: the read runner's prefix, --no-optional-locks included.
          expect(argv.slice(0, 2), argv.join(' ')).toEqual(['--no-pager', '--no-optional-locks']);
          expect(argv.filter((x) => x.startsWith('--textconv') || x.startsWith('--filters')), argv.join(' ')).toEqual([]);
        }
      }
    });
  });

  describe('the freshness signal (section 2 (g))', () => {
    it('with no origin: remote and trackedRef are null, and the local default branch is served', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      h.git(main, 'remote', 'remove', 'origin');
      t15fs.rmSync(t15path.join(main, '.git', 'FETCH_HEAD'), { force: true });
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true, github: { state: 'none' } });
      expect(t.ref).toMatchObject({ served: 'refs/heads/main', side: 'local', via: 'default:local-main' });
      expect(t.freshness).toEqual({ remote: null, trackedRef: null, stamp: null, fetchHead: null });
    });

    it('a planted stamp gives ages on the fleet clock, FETCH_HEAD gives {ageMs, bytes}, and a stamp naming another branch is none', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      const okCommit = h.git(main, 'rev-parse', 'refs/remotes/origin/main');
      const stampFile = t15stampPath('main');
      const t0 = Date.now();
      const attemptMs = t0 - 5000;
      const okMs = t0 - 7000;
      t15fs.mkdirSync(t15path.dirname(stampFile), { recursive: true });
      t15fs.writeFileSync(stampFile, JSON.stringify({ v: 1, branch: 'main', attemptMs, lastOutcome: 'ok', okMs, okCommit }));
      const fetchHead = t15path.join(main, '.git', 'FETCH_HEAD');
      const fetchHeadBody = `${okCommit}\t\tbranch 'main' of example-origin\n`;
      t15fs.writeFileSync(fetchHead, fetchHeadBody);
      const fetchHeadS = Math.floor(t0 / 1000) - 30;
      t15fs.utimesSync(fetchHead, fetchHeadS, fetchHeadS);
      const t = t15tree();
      const t1 = Date.now();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      const f = t.freshness;
      expect(f).toMatchObject({ remote: 'origin', trackedRef: 'refs/remotes/origin/main' });
      expect(f.stamp).toMatchObject({ lastOutcome: 'ok', okCommit });
      // ccd's clock read lies between t0 and t1, so each age lies between its two bounds.
      expect(f.stamp!.attemptAgeMs).toBeGreaterThanOrEqual(t0 - attemptMs);
      expect(f.stamp!.attemptAgeMs).toBeLessThanOrEqual(t1 - attemptMs);
      expect(f.stamp!.okAgeMs!).toBeGreaterThanOrEqual(t0 - okMs);
      expect(f.stamp!.okAgeMs!).toBeLessThanOrEqual(t1 - okMs);
      expect(f.fetchHead).toMatchObject({ bytes: Buffer.byteLength(fetchHeadBody) });
      expect(f.fetchHead!.ageMs).toBeGreaterThanOrEqual(t0 - fetchHeadS * 1000);
      expect(f.fetchHead!.ageMs).toBeLessThanOrEqual(t1 - fetchHeadS * 1000);
      // The same path holding another branch's stamp is not main's stamp.
      t15fs.writeFileSync(stampFile, JSON.stringify({ v: 1, branch: 'other', attemptMs, lastOutcome: 'ok', okMs, okCommit }));
      expect(t15tree().freshness.stamp).toBeNull();
    });

    it('a FETCH_HEAD that is a symlink is not git\'s file: fetchHead is null and the link is never followed', () => {
      const main = t15docsRepo(h, 'demo', T15_FILES);
      const target = t15path.join(h.home, 'not-a-fetch-head');
      t15fs.writeFileSync(target, 'seven b');
      const fetchHead = t15path.join(main, '.git', 'FETCH_HEAD');
      t15fs.rmSync(fetchHead, { force: true });
      t15fs.symlinkSync(target, fetchHead);
      const t = t15tree();
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect(t.freshness.fetchHead).toBeNull();
    });
  });

  // PATH_MAX is 1024 on macOS; the fixture's absolute path exceeds it (ENAMETOOLONG). The framed bound is pinned
  // platform-independently by the T10 unit at M6.8 above (ccd-docs-tree.test.ts) and T11's in ccd-docs-index.test.ts.
  it.skipIf(process.platform === 'darwin')('M6.8: about 1000 committed docs with ~1000-byte paths frame past 1 MiB, under the entry cap: too-many-entries {count, bytes}', () => {
    const main = h.makeRepo('demo');
    const dir = `${T15_SPECS}/${'a'.repeat(250)}/${'b'.repeat(250)}/${'c'.repeat(250)}`;
    for (let i = 0; i < 1000; i += 1) t15write(main, `${dir}/${String(i).padStart(4, '0')}${'d'.repeat(240)}.md`, `${i}\n`);
    h.git(main, 'add', '-A');
    h.git(main, 'commit', '-q', '-m', 'long paths');
    h.git(main, 'push', '-q', 'origin', 'main');
    const t = t15tree();
    expect(t).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'too-many-entries', count: 1000 });
    expect(t).not.toHaveProperty('entries');
    expect(t['count'] as number).toBeLessThanOrEqual(T15_MAX_ENTRIES);
    expect(t['bytes'] as number).toBeGreaterThan(T15_MAX_WIRE_BYTES);
  });
});

// ---- docs W1a Task 15: the guards the brief's "Decided here" list names (controller ruling T15, G8) ----
// Each case below goes red when ONE named line of `verb_tree`'s section is deleted: the guard it pins is quoted in
// its title. They reuse the block above's helpers; the ones that need a python object call the SHIPPED helper as a
// module (`unitJson`), and the rest run the shipped verb through the dispatcher.
describe('docs-tree end to end: the guards of "Decided here" (docs W1a Task 15)', () => {
  /** `H.tree_main_checkout(repo, <rec>, dl)` over demo, answered as `{word, ctx}` for a Fail or `{ok}`. */
  function t15mainCheckout(rec: string): { word?: string; ctx?: Record<string, unknown>; ok?: Record<string, unknown> } {
    return t15unitJson(h.home, [
      'import os',
      "HOME = os.environ['HOME']",
      "ctx = H.Ctx(verb='docs-tree', root=os.path.join(HOME, 'projects'), worktrees=os.path.join(HOME, 'worktrees'),",
      "            reg=os.path.join(HOME, '.cc-sessions'), t0=0)",
      "repo = H.discover(ctx, 'demo', H.Deadline(12))",
      'try:',
      `    out({'ok': H.tree_main_checkout(repo, ${rec}, H.Deadline(12))})`,
      'except H.Fail as f:',
      "    out({'word': f.word, 'ctx': f.ctx})",
    ].join('\n'));
  }

  it('a branch name that is not strict UTF-8 answers repo-unreadable {step:main-checkout}: the wire is strict UTF-8', () => {
    t15docsRepo(h, 'demo', T15_FILES);
    // `\\udcff` is python's escape: what surrogateescape makes of a lone 0xff byte in a branch name.
    const a = t15mainCheckout("{'head': '1' * 40, 'branch': 'refs/heads/feat/\\udcff'}");
    expect(a).toEqual({ word: 'repo-unreadable', ctx: { step: 'main-checkout', detail: 'the branch name is not UTF-8' } });
    // CONTROL: the same record with a UTF-8 name answers a mainCheckout.
    expect(t15mainCheckout("{'head': '1' * 40, 'branch': 'refs/heads/feat/x'}").ok).toMatchObject({ branch: 'feat/x', head: '1'.repeat(40) });
  });

  it('a detached HEAD in M answers mainCheckout.branch null, not a refname and not a failure', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    h.git(main, 'checkout', '-q', '--detach');
    const head = h.git(main, 'rev-parse', 'HEAD');
    const t = t15tree();
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: null, head });
  });

  it('symbolic-ref answering rc 128 (not 1) with the list failed is repo-unreadable {step:main-checkout}', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    t15recorder(h.home, { failWhen: ['worktree list', 'symbolic-ref -q HEAD'] });
    const t = t15tree();
    expect(t).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'repo-unreadable', step: 'main-checkout' });
    expect(t['stderrHead']).toContain('planted failure');
    expect(t).not.toHaveProperty('entries');
    // CONTROL: the same repository, with only the list failing, answers (rc 0 from symbolic-ref).
    t15recorder(h.home, { failWhen: ['worktree list'] });
    expect(t15tree().mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'main', head: h.git(main, 'rev-parse', 'HEAD') });
  });

  it('an unborn HEAD in M with the list failed is refused by tree_head_of_m itself (rev-parse rc, with stderrHead)', () => {
    t15docsRepo(h, 'seed', T15_FILES);
    const main = t15path.join(h.home, 'projects', 'demo');
    h.git(h.home, 'init', '-q', '-b', 'main', main);
    h.git(main, 'remote', 'add', 'origin', t15path.join(h.home, 'origins', 'seed.git'));
    h.git(main, 'fetch', '-q', 'origin');
    h.git(main, 'remote', 'set-head', 'origin', '-a');
    t15recorder(h.home, { failWhen: ['worktree list'] });
    const t = t15tree();
    expect(t).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'repo-unreadable', step: 'main-checkout' });
    // rev-parse's own refusal carries its stderr; tree_main_checkout's later unborn check carries `detail` instead,
    // so the two refusals are told apart and the first one cannot be deleted unseen.
    expect(t).toHaveProperty('stderrHead');
    expect(t).not.toHaveProperty('detail');
  });

  it('a FETCH_HEAD whose mtime is ahead of the fleet clock reads as age 0, never negative', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    const fetchHead = t15path.join(main, '.git', 'FETCH_HEAD');
    t15fs.writeFileSync(fetchHead, 'abc\n');
    const ahead = Math.floor(Date.now() / 1000) + 3600;
    t15fs.utimesSync(fetchHead, ahead, ahead);
    const t = t15tree();
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect(t.freshness.fetchHead).toEqual({ ageMs: 0, bytes: 4 });
  });

  it('a FIFO or a directory at FETCH_HEAD is not git\'s file: fetchHead is null, and the verb does not hang on the FIFO', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    const fetchHead = t15path.join(main, '.git', 'FETCH_HEAD');
    t15fs.rmSync(fetchHead, { force: true });
    t15execFile('mkfifo', [fetchHead]);
    expect(t15fs.lstatSync(fetchHead).isFIFO()).toBe(true);
    const viaFifo = t15tree();
    expect(viaFifo, JSON.stringify(viaFifo)).toMatchObject({ ok: true });
    expect(viaFifo.freshness.fetchHead).toBeNull();
    t15fs.rmSync(fetchHead, { force: true });
    t15fs.mkdirSync(fetchHead);
    const viaDir = t15tree();
    expect(viaDir, JSON.stringify(viaDir)).toMatchObject({ ok: true });
    expect(viaDir.freshness.fetchHead).toBeNull();
  });

  it('a stamp is reported while remote is null: facts only, the origin\'s absence does not hide it', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    const okCommit = h.git(main, 'rev-parse', 'refs/heads/main');
    h.git(main, 'remote', 'remove', 'origin');
    t15fs.rmSync(t15path.join(main, '.git', 'FETCH_HEAD'), { force: true });
    const stampFile = t15stampPath('main');
    const now = Date.now();
    t15fs.mkdirSync(t15path.dirname(stampFile), { recursive: true });
    t15fs.writeFileSync(stampFile, JSON.stringify({ v: 1, branch: 'main', attemptMs: now - 5000, lastOutcome: 'ok', okMs: now - 7000, okCommit }));
    const t = t15tree();
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect(t.freshness).toMatchObject({ remote: null, trackedRef: null, fetchHead: null });
    expect(t.freshness.stamp).toMatchObject({ lastOutcome: 'ok', okCommit });
  });
});

// ---- docs W1 final review (contract F1, security SEC-2; D-4164): the draft phase is held to the deadline ----
// §2 (d): "The draft phase degrades; it never fails the tree." Each unit runs the SHIPPED verb through the helper's
// own `run` with `H.SYS` swapped for a `Sys` whose clock jumps forward after one named git call, so the deadline is
// spent exactly where the case says, with no sleep. Each goes red when the guard its title quotes is reverted.
describe('docs-tree: a spent deadline degrades the drafts, never the tree (D-4164)', () => {
  /** `H.run(['docs-tree', ..., '--project', 'demo'])` under `pre` (a `Sys` swap), as its parsed line. */
  const d4164Tree = (pre: string[]): T15Answer => t15unitJson<T15Answer>(h.home, [
    'import json',
    'import os',
    ...pre,
    "HOME = os.environ['HOME']",
    "argv = ['docs-tree', os.path.join(HOME, 'projects'), os.path.join(HOME, 'worktrees'),",
    "        os.path.join(HOME, '.cc-sessions'), '--project', 'demo']",
    "out(json.loads(H.run(argv).decode('utf-8')))",
  ].join('\n'));
  /** A `Sys` whose clock jumps `after` seconds forward once a git call holding the token `token` returns. With
   *  `spend`, a call holding `spend` runs nothing and consumes its whole bound, as a hung call killed at it does. */
  const d4164Clock = (token: string, after: number, spend: string | null = null): string[] => [
    'class Clock(H.Sys):',
    '    skew = 0.0',
    '    def monotonic(self):',
    '        return H.Sys.monotonic(self) + self.skew',
    '    def spawn(self, argv, env, cwd, timeout_s, stdout_cap, stdin=None):',
    `        if ${spend === null ? 'None' : JSON.stringify(spend)} in argv:`,
    '            self.skew += timeout_s',
    "            return H.Spawned(None, b'', b'', True, False)",
    '        r = H.Sys.spawn(self, argv, env, cwd, timeout_s, stdout_cap, stdin)',
    `        if ${JSON.stringify(token)} in argv:`,
    `            self.skew += ${after}`,
    '        return r',
    'H.SYS = Clock()',
  ];
  const ENTRIES = ['specs:a.md', 'specs:b.md', 'plans:p.md'];

  it('`url = origin_url(repo, dl)` runs before the draft phase: a deadline spent after status answers ok, drafts unreadable', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    const t = d4164Tree(d4164Clock('status', 30));
    expect(t, JSON.stringify(t)).toMatchObject({
      ok: true, drafts: { state: 'unreadable', branch: 'main', step: 'ls-files', detail: 'timeout' },
      freshness: { remote: 'origin', trackedRef: 'refs/remotes/origin/main' },
    });
    expect(t.entries.map(t15key)).toEqual(ENTRIES);
    expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'main', head: h.git(main, 'rev-parse', 'HEAD') });
  });

  it('`raise DraftUnreadable(\'status\', \'timeout\')`: the status-listed reads stop at a spent deadline', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    t15write(main, `${T15_SPECS}/a.md`, '# A, edited on main\n');
    const t = d4164Tree(d4164Clock('ls-files', 30));
    expect(t, JSON.stringify(t)).toMatchObject({
      ok: true, drafts: { state: 'unreadable', branch: 'main', step: 'status', detail: 'timeout' },
    });
    expect(t.entries.map(t15key)).toEqual(ENTRIES);
    expect(t15drafted(t)).toEqual({});
  });

  it('`raise DraftUnreadable(\'ls-files\', \'timeout\')`: the lie-mode reads stop at a spent deadline', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    h.git(main, 'update-index', '--assume-unchanged', `${T15_SPECS}/a.md`);
    t15write(main, `${T15_SPECS}/a.md`, '# A, hidden from status\n');
    // CONTROL: status does not list it, so only the lie-mode loop reaches it.
    expect(h.git(main, 'status', '--porcelain')).toBe('');
    const t = d4164Tree(d4164Clock('ls-files', 30));
    expect(t, JSON.stringify(t)).toMatchObject({
      ok: true, drafts: { state: 'unreadable', branch: 'main', step: 'ls-files', detail: 'timeout' },
    });
    expect(t.entries.map(t15key)).toEqual(ENTRIES);
  });

  it('`dl.shortened(TREE_TAIL_RESERVE_S)`: a worktree list that spends the phase leaves mainCheckout\'s fallback its tail', () => {
    const main = t15docsRepo(h, 'demo', T15_FILES);
    // ls-tree takes 5 s of the 12, then `worktree list` runs to its whole bound and is killed.
    const t = d4164Tree(d4164Clock('ls-tree', 5, 'worktree'));
    expect(t, JSON.stringify(t)).toMatchObject({
      ok: true, drafts: { state: 'unreadable', branch: 'main', worktree: null, step: 'worktree-list', detail: 'timeout' },
    });
    expect(t.entries.map(t15key)).toEqual(ENTRIES);
    expect(t.mainCheckout).toEqual({ path: t15fs.realpathSync(main), branch: 'main', head: h.git(main, 'rev-parse', 'HEAD') });
  });

  it('`if len(entries) > DOCS_MAX_ENTRIES`: a listing over the cap answers too-many-entries with zero draft-phase calls (ctl: 5000)', () => {
    const main = h.makeRepo('demo');
    const blob = blobT10(h, main, 'x\n');
    const rows = (n: number): RowT10[] => Array.from({ length: n }, (_v, i) => ['100644', blob, `${T15_SPECS}/f${i}.md`] as const);
    const subsOf = (calls: { argv: string[] }[]): string[] => calls.map((c) => t15sub(c.argv).slice(0, 2).join(' '));
    const DRAFT_SUBS = ['worktree list', 'status --porcelain=v2', 'ls-files -z'];

    h.git(main, 'update-ref', 'refs/remotes/origin/main', commitRowsT10(h, main, rows(5001)));
    const rec = t15recorder(h.home);
    const over = t15tree();
    expect(over).toMatchObject({ v: 1, verb: 'docs-tree', ok: false, failure: 'too-many-entries', count: 5001 });
    expect(over).not.toHaveProperty('entries');
    expect(subsOf(rec.calls()).filter((s) => DRAFT_SUBS.includes(s))).toEqual([]);
    expect(subsOf(rec.calls())).toContain('ls-tree -r');

    // CONTROL: at the cap the same verb runs the draft phase, so the recorder does see those calls.
    h.git(main, 'update-ref', 'refs/remotes/origin/main', commitRowsT10(h, main, rows(5000)));
    rec.reset();
    const at = t15tree();
    expect(at.ok, JSON.stringify(at).slice(0, 300)).toBe(true);
    expect(subsOf(rec.calls())).toContain('worktree list');
  }, 120000);
});

// ---------------------------------------------------------------------------------------------------------------
// Row 64 on Darwin, replayed on Linux (centralised update wave 20, stable blocker B2). On macOS the overflow row 64
// above read `unreadable`, never `too-many`: Sys._stop's first killpg(SIGTERM) met EPERM and raised before Spawned
// returned. Darwin answers EPERM, not ESRCH, while every member of the group is a zombie, and a git that has exited
// but is not yet reaped is one; Linux signals that group with rc 0, so row 64 is green here and only the macOS leg
// can see it. These units replay Darwin's answer through the helper's own seam: the helper's `os` is the unit's
// `os`, so the unit swaps `os.killpg` for one that reads the group's members from /proc and answers as XNU's
// killpg does (no member: ESRCH; every member a zombie: EPERM; else the real call). Linux only (/proc); row 64
// itself is the macOS proof, its assertions unchanged (since the 2026-10-18 follow-up its first one carries the whole
// facts as its message, D-5336). Its first answer, and case 2's racing kill, each wait (bounded)
// for the leader to be a zombie, so a zombie leader at the first signal is a fact of each run, not a race won. Every
// answer is logged to $HOME/killpg.log, so a green row shows that the EPERM was met. Cases 5 and 6 (the follow-up)
// replay Darwin's other EPERM, for a leader that is still alive and exiting at the SIGTERM.
import { REAL_GIT as t20realGit } from './ccdDocsHelpers.js';
import { harnessBin as t20bin } from './ccdWsHelpers.js';

const T20_DARWIN_KILLPG: string[] = [
  'import errno as _t20_errno',
  'import os as _t20_os',
  'import time as _t20_time',
  '_t20_real = _t20_os.killpg',
  '_t20_log = _t20_os.path.join(_t20_os.environ["HOME"], "killpg.log")',
  'def _t20_members(pgid):',
  '    got = []',
  '    for d in _t20_os.listdir("/proc"):',
  '        if d.isdigit():',
  '            try:',
  '                with open("/proc/" + d + "/stat") as f:',
  '                    s = f.read()',
  '            except OSError:',
  '                continue',
  '            rest = s[s.rindex(")") + 2:].split()',
  '            if int(rest[2]) == pgid:',
  '                got.append(rest[0])',
  '    return got',
  'def _t20_answer(sig, word):',
  '    with open(_t20_log, "a") as f:',
  '        f.write("%d %s\\n" % (sig, word))',
  'def _t20_await_zombie(pgid):',
  '    end = _t20_time.monotonic() + 5',
  '    while _t20_time.monotonic() < end and "Z" not in _t20_members(pgid):',
  '        _t20_time.sleep(0.01)',
  'def _t20_killpg(pgid, sig):',
  '    if not _t20_os.path.exists(_t20_log):',
  '        _t20_await_zombie(pgid)',
  '    m = _t20_members(pgid)',
  '    if not m:',
  '        _t20_answer(sig, "ESRCH")',
  '        raise OSError(_t20_errno.ESRCH, "No such process")',
  '    if all(st == "Z" for st in m):',
  '        _t20_answer(sig, "EPERM")',
  '        raise OSError(_t20_errno.EPERM, "Operation not permitted")',
  '    _t20_answer(sig, "ok")',
  '    return _t20_real(pgid, sig)',
  '_t20_os.killpg = _t20_killpg',
];
const t20log = (): string[] => {
  const p = t14path.join(h.home, 'killpg.log');
  return t14fs.existsSync(p) ? t14fs.readFileSync(p, 'utf8').trim().split('\n') : [];
};

/** Darwin's other EPERM, measured by the B2 probe in `platform-hazards.test.ts` on macOS 26.6.2 (follow-up
 *  2026-10-18, D-5338): killpg also answers EPERM while the leader is still EXITING, before a wait can reap it (36 of
 *  40 overflowed `git status` stops; a non-reaping waitid said "not exited", and each leader was reapable 0.6 to
 *  3.8 ms later). The replay: the first answer is EPERM with nothing signalled, it logs the leader's /proc state (a
 *  live one, so poll() is None at that EPERM), and it releases the lingering leader, which then exits on its own.
 *  Every later answer is `T20_DARWIN_KILLPG`'s. */
const t20exiting = (release: string): string[] => [
  `_t20_release = ${JSON.stringify(release)}`,
  'def _t20_state(pid):',
  '    try:',
  '        with open("/proc/%d/stat" % pid) as f:',
  '            s = f.read()',
  '    except OSError:',
  '        return "gone"',
  '    return s[s.rindex(")") + 2:].split()[0]',
  'def _t20_exiting(pgid, sig):',
  '    _t20_answer(sig, "EPERM leader=" + _t20_state(pgid))',
  '    _t20_os.killpg = _t20_killpg',
  '    open(_t20_release, "w").close()',
  '    raise OSError(_t20_errno.EPERM, "Operation not permitted")',
  '_t20_os.killpg = _t20_exiting',
];
/** A PATH git whose `status` answers in full, then lingers, alive and unreaped, until `release` exists (bounded at
 *  10 s), so the overflow's SIGTERM meets a leader that has not exited. Every other call is the real git. */
function t20lingeringGit(release: string): void {
  const q = (v: string): string => `'${v.replace(/'/g, "'\\''")}'`;
  t14fs.writeFileSync(t14path.join(t20bin(h.home), 'git'), [
    '#!/bin/sh',
    'case " $* " in',
    '  *" status "*)',
    `    ${q(t20realGit)} "$@"; rc=$?`,
    '    i=0',
    `    while [ ! -e ${q(release)} ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i + 1)); done`,
    '    exit $rc ;;',
    'esac',
    `exec ${q(t20realGit)} "$@"`,
    '',
  ].join('\n'), { mode: 0o755 });
}

describe.skipIf(process.platform !== 'linux')('row 64 on Darwin: killpg answers EPERM for a group of zombies, and for a leader still exiting (wave 20, B2)', () => {
  it('row 64, Darwin answer injected: a status overflow whose git exited unreaped is too-many, never unreadable', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    for (let i = 0; i < 20; i++) t14fs.writeFileSync(t14path.join(wt, T14_S, `long-name-${i}-${'x'.repeat(40)}.md`), 'n\n');
    const o = t14phase({ served: head, kw: 'stdout_cap=200', pre: T20_DARWIN_KILLPG });
    expect(o.facts).toMatchObject({ state: 'too-many', branch: 'ws/a', worktree: wt });
    expect(o.facts['bytes']).toBe(200);
    expect(o.entries).toBe(1);
    // Non-vacuity: the stop met Darwin's EPERM first, then found the group empty.
    expect(t20log()).toEqual(['15 EPERM', '0 ESRCH']);
  }, 60000);

  it('_stop: a leader that is an unreaped zombie at the first signal, whether it exited on its own or was killed as that signal was sent, is reaped and the call returns', () => {
    const got = unitJson<Record<string, unknown>>(h.home, [
      ...T20_DARWIN_KILLPG,
      'import signal, subprocess',
      'res = {}',
      "p = subprocess.Popen(['true'], start_new_session=True)",
      'H.SYS._stop(p)',
      "res['exited'] = p.returncode",
      "q = subprocess.Popen(['sleep', '30'], start_new_session=True)",
      'def _t20_racing(pgid, sig):',
      '    _t20_real(pgid, signal.SIGKILL)   # the leader dies after the stop began, before this signal lands',
      '    _t20_await_zombie(pgid)',
      '    _t20_os.killpg = _t20_killpg',
      '    return _t20_killpg(pgid, sig)',
      '_t20_os.killpg = _t20_racing',
      'H.SYS._stop(q)',
      "res['raced'] = q.returncode",
      'out(res)',
    ].join('\n'), { timeoutMs: 60_000 });
    expect(got).toEqual({ exited: 0, raced: -9 });
    expect(t20log()).toEqual(['15 EPERM', '0 ESRCH', '15 EPERM', '0 ESRCH']);
  }, 60000);

  // Each fake refuses the SIGTERM alone and lets every later signal through, so an arm reads the SIGTERM call's own
  // decision: a refusal kept up to the SIGKILL would raise there whatever the SIGTERM call did (D-5335). So T20-M2 and
  // T20-M3 pin the SIGTERM call's predicate, not end-to-end loudness: under a refusal that holds at every signal, as a
  // real one does, either mutant still raises the same EPERM, KILL_GRACE_S later, at the SIGKILL.
  it('EPERM stays loud: a live leader that refuses the SIGTERM, and a leader already reaped that refuses it, both raise EPERM; any other errno raises even against an exited, unreaped leader', () => {
    const got = unitJson<{ live: string; reaped: string; einval: string; liveS: number }>(h.home, [
      'import errno, os, signal, subprocess, time',
      'real = os.killpg',
      'def at_term(err):',
      '    def fake(pgid, sig):',
      '        if sig != signal.SIGTERM:',
      '            return real(pgid, sig)',
      '        raise OSError(err, os.strerror(err))',
      '    return fake',
      'def stop(p, err=errno.EPERM):',
      '    os.killpg = at_term(err)',
      '    try:',
      '        H.SYS._stop(p)',
      "        return 'returned'",
      '    except OSError as e:',
      "        return 'raised ' + errno.errorcode[e.errno]",
      '    finally:',
      '        os.killpg = real',
      'res = {}',
      "live = subprocess.Popen(['sleep', '10'], start_new_session=True)   # outlives the absorb's wait, KILL_GRACE_S (D-5339)",
      't0 = time.monotonic()',
      "res['live'] = stop(live)",
      "res['liveS'] = time.monotonic() - t0",
      'try:',
      '    real(live.pid, signal.SIGKILL)',
      'except OSError:',
      '    pass',
      'live.wait()',
      "done = subprocess.Popen(['true'], start_new_session=True)",
      'done.wait()',
      "res['reaped'] = stop(done)",
      "odd = subprocess.Popen(['true'], start_new_session=True)",
      'os.waitid(os.P_PID, odd.pid, os.WEXITED | os.WNOWAIT)   # exited, not reaped',
      "res['einval'] = stop(odd, errno.EINVAL)",
      'odd.wait()',
      'out(res)',
    ].join('\n'), { timeoutMs: 60_000 });
    const { liveS, ...arms } = got;
    expect(arms).toEqual({ live: 'raised EPERM', reaped: 'raised EPERM', einval: 'raised EINVAL' });
    // The live leader's refusal raises when the absorb's wait runs out, at the stop's own grace deadline (D-5339):
    // never at once, and never at a deadline of its own past that grace.
    expect(liveS).toBeGreaterThanOrEqual(1.9);
    expect(liveS).toBeLessThan(4);
  }, 60000);

  it('the absorb is the SIGTERM call\'s alone: at the SIGKILL, an EPERM against an exited, unreaped leader raises (D-5335)', () => {
    const got = unitJson<Record<string, unknown>>(h.home, [
      'import errno, os, signal, subprocess',
      'real = os.killpg',
      'seen = []',
      'def darwin_at_kill(pgid, sig):',
      '    seen.append(sig)',
      '    if sig == signal.SIGTERM:',
      '        return   # swallowed: the leader outlives the grace',
      '    if sig == signal.SIGKILL:',
      '        real(pgid, sig)',
      '        os.waitid(os.P_PID, pgid, os.WEXITED | os.WNOWAIT)   # exited, not reaped: a group of zombies',
      '        raise OSError(errno.EPERM, "Operation not permitted")',
      '    return real(pgid, sig)',
      "p = subprocess.Popen(['sleep', '30'], start_new_session=True)",
      'os.killpg = darwin_at_kill',
      'try:',
      '    H.SYS._stop(p)',
      "    res = {'kill': 'returned'}",
      'except OSError as e:',
      "    res = {'kill': 'raised ' + errno.errorcode[e.errno]}",
      'finally:',
      '    os.killpg = real',
      'p.wait()',
      "res['signals'] = seen",
      'out(res)',
    ].join('\n'), { timeoutMs: 60_000 });
    expect(got).toEqual({ kill: 'raised EPERM', signals: [15, 9] });
  }, 60000);

  it('row 64, Darwin\'s exiting answer injected: a status overflow whose leader is not yet reapable at the SIGTERM is too-many, never unreadable (D-5338)', () => {
    const { wt, head } = t14holder({ [`${T14_S}a.md`]: 'aaaa\n' });
    for (let i = 0; i < 20; i++) t14fs.writeFileSync(t14path.join(wt, T14_S, `long-name-${i}-${'x'.repeat(40)}.md`), 'n\n');
    const release = t14path.join(h.home, 't20-release');
    t20lingeringGit(release);
    const o = t14phase({ served: head, kw: 'stdout_cap=200', pre: [...T20_DARWIN_KILLPG, ...t20exiting(release)] });
    expect(o.facts, JSON.stringify(o.facts)).toMatchObject({ state: 'too-many', branch: 'ws/a', worktree: wt });
    expect(o.facts['bytes']).toBe(200);
    expect(o.entries).toBe(1);
    // Non-vacuity: the EPERM met a live leader, in any /proc state but a zombie (Z), dead (X) or gone, and the stop then
    // found the group empty. Under load the lingering shim reads D as well as R and S (review 609's F1).
    const log = t20log();
    expect(log[0]).toMatch(/^15 EPERM leader=(?!(?:Z|X|gone)$)\S+$/);
    expect(log.slice(1)).toEqual(['0 ESRCH']);
  }, 60000);

  // One deadline for the whole stop (D-5339): an absorb that waited for the leader leaves the grace loop what is left of
  // KILL_GRACE_S, never a fresh one. The leader exits on its own 1.2 s after a SIGTERM that Darwin's EPERM refused, and
  // leaves a member alive in its group, so that member gets the SIGKILL at the grace deadline, 2 s after the SIGTERM.
  it('a late absorb keeps the stop\'s one grace: a member left alive after the leader exits is SIGKILLed KILL_GRACE_S after the SIGTERM, not later (D-5339)', () => {
    const got = unitJson<{ rc: number; signals: number[]; s: number }>(h.home, [
      'import errno, os, signal, subprocess, time',
      'real = os.killpg',
      'seen = []',
      'def darwin_exiting(pgid, sig):',
      '    if sig != 0:',
      '        seen.append(sig)',
      '    if sig == signal.SIGTERM:',
      '        raise OSError(errno.EPERM, "Operation not permitted")   # nothing signalled: the leader is still exiting',
      '    return real(pgid, sig)',
      "p = subprocess.Popen(['sh', '-c', 'sleep 30 & sleep 1.2'], start_new_session=True,",
      '                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)',
      'os.killpg = darwin_exiting',
      't0 = time.monotonic()',
      'try:',
      '    H.SYS._stop(p)',
      'finally:',
      '    os.killpg = real',
      '    s = time.monotonic() - t0',
      '    try:',
      '        real(p.pid, signal.SIGKILL)',
      '    except OSError:',
      '        pass',
      "out({'rc': p.returncode, 'signals': seen, 's': s})",
    ].join('\n'), { timeoutMs: 60_000 });
    const { s, ...rest } = got;
    // The leader exited by itself (rc 0, never signalled); its group still had a live member, so the SIGKILL went out.
    expect(rest).toEqual({ rc: 0, signals: [15, 9] });
    expect(s).toBeGreaterThanOrEqual(1.9);
    expect(s).toBeLessThan(2.7);
  }, 60000);
});

vT10.describe('six sections (rich-docs spec G1, W5b)', () => {
  let h: HarnessT10;
  let demo: string;
  vT10.beforeAll(() => {
    h = makeHarnessT10('ccd-docs-');
    demo = h.makeRepo('demo');
  });
  vT10.afterAll(() => { h.cleanup(); });

  vT10.it('lists vision and promise after the four, in DOC_SECTIONS order, and lists their entries recursively', () => {
    const B = blobT10(h, demo, 'hello\n');
    const c = commitRowsT10(h, demo, [
      ['100644', B, 'docs/vision/v.md'],
      ['100644', B, 'docs/promise/p.md'],
      ['100644', B, 'docs/promise/sub/q.md'],
    ]);
    const r = listT10(h, 'demo', c);
    vT10.expect(r.failure).toBeUndefined();
    vT10.expect(r.sections).toEqual([
      { slug: 'specs', path: 'docs/superpowers/specs', state: 'absent', count: 0 },
      { slug: 'plans', path: 'docs/superpowers/plans', state: 'absent', count: 0 },
      { slug: 'product-design', path: 'docs/product-design', state: 'absent', count: 0 },
      { slug: 'conventions', path: 'docs/conventions', state: 'absent', count: 0 },
      { slug: 'vision', path: 'docs/vision', state: 'present', count: 1 },
      { slug: 'promise', path: 'docs/promise', state: 'present', count: 2 },
    ]);
    vT10.expect(r.entries.map((e) => [e.section, e.path])).toEqual([
      ['vision', 'v.md'], ['promise', 'p.md'], ['promise', 'sub/q.md'],
    ]);
  });
});

// X2 P1.5 (ccd half), spec 2026-11-18 section 4.3 "Where the time comes from": a draft entry carries the leaf's modified
// time as `mtimeNs`, a decimal string, from the same fstat its size comes from. Appended with its own names, as the
// blocks above are.
describe('docs-tree draft entries carry mtimeNs (X2 P1.5)', () => {
  it('docs-tree: a draft entry carries mtimeNs as a decimal string', () => {
    const { wt } = t15fixture();
    t15write(wt, `${T15_SPECS}/big.md`, 'y'.repeat(2000));
    const mtimeOf = (rel: string): string => t15fs.statSync(t15path.join(wt, T15_SPECS, rel), { bigint: true }).mtimeNs.toString();
    // The CCD_DOCS_MAX_FILE_BYTES knob lowers the hash ceiling to 1000, so big.md is above it: size kept, fp null.
    const t = t15tree(['--ref', 'refs/heads/ws/a'], { CCD_DOCS_MAX_FILE_BYTES: '1000' });
    const drafts = t15drafted(t) as Record<string, { size: number | null; fp: string | null; mtimeNs?: unknown }>;
    expect(Object.keys(drafts).sort()).toEqual(['specs:a.md', 'specs:big.md', 'specs:new.md']);
    for (const [key, rel] of [['specs:a.md', 'a.md'], ['specs:new.md', 'new.md'], ['specs:big.md', 'big.md']] as const) {
      const d = drafts[key]!;
      expect(typeof d.mtimeNs, `${key}: a string, never a number`).toBe('string');
      expect(d.mtimeNs, `${key} equals the file's st_mtime_ns`).toBe(mtimeOf(rel));
      expect(d.mtimeNs).toMatch(/^(?:0|[1-9][0-9]{0,18})$/);
    }
    expect(drafts['specs:big.md']).toMatchObject({ size: 2000, fp: null });
    expect(drafts['specs:a.md']!.fp).toMatch(/^[0-9a-f]{64}$/);
    // A deleted draft has no leaf to stat: no mtimeNs.
    t15fs.rmSync(t15path.join(wt, T15_SPECS, 'a.md'));
    const gone = t15drafted(t15tree(['--ref', 'refs/heads/ws/a'])) as Record<string, Record<string, unknown>>;
    expect(gone['specs:a.md']).toMatchObject({ state: 'deleted', kind: 'absent' });
    expect(gone['specs:a.md']).not.toHaveProperty('mtimeNs');
  }, 60000);
});

// W95 Task 1.4 (ccd half), spec 2026-12-03: the seventh section, `programs`, is listed only when the caller says
// `--sections v3`. A server that does not know the section never says it, so an old server over a new fleet box sees six
// sections and no `programs` entry; a new server asks, and sees the seventh, last. Appended with its own names.
const W95_SIX = ['specs', 'plans', 'product-design', 'conventions', 'vision', 'promise'];
const W95_PROGRAMS = 'docs/superpowers/programs';
/** demo with a spec (the control) and a programme's ledger and task note committed under programs, pushed. */
const w95fixture = (): string => t15docsRepo(h, 'demo', {
  [`${T15_SPECS}/a.md`]: '# A\n',
  [`${W95_PROGRAMS}/programme-a.md`]: '# Programme A\n',
  [`${W95_PROGRAMS}/programme-a/note.md`]: '# Note\n',
});

describe('docs-tree: the programs section is listed only with --sections v3 (W95 1.4)', () => {
  it('old server over a new fleet box: no --sections lists the six, no programs row, no programs entry', () => {
    w95fixture();
    const r = t15runCcd(h, ['docs-tree', '--project', 'demo']);
    expect(r.code, r.stderr).toBe(0);
    const t = t15parse(r) as T15Answer;
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect((t['sections'] as { slug: string }[]).map((s) => s.slug)).toEqual(W95_SIX);
    expect(t.entries.map(t15key)).toEqual(['specs:a.md']);
    // Every entry's section is one an old server admits (`isDocsSection` before this build): the six, written out.
    for (const e of t.entries) expect(W95_SIX, t15key(e)).toContain(e.section);
    expect(t.entries.filter((e) => e.section === 'programs')).toEqual([]);
    expect(JSON.stringify(t)).not.toContain('programs');
  });

  it('new over new: --sections v3 lists programs last, counted, with its ledger and task note', () => {
    w95fixture();
    const t = t15tree(['--sections', 'v3']);
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect(t['sections']).toEqual([
      { slug: 'specs', path: 'docs/superpowers/specs', state: 'present', count: 1 },
      { slug: 'plans', path: 'docs/superpowers/plans', state: 'absent', count: 0 },
      { slug: 'product-design', path: 'docs/product-design', state: 'absent', count: 0 },
      { slug: 'conventions', path: 'docs/conventions', state: 'absent', count: 0 },
      { slug: 'vision', path: 'docs/vision', state: 'absent', count: 0 },
      { slug: 'promise', path: 'docs/promise', state: 'absent', count: 0 },
      { slug: 'programs', path: W95_PROGRAMS, state: 'present', count: 2 },
    ]);
    expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'programs:programme-a.md', 'programs:programme-a/note.md']);
    expect(t.entries.filter((e) => e.section === 'programs').every((e) => e.committed !== null && e.committed.kind === 'file')).toBe(true);
  });

  it('--ref and --sections v3 together: the ref is served as asked and the seventh section is listed', () => {
    const main = w95fixture();
    const t = t15tree(['--ref', 'refs/heads/main', '--sections', 'v3']);
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ref: { requested: 'refs/heads/main', commit: h.git(main, 'rev-parse', 'HEAD') } });
    expect(t.entries.map(t15key)).toEqual(['specs:a.md', 'programs:programme-a.md', 'programs:programme-a/note.md']);
  });

  it('a draft (uncommitted file) under programs shows only with --sections v3', () => {
    const main = w95fixture();
    t15write(main, `${W95_PROGRAMS}/draft-note.md`, '# Draft\n');
    const base = t15tree();
    expect(base, JSON.stringify(base)).toMatchObject({ ok: true, drafts: { state: 'holder' } });
    expect(base.entries.map(t15key)).toEqual(['specs:a.md']);
    expect(t15drafted(base)).toEqual({});
    const v3 = t15tree(['--sections', 'v3']);
    expect(v3, JSON.stringify(v3)).toMatchObject({ ok: true, drafts: { state: 'holder' } });
    expect(v3.entries.map(t15key)).toEqual(['specs:a.md', 'programs:draft-note.md', 'programs:programme-a.md', 'programs:programme-a/note.md']);
    expect(t15drafted(v3)).toEqual({ 'programs:draft-note.md': t15row('untracked', '# Draft\n') });
    expect(v3.entries.find((e) => t15key(e) === 'programs:draft-note.md')!.committed).toBeNull();
  });

  it.each([
    ['--sections v2', ['--sections', 'v2']],
    ['a bare trailing --sections', ['--sections']],
    ['--sections v3 twice', ['--sections', 'v3', '--sections', 'v3']],
    ['--sections v3 before --ref', ['--sections', 'v3', '--ref', 'main']],
    ['--sections v3 and a value after it', ['--sections', 'v3', 'x']],
    ['--ref main then a bare --sections', ['--ref', 'main', '--sections']],
    ['a capitalised value', ['--sections', 'V3']],
  ])('refuses %s: rc 1, an empty stdout, the usage line', (_label, tail) => {
    w95fixture();
    const r = t15runCcd(h, ['docs-tree', '--project', 'demo', ...tail]);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('usage: ccd docs-tree ');
    // CONTROL: the same project without the tail is served.
    expect(t15tree(), 'control').toMatchObject({ ok: true });
  });
});
