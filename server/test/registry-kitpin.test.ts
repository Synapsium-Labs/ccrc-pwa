// Kit W2, Task 7 (plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md): the server re-measures the pin ccd wrote. The
// registry's one reader of `$REG/<id>.kitpin` (`kitPinOf`), the view a drift row carries (`kitPinViewOf`, `kitPinViewIn` over
// the drift route's port), and the one reviver of that view on the wire (`reviveKitPinView`).
import { describe, expect, it } from 'vitest';
import type { KitEntry, KitPin } from '../../shared/kit.js';
import { reviveKitPinView } from '../../shared/kit.js';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { localIO } from '../src/io.js';
import { isCleanRecord, kitPinOf, readSessionRecord, type SessionRecord } from '../src/registry.js';
import { seedRoster } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinViewIn, kitPinViewOf, type KitPinFacts } from '../src/kit/kitRoute.js';
import type { MeasuredRead } from '../src/io.js';

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const A: KitEntry = { name: 'pkg-a@market-a', version: '1.0.0', builtin: false };
const D = kitDigestOf([CCRC, A]);
const LINE = `v=1 mode=shadow role=reviewer digest=${D} entries=ccrc=builtin,pkg-a@market-a=1.0.0 ccrc=0123456789ab at=1796000000 record=ok`;
const PIN: KitPin = { mode: 'shadow', role: 'reviewer', digest: D, entries: [CCRC, A], ccrcVersion: '0123456789ab', at: 1796000000, record: 'ok', recordDetail: null };
const ROUTE = encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: D, entries: [CCRC, A] })!;
const read = (content: string): MeasuredRead => ({ ok: true, content } as MeasuredRead);
const failed = (reason: string): MeasuredRead => ({ ok: false, reason } as unknown as MeasuredRead);

describe('kitPinOf, the registry\'s one reader of the pin', () => {
  it('an unlisted field, or one gone before the read, is no pin', () => {
    expect(kitPinOf(null)).toBeNull();
    expect(kitPinOf(failed('absent'))).toBeNull();
  });
  it('reads ccd\'s line whole, a trailing newline included', () => {
    expect(kitPinOf(read(LINE))).toEqual(PIN);
    expect(kitPinOf(read(`${LINE}\n`))).toEqual(PIN);
  });
  it('a read that failed is unreadable; a torn line or an edited one is malformed; neither is no pin', () => {
    expect(kitPinOf(failed('unreadable'))).toBe('unreadable');
    expect(kitPinOf(read(LINE.slice(0, 40)))).toBe('malformed');
    expect(kitPinOf(read(LINE.replace('v=1', 'v=9')))).toBe('malformed');
    expect(kitPinOf(read(''))).toBe('malformed');
  });
});

describe('a pin whose read failed is not a clean record (review 4421 F5)', () => {
  const ID = 'demo-kit';
  const fixture = (): { reg: string; record: () => Promise<SessionRecord> } => {
    const home = mkTmp('ccrc-kitpin-clean-');
    seedRoster(home);
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'demo', workdir: `/w/${ID}`, uuid: `u-${ID}`, started: '1' })) {
      writeFileSync(path.join(reg, `${ID}.${k}`), v);
    }
    return { reg, record: async () => {
      const r = await readSessionRecord(localIO, loadConfig({ CCRC_HOME: home }), ID);
      if (r.kind !== 'found') throw new Error(`fixture row not found: ${r.kind}`);
      return r.record;
    } };
  };
  it('no pin and a pin of the grammar are clean; a malformed line is a measured answer and clean; a failed read is not', async () => {
    const f = fixture();
    expect(isCleanRecord(await f.record())).toBe(true);
    writeFileSync(path.join(f.reg, `${ID}.kitpin`), LINE);
    expect((await f.record()).kitPin).toEqual(PIN);
    expect(isCleanRecord(await f.record())).toBe(true);
    writeFileSync(path.join(f.reg, `${ID}.kitpin`), 'v=9 junk');
    expect((await f.record()).kitPin).toBe('malformed');
    expect(isCleanRecord(await f.record())).toBe(true);
    // A directory where the pin should be: listed, and its read fails.
    rmSync(path.join(f.reg, `${ID}.kitpin`));
    mkdirSync(path.join(f.reg, `${ID}.kitpin`));
    expect((await f.record()).kitPin).toBe('unreadable');
    expect(isCleanRecord(await f.record())).toBe(false);
  });
});

