// Fix round 5 (task 14 follow-up, Important #1 — rated Minor but the round's
// own "most important" item): the property everyone agrees is the point —
// local mode's boot never blocks on the local-caps probe — was guarded by
// NOTHING that runs the real composition root. `lifecycle.test.ts`'s
// non-blocking test MIRRORS `index.ts`'s shape by hand; `readme-holds.test.ts`
// gained a fast TEXT pin against the literal `await` regression the reviewer
// constructed, but a text pin proves the source was not reverted, not that
// the PROPERTY holds at runtime. This file is the slow, real, authoritative
// half: it spawns THIS EXACT FILE (`server/src/index.ts`, via the same `tsx`
// command `package.json`'s own `dev` script runs) as a genuine child process,
// against a genuinely hung `ccd` stub, and measures how long `/health` takes
// to answer — the same methodology the reviewer used live, made permanent.
//
// SENSITIVITY CONTROLS are included deliberately (not just a "does it pass"
// assertion): they spawn COPIES of index.ts that wait before listen (the
// fix reverted, another ccd call killed on its timeout, and a long wait that
// kills nothing) and assert the SAME verdict
// the real row uses goes red on each — proof the real row's clean verdict
// is evidence of the property holding, not merely evidence the harness
// cannot tell a boot that waited from one that did not.
//
// CLEANUP IS ITS OWN CONCERN HERE, deliberately over-engineered relative to
// most test files in this suite: the server under test spawns its OWN
// detached grandchild (`localcaps.ts`'s probe, in its own process GROUP by
// design — see that file's "two residuals" doc comment). Killing the
// server process does NOT reach it; every stub `ccd` this file writes
// therefore records its own PID first, and `afterEach` kills both the
// server and every recorded probe PID's whole group.
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { freePort } from './codexLaneFixture.js';
import { platformDeadline } from './timeScale.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');
const tsx = path.join(serverRoot, 'node_modules', '.bin', 'tsx');
const indexTs = path.join(serverRoot, 'src', 'index.ts');

const PID_FILE_NAME = '.probe-pids';

/** Every invocation of the stub records its OWN pid before doing anything
 *  else — a detached process-group leader, per `localcaps.ts`'s own
 *  `spawn(..., { detached: true })` — so `killEverything` below can reach
 *  it even after the server process that spawned it is gone. */
const writeStubCcd = (home: string, body: string): void => {
  const dir = path.join(home, '.local', 'bin');
  mkdirSync(dir, { recursive: true });
  const p = path.join(dir, 'ccd');
  writeFileSync(p, `#!/bin/sh\necho $$ >> '${path.join(home, PID_FILE_NAME)}'\n${body}\n`);
  chmodSync(p, 0o755);
};

/** A minimal, real `~/.ccrc/accounts.json` — `loadConfig` refuses to boot
 *  without one, by design. */
const writeRoster = (home: string): void => {
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  writeFileSync(path.join(home, '.ccrc', 'accounts.json'), JSON.stringify({
    version: 1,
    accounts: [{
      id: 'claude', label: 'claude', configDirSuffix: '.claude',
      exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic',
    }],
  }));
};

/** A port for the spawned server, which takes it from CCRC_PORT before it
 *  binds and refuses 0 (`loadConfig`), so it cannot bind port 0 and report
 *  back. It comes from the codex-lane fixture's `freePort` (D-6856): free a
 *  moment ago, below the kernel's ephemeral range, and disjoint from every
 *  other live vitest worker's slice. This file once derived a fixed band
 *  (`21000 + pid % 4000`), which overlapped those slices. */
const freshPort = (): Promise<number> => freePort();

/** True while `pid` is a live process. A zombie (exited, not yet reaped by its parent) counts as gone: `kill(pid, 0)`
 *  alone would still succeed on it. */
