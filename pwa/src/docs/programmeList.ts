// The programme list's words (W96 build 2, design 2026-12-03 sections 4.3 and 5.3). L1: pure, no React, no I/O. This file
// holds the sentences each answer of the programme read takes, keyed by the failure word and its `why`, and the one
// resolution of a server that has no programme route. The page's decision (`programmePageOf`) and the rows' words are the
// next build's; nothing here decides which page a path is.
import type { DocsFailure, DocsFailureBody, DocsFailureContext } from '../../../shared/docs';
import { failureSentence, fillFirstComplete } from './docsText';
import { isDocsFailureWord, type DocsNotOk } from './failures';

/** The word a programme read ended in: a docs word, or `no-programme-route`, the server itself having no programme route (a
 *  newer reader meeting an older server). A local word, as `WhereWord`'s `no-docs-route` is: not a member of the failure table,
 *  and not `no-docs-route` either, because a server that predates the programme read still serves Docs, so "predates Docs"
 *  would be untrue and the remedy differs. */
export type ProgrammeWord = DocsFailure | 'no-programme-route';

/** The view that asks: the default view, or a branch view (`?ref=`). Row 7 of the design says one thing in each. */
export type ProgrammeView = 'default' | 'ref';

/** What an arm's sentence may need beyond its word and `why`. */
export interface ProgrammeArmFacts {
  /** Row 6: the lookup's branch is the ref already in view, so its listing is older than the lookup. */
  readonly branchInView?: boolean;
  /** The failure body's own context: `reason` (row 4), `branch` (row 6), `project` (row 9 from the server's body; row 11's
   *  body carries none, so the page that asked passes its own project), `size` (the cap word). */
  readonly context?: DocsFailureContext;
  /** The programme's name (row 10), built by the caller from its slug. */
  readonly name?: string;
}

/** The sentence of a server with no programme route, with a link to the ledger's address beside it (design 5.3). */
export const PROGRAMME_NO_ROUTE_SENTENCE =
  "This console's server cannot list a programme's documents yet. Open the ledger itself.";

/** Row 2's head line: the list is shown, and the server has no row for the programme. */
export const PROGRAMME_NO_RECORD_SENTENCE = 'This server has no record of this programme.';

/** The arms' sentences (design 4.3), each a list from the most to the least specific template, so one that names a field the
 *  answer omits falls back as `DOCS_FAILURE_FALLBACK_SENTENCE` does. `{Name}`, `{branch}` and `{reason}` are filled from the
 *  facts. The last template of a list names no field. */
const ARM_TEXT = {
  statPin: [
    "This branch's ledger is a draft Docs could not fingerprint, so it cannot be read for a list. Open the ledger itself.",
  ],
  opensNone: [
    'This branch lists the ledger, but it cannot be opened here ({reason}).',
    'This branch lists the ledger, but it cannot be opened here.',
  ],
  defaultHas: ["The default branch has this programme's ledger; this branch does not."],
  branch: ["{branch} has this programme's ledger."],
  branchInView: ['This branch has the ledger now. Refresh to list it.'],
  defaultCarriesInDefaultView: ['The default branch has this ledger now. Refresh to list it.'],
  none: [
    '{Name} has no ledger on the default branch yet, and no branch has one.',
    'This programme has no ledger on the default branch yet, and no branch has one.',
  ],
  lookup: ['Could not check whether this programme has a ledger on another branch.'],
  facts: ['Could not check whether this programme lives in another project.'],
} as const satisfies Record<string, readonly string[]>;

/** The fields an arm's template may name, from the facts: only a string is a field, so an absent or null one falls back. */
function armFields(facts: ProgrammeArmFacts | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const ctx = facts?.context;
  if (typeof ctx?.reason === 'string') out['reason'] = ctx.reason;
  if (typeof ctx?.branch === 'string') out['branch'] = ctx.branch;
  if (typeof facts?.name === 'string') out['Name'] = facts.name;
  return out;
}

/** Whether `why` is a word a lookup ended in (a docs word, or `cut`): `programme-unmeasured`'s arm for a lookup that could not
 *  be measured (row 8). */
function isLookupWord(why: string): boolean {
  return why === 'cut' || isDocsFailureWord(why);
}

/** The base sentence of a word: its row of `DOCS_FAILURE_SENTENCE` filled from the answer's context, or a local word's own. */
function baseSentence(word: ProgrammeWord, facts: ProgrammeArmFacts | undefined): string {
  if (word === 'no-programme-route') return PROGRAMME_NO_ROUTE_SENTENCE;
  const body: DocsFailureBody = { ok: false, failure: word, ...facts?.context };
  return failureSentence(body);
}

/**
 * The sentence one answer of the programme read says (design 4.3's last column): `no-ledger` by its `why` (`opens-none`,
 * `default-has`, `branch`, `default-carries`, `none`) and `programme-unmeasured` by its `why` (`stat-pin`, `facts`, or a
 * lookup's word); every other word, and a `why` the reader does not know (absent, unrecognised, or another word's arm), reads
 * the word's base sentence. `view` decides row 7's two sentences. The links and buttons beside a sentence (Refresh, Retry, the
 * ledger's address) are the page's; this is only the words.
 */
export function programmeArmSentence(
  word: ProgrammeWord, why: string | undefined, view: ProgrammeView, facts?: ProgrammeArmFacts,
): string {
  const fields = armFields(facts);
  const say = (templates: readonly string[]): string => fillFirstComplete(templates, fields);
  if (word === 'no-ledger') {
    switch (why) {
      case 'opens-none': return say(ARM_TEXT.opensNone);
      case 'default-has': return say(ARM_TEXT.defaultHas);
      case 'branch':
        if (facts?.branchInView === true) return say(ARM_TEXT.branchInView);
        // With no branch named there is no sentence to say about one: the base sentence stands.
        return typeof fields['branch'] === 'string' ? say(ARM_TEXT.branch) : baseSentence(word, facts);
      case 'default-carries': return say(view === 'default' ? ARM_TEXT.defaultCarriesInDefaultView : ARM_TEXT.defaultHas);
      case 'none': return say(ARM_TEXT.none);
      default: return baseSentence(word, facts);
    }
  }
  if (word === 'programme-unmeasured' && why !== undefined) {
    if (why === 'stat-pin') return say(ARM_TEXT.statPin);
    if (why === 'facts') return say(ARM_TEXT.facts);
    if (isLookupWord(why)) return say(ARM_TEXT.lookup);
  }
  return baseSentence(word, facts);
}

/**
 * The word a not-ok programme answer reads as: a docs word is itself, and each client slot is the nearest word, as
 * `docsWhereWord` does for the where ask. A server with no programme route (the plain 404 `not-found` that `docsAnswerFromError`
 * calls the `no-docs-route` slot) is `no-programme-route`, never `no-docs-route`: this server answered Docs reads, so only the
 * programme read is missing, and its remedy (update the server, or open the ledger itself) is its own.
 */
export function programmeWordOf(notOk: DocsNotOk): ProgrammeWord {
  switch (notOk.s) {
    case 'failed': return notOk.body.failure;
    case 'auth': return 'unauthenticated';
    case 'unreachable': return 'link-failed';
    case 'no-docs-route': return 'no-programme-route';
    case 'unexpected-response': return 'malformed-answer';
  }
}
