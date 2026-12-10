// Temp-root cleanup spec 2026-12-02 §7, the operator's ruling of 2026-12-10: a confirmed
// Live clears the stop's BOX latch too, so the operator never needs a terminal. The decider (`collectNewClassBoxClear`, L1)
// composes the clear only for a latch it measured, on a box that advertises the form; the act
// (`clearCollectNewClassBoxLatch`, L4) reads the latch's bytes, hashes them, and runs `ws-collect --expect <digest>
// --newclass-stop` and nothing else. The route's half is in `collect-lane-route.test.ts`. No ccd runs here.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  COLLECT_NEW_CLASS_BOX_LATCH, collectNewClassBoxClear, collectNewClassItemOf,
} from '../src/collectNewClassStop.js';
import { clearCollectNewClassBoxLatch } from '../src/collectNewClassStopLane.js';
import { CCD_ARGV, COLLECT_NEWCLASS_STOP_CAP, ccdCan } from '../src/ccdargv.js';
import type { CcdArgv } from '../src/ccdargv.js';
import type { CcdResult } from '../src/coord/ports.js';
import type { FleetIO } from '../src/io.js';

afterEach(() => { vi.restoreAllMocks(); });

const BODY = '1790000000 /fixture/.cc-tmp/demo-quiet-mesa/pkg/.git\n';
const DIGEST = createHash('sha256').update(BODY).digest('hex');
const REG = '/fixture/.cc-sessions';
const ok: CcdResult = { ok: true, ran: true, stdout: '{"newclassStop":"cleared"}\n', stderr: '', killed: false, signal: null };

describe('collectNewClassBoxClear (L1)', () => {
  it('composes the clear only for a measured latch on a box that can clear it', () => {
    expect(collectNewClassBoxClear({ kind: 'bytes', digest: DIGEST }, true)).toEqual({ kind: 'clear', digest: DIGEST });
    expect(collectNewClassBoxClear({ kind: 'absent' }, true)).toEqual({ kind: 'none' });
    expect(collectNewClassBoxClear({ kind: 'absent' }, false)).toEqual({ kind: 'none' });
    expect(collectNewClassBoxClear({ kind: 'bytes', digest: DIGEST }, false).kind).toBe('cannot');
    expect(collectNewClassBoxClear({ kind: 'unreadable', detail: 'too large' }, true).kind).toBe('cannot');
  });
});

describe('the argv', () => {
  it('rides the collector verb’s granted prefix, its digest leading, behind its own capability', () => {
    expect([...CCD_ARGV.wsCollectNewClassStop(DIGEST)]).toEqual(['ws-collect', '--expect', DIGEST, '--newclass-stop']);
    expect(() => CCD_ARGV.wsCollectNewClassStop('A'.repeat(64))).toThrow();
    expect(() => CCD_ARGV.wsCollectNewClassStop('--session')).toThrow();
    const state = (v: string[]) => ({ ccdVerbs: v });
    expect(ccdCan(state(['ws-collect', 'collect-v1']), 'wsCollectNewClassStop')).toBe(false);
    expect(ccdCan(state(['ws-collect', COLLECT_NEWCLASS_STOP_CAP]), 'wsCollectNewClassStop')).toBe(true);
    expect(ccdCan(undefined, 'wsCollectNewClassStop')).toBe(false);
  });
});

describe('clearCollectNewClassBoxLatch (L4)', () => {
  const rig = (read: Awaited<ReturnType<FleetIO['readFileB64Measured']>>, caps: string[] = ['ws-collect', COLLECT_NEWCLASS_STOP_CAP],
    answer: CcdResult = ok) => {
    const asked: string[] = [];
    const sent: CcdArgv[] = [];
    const io = { readFileB64Measured: async (p: string) => { asked.push(p); return read; } };
    const runCcd = async (a: CcdArgv): Promise<CcdResult> => { sent.push(a); return answer; };
    const warns: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((m: unknown) => { warns.push(String(m)); });
    return { asked, sent, warns,
      go: () => clearCollectNewClassBoxLatch({ io, registryDir: REG, runCcd, fleetState: { ccdVerbs: caps } }) };
  };
  const bytes = { ok: true as const, dataB64: Buffer.from(BODY).toString('base64') };

  it('hashes the latch’s bytes and sends that digest, reading the registry’s latch and nothing else', async () => {
    const r = rig(bytes);
    await r.go();
    expect(r.asked).toEqual([path.join(REG, COLLECT_NEW_CLASS_BOX_LATCH)]);
    expect(r.sent.map((a) => [...a])).toEqual([['ws-collect', '--expect', DIGEST, '--newclass-stop']]);
    expect(r.warns).toEqual([]);
  });

  it('an absent latch sends nothing and says nothing', async () => {
    const r = rig({ ok: false, reason: 'absent' });
    await r.go();
    expect(r.sent).toEqual([]);
    expect(r.warns).toEqual([]);
  });

  it('an unreadable latch, or a box without the form, sends nothing and says why', async () => {
    for (const make of [() => rig({ ok: false, reason: 'unreadable' }), () => rig(bytes, ['ws-collect', 'collect-v1']),
      () => rig({ ok: false, reason: 'too-large', size: 9_999_999 })]) {
      vi.restoreAllMocks();
      const r = make();
      await r.go();
      expect(r.sent).toEqual([]);
      expect(r.warns.some((w) => w.startsWith('ccrc-server:') && w.includes('fleet box'))).toBe(true);
    }
  });

  it('a refused or failed clear is said, never thrown', async () => {
    const refused: CcdResult = { ok: false, ran: true, stdout: '{"newclassStop":"refused","detail":"x"}\n', stderr: '',
      killed: false, signal: null };
    const r = rig(bytes, undefined, refused);
    await expect(r.go()).resolves.toBeUndefined();
    expect(r.warns.some((w) => w.includes('could not be cleared'))).toBe(true);
  });
});

describe('the item says Live clears both stops', () => {
  it('names the fleet box’s stop as cleared by Live, and no terminal', () => {
    const item = collectNewClassItemOf(['a cause']);
    const text = item.how?.join(' ') ?? '';
    expect(text).toContain('clears both');
    expect(text).not.toMatch(/by hand/);
  });
});
