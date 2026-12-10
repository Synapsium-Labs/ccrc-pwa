// L1 (imports only the shared kernel, `../../../shared/`): the programme read's decisions (programme documents design
// 2026-12-03 sections 1.3, 4.3, 5.2 and 5.4; plan Task 2.4). Every function here is a pure function of values: no I/O, no
// clock, no randomness, and none of them throws on a hostile slug, path or pin. The route (L4, `routes.ts`) asks them in
// order and acts on each answer; it decides nothing itself:
//
//   0. `programmeSlugOk`          the slug gate, right after the query parse and before any read;
//   1. `programmeLedgerStep`      rows 1 to 5 of section 4.3, and the ledger's size check, from the listings;
//   2. `programmeDocSet`          the set, its key entries, its order and cut, and every entry's `where` (or `absent`);
//   3. `programmePin`             the pin the facts lend (never another project's), asked only when the set says so;
//   4. `programmeLookups`         which absent entries to look up (key first, at most eight);
//   5. `programmeLookupFind`      what one where answer found;
//   6. `programmeAnswer`          the `DocsProgrammeOk`, each absent entry's `where` from its lookup;
//   7. `programmeNoLedgerAnswer`  rows 6 to 12, for a read that found no ledger (the facts asked only after a lookup
//                                 measured `none`).
//
// The scanner's output type is not imported: `server/src/docs/ledgerScan.ts` is a sibling server file and an L1 file imports
// only from the shared kernel. `ProgrammeScanInput` and `LedgerRefInput` are the structural shapes this file reads, and the
// scanner's `LedgerScan` and `LedgerRawRef` are assignable to them (a case holds the two together).
import {
  DOCS_PATH_MAX_BYTES, DOCS_PROGRAMME_LEDGER_MAX_BYTES, DOCS_PROGRAMME_MAX_ENTRIES, DOCS_PROGRAMME_MAX_KEY, DOCS_PROGRAMME_MAX_LINKS,
  DOCS_PROGRAMME_MAX_LOOKUPS, DOCS_PROGRAMME_TITLE_MAX_CHARS,
  DOC_SECTIONS, DOC_SECTION_SLUGS, DOC_SECTION_WORDS, docTitle, docsBranchAddressable, docsLookupPlace, entryView,
  isListedDocument, resolveDocRef,
  type DocFilePin, type DocSectionSlug, type DocsEntry, type DocsFailure, type DocsFailureBody, type DocsOnDefault,
  type DocsProgrammeDropWord, type DocsProgrammeEntry, type DocsProgrammeFactsAnswer, type DocsProgrammeKeyFrom,
  type DocsProgrammeLookupWord, type DocsProgrammeOk, type DocsProgrammePin, type DocsProgrammeWhere, type DocsWhereOk,
  type DraftsFacts, type EntryMode,
} from '../../../shared/docs.js';
import { PROGRAMME_TEMPLATE_SLUG, isProgramSlug, isSpecPath } from '../../../shared/ledgers.js';

// ---- Shapes read and given ----

/** One reference the scanner found, as `ledgerReference` reads it: a link's target and cleaned text, or a span's target (the
 *  scanner already wrote it relative to the ledger's folder). A span has no text. */
export type LedgerRefInput = { form: 'link'; target: string; text: string } | { form: 'span'; target: string };

/** What the set decision reads of the scanner's output (`LedgerScan` is assignable): the references in document order, each
 *  with whether it sat in a list item of the key section, whether the heading was found, and whether the scan stopped at its
 *  reference cap. */
export interface ProgrammeScanInput {
  refs: readonly (LedgerRefInput & { key: boolean })[];
  keyHeading: boolean;
  capped: boolean;
}

/** One listing as the route reads it: the entries and the draft facts `entryView` needs, and the mode that view is read in
 *  (`default` for the committed listing, `ref` under `?ref=`). */
export interface ProgrammeViewListing {
  entries: readonly DocsEntry[];
  drafts: DraftsFacts;
  mode: EntryMode;
}

