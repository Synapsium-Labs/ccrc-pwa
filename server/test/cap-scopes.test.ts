// ccd-cap-scopes, the cap verdict table (D-7303; ARCH-72, Task C5l; plan
// 2026-10-29-consolidation-k16-panescope-reader.md, rows K0 to K13). The OOM guardrail's first behaviour tests: one
// row per cap decision (what it lists, what it asks, what counts as uncapped, what it sets, what it counts, how it
// ends), each pinning the systemctl stub's exact argv log, stdout, stderr and rc. Every run is a FIXTURE
// (`paneScopeFixture.ts`): systemctl is a stub on PATH that answers the fixture's units and logs every argv, so no
// case reaches a user manager or sets a property on a real unit. Green on the shipped script; the plan's Step 4
// mutation table is the measurement that each row has teeth.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makePaneScopeBox, CAP, SLICE } from './paneScopeFixture.js';

// The built-in values (effortless install wave 2): what the cap sets when the settings library is absent or a setting is unusable.
const DEFAULTS = { high: '8G', max: '12G', swap: '2G' };
const setOf = (v: { high: string; max: string; swap: string }): string => `MemoryHigh=${v.high} MemoryMax=${v.max} MemorySwapMax=${v.swap} TasksMax=4096`;
const SET = setOf(DEFAULTS);
const LIST = '--user list-units --no-legend tmux-spawn-*.scope';
const show = (u: string): string => `--user show ${u} -p MemoryMax --value`;
const setWith = (u: string, set_: string): string => `--user set-property --runtime ${u} ${set_}`;
const set = (u: string): string => setWith(u, SET);
const REPO = path.resolve(__dirname, '../..');
const CAPPED_12G = String(12 * 2 ** 30);