const isRunning = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    const stat = execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    return stat !== '' && !stat.startsWith('Z');
  } catch {
    return false; // ps exits non-zero when no such process exists
  }
};

let child: ChildProcess | undefined;
/** Every home booted in the current test: `afterEach` kills each one's recorded probe pids. A list, not one slot, so
 *  a test that boots more than once still cleans up every home. */
let bootedHomes: string[] = [];
/** The stderr of the most recent boot, so a boot that never answers can say why in its failure message. */
let lastBootStderr = '';

/** The failure text for a boot that never answered: the budget, and the tail of what the child printed on stderr. */
const neverAnswered = (budgetMs: number): string =>
  `/health never answered within ${budgetMs} ms; the child's stderr:\n${lastBootStderr.slice(-4_000) || '(empty)'}`;

const killGroup = (pid: number, signal: NodeJS.Signals): void => {
  try { process.kill(-pid, signal); } catch { /* already gone, or never a group leader */ }
  try { process.kill(pid, signal); } catch { /* already gone */ }
};

const probePids = (home: string): number[] => {
  const pidFile = path.join(home, PID_FILE_NAME);
  if (!existsSync(pidFile)) return [];
  return readFileSync(pidFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).map(Number)
    .filter((pid) => Number.isInteger(pid) && pid > 0);
};

/** Stops the booted server and every probe it spawned, in every home this test booted. */
const stopBoots = async (): Promise<void> => {
  if (child && child.exitCode === null && child.signalCode === null && typeof child.pid === 'number') {
    // `tsx` (node_modules/.bin/tsx -> tsx/dist/cli.mjs) does NOT exec-replace
    // itself into the node process that actually runs `entry` — it spawns a
    // genuine child (`node --require preflight.cjs --import loader.mjs
    // <entry>`) and stays alive as a supervisor. A plain `child.kill()` only
    // reaches that supervisor; killing it orphans the real server process,
    // which then keeps listening. Measured live: after a plain SIGKILL, the
    // inner node process survived, reparented to PID 1 (systemd --user).
    // Exactly the ccd/grandchild shape already fixed in localcaps.ts (round
    // 4) — same fix, same reason: `detached: true` below makes `child.pid`
    // a process-GROUP leader whose own children inherit that group, so a
    // group kill here reaches both the wrapper and the real server.
    killGroup(child.pid, 'SIGKILL');
  }
  child = undefined;
  for (const home of bootedHomes) for (const pid of probePids(home)) killGroup(pid, 'SIGKILL');
  bootedHomes = [];
  // Let the OS actually release the port before the next boot claims one —
  // cheap insurance against EADDRINUSE flakiness between boots in this file.
  await new Promise((r) => setTimeout(r, 50));
};

afterEach(stopBoots);

/** Boots `entry` (a real file path — `index.ts` or a mutated copy of it) as
 *  a genuine child process and polls `/health` until it answers or the
 *  overall budget runs out. Returns the elapsed ms to a successful answer,
 *  or `null` if the budget was exhausted first. `budgetMs` is generous by
 *  design (this proves an UPPER bound on real boot time, not a tight one) —
 *  the assertions in the tests below are what make it meaningful, not the
 *  budget itself. */
