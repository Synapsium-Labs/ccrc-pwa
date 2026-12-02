// Temp root cleanup PR 5 (spec 2026-12-02 §5.2), end to end on Linux, where the collector measures: an incarnation
// root `~/.cc-tmp/<id>+<inc>` with its `v=2` witness is collected when no row of its id stands, kept as `registered`
// while its row's `.tmpinc` reads its inc, and collected as SUPERSEDED while a newer row of its id runs (held, as any
// root, by a process inside it). A flat legacy root beside a row that reads a `.tmpinc` is superseded too. An
// unreadable `.tmpinc` is unmeasured. The census classes witnessed roots beside a row `current` or `superseded`.
// Nothing writes the new form yet (PR 6 is its writer), so every root here is PLANTED: a directory and the witness line
// ccd's grammar reads, its identity taken by node's lstat.
// FIXTURE HOMES ONLY (`makePrHarness`): every path derives from `h.home`; the audit and the verb run as SOURCED
// functions, never through the launcher, never against the live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { identityOf } from './collectFixture.js';
import { IDLE_FLOOR_SEAM, docOf, type Run } from './wsCollectFixture.js';

let h: PrHarness;
beforeEach(() => {
  h = makePrHarness('ccrc-collect-incarnation-');
  fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
});
afterEach(() => { h.cleanup(); });

const LINUX = process.platform === 'linux';
const ID = 'demo-quiet-mesa';
const INC = 'a1b2';
const NAME = `${ID}+${INC}`;
const reg = (): string => path.join(h.home, '.cc-sessions');
const leafOf = (name: string): string => path.join(h.home, '.cc-tmp', name);
const witnessOf = (name: string): string => path.join(reg(), 'tmproots', name);
const hex = (s: string): string => Buffer.from(s, 'utf8').toString('hex');

/** A root at `name` holding scratch, and the witness ccd's grammar reads for it: `v=2 … inc=` for `<id>+<inc>`, `v=1`
 *  for a flat id. Returns the leaf. */
function plantRoot(name: string): string {
  const leaf = leafOf(name);
  fs.mkdirSync(path.join(leaf, 'cdk.out'), { recursive: true, mode: 0o700 });
  fs.chmodSync(leaf, 0o700);
  fs.writeFileSync(path.join(leaf, 'cdk.out', 'manifest.json'), '{}');
  const { dev, ino, btime } = identityOf(leaf);
  const [id, inc] = name.split('+');
  const head = inc === undefined ? `v=1 id=${id}` : `v=2 id=${id} inc=${inc}`;
  fs.writeFileSync(witnessOf(name),
    `${head} run=7 dev=${dev} ino=${ino} btime=${btime} uid=${process.getuid!()} at=${Date.now()}\n`);
  return leaf;
}
/** A standing row of `ID`: its child marker, a workdir outside every temp root, and (when given) its `.tmpinc`. */
function row(inc?: string): void {
  const wt = path.join(h.home, 'wt');
  fs.mkdirSync(wt, { recursive: true });
  fs.writeFileSync(path.join(reg(), `${ID}.child`), '9\n');
  fs.writeFileSync(path.join(reg(), `${ID}.workdir`), `${wt}\n`);
  if (inc !== undefined) fs.writeFileSync(path.join(reg(), `${ID}.tmpinc`), `${inc}\n`);
}
const audit = (name: string, pre = ''): Run => h.run(`${IDLE_FLOOR_SEAM} ${pre} cmd_ws_audit --session '${name}' --collect`);
const auditDoc = (name: string, pre = ''): Record<string, unknown> => {
  const r = audit(name, pre);
  return JSON.parse(r.stdout.trim().split('\n').pop() || '{}') as Record<string, unknown>;
};
const verb = (name: string, token: string): Run =>
  h.run(`${IDLE_FLOOR_SEAM} cmd_ws_collect --expect ${token} --session '${name}'`);
/** Audit then collect `name`, asserting each step. */
function collect(name: string): Record<string, unknown> {
  const a = auditDoc(name);
  expect(a['verdict'], JSON.stringify(a)).toBe('collectable');
  const r = verb(name, String(a['token']));
  expect(r.code, r.stdout + r.stderr).toBe(0);
  return docOf(r.stdout);
}

