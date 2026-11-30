// Kit W1, Task A7: the census adapter. A fake `RunCcd` answers; nothing runs ccd. Every rule of `readHomeCensus` has a case
// that goes red without it: the cap gate, unmeasured caps, the exit and stdout answers, and the strict, field-by-field
// shape check that never folds a half-read census into a smaller one.
import { describe, it, expect } from 'vitest';
import { readHomeCensus } from '../src/kit/homeCensus.js';
import { CCD_ARGV, KIT_HOMES_CAP, type CcdArgv } from '../src/ccdargv.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import { CENSUS_PARTS, type CensusHome, type CensusLine } from '../../shared/kit.js';

const CAPS = { ccdVerbs: ['caps', KIT_HOMES_CAP] };
const ALL_READ = Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'read'])) as CensusHome['parts'];

const goodHome = (): CensusHome => ({
  account: 'acct-a',
  state: 'read',
  detail: null,
  parts: { ...ALL_READ },
  enabledPlugins: { 'pkg-a@market-a': true, 'pkg-b@market-a': false },
  installedPlugins: [
    { key: 'pkg-a@market-a', version: '1.0.0', parts: { skills: ['skill-one'], agents: ['agent-one'], mcpServers: ['mcp-one'], hookEvents: ['Stop'] } },
    { key: 'pkg-b@market-a', version: '2.1.0', parts: 'unreadable' },
  ],
  marketplaces: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a' }],
  skills: ['skill-x'],
  agents: ['agent-x'],
  mcpServers: ['mcp-x'],
  hooks: [{ event: 'SessionStart', fingerprint: '0123456789ab' }],
});
const unreadableHome = (): CensusHome => ({
  account: 'acct-b', state: 'unreadable', detail: 'home-missing',
  parts: { ...ALL_READ }, enabledPlugins: {}, installedPlugins: [], marketplaces: [], skills: [], agents: [], mcpServers: [], hooks: [],
});
const lineOf = (homes: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ v: 1, verb: 'kit-homes', ok: true, homes, ...extra });

const ran = (stdout: string, over: Partial<{ ok: boolean; stderr: string }> = {}): CcdResult => ({
  ran: true, ok: over.ok ?? true, stdout, stderr: over.stderr ?? '', killed: false, signal: null,
});
const runner = (res: CcdResult | (() => Promise<CcdResult>), seen: CcdArgv[] = []): RunCcd => async (argv) => {
  seen.push(argv);
  return typeof res === 'function' ? res() : res;
};
const lineRunner = (line: unknown): RunCcd => runner(ran(`${JSON.stringify(line)}\n`));

/** A homes list where the first home is mutated by `edit`. */
const withBad = (edit: (h: Record<string, unknown>) => void): Record<string, unknown> => {
  const h = goodHome() as unknown as Record<string, unknown>;
  edit(h);
  return lineOf([h]);
};

describe('readHomeCensus: the verb and its gate', () => {
  it('runs the one read-only argv and returns the parsed line, whole', async () => {
    const seen: CcdArgv[] = [];
    const line = lineOf([goodHome(), unreadableHome()]);
    const r = await readHomeCensus(runner(ran(JSON.stringify(line)), seen), CAPS);
    expect(r).toEqual({ kind: 'read', line: line as unknown as CensusLine });
    expect(seen).toEqual([CCD_ARGV.kitHomes()]);
  });

  it('answers ccd-too-old, and never runs ccd, when the measured verbs lack the cap word', async () => {
    const seen: CcdArgv[] = [];
    const r = await readHomeCensus(runner(ran('{}'), seen), { ccdVerbs: ['caps'] });
    expect(r).toEqual({ kind: 'ccd-too-old' });
    expect(seen).toEqual([]);
  });

  it('answers unreadable caps-unmeasured, not ccd-too-old, when the verbs were never measured', async () => {
    const seen: CcdArgv[] = [];
    for (const state of [undefined, { ccdVerbs: null }]) {
      expect(await readHomeCensus(runner(ran('{}'), seen), state)).toEqual({ kind: 'unreadable', detail: 'caps-unmeasured' });
    }
    expect(seen).toEqual([]);
  });
});