/** The default branch's committed listing, or the word its read failed with. In the default view the view's own listing is
 *  the default listing and this argument is not read; under `?ref=` it is the second listing, and a failed one is
 *  `unmeasured` (it never folds into "the default branch lacks it"). */
export type ProgrammeDefaultListing = readonly DocsEntry[] | { state: 'unmeasured'; cause: DocsFailure };

/** What the pin is when the set is decided: a pinned spec's repository path, not asked for yet (the key heading may make it
 *  unneeded; the decision answers `pinNeeded`), the facts could not be read, or there is none. */
export type ProgrammePinInput = { specPath: string } | 'not-needed-yet' | 'unmeasured' | 'none';

export interface ProgrammeSetInput {
  slug: string;
  refs: ProgrammeScanInput;
  view: ProgrammeViewListing;
  defaultListing: ProgrammeDefaultListing;
  pin: ProgrammePinInput;
}

/** What the decision itself settles about an entry's `where`: the view lists it (`list-ref`), the default listing has it
 *  (`default`), or, under `?ref=` with the default listing failed, `unmeasured` with that listing's word. `absent` is none
 *  of the wire's words: neither listing has it and a lookup is owed. */
export type ProgrammeSetWhere =
  | { word: 'list-ref' }
  | { word: 'default' }
  | { word: 'unmeasured'; cause: DocsProgrammeLookupWord }
  | { word: 'absent' };

/** A `DocsProgrammeEntry` whose `where` is decided or `absent`. */
export type ProgrammeSetEntry = Omit<DocsProgrammeEntry, 'where'> & { where: ProgrammeSetWhere };

export interface ProgrammeDocSet {
  /** True when no key heading was found and the pin was not given yet: the route asks the facts and calls the decision again. */
  pinNeeded: boolean;
  /** The entries to send: in the table's group rank, key rows first in key order, then the section's own order, cut to the
   *  entry cap with the key entries kept first. */
  entries: ProgrammeSetEntry[];
  /** Every distinct entry of the set, before the cut. */
  count: number;
  keyFrom: DocsProgrammeKeyFrom;
  pin: DocsProgrammePin;
  dropped: Partial<Record<DocsProgrammeDropWord, number>>;
  bounded: { references: boolean; entries: boolean };
  /** Whether the default branch has the ledger, as the entries' `onDefault` word (the ledger's own mark). */
  ledgerOnDefault: DocsOnDefault;
}

/** What one reference is once resolved from the ledger's own place (see `ledgerReference`). */
export type LedgerReferenceAnswer =
  | { ok: true; section: DocSectionSlug; path: string; text: string | null }
  | { ok: false; dropped: DocsProgrammeDropWord };

/** What one where answer found for one path (`programmeLookupFind`). */
export type ProgrammeLookupFind =
  | { kind: 'default-carries' }
  | { kind: 'branch'; branch: string }
  | { kind: 'none' }
  | { kind: 'cut' };

/** How a lookup ended: its find, or the failure word it ended in (it failed, ran out, or the box lacks the verb). */
export type ProgrammeLookup = ProgrammeLookupFind | { kind: 'failed'; word: DocsFailure };

/** One entry's lookup, by place, as the route hands the answer back. */
export interface ProgrammeLookupResult {
  section: DocSectionSlug;
  path: string;
  result: ProgrammeLookup;
}

/** The view's listing as the ledger step reads it: the entries, the draft facts, the mode, and the served commit and ref a
 *  committed show is pinned to. */
export interface ProgrammeStepView extends ProgrammeViewListing {
  ok: true;
  commit: string;
  served: string;
}

/** What the ledger step answers: a refusal (a failure body), the show to make (the pin, and the blob to memoise the scan by
 *  when the ledger is a committed blob, else null), or the ledger's own lookup. */
