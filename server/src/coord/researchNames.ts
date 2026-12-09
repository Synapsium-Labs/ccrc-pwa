// `fleetNameHits`, the research lane's rule of its own over the names the server measures (Overlord spec §3.9 C91; plan
// docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md, Task 5). Ring L1, context C5 (Coordination): pure, total, no I/O.
// Who gathers the names (`FleetName[]`) is PR 3's: the ask door's facts. Nothing calls this at this tip
// (`single-definition/research-callers.test.ts`).
//
// THE RULE. Text and each name are folded the same way (NFKC, then lower case) and split into tokens on every character that
// is not a letter or a digit, Unicode letters included. A name hits when its tokens occur, consecutively, among the text's: a
// one-word name as a whole token, a name of several words as a whole name whatever separates its words (`project-a` hits
// `Project_A` and `x-project-a-y`, never `project-ab`). Two kinds of name never hit by themselves (C91, "Not every name is
// private"): a one-word name of fewer than `RESEARCH_NAME_MIN_CHARS` characters, and a one-word name on
// `RESEARCH_COMMON_WORDS`; a name of several words holding one still hits whole (`lane-a-main`). A name equal to a repository
// the operator marked public (the part after its `owner/`) is skipped, so a question about that upstream, and its URLs, pass.
//
// THE ANSWER NAMES THE KIND AND THE INDEX, NEVER THE NAME: a caller logs or answers what it learns here, and a name in a
// refusal is the very leak the rule refuses.
import {
  RESEARCH_COMMON_WORDS, RESEARCH_NAME_MIN_CHARS, type FleetName, type FleetNameHit,
} from '../../../shared/research.js';

const COMMON: ReadonlySet<string> = new Set(RESEARCH_COMMON_WORDS);

/** Text folded and split into tokens: NFKC, lower case, split on every run of characters that are not a letter or a digit. */
export function researchTokens(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t !== '');
}

const occursIn = (needle: readonly string[], hay: readonly string[]): boolean => {
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let all = true;
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) { all = false; break; }
    if (all) return true;
  }
  return false;
};

/** Each name of `names` the text holds, as its kind and its index, in the order of `names`. `publicRepositories` are the
 *  repositories the operator marked public, `owner/name` or a bare name. */
export function fleetNameHits(text: string, names: readonly FleetName[], publicRepositories: readonly string[]): FleetNameHit[] {
  const hay = researchTokens(text);
  const open = new Set(publicRepositories.map((r) => r.slice(r.lastIndexOf('/') + 1).normalize('NFKC').toLowerCase()));
  const hits: FleetNameHit[] = [];
  names.forEach((n, index) => {
    const folded = n.name.normalize('NFKC').toLowerCase();
    if (open.has(folded)) return;
    const needle = researchTokens(n.name);
    if (needle.length === 0) return;
    if (needle.length === 1 && ([...needle[0]!].length < RESEARCH_NAME_MIN_CHARS || COMMON.has(needle[0]!))) return;
    if (occursIn(needle, hay)) hits.push({ kind: n.kind, index });
  });
  return hits;
}
