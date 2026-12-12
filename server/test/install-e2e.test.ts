// The install proof's machinery (effortless install wave 11, task 3a, call 5008, D-9450, D-9470): the pieces under
// `.github/e2e/` that a hosted runner runs, tested here as far as they can be without a container, a macOS user or a
// build. Hermetic: temp directories, 127.0.0.1 only, no docker, no `tc`, no `sysadminctl`.
//   - times.mjs merge: the schema it holds each leg's file to, the platform it refuses twice, the empty directory;
//   - serve.mjs: bytes and Content-Length, the served-bytes total, every path that tries to leave the root, the methods;
//   - serve-release.sh: its argument refusals only (a build needs a release build);
//   - the stub installer's URL fallback, with a stub `curl` first on PATH;
//   - static pins over boot-linux.sh, macos-user.sh and the three Containerfiles: the lines the legs depend on.
// The pins are text reads on purpose: those scripts only run on a CI runner, so a red here is the only warning that a
// line the leg depends on went missing.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import * as lib from '../../.github/e2e/lib.mjs';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E2E = path.join(REPO, '.github', 'e2e');
const STUB_DIR = path.join(REPO, 'server', 'test', 'fixtures', 'stub-claude');
const text = (file: string): string => readFileSync(path.join(E2E, file), 'utf8');
/** A script's code: its comment lines removed (the headers name the same commands the pins look for). */
const codeOf = (file: string): string => text(file).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
/** The `RUN … install …` instruction(s) of a Containerfile, continuation lines included, and nothing else. */
const installLines = (containerfile: string): string => (containerfile.match(/^RUN (?:[^\n]*\\\n)*[^\n]*/gm) ?? []).filter((r) => /\binstall\b/.test(r)).join('\n');

describe('times.mjs merge', () => {
  const good = (platform: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({ platform, seconds: 120.5, shaped: true, bytes: 1000, ...over });
  const put = (dir: string, name: string, value: unknown): void => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  };
  const merge = (dir: string, out: string) => spawnSync('node', [path.join(E2E, 'times.mjs'), 'merge', dir, out], { encoding: 'utf8' });

  it('writes a sorted array of two valid files, one object per platform', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ubuntu-24.04.json', good('ubuntu-24.04'));
    put(dir, 'sub/install-times-darwin-arm64.json', good('darwin-arm64', { shaped: false, seconds: 7 }));
    const run = merge(dir, out);
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([
      { platform: 'darwin-arm64', seconds: 7, shaped: false, bytes: 1000 },
      { platform: 'ubuntu-24.04', seconds: 120.5, shaped: true, bytes: 1000 },
    ]);
  });

  it.each([
    ['an extra key', { ...good('x'), extra: 1 }],
    ['a missing key', { platform: 'x', seconds: 1, shaped: true }],
    ['a wrong type', good('x', { seconds: '12' })],
    ['a wrong type for shaped', good('x', { shaped: 'yes' })],
    ['a negative bytes', good('x', { bytes: -1 })],
    ['a fractional bytes', good('x', { bytes: 1.5 })],
    ['an array', [good('x')]],
  ])('refuses %s, naming the file', (_name, value) => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ok.json', good('ok'));
    put(dir, 'install-times-bad.json', value);
    const run = merge(dir, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('install-times-bad.json');
    expect(existsSync(out)).toBe(false);
  });

  it.skipIf(process.getuid?.() === 0)('refuses an unreadable subdirectory in one line naming it, not a stack trace', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ok.json', good('ok'));
    const closed = path.join(dir, 'closed');
    mkdirSync(closed);
    chmodSync(closed, 0o000);
    try {
      const run = merge(dir, out);
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('closed');
      expect(run.stderr.trim().split('\n')).toHaveLength(1);
      expect(run.stderr).not.toMatch(/\n\s+at /);
      expect(existsSync(out)).toBe(false);
    } finally {
      chmodSync(closed, 0o755);
    }
  });

  it('refuses a file that is not JSON, naming it', () => {
    const dir = mkTmp('e2e-times-');
    put(dir, 'install-times-bad.json', '{not json');
    const run = merge(dir, path.join(dir, 'merged.json'));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('install-times-bad.json');
  });

  it('refuses two files for one platform', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-a.json', good('same'));
    put(dir, 'sub/install-times-b.json', good('same'));
    const run = merge(dir, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('same');
    expect(existsSync(out)).toBe(false);
  });

  it('writes nothing and exits 0 for a directory with no times file, or no directory', () => {
    const dir = mkTmp('e2e-times-');
    put(dir, 'other.json', good('x'));
    const out = path.join(dir, 'merged.json');
    const empty = merge(dir, out);
    expect(empty.status).toBe(0);
    expect(empty.stdout).toContain('nothing written');
    expect(existsSync(out)).toBe(false);
    const missing = merge(path.join(dir, 'no-such-dir'), out);
    expect(missing.status).toBe(0);
    expect(existsSync(out)).toBe(false);
  });
});

