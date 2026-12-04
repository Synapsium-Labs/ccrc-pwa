// The programme list's decisions and words (W96 build 2, design 2026-12-03 sections 4.3 and 5.3; W98 build 3, sections 4.2,
// 5.2 and 6). L1: pure, no React, no I/O. Build 2 put here the sentences each answer of the programme read takes, keyed by
// the failure word and its `why`, and the one resolution of a server that has no programme route. Build 3 adds the page's
// decision (`programmePageOf`), the rows' marks and addresses, the count and its notes, each failure's action, the two
// redirects and the focus the list returns to. Every word a person reads is in `PROGRAMME_LIST_TEXT` or an arm table below;
// the view (`ProgrammeListView`) draws them and decides nothing.
import { programmeNameFromSlug } from '../../../shared/api';
import {
  DOCS_PROGRAMME_MAX_LINKS, docsBranchAddressable, docsPageUrl, docTitle, entryView,
  type DocsFailure, type DocsFailureBody, type DocsFailureContext, type DocsPageLocation, type DocsProgrammeEntry,
  type DocsProgrammeOk, type DocsRefSpec, type DocsTreeOk, type EntryMode,
} from '../../../shared/docs';
import { PROGRAMME_TEMPLATE_SLUG, isProgramSlug } from '../../../shared/ledgers';
import { docsLocation } from './docLinkTarget';
import { failureSentence, fillFirstComplete, fillSentence, pluralS } from './docsText';
import { SECTION_LABEL, leafName } from './docsTree';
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

// ---- W98 build 3, Task 3.1: the listing decides the page (design 4.2) ----

/** What a path page in `programs` is, decided from the view's own listing and never from the address's shape. `programme` is
 *  the list; `not-programme` is the ordinary directory page, by the rule that said so (design 4.2, rules 1 and 3, or a page
 *  that is not a one-segment directory page of `programs` at all). `name` is built from the slug. */
export type ProgrammePage =
  | { readonly kind: 'programme'; readonly slug: string; readonly name: string }
  | { readonly kind: 'not-programme'; readonly why: 'not-a-folder-page' | 'template' | 'not-a-slug' | 'notes-no-ledger' };

type PathPage = DocsPageLocation & { kind: 'path' };

/**
 * Design 4.2, in order. A page that is not a path page in `programs` whose path is one segment with a trailing slash is
 * `not-a-folder-page` (a deeper path, no slash, another section, a leaf, an outside folder's page). The template's name and a
 * name that is not a programme slug are the ordinary directory page (rule 1). The view lists `programs/<slug>.md`: the list
 * (rule 2, looked up through `entryView`, the one owner of the draft rule, in the mode the page's ref names). It lists files
 * under `programs/<slug>/` and no ledger: the ordinary directory page (rule 3, `notes-no-ledger`). Neither: the list, whose
 * read answers one of the rows of 4.3 (rule 4).
 */
export function programmePageOf(loc: DocsPageLocation, tree: DocsTreeOk): ProgrammePage {
  if (loc.kind !== 'path' || loc.section !== 'programs' || !loc.dirSlash || loc.path === '' || loc.path.includes('/')) {
    return { kind: 'not-programme', why: 'not-a-folder-page' };
  }
  const slug = loc.path;
  if (slug === PROGRAMME_TEMPLATE_SLUG) return { kind: 'not-programme', why: 'template' };
  if (!isProgramSlug(slug)) return { kind: 'not-programme', why: 'not-a-slug' };
  const mode: EntryMode = loc.ref === null ? 'default' : 'ref';
  const ledgerPath = `${slug}.md`;
  const under = `${slug}/`;
  const answer: ProgrammePage = { kind: 'programme', slug, name: programmeNameFromSlug(slug) };
  const listed = (e: DocsTreeOk['entries'][number]): boolean => entryView(e, tree.drafts, mode).listed;
  if (tree.entries.some((e) => e.section === 'programs' && e.path === ledgerPath && listed(e))) return answer;
  if (tree.entries.some((e) => e.section === 'programs' && e.path.startsWith(under) && listed(e))) {
    return { kind: 'not-programme', why: 'notes-no-ledger' };
  }
  return answer;
}

