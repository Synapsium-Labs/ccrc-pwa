// The CI pool's controller (spec 2026-12-10 fast merge, §15.3): `ccrc-ci-ctl.service` runs this as the user
// `ccrc-ci-ctl`, on the fleet box.
//
// Every 10 seconds it lists this repository's queued and in-progress workflow runs, asks `pool-policy.mjs#mayRun`
// about each run, and for each queued job of an allowed run that names the pool's label it mints ONE just-in-time
// runner (`POST /orgs/{org}/actions/runners/generate-jitconfig`) and hands its configuration to a free slot through a
// file only that slot's user can read. A JIT runner performs at most one job. So no runner is ever idle and waiting for
// whatever job comes: each one exists because a checked job asked for it, and the job-started hook checks the job it
// actually got (pool-policy.mjs). A runner whose job went elsewhere or was cancelled is removed once GitHub reports it
// idle.
//
// A refused run is logged once (`refused: event pull_request …`) and nothing is minted for it; its jobs wait until
// their own timeout. Nothing here ever runs a job's code, reads a job's output or touches a fleet path.
//
// THE SECRET (D-9579: an App key, not a registration token, because a one-job runner needs a registration per
// job). The GitHub App's private key is read only from systemd's credential directory
// (`LoadCredential=app.pem:/etc/ccrc-ci/app.pem` in the unit): systemd, as root, reads the root-owned 0400 file and
// hands this process a private copy. With no `CREDENTIALS_DIRECTORY` this process refuses to start. The key never
// enters a container: a slot receives one JIT configuration, which is void after one job.
//
// Pure, and unit-tested (server/test/ci-pool-ctl.test.ts): `readConfig`, `appJwt`, `parsePsi`, `mayMint`,
// `isPoolJob`, `jitName`, `grantText`, `groupFromThisRepo`, `tick`. The I/O (`makeApi`, the slot files, the loop) is a
// thin shell around them.

import { createSign, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { POOL_LABEL, QUEUE_REF, fromApiRun, id, mayRun } from './pool-policy.mjs';

process.exitCode = 1;

export const POLL_MS = 10_000;
/** The pressure gate (spec §15.6): above this `some avg10`, with half the slots busy, wait before minting more. */
export const PSI_LIMIT = 40;
/** …but never longer than this, so the queue's own timeout is never what gives way. */
export const PSI_MAX_WAIT_S = 300;
/** The most slots a box may have (spec §15.6), whatever its size. */
export const MAX_SLOTS = 12;
/** A minted runner whose job went elsewhere is removed once it has been idle past this. */
export const IDLE_RUNNER_S = 60;
/** How often a refused run's jobs are listed, to learn whether it names the pool at all. */
export const REFUSED_RECHECK_S = 60;
/** Past this many refusals in an hour the journal says so, once an hour (spec §15.11). */
export const REFUSAL_ALARM_PER_HOUR = 20;
/** How long the controller remembers a merge-group run it approved (the hook's list). */
export const APPROVED_KEEP_S = 2 * 3600;
/** The most approved run ids a slot carries to its container. */
export const APPROVED_MAX = 200;
/** How far back through stacked queue entries the controller follows a group. */
export const GROUP_DEPTH_MAX = 20;

export const RUN_ROOT = '/run/ccrc-ci';
const API = 'https://api.github.com';

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

/**
 * The controller's configuration, from its unit's environment (`/etc/ccrc-ci/pool.env` and `slots.env`). Every value is
 * required and checked; a missing or malformed one refuses the start.
 * @param {Record<string, string | undefined>} env
 * @returns {{ ok: true, config: {
 *   org: string, repo: string, repoId: number, appId: number, installationId: number, runnerGroupId: number,
 *   slots: number, keyPath: string } } | { ok: false, why: string }}
 */
export function readConfig(env) {
  const org = env.CI_POOL_ORG;
  const repo = env.CI_POOL_REPO;
  if (typeof org !== 'string' || !NAME.test(org)) return { ok: false, why: 'CI_POOL_ORG is missing or malformed' };
  if (typeof repo !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return { ok: false, why: 'CI_POOL_REPO is missing or malformed (owner/name)' };
  }
  if (repo.split('/')[0] !== org) return { ok: false, why: 'CI_POOL_REPO is not a repository of CI_POOL_ORG' };
  const ids = {};
  for (const [k, field] of [['CI_POOL_REPO_ID', 'repoId'], ['CI_POOL_APP_ID', 'appId'],
    ['CI_POOL_INSTALLATION_ID', 'installationId'], ['CI_POOL_RUNNER_GROUP_ID', 'runnerGroupId']]) {
    const v = id(env[k]);
    if (v === null) return { ok: false, why: `${k} is missing or not a positive integer` };
    ids[field] = v;
  }
  const slots = id(env.CI_POOL_SLOTS);
  if (slots === null || slots > MAX_SLOTS) return { ok: false, why: `CI_POOL_SLOTS must be 1 to ${MAX_SLOTS}` };
  const credDir = env.CREDENTIALS_DIRECTORY;
  if (typeof credDir !== 'string' || !isAbsolute(credDir)) {
    return { ok: false, why: 'no CREDENTIALS_DIRECTORY: the App key is read only through the unit\'s LoadCredential' };
  }
  return {
    ok: true,
    config: {
      org, repo, ...ids, slots, keyPath: join(credDir, 'app.pem'),
    },
  };
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** The App's JWT (RS256), valid from a minute ago for nine minutes. */
export function appJwt(appId, pem, nowS) {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iat: nowS - 60, exp: nowS + 540, iss: String(appId) }));
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(pem);
  return `${head}.${body}.${b64url(sig)}`;
}