describe('readHomeCensus: what ccd answered', () => {
  it('a non-zero exit is unreadable with the verb\'s stderr, never a read', async () => {
    const r = await readHomeCensus(runner(ran('', { ok: false, stderr: 'ccd: kit-homes: no roster' })), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: expect.stringContaining('no roster') });
    expect(r.kind).toBe('unreadable');
  });

  it('a ccd that did not run is unreadable, carrying the runner\'s words', async () => {
    const res: CcdResult = { ran: false, ok: false, stdout: '', stderr: 'agent link down', killed: false, signal: null } as unknown as CcdResult;
    const r = await readHomeCensus(runner(res), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: expect.stringContaining('agent link down') });
  });

  it('empty stdout is unreadable', async () => {
    expect(await readHomeCensus(runner(ran('  \n')), CAPS)).toEqual({ kind: 'unreadable', detail: 'empty-output' });
  });

  it('a line that is not JSON is unreadable', async () => {
    const r = await readHomeCensus(runner(ran('not json at all\n')), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: 'not-json' });
  });

  it('JSON that is not the census line (wrong verb, v, ok, or homes) is unreadable', async () => {
    for (const bad of [[], null, 'x', lineOf([], { verb: 'other' }), lineOf([], { v: 2 }), lineOf([], { ok: false }), { v: 1, verb: 'kit-homes', ok: true }, lineOf('x')]) {
      const r = await readHomeCensus(lineRunner(bad), CAPS);
      expect(r.kind, JSON.stringify(bad)).toBe('unreadable');
    }
  });

  it('a runner that throws or rejects is unreadable with its message, never a throw', async () => {
    const sync: RunCcd = () => { throw new Error('boom-sync'); };
    const async_: RunCcd = () => Promise.reject(new Error('boom-async'));
    expect(await readHomeCensus(sync, CAPS)).toEqual({ kind: 'unreadable', detail: expect.stringContaining('boom-sync') });
    expect(await readHomeCensus(async_, CAPS)).toEqual({ kind: 'unreadable', detail: expect.stringContaining('boom-async') });
  });
});