export type ProgrammeLedgerStep =
  | { kind: 'refuse'; body: DocsFailureBody }
  | { kind: 'show'; pin: DocFilePin; blob: string | null }
  | { kind: 'lookup' };

// ---- The one reference function (N20) ----

/** A reference, resolved. `resolveDocRef` reads it from the ledger's own place (`programs/<slug>.md`), so the grammar, the
 *  climb check and the section match are the reader's one code path. Only a `doc` answer in a section other than the
 *  programmes folder (N15: another programme's ledger is never counted) whose path is a listed document counts; everything
 *  else answers `null`, which is "not counted" and never "dropped". A counted path then passes the path gate
 *  (`docsLookupPlace`): a refusal is `dropped`, with its word. The fragment is dropped. A link with no text of its own
 *  answers `text` null. */
export function ledgerReference(slug: string, ref: LedgerRefInput): LedgerReferenceAnswer | null {
  const resolved = resolveDocRef(programmeLedgerPlace(slug), ref.target);
  if (resolved.kind !== 'doc' || resolved.section === 'programs' || !isListedDocument(resolved.path)) return null;
  const place = docsLookupPlace(resolved.section, resolved.path);
  if (!place.ok) return { ok: false, dropped: place.why };
  return { ok: true, section: place.section, path: place.path, text: ref.form === 'link' && ref.text !== '' ? ref.text : null };
}

// ---- The set ----

interface Item {
  section: DocSectionSlug;
  path: string;
  text: string | null;
  /** The order of its first key occurrence in the key section, or null when no reference of it sat there. */
  keyOrder: number | null;
  keyRank: number | null;
}

const placeKey = (section: string, path: string): string => `${section}/${path}`;

/** The pinned spec as a place: only a `specs` path made `{ section: 'specs', path }` by removing the section's folder, then
 *  through the one path gate. `null` is a refusal (not a specs path, not a document, or the gate said no). */
function pinnedSpecPlace(specPath: string): { section: DocSectionSlug; path: string } | null {
  const prefix = `${DOC_SECTIONS.specs}/`;
  if (!isSpecPath(specPath) || !specPath.startsWith(prefix)) return null;
  const rest = specPath.slice(prefix.length);
  if (!isListedDocument(rest)) return null;
  const place = docsLookupPlace('specs', rest);
  return place.ok ? { section: place.section, path: place.path } : null;
}

/** The newest referenced plan: the one whose file name carries the latest date (`docTitle`'s one rule); a plan with no date
 *  is never the newest, and a tie goes to the later path. */
function newestPlan(items: Iterable<Item>): Item | null {
  let best: Item | null = null;
  let bestDate = '';
  for (const it of items) {
    if (it.section !== 'plans') continue;
    const date = docTitle(it.path.slice(it.path.lastIndexOf('/') + 1)).date;
    if (date === null) continue;
    if (best === null || date > bestDate || (date === bestDate && it.path > best.path)) {
      best = it;
      bestDate = date;
    }
  }
  return best;
}

/** The display order: the table's group rank, then key rows first in key order, then the section's own order column (the
 *  programmes folder puts the ledger first, then the notes alphabetically). */
function displayOrder(ledgerPath: string): (a: Item, b: Item) => number {
  return (a, b) => {
    const rankDiff = DOC_SECTION_WORDS[a.section].groupRank - DOC_SECTION_WORDS[b.section].groupRank;
    if (rankDiff !== 0) return rankDiff;
    if (a.keyRank !== null || b.keyRank !== null) {
      if (a.keyRank === null) return 1;
      if (b.keyRank === null) return -1;
      return a.keyRank - b.keyRank;
    }
    if (a.section === 'programs') {
      if (a.path === ledgerPath) return b.path === ledgerPath ? 0 : -1;
      if (b.path === ledgerPath) return 1;
    }
    const sign = DOC_SECTION_WORDS[a.section].order === 'newest-first' ? -1 : 1;
    return a.path < b.path ? -sign : a.path > b.path ? sign : 0;
  };
}

