// `ccrc setup` (also `overlord setup`): the terminal finish of the effortless install (wave 9, Step 1, the red tests).
// The verb signs Claude in, offers GitHub, sets the git identity, adds the first project, starts the first session,
// prints the console's address, and records each step in `~/.ccrc/setup.json`. Its plan text is the wave file's
// "Interfaces" block; the decisions this file pins beyond that text are listed in the header of `PINNED` below.
//
// THE FIXTURE. One real `ccrc install` runs once, in `beforeAll`, on the install family's healthy box (`freshBox`); every
// case starts from a COPY of that home (`box`), so each begins from a known state without paying for another install.
//   - ccrc: the copied tree's own `checkout/ccd/ccrc`, as `runInstall` runs it. A pty (node-pty) is the terminal.
//   - claude: `fixtures/stub-claude/claude`, placed at the roster's launcher by `install-claude.sh`; a marker file in its
//     config home says whether it is signed in. It reads the sign-in code from `/dev/tty`.
//   - gh: a contained stub answering `auth status`, `auth login`, `auth setup-git` and `api user` from markers, exit 90 on
//     any other argv, recording every call in `$HOME/gh-calls`.
//   - ccd: a FRONT at `~/.local/bin/ccd` that records every argv in `$HOME/ccd-calls`, passes `project-add --empty` and
//     every other verb but three to the REAL ccd (the installed launcher and body, copied once into `~/.real-ccd/.local`:
//     the launcher refuses to run under any other name or layout), and answers the three itself: a
//     `project-add --url` (no clone ever happens: it applies ccd's own two url shapes, and fails the clone when
//     `$HOME/fixture-clone-fail` stands), `enable` (it does not start a session: the real one waits 30 s for a pane, and
//     `systemctl` here is a recorder) and `ls` (a row for `claude-first-project` whose STATE is the text of
//     `$HOME/fixture-ls-state`, or `(no sessions)`).
//   - xdg-open and open: recorders, so a case that opens the console never reaches a real browser.
//   - NO TERMINAL: `spawnSyncGroup` (a detached child, i.e. setsid) with stdin from a file, so `/dev/tty` cannot open. A case
//     asserts that probe first, or it proves nothing.
// Tests run through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run … test/ccrc-setup.test.ts`).
import { beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as pty from 'node-pty';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { scaled } from './timeScale.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { describeLinux } from './platformFixtures.js';
import { assertNoRealTool } from './containedTools.js';
import { assertSpineFrontContained } from './codexLaneFixture.js';
import { BASH, ccrcEnv, ccrcIn, freshBox, here, replantDoctorStubs, runInstall, treeRoot } from './ccrc-installFixture.js';

removeTmpFixturesEachTest();

/* PINNED: what these tests assume of the verb beyond the wave file's text (the report lists them with their reasons).
 *  - Output: one result line per step, `setup: <step>: <word>`, for the steps `claude`, `github`, `project`, `session`
 *    (`setup: claude: already`, `setup: project: first-project`, `setup: session: claude-first-project`).
 *  - Prompts, verbatim: `Sign in to GitHub now? [Y/n]`, `Try again? [Y/n]` (the one retry of a failed Claude sign-in),
 *    `Your name for git commits:`, `Your email for git commits:`, `Repository URL (Enter for an empty project):`,
 *    `Project name [first-project]:`. An Enter answers the `[Y/n]` ones yes.
 *  - Both identity prompts are always asked, name first, then email; only both non-empty answers are written.
 *  - ccd is reached as `$HOME/.local/bin/ccd`; the project step runs `ccd project-add --name <n> --empty` or
 *    `ccd project-add --name <n> --url <u>`, the session step `ccd enable claude <project>` then asks `ccd ls`; a session
 *    is live when its row's STATE is `running`.
 *  - gh's answer to `gh api user` is JSON read with node: `login`, `id` and `name` (null reads as the login).
 *  - A step flag runs that step alone; `--project` and `--session` do not print the address, `--session` reads the
 *    project's name from the record.
 *  - The refusal is `_ccrc_die`'s: exit 1. The words are those of `_ccrc_operator_only`: `refuses inside a Claude Code
 *    session`, and for a fleet pane `a fleet session's pane`.
 */

const STUB_CLAUDE = join(here, 'fixtures', 'stub-claude');
const SKIP_GH = { expect: /Sign in to GitHub now\? \[Y\/n\]/, send: 'n' };
const ASK_URL = /Repository URL \(Enter for an empty project\):/;
const EMPTY_PROJECT = [{ expect: ASK_URL, send: '' }, { expect: /Project name/, send: '' }];
const GH_USER = { login: 'octo-a', id: 4242, name: 'Octo A' };

let template = '';
beforeAll(() => {
  template = freshBox('ccrc-setup-template-');
  const r = runInstall(template);
  if (r.code !== 0) throw new Error(`the template install failed (${r.code}): ${r.stdout.slice(-800)}${r.stderr.slice(-400)}`);
  // The installed ccd is a launcher (`~/.local/bin/ccd`) that runs a body at `~/.local/libexec/ccrc/ccd`, and it refuses
  // to run under another name. A copy of both in a second tree keeps the real verb reachable behind the front.
  mkdirSync(join(template, '.real-ccd', '.local', 'bin'), { recursive: true });
  copyFileSync(join(template, '.local', 'bin', 'ccd'), join(template, '.real-ccd', '.local', 'bin', 'ccd'));
  const cp = spawnSync('cp', ['-a', join(template, '.local', 'libexec'), join(template, '.real-ccd', '.local', 'libexec')], { encoding: 'utf8' });
  if (cp.status !== 0) throw new Error(`copying the ccd body failed: ${cp.stderr}`);
}, scaled(180_000));

// ── the box ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface BoxOpts {
  claude?: 'in' | 'out'; gh?: 'in' | 'out'; gitconfig?: 'present' | 'empty'; user?: object;
  record?: object; port?: number; liveRow?: string; enableHang?: true; cloneFail?: true;
  /** `ccd enable` and `ccd ls` are the REAL verbs, over a systemctl and tmux that model the unit (see `planUnit`). */
  realCcd?: true;
}

/** The unit, modelled by one file as the supervised-start suite does: `systemctl --user enable --now` makes the pane
 *  (`pane-up`) and, as the supervisor's first beat, the heartbeat stamp ccd reads. Every call is recorded in
 *  `systemctl-calls`. It carries the spine front's mark, which the containment check reads. */
const UNIT_MARK = '# ccrc-spine-front (Plan 2b-2 Task 10)';
const UNIT_SYSTEMCTL = [
  '#!/bin/sh', UNIT_MARK,
  'printf \'%s\\n\' "$*" >> "$HOME/systemctl-calls"',
  'case "$*" in',
  '  "--user enable --now claude-session@"*) : > "$HOME/pane-up"; printf \'%s\' "$(date +%s)" > "$HOME/.cc-sessions/${4#claude-session@}.supervised" ;;',
  'esac',
  'exit 0',
].join('\n') + '\n';
const UNIT_TMUX = [
  '#!/bin/sh',
  'case "$*" in',
  '  *pane_active*) [ -e "$HOME/pane-up" ] || exit 1; echo "1 200"; exit 0 ;;',
  'esac',
  'case "$1" in',
  '  has-session) [ -e "$HOME/pane-up" ] || exit 1 ;;',
  "  capture-pane) printf '%s' '? for shortcuts' ;;",
  'esac',
  'exit 0',
].join('\n') + '\n';

