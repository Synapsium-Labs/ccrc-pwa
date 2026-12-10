// Effortless install wave 5: the private Node. ccd/lib/private-node.sh is the ONE definition of the resolver, the
// pin reader, the target rule and the verified fetch; ccd/ccrc-node is the one shim a unit's ExecStart names.
// FIXTURE HOMEs and a fixture dist only: nothing here reaches the network or the real $HOME.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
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

/** The library hashes through the platform block's `_plat_sha256`, which both of its fetching callers (ccd/ccd and ccd/ccrc)
 *  define. A test that sources the library alone defines it as ccd/ccrc does, from ccd/ccrc's own text, so the fetch runs
 *  the real shim and not a copy of it. */
const PLAT_SHA256_FN = /^_plat_sha256\(\) \{[^\n]*\n[^\n]*\n\}\n/m.exec(readFileSync(path.join(REPO, 'ccd', 'ccrc'), 'utf8'))?.[0] ?? '';
const PLAT_PREFIX = `CCD_OS=${process.platform === 'darwin' ? 'darwin' : 'linux'}\n${PLAT_SHA256_FN}`;

interface R { status: number | null; stdout: string; stderr: string }
function run(script: string, env: Record<string, string> = {}, opts: { bash?: string[]; lib?: string; cwd?: string; noPlat?: boolean } = {}): R {
  const r = spawnSyncGroup('bash', [...(opts.bash ?? []), '-c', `${opts.noPlat ? '' : PLAT_PREFIX}source "${opts.lib ?? LIB}"; ${script}`], {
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

  /** A pid that is certainly not alive: a child that has exited and been reaped. */
  function deadPid(): number {
    const c = spawnSync('true');
    return c.pid;
  }

  // Item 10 (wave 6): two fetches of one Node at once. `curl` is slowed in each so their downloads overlap.
  it('two fetches at once both succeed and leave one Node and no partial (the second never deletes the first\'s download)', () => {
    const f = fixture();
    const slow = 'curl() { sleep 1; command curl "$@"; }';
    const r = run(
      `${slow}; ( _pn_fetch "${f.pin}" "${f.root}" >"${f.root}.o1" 2>"${f.root}.e1"; echo $? >"${f.root}.r1" ) & ` +
      `sleep 0.3; ( _pn_fetch "${f.pin}" "${f.root}" >"${f.root}.o2" 2>"${f.root}.e2"; echo $? >"${f.root}.r2" ) & wait`,
      f.env,
    );
    expect(r.status).toBe(0);
    for (const n of ['1', '2']) {
      expect(readFileSync(`${f.root}.e${n}`, 'utf8'), `fetch ${n} stderr`).toBe('');
      expect(readFileSync(`${f.root}.r${n}`, 'utf8').trim(), `fetch ${n} rc`).toBe('0');
      expect(readFileSync(`${f.root}.o${n}`, 'utf8').trim()).toBe(VER);
    }
    expect(readdirSync(f.root)).toEqual([VER]);
    expect(readdirSync(path.join(f.root, VER)).sort()).toEqual(['bin']);
  });

  it('leaves the partial of another LIVE pid alone, and still places the Node', () => {
    const f = fixture();
    const live = path.join(f.root, `${VER}.partial.${process.pid}`);
    mkdirSync(live, { recursive: true });
    writeFileSync(path.join(live, 'node.tar.gz'), 'in flight');
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(readFileSync(path.join(live, 'node.tar.gz'), 'utf8')).toBe('in flight');
    expect(existsSync(path.join(f.root, VER, 'bin', 'node'))).toBe(true);
  });

  it('when another fetch placed the Node first, removes its own partial, never moves INTO the placed directory, and succeeds', () => {
    const f = fixture();
    // The winner lands between this fetch's unpack and its placement: `tar` (the last step before it) places one.
    const winner = `tar() { command tar "$@"; local rc=$?; mkdir -p "${f.root}/${VER}/bin"; printf '#!/bin/sh\\necho winner\\n' > "${f.root}/${VER}/bin/node"; chmod 755 "${f.root}/${VER}/bin/node"; return $rc; }`;
    const r = run(`${winner}; _pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(readdirSync(f.root)).toEqual([VER]);
    expect(readdirSync(path.join(f.root, VER))).toEqual(['bin']);
    expect(spawnSync(path.join(f.root, VER, 'bin', 'node'), [], { encoding: 'utf8' }).stdout.trim()).toBe('winner');
  });

  // The two race guards, each pinned alone (the case above places the winner during `tar`, before both).
  const placeWinner = (f: { root: string }): string =>
    `mkdir -p "${f.root}/${VER}/bin"; printf '#!/bin/sh\\necho winner\\n' > "${f.root}/${VER}/bin/node"; chmod 755 "${f.root}/${VER}/bin/node"`;

  it('guard "already placed, so return": a winner placed just before it saves a run whose rename would fail', () => {
    const f = fixture();
    // `tar` places the winner and `mv` cannot place anything: only the guard before the rename can succeed here.
    const r = run(`tar() { command tar "$@"; local rc=$?; ${placeWinner(f)}; return $rc; }; mv() { return 1; }; _pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(readdirSync(f.root)).toEqual([VER]);
  });

  it('guard "take the nested copy out": a winner landing between the check and the rename leaves no nested copy in its directory', () => {
    const f = fixture();
    // The winner is placed at the moment of the rename, so the real `mv` nests this fetch's tree inside it.
    const r = run(`mv() { ${placeWinner(f)}; command mv "$@"; }; _pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(readdirSync(f.root)).toEqual([VER]);
    expect(readdirSync(path.join(f.root, VER))).toEqual(['bin']);
    expect(spawnSync(path.join(f.root, VER, 'bin', 'node'), [], { encoding: 'utf8' }).stdout.trim()).toBe('winner');
  });

  it('the re-test before the refusal: a winner placed into the directory that stood in the way is placed, not refused', () => {
    const f = fixture();
    mkdirSync(path.join(f.root, VER), { recursive: true });   // in the way at the first check: no runnable bin/node yet
    // The seam is the builtin `[` itself: a function of that name places the winner when the "something is there" test
    // asks for <root>/<ver>, so only the re-test after it can find the Node (it uses `[[` and `builtin [`, never itself).
    const seam = `[() { if [[ "$1" == -e && "$2" == "${f.root}/${VER}" ]]; then ${placeWinner(f)}; fi; builtin [ "$@"; }`;
    const r = run(`${seam}; _pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.stderr, 'a placed Node was refused as in the way').toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(VER);
    expect(spawnSync(path.join(f.root, VER, 'bin', 'node'), [], { encoding: 'utf8' }).stdout.trim()).toBe('winner');
  });

  it('replaces a stale partial left by a killed download', () => {
    const f = fixture();
    const stale = path.join(f.root, `${VER}.partial.${deadPid()}`);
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

  it('refuses by name when the tarball cannot be hashed, never with an empty digest, and places nothing', () => {
    const f = fixture();
    const r = run(`_pn_sha256() { return 1; }; _pn_fetch "${f.pin}" "${f.root}"`, f.env);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^private node: refused: .* could not be hashed/);
    expect(r.stderr).not.toMatch(/sha256 ,/);
    expect(existsSync(path.join(f.root, VER))).toBe(false);
    expect(leftovers(f.root).filter((e) => e.includes('.partial.'))).toEqual([]);
  });

  it('hashes through the platform shim only: a caller without `_plat_sha256` gets a refusal, never a tool of the library\'s own', () => {
    expect(PLAT_SHA256_FN, 'ccd/ccrc defines the shim the library hashes through').toMatch(/^_plat_sha256\(\) \{/);
    const f = fixture();
    const r = run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env, { noPlat: true });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^private node: refused: .* could not be hashed/);
    expect(existsSync(path.join(f.root, VER))).toBe(false);
    expect(leftovers(f.root).filter((e) => e.includes('.partial.'))).toEqual([]);
    // … and with the shim, the same fetch places the Node: the refusal above is the shim's absence, nothing else.
    expect(run(`_pn_fetch "${f.pin}" "${f.root}"`, f.env).status).toBe(0);
  });
});

describe('_pn_semver and _pn_vercmp need no outside tool (the resolver runs them on a box whose PATH may be broken)', () => {
  it('answer with an empty PATH', () => {
    const r = run([
      'PATH=/nonexistent',
      // A four-part version is written in a private range (10.x), which the topology guard reads as no public address.
      'for v in 22.1.3 0.0.0 22.1 10.1.3.4 a.b.c 22..1 .22.1 22.1. ""; do _pn_semver "$v" && echo "yes $v" || echo "no $v"; done',
      '_pn_vercmp 22.10.0 22.9.9; _pn_vercmp 1.2.3 1.2.3; _pn_vercmp 01.2.3 1.10.0; _pn_vercmp 22.1.3 22.1.4',
    ].join('\n'));
    expect(r.stderr).toBe('');
    expect(r.stdout.trim().split('\n')).toEqual([
      'yes 22.1.3', 'yes 0.0.0', 'no 22.1', 'no 10.1.3.4', 'no a.b.c', 'no 22..1', 'no .22.1', 'no 22.1.', 'no ',
      'gt', 'eq', 'lt', 'lt',
    ]);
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
  // Item 9 (wave 6): a pane that exported a private Node's path before an update must not keep running it once the tree
  // names another Node. A CCRC_NODE inside the store is kept only when it is the tree's Node now.
  it('an inherited CCRC_NODE into the store is kept when the tree names that version and it is on disk', () => {
    const h = home(`${VER}\n`, VER);
    const bin = path.join(h, '.ccrc', 'node', VER, 'bin');
    expect(run(show, { HOME: h, CCRC_NODE: `${bin}/node`, CCRC_NODE_PATH_PREFIX: `${bin}:` }).stdout).toBe(`${bin}/node|${bin}:`);
  });
  it('an inherited CCRC_NODE into the store for ANOTHER version than the tree names resolves afresh from the tree', () => {
    const h = home(`${VER}\n`, VER);
    const old = place(h, '22.1.0');
    const bin = path.join(h, '.ccrc', 'node', VER, 'bin');
    expect(run(show, { HOME: h, CCRC_NODE: old, CCRC_NODE_PATH_PREFIX: `${path.dirname(old)}:` }).stdout).toBe(`${bin}/node|${bin}:`);
  });
  it('an inherited CCRC_NODE into the store resolves afresh to plain node when the tree names no Node now', () => {
    const h = home(undefined);
    const old = place(h, '22.1.0');
    expect(run(show, { HOME: h, CCRC_NODE: old, CCRC_NODE_PATH_PREFIX: `${path.dirname(old)}:` }).stdout).toBe('node|');
  });
  it('an inherited CCRC_NODE into the store for the tree\'s version, but no longer on disk, resolves afresh', () => {
    const h = home(`${VER}\n`);
    const gone = path.join(h, '.ccrc', 'node', VER, 'bin', 'node');
    expect(run(show, { HOME: h, CCRC_NODE: gone, CCRC_NODE_PATH_PREFIX: `${path.dirname(gone)}:` }).stdout).toBe('node|');
  });
  it('an inherited CCRC_NODE outside the store is kept whatever the tree names', () => {
    const h = home(`${VER}\n`, VER);
    expect(run(show, { HOME: h, CCRC_NODE: '/opt/own/node', CCRC_NODE_PATH_PREFIX: '/opt/own:' }).stdout).toBe('/opt/own/node|/opt/own:');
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
  it('agrees with the resolver on a .node it rejects: a malformed version names no private Node, even one on disk under that name (review 5250, minor)', () => {
    // RED on febcf8f089: the shim's own shape test let a doubled dot and a two-part version through, so it ran the store's
    // node while `_pn_resolve` (and so every shell caller) ran the PATH node: two Nodes for one tree.
    for (const bad of ['22..5', '22.20']) {
      const b = box(`${bad}\n`, bad);
      expect(shim(b).stdout.trim(), bad).toBe(`path-node ${b.env.PATH}`);
      expect(run('_pn_resolve; printf "%s|%s" "$CCRC_NODE" "$CCRC_NODE_PATH_PREFIX"', { HOME: b.home }).stdout, bad).toBe('node|');
    }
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

// ---- The install-side helpers, prune, the verdict and the shim's probe mode. FIXTURE HOMEs only; file:// dist only.

/** Put a runnable private Node of <ver> into <home>'s store. */
function place(home: string, ver: string): string {
  const bin = path.join(home, '.ccrc', 'node', ver, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'node'), `#!/bin/sh\necho "placed ${ver}"\n`);
  chmodSync(path.join(bin, 'node'), 0o755);
  return path.join(bin, 'node');
}

/** A tree directory: an optional `.node`, an optional pin file body and an optional engines.node floor. */
function tree(dir: string, o: { node?: string; pin?: string; floor?: string }): string {
  mkdirSync(path.join(dir, 'deploy'), { recursive: true });
  mkdirSync(path.join(dir, 'server'), { recursive: true });
  if (o.node !== undefined) writeFileSync(path.join(dir, '.node'), o.node);
  if (o.pin !== undefined) writeFileSync(path.join(dir, 'deploy', 'node-pin.conf'), o.pin);
  if (o.floor !== undefined) writeFileSync(path.join(dir, 'server', 'package.json'), JSON.stringify({ engines: { node: o.floor } }));
  return dir;
}

describe('_pn_tree_node', () => {
  const read = (content: string | null): R => {
    const d = mkTmp('ccrc-pn-tn-');
    if (content !== null) writeFileSync(path.join(d, '.node'), content);
    return run(`_pn_tree_node "${d}"`);
  };
  it('answers a one-line X.Y.Z, with or without its newline', () => {
    for (const c of ['22.1.2\n', '22.1.2']) {
      const r = read(c);
      expect(r.status).toBe(0);
      expect(r.stdout).toBe('22.1.2\n');
    }
  });
  it('answers nothing and rc 1 for an absent file, a directory, and a malformed or empty one', () => {
    const cases: Array<string | null> = [null, '', '\n', 'abc\n', '1.2\n', 'v22.1.2\n', '10.1.2.3\n', '22.x.1\n'];   // a four-part one in a private range (topology guard)
    for (const c of cases) {
      const r = read(c);
      expect(r.status, JSON.stringify(c)).toBe(1);
      expect(r.stdout).toBe('');
    }
    const d = mkTmp('ccrc-pn-tn-dir-');
    mkdirSync(path.join(d, '.node'));
    expect(run(`_pn_tree_node "${d}"`).status).toBe(1);
  });
  it('reads the FIRST line only: a valid first line followed by more is still answered', () => {
    // Pinned as measured. The header says "one line X.Y.Z"; the reader takes line one and ignores the rest.
    const r = read('22.1.2\nextra\n');
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('22.1.2\n');
  });
  it('a malformed first line fails whatever follows', () => {
    expect(read('abc\n22.1.2\n').status).toBe(1);
  });
});

describe('_pn_floor', () => {
  const floorOf = (body: string | null): R => {
    const d = mkTmp('ccrc-pn-fl-');
    const f = path.join(d, 'package.json');
    if (body !== null) writeFileSync(f, body);
    return run(`_pn_floor "${f}"`);
  };
  it('strips >= and answers plain X.Y.Z', () => {
    const r = floorOf(JSON.stringify({ engines: { node: '>=22.16.0' } }));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('22.16.0\n');
  });
  it('answers nothing and rc 1 for no engines, no node key, another shape, bad JSON and an absent file', () => {
    const bodies: Array<string | null> = [
      JSON.stringify({ name: 'x' }), JSON.stringify({ engines: {} }),
      JSON.stringify({ engines: { node: '>=22' } }), JSON.stringify({ engines: { node: '^22.16.0' } }),
      '{ not json', null,
    ];
    for (const b of bodies) {
      const r = floorOf(b);
      expect(r.status, String(b)).toBe(1);
      expect(r.stdout).toBe('');
    }
  });
});

describe('_pn_write_node', () => {
  it('writes exactly <ver>\\n at mode 0644 under a restrictive umask and leaves no temporary file', () => {
    const d = mkTmp('ccrc-pn-wn-');
    const r = run(`umask 077; _pn_write_node "${d}" 22.5.6`);
    expect(r.status).toBe(0);
    expect(readFileSync(path.join(d, '.node'), 'utf8')).toBe('22.5.6\n');
    expect(statSync(path.join(d, '.node')).mode & 0o777).toBe(0o644);
    expect(readdirSync(d)).toEqual(['.node']);
  });
  it('replaces an existing file', () => {
    const d = mkTmp('ccrc-pn-wn-over-');
    writeFileSync(path.join(d, '.node'), '20.0.0\n');
    expect(run(`_pn_write_node "${d}" 22.5.6`).status).toBe(0);
    expect(readFileSync(path.join(d, '.node'), 'utf8')).toBe('22.5.6\n');
    expect(readdirSync(d)).toEqual(['.node']);
  });
  it('refuses (rc 1, nothing left behind) when .node is a directory', () => {
    const d = mkTmp('ccrc-pn-wn-dir-');
    mkdirSync(path.join(d, '.node'));
    const r = run(`_pn_write_node "${d}" 22.5.6`);
    expect(r.status).toBe(1);
    expect(lstatSync(path.join(d, '.node')).isDirectory()).toBe(true);
    expect(readdirSync(path.join(d, '.node'))).toEqual([]);
    expect(readdirSync(d).filter((e) => e.startsWith('.ccrc-node.tmp.'))).toEqual([]);
  });
  it('refuses a symlink at .node, a malformed version and a missing tree', () => {
    const d = mkTmp('ccrc-pn-wn-sym-');
    const target = path.join(d, 'elsewhere');
    writeFileSync(target, 'keep\n');
    symlinkSync(target, path.join(d, '.node'));
    expect(run(`_pn_write_node "${d}" 22.5.6`).status).toBe(1);
    expect(readFileSync(target, 'utf8')).toBe('keep\n');
    expect(run(`_pn_write_node "${d}" v22`).status).toBe(1);
    expect(run(`_pn_write_node "${d}/nope" 22.5.6`).status).toBe(1);
  });
});

describe('_pn_preflight', () => {
  function setup(): { f: ReturnType<typeof fixture>; dest: string; store: string } {
    const f = fixture();
    const dest = tree(path.join(f.env.HOME, 'tree'), { pin: readFileSync(f.pin, 'utf8') });
    return { f, dest, store: path.join(f.env.HOME, '.ccrc', 'node') };
  }
  const show = '; rc=$?; printf "%s|%s|%s|rc=%s" "${CCRC_NODE:-}" "${CCRC_NODE_PATH_PREFIX:-}" "$PN_WHY" "$rc"';
  it('with INST_PRIVATE_NODE=yes and a CCRC_NODE that does not run, fetches the tree pin and points at it', () => {
    const s = setup();
    const r = run(`_pn_preflight "${s.dest}"${show}`, { ...s.f.env, INST_PRIVATE_NODE: 'yes', CCRC_NODE: '/nonexistent/node' });
    const bin = path.join(s.store, VER, 'bin');
    expect(r.stdout).toBe(`${bin}/node|${bin}:||rc=0`);
    expect(existsSync(`${bin}/node`)).toBe(true);
  });
  it('does nothing when INST_PRIVATE_NODE is no or unset', () => {
    for (const env of [{ INST_PRIVATE_NODE: 'no' }, {}] as Record<string, string>[]) {
      const s = setup();
      const r = run(`_pn_preflight "${s.dest}"${show}`, { ...s.f.env, ...env, CCRC_NODE: '/nonexistent/node' });
      expect(r.stdout).toBe('/nonexistent/node|||rc=0');
      expect(existsSync(s.store)).toBe(false);
    }
  });
  it('does nothing when the Node already runs (no fetch, the dist may be gone)', () => {
    const s = setup();
    const r = run(`_pn_preflight "${s.dest}"${show}`,
      { ...s.f.env, CCRC_NODE_DIST_URL: `file://${s.f.dist}-gone`, INST_PRIVATE_NODE: 'yes', CCRC_NODE: '/bin/sh' });
    expect(r.stdout).toBe('/bin/sh|||rc=0');
    expect(existsSync(s.store)).toBe(false);
  });
  it('a failed fetch sets PN_WHY and returns non-zero, with CCRC_NODE untouched', () => {
    const s = setup();
    const r = run(`_pn_preflight "${s.dest}"${show}`,
      { ...s.f.env, CCRC_NODE_DIST_URL: `file://${s.f.dist}-gone`, INST_PRIVATE_NODE: 'yes', CCRC_NODE: '/nonexistent/node' });
    expect(r.stdout).toMatch(/^\/nonexistent\/node\|\|no Node runs on this box .*\|rc=1$/);
    expect(r.stderr).toMatch(/^private node: /);
    expect(existsSync(path.join(s.store, VER))).toBe(false);
  });
});

describe('_pn_inst_tree', () => {
  /** A fixture box: the dist and pin of fixture(), a dest tree with that pin and a floor, and a versions root. */
  function box(floor = '>=22.16.0') {
    const f = fixture();
    const home = f.env.HOME;
    const dest = tree(path.join(home, 'dest'), { pin: readFileSync(f.pin, 'utf8'), floor });
    const vroot = path.join(home, 'ccrc-versions');
    return { f, home, dest, vroot, store: path.join(home, '.ccrc', 'node') };
  }
  const show = '; rc=$?; printf "%s|%s|%s|%s|rc=%s" "$INST_PN_FROM" "$INST_PN_TARGET" "${CCRC_NODE:-}" "$PN_WHY" "$rc"';
  const call = (b: ReturnType<typeof box>, kept: number, env: Record<string, string>): R =>
    run(`_pn_inst_tree "${b.dest}" ${kept}${show}`, { ...b.f.env, BOX_VERSIONS_ROOT: b.vroot, ...env });
  const dotnode = (b: ReturnType<typeof box>): string | null => {
    const p = path.join(b.dest, '.node');
    return existsSync(p) ? readFileSync(p, 'utf8') : null;
  };

  it('(a) a kept tree keeps its own .node and nothing is computed or fetched', () => {
    for (const yes of ['yes', 'no']) {
      const b = box();
      writeFileSync(path.join(b.dest, '.node'), '21.0.0\n');
      const r = call(b, 0, { INST_PRIVATE_NODE: yes, CCRC_NODE_DIST_URL: `file://${b.f.dist}-gone` });
      expect(r.stdout).toBe('|||' + '|rc=0');
      expect(dotnode(b)).toBe('21.0.0\n');
      expect(existsSync(b.store)).toBe(false);
    }
  });
  it('(b) no opt-in removes a stale .node, a symlinked one included, and fetches nothing', () => {
    const b = box();
    writeFileSync(path.join(b.dest, '.node'), `${VER}\n`);
    const r = call(b, 1, { INST_PRIVATE_NODE: 'no', CCRC_NODE_DIST_URL: `file://${b.f.dist}-gone` });
    expect(r.stdout).toBe('|||' + '|rc=0');
    expect(dotnode(b)).toBeNull();
    expect(existsSync(b.store)).toBe(false);
    const b2 = box();
    symlinkSync(path.join(b2.home, 'nowhere'), path.join(b2.dest, '.node'));
    expect(call(b2, 1, {}).stdout).toBe('|||' + '|rc=0');
    expect(() => lstatSync(path.join(b2.dest, '.node'))).toThrow();
  });
  it('(c) opt-in with no current tree: target is the pin, fetched, .node written, CCRC_NODE points at it', () => {
    const b = box();
    const r = call(b, 1, { INST_PRIVATE_NODE: 'yes' });
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe(`|${VER}|${b.store}/${VER}/bin/node||rc=0`);
    expect(dotnode(b)).toBe(`${VER}\n`);
    expect(existsSync(`${b.store}/${VER}/bin/node`)).toBe(true);
    const exported = run(`_pn_inst_tree "${b.dest}" 1; bash -c 'printf "%s|%s" "$CCRC_NODE" "$CCRC_NODE_PATH_PREFIX"'`,
      { ...b.f.env, INST_PRIVATE_NODE: 'yes' });
    expect(exported.stdout).toBe(`${b.store}/${VER}/bin/node|${b.store}/${VER}/bin:`);
  });
  it('(c) INST_PN_FROM is the outgoing tree\'s Node when on disk, and empty when not on disk or VER_CURRENT is empty', () => {
    // On disk: same major and at or above the floor, so it is kept as the target and nothing is fetched.
    const b = box();
    place(b.home, '22.20.0');
    mkdirSync(path.join(b.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b.vroot, 'v1', '.node'), '22.20.0\n');
    const gone = { INST_PRIVATE_NODE: 'yes', CCRC_NODE_DIST_URL: `file://${b.f.dist}-gone` };
    const r = call(b, 1, { ...gone, VER_CURRENT: 'v1' });
    expect(r.stdout).toBe(`22.20.0|22.20.0|${b.store}/22.20.0/bin/node||rc=0`);
    expect(dotnode(b)).toBe('22.20.0\n');
    // Named but not on disk: FROM emptied, so the target is the pin.
    const b2 = box();
    mkdirSync(path.join(b2.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b2.vroot, 'v1', '.node'), '22.20.0\n');
    expect(call(b2, 1, { INST_PRIVATE_NODE: 'yes', VER_CURRENT: 'v1' }).stdout)
      .toBe(`|${VER}|${b2.store}/${VER}/bin/node||rc=0`);
    // VER_CURRENT empty although a tree and its Node exist: FROM is empty.
    const b3 = box();
    place(b3.home, '22.20.0');
    mkdirSync(path.join(b3.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b3.vroot, 'v1', '.node'), '22.20.0\n');
    expect(call(b3, 1, { INST_PRIVATE_NODE: 'yes', VER_CURRENT: '' }).stdout)
      .toBe(`|${VER}|${b3.store}/${VER}/bin/node||rc=0`);
  });
  it('(d) the same major already on disk is kept without a fetch (the dist is unreachable)', () => {
    const b = box();
    place(b.home, '22.18.3');
    mkdirSync(path.join(b.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b.vroot, 'v1', '.node'), '22.18.3\n');
    const r = call(b, 1, { INST_PRIVATE_NODE: 'yes', VER_CURRENT: 'v1', CCRC_NODE_DIST_URL: `file://${b.f.dist}-gone` });
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe(`22.18.3|22.18.3|${b.store}/22.18.3/bin/node||rc=0`);
    expect(existsSync(path.join(b.store, VER))).toBe(false);
  });
  it('(e) a floor above the current private version moves to the pin', () => {
    const b = box('>=22.50.0');
    place(b.home, '22.20.0');
    mkdirSync(path.join(b.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b.vroot, 'v1', '.node'), '22.20.0\n');
    const r = call(b, 1, { INST_PRIVATE_NODE: 'yes', VER_CURRENT: 'v1' });
    expect(r.stdout).toBe(`22.20.0|${VER}|${b.store}/${VER}/bin/node||rc=0`);
    expect(dotnode(b)).toBe(`${VER}\n`);
    expect(existsSync(`${b.store}/${VER}/bin/node`)).toBe(true);
  });
  it('another major than the pin moves to the pin', () => {
    const b = box();
    place(b.home, '20.18.0');
    mkdirSync(path.join(b.vroot, 'v1'), { recursive: true });
    writeFileSync(path.join(b.vroot, 'v1', '.node'), '20.18.0\n');
    expect(call(b, 1, { INST_PRIVATE_NODE: 'yes', VER_CURRENT: 'v1' }).stdout)
      .toBe(`20.18.0|${VER}|${b.store}/${VER}/bin/node||rc=0`);
  });
  it('refuses with PN_WHY: no floor, an unreadable pin, a failed fetch; and writes no .node', () => {
    const b = box();
    writeFileSync(path.join(b.dest, 'server', 'package.json'), '{}');
    let r = call(b, 1, { INST_PRIVATE_NODE: 'yes' });
    expect(r.stdout).toMatch(/\|[^|]*declares no Node floor [^|]*\|rc=1$/);
    const b2 = box();
    writeFileSync(path.join(b2.dest, 'deploy', 'node-pin.conf'), 'NOTHING=1\n');
    r = call(b2, 1, { INST_PRIVATE_NODE: 'yes' });
    expect(r.stdout).toMatch(/pins no Node version this run can read\|rc=1$/);
    const b3 = box();
    r = call(b3, 1, { INST_PRIVATE_NODE: 'yes', CCRC_NODE_DIST_URL: `file://${b3.f.dist}-gone` });
    expect(r.stdout).toMatch(/could not be fetched .*\|rc=1$/);
    for (const x of [b, b2, b3]) expect(dotnode(x)).toBeNull();
  });
});

describe('_pn_prune', () => {
  function box() {
    const home = mkTmp('ccrc-pn-prune-');
    for (const v of ['22.1.1', '22.2.2', '22.3.3', '22.4.4']) place(home, v);
    const vroot = path.join(home, 'ccrc-versions');
    mkdirSync(path.join(vroot, 'a'), { recursive: true });
    writeFileSync(path.join(vroot, 'a', '.node'), '22.1.1\n');
    mkdirSync(path.join(vroot, 'b'), { recursive: true }); // a tree with no .node names nothing
    mkdirSync(path.join(home, 'ccrc'), { recursive: true });
    writeFileSync(path.join(home, 'ccrc', '.node'), '22.2.2\n');
    return { home, vroot, store: path.join(home, '.ccrc', 'node') };
  }
  it('removes only the versions no kept tree and not ~/ccrc names, and prints one line each', () => {
    const b = box();
    const r = run(`_pn_prune "${b.vroot}"`, { HOME: b.home });
    expect(r.status).toBe(0);
    expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual([
      'private Node 22.3.3 removed: no kept tree names it',
      'private Node 22.4.4 removed: no kept tree names it',
    ]);
    expect(readdirSync(b.store).sort()).toEqual(['22.1.1', '22.2.2']);
  });
  it('prints each line after the pruner\'s lead, and names a Node it could not remove (rc 1)', () => {
    const b = box();
    chmodSync(b.store, 0o555);   // the store's entries cannot be removed
    try {
      const r = run(`_pn_prune "${b.vroot}" "update: versions:"`, { HOME: b.home });
      expect(r.status).toBe(1);
      expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual([
        'update: versions: private Node 22.3.3 could not be removed from $HOME/.ccrc/node; the next prune tries again',
        'update: versions: private Node 22.4.4 could not be removed from $HOME/.ccrc/node; the next prune tries again',
      ]);
    } finally { chmodSync(b.store, 0o755); }
    const r2 = run(`_pn_prune "${b.vroot}" "update: versions:"`, { HOME: b.home });
    expect(r2.stdout).toContain('update: versions: private Node 22.3.3 removed: no kept tree names it');
  });
  it('keeps the version ~/ccrc/.node names even though no versions-root tree names it', () => {
    const b = box();
    run(`_pn_prune "${b.vroot}"`, { HOME: b.home });
    expect(existsSync(path.join(b.store, '22.2.2', 'bin', 'node'))).toBe(true);
  });
  it('never touches anything outside ~/.ccrc/node, nor non-version or symlinked entries inside it', () => {
    const b = box();
    const other = path.join(b.home, '.ccrc', 'other');
    mkdirSync(other, { recursive: true });
    writeFileSync(path.join(other, 'x'), 'x');
    mkdirSync(path.join(b.store, 'notaversion'));
    const outside = path.join(b.home, 'outside');
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'keep'), 'k');
    symlinkSync(outside, path.join(b.store, '22.9.9'));
    writeFileSync(path.join(b.store, '22.8.8'), 'a file, not a directory');
    const r = run(`_pn_prune "${b.vroot}"`, { HOME: b.home });
    expect(r.status).toBe(0);
    expect(readFileSync(path.join(other, 'x'), 'utf8')).toBe('x');
    expect(readFileSync(path.join(outside, 'keep'), 'utf8')).toBe('k');
    expect(readdirSync(b.store).sort()).toEqual(['22.1.1', '22.2.2', '22.8.8', '22.9.9', 'notaversion']);
    expect(existsSync(path.join(b.vroot, 'a', '.node'))).toBe(true);
    expect(existsSync(path.join(b.home, 'ccrc', '.node'))).toBe(true);
  });
  it('is a no-op with no store', () => {
    const home = mkTmp('ccrc-pn-prune-none-');
    const r = run(`_pn_prune "${home}/none"`, { HOME: home });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });
});

describe('_pn_verdict', () => {
  const PIN = 'CCRC_NODE_VERSION=22.99.1\n';
  const verdict = (home: string, dir: string, floor: string, env: Record<string, string> = {}): R =>
    run(`_pn_verdict "${dir}" "${floor}"; rc=$?; printf "|why=%s|rc=%s" "$PN_WHY" "$rc"`, { HOME: home, ...env });
  function box(node: string | null, present?: string) {
    const home = mkTmp('ccrc-pn-verdict-');
    const dir = tree(path.join(home, 'ccrc'), { pin: PIN, ...(node === null ? {} : { node }) });
    if (present) place(home, present);
    return { home, dir };
  }
  it('private <ver> for a Node on disk of the pin\'s major at or above the floor', () => {
    const b = box('22.20.0\n', '22.20.0');
    expect(verdict(b.home, b.dir, '22.16.0').stdout).toBe('private 22.20.0\n|why=|rc=0');
  });
  it('system <ver> from the Node on PATH when the tree has no .node', () => {
    const b = box(null);
    const stubs = path.join(b.home, 'stubs');
    mkdirSync(stubs);
    writeFileSync(path.join(stubs, 'node'), '#!/bin/sh\necho v22.20.0\n');
    chmodSync(path.join(stubs, 'node'), 0o755);
    const r = verdict(b.home, b.dir, '22.16.0', { PATH: `${stubs}:${process.env.PATH}` });
    expect(r.stdout).toBe('system 22.20.0\n|why=|rc=0');
  });
  it('system unknown when no Node answers', () => {
    const b = box(null);
    expect(verdict(b.home, b.dir, '22.16.0', { CCRC_NODE: '/nonexistent/node' }).stdout).toBe('system unknown\n|why=|rc=0');
  });
  it('rc 1 with the cause in PN_WHY: a malformed .node', () => {
    const b = box('garbage\n', VER);
    const r = verdict(b.home, b.dir, '22.16.0');
    expect(r.stdout).toMatch(/^\|why=.*does not name a Node version.*\|rc=1$/);
  });
  it('rc 1 with the cause in PN_WHY: a Node not on disk', () => {
    const b = box('22.20.0\n');
    expect(verdict(b.home, b.dir, '22.16.0').stdout).toMatch(/^\|why=.*names Node 22\.20\.0, which is not on disk.*\|rc=1$/);
  });
  it('rc 1 with the cause in PN_WHY: a major other than the pin\'s', () => {
    const b = box('20.18.0\n', '20.18.0');
    expect(verdict(b.home, b.dir, '20.0.0').stdout).toMatch(/^\|why=.*another major than this tree's pin \(22\.99\.1\).*\|rc=1$/);
  });
  it('rc 1 with the cause in PN_WHY: below the floor', () => {
    const b = box('22.10.0\n', '22.10.0');
    expect(verdict(b.home, b.dir, '22.16.0').stdout).toMatch(/^\|why=.*below this tree's floor \(22\.16\.0\).*\|rc=1$/);
  });
  it('a private Node exactly at the floor passes', () => {
    const b = box('22.16.0\n', '22.16.0');
    expect(verdict(b.home, b.dir, '22.16.0').stdout).toBe('private 22.16.0\n|why=|rc=0');
  });
});

describe('ccrc-node --ccrc-which', () => {
  function box(node?: string, present?: string, pathNode = true) {
    const h = mkTmp('ccrc-pn-which-');
    const log = path.join(h, 'node.log');
    const fake = (v: string): string => `#!/bin/sh\necho "ran ${v}" >> "${log}"\n`;
    if (node !== undefined) { mkdirSync(path.join(h, 'ccrc'), { recursive: true }); writeFileSync(path.join(h, 'ccrc', '.node'), node); }
    if (present) {
      mkdirSync(path.join(h, '.ccrc', 'node', present, 'bin'), { recursive: true });
      const p = path.join(h, '.ccrc', 'node', present, 'bin', 'node');
      writeFileSync(p, fake(present));
      chmodSync(p, 0o755);
    }
    const stubs = path.join(h, 'stubs');
    mkdirSync(stubs);
    if (pathNode) {
      writeFileSync(path.join(stubs, 'node'), fake('path'));
      chmodSync(path.join(stubs, 'node'), 0o755);
    }
    return { home: h, log, stubs, env: { HOME: h, PATH: stubs } };
  }
  const which = (b: { env: Record<string, string> }): R => {
    const r = spawnSyncGroup(SHIM, ['--ccrc-which'], { encoding: 'utf8', timeout: 30000, env: b.env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  it('prints the private node path when ~/ccrc/.node names one on disk, and runs nothing', () => {
    const b = box(`${VER}\n`, VER);
    const r = which(b);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${b.home}/.ccrc/node/${VER}/bin/node\n`);
    expect(existsSync(b.log)).toBe(false);
  });
  it('prints PATH\'s node when .node is absent or names a Node not on disk, and runs nothing', () => {
    for (const b of [box(), box(`${VER}\n`)]) {
      const r = which(b);
      expect(r.status).toBe(0);
      expect(r.stdout).toBe(`${b.stubs}/node\n`);
      expect(existsSync(b.log)).toBe(false);
    }
  });
  it('exits 1 with no output when there is neither a private Node nor a node on PATH', () => {
    for (const b of [box(undefined, undefined, false), box(`${VER}\n`, undefined, false)]) {
      const r = which(b);
      expect(r.status).toBe(1);
      expect(r.stdout).toBe('');
      expect(existsSync(b.log)).toBe(false);
    }
  });
});
