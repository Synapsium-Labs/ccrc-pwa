// Kit W2, Task 7 (plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md): the server re-measures the pin ccd wrote. The
// registry's one reader of `$REG/<id>.kitpin` (`kitPinOf`), the view the fleet listing carries (`kitPinViewOf`), and the one
// reviver of that view on a cached or wire FleetSession (`reviveKitPinView`).
import { describe, expect, it } from 'vitest';
import type { KitEntry, KitPin } from '../../shared/kit.js';
import { reviveKitPinView } from '../../shared/kit.js';
import { kitPinOf } from '../src/registry.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinViewOf } from '../src/kit/kitRoute.js';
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
  it('a read that failed, a torn line or an edited one is unreadable, never no pin', () => {
    expect(kitPinOf(failed('unreadable'))).toBe('unreadable');
    expect(kitPinOf(read(LINE.slice(0, 40)))).toBe('unreadable');
    expect(kitPinOf(read(LINE.replace('v=1', 'v=9')))).toBe('unreadable');
    expect(kitPinOf(read(''))).toBe('unreadable');
  });
});

describe('kitPinViewOf, the pin as the fleet listing carries it', () => {
  it('no pin reads none; an unreadable pin says so in words', () => {
    expect(kitPinViewOf(undefined, ROUTE, false)).toEqual({ state: 'none' });
    expect(kitPinViewOf('unreadable', ROUTE, false)).toMatchObject({ state: 'unreadable' });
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

describe('reviveKitPinView, the view on a cached or wire session', () => {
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
