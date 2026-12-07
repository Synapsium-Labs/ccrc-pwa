// L2 port, context C5, declared by its consumer, the Overlord's documents reader door (`overlordReaderRoutes.ts`; Overlord W2r
// PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`, Task T3; spec 2026-11-09 C94, Table 3.9d). An
// interface and its failure contract only: no code runs here.
//
// `OverlordDocsRead` is the Docs reader's own three reads, on the primary node, through its read lane: the index the projects
// route reads (`docs/routes.ts#readPrimaryIndex`), the tree the tree route reads (`docs/routes.ts#readTree`), and the committed
// whole read a section comment's send door reads (`docs/routes.ts#pinnedReadOver`). The adapter is the Docs plugin's
// (`docs/routes.ts#overlordDocsReadOver`); it writes no reader of its own and caches nothing the routes do not.
import type { DocPin, DocsIndexOk, DocsRefSpec, DocsTreeOk } from '../../../shared/docs.js';
import type { DocsPinnedReadWord } from './docCommentsPorts.js';

/** A read the Docs reader refused or could not make: its own failure word and detail, carried unchanged. */
export type OverlordDocsFailure = { readonly ok: false; readonly failure: string; readonly detail?: string };

/** The Docs reader's three reads for the documents door. None throws.
 *  - `index`: the node's index, cached while fresh as the projects route's; an index that could not be read answers the Docs
 *    reader's `unknown-failure` word (its own read folds every failure to one), never an empty index.
 *  - `tree`: one project's listing at `ref` (null: the default branch), by the Docs reader's own ref resolution; a failure is
 *    the tree read's own body (`unresolved-ref`, `unknown-project`, `docs-busy` and the rest), unchanged.
 *  - `file`: one committed pin, read whole at the Markdown cap; a failure is the pinned read's own word
 *    (`version-moved`, `version-unreadable`, `too-large`; a committed pin is never `draft-uncommitted`). */
export interface OverlordDocsRead {
  index(signal: AbortSignal): Promise<{ readonly ok: true; readonly answer: DocsIndexOk } | OverlordDocsFailure>;
  tree(project: string, ref: DocsRefSpec | null, signal: AbortSignal): Promise<{ readonly ok: true; readonly answer: DocsTreeOk } | OverlordDocsFailure>;
  file(project: string, pin: Extract<DocPin, { kind: 'committed' }>, signal: AbortSignal):
    Promise<{ readonly ok: true; readonly text: string } | { readonly ok: false; readonly failure: DocsPinnedReadWord }>;
}
