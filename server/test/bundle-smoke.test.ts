// `.github/ci/bundle-smoke.sh` — the release workflows' proof that a per-platform bundle works on a machine that has
// Node and nothing else (effortless install, wave 4, review fix round 1, findings F1 and F9).
//
// The script has logic of its own (stubs that shadow npm and the compilers, the platform read from `bundle.json`
// against the file name, a pty spawn, a server that must answer /health, an agent that must refuse by name), so it
// is run here the way ci-pipeline.test.ts runs bounded.sh: for real, under an explicit env, on a FAKE bundle built
// per test. No network and no Node pin: the fake node-pty, server and agent are a few lines of JavaScript run by
// the node on PATH. Every row below is a mutation of the fixture, and each check of the script is pinned by at least
// one row that goes red when the check is deleted.
//
// What the fakes saw is written to a directory this test owns (its path is baked into the fake files when the
// bundle is built), because the script removes its own scratch at exit and `env -i` drops any variable the test
// could have passed.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { scaled } from './timeScale.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const SMOKE = join(REPO, '.github', 'ci', 'bundle-smoke.sh');

const realPath = (name: string): string => {
  const p = spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
  if (p === '') throw new Error(`this box has no ${name} — the fixture needs it`);
  return p;
};
const BASH = realPath('bash');
const TAR = realPath('tar');
realPath('curl'); // the script's stage 4 needs it; fail the file loudly rather than every row obscurely
const SKIP = process.platform === 'win32';

interface Fixture {
  /** The platform `bundle.json` states. */
  jsonPlatform?: string;
  /** The platform the tarball's file name carries. */
  namePlatform?: string;
  /** node-pty: loads and spawns (default), spawn throws, spawn prints something else, or the call runs npm. */
  pty?: 'ok' | 'throws' | 'wrong-output' | 'runs-npm' | 'runs-all-stubs';
  /** The agent's own node-pty, when it differs from the server's: it loads, and its spawn behaves as this says. */
  agentPty?: 'ok' | 'throws' | 'wrong-output';
  /** Leave node-pty out of agent/node_modules. */
  noAgentPty?: boolean;
  /** The server: answers /health 200 (default), answers 500, or exits at once. */
  server?: 'ok' | 'health-500' | 'exits';
  /** The agent: refuses naming CCRC_AGENT_TOKEN (default), refuses without naming it, exits 0, or never exits. */
  agent?: 'refuses' | 'refuses-unnamed' | 'exits-0' | 'hangs';
}

const FAKE_PTY = (mode: NonNullable<Fixture['pty']>): string => `
exports.spawn = function spawn() {
  if (${JSON.stringify(mode)} === 'throws') throw new Error('fake pty: no native binary for this platform');
  if (${JSON.stringify(mode)} === 'runs-npm') require('node:child_process').spawnSync('npm', ['rebuild']);
  if (${JSON.stringify(mode)} === 'runs-all-stubs') {
    // Each name is run and its failure tolerated (spawnSync does not throw on a non-zero exit).
    for (const n of ['npm', 'npx', 'cc', 'gcc', 'c++', 'g++', 'clang', 'clang++', 'make']) require('node:child_process').spawnSync(n, []);
  }
  const out = ${JSON.stringify(mode)} === 'wrong-output' ? 'nothing' : 'ok';
  return {
    onData(cb) { setTimeout(() => cb(out), 0); },
    onExit(cb) { setTimeout(() => cb({ exitCode: 0 }), 20); },
  };
};
`;

const fakeServer = (rec: string, mode: NonNullable<Fixture['server']>): string => `
const fs = require('node:fs');
const path = require('node:path');
fs.writeFileSync(path.join(${JSON.stringify(rec)}, 'server-env.json'), JSON.stringify(process.env));
// What the script seeded into HOME/.ccrc before it started the server (cwd is <tree>/server).
const rc = path.join(process.env.HOME, '.ccrc');
const seen = { rosterIdentical: false, tokenShape: false, tokenMode: null };
try {
  seen.rosterIdentical = fs.readFileSync(path.join(rc, 'accounts.json')).equals(fs.readFileSync(path.join('..', 'deploy', 'accounts.default.json')));
} catch {}
try {
  seen.tokenShape = /^[0-9a-f]{64}\\n$/.test(fs.readFileSync(path.join(rc, 'mail.token'), 'utf8'));
  seen.tokenMode = (fs.statSync(path.join(rc, 'mail.token')).mode & 0o777).toString(8);
} catch {}
fs.writeFileSync(path.join(${JSON.stringify(rec)}, 'server-seed.json'), JSON.stringify(seen));
if (${JSON.stringify(mode)} === 'exits') { console.error('fake server: cannot boot'); process.exit(1); }
require('node:http').createServer((req, res) => {
  const ok = req.url === '/health' && ${JSON.stringify(mode)} === 'ok';
  res.statusCode = ok ? 200 : 500;
  res.end(ok ? 'ok' : 'no');
}).listen(Number(process.env.CCRC_PORT), '127.0.0.1');
`;