/** The set decision (design 1.3 and 5.4, "The set, as a pure decision"). The ledger and every document under its folder
 *  come from the view's listing, by `entryView` (never a restatement of the draft rule). The ledger's references are
 *  resolved by `ledgerReference` and collapsed by place, the first text winning. Key entries are the key section's
 *  references (first `DOCS_PROGRAMME_MAX_KEY` marked, the rest listed unmarked), else the pinned spec and the newest
 *  referenced plan. The pin is given by the route (see `programmePin`); this function never asks for anything. */
export function programmeDocSet(input: ProgrammeSetInput): ProgrammeDocSet {
  const { slug, refs, view, defaultListing } = input;
  const ledgerPath = programmeLedgerPlace(slug).path;
  const dropped: Partial<Record<DocsProgrammeDropWord, number>> = {};
  const drop = (why: DocsProgrammeDropWord): void => {
    dropped[why] = (dropped[why] ?? 0) + 1;
  };
  const items = new Map<string, Item>();

  // The references, in document order: one item a place, the first text that exists, the first key occurrence.
  let keySeen = 0;
  for (const ref of refs.refs) {
    const r = ledgerReference(slug, ref);
    if (r === null) continue;
    if (!r.ok) {
      drop(r.dropped);
      continue;
    }
    const k = placeKey(r.section, r.path);
    let it = items.get(k);
    if (it === undefined) {
      it = { section: r.section, path: r.path, text: null, keyOrder: null, keyRank: null };
      items.set(k, it);
    }
    if (it.text === null && r.text !== null) it.text = r.text;
    if (refs.keyHeading && ref.key && it.keyOrder === null) {
      it.keyOrder = keySeen;
      keySeen += 1;
    }
  }

  // The ledger and the task notes, from the view's listing, through the draft rule and the path gate.
  const folder = `${slug}/`;
  for (const e of view.entries) {
    if (e.section !== 'programs' || !(e.path === ledgerPath || e.path.startsWith(folder))) continue;
    if (!isListedDocument(e.path) || !entryView(e, view.drafts, view.mode).listed) continue;
    const place = docsLookupPlace(e.section, e.path);
    if (!place.ok) {
      drop(place.why);
      continue;
    }
    const k = placeKey(place.section, place.path);
    if (!items.has(k)) items.set(k, { section: place.section, path: place.path, text: null, keyOrder: null, keyRank: null });
  }

  // The key entries.
  let keyFrom: DocsProgrammeKeyFrom;
  let pin: DocsProgrammePin;
  let keyed: Item[] = [];
  if (refs.keyHeading) {
    keyFrom = 'heading';
    pin = 'not-needed';
    keyed = [...items.values()].filter((it) => it.keyOrder !== null).sort((a, b) => a.keyOrder! - b.keyOrder!);
  } else if (input.pin === 'unmeasured') {
    keyFrom = 'unmeasured';
    pin = 'unmeasured';
  } else {
    const plan = newestPlan(items.values());
    let spec: Item | null = null;
    if (typeof input.pin === 'object') {
      const place = pinnedSpecPlace(input.pin.specPath);
      if (place === null) {
        pin = 'refused';
      } else {
        pin = 'used';
        const k = placeKey(place.section, place.path);
        spec = items.get(k) ?? { section: place.section, path: place.path, text: null, keyOrder: null, keyRank: null };
        items.set(k, spec);
      }
    } else {
      pin = 'none';
    }
    keyed = [spec, plan].filter((it): it is Item => it !== null);
    keyFrom = keyed.length > 0 ? 'fallback' : 'none';
  }
  keyed.slice(0, DOCS_PROGRAMME_MAX_KEY).forEach((it, i) => {
    it.keyRank = i + 1;
  });

  // Order, then the cut: the marked key entries are sent first, the rest follow in display order.
  const order = displayOrder(ledgerPath);
  const all = [...items.values()].sort(order);
  let sent = all;
  if (all.length > DOCS_PROGRAMME_MAX_ENTRIES) {
    const marked = all.filter((it) => it.keyRank !== null);
    const rest = all.filter((it) => it.keyRank === null);
    sent = [...marked, ...rest.slice(0, DOCS_PROGRAMME_MAX_ENTRIES - marked.length)].sort(order);
  }

  // Presence: the view's listing (by the draft rule) and the default branch's committed listing.
  const viewListed = new Set<string>();
  for (const e of view.entries) if (entryView(e, view.drafts, view.mode).listed) viewListed.add(placeKey(e.section, e.path));
  let defaultListed: Set<string> | null;
  if (view.mode === 'default') {
    defaultListed = viewListed;
  } else if ('state' in defaultListing) {
    defaultListed = null;
  } else {
    defaultListed = new Set<string>();
    for (const e of defaultListing) if (entryView(e, view.drafts, 'default').listed) defaultListed.add(placeKey(e.section, e.path));
  }
  const failedCause: DocsProgrammeLookupWord = 'state' in defaultListing ? defaultListing.cause : 'cut';
  const onDefaultOf = (k: string): DocsOnDefault => (defaultListed === null ? 'unmeasured' : defaultListed.has(k) ? 'yes' : 'no');
  const whereOf = (k: string): ProgrammeSetWhere => {
    if (view.mode === 'ref' && viewListed.has(k)) return { word: 'list-ref' };
    if (defaultListed === null) return { word: 'unmeasured', cause: failedCause };
    return defaultListed.has(k) ? { word: 'default' } : { word: 'absent' };
  };

  const entries: ProgrammeSetEntry[] = sent.map((it) => {
    const k = placeKey(it.section, it.path);
    return {
      section: it.section,
      path: it.path,
      title: it.text,
      titleFrom: it.text === null ? 'file' : 'link',
      key: it.keyRank !== null,
      keyRank: it.keyRank,
      where: whereOf(k),
      onDefault: onDefaultOf(k),
    };
  });

  return {
    pinNeeded: !refs.keyHeading && input.pin === 'not-needed-yet',
    entries,
    count: all.length,
    keyFrom,
    pin,
    dropped,
    bounded: { references: refs.capped, entries: all.length > sent.length },
    ledgerOnDefault: onDefaultOf(placeKey(programmeLedgerPlace(slug).section, ledgerPath)),
  };
}

