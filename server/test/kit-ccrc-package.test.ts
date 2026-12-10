// Kit W2, Task 2: the `ccrc` package. `ccd/lib/kit-ccrc.json` is its one definition; `_inst_kit_ccrc` (ccd/ccrc) stages it as
// `~/.cc-sessions/kit/ccrc/<version>/` and names it in `current`. Three things are held here: the definition's settings
// equal the Overlord launch row's hooks and status line, the definition names the trees the install steps stage, and the
// install step itself, run from ccd/ccrc's own text in a fixture HOME, makes one immutable version per content and
// writes into no account home.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { launchRowOf } from '../src/continuity/launchProfile.js';

const ROOT = path.resolve(__dirname, '../..');
const DEF_FILE = path.join(ROOT, 'ccd/lib/kit-ccrc.json');
const MCP_FILE = path.join(ROOT, 'ccd/kit/ccrc-mcp.mjs');
const CCRC_TEXT = fs.readFileSync(path.join(ROOT, 'ccd/ccrc'), 'utf8');
const DOCTOR_TEXT = fs.readFileSync(path.join(ROOT, 'ccd/ccrc-doctor-checks'), 'utf8');

interface Def { v: number; name: string; skills: Record<string, { tree: string }>; settings: { hooks: unknown; statusLine: unknown } }
const def = (): Def => JSON.parse(fs.readFileSync(DEF_FILE, 'utf8')) as Def;
const trees = (): string[] => Object.values(def().skills).map((s) => s.tree);

/** A top-level shell function's text, `name() {` to the closing `}` at column 0. */
function fnText(src: string, name: string): string {
  const open = src.indexOf(`\n${name}() {`);
  if (open < 0) throw new Error(`${name} is not in the file`);
  const close = src.indexOf('\n}\n', open);
  if (close < 0) throw new Error(`${name} has no closing brace`);
  return src.slice(open + 1, close + 3);
}

describe('ccd/lib/kit-ccrc.json: the definition', () => {
  it("its settings equal the Overlord launch row's hooks and status line", () => {
    const row = launchRowOf('overlord') as unknown as { surfaceSettings: { hooks: unknown; statusLine: unknown } };
    const expected = { hooks: row.surfaceSettings.hooks, statusLine: row.surfaceSettings.statusLine };
    if (JSON.stringify(def().settings) !== JSON.stringify(expected)) {
      console.log(`ccd/lib/kit-ccrc.json's "settings" should read:\n${JSON.stringify(expected, null, 2)}`);
    }
    expect(def().settings).toStrictEqual(expected);
  });

  // The install steps and the doctor keep their own literal lists of trees; this test holds them equal to the definition
  // instead of having those steps read it (they run before the definition's step and on a tree without jq in the loop).
  it('names exactly the trees the install steps stage: _inst_skills plus graphify-skill', () => {
    const body = fnText(CCRC_TEXT, '_inst_skills');
    const m = /for name in ([a-z -]+); do/.exec(body);
    expect(m, '_inst_skills has no literal for-loop').toBeTruthy();
    const staged = [...m![1]!.trim().split(/\s+/), 'graphify-skill'];
    expect(trees().sort()).toEqual(staged.sort());
    expect(Object.keys(def().skills).sort()).toEqual(
      ['ccrc-coordinator', 'ccrc-worker', 'ccrc-reviewer', 'ccrc-history', 'ccrc-linear', 'graphify'].sort(),
    );
  });

  it("the doctor's skill lists equal the definition's non-graphify trees", () => {
    const want = trees().filter((t) => t !== 'graphify-skill').sort();
    const check = /for name in ([a-z -]+); do\n\s*\[ -d "\$tree\/\$name" \]/.exec(fnText(DOCTOR_TEXT, '_check_skills'));
    expect(check, '_check_skills has no literal loop').toBeTruthy();
    expect(check![1]!.trim().split(/\s+/).filter((n) => n !== 'overlord-skill').sort()).toEqual(want);
    const fix = /for name in ([a-z -]+); do\n\s*# The interpreter/.exec(fnText(DOCTOR_TEXT, '_fix_skills'));
    expect(fix, '_fix_skills has no literal loop').toBeTruthy();
    expect(fix![1]!.trim().split(/\s+/).map((n) => `${n}-skill`).sort()).toEqual(want);
  });
});

