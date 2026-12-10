// The Runs panel's suite reads (desktop polish wave 235; plan 2026-12-05 §3; the coordinator's ruling 2). Ring L4: a hook that asks
// the server and holds what it answered; what an answer means is `runsTable.ts#suiteReadOf`'s (L1).
//
// ONE READ PER DRAWN WORK RUN, AT MOST FOUR IN FLIGHT. The suite word rides only `GET /api/runs/:id/signals`, one run per read,
// so the panel names the work runs it draws (live ones on arrival, Finished ones once drawn), each with a key that moves when the
// run's state moves or Refresh is tapped. A run is read when its key differs from the key of the answer held; the answer is kept
// for the visit and stays drawn while a newer read is in flight. No more than `SUITE_READS_IN_FLIGHT` reads are in flight at once:
// the next starts as one settles. A failed read is held as `failed` until the key moves.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type RunSignalsAnswer } from '../lib/api';
import { suiteReadOf, type SuiteRead } from './runsTable';

export const SUITE_READS_IN_FLIGHT = 4;

/** A run the panel draws and wants the suite of, with the key its answer is held under. */
export interface SuiteWant { readonly id: number; readonly key: string }
export type ReadRunSignals = (id: number) => Promise<RunSignalsAnswer>;
const readSignals: ReadRunSignals = (id) => api.runSignals(id);

export function useRunSuites(wanted: readonly SuiteWant[], read: ReadRunSignals = readSignals): ReadonlyMap<number, SuiteRead> {
  const held = useRef(new Map<number, { key: string; read: SuiteRead }>());
  const flying = useRef(new Set<number>());
  const latest = useRef(wanted);
  latest.current = wanted;
  const mounted = useRef(true);
  const [, setVersion] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const pump = useCallback(function pumpReads(): void {
    for (const w of latest.current) {
      if (flying.current.size >= SUITE_READS_IN_FLIGHT) return;
      if (flying.current.has(w.id) || held.current.get(w.id)?.key === w.key) continue;
      flying.current.add(w.id);
      read(w.id).then((a) => suiteReadOf(a), (): SuiteRead => 'failed').then((r) => {
        flying.current.delete(w.id);
        if (!mounted.current) return;
        held.current.set(w.id, { key: w.key, read: r });
        setVersion((n) => n + 1);
        pumpReads();
      });
    }
  }, [read]);

  const wantKey = wanted.map((w) => `${w.id}:${w.key}`).join(',');
  useEffect(() => { pump(); }, [wantKey, pump]);

  return new Map(wanted.map((w) => [w.id, held.current.get(w.id)?.read ?? 'reading'] as const));
}