/** The pin the facts lend (design 5.5, N4): a recorded row whose home is null or the project asked lends its pinned spec
 *  (none when it names none); a row whose home is another project never lends it; no row and no store have none; an
 *  unreadable store is `unmeasured`. The route calls this only when the set says `pinNeeded`. */
export function programmePin(facts: DocsProgrammeFactsAnswer, project: string): { specPath: string } | 'unmeasured' | 'none' {
  switch (facts.state) {
    case 'recorded':
      if (facts.homeProject !== null && facts.homeProject !== project) return 'none';
      return facts.specPath === null ? 'none' : { specPath: facts.specPath };
    case 'unreadable':
      return 'unmeasured';
    case 'unrecorded':
    case 'unavailable':
      return 'none';
  }
}

// ---- The lookups ----

/** The absent entries to look up: key entries first in key order, then the rest in the set's order, at most
 *  `DOCS_PROGRAMME_MAX_LOOKUPS`. An entry past the bound has no lookup and `programmeAnswer` makes it `unchecked`. */
export function programmeLookups(set: ProgrammeDocSet): { section: DocSectionSlug; path: string }[] {
  const absent = set.entries.filter((e) => e.where.word === 'absent');
  const keyed = absent.filter((e) => e.keyRank !== null).sort((a, b) => a.keyRank! - b.keyRank!);
  const rest = absent.filter((e) => e.keyRank === null);
  return [...keyed, ...rest].slice(0, DOCS_PROGRAMME_MAX_LOOKUPS).map((e) => ({ section: e.section, path: e.path }));
}

