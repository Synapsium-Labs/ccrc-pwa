// The PR cap's pure answer (D-7573, ARCH-05): whether a session has a PR at all. Moved out of `PrKeycap.tsx` so L1 modules
// read it without loading a component file; the session flows read it here. The word on the header's PR door went with that
// door (desktop polish wave 229), and the overview card's PR section, with its Check or Retry row for a PR with no number
// (`prRowAction`), went in wave 232 (spec 2026-11-29 §2.8, the operator's ruling of 2026-12-04): the PR sheet, which the
// command palette opens, says and does both.

/** A workspace session has a PR; a main checkout has none. ONE predicate: the palette offers `session-pr` where it holds.
 *  Neither the header (desktop polish wave 229) nor the overview card (wave 232) draws a PR door. */
export function hasPrCap<S extends { workspace: string | null }>(session: S | null): session is S {
  return session !== null && session.workspace !== null;
}