describe('K0 the fixture itself: without honourPattern the stub lists every unit whatever the pattern', () => {
  const box = makePaneScopeBox();

  it('K0 the stub\'s `list-units \'tmux-spawn-*.scope\'` answer still names ccrc-tmux-server.scope (the default scope-sweep.test.ts relies on)', () => {
    box.listLine('  ccrc-tmux-server.scope loaded active running tmux server');
    box.listLine(`  ${box.unitName(1)} loaded active running tmux child pane`);
    const r = spawnSync(path.join(box.fx.bin, 'systemctl'), ['--user', 'list-units', '--no-legend', 'tmux-spawn-*.scope'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`  ccrc-tmux-server.scope loaded active running tmux server\n  ${box.unitName(1)} loaded active running tmux child pane\n`);
  });
});

describe('the cap verdict table: ccd-cap-scopes over the pane-scope box (D-7303)', () => {
  const box = makePaneScopeBox({ honourPattern: true });
  const { unitName, listLine, memoryMax, gone, emptyShow, setPropertyRc, listRc, calls, clearCalls, scope } = box;
  const cap = (cwd?: string) => box.runScript(CAP, {}, cwd);
  /** A pane scope as the cap's list (no `--plain`) prints it: two leading spaces. */
  const pane = (n: number): string => { const u = unitName(n); listLine(`  ${u} loaded active running tmux child pane`); return u; };

  it('K1 the argv: one uncapped unit is listed, asked MemoryMax by name, and set at runtime with the four values', () => {
    const u = pane(1);
    const r = cap();
    expect(calls()).toEqual([LIST, show(u), set(u)]);
    expect(r).toEqual({ code: 0, out: 'capped 1 new pane scope(s)\n', err: '' });
  });

  it('K2 already capped: a MemoryMax of 12884901888 is not set again, and the tick is silent', () => {
    const u = pane(1);
    memoryMax(u, CAPPED_12G);
    const r = cap();
    expect(calls()).toEqual([LIST, show(u)]);
    expect(r).toEqual({ code: 0, out: '', err: '' });
  });

  it('K3 only `infinity` is uncapped: max, 0, `infinity ` (a trailing blank) and Infinity are each left alone (the comparison is exact)', () => {
    const us = [1, 2, 3, 4].map(pane);
    ['max', '0', 'infinity ', 'Infinity'].forEach((v, i) => memoryMax(us[i]!, v));
    const r = cap();
    expect(calls()).toEqual([LIST, ...us.map(show)]);
    expect(r).toEqual({ code: 0, out: '', err: '' });
  });

  it('K4 every slice: uncapped scopes in the session slice, in bare app.slice and in a third slice are each capped once', () => {
    const us = [SLICE, 'app.slice', 'other.slice'].map((slice, i) => scope(i + 1, { pane: 3001 + i, procs: [], slice }));
    const r = cap();
    expect(calls()).toEqual([LIST, ...us.flatMap((u) => [show(u), set(u)])]);
    expect(r).toEqual({ code: 0, out: 'capped 3 new pane scope(s)\n', err: '' });
  });

  it('K5 no Description check and no marker: a scope whose Description does not parse, and that no $REG/<id>.panescope names, is capped', () => {
    const u1 = scope(1, { pane: 3001, procs: [], desc: 'not a tmux pane description' });
    const u2 = scope(2, { pane: 3002, procs: [] });
    fs.writeFileSync(path.join(box.fx.home, '.cc-sessions', 'project-a-one.panescope'), unitName(9));   // names neither
    const r = cap();
    expect(calls()).toEqual([LIST, show(u1), set(u1), show(u2), set(u2)]);
    expect(r).toEqual({ code: 0, out: 'capped 2 new pane scope(s)\n', err: '' });
  });

  it('K6 the glob is the cap\'s only filter: ccrc-tmux-server.scope and a claude-session@x.service are neither shown nor capped', () => {
    listLine('  ccrc-tmux-server.scope loaded active running tmux server');
    listLine('  claude-session@x.service loaded active running a session');
    const u = pane(1);
    const r = cap();
    expect(calls()).toEqual([LIST, show(u), set(u)]);
    expect(r).toEqual({ code: 0, out: 'capped 1 new pane scope(s)\n', err: '' });
  });

  it('K7 a vanished unit, two ways: an empty show is skipped; the manager default `infinity` reaches a failing set-property, not counted, silent, rc 0', () => {
    const empty = pane(1);
    const vanished = pane(2);
    emptyShow(empty);
    gone(vanished);
    const r = cap();
    expect(calls()).toEqual([LIST, show(empty), show(vanished), set(vanished)]);
    expect(r).toEqual({ code: 0, out: '', err: '' });
  });

  it('K8 a failing set-property: both units attempted, the second still capped, the count is the successes', () => {
    const u1 = pane(1);
    const u2 = pane(2);
    setPropertyRc(u1, 1);
    const r = cap();
    expect(calls()).toEqual([LIST, show(u1), set(u1), show(u2), set(u2)]);
    expect(r).toEqual({ code: 0, out: 'capped 1 new pane scope(s)\n', err: '' });
  });

  it('K9 a failing list-units: no further call, stdout and stderr empty, rc 0', () => {
    pane(1);
    listRc(1);
    const r = cap();
    expect(calls()).toEqual([LIST]);
    expect(r).toEqual({ code: 0, out: '', err: '' });
  });

  it('K10 nothing to cap: an empty list, and a list of capped units only, end rc 0 (the final `exit 0` keeps a quiet tick from failing the unit)', () => {
    const empty = cap();
    expect(calls()).toEqual([LIST]);
    expect(empty).toEqual({ code: 0, out: '', err: '' });
    clearCalls();
    const us = [1, 2].map(pane);
    us.forEach((u) => memoryMax(u, CAPPED_12G));
    const quiet = cap();
    expect(calls()).toEqual([LIST, ...us.map(show)]);
    expect(quiet).toEqual({ code: 0, out: '', err: '' });
  });

  it('K11 idempotent: K4\'s fixture run twice, the second run sets nothing and is silent', () => {
    const us = [SLICE, 'app.slice', 'other.slice'].map((slice, i) => scope(i + 1, { pane: 3001 + i, procs: [], slice }));
    expect(cap()).toEqual({ code: 0, out: 'capped 3 new pane scope(s)\n', err: '' });
    clearCalls();
    const second = cap();
    expect(calls()).toEqual([LIST, ...us.map(show)]);
    expect(second).toEqual({ code: 0, out: '', err: '' });
  });

  it('K12 KNOWN GAP, no memory consequence (D-7303): a failed-state unit listed with the ● glyph is asked as `●` and never capped under its own name', () => {
    // Without --plain, list-units prints ● in the first column of a failed unit, and awk '{print $1}' hands the cap
    // the glyph. The stub answers `●` as a name the manager does not have loaded (its default `infinity`, a failing
    // set-property). By systemd's unit model a failed scope has been stopped, so nothing is left uncapped that runs.
    const failed = unitName(1);
    listLine(`● ${failed} loaded failed failed tmux child pane`);
    gone('●');
    const u2 = pane(2);
    const r = cap();
    expect(calls()).toEqual([LIST, show('●'), set('●'), show(u2), set(u2)]);
    expect(calls().filter((c) => c.includes(failed))).toEqual([]);
    expect(r).toEqual({ code: 0, out: 'capped 1 new pane scope(s)\n', err: '' });
  });

  it('K13 a quoted glob: run from a directory holding a file named tmux-spawn-x.scope, the pattern reaches systemctl unexpanded', () => {
    const cwd = path.join(box.fx.base, 'cwd');
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd, 'tmux-spawn-x.scope'), '');
    const u = pane(1);
    const r = cap(cwd);
    expect(calls()).toEqual([LIST, show(u), set(u)]);
    expect(r).toEqual({ code: 0, out: 'capped 1 new pane scope(s)\n', err: '' });
  });
});

