// drive.mjs — runs the one-command install on a clean machine under a pseudo-terminal, answers its prompts, asserts the
// result and records the measured time (effortless install wave 11, task 3b, call 5008, D-9450).
//
//   node drive.mjs --platform <p> --case <one-command|fallback|pipe> --serve-env <file>
//                  (--boot-env <file> | --user-env <file>) --out <dir> --logs <dir>
//
// Linux when --boot-env (boot-linux.sh's file): the machine is the container, reached with ssh. macOS when --user-env
// (macos-user.sh's file): the machine is the fresh admin user on this runner, reached with `sudo -iu`. The release the
// machine installs is served by serve-release.sh (--serve-env).
//
// It runs on a hosted CI runner only, and never anywhere else: it drives a real install, with a container or a user it
// did not make itself. Every decision (what to answer, what the box must say, the times record, the gate) is in
// lib.mjs, which the server suite unit-tests; this file is the I/O around it.
//
// It never works around a missing systemd user manager or a failed step: it fails the run, naming what it measured.
// One line per phase (`drive: …`), and the last line is `drive: PASS <platform> <case>` or
// `drive: FAIL <platform> <case>: <reason>` with the matching exit code. The macOS password is never printed or logged:
// the responder keeps it out of every loggable field, and the transcript is written through `redact`.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pty from 'node-pty';
import * as lib from './lib.mjs';

const MIN = 60 * 1000;
const INTERACTIVE_DEADLINE_MS = 25 * MIN;
const PROBE_DEADLINE_MS = 2 * MIN;

class Fail extends Error {}

const say = (line) => console.log(`drive: ${line}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks `fn` (answering `{ok, detail}`) every `everyMs` until it is ok or `deadlineMs` has passed; the last answer. */
async function poll(fn, { everyMs, deadlineMs }) {
  const end = Date.now() + deadlineMs;
  for (;;) {
    const last = await fn();
    if (last.ok || Date.now() + everyMs > end) return last;
    await sleep(everyMs);
  }
}

const head = (text, n = 300) => {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

// ───────────────────────────── running things on the box ─────────────────────────────

/** A plain child process with a deadline: `{code, stdout, stderr, timedOut}`. */
function runPlain(command, argv, deadlineMs) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    };
    const child = spawn(command, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, deadlineMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (error) => {
      stderr += `${error.message}\n`;
      finish(-1);
    });
    child.on('close', (code) => finish(timedOut ? -1 : (code ?? -1)));
  });
}

/** macOS: `cmd` as a script file in a fresh 0755 directory under /tmp, for `sudo -iu e2e-user /bin/bash <file>`. */
function scriptFile(cmd) {
  const dir = mkdtempSync('/tmp/e2e-drive-');
  chmodSync(dir, 0o755);
  const file = path.join(dir, 'run.sh');
  writeFileSync(file, `#!/bin/bash\n${cmd}\n`);
  chmodSync(file, 0o755);
  return file;
}

/** The program and arguments that run `cmd` on the box; `tty` is the interactive form. */
function boxCommand(ctx, cmd, tty) {
  if (ctx.linux) return { command: 'ssh', argv: ['-F', ctx.boot.E2E_SSH_CONFIG, tty ? '-tt' : '-T', ctx.boot.E2E_SSH_HOST, cmd] };
  return { command: 'sudo', argv: ['-iu', ctx.user.E2E_USER, '/bin/bash', scriptFile(cmd)] };
}

const plain = (ctx, cmd, deadlineMs = PROBE_DEADLINE_MS) => {
  const { command, argv } = boxCommand(ctx, cmd, false);
  return runPlain(command, argv, deadlineMs);
};
/** A probe: the command with the installed tools on PATH. */
const probe = (ctx, cmd, deadlineMs = PROBE_DEADLINE_MS) => plain(ctx, lib.probeScript(cmd), deadlineMs);

/**
 * An interactive run under node-pty. The responder answers the prompts; the raw stream goes (password redacted) to
 * the transcript. Resolves `{exitCode, timedOut, failure, captures, tail}` once the process ends.
 */
