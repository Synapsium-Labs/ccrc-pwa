// Temp-root cleanup (spec 2026-12-02 §5.1, D-TBD-temp-cleanup-server-paths): a child `ws-add` mints its temp root as
// `~/.cc-tmp/<id>+<inc>` and records `<inc>` in `$REG/<id>.tmpinc`. The server's two readers of a child's temp root
// learn it BEFORE any ccd writes it, each through one reader:
// - the registry reads `.tmpinc` (`tmpIncOf`), and the approval guard's roots (`rootsForChild`) name the incarnation
//   root, the flat `<id>` when no `.tmpinc` stands, and NO temp root when the field names none or will not read;
// - the journal reads a reclaim line's `meas.tmpInc` (`LifecycleMeas.tmpInc`), and the kept-leaf item names that root
//   and ends its temp-root half on a collection of THAT name, the flat `<id>` when the key is absent.
// `childTmpRootName` is the one composer of the name. Absence is always today's `<id>` path, never an error.
import { describe, it, expect } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { localIO, type MeasuredRead } from '../src/io.js';
import { isCleanRecord, readSessionRecord, tmpIncOf, type SessionRecord } from '../src/registry.js';
import { rootsForChild } from '../src/coord/approvalguard.js';
import { parseJournalLine, reviveMeas } from '../src/coord/journalparse.js';
import {
  childReclaimLeafEndIds, childReclaimLeafKept, childTmpRootName,
  type ChildReclaimLeafEndRow, type ChildReclaimLeafSourceRow,
} from '../src/childReclaimSweep.js';
import { seedRoster } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const ID = 'project-a-quiet-basin';
const HOME = '/home/fleet';
const WT = '/home/fleet/projects/project-a/quiet-basin';
const CHILD_ROW = { id: ID, workdir: WT, child: { kind: 'child', runId: 7 } } as const;
const read = (content: string): MeasuredRead => ({ ok: true, content } as MeasuredRead);
const failed = (reason: string): MeasuredRead => ({ ok: false, reason } as unknown as MeasuredRead);

describe('childTmpRootName: the one composer of a row\'s temp-root name', () => {
  it('no incarnation is the flat `<id>` (a row made before incarnations, or an older ccd\'s line)', () => {
    expect(childTmpRootName(ID, null)).toBe(ID);
  });
  it('an `<inc>` of 4 base36 characters is `<id>+<inc>`', () => {
    expect(childTmpRootName(ID, 'a1b2')).toBe(`${ID}+a1b2`);
    expect(childTmpRootName(ID, '0zz9')).toBe(`${ID}+0zz9`);
  });
  it('anything else names no root: ccd\'s `unminted`, a torn, padded, upper-case or path-bearing value', () => {
    for (const v of ['unminted', '', 'a1b', 'a1b2c', 'A1B2', ' a1b', 'a1/2', '../x', 'a1b2\n', '-']) {
      expect(childTmpRootName(ID, v), JSON.stringify(v)).toBeNull();
    }
  });
});

describe('tmpIncOf, the registry\'s one reader of `$REG/<id>.tmpinc`', () => {
  it('an unlisted field, or one gone before the read, is no field', () => {
    expect(tmpIncOf(null)).toBeNull();
    expect(tmpIncOf(failed('absent'))).toBeNull();
  });
  it('a read keeps its text, whatever it says: the composer judges it', () => {
    expect(tmpIncOf(read('a1b2'))).toEqual({ kind: 'read', text: 'a1b2' });
    expect(tmpIncOf(read('unminted'))).toEqual({ kind: 'read', text: 'unminted' });
  });
  it('a read that failed is unreadable, never no field', () => {
    expect(tmpIncOf(failed('unreadable'))).toEqual({ kind: 'unreadable' });
  });

  const fixture = (): { reg: string; record: () => Promise<SessionRecord> } => {
    const home = mkTmp('ccrc-tmpinc-');
    seedRoster(home);
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: WT, uuid: `u-${ID}`, started: '1', child: '7' })) {
      writeFileSync(path.join(reg, `${ID}.${k}`), v);
    }
    return { reg, record: async () => {
      const r = await readSessionRecord(localIO, loadConfig({ CCRC_HOME: home }), ID);
      if (r.kind !== 'found') throw new Error(`fixture row not found: ${r.kind}`);
      return r.record;
    } };
  };

  it('the record carries the field when listed, as ccd wrote it less its newline; a failed read is not clean', async () => {
    const f = fixture();
    const none = await f.record();
    expect(none.tmpInc).toBeUndefined();
    expect(isCleanRecord(none)).toBe(true);
    writeFileSync(path.join(f.reg, `${ID}.tmpinc`), 'a1b2\n');
    const minted = await f.record();
    expect(minted.tmpInc).toEqual({ kind: 'read', text: 'a1b2' });
    expect(isCleanRecord(minted)).toBe(true);
    expect(rootsForChild(minted, HOME)?.tmpRoot).toBe(`${HOME}/.cc-tmp/${ID}+a1b2`);
    rmSync(path.join(f.reg, `${ID}.tmpinc`));
    mkdirSync(path.join(f.reg, `${ID}.tmpinc`));   // listed, and its read fails
    const bad = await f.record();
    expect(bad.tmpInc).toEqual({ kind: 'unreadable' });
    expect(isCleanRecord(bad)).toBe(false);
    expect(rootsForChild(bad, HOME)?.tmpRoot).toBeNull();
  });
});