// ── the assembly, run from ccd/ccrc's own text ─────────────────────────────────────────────────────────────────────────
const SIX = ['coordinator-skill', 'worker-skill', 'reviewer-skill', 'history-skill', 'linear-skill', 'graphify-skill'];

interface Rig { home: string; tree: string; acct: string; reg: string }
function rig(): Rig {
  const home = mkTmp('kit-ccrc-pkg-');
  const tree = path.join(home, 'boxtree');
  fs.mkdirSync(path.join(tree, 'ccd/lib'), { recursive: true });
  fs.copyFileSync(DEF_FILE, path.join(tree, 'ccd/lib/kit-ccrc.json'));
  fs.mkdirSync(path.join(tree, 'ccd/kit'), { recursive: true });
  fs.copyFileSync(MCP_FILE, path.join(tree, 'ccd/kit/ccrc-mcp.mjs'));
  const reg = path.join(home, '.cc-sessions');
  for (const t of SIX) {
    fs.mkdirSync(path.join(reg, t, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(reg, t, 'SKILL.md'), `skill ${t}\n`);
    fs.writeFileSync(path.join(reg, t, 'sub', 'x.txt'), `x ${t}\n`);
  }
  const acct = path.join(home, '.claude-lane-a');
  fs.mkdirSync(path.join(acct, 'skills', 'ccrc-worker'), { recursive: true });
  fs.writeFileSync(path.join(acct, 'skills', 'ccrc-worker', 'SKILL.md'), 'home copy\n');
  fs.writeFileSync(path.join(acct, 'settings.json'), '{}\n');
  return { home, tree, acct, reg };
}

function run(r: Rig, role = 'fleet', treeOverride?: string): { code: number | null; stdout: string; stderr: string } {
  const script = [
    fnText(CCRC_TEXT, '_plat_sha256'),
    fnText(CCRC_TEXT, '_inst_kit_ccrc'),
    '_ccrc_die() { echo "DIE: $*" >&2; exit 1; }',
    'CCD_OS=linux',
    `INST_ROLE=${role}`,
    `BOX_TREE_DIR=${JSON.stringify(treeOverride ?? r.tree)}`,
    '_inst_kit_ccrc',
  ].join('\n');
  const p = spawnSyncGroup('bash', ['-c', script], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: r.home }, timeout: 60_000 });
  return { code: p.status, stdout: p.stdout, stderr: p.stderr };
}

/** Every file and directory under `dir`, with the bytes' hash of each file. */
function hashTree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out.push(`d ${p}`); walk(p); }
      else out.push(`f ${p} ${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`);
    }
  };
  walk(dir);
  return out.sort();
}

const pkgRoot = (r: Rig): string => path.join(r.reg, 'kit', 'ccrc');
const currentOf = (r: Rig): string => fs.readFileSync(path.join(pkgRoot(r), 'current'), 'utf8');
const strays = (r: Rig): string[] => fs.readdirSync(pkgRoot(r)).filter((n) => n.startsWith('.'));