function interactive(ctx, cmd, label) {
  const { command, argv } = boxCommand(ctx, cmd, true);
  const responder = lib.createResponder({ password: ctx.password });
  const transcript = path.join(ctx.args.logs, `transcript-${ctx.args.platform}-${ctx.args.caseName}.log`);
  appendFileSync(transcript, `\n===== ${label} =====\n`);
  return new Promise((resolve) => {
    let done = false;
    let timedOut = false;
    let failure = null;
    let tail = '';
    let chain = Promise.resolve();
    const proc = pty.spawn(command, argv, { name: 'xterm-256color', cols: 200, rows: 50, cwd: process.cwd(), env: process.env });
    const settle = (exitCode) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ exitCode, timedOut, failure, captures: responder.captures(), tail: lib.redact(tail, ctx.password) });
    };
    // The first kill is a hangup. A child that ignores it (sudo relays the signal and waits for its script) is killed
    // hard 10 s later, and if even that leaves no exit event the run is settled anyway, so the FAIL line and the times
    // file are not lost to the job's own timeout.
    const kill = () => {
      proc.kill();
      setTimeout(() => {
        if (done) return;
        try { process.kill(proc.pid, 'SIGKILL'); } catch { /* already gone */ }
        setTimeout(() => settle(-1), 5 * 1000);
      }, 10 * 1000);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, INTERACTIVE_DEADLINE_MS);
    // A short pause before each answer: a program that changes the terminal's mode after printing its prompt can
    // discard what was typed ahead of it.
    const type = (answers) => {
      for (const answer of answers) {
        chain = chain.then(async () => {
          await sleep(200);
          if (!done) proc.write(answer);
        });
      }
    };
    proc.onData((data) => {
      appendFileSync(transcript, lib.redact(data, ctx.password));
      tail = (tail + lib.stripAnsi(data)).slice(-8192);
      const result = responder.feed(data, Date.now());
      for (const note of result.notes) say(`${label}: ${note}`);
      type(result.answers);
      if (result.failures.length > 0 && failure === null) {
        failure = result.failures[0];
        chain = chain.then(() => sleep(1000)).then(() => { if (!done) kill(); });
      }
    });
    proc.onExit(({ exitCode }) => settle(exitCode));
  });
}

/** What ended an interactive run badly, as a sentence; null when it ended well. */
function badEnd(run, what, exitFailure = `${what} exited ${run.exitCode}`) {
  if (run.failure) return run.failure;
  if (run.timedOut) return `${what} did not finish within 25 minutes`;
  if (run.exitCode !== 0) return exitFailure;
  return null;
}

// ───────────────────────────── the byte counters ─────────────────────────────

function readCounter(command, argv) {
  const run = spawnSync(command, argv, { encoding: 'utf8', timeout: 20000 });
  if (run.error || run.status !== 0) throw new Fail(`could not read a byte counter (${command} ${argv.join(' ')}): ${head(run.error?.message ?? run.stderr)}`);
  return run.stdout;
}

/** Linux: the shaper's `Sent <n> bytes`. macOS: the default interface's received bytes plus the release server's served bytes. */
function sampleBytes(ctx) {
  if (ctx.linux) {
    const sent = lib.parseTcSent(readCounter('sudo', ['tc', '-s', 'qdisc', 'show', 'dev', ctx.boot.E2E_VETH]));
    if (sent === null) throw new Fail(`tc -s qdisc show dev ${ctx.boot.E2E_VETH} printed no "Sent <n> bytes"`);
    return sent;
  }
  if (ctx.iface === undefined) {
    ctx.iface = lib.parseDefaultInterface(readCounter('route', ['-n', 'get', 'default']));
    if (ctx.iface === null) throw new Fail('route -n get default named no interface');
  }
  const received = lib.parseNetstatIbytes(readCounter('netstat', ['-ibn', '-I', ctx.iface]));
  if (received === null) throw new Fail(`netstat -ibn -I ${ctx.iface} showed no <Link#…> row with Ibytes`);
  const servedFile = path.join(ctx.serve.E2E_SERVE_LOG, 'served-bytes');
  const served = existsSync(servedFile) ? lib.parseServedBytes(readFileSync(servedFile, 'utf8')) : 0;
  if (served === null) throw new Fail(`${servedFile} holds no byte count`);
  return received + served;
}

