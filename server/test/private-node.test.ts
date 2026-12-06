// Effortless install wave 5: the private Node. ccd/lib/private-node.sh is the ONE definition of the resolver, the
// pin reader, the target rule and the verified fetch; ccd/ccrc-node is the one shim a unit's ExecStart names.
// FIXTURE HOMEs and a fixture dist only: nothing here reaches the network or the real $HOME.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { bash32Violations } from './bash32Helpers.js';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const REAL_LIB = path.join(REPO, 'ccd', 'lib', 'private-node.sh');
const LIB = REAL_LIB;
const SHIM = path.join(REPO, 'ccd', 'ccrc-node');
const VER = '22.99.1';
const PLAT = ({ linux: 'linux', darwin: 'darwin' } as Record<string, string>)[process.platform] + '-'
  + ({ x64: 'x64', arm64: 'arm64' } as Record<string, string>)[process.arch];

interface R { status: number | null; stdout: string; stderr: string }
function run(script: string, env: Record<string, string> = {}, opts: { bash?: string[]; lib?: string; cwd?: string } = {}): R {
  const r = spawnSyncGroup('bash', [...(opts.bash ?? []), '-c', `source "${opts.lib ?? LIB}"; ${script}`], {
    encoding: 'utf8', timeout: 60000, cwd: opts.cwd,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', ...env },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** A fixture dist holding node-v<ver>-<plat>.tar.gz whose bin/node echoes a marker, and a pin naming its digest. */
function fixture(digestOverride?: string): { dist: string; root: string; pin: string; env: Record<string, string> } {
  const tmp = mkTmp('ccrc-pn-');
  const dist = path.join(tmp, 'dist');
  const stage = path.join(tmp, 'stage');
  const inner = `node-v${VER}-${PLAT}`;
  mkdirSync(path.join(stage, inner, 'bin'), { recursive: true });
  mkdirSync(path.join(dist, `v${VER}`), { recursive: true });
  writeFileSync(path.join(stage, inner, 'bin', 'node'), `#!/bin/sh\necho "fake-node ${VER} $@"\n`);
  chmodSync(path.join(stage, inner, 'bin', 'node'), 0o755);
  const tgz = path.join(dist, `v${VER}`, `${inner}.tar.gz`);
  const t = spawnSync('tar', ['-czf', tgz, '-C', stage, inner], { encoding: 'utf8' });
  expect(t.status).toBe(0);
  const digest = digestOverride ?? createHash('sha256').update(readFileSync(tgz)).digest('hex');
  const pin = path.join(tmp, 'node-pin.conf');
  writeFileSync(pin, `# fixture\nCCRC_NODE_VERSION=${VER}\nCCRC_NODE_SHA256_${PLAT.replace('-', '_')}=${digest}\n`);
  const root = path.join(tmp, 'root');
  return { dist, root, pin, env: { CCRC_NODE_DIST_URL: `file://${dist}`, HOME: tmp } };
}

const leftovers = (root: string): string[] => (existsSync(root) ? readdirSync(root) : []);

describe('_pn_fetch', () => {
  it('verifies and places the private node', () => {
    const f = fixture();
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    const n = spawnSync(path.join(f.root, VER, 'bin', 'node'), ['x'], { encoding: 'utf8' });
    expect(n.stdout.trim()).toBe(`fake-node ${VER} x`);
    expect(leftovers(f.root).filter((e) => e.includes('.partial.'))).toEqual([]);
  });

  it('refuses a digest mismatch by name and places nothing', () => {
    const wrong = 'a'.repeat(64);
    const f = fixture(wrong);
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`node-v${VER}-${PLAT}.tar.gz`);
    expect(r.stderr).toContain(wrong);
    expect(r.stderr).toMatch(/sha256 [0-9a-f]{64}/);
    expect(r.stderr).toMatch(/^private node: /);
    expect(leftovers(f.root)).toEqual([]);
  });

  it('replaces a stale partial left by a killed download', () => {
    const f = fixture();
    const stale = path.join(f.root, `${VER}.partial.12345`);
    mkdirSync(stale, { recursive: true });
    writeFileSync(path.join(stale, 'node.tar.gz'), 'garbage');
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(path.join(f.root, VER, 'bin', 'node'))).toBe(true);
  });

  it('is idempotent: a placed node needs no download', () => {
    const f = fixture();
    expect(run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env).status).toBe(0);
    const env = { ...f.env, CCRC_NODE_DIST_URL: `file://${f.dist}-gone` };
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, env);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
  });

  it('refuses by name when <root>/<ver> stands without a runnable node, and leaves it as it was', () => {
    const f = fixture();
    mkdirSync(path.join(f.root, VER, 'lib'), { recursive: true });
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^private node: refused: .* exists but holds no runnable bin\/node/);
    expect(readdirSync(path.join(f.root, VER))).toEqual(['lib']);
    expect(leftovers(f.root).filter((e) => e.includes('.partial.'))).toEqual([]);
  });

  it('refuses by name when the download fails, and places nothing', () => {
    const f = fixture();
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, { ...f.env, CCRC_NODE_DIST_URL: `file://${f.dist}-gone` });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^private node: /);
    expect(existsSync(path.join(f.root, VER))).toBe(false);
    expect(leftovers(f.root).filter((e) => e.includes('.partial.'))).toEqual([]);
  });
});