const CCD_FRONT = [
  '#!/bin/bash',
  'printf \'%s\\n\' "$*" >> "$HOME/ccd-calls"',
  'real="$HOME/.real-ccd/.local/bin/ccd"',
  'case "$1" in',
  '  project-add)',
  '    [ "$4" = --empty ] && exec "$real" "$@"',
  '    re=\'^(https://github\\.com/|git@github\\.com:)[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9._][A-Za-z0-9._-]*\\.git$\'',
  '    [[ "$5" =~ $re ]] || { echo "ccd: invalid url \'$5\' — only https://github.com/<owner>/<repo>.git or git@github.com:<owner>/<repo>.git" >&2; exit 1; }',
  '    [ -f "$HOME/fixture-clone-fail" ] && { echo "ccd: git clone failed for $3: fixture: repository not found" >&2; exit 1; }',
  '    mkdir -p "$HOME/projects/$3"; echo "added $3"; exit 0 ;;',
  '  enable)',
  '    [ -f "$HOME/fixture-real-ccd" ] && exec "$real" "$@"',
  '    [ -t 0 ] || cat >/dev/null',   // a leaked pipe is drained here, so a case sees a verb that was handed one
  '    : > "$HOME/enable-started"',
  '    [ -f "$HOME/fixture-enable-hang" ] && sleep 30',
  '    echo "enabled boot-persistence for $2-$3"; exit 0 ;;',
  '  ls)',
  '    [ -f "$HOME/fixture-real-ccd" ] && exec "$real" "$@"',
  '    printf \'%-28s %-12s %-13s %s\\n\' ID WRAPPER STATE WORKDIR',
  '    if [ -f "$HOME/fixture-ls-state" ]; then IFS= read -r st < "$HOME/fixture-ls-state"',
  '      printf \'%-28s %-12s %-13s %s\\n\' claude-first-project claude "$st" "$HOME/projects/first-project"',
  '    else echo "(no sessions)"; fi',
  '    exit 0 ;;',
  'esac',
  'exec "$real" "$@"',
].join('\n') + '\n';

const GH_STUB = [
  '#!/bin/sh',
  'printf \'%s\\n\' "$*" >> "$HOME/gh-calls"',
  'case "$1 $2" in',
  '  "auth status")',
  '    if [ -f "$HOME/gh-logged-in" ]; then echo "github.com" >&2; echo "  - Logged in to github.com account octo-a (keyring)" >&2; if [ -f "$HOME/gh-scopes" ]; then [ -s "$HOME/gh-scopes" ] && echo "  - Token scopes: $(cat "$HOME/gh-scopes")" >&2; else echo "  - Token scopes: \'gist\', \'read:org\', \'repo\'" >&2; fi; exit 0; fi',
  '    echo "You are not logged into any GitHub hosts." >&2; exit 1 ;;',
  '  "auth login")',
  // As the real one does with a prompt to answer, it needs a terminal on stdin; a pipe is drained so a leak is seen.
  '    [ -t 0 ] || { cat >/dev/null; echo "fixture gh: stdin is not a terminal" >&2; exit 1; }',
  '    [ -f "$HOME/gh-login-fail" ] && exit 1; : > "$HOME/gh-logged-in"; exit 0 ;;',
  '  "auth setup-git") exit 0 ;;',
  '  "api user") cat "$HOME/gh-user.json"; exit 0 ;;',
  'esac',
  'echo "fixture gh: unexpected argv: $*" >&2; exit 90',
].join('\n') + '\n';

const RECORDER = (name: string): string => `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-calls"\n`;
const exec755 = (p: string, text: string): void => writeFileSync(p, text, { mode: 0o755 });

/** A copy of the installed template home, with the stubs planted and the case's markers set. */
function box(prefix: string, o: BoxOpts = {}): string {
  const home = mkTmp(prefix);
  const cp = spawnSync('cp', ['-a', `${template}/.`, home], { encoding: 'utf8' });
  if (cp.status !== 0) throw new Error(`copying the template failed: ${cp.stderr}`);
  // The install's own doctor run logged its `gh auth status` probe in the template; a case counts its own calls only.
  rmSync(join(home, 'gh-calls'), { force: true });
  const env = join(home, '.ccrc', 'ccrc.env');
  writeFileSync(env, readFileSync(env, 'utf8').split(template).join(home).replace(/^CCRC_PORT=.*$/m, `CCRC_PORT=${o.port ?? 7788}`));
  const bin = join(home, '.local', 'bin');
  exec755(join(bin, 'ccd'), CCD_FRONT);   // the real launcher and body wait in ~/.real-ccd (made once, in beforeAll)
  spawnSync('bash', [join(STUB_CLAUDE, 'install-claude.sh')], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
  if (o.claude === 'in') { mkdirSync(join(home, '.claude'), { recursive: true }); writeFileSync(join(home, '.claude', 'stub-logged-in'), ''); }
  if (o.gh === 'in') writeFileSync(join(home, 'gh-logged-in'), '');
  writeFileSync(join(home, 'gh-user.json'), JSON.stringify(o.user ?? GH_USER));
  if ((o.gitconfig ?? 'present') === 'empty') writeFileSync(join(home, '.gitconfig'), '[core]\n\teditor = true\n');
  if (o.record !== undefined) writeFileSync(join(home, '.ccrc', 'setup.json'), JSON.stringify(o.record));
  if (o.liveRow !== undefined) writeFileSync(join(home, 'fixture-ls-state'), o.liveRow);
  if (o.enableHang) writeFileSync(join(home, 'fixture-enable-hang'), '');
  if (o.cloneFail) writeFileSync(join(home, 'fixture-clone-fail'), '');
  if (o.realCcd) writeFileSync(join(home, 'fixture-real-ccd'), '');
  return home;
}

type Extra = Record<string, string | undefined>;

/** The env of one run: `ccrcEnv`'s contained one, the doctor stubs replanted, then this file's stubs on top (the
 *  runner re-plants its defaults on every call, so anything planted earlier would be overwritten). */
function envOf(home: string, extra: Extra = {}, tmuxPane?: string): Record<string, string> {
  const raw = ccrcEnv(home);
  replantDoctorStubs(home);
  const bin = join(home, '.local', 'bin');
  exec755(join(bin, 'gh'), GH_STUB);
  exec755(join(bin, 'xdg-open'), RECORDER('open'));
  exec755(join(bin, 'open'), RECORDER('open'));
  if (tmuxPane !== undefined) {
    // It drains a stdin that is not a terminal, so a run that leaked its pipe to the pane lookup is seen.
    exec755(join(bin, 'tmux'), `#!/bin/sh\n[ -t 0 ] || cat >/dev/null\ncase "$*" in *display-message*) echo ${tmuxPane}; exit 0 ;; esac\nexit 90\n`);
  }
  if (existsSync(join(home, 'fixture-real-ccd'))) {
    exec755(join(bin, 'systemctl'), UNIT_SYSTEMCTL);
    exec755(join(bin, 'tmux'), UNIT_TMUX);
  }
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (v !== undefined) env[k] = v;
  for (const k of ['CLAUDECODE', 'CLAUDE_CONFIG_DIR', 'TMUX', 'TMUX_PANE', 'SSH_CONNECTION', 'SSH_CLIENT', 'DISPLAY', 'WAYLAND_DISPLAY',
    'CLAUDE_CODE_OAUTH_TOKEN', 'CCRC_SETUP_GIT_NAME', 'CCRC_SETUP_GIT_EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM']) delete env[k];
  env['GIT_CONFIG_NOSYSTEM'] = '1';
  env['CCRC_SETUP_SESSION_WAIT_S'] = '1';
  env['DISPLAY'] = ':0';
  for (const [k, v] of Object.entries(extra)) { if (v === undefined) delete env[k]; else env[k] = v; }
  assertSpineFrontContained(env, home);
  assertNoRealTool(env, home);
  return env;
}

// ── running the verb ──────────────────────────────────────────────────────────────────────────────────────────────

interface Step { expect: RegExp; send?: string; raw?: string; after?: () => Promise<void> }
interface PtyRun { code: number; out: string; unmatched: string[]; ms: number }

/** A command on a real terminal. Each step waits for its pattern in the output AFTER the previous step's match, then
 *  types `send` and Enter (or `raw`). A pty merges the two streams. `unmatched` lists the steps that never matched. */
function runPty(home: string, file: string, args: string[], steps: Step[], extra: Extra = {}, tmuxPane?: string): Promise<PtyRun> {
  const env = envOf(home, extra, tmuxPane);
  const t0 = Date.now();
  return new Promise((resolve) => {
    const p = pty.spawn(file, args, { name: 'xterm-color', cols: 300, rows: 40, cwd: home, env });
    let out = '';
    let pos = 0;
    let next = 0;
    let busy = false;
    let done = false;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out, unmatched: steps.slice(next).map((s) => String(s.expect)), ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => { p.kill(); finish(-1); }, scaled(60_000));
    const pump = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      while (next < steps.length) {
        const s = steps[next]!;
        const m = s.expect.exec(out.slice(pos));
        if (m === null) break;
        pos += m.index + m[0].length;
        next++;
        if (s.after) await s.after();
        if (s.raw !== undefined) p.write(s.raw); else if (s.send !== undefined) p.write(`${s.send}\r`);
      }
      busy = false;
    };
    p.onData((d) => { out += d; void pump(); });
    p.onExit(({ exitCode }) => finish(exitCode));
  });
}

