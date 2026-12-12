// lib.mjs — every pure decision of the install proof's driver (effortless install wave 11, task 3b, call 5008, D-9450).
//
// drive.mjs does the I/O (ssh, the pseudo-terminal, files, the clock); this file only decides, so the server suite
// can unit-test each rule (server/test/install-e2e.test.ts). No dependency, no I/O, no clock: a time comes in as an
// argument (`nowMs`), and nothing here reads the environment or a file.
//
// What is decided here:
//   - stripAnsi / redact: the terminal stream as text, and a secret taken out of it;
//   - createResponder: the answers to type to the one command's prompts, and what the run captured (the finish's
//     first-question time, the console URL, the tunnel line, a sign-in that did not take);
//   - parseEnvFile / parseArgs: the env files the scripts write and the driver's own argument list;
//   - doctorVerdict, isRunning, sessionIdOf, setupOpen: what the box's own answers must say;
//   - tunnelArgv, consolePort: the tunnel the finish printed, checked and turned into an argv;
//   - parseTcSent, parseNetstatIbytes, parseDefaultInterface, parseServedBytes: the byte counters;
//   - timesRecord / timesGate: the times record (exactly four keys) and the 300 s gate;
//   - urlsFor, oneCommand, fallbackInstall, pipeInstall, probeScript: the command texts the box runs;
//   - fix round 1: bootstrapVerdict (what the install command's own exit means), deriveSessionId and ACCOUNT_PROBE,
//     the venv marker's readers (parseMarker, venvAliveProbe, venvLogWord, venvBoundFailure), bytesDelta and
//     timesOutcome (the record that is written before any assertion runs), argTag (the tag of an argument error's FAIL line).

export const CASES = Object.freeze(['one-command', 'fallback', 'pipe']);

/** The answers' values (design: "Files T3 creates", drive.mjs). Neutral, fixed. */
export const GIT_NAME = 'E2E Runner';
export const GIT_EMAIL = 'e2e@example.invalid';
export const STUB_CODE = 'e2e-stub-code';
export const SSH_USER = 'e2e-user';
export const SSH_HOST = 'e2e-box';

/** The install on a shaped link must finish its first question within this many seconds, or a shaped leg fails. */
export const GATE_SECONDS = 300;
/** macOS's projection: the whole transfer at this rate is added to the wall time (an upper bound, D-9450). */
export const PROJECTION_BITS_PER_SECOND = 50e6;
/** The password rule fires at most this many times in one run. */
export const MAX_PASSWORD_ANSWERS = 3;
/** The repository-URL and project-name prompts are each answered at most this many times. */
export const MAX_PROJECT_ANSWERS = 3;

// ───────────────────────────── terminal text ─────────────────────────────

// OSC (bell or ST terminated), CSI, charset designations, two-byte escapes; then the stray C0 controls (not \t \n \r).
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]|\u001b[()][0-9A-Za-z]|\u001b[@-Z\\-_=>]/g;
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
// An escape sequence cut off at the end of a chunk: it waits for the next chunk instead of being half-stripped.
// eslint-disable-next-line no-control-regex
const INCOMPLETE_TAIL = /\u001b(?:\[[0-?]*[ -/]*|\][^\u0007\u001b]*\u001b?|[()]?)$/;

/** `text` without terminal escapes and stray control characters; CRLF becomes LF. */
export function stripAnsi(text) {
  return String(text).replace(ANSI, '').replace(/\r\n/g, '\n').replace(CONTROLS, '');
}

/** `text` with every occurrence of `secret` replaced by `***` (a secret of fewer than 4 characters is not replaced). */
export function redact(text, secret) {
  if (typeof secret !== 'string' || secret.length < 4) return String(text);
  return String(text).split(secret).join('***');
}

// ───────────────────────────── the responder ─────────────────────────────

const lit = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The rules, in tie-break order. `answer` is typed (plus `\r`); a rule with no answer only captures. `fallback` marks the
 * prompts whose first sighting stands in for the finish's first question when "Signing in to Claude" never shows.
 */
