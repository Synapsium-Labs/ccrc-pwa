// L2 ports, context Coordination (C5), declared by their consumers (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §4, §9; plan SC2.2, SC2.5). Interfaces and their failure
// contracts only: no code runs here.
//
//   * `DocsPinnedRead`, the send door's committed whole read. The adapter is the Docs plugin's (`docs/routes.ts#pinnedReadOver`),
//     over `DocsReader.show` at `DOCS_MAX_DOC_BYTES`, through the node's read lane, as the artifact tier's tree adapter is.
//   * `DocCommentsEraseStore`, the erase lane's one call into the store: `CoordStore.eraseDocComments`, which runs
//     `docCommentsStore.ts#eraseDueInTx`, as `sequenceRetentionLane.ts` reaches its store's methods: no lane holds the handle.
import type { DocCommittedPin } from '../../../shared/docComments.js';
import type { DocPin } from '../../../shared/docs.js';

/** Why a pinned read answered no text (spec §4). Every other failure of the read folds into `version-unreadable`; these four
 *  stay apart because the reader acts on each differently (a draft to commit, a page to reload, a retry, a smaller file). */
export type DocsPinnedReadWord = 'draft-uncommitted' | 'version-moved' | 'version-unreadable' | 'too-large';

/** The committed whole read. `read` never throws: a read that could not be made answers `version-unreadable`.
 *  - A committed pin is read once, whole; its text is that commit's bytes and `committed` is the pin itself.
 *  - A draft pin is read at its pin (which proves `fp`), then at its head through `committedPinOf` (served ref
 *    `refs/heads/<branch>`); only when the two sha256 are equal is the text that commit's and `committed` the derived pin,
 *    else `draft-uncommitted`.
 *  - `draft-changed` and `worktree-moved` answer `version-moved`; a file over `DOCS_MAX_DOC_BYTES` answers `too-large`.
 *  Nothing is cached across pins. */
export interface DocsPinnedRead {
  read(project: string, pin: DocPin, signal: AbortSignal):
    Promise<{ ok: true; text: string; committed: DocCommittedPin } | { ok: false; word: DocsPinnedReadWord }>;
}

/** What one erase pass did: how many rows it erased, or that the store could not be read (nothing erased). */
export type DocCommentsErasePass = { ok: true; erased: number } | { ok: false };

/** The erase lane's store, declared by the lane (`docCommentsEraseLane.ts`). `eraseDue` never throws. */
export interface DocCommentsEraseStore {
  eraseDue(now: number): DocCommentsErasePass;
}