// ---- W98 build 3, Task 3.2: the rows and marks (design 5.2, 6.1, 6.3, 6.4) ----

/** Every word the list itself says (design 6.1 and 6.3; the arms' sentences of 4.3 are `ARM_TEXT`'s, and the two sentences
 *  build 2 exported are referenced here, never restated). `{…}` are filled by `fillSentence`; `{s}` is `pluralS`'s. */
export const PROGRAMME_LIST_TEXT = {
  /** The small word above the list's heading (D-9362). */
  eyebrow: 'Programme',
  /** The button beside "… Refresh to list it." (design 4.3, rows 6 and 7). */
  refresh: 'Refresh',
  /** A group's word and its count (6.1). */
  groupHeading: '{group} {n}',
  /** The count line (6.1): "1 document" for one, by the tree's own plural idiom. */
  count: '{count} document{s} · {k} key',
  /** The same when the scan stopped at its cap: "at least" before the count. */
  countAtLeast: 'at least {count} document{s} · {k} key',
  /** Added after the count line when entries were cut. */
  countCut: 'Showing {listed} of {count}',
  /** Between the count line and what follows it. */
  countJoin: ' · ',
  marks: {
    key: 'Key',
    notOnDefault: 'not on the default branch',
    onBranch: 'on {branch}',
    onBranchNow: 'on this branch now; Refresh to list it',
    defaultCarriesDefaultView: 'on the default branch; Refresh to list it',
    defaultCarriesRefView: 'on the default branch',
    otherBranchesUnchecked: 'other branches could not be checked',
  },
  /** A switched-off row's note (`nowhere`). */
  offNote: 'Not on any branch of this repository.',
  /** The lines under the count, each with its design source in `programmeListLines`. */
  notes: {
    noRecord: PROGRAMME_NO_RECORD_SENTENCE,
    defaultUnread: 'The default branch could not be read, so rows are not compared with it.',
    cappedLinks: 'Only the first {n} links and paths in the ledger were read.',
    ledgerOnly: 'The ledger names no documents yet.',
    keyUnmeasured: 'The key documents could not be read. Retry to check again.',
    pinRefused: "This programme's pinned spec has a path Docs does not open.",
  },
} as const;

/** One row of the list. A `link` opens at `href`; an `off` row (`nowhere`) is no link, takes no focus and carries its note. */
export type ProgrammeRowView =
  | {
    readonly kind: 'link'; readonly href: string; readonly title: string; readonly date: string | null;
    readonly detail: string; readonly marks: readonly string[];
  }
  | {
    readonly kind: 'off'; readonly title: string; readonly date: string | null; readonly detail: string; readonly note: string;
  };

/** Whether `branch` is the ref the page already views (a bare ref: a qualified one names no branch the lookup could). */
function branchIsInView(page: PathPage, branch: string): boolean {
  return page.ref?.kind === 'bare' && page.ref.name === branch;
}

/** The page's own address with `ref` in place of its ref, then `to` from there: every address is built by the one builder. */
function addressAt(page: PathPage, ref: DocsRefSpec | null, to: Parameters<typeof docsLocation>[1]): string {
  return docsPageUrl(docsLocation(docsLocation(page, { kind: 'same-page', project: page.project, ref }), to));
}

/** The address a row opens (design 5.2's table): `list-ref` at the page's ref; `default`, `unchecked`, `default-carries` and
 *  `unmeasured` at the default address; `branch` at `?ref=<branch>`, or, for a name that cannot be a link, at the default
 *  address where wave 88's fallback decides at open; `nowhere` opens nothing. */
