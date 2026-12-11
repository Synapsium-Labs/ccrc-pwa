// The CI pool's controller, `.github/ci/runner/pool-ctl.mjs` (spec 2026-12-10 fast merge, §15.3 and §15.6; plan P1.3).
//
// The pure parts, and one controller pass (`tick`) driven by recorded API answers. The fixtures are anonymised: ids
// and neutral names only (`org-a/repo-a`), never a real organisation, repository or login.
import { describe, expect, it } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import {
  IDLE_RUNNER_S, MAX_SLOTS, PSI_LIMIT, PSI_MAX_WAIT_S, REFUSAL_ALARM_PER_HOUR, appJwt, grantText, groupFromThisRepo,
  isPoolJob, jitName, mayMint, newState, parsePsi, readConfig, tick,
} from '../../.github/ci/runner/pool-ctl.mjs';

const REPO = 'org-a/repo-a';
const REPO_ID = 1001;
const FORK_ID = 2002;
const SHA = (c: string): string => c.repeat(40);

const ENV = {
  CI_POOL_ORG: 'org-a', CI_POOL_REPO: REPO, CI_POOL_REPO_ID: String(REPO_ID), CI_POOL_APP_ID: '11',
  CI_POOL_INSTALLATION_ID: '22', CI_POOL_RUNNER_GROUP_ID: '33', CI_POOL_SLOTS: '4', CREDENTIALS_DIRECTORY: '/run/credentials/x',
};

describe('readConfig: every value is required and checked', () => {
  it('reads a complete configuration, and the key path is the credential directory\'s', () => {
    const c = readConfig(ENV);
    expect(c).toEqual({ ok: true, config: {
      org: 'org-a', repo: REPO, repoId: REPO_ID, appId: 11, installationId: 22, runnerGroupId: 33, slots: 4,
      keyPath: '/run/credentials/x/app.pem',
    } });
  });
  for (const key of Object.keys(ENV)) {
    it(`refuses without ${key}`, () => {
      const env: Record<string, string | undefined> = { ...ENV, [key]: undefined };
      expect(readConfig(env).ok).toBe(false);
    });
  }
  it('refuses a key read from anywhere but systemd\'s credential directory', () => {
    const r = readConfig({ ...ENV, CREDENTIALS_DIRECTORY: 'relative/dir' });
    expect(r).toEqual({ ok: false, why: expect.stringMatching(/LoadCredential/) });
  });
  it('refuses a repository outside the organisation, malformed ids, and more slots than a box may have', () => {
    expect(readConfig({ ...ENV, CI_POOL_REPO: 'org-b/repo-a' }).ok).toBe(false);
    expect(readConfig({ ...ENV, CI_POOL_REPO_ID: '12x' }).ok).toBe(false);
    expect(readConfig({ ...ENV, CI_POOL_APP_ID: '0' }).ok).toBe(false);
    expect(readConfig({ ...ENV, CI_POOL_SLOTS: String(MAX_SLOTS + 1) }).ok).toBe(false);
    expect(readConfig({ ...ENV, CI_POOL_SLOTS: '0' }).ok).toBe(false);
  });
});