describe('rootsForChild: the child\'s own temp root is its incarnation\'s', () => {
  it('no `.tmpinc`: the flat `~/.cc-tmp/<id>`, as before incarnations', () => {
    expect(rootsForChild(CHILD_ROW, HOME)?.tmpRoot).toBe(`${HOME}/.cc-tmp/${ID}`);
  });
  it('a minted `<inc>`: `~/.cc-tmp/<id>+<inc>`, and the flat root is no root of this child', () => {
    expect(rootsForChild({ ...CHILD_ROW, tmpInc: { kind: 'read', text: 'a1b2' } }, HOME)).toEqual({
      worktree: WT, tmpRoot: `${HOME}/.cc-tmp/${ID}+a1b2`, scratch: null, home: HOME,
    });
  });
  it('`unminted`, a value of no grammar, or an unreadable field: no temp root, so nothing there is the child\'s own', () => {
    for (const tmpInc of [{ kind: 'read', text: 'unminted' }, { kind: 'read', text: 'A1B2' }, { kind: 'unreadable' }] as const) {
      expect(rootsForChild({ ...CHILD_ROW, tmpInc }, HOME), JSON.stringify(tmpInc)).toEqual({
        worktree: WT, tmpRoot: null, scratch: null, home: HOME,
      });
    }
  });
});

describe('the journal carries a reclaim\'s `meas.tmpInc`', () => {
  it('read when present, null when absent', () => {
    const line = (meas: Record<string, unknown>): string =>
      JSON.stringify({ v: 1, uid: 'u1', at: 1, act: 'reclaim', outcome: 'done', id: ID, meas });
    expect(parseJournalLine(line({ tmpRootKept: 'in-use', tmpInc: 'a1b2' })).meas?.tmpInc).toBe('a1b2');
    expect(parseJournalLine(line({ tmpRootKept: 'in-use' })).meas?.tmpInc).toBeNull();
  });
});

describe('the kept-leaf item names the incarnation root, and only its collection ends that half', () => {
  const NOW = 1_790_000_000_000;
  const DAY = 86_400_000;
  let mid = 2000;
  const src = (meas: Record<string, unknown>): ChildReclaimLeafSourceRow => ({
    id: (mid += 1), sessionId: ID, at: NOW - DAY, outcome: 'done', refusal: null, truncated: false,
    meas: reviveMeas(meas), detail: null,
  });
  const removedAt = (r: ChildReclaimLeafSourceRow): ChildReclaimLeafEndRow =>
    ({ id: r.id + 1, act: 'collect', at: NOW - 1, leaf: { kind: 'word', word: 'removed' } });

  it('a kept incarnation root is named as `~/.cc-tmp/<id>+<inc>`', () => {
    const [k] = childReclaimLeafKept({ rows: [src({ childOf: '7', tmpRootKept: 'in-use', tmpInc: 'a1b2' })], ends: new Map(), nowMs: NOW });
    expect(k!.item.sentence).toContain(`its temp root ~/.cc-tmp/${ID}+a1b2 (in-use:`);
    expect(k!.item.sentence).not.toContain(`~/.cc-tmp/${ID} `);
  });

  it('the ends are asked under the id and the root\'s name', () => {
    const flat = src({ tmpRootKept: 'in-use' });
    const inc = src({ tmpRootKept: 'in-use', tmpInc: 'a1b2' });
    expect(childReclaimLeafEndIds([flat])).toEqual([ID]);
    expect(childReclaimLeafEndIds([inc])).toEqual([ID, `${ID}+a1b2`]);
    expect(childReclaimLeafEndIds([inc, src({ tmpRootKept: 'refused', tmpInc: 'unminted' })])).toEqual([ID, `${ID}+a1b2`]);
  });

  it('a collection of `<id>+<inc>` ends the half; one of the flat `<id>` does not', () => {
    const r = src({ childOf: '7', tmpRootKept: 'in-use', tmpInc: 'a1b2' });
    expect(childReclaimLeafKept({ rows: [r], ends: new Map([[`${ID}+a1b2`, [removedAt(r)]]]), nowMs: NOW })).toEqual([]);
    expect(childReclaimLeafKept({ rows: [r], ends: new Map([[ID, [removedAt(r)]]]), nowMs: NOW })).toHaveLength(1);
  });

  it('CONTROL: with no `tmpInc` the flat root is named and its collection ends the half, as before', () => {
    const r = src({ childOf: '7', tmpRootKept: 'in-use' });
    const [k] = childReclaimLeafKept({ rows: [r], ends: new Map(), nowMs: NOW });
    expect(k!.item.sentence).toContain(`its temp root ~/.cc-tmp/${ID} (in-use:`);
    expect(childReclaimLeafKept({ rows: [r], ends: new Map([[ID, [removedAt(r)]]]), nowMs: NOW })).toEqual([]);
  });

  it('a `tmpInc` that names no root keeps the half and says ccd could not name it, never a guessed path', () => {
    const [k] = childReclaimLeafKept({ rows: [src({ childOf: '7', tmpRootKept: 'unmeasured', tmpInc: '-' })], ends: new Map(), nowMs: NOW });
    expect(k!.item.sentence).toContain('its temp root under ~/.cc-tmp, which ccd could not name, (unmeasured:');
    expect(k!.item.sentence).not.toContain(`~/.cc-tmp/${ID}`);
  });
});
