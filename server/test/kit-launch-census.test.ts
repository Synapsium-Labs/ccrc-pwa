// Kit W3 PR B, Task 1: the launch census adapter, `readLaunchCensus` (server/src/kit/launchCensus.ts). A fake `RunCcd` answers;
// nothing runs ccd. The gate, the run and the failure words are `readCensusVerb`'s, shared with the home census and held by
// `kit-home-census.test.ts`; here, that the launch reader asks its own row and argv, and its strict, field-by-field shape check.
import { describe, it, expect } from 'vitest';
import { launchLineFault, readLaunchCensus } from '../src/kit/launchCensus.js';
import { CCD_ARGV, KIT_HOMES_CAP, KIT_LAUNCHES_CAP, type CcdArgv } from '../src/ccdargv.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import type { LaunchCensusEntry } from '../../shared/kit.js';

const CAPS = { ccdVerbs: ['caps', KIT_LAUNCHES_CAP] };
const good = (): LaunchCensusEntry => ({
  id: 'lane-a-project-a', entries: [{ name: 'ccrc', version: 'builtin' }, { name: 'pkg-a', version: '1.0.0' }], record: null,
  settings: { state: 'read', hooks: [{ event: 'Stop', fingerprint: '0123456789ab' }], statusLine: true, envKeys: 2 },
});
const lineOf = (launches: unknown): Record<string, unknown> => ({ v: 1, verb: 'kit-launches', ok: true, launches });
const ran = (stdout: string, over: Partial<{ ok: boolean; stderr: string }> = {}): CcdResult =>
  ({ ran: true, ok: over.ok ?? true, stdout, stderr: over.stderr ?? '', killed: false, signal: null });
const runner = (res: CcdResult, seen: CcdArgv[] = []): RunCcd => async (argv) => { seen.push(argv); return res; };

describe('readLaunchCensus', () => {
  it('reads the line through kitLaunches\' own argv, behind kit-launches-v1', async () => {
    const seen: CcdArgv[] = [];
    const line = lineOf([good(), { ...good(), id: 'lane-b-project-a', record: 'lane-env-unreadable', settings: { state: 'absent', hooks: [], statusLine: false, envKeys: 0 } }]);
    expect(await readLaunchCensus(runner(ran(JSON.stringify(line)), seen), CAPS)).toEqual({ kind: 'read', line });
    expect(seen).toEqual([CCD_ARGV.kitLaunches()]);
    expect([...CCD_ARGV.kitLaunches()]).toEqual(['kit-launches', '--all']);
  });

  it('caps never measured is unreadable caps-unmeasured; a ccd with only the home census is ccd-too-old; neither runs ccd', async () => {
    const seen: CcdArgv[] = [];
    expect(await readLaunchCensus(runner(ran('{}'), seen), { ccdVerbs: null })).toEqual({ kind: 'unreadable', detail: 'caps-unmeasured' });
    expect(await readLaunchCensus(runner(ran('{}'), seen), { ccdVerbs: ['caps', KIT_HOMES_CAP] })).toEqual({ kind: 'ccd-too-old' });
    expect(seen).toEqual([]);
  });

  it('a failed run, empty output and output that is not JSON are each their own detail', async () => {
    expect(await readLaunchCensus(runner(ran('', { ok: false, stderr: 'boom' })), CAPS)).toEqual({ kind: 'unreadable', detail: 'ccd-failed: boom' });
    expect(await readLaunchCensus(runner(ran('  ')), CAPS)).toEqual({ kind: 'unreadable', detail: 'empty-output' });
    expect(await readLaunchCensus(runner(ran('nope')), CAPS)).toEqual({ kind: 'unreadable', detail: 'not-json' });
  });

  it.each([
    ['the home census line', { v: 1, verb: 'kit-homes', ok: true, homes: [] }, 'shape: field verb'],
    ['no launches list', { v: 1, verb: 'kit-launches', ok: true }, 'shape: field launches'],
    ['an empty id', lineOf([{ ...good(), id: '' }]), 'shape: launches[0] field id'],
    ['an entry with no version', lineOf([{ ...good(), entries: [{ name: 'ccrc' }] }]), 'shape: launches[0] field entries'],
    ['a record that is a number', lineOf([{ ...good(), record: 1 }]), 'shape: launches[0] field record'],
    ['an unknown settings state', lineOf([{ ...good(), settings: { ...good().settings, state: 'fine' } }]), 'shape: launches[0] field settings.state'],
    ['a hook with no fingerprint', lineOf([{ ...good(), settings: { ...good().settings, hooks: [{ event: 'Stop' }] } }]), 'shape: launches[0] field settings.hooks'],
    ['a status line that is not a boolean', lineOf([{ ...good(), settings: { ...good().settings, statusLine: 'yes' } }]), 'shape: launches[0] field settings.statusLine'],
    ['a negative env key count', lineOf([{ ...good(), settings: { ...good().settings, envKeys: -1 } }]), 'shape: launches[0] field settings.envKeys'],
    ['a second launch that is broken', lineOf([good(), 'x']), 'shape: launches[1] is not an object'],
  ])('%s makes the whole line unreadable, naming the field', async (_w, line, detail) => {
    expect(launchLineFault(line)).toBe(detail);
    expect(await readLaunchCensus(runner(ran(JSON.stringify(line))), CAPS)).toEqual({ kind: 'unreadable', detail });
  });

  it('an unknown extra field is kept (additive wire)', async () => {
    const line = lineOf([{ ...good(), later: 1 }]);
    expect(await readLaunchCensus(runner(ran(JSON.stringify(line))), CAPS)).toEqual({ kind: 'read', line });
  });
});
