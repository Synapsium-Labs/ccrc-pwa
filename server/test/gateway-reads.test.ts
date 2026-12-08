// Kit W4, Task 4 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's two reads, each re-measured at every
// call and never cached. A launch record (`$REG/<id>.launchcred` for a fleet launch, `$REG/kit/run/<hand id>.launchcred` for a hand
// run) and a fleet launch's pin (`$REG/<id>.kitpin`, through the registry's one pin reader). ENOENT is `absent`; every other failure
// and a line that does not parse is `unmeasured` with its own detail; an id outside its grammar is refused before any path is built.
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { FleetIO, MeasuredRead } from '../src/io.js';
import { localIO } from '../src/io.js';
import { readLaunchRecord, readPinFresh } from '../src/kit/gatewayReads.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterAll(removeTmpFixtures);

const REG = '/fixture-home/.cc-sessions';
const DIGEST = createHash('sha256').update('fixture-launch-credential').digest('hex');
const FLEET = { kind: 'fleet' as const, id: 'lane-a-project-a' };
const HAND = { kind: 'hand' as const, id: 'hand-0123456789ab' };

/** A FleetIO whose one read answers from a table of paths, and records every path it was asked. */
const fakeIO = (files: Record<string, MeasuredRead>): Pick<FleetIO, 'readFileMeasured'> & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    readFileMeasured: async (p: string) => {
      asked.push(p);
      return Object.hasOwn(files, p) ? files[p]! : { ok: false, reason: 'absent' };
    },
  };
};
const content = (s: string): MeasuredRead => ({ ok: true, content: s });

const FLEET_PATH = path.join(REG, 'lane-a-project-a.launchcred');
const HAND_PATH = path.join(REG, 'kit', 'run', 'hand-0123456789ab.launchcred');
const PIN_PATH = path.join(REG, 'lane-a-project-a.kitpin');

describe('the launch record read (Kit W4 Task 4)', () => {
  it('reads a valid fleet line at $REG/<id>.launchcred', async () => {
    const io = fakeIO({ [FLEET_PATH]: content(`v=1 digest=${DIGEST} at=1764633600\n`) });
    expect(await readLaunchRecord(io, REG, FLEET)).toEqual({ kind: 'read', value: { v: 1, digest: DIGEST, at: 1764633600, entries: null } });
    expect(io.asked).toEqual([FLEET_PATH]);
  });

  it('reads a valid hand line at $REG/kit/run/<hand id>.launchcred, with its entries', async () => {
    const io = fakeIO({ [HAND_PATH]: content(`v=1 digest=${DIGEST} at=1 entries=ccrc=builtin,ccrc-linear=builtin\n`) });
    expect(await readLaunchRecord(io, REG, HAND)).toEqual({ kind: 'read', value: { v: 1, digest: DIGEST, at: 1, entries: [
      { name: 'ccrc', version: 'builtin', builtin: true }, { name: 'ccrc-linear', version: 'builtin', builtin: false }] } });
    expect(io.asked).toEqual([HAND_PATH]);
  });

  it('answers absent for ENOENT', async () => {
    expect(await readLaunchRecord(fakeIO({}), REG, FLEET)).toEqual({ kind: 'absent' });
    expect(await readLaunchRecord(fakeIO({}), REG, HAND)).toEqual({ kind: 'absent' });
  });

  it('answers unmeasured for an unreadable file, never absent', async () => {
    const r = await readLaunchRecord(fakeIO({ [FLEET_PATH]: { ok: false, reason: 'unreadable' } }), REG, FLEET);
    expect(r).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('could not be read') });
  });

  it('answers unmeasured for a torn line, with a detail of its own', async () => {
    const torn = `v=1 digest=${DIGEST.slice(0, 30)}`;
    const r = await readLaunchRecord(fakeIO({ [FLEET_PATH]: content(torn) }), REG, FLEET);
    expect(r).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('not of its grammar') });
    expect(await readLaunchRecord(fakeIO({ [FLEET_PATH]: content('') }), REG, FLEET)).toMatchObject({ kind: 'unmeasured' });
  });

  it("answers unmeasured for a fleet record that carries entries: a fleet launch's kit is its pin", async () => {
    const r = await readLaunchRecord(fakeIO({ [FLEET_PATH]: content(`v=1 digest=${DIGEST} at=1 entries=ccrc=builtin\n`) }), REG, FLEET);
    expect(r).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('entries') });
  });

  it('refuses a hand id outside ^hand-[0-9a-f]{12}$ before any read', async () => {
    for (const id of ['hand-0123456789ab/../x', '../hand-0123456789ab', 'hand-0123456789a', 'hand-0123456789abc', 'hand-0123456789AB',
      'hand-012345678/ab', '..', '', 'lane-a-project-a']) {
      const io = fakeIO({});
      expect(await readLaunchRecord(io, REG, { kind: 'hand', id }), id).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('grammar') });
      expect(io.asked, id).toEqual([]);
    }
  });

  it('refuses a fleet id outside the registry id grammar before any read', async () => {
    for (const id of ['a/b', '../lane-a', '..', '.hidden', '-flag', '', 'x'.repeat(256)]) {
      const io = fakeIO({});
      expect(await readLaunchRecord(io, REG, { kind: 'fleet', id }), id).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('grammar') });
      expect(io.asked, id).toEqual([]);
    }
  });

  it('re-reads at every call: a new record is seen at once', async () => {
    const files: Record<string, MeasuredRead> = { [FLEET_PATH]: content(`v=1 digest=${DIGEST} at=1\n`) };
    const io = fakeIO(files);
    expect(await readLaunchRecord(io, REG, FLEET)).toMatchObject({ kind: 'read', value: { at: 1 } });
    files[FLEET_PATH] = content(`v=1 digest=${DIGEST} at=2\n`);
    expect(await readLaunchRecord(io, REG, FLEET)).toMatchObject({ kind: 'read', value: { at: 2 } });
    expect(io.asked).toHaveLength(2);
  });
});