function rowHref(e: DocsProgrammeEntry, page: PathPage): string | null {
  const to = { kind: 'path', section: e.section, path: e.path, dirSlash: false } as const;
  const w = e.where;
  switch (w.word) {
    case 'list-ref': return addressAt(page, page.ref, to);
    case 'default':
    case 'unchecked':
    case 'default-carries':
    case 'unmeasured': return addressAt(page, null, to);
    case 'branch':
      return addressAt(page, docsBranchAddressable(w.branch) ? { kind: 'bare', name: w.branch } : null, to);
    case 'nowhere': return null;
  }
}

/** A row's marks, in the design's sketches' order (6.2): Key; the branch the row opens at, or the default branch that carries
 *  it; not on the default branch (in any view); then, last, the lookup that could not be made ("adds", 6.1). */
function rowMarks(e: DocsProgrammeEntry, page: PathPage, view: ProgrammeView): string[] {
  const t = PROGRAMME_LIST_TEXT.marks;
  const marks: string[] = [];
  if (e.key) marks.push(t.key);
  const w = e.where;
  if (w.word === 'branch') {
    marks.push(branchIsInView(page, w.branch) ? t.onBranchNow : fillSentence(t.onBranch, { branch: w.branch }));
  } else if (w.word === 'default-carries') {
    marks.push(view === 'default' ? t.defaultCarriesDefaultView : t.defaultCarriesRefView);
  }
  if (e.onDefault === 'no') marks.push(t.notOnDefault);
  // Its own lookup failing (onDefault no) is the row's mark; a failed default listing (onDefault unmeasured) is the list's
  // one line under the count, and the row carries none.
  if (w.word === 'unmeasured' && e.onDefault === 'no') marks.push(t.otherBranchesUnchecked);
  return marks;
}

/** One entry as the list draws it (design 5.2 and 6.1). The title is a link's text, else the file-name title (`docTitle` of
 *  the leaf name); the date label is the file name's either way; the details are the path. */
export function programmeRowView(e: DocsProgrammeEntry, page: PathPage, view: ProgrammeView): ProgrammeRowView {
  const named = docTitle(leafName(e.path));
  const title = e.titleFrom === 'link' && e.title !== null ? e.title : named.title;
  const href = rowHref(e, page);
  if (href === null) {
    return { kind: 'off', title, date: named.date, detail: e.path, note: PROGRAMME_LIST_TEXT.offNote };
  }
  return { kind: 'link', href, title, date: named.date, detail: e.path, marks: rowMarks(e, page, view) };
}

/** A line under the count; `retry` is true for the one that offers Retry (key documents that could not be read). */
export interface ProgrammeNote { readonly text: string; readonly retry: boolean }

/**
 * The count line and the notes under it (design 6.1 and 6.3), in this order: no record of the programme (row 2: the facts
 * were unrecorded or the server has no store), the default branch could not be read (any `onDefault` unmeasured), the link cap
 * (5.6), a ledger that names nothing (`count` 1 and that one is the ledger), the key documents unmeasured (with Retry), and a
 * refused pin. The count says "at least" when the scan stopped at its cap and "Showing {listed} of {count}" when entries were cut.
 */
export function programmeListLines(a: DocsProgrammeOk): { count: string; notes: readonly ProgrammeNote[] } {
  const t = PROGRAMME_LIST_TEXT;
  const rows = a.groups.flatMap((g) => g.entries);
  const k = rows.filter((e) => e.key).length;
  const fields = { count: a.count, s: pluralS(a.count), k, listed: a.listed };
  const parts = [fillSentence(a.bounded.references ? t.countAtLeast : t.count, fields)];
  if (a.bounded.entries) parts.push(fillSentence(t.countCut, fields));
  const notes: ProgrammeNote[] = [];
  const say = (text: string, retry = false): void => { notes.push({ text, retry }); };
  if (a.facts === 'unrecorded' || a.facts === 'unavailable') say(t.notes.noRecord);
  if (a.ledger.onDefault === 'unmeasured' || rows.some((e) => e.onDefault === 'unmeasured')) say(t.notes.defaultUnread);
  if (a.bounded.references) say(fillSentence(t.notes.cappedLinks, { n: DOCS_PROGRAMME_MAX_LINKS.toLocaleString('en-US') }));
  const only = rows[0];
  if (a.count === 1 && rows.length === 1 && only !== undefined && only.section === 'programs' && only.path === a.ledger.path) {
    say(t.notes.ledgerOnly);
  }
  if (a.keyFrom === 'unmeasured') say(t.notes.keyUnmeasured, true);
  if (a.pin === 'refused') say(t.notes.pinRefused);
  return { count: parts.join(t.countJoin), notes };
}