describe('readHomeCensus: the shape check is strict and names the account and field', () => {
  const unreadableWith = async (line: unknown, ...words: string[]): Promise<void> => {
    const r = await readHomeCensus(lineRunner(line), CAPS);
    expect(r.kind).toBe('unreadable');
    if (r.kind === 'unreadable') for (const w of words) expect(r.detail).toContain(w);
  };

  it('enabledPlugins that is a string is unreadable, naming acct-a and the field', async () => {
    await unreadableWith(withBad((h) => { h.enabledPlugins = 'x'; }), 'acct-a', 'enabledPlugins');
  });
  it('enabledPlugins with a non-boolean value is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.enabledPlugins = { 'pkg-a@market-a': 'yes' }; }), 'acct-a', 'enabledPlugins');
  });
  it('a list holding a non-string is unreadable (skills, agents, mcpServers)', async () => {
    for (const f of ['skills', 'agents', 'mcpServers']) {
      await unreadableWith(withBad((h) => { h[f] = ['ok', 3]; }), 'acct-a', f);
    }
  });
  it('a missing known field is unreadable (every home field)', async () => {
    for (const f of ['account', 'state', 'detail', 'parts', 'enabledPlugins', 'installedPlugins', 'marketplaces', 'skills', 'agents', 'mcpServers', 'hooks']) {
      const r = await readHomeCensus(lineRunner(withBad((h) => { delete h[f]; })), CAPS);
      expect(r.kind, f).toBe('unreadable');
    }
  });
  it('a detail that is neither string nor null is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.detail = 4; }), 'acct-a', 'detail');
  });
  it('a state outside read/unreadable is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.state = 'weird'; }), 'acct-a', 'state');
  });
  it('parts missing a key, or holding an unknown state, is unreadable', async () => {
    await unreadableWith(withBad((h) => { const p = { ...ALL_READ } as Record<string, string>; delete p.userConfig; h.parts = p; }), 'acct-a', 'parts.userConfig');
    await unreadableWith(withBad((h) => { h.parts = { ...ALL_READ, skills: 'empty' }; }), 'acct-a', 'parts.skills');
  });
  it('every CensusPartState word passes: read, malformed, absent, unreadable', async () => {
    const parts = { ...ALL_READ, settings: 'malformed', skills: 'absent', agents: 'unreadable' };
    const r = await readHomeCensus(lineRunner(withBad((h) => { h.parts = parts; })), CAPS);
    expect(r.kind).toBe('read');
  });
  it('an installed plugin with a bad key, version or parts is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.installedPlugins = [{ key: 1, version: '1', parts: 'unreadable' }]; }), 'acct-a', 'installedPlugins');
    await unreadableWith(withBad((h) => { h.installedPlugins = [{ key: 'k', version: null, parts: 'unreadable' }]; }), 'acct-a', 'installedPlugins');
    await unreadableWith(withBad((h) => { h.installedPlugins = [{ key: 'k', version: '1', parts: 'empty' }]; }), 'acct-a', 'installedPlugins');
    await unreadableWith(withBad((h) => { h.installedPlugins = [{ key: 'k', version: '1', parts: { skills: [], agents: [], mcpServers: [] } }]; }), 'acct-a', 'installedPlugins');
    await unreadableWith(withBad((h) => { h.installedPlugins = [{ key: 'k', version: '1', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [1] } }]; }), 'acct-a', 'installedPlugins');
  });
  it('a marketplace whose kind is outside KIT_SOURCE_KINDS, or whose name is not a string, is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.marketplaces = [{ name: 'm', kind: 'ftp', location: 'x' }]; }), 'acct-a', 'marketplaces');
    await unreadableWith(withBad((h) => { h.marketplaces = [{ name: 3, kind: 'git', location: 'x' }]; }), 'acct-a', 'marketplaces');
    await unreadableWith(withBad((h) => { h.marketplaces = [{ name: 'm', kind: 'git' }]; }), 'acct-a', 'marketplaces');
  });
  it('ccrcSkills that is not a string list makes the whole line unreadable, naming the account and field', async () => {
    for (const bad of ['ccrc-worker', ['ok', 3], null, {}]) {
      await unreadableWith(withBad((h) => { h.ccrcSkills = bad; }), 'acct-a', 'ccrcSkills');
    }
  });
  it('a hook with a non-string event or fingerprint is unreadable', async () => {
    await unreadableWith(withBad((h) => { h.hooks = [{ event: 'Stop', fingerprint: 12 }]; }), 'acct-a', 'hooks');
    await unreadableWith(withBad((h) => { h.hooks = [{ event: null, fingerprint: 'ab' }]; }), 'acct-a', 'hooks');
  });
  it('one bad home makes the whole line unreadable: the good home is not returned alone', async () => {
    const bad = goodHome() as unknown as Record<string, unknown>;
    bad.account = 'acct-z';
    bad.skills = 'x';
    const r = await readHomeCensus(lineRunner(lineOf([goodHome(), bad])), CAPS);
    expect(r.kind).toBe('unreadable');
    if (r.kind === 'unreadable') expect(r.detail).toContain('acct-z');
  });
  it('a home with no readable account is named by its position', async () => {
    const r = await readHomeCensus(lineRunner(lineOf([{ state: 'read' }])), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: expect.stringContaining('homes[0]') });
  });
});

