// L3 adapter, context Coordination (C5): comments on a document section's `coord.db` SQL (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5, §6; plan SC1.3). In this wave it is one READ, the
// owner facts; SC2 adds the `doc_comments` table and makes this file its one writer. Every function takes the store's
// `DatabaseSync` by argument and is synchronous, as `coordCallsStore.ts` is; no route and no lane holds the handle: the
// composition root binds the read to the open store.
//
// Nothing is stored for ownership (spec §5): both ties are read at the moment of asking.
//   * THE RUN TIE: open runs (state outside `TERMINAL_RUN_STATES`) whose `project` and `branch` equal the document's
//     project and the asked branch, byte for byte, and that were NOT bound in place. `runs.inPlace` is 1 for an in-place run
//     and NULL for every other, never 0, so the filter is `inPlace IS NOT 1` (D-9220: a branch a coordinator named takes no
//     part; only one the server's dispatch minted is evidence).
//   * THE SPEC TIE: programmes whose `specPath` equals the asked repository path and whose `homeProject` equals the project,
//     byte for byte (SQLite's default BINARY collation), with no normalisation.
// Which ties are asked is `docCommentsPolicy.ts#tiesOf`'s decision (L1), never this file's.
import type { DatabaseSync } from 'node:sqlite';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { runFactsOf } from './programmeLifecycleStore.js';
import { tiesOf, type DocOwnerCandidate, type DocOwnerFacts, type DocOwnerQuery } from './docCommentsPolicy.js';

const TERMINAL_SQL = `(${TERMINAL_RUN_STATES.map((s) => `'${s}'`).join(', ')})`;

interface ProgrammeRow { slug: string; state: string; placeholder: string | null; coordinator: string | null; coordinatorUuid: string | null }

/** The owner facts of one document: the programmes each asked tie names and each named programme's state, placeholder,
 *  run facts and binding. A read that throws (a closed or damaged store) answers `{ ok: false }`, never empty ties. */
export function ownerFactsOf(db: DatabaseSync, q: DocOwnerQuery): DocOwnerFacts {
  const ties = tiesOf(q);
  try {
    const runTie = ties.runBranch === null ? [] : (db.prepare(
      `SELECT DISTINCT program FROM runs WHERE project = ? AND branch = ? AND inPlace IS NOT 1 AND state NOT IN ${TERMINAL_SQL} ORDER BY program`,
    ).all(q.project, ties.runBranch) as { program: string }[]).map((r) => r.program);
    const specTie = ties.specPath === null ? [] : (db.prepare(
      'SELECT slug FROM programs WHERE specPath = ? AND homeProject = ? ORDER BY slug',
    ).all(ties.specPath, q.project) as { slug: string }[]).map((r) => r.slug);
    const programmes: DocOwnerCandidate[] = [...new Set([...runTie, ...specTie])].sort().map((slug) => {
      const p = db.prepare('SELECT slug, state, placeholder, coordinator, coordinatorUuid FROM programs WHERE slug = ?')
        .get(slug) as ProgrammeRow | undefined;
      if (p === undefined) throw new Error(`doc comments: run names programme ${slug}, which has no row`);
      return {
        slug: p.slug, state: p.state, placeholder: p.placeholder, runs: runFactsOf(db, p.slug),
        binding: { session: p.coordinator, uuid: p.coordinatorUuid },
      };
    });
    return { ok: true, runTie, specTie, programmes };
  } catch {
    return { ok: false };
  }
}
