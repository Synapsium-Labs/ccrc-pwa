// The name pool's ask, per character (delegated rulings design 2026-12-02 sections 4.2 and 6.3; plan `2026-12-04-dr-name-pool.md`
// Task 4): when the server asks the Overlord for a batch, when it holds, and when an ask left unanswered ends. Pure.
import { describe, it, expect } from 'vitest';
import { NAME_POOL_ASK_BOUND_MS, NAME_POOL_FLOOR, NAME_POOL_HOUR_MS } from '../../shared/namePool.js';
import { namePoolAskVerdict, type NamePoolAskFacts } from '../src/face/namePool.js';

const T0 = 1_800_000_000_000;
const facts = (over: Partial<NamePoolAskFacts> = {}): NamePoolAskFacts => ({
  designated: 'yes', rung: 'full', unused: 0, openAsk: null, lastAnsweredAt: null, now: T0, ...over,
});

describe('namePoolAskVerdict', () => {
  it('asks when the unused pool is below the floor, no ask is open, the hour is free and the rung is not off', () => {
    expect(namePoolAskVerdict(facts())).toEqual({ kind: 'open' });
    expect(namePoolAskVerdict(facts({ unused: NAME_POOL_FLOOR - 1 }))).toEqual({ kind: 'open' });
  });

  it('asks at chat, after a Pause, and at advise', () => {
    expect(namePoolAskVerdict(facts({ rung: 'chat' }))).toEqual({ kind: 'open' });
    expect(namePoolAskVerdict(facts({ rung: 'advise' }))).toEqual({ kind: 'open' });
  });

  it('holds at rung off, and while the rung is unmeasured', () => {
    expect(namePoolAskVerdict(facts({ rung: 'off' }))).toEqual({ kind: 'hold', why: 'rung-off' });
    expect(namePoolAskVerdict(facts({ rung: 'unmeasured' }))).toEqual({ kind: 'hold', why: 'rung-unmeasured' });
  });

  it('holds with no Overlord designated, and while that is unmeasured', () => {
    expect(namePoolAskVerdict(facts({ designated: 'no' }))).toEqual({ kind: 'hold', why: 'not-designated' });
    expect(namePoolAskVerdict(facts({ designated: 'unmeasured' }))).toEqual({ kind: 'hold', why: 'unmeasured' });
  });

  it('holds at the floor', () => {
    expect(namePoolAskVerdict(facts({ unused: NAME_POOL_FLOOR }))).toEqual({ kind: 'hold', why: 'at-floor' });
    expect(namePoolAskVerdict(facts({ unused: 'unmeasured' }))).toEqual({ kind: 'hold', why: 'unmeasured' });
  });

  it('holds while an ask is open', () => {
    expect(namePoolAskVerdict(facts({ openAsk: { askId: 4, askedAt: T0 - 1000 } }))).toEqual({ kind: 'hold', why: 'ask-open' });
  });

  it('holds within the hour of the last answered batch (Q3: per character)', () => {
    expect(namePoolAskVerdict(facts({ lastAnsweredAt: T0 - NAME_POOL_HOUR_MS + 1 }))).toEqual({ kind: 'hold', why: 'hour-spent' });
    expect(namePoolAskVerdict(facts({ lastAnsweredAt: T0 - NAME_POOL_HOUR_MS }))).toEqual({ kind: 'open' });
  });

  it('holds while the open asks or the last answer could not be read, never asking blind', () => {
    expect(namePoolAskVerdict(facts({ openAsk: 'unmeasured' }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    expect(namePoolAskVerdict(facts({ openAsk: 'unmeasured', rung: 'off' }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    expect(namePoolAskVerdict(facts({ lastAnsweredAt: 'unmeasured' }))).toEqual({ kind: 'hold', why: 'unmeasured' });
    // An open ask past its bound still ends whatever the last answer reads.
    expect(namePoolAskVerdict(facts({ openAsk: { askId: 4, askedAt: T0 - NAME_POOL_ASK_BOUND_MS }, lastAnsweredAt: 'unmeasured' })))
      .toEqual({ kind: 'expire', askId: 4 });
  });

  it('ends an ask left unanswered past its bound (C11; Q2), at any rung', () => {
    const stale = { askId: 4, askedAt: T0 - NAME_POOL_ASK_BOUND_MS };
    expect(namePoolAskVerdict(facts({ openAsk: stale }))).toEqual({ kind: 'expire', askId: 4 });
    expect(namePoolAskVerdict(facts({ openAsk: stale, rung: 'off' }))).toEqual({ kind: 'expire', askId: 4 });
    expect(namePoolAskVerdict(facts({ openAsk: { askId: 4, askedAt: T0 - NAME_POOL_ASK_BOUND_MS + 1 } })))
      .toEqual({ kind: 'hold', why: 'ask-open' });
  });
});