describe('appJwt', () => {
  it('is an RS256 token for the App, valid from a minute ago for nine minutes, signed by its key', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
    const jwt = appJwt(11, pem, 1_000_000);
    const [h, b, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(b, 'base64url').toString())).toEqual({ iat: 999_940, exp: 1_000_540, iss: '11' });
    expect(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

describe('the pressure gate (spec §15.6)', () => {
  it('parses `some avg10` from /proc/pressure/cpu, and nothing else', () => {
    expect(parsePsi('some avg10=12.34 avg60=1.00 avg300=0.50 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=0\n')).toBe(12.34);
    expect(parsePsi('full avg10=9.00 avg60=0 avg300=0 total=0\n')).toBeNull();
    expect(parsePsi(undefined)).toBeNull();
  });
  const k = 6;
  const rows: Array<[string, Parameters<typeof mayMint>[0], boolean]> = [
    ['a free slot, quiet box', { free: 3, busy: 3, k, psiSomeAvg10: 5, waitedS: 0 }, true],
    ['no free slot', { free: 0, busy: 6, k, psiSomeAvg10: 5, waitedS: 999 }, false],
    ['pressure, but under half the slots busy', { free: 4, busy: 2, k, psiSomeAvg10: 90, waitedS: 0 }, true],
    ['pressure with half busy: wait', { free: 3, busy: 3, k, psiSomeAvg10: PSI_LIMIT + 1, waitedS: 0 }, false],
    ['at the limit is not over it', { free: 3, busy: 3, k, psiSomeAvg10: PSI_LIMIT, waitedS: 0 }, true],
    ['pressure, waited out', { free: 3, busy: 3, k, psiSomeAvg10: 90, waitedS: PSI_MAX_WAIT_S }, true],
    ['unmeasured pressure counts as high', { free: 3, busy: 3, k, psiSomeAvg10: null, waitedS: 0 }, false],
    ['a slot count out of range', { free: 3, busy: 0, k: 13, psiSomeAvg10: 0, waitedS: 0 }, false],
  ];
  for (const [label, s, ok] of rows) it(label, () => expect(mayMint(s).ok).toBe(ok));
});

describe('the small parts', () => {
  it('isPoolJob: queued, and naming exactly the pool\'s label', () => {
    expect(isPoolJob({ id: 1, status: 'queued', labels: ['ccrc-ci'] })).toBe(true);
    expect(isPoolJob({ id: 1, status: 'in_progress', labels: ['ccrc-ci'] })).toBe(false);
    expect(isPoolJob({ id: 1, status: 'queued', labels: ['ubuntu-24.04'] })).toBe(false);
    expect(isPoolJob({ id: 1, status: 'queued', labels: ['ccrc-ci', 'self-hosted'] })).toBe(false);
    expect(isPoolJob({ status: 'queued', labels: ['ccrc-ci'] })).toBe(false);
    expect(isPoolJob(null)).toBe(false);
  });
  it('jitName and grantText refuse anything out of shape', () => {
    expect(jitName(55, '0a1b2c3d')).toBe('ccrc-ci-55-0a1b2c3d');
    expect(() => jitName(0, '0a1b2c3d')).toThrow();
    expect(() => jitName(55, 'zz')).toThrow();
    const g = { name: 'ccrc-ci-55-0a1b2c3d', repoId: REPO_ID, approvedRunIds: [5, 6], jit: 'QUJD+/=' };
    expect(grantText(g)).toBe('name=ccrc-ci-55-0a1b2c3d\nrepo_id=1001\napproved_runs=5,6\njit=QUJD+/=\n');
    expect(() => grantText({ ...g, name: 'x' })).toThrow();
    expect(() => grantText({ ...g, jit: 'a\nname=evil' })).toThrow();
    expect(() => grantText({ ...g, approvedRunIds: [5, -1] })).toThrow();
    expect(() => grantText({ ...g, jit: 'A'.repeat(65537) })).toThrow();
  });
});

describe('groupFromThisRepo: every pull request in a merge group, down the stack to main', () => {
  const ref = (pr: number, base: string): string => `refs/heads/gh-readonly-queue/main/pr-${pr}-${base}`;
  const deps = (heads: Record<number, number | null>, onMain: string[], stack: Record<string, string>) => ({
    repoId: REPO_ID,
    pullHeadRepoId: async (n: number) => (n in heads ? heads[n] : null),
    isOnMain: async (sha: string) => onMain.includes(sha),
    queueRefOfHead: async (sha: string) => stack[sha] ?? null,
  });
  it('one entry on main, from this repository: true', async () => {
    expect(await groupFromThisRepo(ref(7, SHA('a')), deps({ 7: REPO_ID }, [SHA('a')], {}))).toBe(true);
  });
  it('a stack of two, both from this repository: true', async () => {
    const d = deps({ 7: REPO_ID, 8: REPO_ID }, [SHA('a')], { [SHA('b')]: ref(7, SHA('a')) });
    expect(await groupFromThisRepo(ref(8, SHA('b')), d)).toBe(true);
  });
  it('a fork\'s pull request anywhere in the stack: false', async () => {
    expect(await groupFromThisRepo(ref(7, SHA('a')), deps({ 7: FORK_ID }, [SHA('a')], {}))).toBe(false);
    const d = deps({ 7: FORK_ID, 8: REPO_ID }, [SHA('a')], { [SHA('b')]: ref(7, SHA('a')) });
    expect(await groupFromThisRepo(ref(8, SHA('b')), d)).toBe(false);
    expect(await groupFromThisRepo(ref(7, SHA('a')), deps({ 7: null }, [SHA('a')], {}))).toBe(false);
  });
  it('a base neither on main nor another entry\'s head, a failed read, or not a queue ref: null (refused)', async () => {
    expect(await groupFromThisRepo(ref(8, SHA('b')), deps({ 8: REPO_ID }, [SHA('a')], {}))).toBeNull();
    const failing = { ...deps({ 8: REPO_ID }, [], {}), isOnMain: async () => { throw new Error('HTTP 502'); } };
    expect(await groupFromThisRepo(ref(8, SHA('b')), failing)).toBeNull();
    expect(await groupFromThisRepo('refs/heads/main', deps({}, [], {}))).toBeNull();
  });
  it('a stack deeper than it follows: null', async () => {
    const stack: Record<string, string> = {};
    const heads: Record<number, number> = {};
    for (let i = 1; i <= 30; i += 1) { heads[i] = REPO_ID; stack[i.toString(16).padStart(40, '0')] = ref(i + 1, (i + 1).toString(16).padStart(40, '0')); }
    heads[31] = REPO_ID;
    expect(await groupFromThisRepo(ref(1, (1).toString(16).padStart(40, '0')), deps(heads, [], stack))).toBeNull();
  });
});

// ── one controller pass, with recorded API answers ─────────────────────────────────────────────────────────────────

type Run = Record<string, unknown>;
const run = (id: number, over: Run = {}): Run => ({
  id, event: 'push', head_branch: 'main', path: '.github/workflows/ci.yml', created_at: `2026-12-10T00:00:${String(id % 60).padStart(2, '0')}Z`,
  repository: { id: REPO_ID, full_name: REPO }, head_repository: { id: REPO_ID, full_name: REPO }, ...over,
});
const job = (id: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, status: 'queued', labels: ['ccrc-ci'], created_at: `2026-12-10T00:01:${String(id % 60).padStart(2, '0')}Z`, ...over,
});

function harness(opts: {
  runs: Run[]; jobs: Record<number, Record<string, unknown>[]>; slots?: number; psi?: number | null;
  group?: (ref: string) => boolean | null; runnerBusy?: boolean | null;
}) {
  const k = opts.slots ?? 2;
  const log: string[] = [];
  const grants = new Map<number, string>();
  const busy = new Map<number, string>();
  const minted: string[] = [];
  const deleted: number[] = [];
  let clock = 1_000;
  let nextRunner = 500;
  const deps = {
    config: { org: 'org-a', repo: REPO, repoId: REPO_ID, appId: 11, installationId: 22, runnerGroupId: 33, slots: k, keyPath: '/x' },
    now: () => clock,
    log: (l: string) => log.push(l),
    rand: () => '0a1b2c3d',
    listRuns: async (status: string) => (status === 'queued' ? opts.runs : []),
    listJobs: async (runId: number) => opts.jobs[runId] ?? [],
    groupFromThisRepo: async (ref: string) => (opts.group ? opts.group(ref) : true),
    generateJit: async (name: string) => { minted.push(name); nextRunner += 1; return { runnerId: nextRunner, jit: 'SklU' }; },
    getRunner: async (id: number) => (opts.runnerBusy === null ? null : { id, busy: opts.runnerBusy ?? false }),
    deleteRunner: async (id: number) => { deleted.push(id); },
    readSlots: () => Array.from({ length: k }, (_, i) => ({
      n: i + 1, ready: !grants.has(i + 1) && !busy.has(i + 1), grant: grants.has(i + 1), busyName: busy.get(i + 1) ?? null,
    })),
    writeGrant: (n: number, text: string) => { grants.set(n, text); },
    readPsi: () => (opts.psi === undefined ? 1 : opts.psi),
  };
  /** The slot takes its grant and starts the container. */
  const take = (n: number): void => {
    const g = grants.get(n)!;
    grants.delete(n);
    busy.set(n, /name=(\S+)/.exec(g)![1]);
  };
  const finish = (n: number): void => { busy.delete(n); };
  return { deps, state: newState(), log, grants, minted, deleted, take, finish, advance: (s: number) => { clock += s; } };
}

describe('tick: a refused run is logged once and gets nothing', () => {
  it('a pull request\'s job that names the pool: `refused: event pull_request`, nothing minted', async () => {
    const h = harness({ runs: [run(10, { event: 'pull_request', head_branch: 'feature' })], jobs: { 10: [job(100)] } });
    await tick(h.deps, h.state);
    await tick(h.deps, h.state);
    expect(h.minted).toEqual([]);
    expect(h.log.filter((l) => l.startsWith('refused: event pull_request'))).toHaveLength(1);
    expect(h.log[0]).toMatch(/run 10, 1 queued job\(s\) labelled ccrc-ci; nothing minted/);
  });
  it('a refused run that does not name the pool is not logged', async () => {
    const h = harness({ runs: [run(10, { event: 'pull_request' })], jobs: { 10: [job(100, { labels: ['ubuntu-24.04'] })] } });
    await tick(h.deps, h.state);
    expect(h.log).toEqual([]);
  });
  it('a merge group holding a fork\'s pull request gets nothing', async () => {
    const qb = `gh-readonly-queue/main/pr-7-${SHA('a')}`;
    const h = harness({ runs: [run(10, { event: 'merge_group', head_branch: qb })], jobs: { 10: [job(100)] }, group: () => false });
    await tick(h.deps, h.state);
    expect(h.minted).toEqual([]);
    expect(h.log[0]).toMatch(/^refused: merge group holds a pull request from a fork/);
  });
  it('a merge group not yet measured is asked again on the next pass, then minted for', async () => {
    const qb = `gh-readonly-queue/main/pr-7-${SHA('a')}`;
    let answer: boolean | null = null;
    const h = harness({ runs: [run(10, { event: 'merge_group', head_branch: qb })], jobs: { 10: [job(100)] }, group: () => answer });
    await tick(h.deps, h.state);
    expect(h.minted).toEqual([]);
    answer = true;
    await tick(h.deps, h.state);
    expect(h.minted).toEqual(['ccrc-ci-100-0a1b2c3d']);
    // The hook's list carries the approved merge-group run.
    expect(h.grants.get(1)).toContain('approved_runs=10\n');
  });
  it('a push from a fork\'s branch called main is refused', async () => {
    const h = harness({ runs: [run(10, { head_repository: { id: FORK_ID, full_name: 'someone/repo-a' } })], jobs: { 10: [job(100)] } });
    await tick(h.deps, h.state);
    expect(h.minted).toEqual([]);
  });
});

describe('tick: minting', () => {
  it('one runner per queued pool job, into free slots, oldest first; not again while it holds', async () => {
    const h = harness({ runs: [run(10)], jobs: { 10: [job(102), job(101), job(103, { labels: ['ubuntu-24.04'] })] } });
    await tick(h.deps, h.state);
    expect(h.minted).toEqual(['ccrc-ci-101-0a1b2c3d', 'ccrc-ci-102-0a1b2c3d']);
    expect(h.grants.get(1)).toBe('name=ccrc-ci-101-0a1b2c3d\nrepo_id=1001\napproved_runs=\njit=SklU\n');
    h.take(1);
    await tick(h.deps, h.state);
    expect(h.minted).toHaveLength(2);
  });
  it('no free slot, no mint', async () => {
    const h = harness({ runs: [run(10)], jobs: { 10: [job(101), job(102), job(104)] }, slots: 2 });
    await tick(h.deps, h.state);
    expect(h.minted).toHaveLength(2);
    expect(h.log.some((l) => /job 104 .* waits: wait: no free slot/.test(l))).toBe(true);
  });
  it('a runner taken by another job: once its container ends and the job is still queued, it is minted again', async () => {
    const h = harness({ runs: [run(10)], jobs: { 10: [job(101)] }, slots: 1 });
    await tick(h.deps, h.state);
    h.take(1);
    h.finish(1); // the hook refused the job that took it; the container is gone
    await tick(h.deps, h.state);
    expect(h.minted).toEqual(['ccrc-ci-101-0a1b2c3d', 'ccrc-ci-101-0a1b2c3d']);
  });
  it('the pressure gate holds new mints with half the slots busy, until the job has waited it out', async () => {
    const h = harness({ runs: [run(10)], jobs: { 10: [job(101), job(102)] }, slots: 2, psi: 95 });
    await tick(h.deps, h.state);
    expect(h.minted).toHaveLength(1); // the first, with no slot busy yet
    await tick(h.deps, h.state);
    expect(h.minted).toHaveLength(1);
    h.advance(PSI_MAX_WAIT_S);
    await tick(h.deps, h.state);
    expect(h.minted).toHaveLength(2);
  });
});

describe('tick: no runner is left idle', () => {
  it('a minted runner whose job went elsewhere is removed once GitHub reports it idle', async () => {
    const jobs: Record<number, Record<string, unknown>[]> = { 10: [job(101)] };
    const h = harness({ runs: [run(10)], jobs, runnerBusy: false });
    await tick(h.deps, h.state);
    h.take(1);
    jobs[10] = [job(101, { status: 'in_progress' })];
    await tick(h.deps, h.state);
    expect(h.deleted).toEqual([]); // not before IDLE_RUNNER_S
    h.advance(IDLE_RUNNER_S);
    await tick(h.deps, h.state);
    expect(h.deleted).toEqual([501]);
    await tick(h.deps, h.state);
    expect(h.deleted).toEqual([501]);
  });
  it('a busy runner is left alone', async () => {
    const jobs: Record<number, Record<string, unknown>[]> = { 10: [job(101)] };
    const h = harness({ runs: [run(10)], jobs, runnerBusy: true });
    await tick(h.deps, h.state);
    h.take(1);
    jobs[10] = [];
    h.advance(IDLE_RUNNER_S * 5);
    await tick(h.deps, h.state);
    expect(h.deleted).toEqual([]);
  });
  it('a grant whose write fails removes the runner it was for', async () => {
    const h = harness({ runs: [run(10)], jobs: { 10: [job(101)] } });
    h.deps.writeGrant = () => { throw new Error('EACCES'); };
    await expect(tick(h.deps, h.state)).rejects.toThrow('EACCES');
    expect(h.deleted).toEqual([501]);
  });
});

describe('tick: the refusal alarm (spec §15.11)', () => {
  it(`past ${REFUSAL_ALARM_PER_HOUR} refused runs naming the pool in an hour, the journal says so once`, async () => {
    const runs = Array.from({ length: REFUSAL_ALARM_PER_HOUR + 1 }, (_, i) => run(10 + i, { event: 'pull_request' }));
    const jobs = Object.fromEntries(runs.map((r) => [r.id as number, [job((r.id as number) * 10)]]));
    const h = harness({ runs, jobs });
    await tick(h.deps, h.state);
    await tick(h.deps, h.state);
    expect(h.log.filter((l) => l.startsWith('alarm: '))).toHaveLength(1);
    expect(h.minted).toEqual([]);
  });
});