/** `some avg10` from `/proc/pressure/cpu`; null when absent or unreadable. */
export function parsePsi(text) {
  if (typeof text !== 'string') return null;
  const m = /^some avg10=([0-9]+(?:\.[0-9]+)?) /m.exec(text);
  return m ? Number(m[1]) : null;
}

/**
 * Whether to mint one more runner now (spec §15.6's pressure gate). Unmeasured pressure counts as high: the gate
 * delays CI, never a session.
 * @param {{ free: number, busy: number, k: number, psiSomeAvg10: number | null, waitedS: number }} s
 */
export function mayMint({ free, busy, k, psiSomeAvg10, waitedS }) {
  if (!Number.isInteger(k) || k < 1 || k > MAX_SLOTS) return { ok: false, why: `refused: slot count ${k}` };
  if (!Number.isInteger(free) || free < 1) return { ok: false, why: 'wait: no free slot' };
  const pressured = psiSomeAvg10 === null || !Number.isFinite(psiSomeAvg10) || psiSomeAvg10 > PSI_LIMIT;
  if (pressured && busy * 2 >= k && !(waitedS >= PSI_MAX_WAIT_S)) {
    return { ok: false, why: `wait: cpu pressure ${psiSomeAvg10 ?? 'unmeasured'} with ${busy} of ${k} slots busy` };
  }
  return { ok: true, why: pressured ? `mint: pressure waited out (${waitedS}s)` : 'mint' };
}

/** A job the pool serves: queued, and naming exactly the pool's label. */
export function isPoolJob(job) {
  return job !== null && typeof job === 'object' && job.status === 'queued' && id(job.id) !== null
    && Array.isArray(job.labels) && job.labels.length === 1 && job.labels[0] === POOL_LABEL;
}

/** The runner's name: the job it was minted for, and 8 random hex digits. */
export function jitName(jobId, rand) {
  if (id(jobId) === null || !/^[0-9a-f]{8}$/.test(rand)) throw new Error('jitName: bad job id or suffix');
  return `${POOL_LABEL}-${jobId}-${rand}`;
}

const JIT = /^[A-Za-z0-9+/=]+$/;

/**
 * The file a slot reads (`slot.sh`), one `key=value` per line. Each value is checked here and again by the slot.
 * @param {{ name: string, repoId: number, approvedRunIds: readonly number[], jit: string }} g
 */
export function grantText({ name, repoId, approvedRunIds, jit }) {
  if (!new RegExp(`^${POOL_LABEL}-[1-9][0-9]*-[0-9a-f]{8}$`).test(name)) throw new Error('grant: bad runner name');
  if (id(repoId) === null) throw new Error('grant: bad repository id');
  if (!Array.isArray(approvedRunIds) || approvedRunIds.some((r) => id(r) === null)) throw new Error('grant: bad run ids');
  if (typeof jit !== 'string' || !JIT.test(jit) || jit.length > 65536) throw new Error('grant: bad JIT configuration');
  return `name=${name}\nrepo_id=${repoId}\napproved_runs=${approvedRunIds.join(',')}\njit=${jit}\n`;
}