describe('_inst_kit_ccrc: the ccrc package staged in a fixture HOME', () => {
  it('writes current (one 12-hex line), the six skills, the launch settings and the plugin manifest', () => {
    const r = rig();
    const before = hashTree(r.acct);
    const res = run(r);
    expect(res.code, res.stderr).toBe(0);
    const cur = currentOf(r);
    expect(cur).toMatch(/^[0-9a-f]{12}\n$/);
    const v = cur.trim();
    const vdir = path.join(pkgRoot(r), v);
    expect(fs.readdirSync(path.join(vdir, 'skills')).sort()).toEqual(Object.keys(def().skills).sort());
    expect(fs.readFileSync(path.join(vdir, 'skills', 'graphify', 'SKILL.md'), 'utf8')).toBe('skill graphify-skill\n');
    expect(fs.readFileSync(path.join(vdir, 'skills', 'ccrc-worker', 'sub', 'x.txt'), 'utf8')).toBe('x worker-skill\n');
    const jq = spawnSync('jq', ['-cS', '.settings', DEF_FILE], { encoding: 'utf8' });
    expect(fs.readFileSync(path.join(vdir, 'ccrc-launch-settings.json'), 'utf8')).toBe(jq.stdout);
    const plugin = JSON.parse(fs.readFileSync(path.join(vdir, '.claude-plugin', 'plugin.json'), 'utf8')) as { name: string; version: string };
    expect(plugin.name).toBe('ccrc');
    expect(plugin.version).toBe(v);
    expect(strays(r)).toEqual([]);
    expect(hashTree(r.acct)).toEqual(before);
  });

  it('a second run of the same content keeps the version and leaves its directory untouched (inode, mtime)', () => {
    const r = rig();
    expect(run(r).code).toBe(0);
    const v = currentOf(r).trim();
    const dir = path.join(pkgRoot(r), v);
    const st = fs.statSync(dir);
    const skillSt = fs.statSync(path.join(dir, 'skills', 'ccrc-worker', 'SKILL.md'));
    const treeBefore = hashTree(dir);
    const before = hashTree(r.acct);
    const res = run(r);
    expect(res.code, res.stderr).toBe(0);
    expect(currentOf(r).trim()).toBe(v);
    const st2 = fs.statSync(dir);
    expect(st2.ino).toBe(st.ino);
    expect(st2.mtimeMs).toBe(st.mtimeMs);
    expect(fs.statSync(path.join(dir, 'skills', 'ccrc-worker', 'SKILL.md')).mtimeMs).toBe(skillSt.mtimeMs);
    expect(hashTree(dir)).toEqual(treeBefore);
    expect(fs.readdirSync(pkgRoot(r)).filter((n) => /^[0-9a-f]{12}$/.test(n))).toEqual([v]);
    expect(strays(r)).toEqual([]);
    expect(hashTree(r.acct)).toEqual(before);
  });

  it('changing one staged SKILL.md makes a new version and keeps the old one whole', () => {
    const r = rig();
    expect(run(r).code).toBe(0);
    const v = currentOf(r).trim();
    const oldBytes = hashTree(path.join(pkgRoot(r), v));
    fs.writeFileSync(path.join(r.reg, 'worker-skill', 'SKILL.md'), 'changed\n');
    const before = hashTree(r.acct);
    const res = run(r);
    expect(res.code, res.stderr).toBe(0);
    const v2 = currentOf(r).trim();
    expect(v2).toMatch(/^[0-9a-f]{12}$/);
    expect(v2).not.toBe(v);
    expect(hashTree(path.join(pkgRoot(r), v))).toEqual(oldBytes);
    expect(fs.readFileSync(path.join(pkgRoot(r), v2, 'skills', 'ccrc-worker', 'SKILL.md'), 'utf8')).toBe('changed\n');
    expect(fs.readFileSync(path.join(pkgRoot(r), v, 'skills', 'ccrc-worker', 'SKILL.md'), 'utf8')).toBe('skill worker-skill\n');
    expect(hashTree(r.acct)).toEqual(before);
  });

  it('a missing staged tree dies naming it, makes no version directory and leaves no stage', () => {
    const r = rig();
    expect(run(r).code).toBe(0);
    const v = currentOf(r).trim();
    fs.rmSync(path.join(r.reg, 'linear-skill'), { recursive: true });
    fs.writeFileSync(path.join(r.reg, 'worker-skill', 'SKILL.md'), 'changed\n');
    const before = hashTree(r.acct);
    const dirsBefore = fs.readdirSync(pkgRoot(r)).sort();
    const res = run(r);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('DIE:');
    expect(res.stderr).toContain('linear-skill');
    expect(fs.readdirSync(pkgRoot(r)).sort()).toEqual(dirsBefore);
    expect(strays(r)).toEqual([]);
    expect(currentOf(r).trim()).toBe(v);
    expect(hashTree(r.acct)).toEqual(before);
  });

  it('a tree without the definition dies, writes nothing', () => {
    const r = rig();
    const bare = path.join(r.home, 'bare');
    fs.mkdirSync(bare);
    const res = run(r, 'fleet', bare);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('kit-ccrc.json');
    expect(fs.existsSync(path.join(r.reg, 'kit'))).toBe(false);
  });

  // Kit W4, Task 11: the package carries the credential gateway's tool server and the `.mcp.json` that names it `ccrc`, and both
  // are hashed content, so the version moves when either does.
  it('stages bin/ccrc-mcp.mjs byte for byte and a .mcp.json naming the server ccrc at the plugin root', () => {
    const r = rig();
    expect(run(r).code).toBe(0);
    const vdir = path.join(pkgRoot(r), currentOf(r).trim());
    expect(fs.readFileSync(path.join(vdir, 'bin', 'ccrc-mcp.mjs'), 'utf8')).toBe(fs.readFileSync(MCP_FILE, 'utf8'));
    const mcp = JSON.parse(fs.readFileSync(path.join(vdir, '.mcp.json'), 'utf8')) as { mcpServers: Record<string, { command: string; args: string[] }> };
    expect(Object.keys(mcp.mcpServers)).toEqual(['ccrc']);
    // The tool server runs on the Node shim, named by its absolute path, so no PATH lookup finds it (effortless install wave 5).
    expect(mcp.mcpServers['ccrc']!.command).toBe(path.join(r.home, '.local', 'libexec', 'ccrc', 'ccrc-node'));
    expect(mcp.mcpServers['ccrc']!.args).toEqual(['${CLAUDE_PLUGIN_ROOT}/bin/ccrc-mcp.mjs']);
  });

  it('a change to the tool server makes a new version and keeps the old one whole', () => {
    const r = rig();
    expect(run(r).code).toBe(0);
    const v = currentOf(r).trim();
    const oldBytes = hashTree(path.join(pkgRoot(r), v));
    fs.appendFileSync(path.join(r.tree, 'ccd/kit/ccrc-mcp.mjs'), '// changed\n');
    expect(run(r).code).toBe(0);
    const v2 = currentOf(r).trim();
    expect(v2).not.toBe(v);
    expect(hashTree(path.join(pkgRoot(r), v))).toEqual(oldBytes);
    expect(fs.readFileSync(path.join(pkgRoot(r), v2, 'bin', 'ccrc-mcp.mjs'), 'utf8')).toMatch(/\/\/ changed\n$/);
  });

  it('a tree without the tool server dies naming it, makes no version directory and leaves no stage', () => {
    const r = rig();
    fs.rmSync(path.join(r.tree, 'ccd/kit/ccrc-mcp.mjs'));
    const res = run(r);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('ccd/kit/ccrc-mcp.mjs');
    expect(fs.readdirSync(pkgRoot(r)).filter((n) => /^[0-9a-f]{12}$/.test(n))).toEqual([]);
    expect(strays(r)).toEqual([]);
  });

  it('INST_ROLE=server writes nothing', () => {
    const r = rig();
    const before = hashTree(r.home);
    const res = run(r, 'server');
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain('skipped');
    expect(fs.existsSync(path.join(r.reg, 'kit'))).toBe(false);
    expect(hashTree(r.home)).toEqual(before);
  });
});