const fakeAgent = (rec: string, mode: NonNullable<Fixture['agent']>): string => `
const fs = require('node:fs');
const path = require('node:path');
fs.writeFileSync(path.join(${JSON.stringify(rec)}, 'agent-env.json'), JSON.stringify(process.env));
const mode = ${JSON.stringify(mode)};
if (mode === 'hangs') setInterval(() => {}, 1000);
else if (mode === 'exits-0') process.exit(0);
else {
  console.error(mode === 'refuses' ? 'ccrc-agent: CCRC_AGENT_TOKEN is required' : 'ccrc-agent: something is missing');
  process.exit(1);
}
`;

/** A fake `ccrc-<tag>-<platform>.tar.gz` with the files the script reads, and the directory the fakes record into. */
function buildBundle(f: Fixture = {}): { tarball: string; rec: string } {
  const stage = mkTmp('ccrc-bundle-smoke-stage-');
  const out = mkTmp('ccrc-bundle-smoke-out-');
  const rec = mkTmp('ccrc-bundle-smoke-rec-');
  const put = (rel: string, body: string): void => {
    mkdirSync(path.dirname(join(stage, rel)), { recursive: true });
    writeFileSync(join(stage, rel), body);
  };
  const jsonPlatform = f.jsonPlatform ?? 'linux-amd64';
  put('bundle.json', JSON.stringify({ platform: jsonPlatform }) + '\n');
  put('deploy/accounts.default.json', '[{"name":"acct-fixture"}]\n');
  for (const pkg of ['server', 'agent']) {
    if (pkg === 'agent' && f.noAgentPty) continue;
    put(`${pkg}/node_modules/node-pty/package.json`, JSON.stringify({ name: 'node-pty', version: '0.0.0', main: 'index.js' }));
    const mode = pkg === 'agent' && f.agentPty !== undefined ? f.agentPty : (f.pty ?? 'ok');
    put(`${pkg}/node_modules/node-pty/index.js`, FAKE_PTY(mode));
  }
  put('server/dist/server/src/index.js', fakeServer(rec, f.server ?? 'ok'));
  put('agent/dist/agent/src/index.js', fakeAgent(rec, f.agent ?? 'refuses'));
  const tarball = join(out, `ccrc-v9.9.9-${f.namePlatform ?? 'linux-amd64'}.tar.gz`);
  const r = spawnSync(TAR, ['-czf', tarball, '-C', stage, '.'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture tar failed: ${r.stderr}`);
  return { tarball, rec };
}

interface Run { status: number | null; stdout: string; stderr: string; tmp: string; rec: string }

/** Runs the script on a fake bundle under an explicit env: a fixture HOME, the test's own TMPDIR, the caller's PATH
 *  (the script prepends its stubs) and one CCRC_* variable that `env -i` must keep from the server and the agent. */
function run(f: Fixture = {}, waits: { health: number; agent: number } = { health: 3, agent: 3 },
  spawnTimeoutMs: number = SPAWN_TIMEOUT_MS): Run {
  const { tarball, rec } = buildBundle(f);
  const tmp = mkTmp('ccrc-bundle-smoke-tmp-');
  const home = mkTmp('ccrc-bundle-smoke-home-');
  // A group of its own (#896): a timeout kills the server and agent the script started, not only the script.
  const r = spawnSyncGroup(BASH, [SMOKE, tarball], {
    encoding: 'utf8', timeout: spawnTimeoutMs, cwd: home,
    env: {
      PATH: process.env.PATH ?? '', HOME: home, TMPDIR: tmp, CCRC_LEAK_PROBE: 'leaked',
      BUNDLE_SMOKE_HEALTH_WAIT_S: String(waits.health), BUNDLE_SMOKE_AGENT_WAIT_S: String(waits.agent),
    },
  });
  // A hang is named here, with what the script had printed, rather than left to vitest's own per-test limit (M8).
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') {
    const tail = (s: string | null): string => (s ?? '').split('\n').slice(-20).join('\n');
    throw new Error(`the bundle smoke script timed out after ${spawnTimeoutMs} ms and its process group was killed.\n`
      + `--- stdout (last 20 lines) ---\n${tail(r.stdout)}\n--- stderr (last 20 lines) ---\n${tail(r.stderr)}`);
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, tmp, rec };
}

const recorded = <T = Record<string, string>>(rec: string, file: string): T =>
  JSON.parse(readFileSync(join(rec, file), 'utf8')) as T;
interface Seeded { rosterIdentical: boolean; tokenShape: boolean; tokenMode: string | null }

// The spawn's own timeout sits below the case limit, so a hung script is reported by `run` as a bundle smoke timeout
// that names the script, and never as vitest's anonymous "Test timed out" (M8). The suite's default per-test limit
// (20 s on Linux) is below the spawn timeout, so the cases that run the script carry a limit of their own.
const SPAWN_TIMEOUT_MS = scaled(60_000);
const CASE_TIMEOUT_MS = scaled(120_000);

describe.skipIf(SKIP)('.github/ci/bundle-smoke.sh on a fake bundle', { timeout: CASE_TIMEOUT_MS }, () => {
  it('a sound bundle passes every stage and prints its platform', () => {
    const r = run();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    for (const n of [1, 2, 3, 4, 5, 6]) expect(r.stdout, `stage ${n}`).toContain(`bundle-smoke: stage ${n} ok`);
    expect(r.stdout).toContain('bundle-smoke: ok linux-amd64');
    expect(r.stdout).toContain('agent exit 1, names CCRC_AGENT_TOKEN');
  });

  it('the usage error: no argument, or a file that is not there, exits 2', () => {
    const none = spawnSync(BASH, [SMOKE], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
    expect(none.status).toBe(2);
    expect(none.stderr).toContain('usage: bundle-smoke.sh');
    const gone = spawnSync(BASH, [SMOKE, join(mkTmp('ccrc-bundle-smoke-none-'), 'absent.tar.gz')], {
      encoding: 'utf8', env: { PATH: process.env.PATH ?? '' },
    });
    expect(gone.status).toBe(2);
  });

  it('a bundle that runs npm trips its stub: the script fails at stage 6 and names the stub', () => {
    // The fake pty shells out to npm at spawn, and ignores npm's answer, so stages 1 to 5 pass: only the stub
    // call log (stage 6) can tell. The stub answers 127 and logs its name.
    const r = run({ pty: 'runs-npm' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('bundle-smoke: FAIL: a stub was called');
    expect(r.stderr).toMatch(/--- stub calls ---\nnpm\n/);
    expect(r.stdout).not.toContain('bundle-smoke: ok');
  });

  it('all nine stubs shadow their tool: a bundle that runs any of them is caught, each name in the stub-call log', () => {
    const r = run({ pty: 'runs-all-stubs' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('bundle-smoke: FAIL: a stub was called');
    expect(r.stderr).toContain('--- stub calls ---\nnpm\nnpx\ncc\ngcc\nc++\ng++\nclang\nclang++\nmake\n');
  });

  it('the server finds the account roster seeded from the bundle\'s own deploy/accounts.default.json, byte for byte', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(recorded<Seeded>(r.rec, 'server-seed.json').rosterIdentical).toBe(true);
  });

  it('the server finds a random mail token seeded: 64 hex characters and a newline, mode 0600', () => {
    const r = run();
    expect(r.status).toBe(0);
    const seen = recorded<Seeded>(r.rec, 'server-seed.json');
    expect(seen.tokenShape).toBe(true);
    expect(seen.tokenMode).toBe('600');
  });

  it('a bundle.json platform that differs from the file name fails, naming both', () => {
    const r = run({ jsonPlatform: 'darwin-arm64', namePlatform: 'linux-amd64' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("bundle.json says platform 'darwin-arm64', the file name says 'linux-amd64'");
    expect(r.stdout).not.toContain('bundle-smoke: ok');
  });

  it('the platform is read from the file name: the last two dash parts before .tar.gz', () => {
    const r = run({ jsonPlatform: 'darwin-arm64', namePlatform: 'darwin-arm64' });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('bundle-smoke: ok darwin-arm64');
  });

  it('a node-pty that loads but cannot spawn fails at stage 3', () => {
    const r = run({ pty: 'throws' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("server's node-pty loads but cannot spawn a pty");
  });

  it('an agent whose node-pty loads but cannot spawn fails at stage 3, naming the agent and not the server (R3)', () => {
    // The server's pty works, so only the agent's own spawn can tell (a Mac bundle's agent can lack the helper's
    // execute bit while the server's has it).
    const r = run({ pty: 'ok', agentPty: 'throws' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("agent's node-pty loads but cannot spawn a pty");
    expect(r.stderr).not.toContain("server's node-pty loads but cannot spawn a pty");
    expect(r.stdout).not.toContain('stage 3 ok');
  });

  it('a server whose node-pty cannot spawn is named as the server, with the agent\'s working', () => {
    const r = run({ pty: 'throws', agentPty: 'ok' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("server's node-pty loads but cannot spawn a pty");
    expect(r.stderr).not.toContain("agent's node-pty loads but cannot spawn a pty");
  });

  it('a pty that spawns but prints something else fails at stage 3', () => {
    const r = run({ pty: 'wrong-output' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("server's node-pty loads but cannot spawn a pty");
  });

  it('a bundle whose agent has no node-pty fails at stage 3, naming agent/', () => {
    const r = run({ noAgentPty: true });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('node-pty does not load from agent/');
  });

  it('a server that answers /health with 500 fails at stage 4 after its wait', () => {
    const r = run({ server: 'health-500' }, { health: 2, agent: 3 });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('/health did not answer 200 within 2s');
    expect(r.stdout).not.toContain('stage 4 ok');
  });

  it('a server that exits before it answers fails at stage 4 at once, with its own log', () => {
    const r = run({ server: 'exits' }, { health: 30, agent: 3 });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the server exited before /health answered');
    expect(r.stderr).toContain('fake server: cannot boot');
  });

  it('an agent that exits 1 without naming CCRC_AGENT_TOKEN fails at stage 5', () => {
    const r = run({ agent: 'refuses-unnamed' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("the agent's refusal does not name CCRC_AGENT_TOKEN");
    expect(r.stdout).not.toContain('stage 5 ok');
  });

  it('an agent that exits 0 with no token fails at stage 5', () => {
    const r = run({ agent: 'exits-0' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the agent exited 0 with no token');
  });

  it('an agent that never exits fails at stage 5 as a hang, after its wait', () => {
    const r = run({ agent: 'hangs' }, { health: 3, agent: 2 });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the agent did not exit within 2s with no token (a hang)');
  });

  it('the server and the agent run under `env -i`: only the named variables, TMUX_TMPDIR inside the script\'s scratch (F9)', () => {
    const r = run();
    expect(r.status).toBe(0);
    const server = recorded(r.rec, 'server-env.json');
    const agent = recorded(r.rec, 'agent-env.json');
    // macOS adds __CF_USER_TEXT_ENCODING to a node started under `env -i`; that is the platform's, not the script's.
    const keys = (env: Record<string, string>): string[] => Object.keys(env).filter((k) => !k.startsWith('__CF')).sort();
    expect(keys(server)).toEqual(['CCRC_FLEET', 'CCRC_PORT', 'HOME', 'PATH', 'TMPDIR', 'TMUX_TMPDIR']);
    expect(keys(agent)).toEqual(['HOME', 'PATH', 'TMPDIR', 'TMUX_TMPDIR']);
    for (const [who, env] of [['server', server], ['agent', agent]] as const) {
      expect(env.TMUX_TMPDIR, `${who}: TMUX_TMPDIR is its scratch TMPDIR`).toBe(env.TMPDIR);
      expect(env.TMPDIR.startsWith(`${r.tmp}/bundle-smoke.`), `${who}: the scratch is under the caller's TMPDIR`).toBe(true);
      expect(env.HOME.startsWith(`${r.tmp}/bundle-smoke.`), `${who}: HOME is a scratch HOME, not the caller's`).toBe(true);
      expect(env, `${who}: a caller's CCRC_* variable must not reach it`).not.toHaveProperty('CCRC_LEAK_PROBE');
    }
    expect(server.CCRC_FLEET).toBe('local');
    expect(Number(server.CCRC_PORT)).toBeGreaterThan(0);
    // The stubs are first on the PATH the server and the agent get, so a bundle's own `npm` call cannot reach npm.
    expect(server.PATH.split(':')[0]).toMatch(/\/bundle-smoke\.[^/]+\/stubs$/);
  });

  it('a script that outlasts its spawn timeout is reported as a bundle smoke timeout, with its output so far (M8)', () => {
    // The server answers /health 500 and the script is told to wait 30 s, so a 4 s spawn timeout cuts it short.
    let message = '';
    try {
      run({ server: 'health-500' }, { health: 30, agent: 3 }, 4_000);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('the bundle smoke script timed out after 4000 ms');
    expect(message).toContain('bundle-smoke: stage 3 ok');
  });

  it('the script removes its scratch directory at exit, pass or fail', () => {
    const ok = run();
    expect(ok.status).toBe(0);
    expect(existsSync(ok.tmp) && readdirOf(ok.tmp)).toEqual([]);
    const bad = run({ agent: 'exits-0' });
    expect(bad.status).toBe(1);
    expect(existsSync(bad.tmp) && readdirOf(bad.tmp)).toEqual([]);
  });
});

const readdirOf = (dir: string): string[] => readdirSync(dir);