describe('serve.mjs', () => {
  let child: ChildProcess | undefined;
  afterEach(() => { child?.kill('SIGKILL'); child = undefined; });

  /** Start it on a free port (0) over a root that sits inside a parent holding a file it must never serve. */
  async function start(): Promise<{ port: number; root: string; parent: string; logDir: string }> {
    const parent = mkTmp('e2e-serve-');
    const root = path.join(parent, 'root');
    mkdirSync(path.join(root, 'releases'), { recursive: true });
    writeFileSync(path.join(parent, 'secret.txt'), 'TOP-SECRET');
    writeFileSync(path.join(root, 'releases', 'a.txt'), 'hello world\n');
    writeFileSync(path.join(root, 'b.bin'), Buffer.alloc(5000, 7));
    symlinkSync(path.join(parent, 'secret.txt'), path.join(root, 'link.txt'));
    const logDir = path.join(parent, 'log');
    child = spawn('node', [path.join(E2E, 'serve.mjs'), root, '0', logDir], { stdio: ['ignore', 'pipe', 'pipe'] });
    const port = await new Promise<number>((resolve, reject) => {
      let seen = '';
      const timer = setTimeout(() => reject(new Error(`serve.mjs did not listen: ${seen}`)), 15_000);
      child!.stdout!.on('data', (chunk: Buffer) => {
        seen += chunk.toString();
        const m = /listening on (\d+)/.exec(seen);
        if (m) { clearTimeout(timer); resolve(Number(m[1])); }
      });
      child!.on('exit', () => { clearTimeout(timer); reject(new Error(`serve.mjs exited: ${seen}`)); });
    });
    return { port, root, parent, logDir };
  }

  function request(port: number, method: string, rawPath: string): Promise<{ status: number; body: Buffer; length: string | undefined }> {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), length: res.headers['content-length'] }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  async function servedBytes(logDir: string, want: number): Promise<number> {
    const file = path.join(logDir, 'served-bytes');
    for (let i = 0; i < 100; i += 1) {
      const n = Number(readFileSync(file, 'utf8').trim());
      if (n === want) return n;
      await new Promise((r) => setTimeout(r, 50));
    }
    return Number(readFileSync(file, 'utf8').trim());
  }

  it('serves a file with a matching Content-Length and keeps the served-bytes total', async () => {
    const { port, logDir } = await start();
    const a = await request(port, 'GET', '/releases/a.txt');
    expect(a.status).toBe(200);
    expect(a.body.toString()).toBe('hello world\n');
    expect(a.length).toBe(String(a.body.length));
    const b = await request(port, 'GET', '/b.bin');
    expect(b.status).toBe(200);
    expect(b.body.length).toBe(5000);
    expect(b.length).toBe('5000');
    expect(await servedBytes(logDir, 12 + 5000)).toBe(12 + 5000);
    const log = readFileSync(path.join(logDir, 'requests.log'), 'utf8').trim().split('\n');
    expect(log).toHaveLength(2);
    expect(log[0]).toMatch(/^\d{4}-\d\d-\d\dT\S+ GET \/releases\/a\.txt 200 12$/);
    expect(log[1]).toMatch(/ GET \/b\.bin 200 5000$/);
  });

  it.each([
    ['a dot-dot path', '/../secret.txt'],
    ['an encoded dot-dot path', '/%2e%2e/secret.txt'],
    ['a deeper escape', '/releases/../../secret.txt'],
    ['an encoded slash escape', '/releases/..%2f..%2fsecret.txt'],
    ['a backslash escape', '/..%5csecret.txt'],
    ['a NUL byte', '/releases/a.txt%00'],
    ['a symlink out of the root', '/link.txt'],
    ['a bad escape sequence', '/%zz'],
  ])('answers 404 and reads nothing outside the root for %s', async (_name, rawPath) => {
    const { port } = await start();
    const res = await request(port, 'GET', rawPath);
    expect(res.status).toBe(404);
    expect(res.body.toString()).not.toContain('TOP-SECRET');
  });

  it('answers 404 for a missing file and a directory, and 405 for a POST', async () => {
    const { port } = await start();
    expect((await request(port, 'GET', '/nope.txt')).status).toBe(404);
    expect((await request(port, 'GET', '/releases')).status).toBe(404);
    const post = await request(port, 'POST', '/releases/a.txt');
    expect(post.status).toBe(405);
    expect(post.body.toString()).not.toContain('hello');
  });

  // A file that cannot be opened after the path resolved (it vanished, or is unreadable) must answer 404 and leave the
  // server up. Root opens anything, so the unreadable-file stand-in only holds for another user.
  it.skipIf(process.getuid?.() === 0)('answers 404, and keeps serving, for a file that cannot be opened after it resolved', async () => {
    const { port, root } = await start();
    const closed = path.join(root, 'closed.txt');
    writeFileSync(closed, 'nobody reads this');
    chmodSync(closed, 0o000);
    const res = await request(port, 'GET', '/closed.txt');
    expect(res.status).toBe(404);
    expect(res.body.toString()).not.toContain('nobody');
    expect((await request(port, 'GET', '/releases/a.txt')).status).toBe(200);
  });

  it('answers HEAD with the length and no body', async () => {
    const { port } = await start();
    const res = await request(port, 'HEAD', '/b.bin');
    expect(res.status).toBe(200);
    expect(res.length).toBe('5000');
    expect(res.body.length).toBe(0);
  });
});

describe('serve-release.sh arguments', () => {
  const run = (...args: string[]) => spawnSync('bash', [path.join(E2E, 'serve-release.sh'), ...args], { encoding: 'utf8' });

  it('refuses no subcommand and an unknown one with usage and exit 2', () => {
    for (const args of [[], ['frobnicate'], ['build'], ['serve', 'only-one']]) {
      const res = run(...args);
      expect(res.status, args.join(' ')).toBe(2);
      expect(res.stderr).toContain('usage: serve-release.sh build');
    }
  });

  it('refuses `serve` over a directory with no site, in one line, exit 1', () => {
    const dir = mkTmp('e2e-release-');
    const res = run('serve', path.join(dir, 'missing'), path.join(dir, 'env'));
    expect(res.status).toBe(1);
    expect(res.stderr.trim().split('\n')).toHaveLength(1);
    expect(res.stderr).toContain('run build first');
    expect(existsSync(path.join(dir, 'env'))).toBe(false);
  });
});

describe('the stub installer\'s URL fallback', () => {
  /** A fixture HOME, a stub `curl` first on PATH, and a copy of the installer with or without `claude` beside it. */
  function rig(withClaude: boolean) {
    const root = mkTmp('e2e-stub-');
    const home = path.join(root, 'home');
    const bin = path.join(root, 'bin');
    const script = path.join(root, 'script');
    for (const d of [home, bin, script]) mkdirSync(d);
    copyFileSync(path.join(STUB_DIR, 'install-claude.sh'), path.join(script, 'install-claude.sh'));
    if (withClaude) copyFileSync(path.join(STUB_DIR, 'claude'), path.join(script, 'claude'));
    const calls = path.join(root, 'curl-calls');
    writeFileSync(path.join(bin, 'curl'), [
      '#!/usr/bin/env bash',
      'printf "%s\\n" "$*" >> "$CURL_CALLS"',
      'out=""',
      'while [ "$#" -gt 0 ]; do if [ "$1" = -o ]; then out="$2"; shift; fi; shift; done',
      'printf "#!/bin/sh\\necho fetched-stub\\n" > "$out"',
      '',
    ].join('\n'));
    chmodSync(path.join(bin, 'curl'), 0o755);
    const run = (extra: Record<string, string>) => spawnSync('bash', [path.join(script, 'install-claude.sh')], {
      encoding: 'utf8',
      env: { HOME: home, PATH: `${bin}:${process.env.PATH}`, CURL_CALLS: calls, ...extra },
    });
    return { home, calls, run, placed: path.join(home, '.local', 'bin', 'claude') };
  }

  it('fetches the stub from CCRC_E2E_STUB_CLAUDE_URL when none sits beside it', () => {
    const r = rig(false);
    const res = r.run({ CCRC_E2E_STUB_CLAUDE_URL: 'http://127.0.0.1:1/claude/claude' });
    expect(res.status, res.stderr).toBe(0);
    expect(statSync(r.placed).mode & 0o777).toBe(0o755);
    expect(readFileSync(r.placed, 'utf8')).toContain('fetched-stub');
    expect(readFileSync(r.calls, 'utf8')).toContain('http://127.0.0.1:1/claude/claude');
  });

  it('refuses in one line naming the variable, and never calls curl, when the variable is empty', () => {
    const r = rig(false);
    const res = r.run({});
    expect(res.status).not.toBe(0);
    expect(res.stderr.trim().split('\n')).toHaveLength(1);
    expect(res.stderr).toContain('CCRC_E2E_STUB_CLAUDE_URL');
    expect(existsSync(r.calls)).toBe(false);
    expect(existsSync(r.placed)).toBe(false);
  });

  it('copies the one beside it and never calls curl', () => {
    const r = rig(true);
    const res = r.run({ CCRC_E2E_STUB_CLAUDE_URL: 'http://127.0.0.1:1/claude/claude' });
    expect(res.status, res.stderr).toBe(0);
    expect(readFileSync(r.placed, 'utf8')).toBe(readFileSync(path.join(STUB_DIR, 'claude'), 'utf8'));
    expect(statSync(r.placed).mode & 0o777).toBe(0o755);
    expect(existsSync(r.calls)).toBe(false);
  });
});