// ───────────────────────────── the assertions (a to e) ─────────────────────────────

const check = async (failures, name, fn) => {
  try {
    const reason = await fn();
    if (reason) failures.push(`${name}: ${reason}`);
    else say(`ok ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
};

async function assertGitEmail(ctx) {
  const run = await probe(ctx, 'git config --global user.email');
  const got = run.stdout.trim();
  return got === lib.GIT_EMAIL ? null : `git config --global user.email read ${JSON.stringify(got)} (exit ${run.code}${run.stderr ? `, ${head(run.stderr, 120)}` : ''}), not ${lib.GIT_EMAIL}`;
}

async function assertSessionRunning(ctx) {
  const setup = await probe(ctx, 'cat "$HOME/.ccrc/setup.json"');
  // The finish records the session only when it saw it running within its own 30 s wait. A session that came up later
  // leaves no id: it is `<account>-<project>`, and then `ccd ls` is the judge, for up to 60 s.
  const account = lib.sessionIdOf(setup.stdout) === null ? await probe(ctx, lib.ACCOUNT_PROBE) : { stdout: '' };
  const derived = lib.deriveSessionId(setup.stdout, account.stdout);
  if (!derived.ok) return `${derived.reason} (setup.json: exit ${setup.code}, read ${JSON.stringify(head(setup.stdout, 160))})`;
  const { id } = derived;
  const seconds = derived.source === 'setup.json' ? 90 : 60;
  if (derived.source === 'derived') say(`b: setup.json records no session; looking for ${id} in ccd ls`);
  let last = '';
  const answer = await poll(async () => {
    const ls = await probe(ctx, '"$HOME/.local/bin/ccd" ls');
    last = ls.stdout;
    return { ok: lib.isRunning(ls.stdout, id) };
  }, { everyMs: 3000, deadlineMs: seconds * 1000 });
  const how = derived.source === 'derived' ? ' (not recorded in setup.json; derived from the roster\'s first account and the project)' : '';
  return answer.ok ? null : `session ${id}${how} did not show running in ccd ls within ${seconds} s (last answer: ${JSON.stringify(head(last, 240))})`;
}

async function assertConsole(ctx, captures) {
  const port = lib.consolePort(captures.consoleUrl);
  if (port === null) return `the finish printed no usable "Console: http://127.0.0.1:<port>/" line (captured ${JSON.stringify(captures.consoleUrl)})`;
  let seen = '';
  const onBox = await poll(async () => {
    const run = await probe(ctx, `curl -fsS -o /dev/null -w '%{http_code}' http://127.0.0.1:${port}/health`);
    seen = `${run.stdout.trim()} (exit ${run.code})`;
    return { ok: run.code === 0 && run.stdout.trim() === '200' };
  }, { everyMs: 2000, deadlineMs: 30 * 1000 });
  if (!onBox.ok) return `/health on the box answered ${seen}, not 200, within 30 s`;
  if (!ctx.linux) return null;
  const tunnel = lib.tunnelArgv(captures.tunnelLine, ctx.boot.E2E_SSH_CONFIG);
  if (!tunnel.ok) return tunnel.reason;
  say(`tunnel: ${tunnel.argv.join(' ')}`);
  const child = spawn(tunnel.argv[0], tunnel.argv.slice(1), { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  let exited = null;
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('close', (code) => { exited = code ?? -1; });
  child.on('error', (error) => { stderr += error.message; exited = -1; });
  try {
    let got = 'nothing';
    const through = await poll(async () => {
      if (exited !== null) return { ok: true, early: true };
      try {
        const res = await fetch(`http://127.0.0.1:${tunnel.port}/health`, { signal: AbortSignal.timeout(3000) });
        got = `HTTP ${res.status}`;
        return { ok: res.status === 200 };
      } catch (error) {
        got = error.cause?.code ?? error.name;
        return { ok: false };
      }
    }, { everyMs: 1000, deadlineMs: 30 * 1000 });
    if (through.early) return `the tunnel ssh ended early (exit ${exited}): ${head(stderr, 240)}`;
    return through.ok ? null : `http://127.0.0.1:${tunnel.port}/health through the tunnel answered ${got}, not 200, within 30 s`;
  } finally {
    child.kill();
  }
}

/** How often the venv wait asks whether the build's job is alive: every third poll (30 s), two readings in a row. */
const VENV_LIVENESS_EVERY = 3;

async function assertVenv(ctx) {
  let dead = 0;
  let polls = 0;
  const waited = await poll(async () => {
    polls += 1;
    const run = await probe(ctx, 'if [ -e "$HOME/.ccrc/graphify-venv" ] && [ ! -e "$HOME/.ccrc/graphify-venv.building" ]; then echo READY; fi');
    const ready = run.stdout.includes('READY');
    // A build whose job is gone never writes the venv: stop at once (lib.venvWaitStep), do not wait out the bound.
    // The job is asked about on every third poll that did not find the venv; the other polls only look for it.
    if (!ready && polls % VENV_LIVENESS_EVERY !== 0) return { ok: false };
    let marker = null;
    let alive = null;
    if (!ready) {
      marker = await readVenvMarker(ctx);
      const test = marker === null ? null : lib.venvAliveProbe(marker);
      if (test !== null) alive = lib.venvAliveReading((await probe(ctx, test)).code);
    }
    const step = lib.venvWaitStep(dead, { ready, marker, alive });
    dead = step.dead;
    return { ok: step.done, failure: step.failure, marker };
  }, { everyMs: 10 * 1000, deadlineMs: 15 * MIN });
  if (waited.ok && !waited.failure) return null;
  if (waited.ok) {
    await keepVenvLog(ctx, waited.marker);
    return waited.failure;
  }
  return venvBoundPassed(ctx);
}

/** The build's marker text, or null when none stands. */
async function readVenvMarker(ctx) {
  const markerRun = await probe(ctx, 'cat "$HOME/.ccrc/graphify-venv.building" 2>/dev/null');
  return markerRun.code === 0 && markerRun.stdout.trim() !== '' ? markerRun.stdout : null;
}

/** Keep the build's log in --logs, so the first run on a runner explains itself (macOS keeps no journal). */
async function keepVenvLog(ctx, marker) {
  const logRun = await probe(ctx, `tail -n 2000 -- ${lib.venvLogWord(marker)} 2>&1`);
  const logFile = path.join(ctx.args.logs, `venv-${ctx.args.platform}-${ctx.args.caseName}.log`);
  writeFileSync(logFile, `${lib.redact(logRun.stdout, ctx.password)}\n--- tail exit ${logRun.timedOut ? 'timeout' : logRun.code} ---\n`);
  say(`d: the venv build's log was kept in ${path.basename(logFile)}`);
}

/**
 * The bound passed: read the marker, ask whether its job is alive, and keep the build's log (a dead build reads
 * differently from a slow one).
 */
async function venvBoundPassed(ctx) {
  const marker = await readVenvMarker(ctx);
  let alive = null;
  if (marker !== null) {
    const test = lib.venvAliveProbe(marker);
    alive = test === null ? false : lib.venvAliveReading((await probe(ctx, test)).code);
  }
  await keepVenvLog(ctx, marker);
  return lib.venvBoundFailure({ marker, alive });
}

async function assertDoctor(ctx) {
  const run = await probe(ctx, '"$HOME/.local/bin/ccrc" doctor', 5 * MIN);
  writeFileSync(path.join(ctx.args.logs, `doctor-${ctx.args.platform}-${ctx.args.caseName}.log`), `${run.stdout}${run.stderr ? `\n--- stderr ---\n${run.stderr}` : ''}\n--- exit ${run.timedOut ? 'timeout' : run.code} ---\n`);
  if (run.timedOut) return 'doctor did not answer within 5 minutes';
  const verdict = lib.doctorVerdict(run.code, run.stdout);
  return verdict.ok ? null : verdict.reason;
}

// ───────────────────────────── the three cases ─────────────────────────────

/** A byte reading, or null with the reason (a failed read is a failure to report, never a reason to stop). */
function tryBytes(ctx, unmeasured) {
  try {
    return sampleBytes(ctx);
  } catch (error) {
    unmeasured.push(error.message);
    return null;
  }
}

async function installOneCommand(ctx, failures) {
  const unmeasured = [];
  const before = tryBytes(ctx, unmeasured);
  const t0 = Date.now();
  say('one-command: running the one command under a terminal');
  const run = await interactive(ctx, lib.oneCommand(ctx.urls), 'one-command');
  const after = tryBytes(ctx, unmeasured);
  const tFirst = run.captures.firstQuestionMs;
  say(`one-command: ended (exit ${run.exitCode}); first question at ${tFirst === null ? 'never' : `${((tFirst - t0) / 1000).toFixed(1)} s`}`);
  // The times file is written HERE, before any assertion runs and whatever they find: a red leg's time is still a
  // measurement, and the gate's own failure comes back beside the record, not instead of it.
  const outcome = lib.timesOutcome({ platform: ctx.args.platform, shaped: ctx.linux, t0Ms: t0, tFirstMs: tFirst, before, after, why: unmeasured.join('; ') });
  if (outcome.record !== null) {
    mkdirSync(ctx.args.out, { recursive: true });
    writeFileSync(path.join(ctx.args.out, `install-times-${ctx.args.platform}.json`), `${JSON.stringify(outcome.record)}\n`);
  }
  for (const note of outcome.notes) say(note);
  failures.push(...outcome.failures);
  return run;
}

async function installPlain(ctx, cmd, label, failures) {
  say(`${label}: running the install with no terminal`);
  const run = await plain(ctx, cmd, INTERACTIVE_DEADLINE_MS);
  say(`${label}: ended (exit ${run.timedOut ? 'timeout' : run.code})`);
  appendFileSync(path.join(ctx.args.logs, `transcript-${ctx.args.platform}-${ctx.args.caseName}.log`), `\n===== ${label} (plain) =====\n${lib.redact(run.stdout + run.stderr, ctx.password)}\n`);
  if (run.timedOut) {
    failures.push(`${label} did not finish within 25 minutes`);
    return run;
  }
  // The bootstrap's exit is its final doctor's, run before the finish: lib.bootstrapVerdict says whether it fails the case.
  const verdict = lib.bootstrapVerdict(ctx.args.caseName, run.code);
  if (verdict.notice !== null) {
    say(verdict.notice);
    appendFileSync(path.join(ctx.args.logs, `transcript-${ctx.args.platform}-${ctx.args.caseName}.log`), `\ndrive: ${verdict.notice}\n`);
  }
  if (!verdict.ok) failures.push(`${verdict.failure}: ${head(run.stderr || run.stdout, 300)}`);
  return run;
}

async function fallbackReady(ctx) {
  let last = '';
  const answer = await poll(async () => {
    const run = await probe(ctx, 'curl -fsS http://127.0.0.1:7788/api/setup');
    last = run.stdout;
    return { ok: run.code === 0 && lib.setupOpen(run.stdout) };
  }, { everyMs: 3000, deadlineMs: 60 * 1000 });
  if (!answer.ok) return `GET /api/setup did not answer claude "open" with a claudeCommand within 60 s (last: ${JSON.stringify(head(last, 200))})`;
  const page = await probe(ctx, 'curl -fsS http://127.0.0.1:7788/');
  if (!/<html/i.test(page.stdout)) return `GET / on port 7788 holds no <html (exit ${page.code}, read ${JSON.stringify(head(page.stdout, 120))})`;
  return null;
}

async function runCase(ctx) {
  const failures = [];
  let finished = null;
  if (ctx.args.caseName === 'one-command') {
    finished = await installOneCommand(ctx, failures);
    const bad = badEnd(finished, 'the one command', lib.bootstrapVerdict('one-command', finished.exitCode).failure);
    if (bad) failures.unshift(bad);
  } else {
    const install = ctx.args.caseName === 'fallback' ? lib.fallbackInstall(ctx.urls) : lib.pipeInstall(ctx.urls);
    await installPlain(ctx, install, ctx.args.caseName, failures);
    if (failures.length === 0 && ctx.args.caseName === 'fallback') {
      const reason = await fallbackReady(ctx);
      if (reason) failures.push(reason);
      else say('fallback: the console is up and the finish is open');
    }
    if (failures.length === 0) {
      say(`${ctx.args.caseName}: finishing under a terminal`);
      finished = await interactive(ctx, lib.SETUP_COMMAND, 'finish');
      const bad = badEnd(finished, 'the finish');
      if (bad) failures.push(bad);
    }
  }
  // A run that did not end by itself leaves nothing the assertions could measure.
  const ended = finished !== null && !finished.timedOut && !finished.failure;
  if (!ended) {
    if (finished?.tail) say(`the last of the terminal:\n${finished.tail.split('\n').slice(-30).join('\n')}`);
    return failures;
  }
  const captures = finished.captures;
  await check(failures, 'a: global git email', () => assertGitEmail(ctx));
  await check(failures, 'b: session running', () => assertSessionRunning(ctx));
  await check(failures, 'c: console answers', () => assertConsole(ctx, captures));
  await check(failures, 'd: code map venv', () => assertVenv(ctx));
  await check(failures, 'e: doctor', () => assertDoctor(ctx));
  if (failures.length > 0 && finished.tail) say(`the last of the terminal:\n${finished.tail.split('\n').slice(-30).join('\n')}`);
  return failures;
}

// ───────────────────────────── setup ─────────────────────────────

/** macOS: node-pty's spawn-helper ships without its exec bit, and pty.spawn then fails `posix_spawnp failed.` */
function fixSpawnHelper() {
  const require = createRequire(import.meta.url);
  const root = path.dirname(require.resolve('node-pty/package.json'));
  for (const candidate of [path.join(root, 'prebuilds', `darwin-${process.arch}`, 'spawn-helper'), path.join(root, 'build', 'Release', 'spawn-helper')]) {
    const st = statSync(candidate, { throwIfNoEntry: false });
    if (st && (st.mode & 0o111) !== 0o111) {
      chmodSync(candidate, 0o755);
      say(`made ${path.relative(root, candidate)} executable`);
    }
  }
}

function readEnv(file, names, what) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new Fail(`cannot read the ${what} env file ${file}: ${error.message}`);
  }
  const env = lib.parseEnvFile(text);
  const missing = lib.missingKeys(env, names);
  if (missing.length > 0) throw new Fail(`the ${what} env file ${file} lacks ${missing.join(', ')}`);
  return env;
}

