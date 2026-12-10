// Desktop polish wave 239, fix round 1 (review 5169 F1): the Runs section's view says whether the programmes read has answered
// (`programmesAnswered`, `ledgers/ProgrammeRuns.tsx`), so a screen can tell a programmes row not heard yet from one the read
// answered without (a failure, an older server, a list without the programme). The key documents panel waits on it before it
// says that no run names the programme's project. Placeholders only: programme `prog-a`, session `lane-a-coord`.
//
// Mutation table (each break alone, measured red; counts in the task note):
//   R1 the field always true: "false while the read is in flight"
//   R2 the field true only on a list: "true once the read failed" and "true once an older server answered"
//   R3 the field true one render after the rows (or before them): "true in the same render that delivers the rows"
//   R4 the field reset by a Refresh: "a Refresh does not reset it"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ProgrammeRow } from '../../shared/api';
import { useProgrammeRuns, type ProgrammeRunsReaders } from '../src/ledgers/ProgrammeRuns';
import type { ProgrammesReader } from '../src/screens/usePrograms';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ROW: ProgrammeRow = {
  slug: 'prog-a', title: 'Programme A', currentWave: null, waveOf: null, claimedBy: 'lane-a-coord',
  waves: { working: 0, waiting: 0, queued: 0, done: 2, failed: 0 }, lastMoveAt: Date.now() - 60_000, ending: null,
} as ProgrammeRow;
const LIST = { ok: true as const, programmes: [ROW], closedToday: { operator: 0, sweep: 0, coordinator: 0 } };
const find = (async () => ({ ok: true as const, exact: null, runs: [], reviewsOf: [], next: null })) as unknown as NonNullable<ProgrammeRunsReaders['find']>;

/** The hook over an idle programme (no run in the frame), with every render's (rows, answered) pair recorded. */
const hookOf = (programmes: ProgrammesReader) => {
  const seen: [rows: boolean, answered: boolean][] = [];
  const view = renderHook(() => {
    const v = useProgrammeRuns('prog-a', [], { programmes, find });
    seen.push([v.rows !== null, v.programmesAnswered]);
    return v;
  });
  return { ...view, seen };
};

describe('the Runs section\'s view says whether the programmes read has answered', () => {
  it('false while the read is in flight, with no row and no rows', () => {
    const { result } = hookOf(() => new Promise(() => {}));
    expect(result.current.programmesAnswered).toBe(false);
    expect(result.current.rows).toBeNull();
    expect(result.current.row).toBeNull();
  });

  it('true in the same render that delivers the rows: never rows without it, never it without rows', async () => {
    let release: (a: typeof LIST) => void = () => {};
    const { result, seen } = hookOf(() => new Promise((r) => { release = r; }));
    expect(result.current.programmesAnswered).toBe(false);
    await act(async () => { release(LIST); });
    expect(result.current.programmesAnswered).toBe(true);
    expect(result.current.row?.claimedBy).toBe('lane-a-coord');
    // Every render had both or neither: the field adds no render of its own to the view.
    expect(seen.filter(([rows, answered]) => rows !== answered)).toEqual([]);
    expect([...new Set(seen.map((p) => p.join()))]).toEqual(['false,false', 'true,true']);
  });

  it('true once the read failed, with no rows', async () => {
    const { result } = hookOf(async () => { throw new TypeError('offline'); });
    await waitFor(() => expect(result.current.programmesAnswered).toBe(true));
    expect(result.current.rows).toBeNull();
    expect(result.current.row).toBeNull();
  });

  it('true once an older server answered (an answer that is not a list), with no rows', async () => {
    const { result } = hookOf((async () => ({})) as unknown as ProgrammesReader);
    await waitFor(() => expect(result.current.programmesAnswered).toBe(true));
    expect(result.current.rows).toBeNull();
  });

  it('a Refresh does not reset it: it stays true while the new read is in flight', async () => {
    const reads: ((a: typeof LIST) => void)[] = [];
    const { result } = hookOf(() => new Promise((r) => { reads.push(r); }));
    await act(async () => { reads[0]!(LIST); });
    expect(result.current.programmesAnswered).toBe(true);
    act(() => { result.current.reload(); });
    expect(reads).toHaveLength(2);
    expect(result.current.programmesAnswered).toBe(true);
  });
});