describe('static pins over the legs\' scripts', () => {
  it('boot-linux.sh runs a privileged, host-cgroup container that is removed on exit', () => {
    const line = /docker run\b(?:[^\n]*\\\n)*[^\n]*/.exec(text('boot-linux.sh'))?.[0] ?? '';
    expect(line).toMatch(/docker run\b/);
    expect(line).toContain('--rm');
    expect(line).toContain('--privileged');
    expect(line).toContain('--cgroupns=host');
  });

  it('boot-linux.sh shapes the link to 50 Mbit/s', () => {
    expect(text('boot-linux.sh')).toMatch(/tc qdisc replace dev "\$veth" root tbf rate 50mbit burst 256kb latency 400ms/);
  });

  it('boot-linux.sh checks the user manager and reports a missing one as an error, with no workaround', () => {
    const script = text('boot-linux.sh');
    expect(script).toContain('systemctl --user');
    expect(script).toContain('::error::no systemd user manager');
    expect(script).toMatch(/::error::no systemd user manager[^\n]*\n\s*exit 1/);
    expect(script.indexOf('::error::no systemd user manager')).toBeLessThan(script.indexOf('tc qdisc replace'));
  });

  it('macos-user.sh uninstalls exactly the formulae the bootstrap installs', () => {
    const script = text('macos-user.sh');
    expect(script).toContain('for formula in git bash tmux flock jq coreutils gh; do');
    expect(script).toContain('brew uninstall --ignore-dependencies --force');
  });

  it('macos-user.sh masks the password before anything uses it', () => {
    // Code only: the header comment names the same commands.
    const script = text('macos-user.sh').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const mask = script.indexOf('echo "::add-mask::$password"');
    expect(mask).toBeGreaterThan(-1);
    expect(mask).toBeLessThan(script.indexOf('sysadminctl -addUser'));
    expect(mask).toBeLessThan(script.indexOf('E2E_PASSWORD='));
  });

  it.each(['ubuntu-24.04', 'debian-12', 'fedora'])('Containerfile.%s is a systemd machine with the user and the packages the legs need', (distro) => {
    const file = text(`Containerfile.${distro}`);
    // The install command only: the header comment names the same packages (a dropped one must not stay green).
    const install = installLines(file);
    for (const pkg of ['systemd', 'sudo', 'openssh-server', 'curl']) expect(install, pkg).toMatch(new RegExp(`\\b${pkg}\\b`));
    expect(file).toMatch(/useradd\b[^\n]*\be2e-user\b/);
    expect(file).toContain('e2e-user ALL=(ALL) NOPASSWD:ALL');
    expect(file).toContain('/etc/sudoers.d/e2e-user');
    expect(file).toMatch(/chmod 0440 \/etc\/sudoers\.d\/e2e-user/);
    expect(file).toContain('CMD ["/lib/systemd/systemd"]');
    expect(file).toContain('STOPSIGNAL SIGRTMIN+3');
    expect(file).toContain('ENV container=docker');
    expect(file).toMatch(distro === 'fedora' ? /systemctl enable sshd/ : /systemctl enable ssh\b/);
  });

  it('the Debian-family images carry the pam and dbus packages a user manager needs; Fedora swaps curl', () => {
    for (const distro of ['ubuntu-24.04', 'debian-12']) expect(installLines(text(`Containerfile.${distro}`)), distro).toMatch(/libpam-systemd[^\n]*dbus|dbus[^\n]*libpam-systemd/);
    expect(installLines(text('Containerfile.fedora'))).toContain('dnf install -y --allowerasing');
  });

  it('boot-linux.sh reads the container address from the networks list, not the deprecated field, and refuses an empty one', () => {
    const script = text('boot-linux.sh');
    expect(script).toContain('{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}');
    expect(script).not.toMatch(/\{\{\s*\.NetworkSettings\.IPAddress\s*\}\}/);
    expect(script).toMatch(/\[ -n "\$addr" \] \|\| fail "[^"]*address/);
  });

  it('boot-linux.sh waits for systemd under a 120 s deadline and reports the last answer on timeout', () => {
    const code = codeOf('boot-linux.sh');
    const at = code.indexOf('is-system-running');
    expect(at).toBeGreaterThan(-1);
    const loop = /deadline=\$\(\(SECONDS \+ 120\)\)\nstate=""\nwhile \[ "\$SECONDS" -lt "\$deadline" \]; do[\s\S]*?\ndone\n/.exec(code);
    expect(loop, 'a SECONDS loop of 120 s around the systemd question').not.toBeNull();
    expect(loop![0]).toContain('is-system-running');
    expect(loop![0]).toMatch(/running \| degraded\) .*break/);
    const after = code.slice(loop!.index + loop![0].length);
    expect(after).toMatch(/fail "systemd did not come up within 120 s[^\n]*\$state/);
  });

  it('boot-linux.sh waits for ssh under a 60 s deadline, not a count of tries', () => {
    const code = codeOf('boot-linux.sh');
    expect(code).toMatch(/deadline=\$\(\(SECONDS \+ 60\)\)\nready=""\nwhile \[ "\$SECONDS" -lt "\$deadline" \]; do/);
    expect(code).not.toMatch(/seq 1 60/);
  });

  it('boot-linux.sh captures the qdisc listing before testing it, so no pipe can end early under pipefail', () => {
    const code = codeOf('boot-linux.sh');
    expect(code).toMatch(/shaper="\$\(sudo tc qdisc show dev "\$veth"\)"/);
    expect(code).not.toMatch(/tc qdisc show[^\n]*\|\s*grep/);
  });

  it('boot-linux.sh cites call 5008 only, not the macOS rulings', () => {
    const header = text('boot-linux.sh').split('\n').slice(0, 9).join('\n');
    expect(header).toContain('call 5008');
    expect(header).not.toMatch(/D-9450|D-9470/);
  });

  it('the image build context holds the Containerfiles and nothing else (no node_modules from the driver install)', () => {
    const lines = text('.dockerignore').split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
    expect(lines).toEqual(['*', '!Containerfile.*']);
  });

  it('macos-user.sh checks the user exists right after sysadminctl and before anything else uses it', () => {
    const code = codeOf('macos-user.sh');
    const add = code.indexOf('sudo sysadminctl -addUser');
    const check = code.indexOf('id "$user" > /dev/null');
    expect(check).toBeGreaterThan(add);
    expect(check).toBeLessThan(code.indexOf('sudo createhomedir'));
    expect(code).toMatch(/id "\$user" > \/dev\/null[^\n]*\|\| \{[^}]*::error::[^}]*exit 1/);
  });

  it('serve.mjs says why it binds every interface', () => {
    const header = text('serve.mjs').split('\n').filter((l) => l.startsWith('//')).join('\n');
    expect(header).toMatch(/0\.0\.0\.0 on purpose/);
    expect(header).toMatch(/ephemeral/);
  });
});