async function main(argv) {
  const parsed = lib.parseArgs(argv);
  if (!parsed.ok) {
    console.log(`drive: FAIL ${lib.argTag(argv)}: ${parsed.error}`);
    return 2;
  }
  const args = parsed.args;
  const tag = `${args.platform} ${args.caseName}`;
  try {
    const linux = args.bootEnv !== null;
    const serve = readEnv(args.serveEnv, ['E2E_PORT', 'E2E_SERVE_LOG'], 'serve');
    const boot = linux ? readEnv(args.bootEnv, ['E2E_SSH_CONFIG', 'E2E_SSH_HOST', 'E2E_HOST_ADDR', 'E2E_VETH'], 'boot') : null;
    const user = linux ? null : readEnv(args.userEnv, ['E2E_USER', 'E2E_PASSWORD'], 'user');
    const urls = lib.urlsFor({ hostAddr: linux ? boot.E2E_HOST_ADDR : undefined, port: serve.E2E_PORT });
    const ctx = { args, linux, serve, boot, user, urls, password: user?.E2E_PASSWORD };
    mkdirSync(args.logs, { recursive: true });
    say(`${tag}: ${linux ? `container ${boot.E2E_SSH_HOST}` : `user ${user.E2E_USER}`}, release at ${urls.base}`);
    if (!linux && process.platform === 'darwin') fixSpawnHelper();
    const failures = await runCase(ctx);
    if (failures.length > 0) {
      console.log(`drive: FAIL ${tag}: ${failures.join('; ')}`);
      return 1;
    }
    console.log(`drive: PASS ${tag}`);
    return 0;
  } catch (error) {
    console.log(`drive: FAIL ${tag}: ${error instanceof Fail ? error.message : (error.stack ?? error.message)}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
