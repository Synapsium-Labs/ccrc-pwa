// The programme header's counters and picker rows (desktop polish wave 234; spec 2026-12-03 §2). Each counter reads a fact an
// existing owner already decides: open runs `openRunsOf`, active runs `isActiveRun` (as `runsLineLabel` counts them),
// stalled the stuck band's own predicate (handed in, as the screen hands `isStuckRun`), waiting the chip's own number, and the
// cap `capInForce`. Before a frame lands a counter reads "—", never 0.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProgrammeRow, RunSummary } from '../../shared/api';
import { isActiveRun } from '../src/fleet/runWords';
import { isBlockingItem } from '../src/ledgers/ledgerWords';
import { isStuckRun } from '../src/screens/StuckBand';
import { programmeCounters, programmePickerRows } from '../src/ledgers/programmeHeadWords';
import { itemView, runRow } from './ledgersFixture';

const stuck = { reason: 'quiet', since: 0 } as unknown as NonNullable<RunSummary['stuck']>;
const RUNS: RunSummary[] = [
  runRow({ id: 1, program: 'prog-a', state: 'working' }),
  runRow({ id: 2, program: 'prog-a', state: 'dispatched' }),
  runRow({ id: 3, program: 'prog-a', state: 'awaiting-review', stuck }),
  runRow({ id: 4, program: 'prog-a', state: 'done' }),
  runRow({ id: 5, program: 'prog-b', state: 'working' }),
  runRow({ id: 6, program: 'prog-b', state: 'unknown' }),
];
const base = { slug: 'prog-a', runs: RUNS, cap: 6, waiting: 0, items: [], isStuck: isStuckRun };
const byKey = (c: ReturnType<typeof programmeCounters>) => Object.fromEntries(c.map((x) => [x.key, x]));

describe('the counters', () => {
  it('reads active over the cap, open, stalled and waiting from their owners', () => {
    const c = byKey(programmeCounters(base));
    expect(c.active).toMatchObject({ label: 'Active', value: '2 / 6', tone: 'neutral', tab: 'runs' });
    expect(c.active!.title).toBe('2 of this programme\'s runs are active; the fleet\'s cap is 6, with 4 active across the fleet');
    expect(c.open).toMatchObject({ label: 'Open', value: '3', tone: 'neutral', tab: 'runs' });
    expect(c.stalled).toMatchObject({ label: 'Stalled', value: '1', tone: 'danger', tab: 'runs' });
    expect(c.waiting).toMatchObject({ label: 'Waiting', value: '0', tone: 'neutral', tab: 'waiting' });
    expect(programmeCounters(base).map((x) => x.key)).toEqual(['active', 'open', 'stalled', 'waiting']);
  });

  it('with no cap read the active pill reads its count alone and says the cap is not known', () => {
    const c = byKey(programmeCounters({ ...base, cap: null }));
    expect(c.active!.value).toBe('2');
    expect(c.active!.title).toBe('2 of this programme\'s runs are active; the fleet\'s cap is not known yet');
  });

  it('before the runs frame every run counter reads a dash, never 0, and before the waiting frame so does waiting', () => {
    const c = byKey(programmeCounters({ ...base, runs: null, waiting: null }));
    for (const k of ['active', 'open', 'stalled', 'waiting']) {
      expect(c[k]!.value, k).toBe('—');
      expect(c[k]!.tone, k).toBe('neutral');
    }
    expect(c.active!.title).toBe('The runs have not been heard yet');
  });

  it('nothing stalled is neutral; waiting is a warning above zero and danger when an open item of this programme blocks', () => {
    const calm = byKey(programmeCounters({ ...base, runs: RUNS.filter((r) => r.id !== 3) }));
    expect(calm.stalled).toMatchObject({ value: '0', tone: 'neutral' });
    expect(byKey(programmeCounters({ ...base, waiting: 2, items: [itemView({ program: 'prog-a', neededBy: 'soon' })] })).waiting)
      .toMatchObject({ value: '2', tone: 'warning' });
    expect(byKey(programmeCounters({ ...base, waiting: 2, items: [itemView({ program: 'prog-a', neededBy: 'blocking' })] })).waiting)
      .toMatchObject({ value: '2', tone: 'danger' });
    // Another programme's blocker, and a closed one, block nothing here.
    expect(byKey(programmeCounters({ ...base, waiting: 2, items: [itemView({ program: 'prog-b', neededBy: 'blocking' }), itemView({ program: 'prog-a', neededBy: 'blocking', state: 'done' })] })).waiting)
      .toMatchObject({ tone: 'warning' });
  });

  it('a closed stuck run stalls nothing, and the stuck predicate is the one handed in', () => {
    const closedStuck = [runRow({ id: 7, program: 'prog-a', state: 'failed', stuck })];
    expect(byKey(programmeCounters({ ...base, runs: closedStuck })).stalled!.value).toBe('0');
    expect(byKey(programmeCounters({ ...base, isStuck: () => true })).stalled!.value).toBe('3');
  });
});