describe('_pn_target', () => {
  const tmp = mkTmp('ccrc-pn-target-');
  const pin = path.join(tmp, 'pin.conf');
  writeFileSync(pin, 'CCRC_NODE_VERSION=22.23.5\n');
  const table: Array<[string, string, string, string]> = [
    ['empty current gives the pin', '', '22.16.0', '22.23.5'],
    ['same major at or above the floor stays', '22.20.1', '22.16.0', '22.20.1'],
    ['another major moves to the pin', '20.18.0', '20.0.0', '22.23.5'],
    ['below the floor moves to the pin', '22.10.0', '22.16.0', '22.23.5'],
    ['exactly the floor stays', '22.16.0', '22.16.0', '22.16.0'],
    ['malformed current is treated as empty', 'v22.x', '22.16.0', '22.23.5'],
  ];
  for (const [name, cur, floor, want] of table) {
    it(name, () => {
      const r = run(`_pn_target "${cur}" "${pin}" "${floor}"`);
      expect(r.status).toBe(0);
      expect(r.stdout.trim()).toBe(want);
    });
  }
  it('refuses an unreadable pin', () => {
    const r = run(`_pn_target "22.20.1" "${tmp}/nope.conf" "22.16.0"`);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
  });
  it('refuses a malformed floor', () => {
    const r = run(`_pn_target "22.20.1" "${pin}" ">=22"`);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
  });
});

describe('_pn_platform and _pn_node_plat', () => {
  function withUname(s: string, m: string): R {
    const dir = mkTmp('ccrc-pn-uname-');
    writeFileSync(path.join(dir, 'uname'), `#!/bin/sh\ncase "$1" in -s) echo ${s};; -m) echo ${m};; esac\n`);
    chmodSync(path.join(dir, 'uname'), 0o755);
    return run('_pn_platform', { PATH: `${dir}:${process.env.PATH}` });
  }
  const pairs: Array<[string, string, string]> = [
    ['Linux', 'x86_64', 'linux-amd64'], ['Linux', 'aarch64', 'linux-arm64'], ['Linux', 'arm64', 'linux-arm64'],
    ['Darwin', 'arm64', 'darwin-arm64'], ['Darwin', 'x86_64', 'darwin-amd64'],
  ];
  for (const [s, m, want] of pairs) {
    it(`${s} ${m} is ${want}`, () => {
      const r = withUname(s, m);
      expect(r.status).toBe(0);
      expect(r.stdout.trim()).toBe(want);
    });
  }
  it('an unknown pair prints nothing and fails', () => {
    const r = withUname('Plan9', 'mips');
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
  });
  it('maps the go names to node names', () => {
    for (const [go, node] of [['linux-amd64', 'linux-x64'], ['linux-arm64', 'linux-arm64'],
      ['darwin-arm64', 'darwin-arm64'], ['darwin-amd64', 'darwin-x64']]) {
      expect(run(`_pn_node_plat ${go}`).stdout.trim()).toBe(node);
    }
    const r = run('_pn_node_plat freebsd-amd64');
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
  });
});