function makeRules(password) {
  const rules = [
    { id: 'consent', re: new RegExp(lit('proceed with this plan? [y/N]'), 'g'), answer: 'y' },
    { id: 'signing', re: new RegExp(lit('Signing in to Claude'), 'g'), capture: 'signing' },
    { id: 'stub-url', re: new RegExp(lit('Open this URL to sign in:'), 'g'), answer: STUB_CODE },
    { id: 'retry', re: new RegExp(lit('Claude is not signed in. Try again? [Y/n]'), 'g'), answer: 'n', failure: 'stub sign-in did not take' },
    { id: 'github', re: new RegExp(lit('Sign in to GitHub now? [Y/n]'), 'g'), answer: 'n', fallback: true },
    { id: 'name', re: new RegExp(lit('Your name for git commits:'), 'g'), answer: GIT_NAME, fallback: true },
    { id: 'email', re: new RegExp(lit('Your email for git commits:'), 'g'), answer: GIT_EMAIL },
    { id: 'use-one', re: new RegExp(lit('Use one of them (type its name), or Enter to add a new one:'), 'g'), answer: '', fallback: true },
    // Capped: the finish asks these again when `ccd project-add` refuses, and an answer forever would wait out the deadline.
    { id: 'repo-url', re: new RegExp(lit('Repository URL (Enter for an empty project):'), 'g'), answer: '', fallback: true, max: MAX_PROJECT_ANSWERS, over: 'the finish asked for the repository URL a 4th time' },
    { id: 'project-name', re: new RegExp(lit('Project name [first-project]:'), 'g'), answer: '', fallback: true, max: MAX_PROJECT_ANSWERS, over: 'the finish asked for the project name a 4th time' },
    // A capture is complete only once the character after it is in the buffer (a line cut across two chunks).
    { id: 'console', re: /Console: (http\S+)(?=\s)/g, capture: 'console' },
    { id: 'tunnel', re: /From your own computer, reach it with: (ssh -L \S+ \S+)(?=\s)/g, capture: 'tunnel' },
  ];
  if (typeof password === 'string' && password !== '') {
    rules.push({ id: 'password', re: /[Pp]assword[^\n:]*:\s*$/g, answer: password, secret: true, max: MAX_PASSWORD_ANSWERS, over: 'sudo asked for the password a fourth time' });
  }
  return rules;
}

/**
 * A responder for one interactive run. `feed(chunk, nowMs)` takes the next piece of the terminal stream and answers
 * `{answers, notes, failures}`:
 *   - `answers`: the strings to type, each ending `\r`, in order. THE PASSWORD IS IN THIS FIELD ONLY: it goes to the
 *     terminal and nowhere else;
 *   - `notes`: loggable one-liners saying what was answered (never an answer's value for the password rule);
 *   - `failures`: loggable reasons the run has failed (the stub sign-in did not take).
 * Rule: the EARLIEST match after the cursor wins, the cursor moves past it, so each prompt is answered once even when
 * it arrives across two chunks. `captures()` answers what the run saw.
 */
export function createResponder({ password } = {}) {
  const rules = makeRules(password);
  const fired = new Map();
  let pending = '';
  let buffer = '';
  let cursor = 0;
  const captured = { signingMs: null, fallbackMs: null, consoleUrl: null, tunnelLine: null, failures: [] };

  function take(chunk) {
    pending += chunk;
    const cut = pending.search(INCOMPLETE_TAIL);
    const ready = cut === -1 ? pending : pending.slice(0, cut);
    pending = cut === -1 ? '' : pending.slice(cut);
    buffer += stripAnsi(ready);
  }

  return {
    feed(chunk, nowMs) {
      const answers = [];
      const notes = [];
      const failures = [];
      take(String(chunk));
      for (;;) {
        let best = null;
        for (const rule of rules) {
          rule.re.lastIndex = cursor;
          const m = rule.re.exec(buffer);
          if (m && (best === null || m.index < best.m.index)) best = { rule, m };
        }
        if (best === null) break;
        const { rule, m } = best;
        cursor = m.index + Math.max(1, m[0].length);
        if (rule.capture === 'signing' && captured.signingMs === null) captured.signingMs = nowMs;
        if (rule.capture === 'console') captured.consoleUrl = m[1];
        if (rule.capture === 'tunnel') captured.tunnelLine = m[1];
        if (rule.fallback && captured.fallbackMs === null) captured.fallbackMs = nowMs;
        if (rule.answer === undefined) {
          notes.push(`saw ${rule.id}`);
          continue;
        }
        const count = fired.get(rule.id) ?? 0;
        if (rule.max !== undefined && count >= rule.max) {
          // Not answered, and an immediate named failure (said once), not a wait for a deadline.
          notes.push(`the ${rule.id} prompt came back after ${rule.max} answers; not answered`);
          if (!captured.failures.includes(rule.over)) {
            failures.push(rule.over);
            captured.failures.push(rule.over);
          }
          continue;
        }
        fired.set(rule.id, count + 1);
        answers.push(`${rule.answer}\r`);
        notes.push(rule.secret ? `answered the ${rule.id} prompt (value withheld)` : `answered ${rule.id} with ${JSON.stringify(rule.answer)}`);
        if (rule.failure) {
          failures.push(rule.failure);
          captured.failures.push(rule.failure);
        }
      }
      if (cursor > 1 << 20) {
        buffer = buffer.slice(cursor);
        cursor = 0;
      }
      return { answers, notes, failures };
    },
    /** What the run saw so far: the finish's first-question time (or its stand-in), the console URL, the tunnel line. */
    captures() {
      return {
        firstQuestionMs: captured.signingMs ?? captured.fallbackMs,
        consoleUrl: captured.consoleUrl,
        tunnelLine: captured.tunnelLine,
        failures: [...captured.failures],
      };
    },
  };
}