/** A group's heading: the group word and its count (design 6.1). */
export function programmeGroupHeading(group: { group: string; entries: readonly unknown[] }): string {
  return fillSentence(PROGRAMME_LIST_TEXT.groupHeading, { group: group.group, n: group.entries.length });
}

/** The one action beside a failure's sentence, which the view draws and `programmeFailureView` chooses (design 4.3's last
 *  column and 5.3). `refresh` is the project refresh; `retry` the read again; the rest are links, named by where they go. */
export type ProgrammeAction =
  'refresh' | 'retry' | 'ledger-link' | 'default-link' | 'branch-link' | 'project-link' | 'programmes-link';

export interface ProgrammeFailureView {
  readonly sentence: string;
  readonly action: ProgrammeAction | null;
  /** The link's address for a `*-link` action; null for `refresh`, `retry` and no action. */
  readonly href: string | null;
  /** The link's words for a `*-link` action: the target's own name (the ledger's title, the branch, the home project, the
   *  section's label, the programme's name), since the design words no link; null otherwise. */
  readonly linkText: string | null;
  /** `arm`: the sentence and the action are the programme read's own, drawn as they are. `docs`: the read has nothing of its
   *  own to say (no action, and the sentence is the word's plain one: a client slot, or a word with no row of its own), so
   *  the reader's ordinary failure view draws it, with the Retry its retry class has. */
  readonly draw: 'arm' | 'docs';
}

/** The ledger's own address in the page's view, the programme's slug being the page's path. */
function ledgerAddress(page: PathPage): string {
  return docsPageUrl(docsLocation(page, { kind: 'path', section: 'programs', path: `${page.path}.md`, dirSlash: false }));
}

/** The same address with no ref: the default view of this list. */
function defaultViewAddress(page: PathPage): string {
  return docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: null }));
}

/**
 * What one failed or refused programme read says and offers (design 4.3, rows 3 to 12, and 5.3's `no-programme-route`): the
 * sentence is `programmeArmSentence`'s and the action is the row's. Row 6's ref-in-view arm comes first: a branch that is the
 * ref already in view is no redirect and no link, only Refresh. `facts` carries the failure body's context and the programme's
 * name; the page supplies its own project (row 11's body carries none) and the name from its slug. A word with no row of its
 * own (a docs word passed through, `bad-programme`) reads its base sentence with no action: the view's failure view gives it
 * the Retry its retry class has.
 */
