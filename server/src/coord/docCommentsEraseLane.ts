// The erase lane of comments on a document section (spec `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`
// §9, retention's recommended default; plan SC2.5; D-9227). Ring L4, context C5. It decides nothing and holds no handle: one pass
// reads the wall clock through the time port and asks the store's one erase (`CoordStore.eraseDocComments`, which runs
// `docCommentsStore.ts#eraseDueInTx`) through the port it declares (`docCommentsPorts.ts#DocCommentsEraseStore`), as `sequenceRetentionLane.ts` reaches its store. Whether a
// comment is due is `docCommentsPolicy.ts#eraseDue`'s. Its `LANE_SCHEDULE` row, `docCommentsErase`, throttles it hourly on the
// monotonic clock; `FleetWatcher.sweepDocCommentsErase` runs it, never awaited. No word of a comment reaches its log line.
import type { Clock } from '../time/ports.js';
import type { DocCommentsEraseStore } from './docCommentsPorts.js';

export interface DocCommentsEraseDeps {
  readonly store: DocCommentsEraseStore;
  readonly clock: Pick<Clock, 'wall'>;
  readonly log: (line: string) => void;
}

/** One pass. An unreadable store erases nothing and logs one line; the next pass tries again. Answers how many it erased. */
export function runDocCommentsEraseLane(deps: DocCommentsEraseDeps): number {
  const pass = deps.store.eraseDue(deps.clock.wall());
  if (!pass.ok) {
    deps.log('ccrc-server: the doc comments erase lane erased nothing: the store could not be read');
    return 0;
  }
  return pass.erased;
}