/**
 * Whether every pull request in a merge group is from this repository: true, false (a fork's is in it), or null (not
 * measured, so refused). A queue ref names the group's newest pull request and the commit its entry was built on; that
 * commit is either on `main` (the group ends there) or the head of the entry before it, whose own merge-group run names
 * the next pull request down.
 *
 * @param {string} ref
 * @param {{
 *   repoId: number,
 *   pullHeadRepoId: (n: number) => Promise<number | null>,
 *   isOnMain: (sha: string) => Promise<boolean>,
 *   queueRefOfHead: (sha: string) => Promise<string | null>,
 * }} deps
 * @returns {Promise<boolean | null>}
 */
export async function groupFromThisRepo(ref, deps, depth = 0) {
  const m = QUEUE_REF.exec(ref);
  if (!m) return null;
  const [, pr, base] = m;
  let head;
  try { head = await deps.pullHeadRepoId(Number(pr)); } catch { return null; }
  if (head !== deps.repoId) return false;
  let onMain;
  try { onMain = await deps.isOnMain(base); } catch { return null; }
  if (onMain) return true;
  if (depth + 1 >= GROUP_DEPTH_MAX) return null;
  let prev;
  try { prev = await deps.queueRefOfHead(base); } catch { return null; }
  if (typeof prev !== 'string') return null;
  return groupFromThisRepo(prev, deps, depth + 1);
}

/** Fresh controller state. */
export function newState() {
  return {
    decisions: new Map(), // run id -> { ok, why }
    refusalLogged: new Set(), // run ids
    lastJobsCheck: new Map(), // run id -> s
    firstSeen: new Map(), // job id -> s
    mints: new Map(), // job id -> { runnerId, name, slot, at, removed }
    approvedRuns: new Map(), // run id -> s
    refusalTimes: [], // s
    lastAlarm: -Infinity,
    lastGateWhy: '',
  };
}

/** A slot can take a grant: it is waiting, and holds neither a grant nor a job. */
export const isFree = (s) => s.ready && !s.grant && s.busyName === null;

/**
 * One pass. Every effect goes through `deps`, so a test drives it with recorded API answers.
 *
 * @param {any} deps {
 *   config, now(): s, log(line), rand(): 8 hex,
 *   listRuns(status), listJobs(runId), groupFromThisRepo(ref), generateJit(name), getRunner(id), deleteRunner(id),
 *   readSlots(): [{ n, ready, grant, busyName }], writeGrant(n, text), readPsi(): number | null }
 * @param {ReturnType<typeof newState>} state
 */