const setupPty = (home: string, args: string[], steps: Step[], extra: Extra = {}, tmuxPane?: string): Promise<PtyRun> =>
  runPty(home, BASH, [ccrcIn(treeRoot(home)), 'setup', ...args], steps, extra, tmuxPane);

/** The verb with NO controlling terminal (setsid), stdin /dev/null. */
function setupNoTty(home: string, args: string[] = [], extra: Extra = {}): { code: number; out: string } {
  const r = spawnSyncGroup(BASH, [ccrcIn(treeRoot(home)), 'setup', ...args], {
    env: envOf(home, extra), cwd: home, encoding: 'utf8', input: '', timeout: scaled(60_000),
  }, { strays: 'end' });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** True when `/dev/tty` opens in a child started the way `setupNoTty` starts one. The cases that mean "no terminal"
 *  assert this is false, or they would prove nothing. */
const ttyOpensWithoutPty = (home: string): boolean => spawnSyncGroup(BASH, ['-c', 'exec 3</dev/tty'], {
  env: envOf(home), encoding: 'utf8', input: '',
}).status === 0;

// ── reading the result ────────────────────────────────────────────────────────────────────────────────────────────

const lines = (home: string, name: string): string[] => {
  const f = join(home, name);
  return existsSync(f) ? readFileSync(f, 'utf8').trimEnd().split('\n') : [];
};
const record = (home: string): Record<string, { state?: string; name?: string; id?: string; at?: number } | number | null> =>
  JSON.parse(readFileSync(join(home, '.ccrc', 'setup.json'), 'utf8'));
const stateOf = (home: string, step: 'claude' | 'github'): string | undefined =>
  (record(home)[step] as { state?: string } | undefined)?.state;
const gitGet = (home: string, key: string): string => spawnSync('git', ['config', '--global', '--get', key], {
  env: { HOME: home, PATH: process.env['PATH'] ?? '', GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8',
}).stdout.trim();
const waitFor = async (f: string, ms = 15_000): Promise<void> => {
  const end = Date.now() + scaled(ms);
  while (!existsSync(f) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
};
const count = (text: string, re: RegExp): number => (text.match(re) ?? []).length;
const PROJECT_DONE = { name: 'first-project', at: 1_700_000_000_000 };
const SEEDED = { version: 1, claude: { state: 'already', at: 1_700_000_000_000 }, github: { state: 'skipped', at: 1_700_000_000_000 }, project: PROJECT_DONE, session: null };

describeLinux('ccrc setup: the fixture itself (cases that need no verb)', () => {
  it('the stub claude answers --version and auth status, and `auth login` reads its code from the terminal', async () => {
    const home = box('ccrc-setup-fx-claude-');
    const env = envOf(home);
    const run = (...a: string[]): string => spawnSync(join(home, '.local', 'bin', 'claude'), a, { env, encoding: 'utf8' }).stdout.trim();
    expect(run('--version')).toBe('2.0.0 (Claude Code)');
    expect(run('auth', 'status', '--json')).toBe('{"loggedIn":false}');
    const r = await runPty(home, BASH, ['-c', `${join(home, '.local', 'bin', 'claude')} auth login; echo "rc=$?"`],
      [{ expect: /stub-login/, send: 'code' }, { expect: /rc=0/ }], { CLAUDE_CONFIG_DIR: join(home, '.claude') });
    expect(r.unmatched, r.out).toEqual([]);
    expect(existsSync(join(home, '.claude', 'stub-logged-in'))).toBe(true);
    expect(run('auth', 'status', '--json')).toBe('{"loggedIn":true}');
    expect(lines(home, 'claude-calls').some((l) => l.startsWith('auth login | oauth=unset'))).toBe(true);
  }, scaled(60_000));

  it('the gh stub answers from markers, records its argv, needs a terminal for `auth login`, and refuses any other shape loudly', async () => {
    const home = box('ccrc-setup-fx-gh-', { gh: 'out' });
    const env = envOf(home);
    const ghBin = join(home, '.local', 'bin', 'gh');
    const gh = (...a: string[]): { status: number | null; stdout: string } => spawnSync(ghBin, a, { env, encoding: 'utf8' });
    expect(gh('auth', 'status', '--hostname', 'github.com').status).toBe(1);
    expect(gh('auth', 'login', '--web').status).toBe(1);   // a pipe, not a terminal: refused
    expect(existsSync(join(home, 'gh-logged-in'))).toBe(false);
    const r = await runPty(home, BASH, ['-c', `${ghBin} auth login --web; echo "rc=$?"`], [{ expect: /rc=0/ }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(gh('auth', 'status', '--hostname', 'github.com').status).toBe(0);
    expect(JSON.parse(gh('api', 'user').stdout)).toEqual(GH_USER);
    expect(gh('repo', 'list').status).toBe(90);
    // The last six are this case's own; anything before them is a containment probe's.
    expect(lines(home, 'gh-calls').slice(-6)).toEqual([
      'auth status --hostname github.com', 'auth login --web', 'auth login --web', 'auth status --hostname github.com', 'api user', 'repo list']);
  }, scaled(60_000));

  it('the ccd front records every call, passes --empty to the real ccd, and answers urls, enable and ls itself', () => {
    const home = box('ccrc-setup-fx-ccd-');
    const env = envOf(home);
    const ccd = (...a: string[]): { status: number | null; out: string } => {
      const r = spawnSync(join(home, '.local', 'bin', 'ccd'), a, { env, cwd: home, encoding: 'utf8' });
      return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };
    const added = ccd('project-add', '--name', 'project-a', '--empty');
    expect(added.status, added.out).toBe(0);
    expect(existsSync(join(home, 'projects', 'project-a', '.git'))).toBe(true);
    expect(ccd('project-add', '--name', 'r', '--url', 'https://github.com/o/r.git').out).toContain('added r');
    expect(ccd('project-add', '--name', 'r', '--url', 'https://github.com/o/r').status).toBe(1);
    expect(ccd('project-add', '--name', 'r', '--url', 'https://gitlab.com/o/r.git').status).toBe(1);
    writeFileSync(join(home, 'fixture-clone-fail'), '');
    expect(ccd('project-add', '--name', 'p', '--url', 'git@github.com:o/p.git').out).toContain('git clone failed for p');
    expect(ccd('enable', 'claude', 'first-project').status).toBe(0);
    expect(ccd('ls').out).toContain('(no sessions)');
    writeFileSync(join(home, 'fixture-ls-state'), 'running');
    expect(ccd('ls').out).toMatch(/^claude-first-project\s+claude\s+running\s/m);
    expect(lines(home, 'ccd-calls')).toContain('enable claude first-project');
  });

  it('a pty is a terminal, and a setsid child has none (the probe every no-terminal case stands on)', async () => {
    const home = box('ccrc-setup-fx-tty-');
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const r = await runPty(home, BASH, ['-c', 'exec 3</dev/tty && echo tty-opens'], [{ expect: /tty-opens/ }]);
    expect(r.unmatched, r.out).toEqual([]);
  });

  it('a copied box holds the installed tree, the roster projection and a ccrc.env naming its own projects root', () => {
    const home = box('ccrc-setup-fx-copy-', { port: 7799 });
    expect(existsSync(ccrcIn(treeRoot(home)))).toBe(true);
    expect(readFileSync(join(home, '.ccrc', 'accounts.sh'), 'utf8')).toContain('CCRC_HOME_ABLE=(claude)');
    const env = readFileSync(join(home, '.ccrc', 'ccrc.env'), 'utf8');
    expect(env).toContain(`CCRC_PROJECTS_ROOT=${home}/projects`);
    expect(env).toContain('CCRC_PORT=7799');
  });
});

describeLinux('ccrc setup: the install creates the projects root', () => {
  it('_inst_dirs makes CCRC_PROJECTS_ROOT when it is absent: a fresh install leaves it standing', () => {
    // The template was installed once on a box with no ~/projects (the probe that wrote this case measured it absent).
    expect(readFileSync(join(template, '.ccrc', 'ccrc.env'), 'utf8')).toContain(`CCRC_PROJECTS_ROOT=${template}/projects`);
    expect(existsSync(join(template, 'projects'))).toBe(true);
    expect(readdirSync(join(template, 'projects'))).toEqual([]);
  });

  /** A second install over a copy of the installed box, with ccrc.env naming `root`, run from the box's own directory
   *  (so a relative root, wrongly made, lands inside the throwaway home). ccrc.env is kept as it stands by the install. */
  /** The line a step AFTER `_inst_dirs` prints (graphify's, on this box): an arm that warned and then stopped the
   *  install would never print it. The second install's exit 1 comes from that same step, so it is not asserted. */
  const WENT_ON = 'install: graphify:';
  const reinstallWithRoot = (home: string, root: string): { code: number; err: string } => {
    const env = join(home, '.ccrc', 'ccrc.env');
    writeFileSync(env, readFileSync(env, 'utf8').replace(/^CCRC_PROJECTS_ROOT=.*$/m, `CCRC_PROJECTS_ROOT=${root}`));
    // The copied `~/ccrc` link still names the template's version directory, which the installer refuses to flip over.
    rmSync(join(home, 'ccrc'), { force: true });
    rmSync(join(home, 'ccrc-versions'), { recursive: true, force: true });
    const r = spawnSyncGroup(BASH, [ccrcIn(treeRoot(home)), 'install'], { env: envOf(home), cwd: home, encoding: 'utf8', timeout: scaled(120_000) });
    return { code: r.status ?? -1, err: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };

  it('a projects root that is a dangling link is left alone with one warning naming it, and nothing is created at or behind it', () => {
    const home = box('ccrc-setup-root-dangling-');
    const link = join(home, 'projects-link');
    const target = join(home, 'unmounted', 'projects');
    symlinkSync(target, link);
    const r = reinstallWithRoot(home, link);   // its exit code is the second install's graphify step's business, not this case's
    expect(r.err).toContain(`install: dirs: WARN — the projects root ${link} is a link that points nowhere; nothing created`);
    expect(r.err).toContain(WENT_ON);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(existsSync(target)).toBe(false);
    expect(existsSync(join(home, 'unmounted'))).toBe(false);
  }, scaled(120_000));

  it.each(['rel-projects', '~/code'])('a projects root of %s (not an absolute path) is refused with one warning, and nothing is created under the installer\'s directory', (root) => {
    const home = box('ccrc-setup-root-relative-');
    const r = reinstallWithRoot(home, root);
    expect(r.err).toContain(`install: dirs: WARN — the projects root ${root} named by ${join(home, '.ccrc', 'ccrc.env')} is not an absolute path; nothing created`);
    expect(r.err).toContain(WENT_ON);
    expect(existsSync(join(home, root))).toBe(false);
  }, scaled(120_000));

  it('a relative projects root that already EXISTS under the installer\'s directory still gets the not-absolute warning', () => {
    const home = box('ccrc-setup-root-relative-exists-');
    mkdirSync(join(home, 'rel-existing'));
    const r = reinstallWithRoot(home, 'rel-existing');
    expect(r.err).toContain(`install: dirs: WARN — the projects root rel-existing named by ${join(home, '.ccrc', 'ccrc.env')} is not an absolute path; nothing created`);
    expect(r.err).toContain(WENT_ON);
  }, scaled(120_000));
});

describeLinux('ccrc setup: Claude', () => {
  it('a signed-in Claude is measured, reported already, recorded already, and seeded nothing', async () => {
    const home = box('ccrc-setup-claude-already-', { claude: 'in' });
    const r = await setupPty(home, [], [SKIP_GH, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('setup: claude: already');
    expect(stateOf(home, 'claude')).toBe('already');
    expect(lines(home, 'claude-calls')).toEqual([`auth status --json | oauth=unset | dir=${join(home, '.claude')}`]);
    expect(existsSync(join(home, '.claude.json'))).toBe(false);
  }, scaled(90_000));

  it('not signed in: `auth login --claudeai` runs on the terminal without the oauth token, is recorded signed-in, and the seed ran', async () => {
    const home = box('ccrc-setup-claude-login-', { claude: 'out' });
    const r = await setupPty(home, [], [{ expect: /stub-login/, send: 'code' }, SKIP_GH, ...EMPTY_PROJECT],
      { CLAUDE_CODE_OAUTH_TOKEN: 'leaked-token-value' });
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(stateOf(home, 'claude')).toBe('signed-in');
    const calls = lines(home, 'claude-calls');
    expect(calls).toContain(`auth login --claudeai | oauth=unset | dir=${join(home, '.claude')}`);
    expect(calls.filter((c) => c.startsWith('auth status'))).toHaveLength(2);   // measured before, re-measured after
    // The seed step for the upstream row (`seedPathsOf`): $HOME/.claude.json with the first-run flags, no trust copied.
    const seeded = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8')) as { hasCompletedOnboarding?: boolean };
    expect(seeded.hasCompletedOnboarding).toBe(true);
    expect(JSON.parse(readFileSync(join(home, '.ccrc', 'accounts.json'), 'utf8')).accounts).toHaveLength(1);   // no roster row written (D-9449)
  }, scaled(90_000));

  it('a sign-in that did not take offers one retry, and a second try that takes is signed-in', async () => {
    const home = box('ccrc-setup-claude-retry-', { claude: 'out' });
    const r = await setupPty(home, [], [
      { expect: /stub-login/, send: 'fail' }, { expect: /Try again\? \[Y\/n\]/, send: 'y' },
      { expect: /stub-login/, send: 'ok' }, SKIP_GH, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(stateOf(home, 'claude')).toBe('signed-in');
    expect(lines(home, 'claude-calls').filter((c) => c.startsWith('auth login'))).toHaveLength(2);
  }, scaled(90_000));

  it('two failed tries are recorded failed, the retry is offered once, and setup goes on', async () => {
    const home = box('ccrc-setup-claude-failed-', { claude: 'out' });
    const r = await setupPty(home, [], [
      { expect: /stub-login/, send: 'fail' }, { expect: /Try again\? \[Y\/n\]/, send: 'y' },
      { expect: /stub-login/, send: 'fail' }, SKIP_GH, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(count(r.out, /Try again\? \[Y\/n\]/g)).toBe(1);
    expect(stateOf(home, 'claude')).toBe('failed');
    expect(existsSync(join(home, '.claude.json'))).toBe(false);
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(90_000));
});

describeLinux('ccrc setup: GitHub', () => {
  it('a signed-in gh is reported already, recorded already, and never asked', async () => {
    const home = box('ccrc-setup-gh-already-', { claude: 'in', gh: 'in' });
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).not.toContain('Sign in to GitHub now');
    expect(r.out).toContain('setup: github: already');
    expect(stateOf(home, 'github')).toBe('already');
    expect(lines(home, 'gh-calls')).toEqual(['auth status --hostname github.com']);
  }, scaled(90_000));

  it('a token without the repo scope is reported already with a WARN naming the scope and the remedy, and setup goes on', async () => {
    const home = box('ccrc-setup-gh-noscope-', { claude: 'in', gh: 'in' });
    writeFileSync(join(home, 'gh-scopes'), "'gist', 'read:org'");
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("setup: github: WARN the token has no 'repo' scope");
    expect(r.out).toContain('gh auth refresh --hostname github.com --scopes repo');
    expect(stateOf(home, 'github')).toBe('already');
    expect(lines(home, 'gh-calls')).toEqual(['auth status --hostname github.com']);
  }, scaled(90_000));

  it('a token with the repo scope, or one that lists no scopes, draws no scope WARN', async () => {
    for (const scopes of [null, '']) {
      const home = box('ccrc-setup-gh-scope-ok-', { claude: 'in', gh: 'in' });
      if (scopes !== null) writeFileSync(join(home, 'gh-scopes'), scopes);
      const r = await setupPty(home, [], EMPTY_PROJECT);
      expect(r.unmatched, r.out).toEqual([]);
      expect(r.out).toContain('setup: github: already');
      expect(r.out).not.toContain('WARN the token has no');
    }
  }, scaled(180_000));

  it('an older gh prints its scopes unquoted: a bare repo scope draws no WARN', async () => {
    const home = box('ccrc-setup-gh-bare-repo-', { claude: 'in', gh: 'in' });
    writeFileSync(join(home, 'gh-scopes'), 'gist, read:org, repo, workflow');
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).toContain('setup: github: already');
    expect(r.out).not.toContain('WARN the token has no');
  }, scaled(90_000));

  it('an unquoted list with only public_repo or repo:status still draws the WARN', async () => {
    for (const scopes of ['gist, public_repo, read:org', 'gist, repo:status, workflow']) {
      const home = box('ccrc-setup-gh-bare-norepo-', { claude: 'in', gh: 'in' });
      writeFileSync(join(home, 'gh-scopes'), scopes);
      const r = await setupPty(home, [], EMPTY_PROJECT);
      expect(r.unmatched, r.out).toEqual([]);
      expect(r.out, scopes).toContain("setup: github: WARN the token has no 'repo' scope");
    }
  }, scaled(180_000));

  it('Enter answers yes: `gh auth login --web …` then `gh auth setup-git`, recorded signed-in', async () => {
    const home = box('ccrc-setup-gh-yes-', { claude: 'in', gh: 'out' });
    const r = await setupPty(home, [], [{ expect: /Sign in to GitHub now\? \[Y\/n\]/, send: '' }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    const calls = lines(home, 'gh-calls');
    const login = calls.indexOf('auth login --web --hostname github.com --git-protocol https');
    expect(login).toBeGreaterThanOrEqual(0);
    expect(calls[login + 1]).toBe('auth setup-git');
    expect(stateOf(home, 'github')).toBe('signed-in');
  }, scaled(90_000));

  it('no records skipped and runs no login', async () => {
    const home = box('ccrc-setup-gh-no-', { claude: 'in', gh: 'out' });
    const r = await setupPty(home, [], [SKIP_GH, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(stateOf(home, 'github')).toBe('skipped');
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('auth login'))).toBe(false);
  }, scaled(90_000));

  it('a login that fails is recorded failed, runs no setup-git, and setup goes on', async () => {
    const home = box('ccrc-setup-gh-failed-', { claude: 'in', gh: 'out' });
    writeFileSync(join(home, 'gh-login-fail'), '');
    const r = await setupPty(home, [], [{ expect: /Sign in to GitHub now\? \[Y\/n\]/, send: '' }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('setup: github: failed');
    expect(stateOf(home, 'github')).toBe('failed');
    expect(lines(home, 'gh-calls').some((c) => c === 'auth setup-git')).toBe(false);
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(90_000));

  it('a private repo with GitHub skipped: the clone fails, GitHub is offered again, then the question comes again', async () => {
    const home = box('ccrc-setup-gh-private-', { claude: 'in', gh: 'out', cloneFail: true });
    const r = await setupPty(home, [], [
      SKIP_GH,
      { expect: ASK_URL, send: 'https://github.com/o/private' },
      { expect: /git clone failed for private/ },
      { expect: /Sign in to GitHub now\? \[Y\/n\]/, send: 'y' },
      { expect: ASK_URL, send: '' },
      { expect: /Project name/, send: '' }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')[0]).toBe('project-add --name private --url https://github.com/o/private.git');
    expect(lines(home, 'gh-calls').filter((c) => c.startsWith('auth login'))).toHaveLength(1);
    expect(stateOf(home, 'github')).toBe('signed-in');
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(90_000));
});

describeLinux('ccrc setup: git identity', () => {
  // Built from its parts so the topology scan's email class never reads a literal address here.
  const noreply = (id: number, login: string): string => `${id}+${login}@users.noreply.github.com`;
  it('from gh api user: the name, and `<id>+<login>@users.noreply.github.com`', async () => {
    const home = box('ccrc-setup-id-gh-', { claude: 'in', gh: 'in', gitconfig: 'empty' });
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).not.toContain('Your name for git commits');
    expect(gitGet(home, 'user.name')).toBe('Octo A');
    expect(gitGet(home, 'user.email')).toBe(noreply(4242, 'octo-a'));
  }, scaled(90_000));

  it('a null name reads as the login', async () => {
    const home = box('ccrc-setup-id-login-', { claude: 'in', gh: 'in', gitconfig: 'empty', user: { login: 'octo-a', id: 4242, name: null } });
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(gitGet(home, 'user.name')).toBe('octo-a');
    expect(gitGet(home, 'user.email')).toBe(noreply(4242, 'octo-a'));
  }, scaled(90_000));

  it('without GitHub it asks the name, then the email, and writes both', async () => {
    const home = box('ccrc-setup-id-ask-', { claude: 'in', gh: 'out', gitconfig: 'empty' });
    const r = await setupPty(home, [], [SKIP_GH,
      { expect: /Your name for git commits:/, send: 'Ada Example' },
      { expect: /Your email for git commits:/, send: 'ada@example.test' }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(gitGet(home, 'user.name')).toBe('Ada Example');
    expect(gitGet(home, 'user.email')).toBe('ada@example.test');
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('api'))).toBe(false);
  }, scaled(90_000));

  it('an identity already there is left alone: nothing asked, nothing read from gh, nothing written', async () => {
    const home = box('ccrc-setup-id-present-', { claude: 'in', gh: 'in' });
    const before = readFileSync(join(home, '.gitconfig'), 'utf8');
    const r = await setupPty(home, [], EMPTY_PROJECT);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).not.toContain('Your name for git commits');
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('api'))).toBe(false);
    expect(readFileSync(join(home, '.gitconfig'), 'utf8')).toBe(before);
    expect(gitGet(home, 'user.email')).toBe('fixture@example.invalid');
  }, scaled(90_000));

  it.each([
    ['an empty name', '', 'ada@example.test'],
    ['an empty email', 'Ada Example', ''],
  ])('%s writes neither, prints the remedy, and goes on to the project', async (_w, name, email) => {
    const home = box('ccrc-setup-id-empty-', { claude: 'in', gh: 'out', gitconfig: 'empty' });
    const r = await setupPty(home, [], [SKIP_GH,
      { expect: /Your name for git commits:/, send: name },
      { expect: /Your email for git commits:/, send: email }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(gitGet(home, 'user.name')).toBe('');
    expect(gitGet(home, 'user.email')).toBe('');
    expect(r.out).toContain('git config --global user.name "…"');
    expect(r.out).toContain('git config --global user.email "…"');
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(90_000));

  it('the seam is used on a terminal too, and nothing is asked', async () => {
    const home = box('ccrc-setup-id-seam-tty-', { claude: 'in', gh: 'out', gitconfig: 'empty' });
    const r = await setupPty(home, [], [SKIP_GH, ...EMPTY_PROJECT],
      { CCRC_SETUP_GIT_NAME: 'Seam Name', CCRC_SETUP_GIT_EMAIL: 'seam@example.test' });
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).not.toContain('Your name for git commits');
    expect(gitGet(home, 'user.name')).toBe('Seam Name');
    expect(gitGet(home, 'user.email')).toBe('seam@example.test');
  }, scaled(90_000));

  it('with no terminal and both seam values set, the identity is written', () => {
    const home = box('ccrc-setup-id-seam-', { claude: 'out', gh: 'out', gitconfig: 'empty' });
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const r = setupNoTty(home, [], { CCRC_SETUP_GIT_NAME: 'Seam Name', CCRC_SETUP_GIT_EMAIL: 'seam@example.test' });
    expect(r.code, r.out).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'setup.json')), r.out).toBe(true);   // the verb ran
    expect(gitGet(home, 'user.email')).toBe('seam@example.test');
    expect(gitGet(home, 'user.name')).toBe('Seam Name');
  }, scaled(90_000));

  it.each([
    ['an empty name', '', 'seam@example.test'],
    ['an empty email', 'Seam Name', ''],
  ])('with no terminal and %s in the seam, nothing is written and the remedy is printed', (_w, name, email) => {
    const home = box('ccrc-setup-id-seam-half-', { claude: 'out', gh: 'out', gitconfig: 'empty' });
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const r = setupNoTty(home, [], { CCRC_SETUP_GIT_NAME: name, CCRC_SETUP_GIT_EMAIL: email });
    expect(r.code, r.out).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'setup.json')), r.out).toBe(true);
    expect(gitGet(home, 'user.name')).toBe('');
    expect(gitGet(home, 'user.email')).toBe('');
    expect(r.out).toContain('git config --global user.name "…"');
    expect(r.out).toContain('git config --global user.email "…"');
  }, scaled(90_000));
});

describeLinux('ccrc setup: the project', () => {
  it.each([
    ['https://github.com/o/r', 'https://github.com/o/r.git'],
    ['https://github.com/o/r/', 'https://github.com/o/r.git'],
    ['git@github.com:o/r', 'git@github.com:o/r.git'],
    ['git@github.com:o/r/', 'git@github.com:o/r.git'],
  ])('%s reaches ccd project-add as %s, named r', async (typed, normal) => {
    const home = box('ccrc-setup-url-');
    const r = await setupPty(home, ['--project'], [{ expect: ASK_URL, send: typed }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toEqual([`project-add --name r --url ${normal}`]);
    expect((record(home)['project'] as { name: string }).name).toBe('r');
    expect(existsSync(join(home, 'projects', 'r'))).toBe(true);
  }, scaled(60_000));

  it('a non-GitHub url is refused with the reason, asked again, and never reaches ccd', async () => {
    const home = box('ccrc-setup-url-gitlab-');
    const r = await setupPty(home, ['--project'], [
      { expect: ASK_URL, send: 'https://gitlab.com/o/r' },
      { expect: /github\.com/ },
      { expect: ASK_URL, send: '' },
      { expect: /Project name/, send: '' }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toEqual(['project-add --name first-project --empty']);
  }, scaled(60_000));

  it('an empty answer asks for a name (default first-project) and adds an empty project through the real ccd', async () => {
    const home = box('ccrc-setup-empty-');
    const r = await setupPty(home, ['--project'], [{ expect: ASK_URL, send: '' }, { expect: /Project name \[first-project\]:/, send: '' }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(existsSync(join(home, 'projects', 'first-project', '.git'))).toBe(true);
    const rec = record(home);
    expect(rec['version']).toBe(1);
    expect((rec['project'] as { name: string; at: number }).name).toBe('first-project');
    expect((rec['project'] as { at: number }).at).toBeGreaterThan(1_700_000_000_000);
  }, scaled(60_000));

  it('a typed name is used', async () => {
    const home = box('ccrc-setup-empty-named-');
    const r = await setupPty(home, ['--project'], [{ expect: ASK_URL, send: '' }, { expect: /Project name/, send: 'project-a' }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(existsSync(join(home, 'projects', 'project-a', '.git'))).toBe(true);
    expect((record(home)['project'] as { name: string }).name).toBe('project-a');
  }, scaled(60_000));

  const EOF = '\x04';   // Ctrl-D at the start of a line: the terminal's end of input

  it('end of input at the repository question creates no project, records none, prints the remedy and exits 0', async () => {
    const home = box('ccrc-setup-eof-url-');
    const r = await setupPty(home, ['--project'], [{ expect: ASK_URL, raw: EOF }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(r.ms).toBeLessThan(scaled(25_000));
    expect(lines(home, 'ccd-calls')).toEqual([]);
    expect(existsSync(join(home, '.ccrc', 'setup.json')) ? record(home)['project'] ?? null : null).toBeNull();
    expect(r.out).toContain('overlord setup');
  }, scaled(60_000));

  it('end of input at "Sign in to GitHub now?" records github skipped', async () => {
    const home = box('ccrc-setup-eof-gh-', { claude: 'in', gh: 'out' });
    const r = await setupPty(home, ['--github'], [{ expect: /Sign in to GitHub now\? \[Y\/n\]/, raw: EOF }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(stateOf(home, 'github')).toBe('skipped');
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('auth login'))).toBe(false);
  }, scaled(60_000));

  it('a repository named `.github` fails the name rule: it asks for a name (default github) instead of passing it to ccd', async () => {
    const home = box('ccrc-setup-url-dotgithub-');
    const r = await setupPty(home, ['--project'], [
      { expect: ASK_URL, send: 'https://github.com/o/.github' },
      { expect: /Project name \[github\]:/, send: '' }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toEqual(['project-add --name github --url https://github.com/o/.github.git']);
    expect((record(home)['project'] as { name: string }).name).toBe('github');
  }, scaled(60_000));

  it('a repository named `..` is refused with a reason, and never reaches ccd', async () => {
    const home = box('ccrc-setup-url-dotdot-');
    const r = await setupPty(home, ['--project'], [
      { expect: ASK_URL, send: 'https://github.com/o/..' },
      { expect: /not a usable repository name/ },
      { expect: ASK_URL, raw: EOF }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toEqual([]);
  }, scaled(60_000));
});

describeLinux('ccrc setup: git identity answers', () => {
  it('a blank (whitespace-only) name or email is empty: neither is written, the remedy is printed', async () => {
    const home = box('ccrc-setup-id-blank-', { claude: 'in', gh: 'out', gitconfig: 'empty' });
    const r = await setupPty(home, [], [SKIP_GH,
      { expect: /Your name for git commits:/, send: '   ' },
      { expect: /Your email for git commits:/, send: 'ada@example.test' }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(gitGet(home, 'user.name')).toBe('');
    expect(gitGet(home, 'user.email')).toBe('');
    expect(r.out).toContain('git config --global user.name "…"');
  }, scaled(90_000));

  it('surrounding whitespace is trimmed from the name and the email', async () => {
    const home = box('ccrc-setup-id-trim-', { claude: 'in', gh: 'out', gitconfig: 'empty' });
    const r = await setupPty(home, [], [SKIP_GH,
      { expect: /Your name for git commits:/, send: '  Ada Example  ' },
      { expect: /Your email for git commits:/, send: ' ada@example.test ' }, ...EMPTY_PROJECT]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(gitGet(home, 'user.name')).toBe('Ada Example');
    expect(gitGet(home, 'user.email')).toBe('ada@example.test');
  }, scaled(90_000));
});

describeLinux('ccrc setup: the session', () => {
  it('runs ccd enable claude first-project, sees the live row, and records the session id', async () => {
    const home = box('ccrc-setup-session-live-', { record: SEEDED, liveRow: 'running' });
    const r = await setupPty(home, ['--session'], []);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toContain('enable claude first-project');
    expect(r.out).toContain('setup: session: claude-first-project');
    const s = record(home)['session'] as { id: string; at: number };
    expect(s.id).toBe('claude-first-project');
    expect(s.at).toBeGreaterThan(1_700_000_000_000);
  }, scaled(60_000));

  it('through the REAL ccd enable and ccd ls (the unit modelled by a systemctl recorder): the row reads running and the session id is recorded', async () => {
    const home = box('ccrc-setup-session-real-', { record: SEEDED, realCcd: true });
    const env = envOf(home);
    const added = spawnSync(join(home, '.local', 'bin', 'ccd'), ['project-add', '--name', 'first-project', '--empty'], { env, cwd: home, encoding: 'utf8' });
    expect(added.status, `${added.stdout}${added.stderr}`).toBe(0);
    const r = await setupPty(home, ['--session'], [], { CCRC_SETUP_SESSION_WAIT_S: '20' });
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'systemctl-calls')).toContain('--user enable --now claude-session@claude-first-project');
    expect(r.out).toContain('setup: session: claude-first-project');
    expect((record(home)['session'] as { id: string }).id).toBe('claude-first-project');
    // The row setup parsed is the real ccd's own table: the id first, the state third.
    const ls = spawnSync(join(home, '.local', 'bin', 'ccd'), ['ls'], { env, cwd: home, encoding: 'utf8' }).stdout;
    expect(ls).toMatch(/^claude-first-project\s+\S+\s+running\s/m);
  }, scaled(90_000));

  it('with no live pane the wait ends at the seam\'s bound and the step is recorded with no session', async () => {
    const home = box('ccrc-setup-session-none-', { record: SEEDED, liveRow: 'orphan' });
    const r = await setupPty(home, ['--session'], []);
    expect(r.code, r.out).toBe(0);
    expect(lines(home, 'ccd-calls')).toContain('enable claude first-project');
    expect(r.ms).toBeLessThan(scaled(25_000));   // CCRC_SETUP_SESSION_WAIT_S=1, never the 30 s default
    expect(r.out).not.toContain('setup: session: claude-first-project');
    expect(record(home)['session'] ?? null).toBeNull();
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(60_000));
});

describeLinux('ccrc setup: the address', () => {
  const full = [SKIP_GH, ...EMPTY_PROJECT];

  it('prints the console address; with a display and no ssh it opens it and prints no tunnel', async () => {
    const home = box('ccrc-setup-addr-open-', { claude: 'in', gh: 'out', liveRow: 'running' });
    const r = await setupPty(home, [], full);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).toContain('Console: http://127.0.0.1:7788/');
    expect(r.out).not.toContain('ssh -L');
    await waitFor(join(home, 'open-calls'));   // the opener runs detached, so the verb may exit before it records
    expect(lines(home, 'open-calls')).toEqual(['http://127.0.0.1:7788/']);
  }, scaled(90_000));

  it('headless (no display, no SSH_CONNECTION) prints the address and the tunnel, and opens nothing', async () => {
    const home = box('ccrc-setup-addr-headless-', { claude: 'in', gh: 'out', liveRow: 'running' });
    const r = await setupPty(home, [], full, { DISPLAY: undefined });
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).toContain('Console: http://127.0.0.1:7788/');
    expect(r.out).toMatch(/ssh -L 7788:127\.0\.0\.1:7788 \S+@\S+/);
    expect(existsSync(join(home, 'open-calls'))).toBe(false);
  }, scaled(90_000));

  it('with SSH_CONNECTION set the tunnel line is printed (CCRC_PORT from ccrc.env), and nothing is opened', async () => {
    const home = box('ccrc-setup-addr-ssh-', { claude: 'in', gh: 'out', liveRow: 'running', port: 7799 });
    const r = await setupPty(home, [], full, { SSH_CONNECTION: '198.51.100.1 50000 198.51.100.2 22' });
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).toContain('Console: http://127.0.0.1:7799/');
    expect(r.out).toMatch(/ssh -L 7799:127\.0\.0\.1:7799 \S+@\S+/);
    expect(existsSync(join(home, 'open-calls'))).toBe(false);
  }, scaled(90_000));
});

describeLinux('ccrc setup: no terminal, a pipe on stdin, refusal, interruption', () => {
  it('with no terminal every step not done is recorded skipped, the remedy is printed, exit 0, and nothing else changes', () => {
    const home = box('ccrc-setup-notty-', { claude: 'out', gh: 'out' });
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const gitconfig = readFileSync(join(home, '.gitconfig'), 'utf8');
    const r = setupNoTty(home);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('overlord setup');
    // The address is printed with no terminal too (an unattended run ends with it), but nothing is opened and no tunnel is advised.
    expect(r.out).toContain('Console: http://127.0.0.1:7788/');
    expect(r.out).not.toContain('ssh -L');
    expect(existsSync(join(home, 'open-calls'))).toBe(false);
    const rec = record(home);
    expect(rec['version']).toBe(1);
    expect(stateOf(home, 'claude')).toBe('skipped');
    expect(stateOf(home, 'github')).toBe('skipped');
    expect(rec['project'] ?? null).toBeNull();
    expect(rec['session'] ?? null).toBeNull();
    expect(lines(home, 'claude-calls').some((c) => c.startsWith('auth login'))).toBe(false);
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('auth login'))).toBe(false);
    expect(lines(home, 'ccd-calls')).toEqual([]);
    expect(readdirSync(join(home, 'projects'))).toEqual([]);
    expect(existsSync(join(home, '.claude.json'))).toBe(false);
    expect(readFileSync(join(home, '.gitconfig'), 'utf8')).toBe(gitconfig);
  }, scaled(90_000));

  it('with no terminal a signed-in Claude and a signed-in gh are still measured: already, already; project and session null', () => {
    const home = box('ccrc-setup-notty-in-', { claude: 'in', gh: 'in' });
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const r = setupNoTty(home);
    expect(r.code, r.out).toBe(0);
    expect(stateOf(home, 'claude')).toBe('already');
    expect(stateOf(home, 'github')).toBe('already');
    expect(record(home)['project'] ?? null).toBeNull();
    expect(record(home)['session'] ?? null).toBeNull();
    expect(lines(home, 'ccd-calls')).toEqual([]);
  }, scaled(90_000));

  it.each(['--claude', '--github', '--project', '--session'])('%s with no terminal records skipped where it applies, exits 0 and prints the full-run remedy', (flag) => {
    const home = box('ccrc-setup-notty-flag-', { claude: 'out', gh: 'out', record: flag === '--session' ? SEEDED : undefined });
    expect(ttyOpensWithoutPty(home)).toBe(false);
    const r = setupNoTty(home, [flag]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("No terminal here, so nothing was asked. Run 'overlord setup'");
    expect(lines(home, 'claude-calls').some((c) => c.startsWith('auth login'))).toBe(false);
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('auth login'))).toBe(false);
  }, scaled(90_000));

  it('--project alone on a fresh box leaves claude and github null (this step has not run, which is not skipped), and a full run then asks both', async () => {
    const home = box('ccrc-setup-null-', { claude: 'out', gh: 'out' });
    const first = await setupPty(home, ['--project'], [...EMPTY_PROJECT]);
    expect(first.unmatched, first.out).toEqual([]);
    expect(first.code, first.out).toBe(0);
    const rec = record(home);
    expect(rec['claude']).toBeNull();
    expect(rec['github']).toBeNull();
    expect((rec['project'] as { name: string }).name).toBe('first-project');
    const again = await setupPty(home, [], [{ expect: /stub-login/, send: 'code' }, SKIP_GH]);
    expect(again.unmatched, again.out).toEqual([]);
    expect(again.code, again.out).toBe(0);
    expect(stateOf(home, 'claude')).toBe('signed-in');
    expect(stateOf(home, 'github')).toBe('skipped');
  }, scaled(120_000));

  it('a pipe on stdin and the pty as its terminal: the questions are asked, and the piped line is still there after', async () => {
    const home = box('ccrc-setup-pipe-', { claude: 'in', gh: 'out', liveRow: 'running' });
    const script = `printf 'echo leftover\\n' | { ${BASH} ${ccrcIn(treeRoot(home))} setup; echo "setup-rc=$?"; cat; }`;
    const r = await runPty(home, BASH, ['-c', script], [SKIP_GH, ...EMPTY_PROJECT, { expect: /setup-rc=0/ }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out).toContain('Repository URL');
    expect(r.out.indexOf('echo leftover')).toBeGreaterThan(r.out.indexOf('setup-rc=0'));
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(90_000));

  it('a pipe on stdin through both sign-ins (claude auth login, gh auth login): no child reads it, the piped line is still there after', async () => {
    const home = box('ccrc-setup-pipe-signin-', { claude: 'out', gh: 'out', liveRow: 'running' });
    const script = `printf 'echo leftover\\n' | { ${BASH} ${ccrcIn(treeRoot(home))} setup; echo "setup-rc=$?"; cat; }`;
    const r = await runPty(home, BASH, ['-c', script], [
      { expect: /stub-login/, send: 'code' }, { expect: /Sign in to GitHub now\? \[Y\/n\]/, send: '' },
      ...EMPTY_PROJECT, { expect: /setup-rc=0/ }]);
    expect(r.unmatched, r.out).toEqual([]);
    expect(lines(home, 'gh-calls').some((c) => c.startsWith('auth login'))).toBe(true);
    // Both stubs need a terminal on their own stdin, so each sign-in only takes with its `</dev/tty`.
    expect(stateOf(home, 'claude')).toBe('signed-in');
    expect(stateOf(home, 'github')).toBe('signed-in');
    expect(r.out.indexOf('echo leftover')).toBeGreaterThan(r.out.indexOf('setup-rc=0'));
  }, scaled(90_000));

  it('a pipe on stdin reaches neither the name decider nor the pane lookup: both run after stdin is closed', async () => {
    const home = box('ccrc-setup-pipe-early-', { claude: 'in', gh: 'out', liveRow: 'running' });
    // The decider drains a stdin that is not a terminal, and so does the planted tmux (envOf), as a real child could.
    exec755(join(dirname(ccrcIn(treeRoot(home))), 'ccrc-second-names'), '#!/bin/sh\n[ -t 0 ] || cat >/dev/null\nprintf %s "$2"\n');
    const script = `printf 'echo leftover\\n' | { ${BASH} ${ccrcIn(treeRoot(home))} setup; echo "setup-rc=$?"; cat; }`;
    const r = await runPty(home, BASH, ['-c', script], [SKIP_GH, ...EMPTY_PROJECT, { expect: /setup-rc=0/ }],
      { TMUX_PANE: '%5' }, 'other-pane');
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.out.indexOf('echo leftover')).toBeGreaterThan(r.out.indexOf('setup-rc=0'));
  }, scaled(90_000));

  it('a second step flag is refused with the usage line, exit 2, before anything is touched', async () => {
    const home = box('ccrc-setup-two-flags-', { claude: 'out', gh: 'out' });
    const r = await setupPty(home, ['--claude', '--project'], []);
    expect(r.code, r.out).toBe(2);
    expect(r.out).toContain('usage:');
    expect(existsSync(join(home, '.ccrc', 'setup.json'))).toBe(false);
    expect(existsSync(join(home, 'claude-calls'))).toBe(false);
  }, scaled(60_000));

  it('inside a Claude Code session (CLAUDECODE set) it refuses, exit 1, before touching anything', async () => {
    const home = box('ccrc-setup-refuse-', { claude: 'out', gh: 'out' });
    const r = await setupPty(home, [], [], { CLAUDECODE: '1' });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain('refuses inside a Claude Code session');
    expect(existsSync(join(home, '.ccrc', 'setup.json'))).toBe(false);
    expect(existsSync(join(home, 'claude-calls'))).toBe(false);
    expect(existsSync(join(home, 'gh-calls'))).toBe(false);
  }, scaled(60_000));

  it('in a fleet session\'s pane it refuses, exit 1, before touching anything', async () => {
    const home = box('ccrc-setup-refuse-pane-', { claude: 'out', gh: 'out' });
    const r = await setupPty(home, [], [], { TMUX_PANE: '%5' }, 'cc-abc3');
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("a fleet session's pane");
    expect(existsSync(join(home, '.ccrc', 'setup.json'))).toBe(false);
    expect(existsSync(join(home, 'claude-calls'))).toBe(false);
  }, scaled(60_000));

  it('Ctrl-C after the project step leaves a record with the project, and a re-run starts at the session', async () => {
    const home = box('ccrc-setup-interrupt-', { claude: 'in', gh: 'out', enableHang: true });
    const first = await setupPty(home, [], [SKIP_GH, ...EMPTY_PROJECT,
      { expect: /setup: project: first-project/, after: () => waitFor(join(home, 'enable-started')), raw: '\x03' }]);
    expect(first.unmatched, first.out).toEqual([]);
    const rec = record(home);
    expect((rec['project'] as { name: string }).name).toBe('first-project');
    expect(rec['session'] ?? null).toBeNull();
    rmSync(join(home, 'fixture-enable-hang'));
    writeFileSync(join(home, 'fixture-ls-state'), 'running');
    const again = await setupPty(home, [], [SKIP_GH]);
    expect(again.unmatched, again.out).toEqual([]);
    expect(again.code, again.out).toBe(0);
    expect(again.out).not.toContain('Repository URL');
    const calls = lines(home, 'ccd-calls');
    expect(calls.filter((c) => c.startsWith('project-add'))).toHaveLength(1);
    expect(calls.filter((c) => c === 'enable claude first-project')).toHaveLength(2);
    expect((record(home)['session'] as { id: string }).id).toBe('claude-first-project');
    expect((record(home)['project'] as { name: string }).name).toBe('first-project');
  }, scaled(120_000));
});
