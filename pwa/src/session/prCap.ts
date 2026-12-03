// The PR cap's pure answer (D-7573, ARCH-05): whether a session has a PR cap at all. Moved out of `PrKeycap.tsx` so L1
// modules read it without loading a component file; the PR section and the session flows read it here. The word on the
// header's PR door went with that door (desktop polish wave 229).

/** A workspace session has a PR; a main checkout has none. ONE predicate: the palette offers `session-pr` where it holds,
 *  and the overview card's PR section draws only where it holds (and a PR has a number). The header draws no PR door
 *  (desktop polish wave 229). */
export function hasPrCap<S extends { workspace: string | null }>(session: S | null): session is S {
  return session !== null && session.workspace !== null;
}