export function programmeFailureView(
  word: ProgrammeWord, why: string | undefined, view: ProgrammeView, facts: ProgrammeArmFacts, page: PathPage,
): ProgrammeFailureView {
  const context: DocsFailureContext = { ...facts.context };
  if (typeof context.project !== 'string') context.project = page.project;
  const branch = typeof context.branch === 'string' ? context.branch : null;
  const branchInView = word === 'no-ledger' && why === 'branch' && branch !== null && branchIsInView(page, branch);
  const name = facts.name ?? programmeNameFromSlug(page.path);
  const sentence = programmeArmSentence(word, why, view, { ...facts, context, branchInView, name });
  const home = typeof facts.context?.project === 'string' ? facts.context.project : null;
  const linkTextOf = (action: ProgrammeAction | null): string | null => {
    switch (action) {
      case 'ledger-link': return docTitle(`${page.path}.md`).title;
      case 'branch-link': return branch;
      case 'project-link': return home;
      case 'programmes-link': return SECTION_LABEL.programs;
      case 'default-link': return name;
      case 'refresh':
      case 'retry':
      case null: return null;
    }
  };
  const plain = sentence === baseSentence(word, facts);
  const done = (action: ProgrammeAction | null, href: string | null): ProgrammeFailureView => ({
    sentence, action, href, linkText: linkTextOf(action), draw: action === null && plain ? 'docs' : 'arm',
  });
  switch (word) {
    case 'no-programme-route':
    case 'ledger-too-large':
      return done('ledger-link', ledgerAddress(page));
    case 'programme-unmeasured':
      return why === 'stat-pin' ? done('ledger-link', ledgerAddress(page)) : done('retry', null);
    case 'programme-elsewhere': {
      return home === null || home === page.project
        ? done(null, null)
        : done('project-link', docsPageUrl(docsLocation(page, { kind: 'same-page', project: home, ref: null })));
    }
    case 'no-such-programme':
      return done('programmes-link', docsPageUrl(docsLocation(page, { kind: 'section', section: 'programs' })));
    case 'no-ledger':
      switch (why) {
        case 'default-has': return done('default-link', defaultViewAddress(page));
        case 'default-carries':
          return view === 'default' ? done('refresh', null) : done('default-link', defaultViewAddress(page));
        case 'branch':
          if (branchInView) return done('refresh', null);
          return branch !== null && docsBranchAddressable(branch)
            ? done('branch-link', docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: { kind: 'bare', name: branch } })))
            : done(null, null);
        default: return done(null, null);
      }
    default:
      return done(null, null);
  }
}

/** The one redirect a read's answer asks for, and the note wave 88's redirect carries: `not-on-default` (row 6) or
 *  `elsewhere` (row 9, which has no sentence of its own: the note only marks the landing page as reached by a redirect). */
export interface ProgrammeRedirect { readonly href: string; readonly note: 'not-on-default' | 'elsewhere' }

/**
 * Rows 6 and 9 of design 4.3. Row 6 (`no-ledger`, why `branch`): the same address at `?ref=<branch>`, unless the branch is the
 * ref already in view (the Refresh arm answers) or cannot be a link. Row 9 (`programme-elsewhere`): the home project's same
 * address with no ref, a branch belonging to one project; none when the home is the page's own project. A page reached by a
 * redirect (`reached`) answers its row in place and never redirects again; every other row is no redirect.
 */
export function programmeRedirect(
  word: ProgrammeWord, why: string | undefined, context: DocsFailureContext, page: PathPage, reached: boolean,
): ProgrammeRedirect | null {
  if (reached) return null;
  if (word === 'no-ledger' && why === 'branch') {
    const branch = context.branch;
    if (typeof branch !== 'string' || !docsBranchAddressable(branch) || branchIsInView(page, branch)) return null;
    return {
      href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: { kind: 'bare', name: branch } })),
      note: 'not-on-default',
    };
  }
  if (word === 'programme-elsewhere') {
    const home = context.project;
    if (typeof home !== 'string' || home === page.project) return null;
    return { href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: home, ref: null })), note: 'elsewhere' };
  }
  return null;
}

/** The key of the entry-state record the list writes before it follows a row (design 6.4): the row's address. */
export const PROGRAMME_FOCUS_KEY = 'ccrcProgrammeFocus';

/** Where focus goes when the list is returned to (design 6.4): no record, none; on the page, the heading (restoring the opened
 *  row there is Later); in the drawer the recorded row when the list still holds it, else the heading. */
export function programmeListFocus(
  record: unknown, rows: readonly string[], surface: 'page' | 'drawer',
): { kind: 'row'; href: string } | { kind: 'heading' } | { kind: 'none' } {
  if (typeof record !== 'string') return { kind: 'none' };
  if (surface === 'page') return { kind: 'heading' };
  return rows.includes(record) ? { kind: 'row', href: record } : { kind: 'heading' };
}