describe('_pn_pin', () => {
  it('reads one line, refuses two or none, and never sources the file', () => {
    const tmp = mkTmp('ccrc-pn-pin-');
    const marker = path.join(tmp, 'marker');
    const pin = path.join(tmp, 'pin.conf');
    writeFileSync(pin, `CCRC_NODE_VERSION=22.1.2\nDUP=1\nDUP=2\nEVIL=$(touch ${marker})\n`);
    expect(run(`_pn_pin "${pin}" CCRC_NODE_VERSION`).stdout.trim()).toBe('22.1.2');
    const dup = run(`_pn_pin "${pin}" DUP`);
    expect(dup.status).toBe(1);
    expect(dup.stdout).toBe('');
    const missing = run(`_pn_pin "${pin}" NOPE`);
    expect(missing.status).toBe(1);
    expect(missing.stdout).toBe('');
    const evil = run(`_pn_pin "${pin}" EVIL`);
    expect(evil.stdout.trim()).toBe(`$(touch ${marker})`);
    expect(existsSync(marker)).toBe(false);
    expect(run(`_pn_pin "${tmp}/absent" X`).status).toBe(1);
  });
});

describe('_pn_resolve', () => {
  const show = '_pn_resolve; printf "%s|%s" "$CCRC_NODE" "$CCRC_NODE_PATH_PREFIX"';
  function home(node?: string, present?: string): string {
    const h = mkTmp('ccrc-pn-home-');
    if (node !== undefined) { mkdirSync(path.join(h, 'ccrc'), { recursive: true }); writeFileSync(path.join(h, 'ccrc', '.node'), node); }
    if (present) {
      mkdirSync(path.join(h, '.ccrc', 'node', present, 'bin'), { recursive: true });
      writeFileSync(path.join(h, '.ccrc', 'node', present, 'bin', 'node'), '#!/bin/sh\n');
      chmodSync(path.join(h, '.ccrc', 'node', present, 'bin', 'node'), 0o755);
    }
    return h;
  }
  it('a preset non-empty CCRC_NODE wins, its prefix kept as given', () => {
    const h = home(`${VER}\n`, VER);
    expect(run(show, { HOME: h, CCRC_NODE: '/x/node', CCRC_NODE_PATH_PREFIX: '/x:' }).stdout).toBe('/x/node|/x:');
    expect(run(show, { HOME: h, CCRC_NODE: '/x/node' }).stdout).toBe('/x/node|');
  });
  it('a preset EMPTY CCRC_NODE resolves as if unset', () => {
    const h = home(`${VER}\n`, VER);
    const bin = path.join(h, '.ccrc', 'node', VER, 'bin');
    expect(run(show, { HOME: h, CCRC_NODE: '' }).stdout).toBe(`${bin}/node|${bin}:`);
  });
  it('a tree .node naming a private node on disk gives its path and prefix', () => {
    const h = home(`${VER}\n`, VER);
    const bin = path.join(h, '.ccrc', 'node', VER, 'bin');
    expect(run(show, { HOME: h }).stdout).toBe(`${bin}/node|${bin}:`);
  });
  it('no .node, a stale .node and an empty .node give plain node', () => {
    expect(run(show, { HOME: home() }).stdout).toBe('node|');
    expect(run(show, { HOME: home(`${VER}\n`) }).stdout).toBe('node|');
    expect(run(show, { HOME: home('') }).stdout).toBe('node|');
    expect(run(show, { HOME: home('garbage\n', VER) }).stdout).toBe('node|');
  });
  it('exports both names', () => {
    const h = home(`${VER}\n`, VER);
    const r = run('_pn_resolve; bash -c \'printf "%s|%s" "$CCRC_NODE" "$CCRC_NODE_PATH_PREFIX"\'', { HOME: h });
    const bin = path.join(h, '.ccrc', 'node', VER, 'bin');
    expect(r.stdout).toBe(`${bin}/node|${bin}:`);
  });
});

