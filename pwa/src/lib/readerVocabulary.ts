// The reader's words (X2 P5.4, moved here by X2 P5.5). Ring L1: this file imports nothing, so the render job in the parse worker's
// lazy chunk (print mode, `readerRenderJob.ts`) and the reader's policy on the main thread (the frame's `features.vocabulary`,
// `docs/reader/policy.ts#readerFeatures`) read ONE set of words, and what prints counts as the screen counts (spec 4.6, section 6:
// "So print and screen agree"). Nothing else restates them.

/** The words the reader's attention marks and ID rule skip before an ID (the review strip's "you or operator" row addresses, and the
 *  ID qualifiers: `programme`, `program`, `at-scale`, `addendum`, and the version words `v1` to `v20`, each as itself, with `'s` and
 *  with the typographic `’s` (U+2019); 64 words, the library's cap being 200 and a word's being 64 code units, X2 P5.4).
 *  D-9176: the standalone reader's qualifier was a PATTERN for any version word (`v\d[\w.]*`, with an optional possessive), and the
 *  library takes plain words only (measured 2026-11-28: it matches each listed word whole, case-insensitive; `v2.1` and `v21` are not
 *  matched by `v2` or `v1`), so a version above `v20` or with a dot (`v2.1`, `v1.2.0`) before an ID no longer stops that ID from
 *  linking. The list is the whole set; widening it is one edit here. */
export const READER_QUALIFIERS: readonly string[] = (() => {
  const words = ['programme', 'program', 'at-scale', 'addendum'];
  for (let n = 1; n <= 20; n += 1) words.push(`v${n}`, `v${n}'s`, `v${n}’s`);
  return words;
})();

/** The addressees the review strip's attention marks answer to: `you` (the library's default) and `operator`. */
export const READER_ADDRESSEES: readonly string[] = ['you', 'operator'];

/** The words print mode renders with (X2 P5.5, spec 4.6 rows PR8, PR14 and PR15): the reader's own addressees and qualifiers, as the
 *  frame is seeded with them, and `rules` on, as the frame is (spec 5.6). Fresh lists every call: the library holds what it is handed. */
export function printReaderVocabulary(): { addressees: string[]; qualifiers: string[]; rules: true } {
  return { addressees: [...READER_ADDRESSEES], qualifiers: [...READER_QUALIFIERS], rules: true };
}