describe('kitPinViewOf, the pin as a drift row carries it', () => {
  it('no pin reads none; an unreadable pin and a malformed one each say so in their own words', () => {
    expect(kitPinViewOf(undefined, ROUTE, false)).toEqual({ state: 'none' });
    expect(kitPinViewOf('unreadable', ROUTE, false)).toEqual({ state: 'unreadable', detail: 'the pin on the fleet box could not be read' });
    expect(kitPinViewOf('malformed', ROUTE, false)).toEqual({ state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar' });
  });
  it('a pin beside the route it was minted from holds', () => {
    expect(kitPinViewOf(PIN, ROUTE, false)).toEqual({ state: 'pinned', pin: PIN, check: 'holds' });
  });
  it('a route gone, unreadable or not of the grammar is route-unmeasured', () => {
    expect(kitPinViewOf(PIN, undefined, false)).toMatchObject({ check: 'route-unmeasured' });
    expect(kitPinViewOf(PIN, undefined, true)).toMatchObject({ check: 'route-unmeasured' });
    expect(kitPinViewOf(PIN, 'v1:junk', false)).toMatchObject({ check: 'route-unmeasured' });
  });
  it('a route that changed after the mint differs; an edited pin is digest-differs', () => {
    const other = encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: kitDigestOf([CCRC]), entries: [CCRC] })!;
    expect(kitPinViewOf(PIN, other, false)).toMatchObject({ check: 'route-differs' });
    expect(kitPinViewOf({ ...PIN, entries: [CCRC] }, ROUTE, false)).toMatchObject({ check: 'digest-differs' });
  });
});

describe('kitPinViewIn, one row\'s view out of the drift route\'s port', () => {
  it('unmeasured pins say so; an id with no entry has none; an entry reads through kitPinViewOf', () => {
    expect(kitPinViewIn(null, 's')).toEqual({ state: 'unreadable', detail: 'the pins of this listing were not measured' });
    expect(kitPinViewIn(new Map(), 's')).toEqual({ state: 'none' });
    const pins = new Map<string, KitPinFacts>([['s', { pin: PIN, route: ROUTE, routeUnreadable: false }],
      ['t', { pin: 'malformed', route: ROUTE, routeUnreadable: false }], ['u', { pin: PIN, route: undefined, routeUnreadable: true }]]);
    expect(kitPinViewIn(pins, 's')).toEqual({ state: 'pinned', pin: PIN, check: 'holds' });
    expect(kitPinViewIn(pins, 't')).toEqual({ state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar' });
    expect(kitPinViewIn(pins, 'u')).toMatchObject({ check: 'route-unmeasured' });
  });
});

describe('reviveKitPinView, the view on a drift row', () => {
  it('revives each of the three shapes as it was', () => {
    for (const v of [{ state: 'none' }, { state: 'unreadable', detail: 'x' }, { state: 'pinned', pin: PIN, check: 'holds' }]) {
      expect(reviveKitPinView(JSON.parse(JSON.stringify(v)))).toEqual(v);
    }
  });
  it.each([
    ['a non-object', 'pinned'],
    ['an unknown state', { state: 'maybe' }],
    ['an unknown check', { state: 'pinned', pin: PIN, check: 'fine' }],
    ['a digest that is not 64 hex', { state: 'pinned', pin: { ...PIN, digest: 'abc' }, check: 'holds' }],
    ['an unknown record word', { state: 'pinned', pin: { ...PIN, record: 'fine' }, check: 'holds' }],
    ['an entry of the wrong shape', { state: 'pinned', pin: { ...PIN, entries: [{ name: 'ccrc' }] }, check: 'holds' }],
    ['an unreadable view with no detail', { state: 'unreadable' }],
  ])('refuses %s (null: the caller drops the field)', (_w, v) => {
    expect(reviveKitPinView(v)).toBeNull();
  });
});