export async function tick(deps, state) {
  const { config } = deps;
  const now = deps.now();
  const byId = new Map();
  for (const status of ['queued', 'in_progress']) {
    for (const r of await deps.listRuns(status)) if (id(r?.id) !== null) byId.set(r.id, r);
  }
  const runs = [...byId.values()].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  for (const key of [...state.decisions.keys()]) {
    if (!byId.has(key)) { state.decisions.delete(key); state.refusalLogged.delete(key); state.lastJobsCheck.delete(key); }
  }
  for (const [rid, at] of state.approvedRuns) if (now - at > APPROVED_KEEP_S) state.approvedRuns.delete(rid);
  state.refusalTimes = state.refusalTimes.filter((t) => now - t < 3600);

  const candidates = [];
  for (const run of runs) {
    let d = state.decisions.get(run.id);
    if (d === undefined) {
      const group = run.event === 'merge_group' ? await deps.groupFromThisRepo(`refs/heads/${run.head_branch}`) : null;
      d = mayRun(fromApiRun(run, { expectedRepoId: config.repoId, groupPrsFromThisRepo: group }));
      // An unmeasured group is asked again next pass; every other answer stands for the run's life.
      if (!(run.event === 'merge_group' && group === null)) state.decisions.set(run.id, d);
    }
    if (!d.ok) {
      if (state.refusalLogged.has(run.id)) continue;
      const last = state.lastJobsCheck.get(run.id);
      if (last !== undefined && now - last < REFUSED_RECHECK_S) continue;
      state.lastJobsCheck.set(run.id, now);
      const named = (await deps.listJobs(run.id)).filter(isPoolJob).length;
      if (named > 0) {
        deps.log(`${d.why} (run ${run.id}, ${named} queued job(s) labelled ${POOL_LABEL}; nothing minted)`);
        state.refusalLogged.add(run.id);
        state.refusalTimes.push(now);
      }
      continue;
    }
    if (run.event === 'merge_group') state.approvedRuns.set(run.id, now);
    for (const job of await deps.listJobs(run.id)) if (isPoolJob(job)) candidates.push({ run, job, why: d.why });
  }
  candidates.sort((a, b) => String(a.job.created_at).localeCompare(String(b.job.created_at)));
  const queued = new Set(candidates.map((c) => c.job.id));
  for (const jobId of [...state.firstSeen.keys()]) if (!queued.has(jobId)) state.firstSeen.delete(jobId);

  // Reap: a mint whose slot has let go of it is over; a minted runner whose job went elsewhere is removed when idle.
  let slots = deps.readSlots();
  for (const [jobId, m] of [...state.mints]) {
    const slot = slots.find((s) => s.n === m.slot);
    const held = slot !== undefined && (slot.grant || slot.busyName === m.name);
    if (!held) { state.mints.delete(jobId); continue; }
    if (!m.removed && !queued.has(jobId) && now - m.at >= IDLE_RUNNER_S) {
      const r = await deps.getRunner(m.runnerId);
      if (r === null || r.busy === false) {
        if (r !== null) await deps.deleteRunner(m.runnerId);
        m.removed = true;
        deps.log(`removed runner ${m.name}: its job ${jobId} is no longer queued and the runner is idle`);
      }
    }
  }

  // Mint, oldest job first, one runner per job, into free slots, past the pressure gate.
  slots = deps.readSlots();
  const free = slots.filter(isFree);
  const psi = deps.readPsi();
  for (const { run, job, why } of candidates) {
    if (state.mints.has(job.id)) continue;
    if (!state.firstSeen.has(job.id)) state.firstSeen.set(job.id, now);
    const gate = mayMint({
      free: free.length, busy: config.slots - free.length, k: config.slots, psiSomeAvg10: psi,
      waitedS: now - state.firstSeen.get(job.id),
    });
    if (!gate.ok) {
      if (gate.why !== state.lastGateWhy) deps.log(`job ${job.id} of run ${run.id} waits: ${gate.why}`);
      state.lastGateWhy = gate.why;
      break;
    }
    state.lastGateWhy = '';
    const slot = free.shift();
    const name = jitName(job.id, deps.rand());
    const { runnerId, jit } = await deps.generateJit(name);
    const approved = [...state.approvedRuns.keys()].slice(-APPROVED_MAX);
    try {
      deps.writeGrant(slot.n, grantText({ name, repoId: config.repoId, approvedRunIds: approved, jit }));
    } catch (e) {
      await deps.deleteRunner(runnerId);
      throw e;
    }
    state.mints.set(job.id, { runnerId, name, slot: slot.n, at: now, removed: false });
    deps.log(`minted ${name} for job ${job.id} of run ${run.id} into slot ${slot.n} (${why})`);
  }

  if (state.refusalTimes.length > REFUSAL_ALARM_PER_HOUR && now - state.lastAlarm >= 3600) {
    state.lastAlarm = now;
    deps.log(`alarm: ${state.refusalTimes.length} refused runs named the pool in the last hour; `
      + 'if this is abuse, set CI_POOL_EVENTS to [] and stop the controller');
  }
}

// ── I/O ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The REST client: the App's installation token (scoped to this repository and the four permissions it needs), and
 *  conditional GETs (a 304 costs no rate limit). */