async function timeToHealth(
  home: string, entry: string, port: number, budgetMs: number,
): Promise<number | null> {
  bootedHomes.push(home);
  const start = Date.now();
  child = spawn(tsx, [entry], {
    cwd: serverRoot,
    env: {
      ...process.env,
      CCRC_HOME: home, CCRC_HOST: '127.0.0.1', CCRC_PORT: String(port),
      // Neither push nor a mail token is configured — both are optional,
      // and the warnings they print on stderr are expected noise here.
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    // See `afterEach`: `tsx` spawns its own child node process rather than
    // exec-replacing itself, so this process must lead its own group for a
    // cleanup kill to reach that child too.
    detached: true,
  });
  // Drain stdio so a full pipe buffer can never itself stall the child. Stderr is kept for `neverAnswered`.
  lastBootStderr = '';
  child.stdout?.on('data', () => undefined);
  child.stderr?.on('data', (chunk: Buffer) => { lastBootStderr += chunk.toString('utf8'); });

  while (Date.now() - start < budgetMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.status === 200) {
        const body = await res.json() as { ok?: boolean };
        if (body.ok === true) return Date.now() - start;
      }
    } catch {
      // Connection refused (not listening yet) or the process hasn't
      // bound the port — keep polling.
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

/** The hang guard for one boot against a hung `ccd`, and the matching per-boot share of the test timeout. Wide on
 *  purpose: past the 10s `LOCAL_CAPS_TIMEOUT_MS`, so a mutant that awaits the caps read still answers inside it and is
 *  judged by the same verdict as the real file, and far enough past that a loaded runner cannot turn it into a
 *  timeout flake. Answering inside it is not enough to pass: `HUNG_BOOT_BOUND_MS` below is the bound. It takes the
 *  same Darwin deadline as that bound (D-9459), so on darwin it stays past it (60 s against 24 s) and a slow boot fails
 *  on the bound with its time, not as "never answered". */
const HANG_GUARD_MS = platformDeadline(20_000);

/** The one wall-clock bound on a boot that is meant to be fast: `/health` within 8000 ms. Both the hung-ccd row and
 *  the sibling instant-ccd row use it. Reason for the number: loaded CI runners were measured booting in 2-4 s while
 *  boot was fine, so the old 3 s bound flaked (3092 ms, 3570 ms). The margin is not wide: on a heavily loaded box
 *  (28 busy loops) boot was measured at up to about 6.4 s, so 8 s leaves about 1.6 s there.
 *
 *  Accepted gap: an awaited wait that kills nothing and lasts under about 6 s (8 s less a 2 s boot) is not caught by
 *  the hung-ccd row, and an unconditional slowdown of `index.ts` (one that does not depend on `ccd`) that keeps boot
 *  under 8 s is not caught by the instant-ccd row either. The old 3 s bound could not hold that line without flaking.
 *
 *  A Darwin deadline (D-8398, D-9459), measured: on the macOS runner the hung-ccd row booted in 8084 ms, 6988 ms and
 *  8203 ms (macos.yml runs 47604201830, 47628446721 and 47646290434), so the 8 s bound failed two of three. Each time
 *  check 1 below passed: every ccd call was still running, so the Mac boot is slow there, never a hang. On darwin the
 *  bound is 24 s; Linux keeps 8 s. So on darwin this bound does not catch an await under about 22 s that kills
 *  nothing. Check 1 keeps its strength on both: a boot that outlasts the caps read's own 10 s timeout finds that call
 *  killed (the sleep control below measures it), so of the awaits after the caps read starts, the ones darwin misses
 *  are the ones that end before that timeout. An await before the caps read starts delays the read itself, so no call
 *  is killed and the bound alone sees it: on darwin the gap there is up to about 22 s. */
const HUNG_BOOT_BOUND_MS = platformDeadline(8_000);

/** What the hung-ccd row judges, as a list of failures (empty means boot did not wait). Shared by the real row and
 *  the sensitivity controls, so the controls prove THESE checks go red, not some other harness.
 *
 *  1. Every ccd call boot made is still running when `/health` answers. The stub records one pid per invocation and
 *     sleeps 600 s, so any call that was awaited and ended by a timeout kill (the caps read's own 10s bound, or an
 *     `execFile(..., { timeout })` of any length) is dead by the time listen could follow it. This holds however
 *     slow or fast the box is.
 *  2. `/health` answered within `HUNG_BOOT_BOUND_MS`. This is a wide wall-clock bound, so unlike check 1 it does
 *     depend on load. It catches a long await that kills nothing (a race against a sleep), which check 1 cannot see;
 *     see that constant for its margin and the gap it leaves.
 *  3. The caps read was started at all, so check 1 is not vacuously true. */
async function hungBootVerdict(entry: string): Promise<{ failures: string[]; hungMs: number | null }> {
  const failures: string[] = [];
  const home = mkTmp('ccrc-boot-');
  writeRoster(home);
  // The stub also names the pid of its `caps` read, so check 3 can tell the read was started. It inherits the
  // server's env, so the path comes from `CCRC_HOME`.
  writeStubCcd(home, 'if [ "$1" = caps ]; then echo $$ > "$CCRC_HOME/.caps-pid"; fi\nsleep 600');
  const hungMs = await timeToHealth(home, entry, await freshPort(), HANG_GUARD_MS);
  if (hungMs === null) return { failures: [neverAnswered(HANG_GUARD_MS)], hungMs };

  // Check 1, taken the moment /health answered.
  const dead = probePids(home).filter((pid) => !isRunning(pid));
  if (dead.length > 0) failures.push(`listen followed a ccd call that was killed: pid(s) ${dead.join(', ')} no longer running when /health answered`);

  // Check 2.
  if (hungMs > HUNG_BOOT_BOUND_MS) failures.push(`boot took ${hungMs} ms against a hung ccd, over the ${HUNG_BOOT_BOUND_MS} ms bound`);

  // Check 3.
  const capsPidFile = path.join(home, '.caps-pid');
  const startedBy = Date.now() + 5_000;
  while (!existsSync(capsPidFile) && Date.now() < startedBy) await new Promise((r) => setTimeout(r, 50));
  if (!existsSync(capsPidFile)) failures.push('the local-mode caps read was never started');

  return { failures, hungMs };
}

/** Writes a mutated copy of `index.ts` beside it (its sibling imports are relative, so a temp-dir copy would not
 *  resolve), runs `fn` against it and always removes it. The name is fixed and gitignored, and other suites skip it
 *  by that name while it exists. */
async function withMutant<T>(find: string, replace: string, fn: (mutantPath: string) => Promise<T>): Promise<T> {
  const original = readFileSync(indexTs, 'utf8');
  expect(original, 'the exact text this control mutates must still be present').toContain(find);
  const mutated = original.replace(find, replace);
  expect(mutated, 'the replace must have actually changed something').not.toBe(original);
  const mutantPath = path.join(serverRoot, 'src', '__boot_control_mutant__.ts');
  writeFileSync(mutantPath, mutated);
  try {
    return await fn(mutantPath);
  } finally {
    rmSync(mutantPath, { force: true });
  }
}

/** One boot's guard, the 5s caps-start wait, and slack for cleanup. */
const HUNG_ROW_TIMEOUT_MS = HANG_GUARD_MS + 10_000;

/** The line a control inserts before `app.listen`: an awaited `ccd` call of a verb other than `caps`, killed by
 *  `execFile`'s own `timeout` after `ms`. */
const awaitedExecFile = (ms: number): string =>
  'await new Promise((r) => { void import(\'node:child_process\').then(({ execFile }) => '
  + `execFile(cfg.ccdBin, ['status'], { timeout: ${ms} }, () => r(undefined))); });\n`;

const LISTEN = 'await app.listen({ host: cfg.host, port: cfg.port });';

const isKilledCall = (f: string): boolean => f.startsWith('listen followed a ccd call that was killed');
const isOverBound = (f: string): boolean => f.startsWith('boot took');

describe('the real composition root — boot never blocks on the local-caps probe', () => {
  it('a hung ccd (sleep 600, the reviewer\'s own reproduction) does not delay listen', async () => {
    // The row used to assert a fixed 3s wall clock, which loaded shared runners missed (3092 ms, 3570 ms) while boot
    // was fine. `hungBootVerdict` judges the same property mainly by check 1, which does not depend on load, plus
    // check 2, a wide wall-clock bound: see its comment.
    const { failures } = await hungBootVerdict(indexTs);
    expect(failures).toEqual([]);
  }, HUNG_ROW_TIMEOUT_MS);

  it('a valid, instant ccd also boots fast — the hung case above is not fast merely by refusing connections', async () => {
    const home = mkTmp('ccrc-boot-');
    writeRoster(home);
    writeStubCcd(home, 'echo start\necho stop\necho stop-surface\nexit 0');
    // Waits up to the hang guard so a slow boot fails on the bound below with its time, not as "never answered".
    const elapsed = await timeToHealth(home, indexTs, await freshPort(), HANG_GUARD_MS);
    expect(elapsed, neverAnswered(HANG_GUARD_MS)).not.toBeNull();
    // The same bound as the hung-ccd row (8 s, 24 s on darwin); see `HUNG_BOOT_BOUND_MS` for its margin and the gap
    // it leaves.
    expect(elapsed!).toBeLessThan(HUNG_BOOT_BOUND_MS);
  }, HANG_GUARD_MS + 5_000);

  // THE SENSITIVITY CONTROLS. Without them, "the verdict is clean" could mean either "the property holds" or "these
  // checks cannot see a boot that waited". Each control runs a MUTATED copy of index.ts through the SAME
  // `hungBootVerdict` the real row uses and asserts it goes red on the check that mutant should trip.
  //  - The exact round-4 regression (`await` restored), which the reviewer measured by hand at 10953 ms: the caps
  //    read only settles when its 10s timeout kills it, so check 1 goes red.
  //  - An awaited `execFile` of another verb, killed by its own timeout at 1.5 s and at 4 s: both are inside the bound
  //    (8 s, 24 s on darwin), so only check 1 can see them, and it must.
  //  - An awaited sleep that kills nothing, 2 s past the bound in force (10 s, and 26 s on darwin): check 2 must go
  //    red. Check 1 goes red beside it, because by then the caps read's own 10 s timeout has killed that call; the
  //    control asserts check 2 (measured red with check 2 removed, D-9459). It was a race between the caps read and a
  //    10 s sleep, which that timeout ends at about 10 s: under darwin's 24 s bound, so it could not prove check 2 there.
  it('SENSITIVITY CONTROL: the verdict goes red when the caps read IS awaited', async () => {
    const { failures } = await withMutant(
      'void readLocalCcdCaps(cfg.ccdBin).then((verbs) => {',
      'await readLocalCcdCaps(cfg.ccdBin).then((verbs) => {',
      (mutant) => hungBootVerdict(mutant),
    );
    expect(failures.some(isKilledCall), failures.join('\n')).toBe(true);
  }, HUNG_ROW_TIMEOUT_MS);

  for (const ms of [1_500, 4_000]) {
    it(`SENSITIVITY CONTROL: the verdict goes red when boot awaits an execFile of another verb with a ${ms} ms timeout`, async () => {
      const { failures } = await withMutant(LISTEN, awaitedExecFile(ms) + LISTEN, (mutant) => hungBootVerdict(mutant));
      expect(failures.some(isKilledCall), failures.join('\n')).toBe(true);
    }, HUNG_ROW_TIMEOUT_MS);
  }

  it('SENSITIVITY CONTROL: the verdict goes red when boot awaits a sleep past the bound that kills nothing', async () => {
    const { failures } = await withMutant(
      LISTEN,
      `await new Promise((r) => setTimeout(r, ${HUNG_BOOT_BOUND_MS + 2_000}));\n` + LISTEN,
      (mutant) => hungBootVerdict(mutant),
    );
    expect(failures.some(isOverBound), failures.join('\n')).toBe(true);
  }, HUNG_ROW_TIMEOUT_MS);
});

/** Polls `/api/fleet/health` on the booted server until its `projectPools` answer equals `want` or the budget runs
 *  out, and returns the last answer seen (`undefined` if none was read). Local mode derives `projectPools` from
 *  `fleetState.ccdVerbs` (`poolsEnforcement`), so this is the one wire answer that reads the field the local-mode read
 *  writes, without importing `index.ts`. */
async function projectPoolsWithin(port: number, want: string, budgetMs: number): Promise<string | undefined> {
  const start = Date.now();
  let last: string | undefined;
  while (Date.now() - start < budgetMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/fleet/health`);
      if (res.status === 200) {
        last = (await res.json() as { projectPools?: string }).projectPools;
        if (last === want) return last;
      }
    } catch {
      // Not listening yet — keep polling.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return last;
}

/** One boot's hang guard, then the row's own polls (at most 5 s), and slack for cleanup. These rows only need
 *  `/health` to answer, so they are not timing rows and wait up to the hang guard. */
const LOCAL_ROW_TIMEOUT_MS = HANG_GUARD_MS + 10_000;

// The local-mode writer itself (D-7079): `index.ts`'s `readLocalCcdCaps(...).then(...)` closure records what this
// box's own `ccd caps` answered into `fleetState.ccdVerbs`. Only a booted composition root runs that closure, so these
// rows boot it in local mode against a stub ccd and read the field back through `/api/fleet/health`.
describe('the real composition root — local mode records its own ccd caps', () => {
  it('a ccd whose caps list the project-pool verb is recorded: projectPools turns enforced', async () => {
    const home = mkTmp('ccrc-boot-');
    writeRoster(home);
    writeStubCcd(home, 'echo start\necho stop\necho project-pool\nexit 0');
    const port = await freshPort();
    expect(await timeToHealth(home, indexTs, port, HANG_GUARD_MS), neverAnswered(HANG_GUARD_MS)).not.toBeNull();
    expect(await projectPoolsWithin(port, 'enforced', 5_000)).toBe('enforced');
  }, LOCAL_ROW_TIMEOUT_MS);

  it('a ccd whose caps lack the verb is recorded too: projectPools turns unavailable, not left unknown', async () => {
    const home = mkTmp('ccrc-boot-');
    writeRoster(home);
    writeStubCcd(home, 'echo start\necho stop\nexit 0');
    const port = await freshPort();
    expect(await timeToHealth(home, indexTs, port, HANG_GUARD_MS), neverAnswered(HANG_GUARD_MS)).not.toBeNull();
    expect(await projectPoolsWithin(port, 'unavailable', 5_000)).toBe('unavailable');
  }, LOCAL_ROW_TIMEOUT_MS);

  // The measured rule writes only a non-null list (D-7079): a failed read is "no evidence", so the field stays
  // unwritten and `projectPools` stays 'unknown'. Recording it as `[]` would answer 'unavailable', a false fact.
  // The stub touches a marker when asked `caps` (it inherits the server's env, so the path comes from
  // `CCRC_HOME`, not from this file), so the row waits until the read has demonstrably run, then holds a grace
  // window in which an 'unavailable' answer would end the poll early and fail the assertion.
  it('a ccd whose caps fails is not recorded: projectPools stays unknown after the read ran', async () => {
    const home = mkTmp('ccrc-boot-');
    writeRoster(home);
    writeStubCcd(home, 'if [ "$1" = caps ]; then touch "$CCRC_HOME/.caps-asked"; fi\nexit 1');
    const port = await freshPort();
    expect(await timeToHealth(home, indexTs, port, HANG_GUARD_MS), neverAnswered(HANG_GUARD_MS)).not.toBeNull();
    const marker = path.join(home, '.caps-asked');
    const askedBy = Date.now() + 5_000;
    while (!existsSync(marker) && Date.now() < askedBy) await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(marker), 'the local-mode caps read must have run').toBe(true);
    expect(await projectPoolsWithin(port, 'unavailable', 1_500)).toBe('unknown');
  }, LOCAL_ROW_TIMEOUT_MS);
});
