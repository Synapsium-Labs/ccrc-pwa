// The landing line's ONE read (Overlord W2r PR 1, plan 2026-12-03-overlord-reader-doors.md, Task T0, open choice 6). Ring L3,
// context C5 (the context map gives `coord/**` to C5; review 4837 A3). `GET /api/landing` (the console's and `ccrc-api landing show`'s read) and the Overlord's landing reader door
// (`overlordReaderRoutes.ts`) both call it, so one view of the line has one composition. The composition moved here unchanged
// from the route: the store's read, then `landingReadView` (L1) over the watcher's control snapshot and the caller's `nowMs`,
// then `landingViewOf` (L1). It decides nothing of its own and writes nothing; a store that cannot be read answers its own
// failure, which the caller sends as it came. `landing-read-characterization.test.ts` pins the route's whole answer across
// the move.
import type { LandingInfrastructureFailure, LandingLineView } from '../../../shared/landingLine.js';
import { landingViewOf } from './landingLine.js';
import { landingReadView } from './landingReadView.js';
import type { LandingControlRead } from './radar.js';
import type { CoordStore } from './store.js';

export type LandingLineRead = { ok: true; view: LandingLineView } | ({ ok: false } & LandingInfrastructureFailure);

/** One project's landing line as the read answers it: `pr` null for every entry still in the line, else that PR's entry in any
 *  state. `control` is the watcher's latest snapshot for the project, or undefined when there is none. */
export function landingLineRead(coord: Pick<CoordStore, 'readLanding'>, control: LandingControlRead | undefined, project: string,
  pr: number | null, nowMs: number): LandingLineRead {
  const read = coord.readLanding(project);
  if (!read.ok) return read;
  const { entries, recovery } = read.facts;
  // One view of the hold: the order and the binding are decided from the same value (`landingReadView`).
  const { flags: held, binding } = landingReadView(read.facts, control, nowMs);
  return { ok: true, view: { project, ...held, ...landingViewOf(entries, held, recovery, pr, read.facts.stateWords), binding, recovery } };
}