/** What one where answer found: `default-carries` when the default branch carries the path (its own `carries`, or `skipped`,
 *  which says so when no carriers were computed); else the first carrier a link may carry (`docsBranchAddressable`, wave 88's
 *  rule), even when the answer was `bounded` (a find over a cut is a find); else `cut` when bounded, `none` when not. */
export function programmeLookupFind(where: DocsWhereOk): ProgrammeLookupFind {
  if (where.skipped === 'default-carries' || where.default?.carries === true) return { kind: 'default-carries' };
  const carrier = (where.carriers ?? []).find((c) => docsBranchAddressable(c.name));
  if (carrier !== undefined) return { kind: 'branch', branch: carrier.name };
  return where.bounded ? { kind: 'cut' } : { kind: 'none' };
}

// ---- The ledger's own step: rows 1 to 5 ----

const refuse = (body: DocsFailureBody): ProgrammeLedgerStep => ({ kind: 'refuse', body });

/** The slug gate (design 5.1): a programme slug (`isProgramSlug`), not the template's name, no leading `-`, and a ledger path
 *  the path gate admits. The route asks it right after the query parse, before any read, and answers `bad-programme` when it
 *  says no: `policy.ts` imports `shared/docs.ts` alone, and the programme grammar is `shared/ledgers.ts`'s, so the gate is
 *  here, its one owner. */
export function programmeSlugOk(slug: string): boolean {
  const place = programmeLedgerPlace(slug);
  return isProgramSlug(slug) && slug !== PROGRAMME_TEMPLATE_SLUG && !slug.startsWith('-')
    && docsLookupPlace(place.section, place.path).ok;
}

/** The ledger's own place, the one owner of its file name: the reference resolver reads from it, the set and the steps
 *  match the listing by it, the answer's `ledger` names it, and its lookup (rows 6 to 12) asks it of the where read. */
export function programmeLedgerPlace(slug: string): { section: 'programs'; path: string } {
  return { section: 'programs', path: `${slug}.md` };
}

/** What the route hands the scanner (its `LedgerScanOptions`): the reference cap, the title bound, the target bound (the
 *  path gate's own figure, `DOCS_PATH_MAX_BYTES`, applied to the target as written), and the folders a span may start with,
 *  which are every section's folder but the programmes folder's (a span into another ledger is never counted, N15, so the
 *  scan need not read one). */
export const PROGRAMME_SCAN_OPTIONS: { maxRefs: number; titleMax: number; targetMax: number; folders: readonly string[] } = Object.freeze({
  maxRefs: DOCS_PROGRAMME_MAX_LINKS,
  titleMax: DOCS_PROGRAMME_TITLE_MAX_CHARS,
  targetMax: DOCS_PATH_MAX_BYTES,
  folders: Object.freeze(DOC_SECTION_SLUGS.filter((s) => s !== 'programs').map((s) => DOC_SECTIONS[s])),
});

/** The slug gate as the route acts on it: pass, or the `bad-programme` body to send (L4 quotes no failure word). */
export function programmeSlugGate(slug: string): { ok: true } | DocsFailureBody {
  return programmeSlugOk(slug) ? { ok: true } : { ok: false, failure: 'bad-programme' };
}

/** Rows 1 to 5 of section 4.3 and the ledger's size check, first match from the top, from the view's listing, the default
 *  listing and the ledger's entry. A slug `programmeSlugOk` refuses answers `bad-programme` first: the route asks that gate
 *  before any listing is read, so this only keeps the function total. Then: 1, the view's listing failed (its body passed through unchanged); 2, the view lists the ledger and
 *  it opens by a show pin (a ledger over `DOCS_PROGRAMME_LEDGER_MAX_BYTES` by the listing's size is `ledger-too-large` instead,
 *  before any show; one listed with no size falls to the show's own refusal); 3, it opens only by a stat pin; 4, it opens
 *  nothing; 5, under `?ref=` the view lacks it and the default listing has it. Otherwise the ledger's own lookup is due. */