// ───────────────────────────── env files and arguments ─────────────────────────────

/** `KEY=value` lines to an object: blank lines and `#` lines skipped, the first `=` splits, a later line wins, CR ignored. */
export function parseEnvFile(text) {
  const out = {};
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** The keys of `names` that `env` lacks or holds empty. */
export function missingKeys(env, names) {
  return names.filter((k) => typeof env[k] !== 'string' || env[k] === '');
}

/** The driver's argv (without `node` and the script) to `{ok:true, args}` or `{ok:false, error}`. */
export function parseArgs(argv) {
  const known = ['platform', 'case', 'serve-env', 'boot-env', 'user-env', 'out', 'logs'];
  const got = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!flag.startsWith('--') || !known.includes(flag.slice(2))) return { ok: false, error: `unknown argument ${JSON.stringify(flag)}` };
    if (value === undefined || value.startsWith('--')) return { ok: false, error: `${flag} needs a value` };
    if (got[flag.slice(2)] !== undefined) return { ok: false, error: `${flag} given twice` };
    got[flag.slice(2)] = value;
  }
  for (const need of ['platform', 'case', 'serve-env', 'out', 'logs']) {
    if (got[need] === undefined) return { ok: false, error: `--${need} is required` };
  }
  if (!CASES.includes(got.case)) return { ok: false, error: `--case is one of ${CASES.join(', ')}, not ${JSON.stringify(got.case)}` };
  if ((got['boot-env'] === undefined) === (got['user-env'] === undefined)) return { ok: false, error: 'give exactly one of --boot-env (Linux) and --user-env (macOS)' };
  return {
    ok: true,
    args: {
      platform: got.platform,
      caseName: got.case,
      serveEnv: got['serve-env'],
      bootEnv: got['boot-env'] ?? null,
      userEnv: got['user-env'] ?? null,
      out: got.out,
      logs: got.logs,
    },
  };
}

// ───────────────────────────── what the box must say ─────────────────────────────

/**
 * Doctor's verdict: ok only when it exited 0 AND the set of `WARN <name>:` names is exactly {gh_auth}. `reason` lists the
 * offending lines (doctor's own verdict lines start at column 0: `PASS|WARN|FAIL|SKIP <name>: …`).
 */
export function doctorVerdict(exitCode, text) {
  const lines = stripAnsi(text).split('\n');
  const warns = [];
  const fails = [];
  for (const line of lines) {
    const m = /^(WARN|FAIL) ([^\s:]+): /.exec(line);
    if (!m) continue;
    (m[1] === 'WARN' ? warns : fails).push({ name: m[2], line: line.trim() });
  }
  const reasons = [];
  if (exitCode !== 0) reasons.push(`doctor exited ${exitCode}`);
  for (const f of fails) reasons.push(`failing check: ${f.line}`);
  for (const w of warns) if (w.name !== 'gh_auth') reasons.push(`unexpected warning: ${w.line}`);
  if (!warns.some((w) => w.name === 'gh_auth')) reasons.push('no `WARN gh_auth:` line (the GitHub check should be the one warning left)');
  return { ok: reasons.length === 0, reason: reasons.join('; '), warnNames: [...new Set(warns.map((w) => w.name))].sort() };
}