export function makeApi(config, pem, { fetchImpl = fetch, nowS = () => Math.floor(Date.now() / 1000) } = {}) {
  let token = null;
  let tokenExp = 0;
  const etags = new Map();

  async function call(method, path, { body, auth, conditional } = {}) {
    const headers = {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'ccrc-ci-pool',
      authorization: `Bearer ${auth}`,
    };
    const cached = conditional ? etags.get(path) : undefined;
    if (cached) headers['if-none-match'] = cached.etag;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetchImpl(`${API}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 304 && cached) return { status: 200, json: cached.json };
    const text = await res.text();
    let json = null;
    try { json = text === '' ? null : JSON.parse(text); } catch { json = null; }
    if (conditional && res.ok && res.headers.get('etag')) etags.set(path, { etag: res.headers.get('etag'), json });
    return { status: res.status, json };
  }

  async function installationToken() {
    if (token !== null && nowS() < tokenExp - 300) return token;
    const r = await call('POST', `/app/installations/${config.installationId}/access_tokens`, {
      auth: appJwt(config.appId, pem, nowS()),
      body: {
        repository_ids: [config.repoId],
        permissions: { organization_self_hosted_runners: 'write', actions: 'read', pull_requests: 'read', metadata: 'read' },
      },
    });
    if (r.status !== 201 || typeof r.json?.token !== 'string') throw new Error(`installation token: HTTP ${r.status}`);
    token = r.json.token;
    tokenExp = Math.floor(Date.parse(r.json.expires_at) / 1000) || nowS() + 600;
    return token;
  }

  async function get(path, okStatuses = [200]) {
    const r = await call('GET', path, { auth: await installationToken(), conditional: true });
    if (!okStatuses.includes(r.status)) throw new Error(`GET ${path}: HTTP ${r.status}`);
    return r;
  }

  const repo = `/repos/${config.repo}`;
  return {
    async repository() { return (await get(repo)).json; },
    async listRuns(status) {
      const r = await get(`${repo}/actions/runs?status=${status}&per_page=100`);
      return Array.isArray(r.json?.workflow_runs) ? r.json.workflow_runs : [];
    },
    async listJobs(runId) {
      const r = await get(`${repo}/actions/runs/${runId}/jobs?filter=latest&per_page=100`);
      return Array.isArray(r.json?.jobs) ? r.json.jobs : [];
    },
    async pullHeadRepoId(n) {
      const pr = (await get(`${repo}/pulls/${n}`)).json;
      if (pr?.base?.ref !== 'main') return null;
      return id(pr?.head?.repo?.id);
    },
    async isOnMain(sha) {
      if (!/^[0-9a-f]{40}$/.test(sha)) return false;
      const r = await get(`${repo}/compare/${sha}...main?per_page=1`, [200, 404]);
      return r.status === 200 && (r.json?.status === 'ahead' || r.json?.status === 'identical');
    },
    async queueRefOfHead(sha) {
      if (!/^[0-9a-f]{40}$/.test(sha)) return null;
      const r = await get(`${repo}/actions/runs?event=merge_group&head_sha=${sha}&per_page=5`);
      const run = (r.json?.workflow_runs ?? []).find((w) => w?.head_sha === sha && id(w?.head_repository?.id) === config.repoId);
      return typeof run?.head_branch === 'string' ? `refs/heads/${run.head_branch}` : null;
    },
    async generateJit(name) {
      const r = await call('POST', `/orgs/${config.org}/actions/runners/generate-jitconfig`, {
        auth: await installationToken(),
        body: { name, runner_group_id: config.runnerGroupId, labels: [POOL_LABEL], work_folder: '_work' },
      });
      if (r.status !== 201 || typeof r.json?.encoded_jit_config !== 'string' || id(r.json?.runner?.id) === null) {
        throw new Error(`generate-jitconfig: HTTP ${r.status}`);
      }
      return { runnerId: r.json.runner.id, jit: r.json.encoded_jit_config };
    },
    async getRunner(runnerId) {
      const r = await call('GET', `/orgs/${config.org}/actions/runners/${runnerId}`, { auth: await installationToken() });
      if (r.status === 404) return null;
      if (r.status !== 200) throw new Error(`GET runner ${runnerId}: HTTP ${r.status}`);
      return r.json;
    },
    async deleteRunner(runnerId) {
      const r = await call('DELETE', `/orgs/${config.org}/actions/runners/${runnerId}`, { auth: await installationToken() });
      if (r.status !== 204 && r.status !== 404) throw new Error(`DELETE runner ${runnerId}: HTTP ${r.status}`);
    },
    async groupRunners() {
      const r = await get(`/orgs/${config.org}/actions/runner-groups/${config.runnerGroupId}/runners?per_page=100`);
      return Array.isArray(r.json?.runners) ? r.json.runners : [];
    },
  };
}

/** The slots' state, from `/run/ccrc-ci/slot-<n>/`: `ready` (the slot waits), `grant` (handed, not yet taken), `busy`
 *  (the runner name whose container is running). */
export function readSlots(k, root = RUN_ROOT) {
  const out = [];
  for (let n = 1; n <= k; n += 1) {
    const dir = join(root, `slot-${n}`);
    let busyName = null;
    try { busyName = readFileSync(join(dir, 'busy'), 'utf8').trim() || null; } catch { busyName = null; }
    out.push({ n, ready: existsSync(join(dir, 'ready')), grant: existsSync(join(dir, 'grant')), busyName });
  }
  return out;
}

/** Writes a grant atomically, mode 0640; the slot directory is setgid `ccrc-ci`, so the slot's user can read it. */
export function writeGrant(n, text, root = RUN_ROOT) {
  const dir = join(root, `slot-${n}`);
  const tmp = join(dir, '.grant.tmp');
  rmSync(tmp, { force: true });
  writeFileSync(tmp, text, { mode: 0o640, flag: 'wx' });
  renameSync(tmp, join(dir, 'grant'));
}

async function main() {
  const log = (line) => console.log(`ccrc-ci-ctl: ${line}`);
  const c = readConfig(process.env);
  if (!c.ok) { console.error(`ccrc-ci-ctl: refusing to start: ${c.why}`); process.exitCode = 1; return; }
  const { config } = c;
  let pem;
  try { pem = readFileSync(config.keyPath, 'utf8'); } catch {
    console.error('ccrc-ci-ctl: refusing to start: the App key credential is missing'); process.exitCode = 1; return;
  }
  const api = makeApi(config, pem);
  const repo = await api.repository();
  if (id(repo?.id) !== config.repoId || repo?.full_name !== config.repo) {
    console.error(`ccrc-ci-ctl: refusing to start: ${config.repo} answers id ${repo?.id}, not CI_POOL_REPO_ID`);
    process.exitCode = 1;
    return;
  }
  // Start clean: an unconsumed grant from a previous run is withdrawn, and an idle runner of ours is removed (its
  // container, if any, then exits).
  for (let n = 1; n <= config.slots; n += 1) rmSync(join(RUN_ROOT, `slot-${n}`, 'grant'), { force: true });
  for (const r of await api.groupRunners()) {
    if (typeof r?.name === 'string' && r.name.startsWith(`${POOL_LABEL}-`) && r.busy === false) {
      await api.deleteRunner(r.id);
      log(`removed idle runner ${r.name} left from before this start`);
    }
  }
  const pullCache = new Map();
  const mainCache = new Set();
  const deps = {
    config,
    now: () => Math.floor(Date.now() / 1000),
    log,
    rand: () => randomBytes(4).toString('hex'),
    listRuns: api.listRuns,
    listJobs: api.listJobs,
    groupFromThisRepo: (ref) => groupFromThisRepo(ref, {
      repoId: config.repoId,
      pullHeadRepoId: async (n) => {
        if (!pullCache.has(n)) pullCache.set(n, await api.pullHeadRepoId(n));
        return pullCache.get(n);
      },
      isOnMain: async (sha) => {
        if (mainCache.has(sha)) return true;
        const on = await api.isOnMain(sha);
        if (on) mainCache.add(sha);
        return on;
      },
      queueRefOfHead: api.queueRefOfHead,
    }),
    generateJit: api.generateJit,
    getRunner: api.getRunner,
    deleteRunner: api.deleteRunner,
    readSlots: () => readSlots(config.slots),
    writeGrant: (n, text) => writeGrant(n, text),
    readPsi: () => { try { return parsePsi(readFileSync('/proc/pressure/cpu', 'utf8')); } catch { return null; } },
  };
  const state = newState();
  log(`started: ${config.slots} slot(s), repository ${config.repo}`);
  process.exitCode = 0;
  for (;;) {
    try { await tick(deps, state); } catch (e) { log(`pass failed, nothing more minted this pass: ${e?.message ?? e}`); }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`ccrc-ci-ctl: ${e?.message ?? e}`); process.exit(1); });
}