describe('the fresh pin read (Kit W4 Task 4)', () => {
  const entries = [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'ccrc-linear', version: 'builtin', builtin: false }];
  const pinLine = `v=1 mode=live role=worker digest=${kitDigestOf(entries)} entries=ccrc=builtin,ccrc-linear=builtin ccrc=- at=1764633600 record=ok\n`;

  it('reads a valid pin through the registry reader', async () => {
    const io = fakeIO({ [PIN_PATH]: content(pinLine) });
    expect(await readPinFresh(io, REG, 'lane-a-project-a')).toEqual({ kind: 'read', value: expect.objectContaining({ mode: 'live', entries }) });
    expect(io.asked).toEqual([PIN_PATH]);
  });

  it('answers absent for ENOENT, unmeasured for an unreadable or malformed pin', async () => {
    expect(await readPinFresh(fakeIO({}), REG, 'lane-a-project-a')).toEqual({ kind: 'absent' });
    expect(await readPinFresh(fakeIO({ [PIN_PATH]: { ok: false, reason: 'unreadable' } }), REG, 'lane-a-project-a'))
      .toEqual({ kind: 'unmeasured', detail: expect.stringContaining('could not be read') });
    expect(await readPinFresh(fakeIO({ [PIN_PATH]: content('v=1 mode=live') }), REG, 'lane-a-project-a'))
      .toEqual({ kind: 'unmeasured', detail: expect.stringContaining('not of its grammar') });
  });

  it('refuses an id outside the registry id grammar before any read', async () => {
    for (const id of ['a/b', '../x', '..', '.hidden', '-flag', '']) {
      const io = fakeIO({});
      expect(await readPinFresh(io, REG, id), id).toEqual({ kind: 'unmeasured', detail: expect.stringContaining('grammar') });
      expect(io.asked, id).toEqual([]);
    }
  });
});

describe('the reads over the local adapter, on a fixture directory (Kit W4 Task 4)', () => {
  it('ENOENT is absent, EACCES is unmeasured, a file is read', async () => {
    const reg = mkTmp('gateway-reads-');
    expect(await readLaunchRecord(localIO, reg, FLEET)).toEqual({ kind: 'absent' });
    mkdirSync(path.join(reg, 'kit', 'run'), { recursive: true });
    writeFileSync(path.join(reg, 'kit', 'run', `${HAND.id}.launchcred`), `v=1 digest=${DIGEST} at=1\n`);
    expect(await readLaunchRecord(localIO, reg, HAND)).toMatchObject({ kind: 'read', value: { digest: DIGEST } });
    const f = path.join(reg, `${FLEET.id}.launchcred`);
    writeFileSync(f, `v=1 digest=${DIGEST} at=1\n`);
    chmodSync(f, 0o000);
    // Root reads a 0000 file; the case says nothing there.
    if (process.getuid?.() !== 0) expect(await readLaunchRecord(localIO, reg, FLEET)).toMatchObject({ kind: 'unmeasured' });
    chmodSync(f, 0o600);
  });
});