describe('readHomeCensus: what passes through untouched', () => {
  it('a home the verb itself called unreadable passes as is, carrying the full CensusHome shape', async () => {
    const full = { ...unreadableHome(), parts: Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'unreadable'])) };
    const r = await readHomeCensus(lineRunner(lineOf([goodHome(), full])), CAPS);
    expect(r).toEqual({ kind: 'read', line: lineOf([goodHome(), full]) as unknown as CensusLine });
  });
  it('a bare unreadable home (account, state and detail only) is a bad line naming its first missing field, never a cast', async () => {
    const bare = { account: 'acct-b', state: 'unreadable', detail: 'home-missing' };
    const r = await readHomeCensus(lineRunner(lineOf([goodHome(), bare])), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: expect.stringContaining('acct-b field parts') });
  });
  it('every home field of an unreadable home is required too', async () => {
    for (const f of ['parts', 'enabledPlugins', 'installedPlugins', 'marketplaces', 'skills', 'agents', 'mcpServers', 'hooks']) {
      const h = unreadableHome() as unknown as Record<string, unknown>;
      delete h[f];
      expect((await readHomeCensus(lineRunner(lineOf([h])), CAPS)).kind, f).toBe('unreadable');
    }
  });
  it('an unreadable home with a non-string detail is still a bad line', async () => {
    const r = await readHomeCensus(lineRunner(lineOf([{ account: 'acct-b', state: 'unreadable', detail: 9 }])), CAPS);
    expect(r.kind).toBe('unreadable');
  });
  it('an unknown extra field on the line, a home, a plugin or a hook is tolerated and kept (additive wire)', async () => {
    const h = goodHome() as unknown as Record<string, unknown>;
    h.futureField = { a: 1 };
    (h.installedPlugins as Record<string, unknown>[])[0]!.extra = true;
    (h.hooks as Record<string, unknown>[])[0]!.extra = 'x';
    const line = lineOf([h], { newTop: 1 });
    expect(await readHomeCensus(lineRunner(line), CAPS)).toEqual({ kind: 'read', line: line as unknown as CensusLine });
  });
  it('ccrcSkills: present as a string list it passes through; absent (an older ccd) is read and stays absent', async () => {
    const withIt = withBad((h) => { h.ccrcSkills = ['ccrc-worker']; });
    expect(await readHomeCensus(lineRunner(withIt), CAPS)).toEqual({ kind: 'read', line: withIt as unknown as CensusLine });
    const without = lineOf([goodHome()]);
    const r = await readHomeCensus(lineRunner(without), CAPS);
    expect(r.kind).toBe('read');
    if (r.kind === 'read') expect(r.line.homes[0]!.ccrcSkills).toBeUndefined();
  });
  it.each([
    ['absent', { state: 'absent' }],
    ['unreadable', { state: 'unreadable' }],
    ['read', { state: 'read', version: '0123456789ab', skills: ['ccrc-worker', 'graphify'] }],
    ['read with no skills named', { state: 'read', version: '0123456789ab', skills: [] }],
  ])('ccrcPackage (Kit W2): the %s shape passes through, and a line without it is read', async (_n, pkg) => {
    const line = lineOf([goodHome()], { ccrcPackage: pkg });
    expect(await readHomeCensus(lineRunner(line), CAPS)).toEqual({ kind: 'read', line: line as unknown as CensusLine });
    const without = lineOf([goodHome()]);
    const r = await readHomeCensus(lineRunner(without), CAPS);
    expect(r.kind).toBe('read');
    if (r.kind === 'read') expect(r.line.ccrcPackage).toBeUndefined();
  });
  it('ccrcPackage that is not one of its three shapes makes the line unreadable (shape: field ccrcPackage)', async () => {
    const bad: unknown[] = [
      { state: 'read', version: 'a'.repeat(64), skills: [] },
      { state: 'read', version: '0123456789ab' },
      { state: 'read', version: '0123456789ab', skills: ['ok', 3] },
      { state: 'read', skills: [] },
      { state: 'stale' },
      { version: '0123456789ab', skills: [] },
      'absent',
      null,
    ];
    for (const pkg of bad) {
      const r = await readHomeCensus(lineRunner(lineOf([goodHome()], { ccrcPackage: pkg })), CAPS);
      expect(r, JSON.stringify(pkg)).toEqual({ kind: 'unreadable', detail: 'shape: field ccrcPackage' });
    }
  });
  it('an empty home list is a read census of no homes, not unreadable', async () => {
    expect(await readHomeCensus(lineRunner(lineOf([])), CAPS)).toEqual({ kind: 'read', line: lineOf([]) as unknown as CensusLine });
  });
  it('a trailing newline after the one JSON line is fine', async () => {
    const r = await readHomeCensus(runner(ran(`${JSON.stringify(lineOf([goodHome()]))}\n`)), CAPS);
    expect(r.kind).toBe('read');
  });
});