describe('the picker rows', () => {
  const row = (slug: string, over: Partial<ProgrammeRow> = {}): ProgrammeRow =>
    ({ slug, title: `Title ${slug}`, currentWave: null, waveOf: null, claimedBy: null, waves: { total: 0, done: 0 }, lastMoveAt: null, ending: null, ...over } as unknown as ProgrammeRow);

  it('lists every programme by title, with its slug, its state word and which one is open', () => {
    const rows = programmePickerRows([row('prog-b', { title: 'Beta', lifecycle: 'paused' }), row('prog-a', { title: 'Alpha', lifecycle: 'active' })], 'prog-a');
    expect(rows).toEqual([
      { slug: 'prog-a', title: 'Alpha', state: 'Active', current: true },
      { slug: 'prog-b', title: 'Beta', state: 'Paused', current: false },
    ]);
  });

  it('the current programme heads the list though its title sorts last; the rest follow by title', () => {
    const rows = programmePickerRows([row('prog-b', { title: 'Beta' }), row('prog-z', { title: 'Zulu' }), row('prog-a', { title: 'Alpha' })], 'prog-z');
    expect(rows.map((r) => r.slug)).toEqual(['prog-z', 'prog-a', 'prog-b']);
  });

  it('a row with no lifecycle (an older server) has no state word, and an empty title falls back to the slug', () => {
    expect(programmePickerRows([row('prog-c', { title: '' })], 'prog-c')).toEqual([{ slug: 'prog-c', title: 'prog-c', state: null, current: true }]);
  });

  it('the current programme is listed even before the programmes read answers', () => {
    expect(programmePickerRows(null, 'prog-a')).toEqual([{ slug: 'prog-a', title: 'prog-a', state: null, current: true }]);
    expect(programmePickerRows([row('prog-b')], 'prog-a').map((r) => r.slug)).toEqual(['prog-a', 'prog-b']);
  });
});

// One writer per predicate (review 4952 C5): an active run is `isActiveRun`'s (`runWords.ts`, beside `isRunClosed`; the fleet's
// runs line counts by it, and an L1 words module may import it where it may not import the fleet chrome) and a blocking
// item `isBlockingItem`'s (the Waiting on you groups order by it). The header words read both and spell neither rule again, and
// the screen takes the Waiting tab's tone from the waiting counter rather than deciding it a second time.
describe('one writer per predicate', () => {
  const code = (rel: string): string => readFileSync(path.join(import.meta.dirname, '..', 'src', rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  it('the header words read the owners of the active run and the blocking item, and spell neither rule', () => {
    const words = code('ledgers/programmeHeadWords.ts');
    expect(words).toMatch(/\bisActiveRun\b/);
    expect(words).toMatch(/\bisBlockingItem\b/);
    expect(words).not.toMatch(/ACTIVE_RUN_STATES/);
    expect(words).not.toMatch(/neededBy/);
  });

  it('each owner is the one the existing reader already uses', () => {
    expect(code('fleet/navBadges.ts')).toMatch(/runs\.filter\(isActiveRun\)/);
    expect(code('ledgers/ledgerWords.ts')).toMatch(/\.filter\(isBlockingItem\)/);
  });

  it('the screen reads the Waiting tab\'s tone off the waiting counter, with no rule of its own', () => {
    const screenCode = code('ledgers/ProgrammeScreen.tsx');
    expect(screenCode).not.toMatch(/programmeBlocks|neededBy/);
    expect(screenCode).toMatch(/waitingTone/);
  });

  it('the owners answer as the rules they replace', () => {
    expect(['dispatched', 'working', 'unknown', 'awaiting-review', 'done'].map((state) => isActiveRun(runRow({ id: 1, program: 'prog-a', state } as never))))
      .toEqual([true, true, true, false, false]);
    expect(isBlockingItem(itemView({ id: 1, program: 'prog-a', state: 'open', neededBy: 'blocking' } as never))).toBe(true);
    expect(isBlockingItem(itemView({ id: 1, program: 'prog-a', state: 'open', neededBy: 'soon' } as never))).toBe(false);
    expect(isBlockingItem(itemView({ id: 1, program: 'prog-a', state: 'checking', neededBy: 'blocking' } as never))).toBe(false);
  });
});