export function programmeLedgerStep(
  slug: string, view: ProgrammeStepView | DocsFailureBody, defaultListing: ProgrammeDefaultListing,
): ProgrammeLedgerStep {
  const place = programmeLedgerPlace(slug);
  const isLedger = (e: { section: DocSectionSlug; path: string }): boolean => e.section === place.section && e.path === place.path;
  if (!programmeSlugOk(slug)) return refuse({ ok: false, failure: 'bad-programme' });
  if (!view.ok) return refuse(view);
  const entry = view.entries.find(isLedger);
  if (entry !== undefined) {
    const shown = entryView(entry, view.drafts, view.mode);
    if (shown.listed) {
      if (shown.pin?.kind === 'stat') return refuse({ ok: false, failure: 'programme-unmeasured', why: 'stat-pin' });
      const opensNothing = refuse({ ok: false, failure: 'no-ledger', why: 'opens-none' });
      if (shown.opens === 'none' || shown.pin === null) return opensNothing;
      const size = shown.opens === 'draft' ? entry.draft?.size ?? null : entry.committed?.size ?? null;
      if (size !== null && size > DOCS_PROGRAMME_LEDGER_MAX_BYTES) {
        return refuse({ ok: false, failure: 'ledger-too-large', size, cap: DOCS_PROGRAMME_LEDGER_MAX_BYTES });
      }
      if (shown.opens === 'committed' && shown.pin.kind === 'blob') {
        return {
          kind: 'show', blob: shown.pin.sha,
          pin: { kind: 'committed', commit: view.commit, servedRef: view.served, section: place.section, path: place.path },
        };
      }
      if (shown.opens === 'draft' && shown.pin.kind === 'fp' && view.drafts.state === 'holder') {
        return {
          kind: 'show', blob: null,
          pin: { kind: 'draft', branch: view.drafts.branch, head: view.drafts.worktree.head, section: place.section, path: place.path, fp: shown.pin.sha },
        };
      }
      return opensNothing;
    }
  }
  if (view.mode === 'ref' && !('state' in defaultListing)) {
    const has = defaultListing.some((e) =>
      isLedger(e) && entryView(e, view.drafts, 'default').listed);
    if (has) return refuse({ ok: false, failure: 'no-ledger', why: 'default-has' });
  }
  return { kind: 'lookup' };
}

// ---- The ledger's own lookup: rows 6 to 12 ----

/** Rows 6 to 12 of section 4.3, in order, for a read that found no ledger in either listing. A lookup that names a branch,
 *  even a cut one, is row 6 (`no-ledger`, why `branch`: no answer redirects to the ref in view, the reader decides the
 *  words); the default branch carrying it is row 7; a lookup that failed, ran out or was cut with no find is row 8
 *  (`programme-unmeasured`, why its word, `cut` for a cut one). Only a measured, uncut `none` reaches `facts`, called once:
 *  a home in another project is `programme-elsewhere` with that project (row 9); a row whose home is null or this project
 *  is `no-ledger` why `none` (row 10); no row, or no store, is `no-such-programme` (row 11); a store that failed to read is
 *  `programme-unmeasured` why `facts` (row 12). */
export function programmeNoLedgerAnswer(
  lookup: ProgrammeLookup, facts: () => DocsProgrammeFactsAnswer, project: string,
): DocsFailureBody {
  switch (lookup.kind) {
    case 'branch':
      return { ok: false, failure: 'no-ledger', why: 'branch', branch: lookup.branch };
    case 'default-carries':
      return { ok: false, failure: 'no-ledger', why: 'default-carries' };
    case 'cut':
      return { ok: false, failure: 'programme-unmeasured', why: 'cut' };
    case 'failed':
      return { ok: false, failure: 'programme-unmeasured', why: lookup.word };
    case 'none': {
      const answer = facts();
      switch (answer.state) {
        case 'recorded':
          if (answer.homeProject !== null && answer.homeProject !== project) {
            return { ok: false, failure: 'programme-elsewhere', project: answer.homeProject };
          }
          return { ok: false, failure: 'no-ledger', why: 'none' };
        case 'unrecorded':
        case 'unavailable':
          return { ok: false, failure: 'no-such-programme' };
        case 'unreadable':
          return { ok: false, failure: 'programme-unmeasured', why: 'facts' };
      }
    }
  }
}

