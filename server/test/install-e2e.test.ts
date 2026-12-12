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