// Effortless install wave 2: the three limits are the pane scope's settings, read through the installed settings library.
describe('the cap reads its three limits through the installed settings library (effortless install wave 2)', () => {
  const box = makePaneScopeBox({ honourPattern: true });
  const { unitName, listLine, calls } = box;
  const pane = (n: number): string => { const u = unitName(n); listLine(`  ${u} loaded active running tmux child pane`); return u; };
  const LIB_DEST = (): string => path.join(box.fx.home, '.local', 'libexec', 'ccrc', 'ccrc-settings.sh');
  const installLibrary = (): void => {
    fs.mkdirSync(path.dirname(LIB_DEST()), { recursive: true });
    fs.copyFileSync(path.join(REPO, 'ccd', 'lib', 'ccrc-settings.sh'), LIB_DEST());
  };
  const plant = (name: 'sized.env' | 'ccrc.env', text: string): void => {
    fs.mkdirSync(path.join(box.fx.home, '.ccrc'), { recursive: true });
    fs.writeFileSync(path.join(box.fx.home, '.ccrc', name), text);
  };
  const SIZED = 'CCRC_PANE_SCOPE_MEMORY_HIGH=1G\nCCRC_PANE_SCOPE_MEMORY_MAX=2G\nCCRC_PANE_SCOPE_SWAP_MAX=512M\n';
  const SIZED_SET = setOf({ high: '1G', max: '2G', swap: '512M' });
  /** One uncapped pane, one tick; the argv of its set-property and the tick's whole answer. */
  const tick = (): { set: string | undefined; r: { code: number; out: string; err: string } } => {
    const u = pane(1);
    const r = box.runScript(CAP, {});
    return { set: calls().find((c) => c.startsWith(`--user set-property --runtime ${u} `)), r };
  };
  const SILENT_ONE = { code: 0, out: 'capped 1 new pane scope(s)\n', err: '' };

  it('K14 the library is absent from the fixture HOME: the built-in values are set, the tick is silent and ends rc 0 (a planted sized.env is not read without it)', () => {
    plant('sized.env', SIZED);
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), SET));
    expect(r).toEqual(SILENT_ONE);
  });

  it('K15 the library is there and nothing names the keys: the built-in values', () => {
    installLibrary();
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), SET));
    expect(r).toEqual(SILENT_ONE);
  });

  it('K16 the library and a planted sized.env: the sized values are set, and the tick is as silent', () => {
    installLibrary();
    plant('sized.env', SIZED);
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), SIZED_SET));
    expect(r).toEqual(SILENT_ONE);
  });

  it('K17 a ccrc.env pin beats the sized file, key by key', () => {
    installLibrary();
    plant('sized.env', SIZED);
    plant('ccrc.env', 'CCRC_PANE_SCOPE_MEMORY_MAX=3G\n');
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), setOf({ high: '1G', max: '3G', swap: '512M' })));
    expect(r).toEqual(SILENT_ONE);
  });

  // K18, per key: the two guards of each read. The other two keys keep their sized values, so a guard that leaks into a neighbour
  // shows too. A key the reader cannot decide is left unset in the script, and `set -u` ends the tick when the next line expands
  // it, so its fallback is held by the silent rc 0 of the case (`err` empty), not only by the value.
  const KEYS: [string, 'high' | 'max' | 'swap', string][] = [
    ['CCRC_PANE_SCOPE_MEMORY_HIGH', 'high', DEFAULTS.high], ['CCRC_PANE_SCOPE_MEMORY_MAX', 'max', DEFAULTS.max], ['CCRC_PANE_SCOPE_SWAP_MAX', 'swap', DEFAULTS.swap],
  ];
  const sizedWith = (key: string, line: string): string => SIZED.split('\n').filter(Boolean).map((l) => (l.startsWith(`${key}=`) ? line : l)).join('\n') + '\n';
  const expectedWith = (which: 'high' | 'max' | 'swap', builtin: string): string => setWith(unitName(1), setOf({ high: '1G', max: '2G', swap: '512M', [which]: builtin }));

  it.each(KEYS)('K18 %s: a size the slice\'s check refuses (a bare 24, which is bytes) keeps that key\'s built-in and no other', (key, which, builtin) => {
    installLibrary();
    plant('sized.env', SIZED);
    plant('ccrc.env', `${key}=24\n`);
    const { set: s, r } = tick();
    expect(s).toBe(expectedWith(which, builtin));
    expect(r).toEqual(SILENT_ONE);
  });

  it.each(KEYS)('K18 %s: a line the reader cannot decide keeps that key\'s built-in and no other, and the tick stays silent', (key, which, builtin) => {
    installLibrary();
    plant('sized.env', sizedWith(key, `export ${key}=1G`));
    const { set: s, r } = tick();
    expect(s).toBe(expectedWith(which, builtin));
    expect(r).toEqual(SILENT_ONE);
  });

  it('K18 a library from before this change (no _slice_limit_ok) is no library: the built-in values, silent, rc 0, and the sized file is not read', () => {
    fs.mkdirSync(path.dirname(LIB_DEST()), { recursive: true });
    const text = fs.readFileSync(path.join(REPO, 'ccd', 'lib', 'ccrc-settings.sh'), 'utf8');
    const old = text.replace(/^_slice_limit_ok\(\) \{[^\n]*\n[\s\S]*?\n\}\n/m, '');
    expect(old, 'the copy no longer defines _slice_limit_ok (and still defines _ccrc_knob)').not.toContain('_slice_limit_ok() {');
    expect(old).toContain('_ccrc_knob() {');
    fs.writeFileSync(LIB_DEST(), old);
    plant('sized.env', SIZED);
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), SET));
    expect(r).toEqual(SILENT_ONE);
  });

  it('K19 a library that cannot be read (mode 000) is the absent library: the built-in values, silent, rc 0', () => {
    if (process.getuid?.() === 0) return;   // root reads a mode 000 file: the case has nothing to show
    installLibrary();
    plant('sized.env', SIZED);
    fs.chmodSync(LIB_DEST(), 0o000);
    const { set: s, r } = tick();
    expect(s).toBe(setWith(unitName(1), SET));
    expect(r).toEqual(SILENT_ONE);
  });
});