// Task 3b: the driver's pure decisions (`.github/e2e/lib.mjs`). drive.mjs itself runs on a hosted runner only (it drives a
// container or a fresh macOS user), so here it is only syntax-checked; every rule it applies is lib.mjs's and tested below.
describe('the install driver: lib.mjs', () => {
  const PASSWORD = 'pw-0123456789abcdef';
  /** The one command's terminal, in the order the finish asks (consent, stub sign-in, GitHub, name, email, the two project prompts). */
  const SESSION: string[] = [
    'install.sh: proceed with this plan? [y/N] ',
    '\u001b[1mInstalling\u001b[0m the tools…\r\n',
    '\u001b[32mSigning in to Claude\u001b[0m (follow the steps below).\r\nOpen this URL to sign in: https://claude.example.invalid/stub-login\r\n',
    'Signed in.\r\nSign in to GitHub now? [Y/n] ',
    'Your name for git commits: ',
    'Your email for git commits: ',
    'Repository URL (Enter for an empty project): ',
    'Project name [first-project]: ',
    'Console: http://127.0.0.1:7788/\r\nFrom your own computer, reach it with: ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box\r\n',
  ];
  const ANSWERS = ['y\r', 'e2e-stub-code\r', 'n\r', 'E2E Runner\r', 'e2e@example.invalid\r', '\r', '\r'];
  const run = (chunks: string[], options: { password?: string } = {}, startMs = 1000) => {
    const responder = lib.createResponder(options);
    const answers: string[] = [];
    const notes: string[] = [];
    const failures: string[] = [];
    chunks.forEach((chunk, i) => {
      const r = responder.feed(chunk, startMs + i * 1000);
      answers.push(...r.answers);
      notes.push(...r.notes);
      failures.push(...r.failures);
    });
    return { responder, answers, notes, failures, captures: responder.captures() };
  };

  describe('stripAnsi and redact', () => {
    it('removes colours, cursor moves, titles and charset escapes, and turns CRLF into LF', () => {
      expect(lib.stripAnsi('\u001b[1;32mok\u001b[0m \u001b[2K\u001b[1Gdone\u001b]0;title\u0007 \u001b(Bx\r\n')).toBe('ok done x\n');
      expect(lib.stripAnsi('a\u001b]8;;http://x\u001b\\link\u001b]8;;\u001b\\b\u0007')).toBe('alinkb');
    });
    it('redact replaces every occurrence of a secret and leaves a too-short one alone', () => {
      expect(lib.redact(`x ${PASSWORD} y ${PASSWORD}`, PASSWORD)).toBe('x *** y ***');
      expect(lib.redact('abc', 'abc')).toBe('abc');
      expect(lib.redact('abc', undefined)).toBe('abc');
    });
  });

  describe('the responder', () => {
    it('answers the one command in order, with the first-question time and the console and tunnel captures', () => {
      const r = run(SESSION);
      expect(r.answers).toEqual(ANSWERS);
      expect(r.failures).toEqual([]);
      // the "Signing in to Claude" chunk is the third feed: startMs 1000 + 2 * 1000
      expect(r.captures.firstQuestionMs).toBe(3000);
      expect(r.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      expect(r.captures.tunnelLine).toBe('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box');
    });

    it('feeding the same terminal one character at a time gives the same answers, each once, and the same captures', () => {
      const whole = SESSION.join('');
      const r = run([...whole]);
      expect(r.answers).toEqual(ANSWERS);
      expect(r.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      expect(r.captures.tunnelLine).toBe('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box');
    });

    it('a prompt cut across two feeds matches once, when it is whole (and an escape cut in two is not half-stripped)', () => {
      const r = run(['install.sh: proceed with th', 'is plan? [y/N] ', 'Your name for git comm', 'its: ']);
      expect(r.answers).toEqual(['y\r', 'E2E Runner\r']);
      // an escape sequence cut inside a prompt: held back, so the prompt still reads whole once the escape is complete
      expect(run(['Project name \u001b[1', 'm[first-project]:']).answers).toEqual(['\r']);
      expect(run(['Project name \u001b', '[1m[first-project]:']).answers).toEqual(['\r']);
      const split = run(['Console: http://127.0.0.1:77', '88/\r\n']);
      expect(split.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      const early = run(['Console: http://127.0.0.1:77']);
      expect(early.captures.consoleUrl).toBeNull();
    });

    it('the earliest match after the cursor wins, so several prompts in one feed are answered in the order they appear', () => {
      const r = run(['Your email for git commits: Your name for git commits: Sign in to GitHub now? [Y/n] ']);
      expect(r.answers).toEqual(['e2e@example.invalid\r', 'E2E Runner\r', 'n\r']);
    });

    it('does not answer a prompt twice when more text arrives after it', () => {
      const r = run(['install.sh: proceed with this plan? [y/N] ', 'one more line\r\n', 'and another\r\n']);
      expect(r.answers).toEqual(['y\r']);
    });

    it('the project chooser prompt is answered with Enter when it shows', () => {
      const r = run(['Use one of them (type its name), or Enter to add a new one: ', 'Repository URL (Enter for an empty project): ', 'Project name [first-project]: ']);
      expect(r.answers).toEqual(['\r', '\r', '\r']);
    });

    it('without "Signing in to Claude" the first GitHub, name or project prompt stands in for the first question', () => {
      const r = run(['install.sh: proceed with this plan? [y/N] ', 'noise\r\n', 'Your name for git commits: ', 'Sign in to GitHub now? [Y/n] ']);
      expect(r.captures.firstQuestionMs).toBe(3000);
      const none = run(['install.sh: proceed with this plan? [y/N] ']);
      expect(none.captures.firstQuestionMs).toBeNull();
    });

    it('the sign-in retry prompt is a failure, answered n', () => {
      const r = run(['Open this URL to sign in: https://claude.example.invalid/stub-login\r\n', 'Claude is not signed in. Try again? [Y/n] ']);
      expect(r.answers).toEqual(['e2e-stub-code\r', 'n\r']);
      expect(r.failures).toEqual(['stub sign-in did not take']);
      expect(r.captures.failures).toEqual(['stub sign-in did not take']);
    });

    it('the password rule answers a prompt that ends the buffer, at most 3 times, and never returns the password in a loggable field', () => {
      const prompts = ['[sudo] password for e2e-user: ', 'Password: ', 'Password:', 'Password: '];
      const r = run(prompts, { password: PASSWORD });
      expect(r.answers).toEqual([`${PASSWORD}\r`, `${PASSWORD}\r`, `${PASSWORD}\r`]);
      // the fourth prompt is an immediate, named failure (not a wait), and is not answered
      expect(r.failures).toEqual(['sudo asked for the password a fourth time']);
      expect(r.captures.failures).toEqual(['sudo asked for the password a fourth time']);
      const loggable = JSON.stringify({ notes: r.notes, failures: r.failures, captures: r.captures });
      expect(loggable).not.toContain(PASSWORD);
      expect(loggable).toContain('value withheld');
    });

    it('the repository-URL and project-name prompts are answered at most 3 times each; a 4th ask is a named failure', () => {
      const url = 'Repository URL (Enter for an empty project): ';
      const name = 'Project name [first-project]: ';
      const a = run([url, name, url, name, url, name, url]);
      expect(a.answers).toEqual(['\r', '\r', '\r', '\r', '\r', '\r']);
      expect(a.failures).toEqual(['the finish asked for the repository URL a 4th time']);
      const b = run([name, name, name, name]);
      expect(b.answers).toHaveLength(3);
      expect(b.failures).toEqual(['the finish asked for the project name a 4th time']);
      // the other prompts stay uncapped
      expect(run(Array(5).fill('Your name for git commits: ')).answers).toHaveLength(5);
    });

    it('the password rule needs the prompt at the end of the text, and is absent without a password', () => {
      expect(run(['the Password: policy is strong\r\nnext line\r\n'], { password: PASSWORD }).answers).toEqual([]);
      expect(run(['Password: '], {}).answers).toEqual([]);
      // answered once per prompt: the text after the answered prompt does not re-fire it
      const r = run(['Password: ', 'Sorry, try again.\r\n', 'Password: '], { password: PASSWORD });
      expect(r.answers).toHaveLength(2);
    });
  });

  describe('parseEnvFile and parseArgs', () => {
    it('reads KEY=value lines: the first = splits, comments and blank lines are skipped, CR is dropped, a later line wins', () => {
      expect(lib.parseEnvFile('# c\n\nE2E_PORT=8765\r\nE2E_X=a=b=c\nbad line\nE2E_PORT=9000\nE2E_EMPTY=\n')).toEqual({ E2E_PORT: '9000', E2E_X: 'a=b=c', E2E_EMPTY: '' });
    });
    it('missingKeys names the keys that are absent or empty', () => {
      expect(lib.missingKeys({ A: '1', B: '' }, ['A', 'B', 'C'])).toEqual(['B', 'C']);
    });
    it('parseArgs takes the documented flags, and refuses an unknown one, a missing one, both or neither env, and a bad case', () => {
      const base = ['--platform', 'debian-12', '--case', 'pipe', '--serve-env', 's.env', '--boot-env', 'b.env', '--out', 'o', '--logs', 'l'];
      expect(lib.parseArgs(base)).toEqual({ ok: true, args: { platform: 'debian-12', caseName: 'pipe', serveEnv: 's.env', bootEnv: 'b.env', userEnv: null, out: 'o', logs: 'l' } });
      expect(lib.parseArgs(['--platform', 'darwin-arm64', '--case', 'one-command', '--serve-env', 's', '--user-env', 'u', '--out', 'o', '--logs', 'l'])).toMatchObject({ ok: true, args: { bootEnv: null, userEnv: 'u' } });
      expect(lib.parseArgs([...base, '--user-env', 'u'])).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.filter((_, i) => i < 4 || i > 5))).toMatchObject({ ok: false });
      expect(lib.parseArgs([...base, '--extra', 'x'])).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.slice(0, 8))).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.map((a) => (a === 'pipe' ? 'both' : a)))).toMatchObject({ ok: false });
    });
  });

  describe('doctorVerdict', () => {
    const lines = (...l: string[]) => `${l.join('\n')}\n`;
    const ok = lines('PASS tmux: /usr/bin/tmux', 'WARN gh_auth: gh is not signed in', '  remedy: run gh auth login', 'SKIP x: not here');
    it('exit 0 with gh_auth the only WARN is ok', () => {
      expect(lib.doctorVerdict(0, ok)).toMatchObject({ ok: true, reason: '', warnNames: ['gh_auth'] });
    });
    it('a venv "building" WARN is not ok and is listed', () => {
      const v = lib.doctorVerdict(0, ok + 'WARN code_map: the code map\'s venv is building\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain("WARN code_map: the code map's venv is building");
    });
    it('any other WARN is not ok and is listed', () => {
      const v = lib.doctorVerdict(0, ok + 'WARN sizing: not applied\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('WARN sizing: not applied');
    });
    it('exit 1 is not ok, naming the exit and the FAIL lines', () => {
      const v = lib.doctorVerdict(1, ok + 'FAIL server: not answering\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('doctor exited 1');
      expect(v.reason).toContain('FAIL server: not answering');
    });
    it('no gh_auth WARN at all is not ok', () => {
      const v = lib.doctorVerdict(0, lines('PASS gh_auth: authenticated', 'PASS tmux: ok'));
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('gh_auth');
    });
    it('an indented note that looks like a verdict does not count; ANSI colour does not hide a WARN', () => {
      expect(lib.doctorVerdict(0, ok + '  WARN other: a note under a verdict\n').ok).toBe(true);
      expect(lib.doctorVerdict(0, ok + '\u001b[33mWARN other: coloured\u001b[0m\n').ok).toBe(false);
    });
  });

  describe('what the box must say', () => {
    it('isRunning is `$1 == id && $3 == "running"`', () => {
      const ls = 'acct-first-project  claude  running  idle\nother  claude  stopped  x\n';
      expect(lib.isRunning(ls, 'acct-first-project')).toBe(true);
      expect(lib.isRunning(ls, 'other')).toBe(false);
      expect(lib.isRunning(ls, 'acct')).toBe(false);
      expect(lib.isRunning('x acct-first-project running\n', 'acct-first-project')).toBe(false);
      expect(lib.isRunning('acct-first-project claude stopped running\n', 'acct-first-project')).toBe(false);
      expect(lib.isRunning(ls, '')).toBe(false);
    });
    it('sessionIdOf reads session.id from setup.json, and null for anything else', () => {
      expect(lib.sessionIdOf('{"session":{"id":"a-first-project"}}')).toBe('a-first-project');
      expect(lib.sessionIdOf('{"session":"skipped"}')).toBeNull();
      expect(lib.sessionIdOf('not json')).toBeNull();
    });
    it('setupOpen needs claude "open" and a non-empty claudeCommand', () => {
      expect(lib.setupOpen('{"claude":"open","claudeCommand":"claude auth login"}')).toBe(true);
      expect(lib.setupOpen('{"claude":"open","claudeCommand":""}')).toBe(false);
      expect(lib.setupOpen('{"claude":"done","claudeCommand":"x"}')).toBe(false);
      expect(lib.setupOpen('<html>')).toBe(false);
    });
    it('consolePort reads the port of a 127.0.0.1 console URL only', () => {
      expect(lib.consolePort('http://127.0.0.1:7788/')).toBe(7788);
      expect(lib.consolePort('http://127.0.0.1:7788')).toBe(7788);
      expect(lib.consolePort('http://example.com:7788/')).toBeNull();
      expect(lib.consolePort('http://127.0.0.1:99999/')).toBeNull();
      expect(lib.consolePort(null)).toBeNull();
    });
  });

  describe('tunnelArgv', () => {
    it('turns the exact line into the runner-side argv, with -F <cfg> -N -o ExitOnForwardFailure=yes after ssh', () => {
      expect(lib.tunnelArgv('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box', '/tmp/cfg')).toEqual({
        ok: true,
        port: 7788,
        argv: ['ssh', '-F', '/tmp/cfg', '-N', '-o', 'ExitOnForwardFailure=yes', '-L', '7788:127.0.0.1:7788', 'e2e-user@e2e-box'],
      });
    });
    it.each([
      ['a wrong user', 'ssh -L 7788:127.0.0.1:7788 root@e2e-box'],
      ['a wrong host', 'ssh -L 7788:127.0.0.1:7788 e2e-user@other'],
      ['different ports', 'ssh -L 7788:127.0.0.1:7789 e2e-user@e2e-box'],
      ['a wrong local address', 'ssh -L 7788:0.0.0.0:7788 e2e-user@e2e-box'],
      ['an extra word', 'ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box -o ProxyCommand=x'],
      ['a leading word', 'sudo ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box'],
      ['port 0', 'ssh -L 0:127.0.0.1:0 e2e-user@e2e-box'],
      ['a port too large', 'ssh -L 70000:127.0.0.1:70000 e2e-user@e2e-box'],
    ])('refuses %s', (_name, line) => {
      expect(lib.tunnelArgv(line, '/tmp/cfg')).toMatchObject({ ok: false });
    });
    it('refuses a line that was never captured', () => {
      expect(lib.tunnelArgv(null, '/tmp/cfg')).toMatchObject({ ok: false });
    });
  });

  describe('the byte counters', () => {
    it('parseTcSent reads the first `Sent <n> bytes`', () => {
      const tc = 'qdisc tbf 8001: root refcnt 2 rate 50Mbit burst 256Kb lat 400ms \n Sent 1234567 bytes 987 pkt (dropped 0, overlimits 12 requeues 0) \n backlog 0b 0p requeues 0\n';
      expect(lib.parseTcSent(tc)).toBe(1234567);
      expect(lib.parseTcSent('qdisc noqueue 0: root\n')).toBeNull();
    });
    it('parseNetstatIbytes reads the <Link#…> row, with or without an Address column', () => {
      const withAddress = [
        'Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll',
        'en0       1500  192.168.64    192.168.64.5       1200345     -  111111111   800123     -  222222222     -',
        'en0       1500  <Link#6>      f2:18:98:aa:bb:cc  1200345     0  987654321   800123     0  123456789     0',
      ].join('\n');
      expect(lib.parseNetstatIbytes(withAddress)).toBe(987654321);
      const noAddress = [
        'Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll',
        'utun3     1380  <Link#9>                         12     0       4096       10     0       2048     0',
      ].join('\n');
      expect(lib.parseNetstatIbytes(noAddress)).toBe(4096);
      const header = 'Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll';
      expect(lib.parseNetstatIbytes(`${header}\nen0 1500 192.168.64 192.168.64.5 1 - 5 1 - 5 -\n`)).toBeNull();
      expect(lib.parseNetstatIbytes('en0 1500 <Link#6> aa:bb 1 0 5 1 0 5 0\n')).toBeNull();
    });
    it('parseDefaultInterface and parseServedBytes', () => {
      expect(lib.parseDefaultInterface('   route to: default\ndestination: default\n  interface: en0\n      flags: <UP>\n')).toBe('en0');
      expect(lib.parseDefaultInterface('no route\n')).toBeNull();
      expect(lib.parseServedBytes('12345\n')).toBe(12345);
      expect(lib.parseServedBytes('12 34')).toBeNull();
      expect(lib.parseServedBytes('')).toBeNull();
    });
  });

  describe('the times record and the 300 s gate', () => {
    it('Linux: seconds = (tFirst - t0)/1000 to one decimal, shaped true, exactly the four keys', () => {
      const r = lib.timesRecord({ platform: 'ubuntu-24.04', shaped: true, t0Ms: 1000, tFirstMs: 121234, bytes: 5000 });
      expect(r).toEqual({ platform: 'ubuntu-24.04', seconds: 120.2, shaped: true, bytes: 5000 });
      expect(Object.keys(r).sort()).toEqual(['bytes', 'platform', 'seconds', 'shaped']);
    });
    it('macOS: wall + bytes*8/50e6 to one decimal, shaped false', () => {
      const r = lib.timesRecord({ platform: 'darwin-arm64', shaped: false, t0Ms: 0, tFirstMs: 10000, bytes: 1_000_000_000 });
      expect(r).toEqual({ platform: 'darwin-arm64', seconds: 170, shaped: false, bytes: 1_000_000_000 });
      expect(lib.timesRecord({ platform: 'p', shaped: false, t0Ms: 0, tFirstMs: 1050, bytes: 1_234_567 }).seconds).toBe(1.2);
      expect(Object.keys(r).sort()).toEqual(['bytes', 'platform', 'seconds', 'shaped']);
    });
    it('bytes is an integer of at least 0', () => {
      expect(lib.timesRecord({ platform: 'p', shaped: true, t0Ms: 0, tFirstMs: 1000, bytes: -5 }).bytes).toBe(0);
      expect(lib.timesRecord({ platform: 'p', shaped: true, t0Ms: 0, tFirstMs: 1000, bytes: 10.6 }).bytes).toBe(11);
    });
    it('the gate fails only a shaped record over 300 s', () => {
      expect(lib.timesGate({ platform: 'p', seconds: 300, shaped: true, bytes: 0 }).ok).toBe(true);
      const over = lib.timesGate({ platform: 'p', seconds: 300.1, shaped: true, bytes: 0 });
      expect(over.ok).toBe(false);
      expect(over.reason).toContain('300');
      expect(lib.timesGate({ platform: 'p', seconds: 900, shaped: false, bytes: 0 }).ok).toBe(true);
    });
    it('what the record holds is what times.mjs accepts', () => {
      const dir = mkTmp('e2e-drive-times-');
      const rec = lib.timesRecord({ platform: 'fedora', shaped: true, t0Ms: 0, tFirstMs: 90000, bytes: 42 });
      writeFileSync(path.join(dir, 'install-times-fedora.json'), JSON.stringify(rec));
      const out = path.join(dir, 'merged.json');
      const merged = spawnSync('node', [path.join(E2E, 'times.mjs'), 'merge', dir, out], { encoding: 'utf8' });
      expect(merged.status, merged.stderr).toBe(0);
      expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([rec]);
    });
  });

  describe('the commands and URLs', () => {
    const urls = lib.urlsFor({ hostAddr: '172.17.0.1', port: '8765' });
    it('the three URLs and the NAME=value words', () => {
      expect(urls.base).toBe('http://172.17.0.1:8765');
      expect(urls.words).toBe('CCRC_RELEASE_BASE_URL=http://172.17.0.1:8765/releases CCRC_CLAUDE_INSTALLER_URL=http://172.17.0.1:8765/claude/install-claude.sh CCRC_E2E_STUB_CLAUDE_URL=http://172.17.0.1:8765/claude/claude');
      expect(lib.urlsFor({ hostAddr: undefined, port: '8765' }).base).toBe('http://127.0.0.1:8765');
    });
    it('the one command pipes the served install.sh into bash with the three variables', () => {
      expect(lib.oneCommand(urls)).toBe(`curl -fsSL http://172.17.0.1:8765/install.sh | ${urls.words} bash`);
    });
    it('the fallback saves the file and runs it with --yes and the git identity; the pipe case closes stdin first', () => {
      const fallback = lib.fallbackInstall(urls);
      expect(fallback).toContain('curl -fsSL -o "$HOME/install.sh" http://172.17.0.1:8765/install.sh && ');
      expect(fallback).toContain("CCRC_SETUP_GIT_NAME='E2E Runner' CCRC_SETUP_GIT_EMAIL=e2e@example.invalid bash \"$HOME/install.sh\" --yes");
      const pipe = lib.pipeInstall(urls);
      expect(pipe.startsWith('exec 0<&-; curl -fsSL http://172.17.0.1:8765/install.sh | ')).toBe(true);
      expect(pipe).toContain("CCRC_SETUP_GIT_NAME='E2E Runner' CCRC_SETUP_GIT_EMAIL=e2e@example.invalid bash -s -- --yes");
    });
    it('a probe puts the installed tools on PATH first', () => {
      expect(lib.probeScript('git config --global user.email')).toBe('export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; git config --global user.email');
    });
  });

  // Fix round 1 (G2): the bootstrap's exit is its final doctor's, run before the finish while Claude is not signed in.
  describe('bootstrapVerdict', () => {
    it('the one command must exit 0', () => {
      expect(lib.bootstrapVerdict('one-command', 0)).toEqual({ ok: true, failure: null, notice: null });
      expect(lib.bootstrapVerdict('one-command', 1)).toEqual({ ok: false, failure: 'the one command exited 1', notice: null });
    });
    it.each(['fallback', 'pipe'])('in the %s case a non-zero exit is a notice, not a failure', (c) => {
      expect(lib.bootstrapVerdict(c, 0)).toEqual({ ok: true, failure: null, notice: null });
      expect(lib.bootstrapVerdict(c, 1)).toEqual({ ok: true, failure: null, notice: 'bootstrap exited 1 (its final doctor, run before the finish)' });
      expect(lib.bootstrapVerdict(c, 3).notice).toBe('bootstrap exited 3 (its final doctor, run before the finish)');
    });
    it.each(['fallback', 'pipe'])('in the %s case a failed connection (ssh 255, no exit at all) is still a failure', (c) => {
      expect(lib.bootstrapVerdict(c, 255)).toMatchObject({ ok: false, notice: null });
      expect(lib.bootstrapVerdict(c, 255).failure).toContain('255');
      expect(lib.bootstrapVerdict(c, -1)).toMatchObject({ ok: false });
    });
  });

  // Fix round 1 (G3): a session that came up after the finish's own 30 s wait has no id in setup.json.
  describe('deriveSessionId and the account probe', () => {
    const none = JSON.stringify({ version: 1, project: { name: 'first-project', at: 1 }, session: null });
    it('the recorded id wins', () => {
      expect(lib.deriveSessionId('{"session":{"id":"acct-a-first-project"},"project":{"name":"first-project"}}', 'acct-b\n')).toEqual({ ok: true, id: 'acct-a-first-project', source: 'setup.json' });
    });
    it('without one it is <account>-<project>, from the roster\'s first account and setup.json\'s project', () => {
      expect(lib.deriveSessionId(none, 'acct-b\n')).toEqual({ ok: true, id: 'acct-b-first-project', source: 'derived' });
      expect(lib.deriveSessionId(none, '\nacct-b\nsecond\n')).toMatchObject({ ok: false });
    });
    it.each([
      ['no project', '{"version":1,"project":null,"session":null}', 'acct-b'],
      ['an unreadable setup.json', 'not json', 'acct-b'],
      ['no account', none, ''],
      ['an account with odd characters', none, 'acct b; rm'],
      ['a project with odd characters', '{"project":{"name":"a b"},"session":null}', 'acct-b'],
    ])('names the reason when there is %s', (_n, setup, account) => {
      const d = lib.deriveSessionId(setup, account);
      expect(d.ok).toBe(false);
      expect(typeof d.reason).toBe('string');
      expect(d.reason).not.toBe('');
    });
    it('the account probe reads the first home-able account of the roster projection, as the finish does', () => {
      expect(lib.ACCOUNT_PROBE).toContain('$HOME/.ccrc/accounts.sh');
      expect(lib.ACCOUNT_PROBE).toContain('CCRC_HOME_ABLE[0]');
    });
  });

  // Fix round 1 (m1): the venv build's marker, its log and the state a bound that passed reports.
  describe('the venv marker', () => {
    const unit = 'unit=run-r1234.service\nlog=/home/e2e-user/.ccrc/graphify-venv.log\nenv=/home/e2e-user/.ccrc/x.env\n';
    it('parseMarker reads unit, pid and log', () => {
      expect(lib.parseMarker(unit)).toEqual({ unit: 'run-r1234.service', pid: null, log: '/home/e2e-user/.ccrc/graphify-venv.log' });
      expect(lib.parseMarker('pid=4242\nlog=/Users/e2e-user/.ccrc/graphify-venv.log\n')).toMatchObject({ unit: null, pid: 4242 });
      expect(lib.parseMarker('')).toEqual({ unit: null, pid: null, log: null });
    });
    it('the alive probe asks systemd for a unit and kill -0 for a pid, and refuses to splice an odd value', () => {
      expect(lib.venvAliveProbe(unit)).toContain("systemctl --user is-active 'run-r1234.service'");
      expect(lib.venvAliveProbe('pid=4242\n')).toBe('kill -0 4242');
      expect(lib.venvAliveProbe('log=/x\n')).toBeNull();
      expect(lib.venvAliveProbe("unit=a'; rm -rf x\n")).toBeNull();
    });
    it('the log word is the marker\'s log= path, else the default path', () => {
      expect(lib.venvLogWord(unit)).toBe("'/home/e2e-user/.ccrc/graphify-venv.log'");
      expect(lib.venvLogWord('pid=1\n')).toBe('"$HOME/.ccrc/graphify-venv.log"');
      expect(lib.venvLogWord("log=/x'; echo\n")).toBe('"$HOME/.ccrc/graphify-venv.log"');
      expect(lib.venvLogWord(null)).toBe('"$HOME/.ccrc/graphify-venv.log"');
    });
    const BASE = "the code map's venv build did not finish within 15 minutes";
    it('the bound failure names a dead job, a slow one, and a missing venv', () => {
      expect(lib.venvBoundFailure({ marker: unit, alive: false })).toBe(`${BASE}; its job is dead: the marker stands, naming unit run-r1234.service, and that job is gone`);
      expect(lib.venvBoundFailure({ marker: 'pid=4242\n', alive: false })).toContain('naming pid 4242');
      expect(lib.venvBoundFailure({ marker: 'log=/x\n', alive: false })).toContain('naming neither a unit nor a pid');
      expect(lib.venvBoundFailure({ marker: unit, alive: true })).toBe(`${BASE}; its job is still running (slow, not dead)`);
      expect(lib.venvBoundFailure({ marker: null, alive: null })).toBe(`${BASE}; no marker stands, so the venv itself is missing`);
    });

    // Final fix wave (m-B): a build whose job is gone never writes the venv, so the wait stops at once and names it.
    it('the wait stops after two "gone" readings in a row, fails by name, and never at one', () => {
      const gone = { ready: false, marker: unit, alive: false };
      const first = lib.venvWaitStep(0, gone);
      expect(first).toEqual({ done: false, failure: null, dead: 1 });
      const second = lib.venvWaitStep(first.dead, gone);
      expect(second.done).toBe(true);
      expect(second.failure).toBe("the code map's venv build died before it finished (the wait stopped at once, not at the 15 minute bound): the marker stands, naming unit run-r1234.service, and that job is gone");
      expect(lib.venvWaitStep(0, { ready: false, marker: 'pid=4242\n', alive: false }).dead).toBe(1);
      expect(lib.venvWaitStep(1, { ready: false, marker: 'pid=4242\n', alive: false }).failure).toContain('naming pid 4242');
    });

    it('the wait keeps going while the job is alive, unread, or has no marker, and starts the count again after such a reading', () => {
      expect(lib.venvWaitStep(1, { ready: false, marker: unit, alive: true })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: unit, alive: null })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: null, alive: false })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: '  \n', alive: false })).toEqual({ done: false, failure: null, dead: 0 });
    });

    // Final fix re-review (minor): only the test's own answers are a reading; a failed ssh (255) or a timed-out probe (-1)
    // is unread, so two connection failures never read as "the build died".
    it('the alive reading is the test\'s own exit only: 0 alive, 1 gone, anything else (ssh 255, timeout -1) unread', () => {
      expect(lib.venvAliveReading(0)).toBe(true);
      expect(lib.venvAliveReading(1)).toBe(false);
      expect(lib.venvAliveReading(255)).toBeNull();
      expect(lib.venvAliveReading(-1)).toBeNull();
      expect(lib.venvAliveReading(127)).toBeNull();
      expect(lib.venvAliveReading(null)).toBeNull();
      expect(text('drive.mjs')).toContain('alive = lib.venvAliveReading((await probe(ctx, test)).code)');
      expect(text('drive.mjs')).toContain('alive = test === null ? false : lib.venvAliveReading((await probe(ctx, test)).code)');
      expect(lib.venvBoundFailure({ marker: unit, alive: null })).toBe(`${BASE}; whether its job is alive could not be read (the probe got no answer from the job's own test)`);
    });

    it('the venv standing ends the wait with no failure, whatever else was read', () => {
      expect(lib.venvWaitStep(1, { ready: true, marker: unit, alive: false })).toEqual({ done: true, failure: null, dead: 0 });
    });

    it('drive.mjs feeds every poll of the venv wait through lib.venvWaitStep and keeps the build\'s log when it stops early', () => {
      const source = text('drive.mjs');
      const at = source.indexOf('async function assertVenv');
      expect(at).toBeGreaterThan(-1);
      const body = source.slice(at, source.indexOf('async function assertDoctor'));
      expect(body).toContain('lib.venvWaitStep(');
      expect(body).toContain('keepVenvLog(');
    });
  });

  // Fix round 1 (m3, G1): the byte counter and the times record's outcome, before the assertions run.
  describe('bytesDelta and timesOutcome', () => {
    it('bytesDelta needs both readings, in order', () => {
      expect(lib.bytesDelta(100, 350)).toEqual({ ok: true, bytes: 250 });
      expect(lib.bytesDelta(null, 350)).toMatchObject({ ok: false });
      expect(lib.bytesDelta(100, null)).toMatchObject({ ok: false });
      expect(lib.bytesDelta(500, 100)).toMatchObject({ ok: false });
    });
    const base = { platform: 'debian-12', shaped: true, t0Ms: 0, tFirstMs: 100000, before: 10, after: 5010 };
    it('measured and within the gate: the record, no failure', () => {
      expect(lib.timesOutcome(base)).toEqual({ record: { platform: 'debian-12', seconds: 100, shaped: true, bytes: 5000 }, failures: [], notes: ['times: {"platform":"debian-12","seconds":100,"shaped":true,"bytes":5000}'] });
    });
    it('over the 300 s gate: the record is still returned (to be written first), with the gate failure beside it', () => {
      const o = lib.timesOutcome({ ...base, tFirstMs: 400000 });
      expect(o.record).toMatchObject({ seconds: 400 });
      expect(o.failures).toHaveLength(1);
      expect(o.failures[0]).toContain('300');
    });
    it('an unmeasured counter: no record, one failure naming it, and the run goes on', () => {
      const o = lib.timesOutcome({ ...base, before: null });
      expect(o.record).toBeNull();
      expect(o.failures).toHaveLength(1);
      expect(o.failures[0]).toContain('bytes unmeasured');
      expect(o.failures[0]).toContain('no times file');
    });
    it('no first question: no record, one failure', () => {
      const o = lib.timesOutcome({ ...base, tFirstMs: null });
      expect(o.record).toBeNull();
      expect(o.failures).toEqual(['the finish never asked a question, so there is no time to record']);
    });
  });

  // Fix round 1 (m5): an argument error still ends with the usual FAIL line.
  describe('argTag', () => {
    it('reads the platform and the case from a broken argument list, or ?', () => {
      expect(lib.argTag(['--platform', 'debian-12', '--case', 'pipe', '--bogus'])).toBe('debian-12 pipe');
      expect(lib.argTag(['--case', 'pipe'])).toBe('? pipe');
      expect(lib.argTag([])).toBe('? ?');
      expect(lib.argTag(['--platform'])).toBe('? ?');
    });
  });

  describe('drive.mjs', () => {
    it('is valid JavaScript (node --check)', () => {
      const check = spawnSync('node', ['--check', path.join(E2E, 'drive.mjs')], { encoding: 'utf8' });
      expect(check.status, check.stderr).toBe(0);
    });
    it('writes its transcript through redact, and carries no password into any line it prints', () => {
      const source = text('drive.mjs');
      expect(source).toContain('lib.redact(data, ctx.password)');
      const printed = source.split('\n').filter((l) => /\b(say|console\.(log|error))\(/.test(l));
      expect(printed.filter((l) => /password/i.test(l))).toEqual([]);
    });
    it('fix round 1: the times file is written before the assertions run, from lib.timesOutcome, and a dead interactive run is killed hard', () => {
      const source = text('drive.mjs');
      const write = source.indexOf('install-times-${ctx.args.platform}.json');
      expect(write).toBeGreaterThan(-1);
      expect(source).toContain('lib.timesOutcome(');
      // the record is written inside installOneCommand, which runs before the assertions of runCase
      expect(source.indexOf('async function installOneCommand')).toBeLessThan(write);
      expect(write).toBeLessThan(source.indexOf("check(failures, 'a:"));
      // a child that ignores the first kill is killed hard about 10 s later
      expect(source).toMatch(/proc\.kill\(\);\s*setTimeout\(\(\) => \{[\s\S]{0,300}'SIGKILL'[\s\S]{0,200}\}, 10 \* 1000\)/);
      // the bootstrap's exit is judged by lib.bootstrapVerdict; a failed byte counter is a failure, not a throw
      expect(source).toContain('lib.bootstrapVerdict(');
      expect(source).toContain('lib.deriveSessionId(');
      expect(source).toContain('lib.venvBoundFailure(');
      expect(source).toContain('lib.argTag(');
    });

    it('the package pins node-pty 1.1.0 exactly, and nothing else', () => {
      const pkg = JSON.parse(text('package.json'));
      expect(pkg).toEqual({ name: 'ccrc-install-e2e', private: true, type: 'module', license: 'AGPL-3.0-only', dependencies: { 'node-pty': '1.1.0' } });
      const lock = JSON.parse(text('package-lock.json'));
      expect(lock.packages['node_modules/node-pty'].version).toBe('1.1.0');
    });
  });
});