describe.skipIf(!LINUX)('an incarnation root, collected end to end', () => {
  it('with no row of its id: collected, its v=2 witness dropped, and the lock taken is the ID\'s', () => {
    const leaf = plantRoot(NAME);
    const doc = collect(NAME);
    expect(doc).toMatchObject({ collected: NAME, witness: 'dropped' });
    expect(fs.existsSync(leaf), 'the leaf').toBe(false);
    expect(fs.existsSync(witnessOf(NAME)), 'the witness').toBe(false);
    expect(fs.existsSync(path.join(reg(), `.reap-${ID}.lock`)), 'the id\'s reap lock').toBe(true);
    expect(fs.existsSync(path.join(reg(), `.reap-${NAME}.lock`)), 'no lock is named for the incarnation').toBe(false);
  }, 60_000);

  it('the id\'s reap lock, held by another process, holds the incarnation\'s collection too', () => {
    plantRoot(NAME);
    const a = auditDoc(NAME, `exec 9>>"$REG/.reap-${ID}.lock"; flock -n 9 || exit 99;`);
    expect(a['verdict']).toBe('in-progress');
  }, 60_000);

  it('beside its row, whose `.tmpinc` reads its inc: registered, and it stands', () => {
    const leaf = plantRoot(NAME);
    row(INC);
    expect(auditDoc(NAME)['verdict']).toBe('registered');
    expect(fs.existsSync(leaf)).toBe(true);
  }, 60_000);

  it('a witness that does not parse, beside its row: registered, never the terminal witness-mismatch (the peek before the lock reads the id\'s row)', () => {
    plantRoot(NAME);
    fs.writeFileSync(witnessOf(NAME), 'v=2 junk\n');
    row(INC);
    expect(auditDoc(NAME)['verdict']).toBe('registered');
  }, 60_000);

  it('beside a newer row of its id (another `.tmpinc`): superseded, and collected while that row runs', () => {
    const leaf = plantRoot(NAME);
    row('zzzz');
    collect(NAME);
    expect(fs.existsSync(leaf)).toBe(false);
    expect(fs.existsSync(path.join(reg(), `${ID}.child`)), 'the newer row stands').toBe(true);
  }, 60_000);

  it('superseded but used: a process of the old session inside it holds it (in-use)', () => {
    const leaf = plantRoot(NAME);
    row('zzzz');
    const p = spawn('sleep', ['30'], { cwd: leaf, stdio: 'ignore' });
    try {
      expect(auditDoc(NAME)['verdict']).toBe('in-use');
      expect(fs.existsSync(leaf)).toBe(true);
    } finally { p.kill('SIGKILL'); }
  }, 60_000);

  it('a flat legacy root beside a row that reads a `.tmpinc`: superseded, and collected', () => {
    const leaf = plantRoot(ID);
    row(INC);
    collect(ID);
    expect(fs.existsSync(leaf)).toBe(false);
  }, 60_000);

  it('CONTROL: a flat legacy root beside its row with no `.tmpinc` is the row\'s: registered', () => {
    plantRoot(ID);
    row();
    expect(auditDoc(ID)['verdict']).toBe('registered');
  }, 60_000);

  it('an unreadable `.tmpinc` is unmeasured, never superseded, for either spelling', () => {
    plantRoot(NAME);
    plantRoot(ID);
    row();
    fs.mkdirSync(path.join(reg(), `${ID}.tmpinc`));
    for (const n of [NAME, ID]) {
      const a = auditDoc(n);
      expect(a['verdict'], n).toBe('unmeasured');
      expect(String(a['detail']), n).toContain(`${ID}.tmpinc`);
    }
  }, 60_000);
});

describe.skipIf(!LINUX)('the census classes a witnessed root beside a row of its id', () => {
  const census = (): Record<string, any> => {
    const r = h.run('cmd_ws_audit --collect-census');
    expect(r.code, r.stdout + r.stderr).toBe(0);
    return JSON.parse(r.stdout.trim().split('\n').pop() || '{}') as Record<string, any>;
  };
  const classOf = (c: Record<string, any>, name: string): string | undefined =>
    (c['entries'] as { hex: string; class: string }[]).find((e) => e.hex === hex(name))?.class;

  it('current when it is the row\'s, superseded when not, witnessed with no row, and counted', () => {
    plantRoot(NAME); plantRoot(`${ID}+zzzz`); plantRoot(ID); plantRoot('demo-calm-reef+c3d4');
    row(INC);
    const c = census();
    expect(classOf(c, NAME)).toBe('current');
    expect(classOf(c, `${ID}+zzzz`)).toBe('superseded');
    expect(classOf(c, ID), 'the flat root beside a row with a `.tmpinc`').toBe('superseded');
    expect(classOf(c, 'demo-calm-reef+c3d4'), 'no row of its id').toBe('witnessed');
    expect(c['counts']).toMatchObject({ current: 1, superseded: 2, witnessed: 1 });
  }, 60_000);

  it('an unwitnessed incarnation leaf beside a row of its id is registered, never loose', () => {
    fs.mkdirSync(leafOf(NAME), { recursive: true });
    row(INC);
    expect(classOf(census(), NAME)).toBe('registered');
  }, 60_000);
});
