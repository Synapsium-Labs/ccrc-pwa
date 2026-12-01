// Flows wave 3a (plan 2026-11-20-flows-w3a Task 1): where a programme is on its flow, one case per mapping row, and review
// 4528's F1 (the current wave's owner), F2 (a state outside the vocabulary), F6 (the pinned version's title), F7 (isEnded).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunState } from '../../shared/api.js';
import type { FlowParse } from '../../shared/flows.js';
import { currentWorkRun, flowPositionOf, type FlowRunFacts, type FlowWorkRun } from '../src/flows/position.js';
import { findTemplate } from '../src/flows/templates.js';

/** F7: a switch that widens the end predicate's answer, so a case can prove the decider ASKS `isEnded` rather than
 *  spelling the ended states itself (a spelled `done || abandoned` gives the same answers for every real state). */
const endedToo = vi.hoisted(() => ({ states: [] as string[] }));
vi.mock('../../shared/programmeLifecycle.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../shared/programmeLifecycle.js')>();
  return { ...real, isEnded: (s: string): boolean => endedToo.states.includes(s) || real.isEnded(s) };
});
afterEach(() => { endedToo.states = []; });

const TERMINAL: readonly string[] = ['done', 'failed'];
const run = (id: number, state: string, wave: number, waveOf: number | null = 2): FlowWorkRun =>
  ({ id, state, wave, waveOf, open: !TERMINAL.includes(state) });
const doc: FlowParse = { ok: true, doc: structuredClone(findTemplate('ccrc')!.doc) };
const at = (state: RunState, wave = 1, waveOf: number | null = 2, over: Partial<FlowRunFacts> = {}): FlowRunFacts =>
  ({ programmeState: 'active', works: [run(12, state, wave, waveOf)], reviewOpen: false, ...over });
const block = (f: FlowRunFacts, d: FlowParse | null = doc): string | null => flowPositionOf(d, f).blockId;

describe('flowPositionOf', () => {
  it('an ended programme is at the end, done and abandoned alike', () => {
    expect(block(at('working', 1, 2, { programmeState: 'done' }))).toBe('end');
    expect(block(at('working', 1, 2, { programmeState: 'abandoned' }))).toBe('end');
  });
  it('only the ended decisions end it: a paused or unknown programme is placed by its runs', () => {
    expect(block(at('working', 1, 2, { programmeState: 'paused' }))).toBe('build');
    expect(block(at('working', 1, 2, { programmeState: 'unknown' }))).toBe('build');
  });
  it('the decider asks isEnded, the one end predicate (D-8983): what the owner calls ended, the position follows (F7)', () => {
    endedToo.states = ['paused'];
    expect(flowPositionOf(doc, at('working', 1, 2, { programmeState: 'paused' })))
      .toMatchObject({ blockId: 'end', why: 'the programme is paused' });
  });
  it('no work run yet: before the first wave, on no block', () => {
    expect(flowPositionOf(doc, { programmeState: 'active', works: [], reviewOpen: false }))
      .toEqual({ blockId: null, blockTitle: null, why: 'before the first wave' });
  });
  it('a planned run is opening the wave', () => expect(block(at('planned'))).toBe('open-wave'));
  it('a dispatched, working or unknown run is in the block the dispatch leads to', () => {
    for (const s of ['dispatched', 'working', 'unknown'] as const) expect(block(at(s))).toBe('build');
  });
  it('awaiting review, or an open review run, is at review', () => {
    expect(block(at('awaiting-review'))).toBe('review');
    expect(block(at('working', 1, 2, { reviewOpen: true }))).toBe('review');
  });
  it('merging or closing is closing the wave', () => {
    expect(block(at('merging'))).toBe('close-wave');
    expect(block(at('closing'))).toBe('close-wave');
  });
  it('a done wave closes it, or ends the programme on the last wave; an unrecorded wave count never claims the end', () => {
    expect(block(at('done', 1, 2))).toBe('close-wave');
    expect(block(at('done', 2, 2))).toBe('end');
    expect(flowPositionOf(doc, at('done', 2, null))).toMatchObject({ blockId: 'close-wave', why: 'run 12 is done (wave 2)' });
  });
  it('a failed wave is on no block, and says so', () => {
    expect(flowPositionOf(doc, at('failed'))).toEqual({ blockId: null, blockTitle: null, why: 'run 12 failed (wave 1 of 2)' });
  });
  it('names the run fact it read', () => {
    expect(flowPositionOf(doc, at('working', 2, 3)).why).toBe('run 12 is working (wave 2 of 3)');
  });
  it('titles the block from the pinned version it placed the programme on (F6)', () => {
    const d = structuredClone(findTemplate('ccrc')!.doc);
    const build = d.blocks.find((b) => b.id === 'build')!;
    build.title = 'Build it, as pinned';
    expect(flowPositionOf({ ok: true, doc: d }, at('working'))).toMatchObject({ blockId: 'build', blockTitle: 'Build it, as pinned' });
  });
  it('an unreadable pinned version places nothing', () => {
    expect(flowPositionOf({ ok: false, reason: 'unknown schema 9' }, at('working')))
      .toEqual({ blockId: null, blockTitle: null, why: 'the pinned version cannot be read: unknown schema 9' });
    expect(flowPositionOf(null, at('working')).blockId).toBeNull();
  });
  it('a dispatch that leads nowhere readable falls back to the dispatch block', () => {
    const d = structuredClone(findTemplate('ccrc')!.doc);
    d.edges = d.edges.filter((e) => e.from !== 'dispatch');
    expect(block(at('working'), { ok: true, doc: d })).toBe('dispatch');
  });
  it('a run state outside this build\'s vocabulary is its own answer, on no block, never a missing position (F2)', () => {
    const facts: FlowRunFacts = { programmeState: 'active', works: [run(12, 'parked-by-a-newer-build', 1)], reviewOpen: false };
    expect(flowPositionOf(doc, facts)).toEqual({ blockId: null, blockTitle: null,
      why: 'run 12\'s state cannot be read: parked-by-a-newer-build (wave 1 of 2)' });
  });
});

// Review 4528 F1: the current wave is `shared/programmes.ts`' rule, never "the highest wave whatever its state".
describe('currentWorkRun: the current wave by its owner (programmeCurrentWave, waveRepresentative)', () => {
  it('a wave opened ahead (planned) never hides the wave in flight', () => {
    expect(currentWorkRun([run(20, 'planned', 3), run(11, 'merging', 2)])?.id).toBe(11);
    expect(flowPositionOf(doc, { programmeState: 'active', works: [run(20, 'planned', 3), run(11, 'merging', 2)], reviewOpen: false }))
      .toMatchObject({ blockId: 'close-wave', why: 'run 11 is merging (wave 2 of 2)' });
  });
  it('with only planned waves, the lowest queued one', () => {
    expect(currentWorkRun([run(21, 'planned', 3), run(20, 'planned', 2)])?.id).toBe(20);
  });
  it('a wave\'s open run stands for it over a newer closed one', () => {
    expect(currentWorkRun([run(30, 'failed', 2), run(29, 'working', 2)])?.id).toBe(29);
  });
  it('no work run: null', () => expect(currentWorkRun([])).toBeNull());
});