// ---- The answer ----

/** One absent entry's `where` and mark from its lookup: a branch, the default branch (so `onDefault` is `yes`), nowhere (a
 *  measured, uncut none), or unmeasured with the word the lookup ended in (`cut` when it was cut with no find). */
function lookedUp(result: ProgrammeLookup): { where: DocsProgrammeWhere; onDefault: DocsOnDefault | null } {
  switch (result.kind) {
    case 'branch':
      return { where: { word: 'branch', branch: result.branch }, onDefault: null };
    case 'default-carries':
      return { where: { word: 'default-carries' }, onDefault: 'yes' };
    case 'none':
      return { where: { word: 'nowhere' }, onDefault: null };
    case 'cut':
      return { where: { word: 'unmeasured', cause: 'cut' }, onDefault: null };
    case 'failed':
      return { where: { word: 'unmeasured', cause: result.word }, onDefault: null };
  }
}

/** The programme read's answer (design 5.2). Each absent entry takes its lookup's word; one with no lookup (past the bound)
 *  is `unchecked`, and `bounded.lookups` counts them. The `facts` word is `not-asked` when the key heading made the pin
 *  unneeded (or the route passed no facts), else the port's own state. The ledger's path and mark come from the set. */
export function programmeAnswer(
  set: ProgrammeDocSet, lookups: readonly ProgrammeLookupResult[],
  ledger: { served: string; commit: string; draft: boolean }, facts: DocsProgrammeFactsAnswer | null,
  project: string, slug: string,
): DocsProgrammeOk {
  const byPlace = new Map<string, ProgrammeLookup>();
  for (const l of lookups) byPlace.set(placeKey(l.section, l.path), l.result);
  let unchecked = 0;
  const buckets = new Map<DocSectionSlug, DocsProgrammeEntry[]>();
  for (const e of set.entries) {
    let where: DocsProgrammeWhere;
    let onDefault = e.onDefault;
    if (e.where.word === 'absent') {
      const result = byPlace.get(placeKey(e.section, e.path));
      if (result === undefined) {
        where = { word: 'unchecked' };
        unchecked += 1;
      } else {
        const found = lookedUp(result);
        where = found.where;
        onDefault = found.onDefault ?? onDefault;
      }
    } else {
      where = e.where;
    }
    const out: DocsProgrammeEntry = {
      section: e.section, path: e.path, title: e.title, titleFrom: e.titleFrom, key: e.key, keyRank: e.keyRank, where, onDefault,
    };
    const bucket = buckets.get(e.section);
    if (bucket === undefined) buckets.set(e.section, [out]);
    else bucket.push(out);
  }
  const groups = DOC_SECTION_SLUGS
    .filter((s) => buckets.has(s))
    .sort((a, b) => DOC_SECTION_WORDS[a].groupRank - DOC_SECTION_WORDS[b].groupRank)
    .map((s) => ({ group: DOC_SECTION_WORDS[s].listGroup, entries: buckets.get(s)! }));
  return {
    project,
    slug,
    facts: set.pin === 'not-needed' || facts === null ? 'not-asked' : facts.state,
    ledger: { path: programmeLedgerPlace(slug).path, served: ledger.served, commit: ledger.commit, draft: ledger.draft, onDefault: set.ledgerOnDefault },
    keyFrom: set.keyFrom,
    pin: set.pin,
    groups,
    count: set.count,
    listed: set.entries.length,
    bounded: { references: set.bounded.references, entries: set.bounded.entries, lookups: unchecked },
    dropped: set.dropped,
  };
}
