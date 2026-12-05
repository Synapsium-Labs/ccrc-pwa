// The PR cap's pure answers (D-7573, ARCH-05): whether a session has a PR cap at all, and which numberless PR state the
// overview card still draws. Moved out of `PrKeycap.tsx` so L1 modules read them without loading a component file; the
// PR section and the session flows read them here. The word on the header's PR door went with that door (desktop polish
// wave 229).
import type { PrState } from '../../../shared/api';

/** A workspace session has a PR; a main checkout has none. ONE predicate: the palette offers `session-pr` where it holds,
 *  and the overview card's PR section draws only where it holds. The header draws no PR door (desktop polish wave 229). */
export function hasPrCap<S extends { workspace: string | null }>(session: S | null): session is S {
  return session !== null && session.workspace !== null;
}

/** The overview card's action for a PR state with NO number, or null when the card draws nothing for it (desktop polish
 *  wave 229, review fix round 1). The header's PR door drew every state until that wave; without it, a state the console
 *  has not read yet (`unchecked`) or could not read (`unknown`) would show nowhere, and its Check now and Retry would be
 *  reachable only from the palette. So the card draws those two as a row whose door opens the PR sheet, named by what the
 *  sheet does there. A state that means no PR exists yet (`none`, `no-commits`) draws nothing: the operator removed
 *  "Open PR" on purpose (2026-12-03). A state with a number draws the cap instead, so it never reaches this. */
export function prRowAction(pr: PrState): 'Check' | 'Retry' | null {
  if (pr.number !== null) return null;
  switch (pr.phase) {
    case 'unchecked': return 'Check';
    case 'unknown': return 'Retry';
    default: return null;
  }
}