describe('ccrc-node shim', () => {
  function box(node?: string, present?: string): { home: string; env: Record<string, string> } {
    const h = mkTmp('ccrc-pn-shim-');
    if (node !== undefined) { mkdirSync(path.join(h, 'ccrc'), { recursive: true }); writeFileSync(path.join(h, 'ccrc', '.node'), node); }
    if (present) {
      mkdirSync(path.join(h, '.ccrc', 'node', present, 'bin'), { recursive: true });
      const p = path.join(h, '.ccrc', 'node', present, 'bin', 'node');
      writeFileSync(p, `#!/bin/sh\necho "private ${present} $@"\n`);
      chmodSync(p, 0o755);
    }
    const stubs = path.join(h, 'stubs');
    mkdirSync(stubs);
    writeFileSync(path.join(stubs, 'node'), '#!/bin/sh\necho "path-node $PATH"\n');
    chmodSync(path.join(stubs, 'node'), 0o755);
    return { home: h, env: { HOME: h, PATH: `${stubs}:/usr/bin:/bin` } };
  }
  const shim = (b: { env: Record<string, string> }): R => {
    const r = spawnSyncGroup(SHIM, ['--version'], { encoding: 'utf8', timeout: 30000, env: b.env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  it('runs the private node when .node names one on disk', () => {
    expect(shim(box(`${VER}\n`, VER)).stdout.trim()).toBe(`private ${VER} --version`);
  });
  it('runs env node with no .node', () => {
    const b = box();
    expect(shim(b).stdout.trim()).toBe(`path-node ${b.env.PATH}`);
  });
  it('runs the PATH node for a stale .node, PATH unchanged', () => {
    const b = box(`${VER}\n`);
    expect(shim(b).stdout.trim()).toBe(`path-node ${b.env.PATH}`);
  });
  it('is executable POSIX sh', () => {
    expect(readFileSync(SHIM, 'utf8').startsWith('#!/bin/sh\n')).toBe(true);
    expect(bash32Violations(readFileSync(SHIM, 'utf8'))).toEqual([]);
  });
});

describe('bash 3.2 subset', () => {
  it('has no bash 4 constructs', () => {
    expect(bash32Violations(readFileSync(LIB, 'utf8'))).toEqual([]);
  });
  it('sources and runs under bash --posix with BASH_COMPAT=3.2', () => {
    const tmp = mkTmp('ccrc-pn-posix-');
    const pin = path.join(tmp, 'pin.conf');
    writeFileSync(pin, 'CCRC_NODE_VERSION=22.23.5\n');
    const r = run(`_pn_target 22.1.0 "${pin}" 22.16.0; _pn_resolve; printf "%s" "$CCRC_NODE"`,
      { BASH_COMPAT: '3.2', HOME: tmp }, { bash: ['--posix'] });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('22.23.5\nnode');
  });
  it('has no top-level side effects and is safe under set -u', () => {
    const r = run('set -u; _pn_resolve; echo ok', { HOME: mkTmp('ccrc-pn-u-') });
    expect(r.stdout).toContain('ok');
    expect(r.stderr).toBe('');
  });
});

describe('no pane inherits the resolved Node (the tmux server starts with neither name)', () => {
  // A pane's ccd resolves afresh, so the value `_pn_resolve` exported into this process must not ride the server's
  // environment into every pane. The stand-ins record the environment the server would have been started with.
  const startedWith = (h: CcdHarness, viaScope: boolean): string => {
    h.sh(`export CCRC_NODE=/stale/node CCRC_NODE_PATH_PREFIX=/stale/bin
      tmux() { case "\${1:-}" in list-sessions) [[ -e "$HOME/server-up" ]] ;; new-session) env > "$HOME/server.env"; : > "$HOME/server-up" ;; esac; }
      ${viaScope ? 'systemd-run() { printf "%s\\n" "$*" >> "$HOME/scope-calls"; while [[ "${1:-}" == --* ]]; do shift; done; "$@"; }' : 'true'}
      _tmux_new_session -d -s demo true`);
    return readFileSync(path.join(h.home, 'server.env'), 'utf8');
  };
  it('a server created bare is started with neither CCRC_NODE nor CCRC_NODE_PATH_PREFIX', () => {
    const h = makeCcdHarness('ccrc-pn-tmux-');
    try {
      const env = startedWith(h, false);
      expect(env).not.toMatch(/^CCRC_NODE=/m);
      expect(env).not.toMatch(/^CCRC_NODE_PATH_PREFIX=/m);
    } finally { h.cleanup(); }
  });
  it('a server created inside its systemd scope is started with neither', () => {
    const h = makeCcdHarness('ccrc-pn-tmux-scope-');
    try {
      const env = startedWith(h, true);
      expect(existsSync(path.join(h.home, 'scope-calls')), 'the scope stand-in ran').toBe(true);
      expect(env).not.toMatch(/^CCRC_NODE=/m);
      expect(env).not.toMatch(/^CCRC_NODE_PATH_PREFIX=/m);
    } finally { h.cleanup(); }
  });
});

// The session hook reaches Node through the shim (wave 5, review carry M7): its definitions are cut from the hook's own
// text and run in a fixture HOME whose PATH holds no node and no shasum, so only the shim can answer.
describe('the session hook runs Node through the shim', () => {
  const hook = readFileSync(path.join(REPO, 'ccd', 'session-hook.sh'), 'utf8');
  const cut = (re: RegExp, what: string): string => {
    const m = re.exec(hook);
    expect(m, what).not.toBeNull();
    return m![0];
  };
  const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
  const DIGEST = 'b'.repeat(64);

  /** A fixture HOME with the real shim placed, and, when `privateNode`, a private Node the tree's .node names. */
  function home(opts: { shim: boolean; privateNode: boolean }): { home: string; log: string; empty: string } {
    const tmp = mkTmp('ccrc-pn-hook-');
    const empty = path.join(tmp, 'emptybin');
    mkdirSync(empty, { recursive: true });
    const log = path.join(tmp, 'node.log');
    if (opts.shim) {
      mkdirSync(path.join(tmp, '.local', 'libexec', 'ccrc'), { recursive: true });
      writeFileSync(path.join(tmp, '.local', 'libexec', 'ccrc', 'ccrc-node'), readFileSync(SHIM));
      chmodSync(path.join(tmp, '.local', 'libexec', 'ccrc', 'ccrc-node'), 0o755);
    }
    if (opts.privateNode) {
      mkdirSync(path.join(tmp, '.ccrc', 'node', VER, 'bin'), { recursive: true });
      writeFileSync(path.join(tmp, '.ccrc', 'node', VER, 'bin', 'node'),
        `#!/bin/sh\necho "$@" >> "${log}"\nprintf '%s  -\\n' ${DIGEST}\n`);
      chmodSync(path.join(tmp, '.ccrc', 'node', VER, 'bin', 'node'), 0o755);
      mkdirSync(path.join(tmp, 'ccrc'), { recursive: true });
      writeFileSync(path.join(tmp, 'ccrc', '.node'), `${VER}\n`);
    }
    return { home: tmp, log, empty };
  }

  function hookRun(h: { home: string; empty: string }, script: string): R {
    const defs = [
      cut(/^HOOK_NODE=[^\n]*\n[^\n]*\n_hook_node_present\(\) \{\n[\s\S]*?^\}\n/m, 'the HOOK_NODE block'),
      cut(/^_apr_sha256\(\) \{[^\n]*\n[\s\S]*?^\}\n/m, 'the digest fallback'),
    ].join('');
    const r = spawnSyncGroup(BASH, ['-c', `set -u\n${defs}\n${script}`], {
      encoding: 'utf8', timeout: 60000, env: { HOME: h.home, PATH: h.empty },
    });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  }

  it('with the shim and a private Node, the digest fallback runs the private Node, with no node on PATH', () => {
    const h = home({ shim: true, privateNode: true });
    const r = hookRun(h, 'echo "$HOOK_NODE"; _hook_node_present && echo present; printf x | _apr_sha256');
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe(`${h.home}/.local/libexec/ccrc/ccrc-node\npresent\n${DIGEST}`);
    expect(readFileSync(h.log, 'utf8')).toMatch(/^-e /);
  });

  it('with the shim and no Node anywhere, the probe answers absent and the fallback refuses (rc 1)', () => {
    const h = home({ shim: true, privateNode: false });
    const r = hookRun(h, '_hook_node_present; echo "probe=$?"; printf x | _apr_sha256; echo "sha=$?"');
    expect(r.stdout).toBe('probe=1\nsha=1\n');
  });

  it('a home without the shim runs node on PATH, as before', () => {
    const h = home({ shim: false, privateNode: false });
    writeFileSync(path.join(h.empty, 'node'), `#!/bin/sh\necho "$@" >> "${h.log}"\nprintf '%s\\n' ${DIGEST}\n`);
    chmodSync(path.join(h.empty, 'node'), 0o755);
    const r = hookRun(h, 'echo "$HOOK_NODE"; _hook_node_present && echo present; printf x | _apr_sha256');
    expect(r.stdout).toBe(`node\npresent\n${DIGEST}`);
    expect(existsSync(h.log)).toBe(true);
  });

  it('every Node call in the hook names HOOK_NODE: the compact card, both measures, the fallback and the gate', () => {
    expect(hook.match(/_hook_timeout "\$COMPACT_HELPER_TIMEOUT" "\$HOOK_NODE" "\$COMPACT_HELPER"/g)).toHaveLength(3);
    expect(hook).toContain('s=$("$HOOK_NODE" -e ');
    expect(hook).toContain('_hook_node_present || { apr_route=no-node; return 0; }');
  });
});