/** `ccd ls` text: does the row for session `id` read `running` (the finish's own test: `$1 == id && $3 == "running"`)? */
export function isRunning(lsText, id) {
  if (typeof id !== 'string' || id === '') return false;
  return stripAnsi(lsText).split('\n').some((line) => {
    const f = line.trim().split(/\s+/);
    return f[0] === id && f[2] === 'running';
  });
}

/** The session id in `~/.ccrc/setup.json` (`{"session":{"id":"…"}}`), or null. */
export function sessionIdOf(jsonText) {
  try {
    const id = JSON.parse(jsonText)?.session?.id;
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}

/** `GET /api/setup`'s body: is step 1 open (`claude === 'open'`) with a non-empty `claudeCommand`? */
export function setupOpen(jsonText) {
  try {
    const v = JSON.parse(jsonText);
    return v?.claude === 'open' && typeof v.claudeCommand === 'string' && v.claudeCommand !== '';
  } catch {
    return false;
  }
}

/** The port in the finish's `Console: http://127.0.0.1:<port>/` URL, or null. */
export function consolePort(url) {
  const m = /^http:\/\/127\.0\.0\.1:(\d{1,5})(?:\/|$)/.exec(String(url ?? ''));
  if (!m) return null;
  const port = Number(m[1]);
  return port >= 1 && port <= 65535 ? port : null;
}

/**
 * The tunnel the finish printed. The line must read exactly `ssh -L <port>:127.0.0.1:<port> e2e-user@e2e-box`; the argv
 * inserts `-F <cfg> -N -o ExitOnForwardFailure=yes` after `ssh`. `{ok:true, argv, port}` or `{ok:false, reason}`.
 */
export function tunnelArgv(line, sshConfig) {
  const m = /^ssh -L (\d{1,5}):127\.0\.0\.1:(\d{1,5}) e2e-user@e2e-box$/.exec(String(line ?? ''));
  if (!m) return { ok: false, reason: `the tunnel line is not \`ssh -L <port>:127.0.0.1:<port> ${SSH_USER}@${SSH_HOST}\`: ${JSON.stringify(line ?? null)}` };
  const port = Number(m[1]);
  if (m[1] !== m[2] || port < 1 || port > 65535) return { ok: false, reason: `the tunnel line names two different or invalid ports: ${JSON.stringify(line)}` };
  return { ok: true, port, argv: ['ssh', '-F', sshConfig, '-N', '-o', 'ExitOnForwardFailure=yes', '-L', `${port}:127.0.0.1:${port}`, `${SSH_USER}@${SSH_HOST}`] };
}

// ───────────────────────────── byte counters ─────────────────────────────

/** `tc -s qdisc show`: the first `Sent <n> bytes`, or null. */
export function parseTcSent(text) {
  const m = /\bSent (\d+) bytes\b/.exec(String(text));
  return m ? Number(m[1]) : null;
}

/** macOS `netstat -ibn -I <if>`: the `<Link#…>` row's Ibytes, found by its column counted from the end; or null. */
export function parseNetstatIbytes(text) {
  const rows = String(text).split('\n').map((l) => l.trim()).filter((l) => l !== '');
  const header = rows.find((r) => /^Name\s/.test(r) && /\bIbytes\b/.test(r));
  if (!header) return null;
  const names = header.split(/\s+/);
  const fromEnd = names.length - names.indexOf('Ibytes');
  for (const row of rows) {
    const f = row.split(/\s+/);
    if (f.length < fromEnd || !/^<Link#\d+>$/.test(f[2] ?? '')) continue;
    const v = f[f.length - fromEnd];
    if (/^\d+$/.test(v)) return Number(v);
  }
  return null;
}

/** `route -n get default`: the `interface:` word, or null. */
export function parseDefaultInterface(text) {
  const m = /^\s*interface:\s*(\S+)\s*$/m.exec(String(text));
  return m ? m[1] : null;
}

/** The release server's `served-bytes` file: a non-negative integer, or null. */
export function parseServedBytes(text) {
  const m = /^\s*(\d+)\s*$/.exec(String(text));
  return m ? Number(m[1]) : null;
}

// ───────────────────────────── the times record ─────────────────────────────

const oneDecimal = (n) => Math.round(n * 10) / 10;

/**
 * The record written to install-times-<platform>.json, exactly four keys. `seconds` = (tFirstMs - t0Ms)/1000 to one
 * decimal. On Linux (`shaped`) that is the measurement; on macOS (not shaped) the whole transfer at 50 Mbit/s is added:
 * wall + bytes*8/50e6, an upper bound (D-9450).
 */
export function timesRecord({ platform, shaped, t0Ms, tFirstMs, bytes }) {
  const wall = (tFirstMs - t0Ms) / 1000;
  const whole = Math.max(0, Math.round(bytes));
  const seconds = shaped ? oneDecimal(wall) : oneDecimal(wall + (whole * 8) / PROJECTION_BITS_PER_SECOND);
  return { platform, seconds, shaped: Boolean(shaped), bytes: whole };
}

/** The 300 s gate: it fails only a shaped record over the bound. */
export function timesGate(record) {
  if (record.shaped && record.seconds > GATE_SECONDS) {
    return { ok: false, reason: `the install took ${record.seconds} s to the finish's first question on the shaped link, over the ${GATE_SECONDS} s bound` };
  }
  return { ok: true, reason: '' };
}

// ───────────────────────────── the commands the box runs ─────────────────────────────

/** The three URLs and the `NAME=value` words every install command carries. */
export function urlsFor({ hostAddr, port }) {
  const base = `http://${hostAddr ?? '127.0.0.1'}:${port}`;
  const env = {
    CCRC_RELEASE_BASE_URL: `${base}/releases`,
    CCRC_CLAUDE_INSTALLER_URL: `${base}/claude/install-claude.sh`,
    CCRC_E2E_STUB_CLAUDE_URL: `${base}/claude/claude`,
  };
  return { base, env, words: Object.entries(env).map(([k, v]) => `${k}=${v}`).join(' ') };
}

const GIT_WORDS = `CCRC_SETUP_GIT_NAME='${GIT_NAME}' CCRC_SETUP_GIT_EMAIL=${GIT_EMAIL}`;

/** The one command, run with a terminal. */
export const oneCommand = (urls) => `curl -fsSL ${urls.base}/install.sh | ${urls.words} bash`;
/** The fallback: the file, then `--yes`, no terminal. */
export const fallbackInstall = (urls) => `curl -fsSL -o "$HOME/install.sh" ${urls.base}/install.sh && ${urls.words} ${GIT_WORDS} bash "$HOME/install.sh" --yes`;
/** The pipe case: stdin closed, `--yes`. */
export const pipeInstall = (urls) => `exec 0<&-; curl -fsSL ${urls.base}/install.sh | ${urls.words} ${GIT_WORDS} bash -s -- --yes`;
/** The finish under its new name, run with a terminal after the fallback and the pipe case. */
export const SETUP_COMMAND = '"$HOME/.local/bin/overlord" setup';

/** A probe's command line with the installed tools on PATH (the install itself runs under the user's own login PATH). */
export const probeScript = (cmd) => `export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; ${cmd}`;

// ───────────────────────────── fix round 1 ─────────────────────────────

/**
 * Judges the install command's own exit. The one command must exit 0. In the fallback and pipe cases the bootstrap's exit
 * is its final doctor's, run BEFORE the finish while Claude is not signed in, and whether any doctor check FAILs in that
 * state is unmeasured: a non-zero exit there is a notice (printed and kept in the log), and the gate is what follows,
 * which differs by case:
 *   - fallback: `fallbackReady` (GET /api/setup answers claude "open" with a claudeCommand, and GET / serves a page),
 *     then the finish, then assertions a to e;
 *   - pipe: the finish, then assertions a to e (no /api/setup or console read before the finish).
 * A failed connection (ssh's own 255, or no exit code at all) is a failure in every case. `{ok, failure, notice}`.
 */
export function bootstrapVerdict(caseName, exitCode) {
  if (caseName === 'one-command') {
    return exitCode === 0 ? { ok: true, failure: null, notice: null } : { ok: false, failure: `the one command exited ${exitCode}`, notice: null };
  }
  if (exitCode === 255 || exitCode === -1) {
    return { ok: false, failure: `the install's connection to the box failed (exit ${exitCode})`, notice: null };
  }
  if (exitCode === 0) return { ok: true, failure: null, notice: null };
  return { ok: true, failure: null, notice: `bootstrap exited ${exitCode} (its final doctor, run before the finish)` };
}

/** The first home-able account of the roster projection: what the finish's `_setup_account` reads (SETUP_ID). One line. */
export const ACCOUNT_PROBE = '( . "$HOME/.ccrc/accounts.sh" >/dev/null 2>&1 && printf \'%s\\n\' "${CCRC_HOME_ABLE[0]-}" )';

const WORD = /^[A-Za-z0-9._-]+$/;

/**
 * The finish's session id. `~/.ccrc/setup.json` holds `session.id` only once the finish saw the session running within its
 * own 30 s wait; a session that comes up later leaves none, and then the id is `<account>-<project>` (the finish's
 * `$SETUP_ID-$name`), from the account probe's first line and setup.json's `project.name`.
 * `{ok:true, id, source: 'setup.json'|'derived'}` or `{ok:false, reason}`.
 */
export function deriveSessionId(setupJson, accountText) {
  const recorded = sessionIdOf(setupJson);
  if (recorded !== null) return { ok: true, id: recorded, source: 'setup.json' };
  let project;
  try {
    project = JSON.parse(setupJson)?.project?.name;
  } catch {
    return { ok: false, reason: 'setup.json is not readable JSON' };
  }
  if (typeof project !== 'string' || !WORD.test(project)) return { ok: false, reason: `setup.json records no session and no usable project name (${JSON.stringify(project ?? null)})` };
  const account = String(accountText ?? '').split('\n')[0].trim();
  if (!WORD.test(account)) return { ok: false, reason: `setup.json records no session, and the roster's first account could not be read (${JSON.stringify(account)})` };
  return { ok: true, id: `${account}-${project}`, source: 'derived' };
}

/** The code map's venv marker (`~/.ccrc/graphify-venv.building`): `unit=`, `pid=` and `log=` lines. */
export function parseMarker(text) {
  const field = (key) => {
    const m = new RegExp(`^${key}=(.*)$`, 'm').exec(String(text ?? ''));
    return m ? m[1].trim() : null;
  };
  const pid = field('pid');
  return { unit: field('unit'), pid: pid !== null && /^\d+$/.test(pid) ? Number(pid) : null, log: field('log') };
}

/** A shell test for "the marker's job is alive" (exit 0 = alive), or null when the marker names no usable unit or pid. */
export function venvAliveProbe(markerText) {
  const { unit, pid } = parseMarker(markerText);
  if (unit !== null && /^[A-Za-z0-9@:._-]+$/.test(unit)) {
    return `st="$(systemctl --user is-active '${unit}')"; [ "$st" = active ] || [ "$st" = activating ]`;
  }
  if (pid !== null) return `kill -0 ${pid}`;
  return null;
}

/**
 * What one run of `venvAliveProbe`'s test says: true for its exit 0, false for its exit 1 (both tests answer 1 for a job
 * that is gone), null for anything else. A failed ssh (255), a probe that timed out (-1) or a missing command is no
 * reading of the job, so a connection that drops twice never reads as "the build died".
 */
export function venvAliveReading(code) {
  if (code === 0) return true;
  if (code === 1) return false;
  return null;
}

const DEFAULT_VENV_LOG ='"$HOME/.ccrc/graphify-venv.log"';

/** The shell word naming the build's log: the marker's `log=` path (single-quoted, when it is a plain path), else the default. */
export function venvLogWord(markerText) {
  const { log } = parseMarker(markerText);
  return log !== null && /^[A-Za-z0-9_./@+:-]+$/.test(log) ? `'${log}'` : DEFAULT_VENV_LOG;
}

/** Why the venv bound passed: the marker (null when none stands) and whether its job is alive (true, false, or null). */
export function venvBoundFailure({ marker, alive }) {
  const base = "the code map's venv build did not finish within 15 minutes";
  if (marker === null || marker === undefined || marker.trim() === '') return `${base}; no marker stands, so the venv itself is missing`;
  if (alive === true) return `${base}; its job is still running (slow, not dead)`;
  if (alive === null) return `${base}; whether its job is alive could not be read (the probe got no answer from the job's own test)`;
  const { unit, pid } = parseMarker(marker);
  const naming = unit !== null ? `unit ${unit}` : pid !== null ? `pid ${pid}` : 'neither a unit nor a pid';
  return `${base}; its job is dead: the marker stands, naming ${naming}, and that job is gone`;
}

/** How many liveness readings in a row must say "gone" before the venv wait stops early (one reading can land in the
 *  moment between the marker's write and its job's start). */
export const VENV_DEAD_READINGS = 2;

/**
 * One step of the venv wait (final fix wave, m-B): a build whose job is gone will never write the venv, so the wait
 * stops at once and fails by name instead of waiting out its 15 minutes. `dead` is how many liveness readings in a row
 * already said gone; `reading` is `{ready, marker, alive}`: `alive` is true or false from a real probe of the marker's
 * unit or pid, and null when none was made (no marker, a marker that names neither, or a poll that skipped the probe).
 * Only a real "gone" counts; any other reading starts the count again. `{done, failure, dead}`: `done` false keeps
 * waiting; `done` true with `failure` null is the venv standing.
 */
export function venvWaitStep(dead, { ready, marker, alive }) {
  if (ready) return { done: true, failure: null, dead: 0 };
  if (alive === false && marker !== null && marker !== undefined && marker.trim() !== '') {
    const n = dead + 1;
    if (n >= VENV_DEAD_READINGS) return { done: true, failure: venvDeadFailure(marker), dead: n };
    return { done: false, failure: null, dead: n };
  }
  return { done: false, failure: null, dead: 0 };
}

/** Why the wait stopped early: the build's job is gone, named by what the marker names, before the bound. */
export function venvDeadFailure(marker) {
  const { unit, pid } = parseMarker(marker);
  const naming = unit !== null ? `unit ${unit}` : pid !== null ? `pid ${pid}` : 'neither a unit nor a pid';
  return `the code map's venv build died before it finished (the wait stopped at once, not at the 15 minute bound): the marker stands, naming ${naming}, and that job is gone`;
}

/** After minus before, when both readings exist and the counter did not go backwards: `{ok, bytes}` or `{ok:false, reason}`. */
export function bytesDelta(before, after) {
  if (typeof before !== 'number' || typeof after !== 'number') return { ok: false, reason: 'a reading is missing' };
  if (after < before) return { ok: false, reason: `the counter went backwards (${before} then ${after})` };
  return { ok: true, bytes: after - before };
}

/**
 * Everything the one-command case decides about its times, before any assertion runs: the record (null when it cannot be
 * measured), the failures to report, and the log line. The record comes back WITH the gate failure, so the caller writes
 * the file first and fails after: a red leg's time is still a measurement. A counter that was not read leaves no record
 * and one failure naming it; the run goes on.
 */
export function timesOutcome({ platform, shaped, t0Ms, tFirstMs, before, after, why = '' }) {
  if (tFirstMs === null || tFirstMs === undefined) {
    return { record: null, failures: ['the finish never asked a question, so there is no time to record'], notes: [] };
  }
  const delta = bytesDelta(before, after);
  if (!delta.ok) {
    return { record: null, failures: [`bytes unmeasured (${why || delta.reason}); no times file written`], notes: [] };
  }
  const record = timesRecord({ platform, shaped, t0Ms, tFirstMs, bytes: delta.bytes });
  const gate = timesGate(record);
  return { record, failures: gate.ok ? [] : [gate.reason], notes: [`times: ${JSON.stringify(record)}`] };
}

/** `<platform> <case>` from a possibly broken argument list, `?` where one is not there: the tag of a FAIL line. */
export function argTag(argv) {
  const after = (flag) => {
    const i = argv.indexOf(flag);
    const v = i === -1 ? undefined : argv[i + 1];
    return v === undefined || v.startsWith('--') ? '?' : v;
  };
  return `${after('--platform')} ${after('--case')}`;
}
