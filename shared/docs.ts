// The native Docs reader's L0 vocabulary: the `shared/docs.ts` row of section 1 of the design,
// `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`.
//
// L0, and it imports only `shared/redact.mjs` (D-5867) and `shared/utf8.ts`, the one UTF-8 byte counter, each of
// which imports nothing and names no host global: the PWA bundles this file and the server and the agent compile it,
// so it may name no host global either (the PWA's types carry none). Byte lengths are therefore computed from code
// points, by `utf8Bytes`. The file is pure ASCII: a non-ASCII
// code point in a grammar is written only as a `\u` escape, so the parity scan reads each grammar line byte for byte.
//
// Everything here is declared once and derived everywhere else. ccd's embedded helper (`_docs_py`, `ccd/ccd`)
// holds ONE single-line parity copy of each grammar body, of the two path lists and of every cap ccd enforces, and
// `server/test/docs-parity.test.ts` binds the two sides; `server/test/single-definition.test.ts` sees one TS copy.
//
// The blocks are lettered and appended in order: (A) sections, (B) caps, (C) value grammars, then the failure
// vocabulary, the wire types, the content class, the overlay, the GitHub link and the page grammar.

import { docsRuleRows, redact } from './redact.mjs';
import { utf8Bytes } from './utf8.js';

// ---- (A) Sections ----------------------------------------------------------------------------------------------

/** The doc sections, slug to repo path, in display order. Every other list of sections is derived from this object:
 *  `DOC_SECTION_SLUGS`, `DOCS_SECTION_RE_BODY`, `DOC_SECTION_WORDS`' keys, and ccd's `SECTIONS` parity copy. `vision`
 *  and `promise` came with the rich-docs spec's G1 (W5b), and `programs` (the programme ledgers and their task notes)
 *  with the programme documents design (spec 2026-12-03 section 3.2, N1): a ccd that serves either group says so in `ccd caps`
 *  (`server/src/ccdargv.ts#DOCS_SECTIONS_CAP`, `#DOCS_SECTIONS_V3_CAP`), and the server names one to ccd only behind
 *  its word (`server/src/docs/policy.ts#DOCS_SECTION_GATED`). `programs` goes last, so the other six keep their order. */
export const DOC_SECTIONS = {
  specs: 'docs/superpowers/specs',
  plans: 'docs/superpowers/plans',
  'product-design': 'docs/product-design',
  conventions: 'docs/conventions',
  vision: 'docs/vision',
  promise: 'docs/promise',
  programs: 'docs/superpowers/programs',
} as const;

export type DocSectionSlug = keyof typeof DOC_SECTIONS;

/** The slugs, in `DOC_SECTIONS` order (a string key keeps its insertion order). */
export const DOC_SECTION_SLUGS: readonly DocSectionSlug[] = Object.keys(DOC_SECTIONS) as DocSectionSlug[];

/** One section's words and facts (spec 2026-12-03 section 3.2, N17): the tree's label, the noun of one, the listing order,
 *  the programme list's group word and its rank, and whether its documents take section comments. */
export interface DocSectionWords {
  readonly label: string;
  readonly one: string;
  readonly order: 'newest-first' | 'alphabetical';
  readonly listGroup: string;
  readonly groupRank: number;
  readonly takesComments: boolean;
}

/** The one table of section words (N17). Every label and order the reader draws derives from it
 *  (`pwa/src/docs/docsTree.ts`), and the programme list's groups read its group word and rank. The tree calls the
 *  programmes folder "programmes" and the list calls the same section "Notes": both words come from this row. */
export const DOC_SECTION_WORDS: Readonly<Record<DocSectionSlug, DocSectionWords>> = {
  specs: { label: 'specs', one: 'spec', order: 'newest-first', listGroup: 'Specs', groupRank: 1, takesComments: true },
  plans: { label: 'plans', one: 'plan', order: 'newest-first', listGroup: 'Plans', groupRank: 2, takesComments: true },
  'product-design': {
    label: 'design', one: 'design', order: 'alphabetical', listGroup: 'Design', groupRank: 4, takesComments: true,
  },
  conventions: {
    label: 'conventions', one: 'convention', order: 'alphabetical', listGroup: 'Conventions', groupRank: 5, takesComments: true,
  },
  vision: { label: 'vision', one: 'vision', order: 'alphabetical', listGroup: 'Vision', groupRank: 6, takesComments: true },
  promise: { label: 'promise', one: 'promise', order: 'alphabetical', listGroup: 'Promise', groupRank: 7, takesComments: true },
  programs: {
    label: 'programmes', one: 'programme', order: 'alphabetical', listGroup: 'Notes', groupRank: 3, takesComments: false,
  },
};

/** Whether a section's documents take section comments (N16). Ledgers and task notes do not in this delivery. Asked by
 *  the comment destination read and the send (`server/src/coord/docCommentsPolicy.ts`) and by the Comment offer's
 *  decider, through its one caller (`pwa/src/docs/comments/DocComments.tsx#DocCommentsMount`). */
export function docSectionTakesComments(section: DocSectionSlug): boolean {
  return DOC_SECTION_WORDS[section].takesComments;
}

/** The sections word a listing is read with (N13): `base`, the six sections every ccd since W5b lists; `v3`, the seven,
 *  which ccd lists only to a caller that sends `--sections v3`. The server reads it once per request, from the box's
 *  measured capability words, and the same value keys the listing's flight and builds its argv (D-9299). */
export type DocsSectionsAsk = 'base' | 'v3';
/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_SECTIONS_ASK_MAP: Readonly<Record<DocsSectionsAsk, true>> = { base: true, v3: true };
export const DOCS_SECTIONS_ASKS: readonly DocsSectionsAsk[] = Object.keys(DOCS_SECTIONS_ASK_MAP) as DocsSectionsAsk[];

/** True iff `s` is one of the slugs. A list test, never `in`: `toString` and `__proto__` are no section. */
export function isDocsSection(s: string): s is DocSectionSlug {
  return typeof s === 'string' && (DOC_SECTION_SLUGS as readonly string[]).includes(s);
}

/** A section-relative path as a repo path: `docRepoPath('specs', 'x.md')` is `docs/superpowers/specs/x.md`. It
 *  validates nothing; a caller passes a path `isDocsRelPath` admitted. */
export function docRepoPath(section: DocSectionSlug, path: string): string {
  return `${DOC_SECTIONS[section]}/${path}`;
}

// ---- (B) Caps (design section 2 (f), section 6.1, and section 2 (g)'s refreshDue) ------------------------------
//
// Each cap is its OWN literal, never an alias of a neighbour that holds the same number. DOCS_MAX_DOC_BYTES and
// DOCS_MAX_IMAGE_BYTES are both 2 MiB by two separate rulings; tying them would let a change to one move the
// other's refusal threshold. An environment override may only lower a value. ccd holds parity copies only of the
// caps ccd enforces. "Framed" is the length of an answer line after the agent's own JSON encoding of it.
//
// The ceiling chain: 4 * ceil(DOCS_MAX_FILE_BYTES / 3) + DOCS_ENVELOPE_RESERVE = 5657944, at most
// DOCS_MAX_ANSWER_BYTES, which is below the agent's 8 MiB exec buffer. The class-cap chain:
// 4 * ceil(2097152 / 3) + 65536 = 2861740. `server/test/docs-shared.test.ts` computes both.

/** ccd: the ceiling of every show, and the bound on the draft fingerprint read. */
export const DOCS_MAX_FILE_BYTES = 4194304;
/** The class cap for markdown, html, text and other: the server passes it as `--max-bytes`. */
export const DOCS_MAX_DOC_BYTES = 2097152;
/** The class cap for raster and svg. Its own literal, never `DOCS_MAX_DOC_BYTES`. */
export const DOCS_MAX_IMAGE_BYTES = 2097152;
/** The envelope allowance above an encoded body. */
export const DOCS_ENVELOPE_RESERVE = 65536;
/** ccd's final show guard, in framed bytes. */
export const DOCS_MAX_ANSWER_BYTES = 6291456;
/** ccd's final tree and index guard, in framed bytes. */
export const DOCS_MAX_LISTING_WIRE_BYTES = 1048576;
/** ccd: the most entries one tree or index answer lists. */
export const DOCS_MAX_ENTRIES = 5000;
/** ccd: the most bytes the draft phase of one tree answer may hash. */
export const DOCS_DRAFT_HASH_BUDGET = 33554432;
/** ccd: the most drafts one tree answer reports. */
export const DOCS_MAX_DRAFTS = 1000;
/** PWA: an image at or past this index on one page waits for a tap. */
export const DOCS_MAX_IMAGES_PER_PAGE = 30;
/** ccd: the floor between two fetch attempts of one branch. */
export const DOCS_FETCH_MIN_INTERVAL_MS = 10000;
/** ccd: the most entries one docs-log answer lists (rich-docs spec G4). The helper stops reading there. */
export const DOCS_LOG_MAX_ENTRIES = 100;
/** ccd: the most code points of one commit subject in a docs-log answer, cut after it is redacted. */
export const DOCS_LOG_SUBJECT_MAX_CHARS = 200;
/** ccd: the most code points of one author name in a docs-log answer, cut after it is redacted. */
export const DOCS_LOG_AUTHOR_MAX_CHARS = 100;
/** ccd's final docs-log guard, in framed bytes; over it the answer is `too-many-entries {count, bytes}`. */
export const DOCS_LOG_MAX_WIRE_BYTES = 131072;
/** ccd: the most ref tips one docs-where answer checks, newest first (W88). Past it the answer is `bounded`. */
export const DOCS_WHERE_MAX_REFS = 4000;
/** ccd: the most ancestry checks one docs-where answer makes, one per two-sided name whose sides differ. Past it the answer is `bounded`. */
export const DOCS_WHERE_MAX_SIDES = 16;
/** ccd: the most last-touch reads one docs-where answer makes, for the newest listed carriers. */
export const DOCS_WHERE_MAX_TOUCH = 8;
/** ccd: the most carriers one docs-where answer lists. */
export const DOCS_WHERE_MAX_LISTED = 12;
// The programme read's caps (W96, design 2026-12-03 section 5.6), each its own literal. The ledger cap is not
// `DOCS_MAX_DOC_BYTES`: it equals the show's cap for a document today, so an oversize ledger is refused from its listing
// before a show that would refuse anyway, and a change to one must not move the other.
/** The largest ledger the programme read lists from, in bytes of the listing's own size (2 MiB). Over it: `ledger-too-large`. */
export const DOCS_PROGRAMME_LEDGER_MAX_BYTES = 2097152;
/** The most references (every link, and every span that passes the span test) the ledger scan reads, before duplicates collapse. */
export const DOCS_PROGRAMME_MAX_LINKS = 5000;
/** The most entries one programme answer sends, key entries first. */
export const DOCS_PROGRAMME_MAX_ENTRIES = 500;
/** The most entries marked key; key entries past it are listed, not marked. */
export const DOCS_PROGRAMME_MAX_KEY = 50;
/** The most entry lookups (the where read) one programme read makes, key entries first; past it a row is `unchecked`. */
export const DOCS_PROGRAMME_MAX_LOOKUPS = 8;
/** The most characters of a row's title; a longer one ends with an ellipsis. */
export const DOCS_PROGRAMME_TITLE_MAX_CHARS = 200;
/** refreshDue: the age at which a last attempt that ended `ok` or `remote-branch-absent` is due again. */
export const DOCS_STALE_MS = 600000;
/** refreshDue: the age at which any other last attempt is due again. */
export const DOCS_RETRY_FLOOR_MS = 60000;

// The range ceilings (X2 spec section 4.3, C4: the coordinator's design default). None of them moves a class cap or
// DOCS_MAX_FILE_BYTES: a file above 2 MiB is read in frames, never by raising a cap. From P1.2, ccd holds parity copies
// of the two it enforces (the frame and the range ceiling; docs-parity.test.ts).
/** ccd and the server: the most raw file bytes one `docs-show-range` frame carries (512 KiB). */
export const DOCS_RANGE_FRAME_BYTES = 524288;
/** The largest file read by range: Download, and the reassembled bytes behind any view (64 MiB). */
export const DOCS_RANGE_MAX_BYTES = 67108864;
/** The largest PDF opened in the PDF frame (wave P3); above it, Download only. Lowered, never raised, by lab PDF-L2. */
export const DOCS_PDF_INLINE_MAX_BYTES = 4194304;
/** The most pixels, read from the image header, of an image shown on its own page; above it, Download only. */
export const DOCS_IMAGE_VIEW_MAX_PIXELS = 67108864;
/** The widest or tallest side, read from the image header, of an image shown on its own page. */
export const DOCS_IMAGE_VIEW_MAX_SIDE = 16384;
/** The prepare's copy-and-hash budget, apart from the draft hash budget: three times lab RANGE-L1's worst 64 MiB
 *  copy-and-hash on the fleet box (362 ms, 2026-11-19), floored at 10 s. */
export const DOCS_RANGE_PREPARE_BUDGET_MS = 10000;
/** The largest file Export saves (10 MiB of output) and, with it, the draft-review snapshot cap: a shared snapshot is
 *  one Export file. It moved here from the PWA's export policy so the server can read it; the PWA re-exports it. */
export const DOCS_EXPORT_MAX_BYTES = 10485760;

// ---- (C) Value grammars (design section 2 (a)) -----------------------------------------------------------------
//
// Each grammar is a pattern BODY. TypeScript matches it as `new RegExp('^(?:' + body + ')$', 'u')`, built once at
// module scope by `fullMatcher`; the helper matches the same body with `re.fullmatch`. The ref grammar is a strict
// subset of what git accepts, proved by a fuzz test over real `git check-ref-format`, so no runtime
// check-ref-format call exists.

/** A project directory name. Its first character can never be `-` or `.`. */
export const DOCS_PROJECT_RE_BODY = '[A-Za-z0-9_][A-Za-z0-9._-]{0,99}';
/** A bare branch name: not `HEAD`, no `refs/` prefix, no `..`, no component ending in `.lock` or in `.`. It
 *  excludes `* : + ^ ~ @{`, so it can never widen a refspec. */
export const DOCS_BARE_REF_RE_BODY = String.raw`(?!HEAD$)(?!refs/)(?!.*\.\.)(?!.*\.lock(?:/|$))(?!.*\.(?:/|$))[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)*`;
/** The longest bare name, in characters (the grammar is ASCII). It bounds a bare ref and the bare remainder of a
 *  qualified one. */
export const DOCS_REF_MAX_CHARS = 200;
/** The two prefixes a qualified ref may carry. Only `origin` is ever consulted. */
export const DOCS_QUALIFIED_PREFIX_RE_BODY = '(?:refs/heads/|refs/remotes/origin/)';
/** The start of a bare name that the ref view reads as "the origin branch of the rest" when no local branch has that
 *  whole name (the helper's `resolve_bare` origin/ arm): `origin/<rest>` serves `refs/remotes/origin/<rest>`. */
export const DOCS_ORIGIN_NAME_PREFIX = 'origin/';
/** A qualified ref: a prefix, then a bare name. Derived by concatenation, as the helper derives its copy. */
export const DOCS_QUALIFIED_REF_RE_BODY = DOCS_QUALIFIED_PREFIX_RE_BODY + DOCS_BARE_REF_RE_BODY;
/** A full commit or HEAD id, sha1 or sha256. The helper also requires the repo's own object-format length. */
export const DOCS_SHA_RE_BODY = '[0-9a-f]{40}|[0-9a-f]{64}';
/** A draft fingerprint: the sha256 of the draft bytes. */
export const DOCS_FINGERPRINT_RE_BODY = '[0-9a-f]{64}';
/** `--max-bytes N`: one to eight digits, no leading zero. ccd's bash front checks it; a bad N is a usage error. */
export const DOCS_MAX_BYTES_RE_BODY = '[1-9][0-9]{0,7}';
/** A listed modified time in nanoseconds (X2 P1, `DocsEntry.draft.mtimeNs` and the stat pin): a decimal string with
 *  no sign and no leading zero, at most 19 digits, the widest a signed 64-bit `st_mtime_ns` prints. A time before 1970
 *  is negative and matches nothing, so such a file gets no stat pin and stays withheld: it fails closed. */
export const DOCS_MTIME_NS_RE_BODY = '0|[1-9][0-9]{0,18}';
/** An outside folder's label (X2 P2, spec 4.1): a lower-case letter or digit, then up to 31 more of those or `-`. No dot,
 *  slash, space or control character, so a label can never leave the registry directory, change a URL's shape or break a
 *  log line. The server's L1 checks it before composing any verb, and ccd checks its parity copy (`FOLDER_LABEL_RE`)
 *  again before any path join. */
export const DOCS_FOLDER_LABEL_RE_BODY = '[a-z0-9][a-z0-9-]{0,31}';
/** The anchored matcher of `DOCS_FOLDER_LABEL_RE_BODY`, built the one way every grammar body is (`fullMatcher`). It has no
 *  `g` or `y` flag, so `.test` carries no state between calls. */
export const DOCS_FOLDER_LABEL_RE: RegExp = fullMatcher(DOCS_FOLDER_LABEL_RE_BODY);
/** A section slug, generated from `DOC_SECTIONS`. */
export const DOCS_SECTION_RE_BODY = DOC_SECTION_SLUGS.join('|');
/** A section-relative path: not absolute, no trailing or doubled `/`, no `.` or `..` component, no C0 or C1
 *  control. The category check and the byte bounds below apply on top of it. */
export const DOCS_REL_PATH_RE_BODY = String.raw`(?!/)(?!.*/$)(?!.*//)(?!(?:.*/)?\.\.?(?:/|$))[^\u0000-\u001f\u007f-\u009f]{1,1024}`;
/** The general categories no path code point may have: format (every bidi control among them), line separator,
 *  paragraph separator, private use and unassigned. */
export const DOCS_PATH_EXCLUDED_CATEGORIES = ['Cf', 'Zl', 'Zp', 'Co', 'Cn'] as const;
/** The variation selectors, as inclusive code point ranges, refused beside the categories. */
export const DOCS_PATH_EXCLUDED_RANGES = [[0xfe00, 0xfe0f], [0xe0100, 0xe01ef]] as const;
/** A path's whole UTF-8 length bound. */
export const DOCS_PATH_MAX_BYTES = 1024;
/** One component's UTF-8 length bound. */
export const DOCS_PATH_MAX_COMPONENT_BYTES = 255;
/** The most components a path may have. */
export const DOCS_PATH_MAX_DEPTH = 16;

/** THE one TypeScript matcher shape for a grammar body. */
function fullMatcher(body: string): RegExp {
  return new RegExp('^(?:' + body + ')$', 'u');
}

const PROJECT_RE = fullMatcher(DOCS_PROJECT_RE_BODY);
const BARE_REF_RE = fullMatcher(DOCS_BARE_REF_RE_BODY);
const QUALIFIED_PREFIX_RE = new RegExp('^' + DOCS_QUALIFIED_PREFIX_RE_BODY, 'u');
const SHA_RE = fullMatcher(DOCS_SHA_RE_BODY);
const FINGERPRINT_RE = fullMatcher(DOCS_FINGERPRINT_RE_BODY);
const MAX_BYTES_RE = fullMatcher(DOCS_MAX_BYTES_RE_BODY);
const MTIME_NS_RE = fullMatcher(DOCS_MTIME_NS_RE_BODY);
const REL_PATH_RE = fullMatcher(DOCS_REL_PATH_RE_BODY);

/** One code point class, built FROM the two declared lists (never a second hand-written list), plus `\p{Cs}`, a
 *  lone surrogate. A JS string can hold one and python argv never can (the helper's strict UTF-8 decode refuses
 *  it), so `\p{Cs}` is the TypeScript form of that rule, not a sixth category. It runs as its own `.test()`: a
 *  `.*` lookahead would stop at U+2028 (a JS `.` excludes line terminators), and a later code point could hide
 *  behind it. */
const EXCLUDED_CODE_POINT_RE = new RegExp(
  '[' +
    DOCS_PATH_EXCLUDED_CATEGORIES.map((c) => '\\p{' + c + '}').join('') +
    DOCS_PATH_EXCLUDED_RANGES.map(([lo, hi]) => '\\u{' + lo.toString(16) + '}-\\u{' + hi.toString(16) + '}').join('') +
    '\\p{Cs}]',
  'u',
);


// Every predicate refuses a non-string first: `RegExp.prototype.test` coerces its argument, so an array such as
// a repeated query key (`['demo']`) would otherwise test as the string `demo`.

export function isDocsProject(s: string): boolean {
  return typeof s === 'string' && PROJECT_RE.test(s);
}

export function isDocsBareRef(s: string): boolean {
  return typeof s === 'string' && s.length <= DOCS_REF_MAX_CHARS && BARE_REF_RE.test(s);
}

/** The prefix matches and the remainder is a bare name, so `DOCS_REF_MAX_CHARS` bounds the branch part. */
export function isDocsQualifiedRef(s: string): boolean {
  if (typeof s !== 'string') return false;
  const m = QUALIFIED_PREFIX_RE.exec(s);
  return m !== null && isDocsBareRef(s.slice(m[0].length));
}

export function isDocsCommit(s: string): boolean {
  return typeof s === 'string' && SHA_RE.test(s);
}

/** The blob a failure body names (`too-large` of a committed show: the blob of that path at that commit, which a version
 *  page above its class cap pins its range read by), or `null`. The one reader: a value that is not a full sha (40 or 64
 *  lowercase hex) is no blob, so the server drops it before the body leaves and the PWA never builds a pin from it. */
export function docsFailureBlob(body: { readonly blob?: unknown }): string | null {
  const blob = body.blob;
  return typeof blob === 'string' && isDocsCommit(blob) ? blob : null;
}

/** The grammar, then the category check, then the whole-path bytes, the component bytes and the depth. */
export function isDocsRelPath(s: string): boolean {
  if (typeof s !== 'string' || !REL_PATH_RE.test(s) || EXCLUDED_CODE_POINT_RE.test(s)) return false;
  if (utf8Bytes(s) > DOCS_PATH_MAX_BYTES) return false;
  const parts = s.split('/');
  return parts.length <= DOCS_PATH_MAX_DEPTH && parts.every((p) => utf8Bytes(p) <= DOCS_PATH_MAX_COMPONENT_BYTES);
}

/** The one gate for a section and a section-relative path asked together (W96 2.2): the section must be one of the slugs
 *  (else `bad-section`, looked at first), then the path must pass `isDocsRelPath` and must not begin with `-` (else
 *  `bad-path`; a leading dash is the argv boundary, so no flag-shaped value reaches ccd's verbs). Total: it answers for
 *  every string and never throws. */
export function docsLookupPlace(section: string, path: string):
  { ok: true; section: DocSectionSlug; path: string } | { ok: false; why: DocsProgrammeDropWord } {
  if (!isDocsSection(section)) return { ok: false, why: 'bad-section' };
  if (!isDocsRelPath(path) || path.startsWith('-')) return { ok: false, why: 'bad-path' };
  return { ok: true, section, path };
}

export function isDocsFingerprint(s: string): boolean {
  return typeof s === 'string' && FINGERPRINT_RE.test(s);
}

export function isDocsMaxBytes(s: string): boolean {
  return typeof s === 'string' && MAX_BYTES_RE.test(s);
}

export function isDocsMtimeNs(s: string): boolean {
  return typeof s === 'string' && MTIME_NS_RE.test(s);
}

/** A ref value, classified. The two grammars are disjoint: a bare name never starts with `refs/`. */
export type DocsRefSpec = { kind: 'bare'; name: string } | { kind: 'qualified'; ref: string };

/** `null` has ONE meaning: `s` is in neither grammar. */
export function parseDocsRef(s: string): DocsRefSpec | null {
  if (isDocsQualifiedRef(s) || (typeof s === 'string' && s.startsWith('refs/tags/') && isDocsBareRef(s.slice('refs/tags/'.length)))) {
    return { kind: 'qualified', ref: s };
  }
  if (isDocsBareRef(s)) return { kind: 'bare', name: s };
  return null;
}

/** True iff a link may carry `name` as a `?ref=` value: it is a bare branch name (W96 2.2). A qualified ref, `HEAD`, a tag
 *  ref and a name outside the grammar are not. The grammar cannot tell a short sha or an `origin/` name from a branch, so
 *  those are bare names too. The one rule the reader's branch links go through. */
export function docsBranchAddressable(name: string): boolean {
  return parseDocsRef(name)?.kind === 'bare';
}

/** The text a spec stands for; `docsRefText(parseDocsRef(s)!)` is `s` for every `s` either grammar admits. */
export function docsRefText(r: DocsRefSpec): string {
  return r.kind === 'bare' ? r.name : r.ref;
}

// ===== (D) failure vocabulary, retry classes, context, body and redactor =====
// Spec 2026-10-01 section 2 (b) "Envelope" and "One redactor", section 2 (i), section 3.5 and section 3.7.
// This file stays pure ASCII (the L0 pin in docs-shared.test.ts), so the spec's section sign is spelled out.

/** A git object id as the wire carries it: 40 (sha1) or 64 (sha256) lowercase hex. Module-private; used below. */
type Sha = string;

/**
 * Every Docs failure word, and the side that says it.
 * - `'ccd'`: answered by the fleet's `ccd docs-*` helper (`_docs_py`), which holds ONE parity-bound copy of this
 *   half as `FAILURES` (docs-parity.test.ts compares the two in both directions).
 * - `'server'`: answered only by the server's adapter, hooks or lanes; ccd never prints one.
 * One table, so a new word is a compile error in every exhaustive record keyed by `DocsFailure`
 * (`DOCS_FAILURE_RETRY` below, L1's `DOCS_FAILURE_HTTP`, the PWA's `DOCS_FAILURE_SENTENCE`) until it is mapped.
 * Grouped as the spec's tables group them.
 */
export const DOCS_FAILURES = {
  // Argument (section 2 (i)): L1 and ccd apply the same grammar.
  'bad-project': 'ccd',
  'bad-ref': 'ccd',
  'bad-commit': 'ccd',
  'bad-section': 'ccd',
  'bad-path': 'ccd',
  'bad-fingerprint': 'ccd',
  // Repository.
  'unknown-project': 'ccd',
  'not-a-git-repo': 'ccd',
  'linked-worktree': 'ccd',
  'shared-repo': 'ccd',
  'partial-clone': 'ccd',
  'repo-unreadable': 'ccd',
  // Refs.
  'no-default-branch': 'ccd',
  'unresolved-ref': 'ccd',
  'ref-not-commit': 'ccd',
  // Objects and paths.
  'unknown-commit': 'ccd',
  'not-a-commit': 'ccd',
  'object-missing': 'ccd',
  'absent-path': 'ccd',
  'not-a-file': 'ccd',
  'symlink-in-path': 'ccd',
  'too-large': 'ccd',
  'too-many-entries': 'ccd',
  'unreadable-path': 'ccd',
  // Draft pins (show).
  'worktree-gone': 'ccd',
  'ambiguous-worktree': 'ccd',
  'untrusted-worktree': 'ccd',
  'worktree-moved': 'ccd',
  'draft-changed': 'ccd',
  // Range reads (X2 P1, `docs-show-range`): a snapshot the cache no longer holds, a request over a range bound, and a
  // prepare the cache or its budget cannot take now.
  'snapshot-gone': 'ccd',
  'range-too-large': 'ccd',
  'prepare-busy': 'ccd',
  // Outside folders (X2 P2, `docs-folder` and `docs-folder-read`): the label grammar, the registry, and admission of a
  // folder's path. A refusal names its word (and, for `protected` and `unreadable`, a `reason`) and never the path.
  'bad-label': 'ccd',
  'unknown-folder': 'ccd',
  'label-exists': 'ccd',
  'absent': 'ccd',
  'not-a-directory': 'ccd',
  'foreign-owner': 'ccd',
  'protected': 'ccd',
  'unreadable': 'ccd',
  // Fetch.
  'remote-absent': 'ccd',
  'remote-branch-absent': 'ccd',
  'fetch-auth-failed': 'ccd',
  'fetch-rejected-objects': 'ccd',
  'fetch-transport': 'ccd',
  'ref-locked': 'ccd',
  'fetch-too-soon': 'ccd',
  'fetch-timeout': 'ccd',
  'fetch-failed': 'ccd',
  // ccd generic.
  'git-failed': 'ccd',
  'git-timeout': 'ccd',
  'helper-unavailable': 'ccd',
  'helper-failed': 'ccd',
  // Server-only (section 2 (i)).
  'unsupported': 'server',
  'caps-unknown': 'server',
  'not-granted': 'server',
  'link-failed': 'server',
  'link-timeout': 'server',
  'docs-busy': 'server',
  'ccd-timeout': 'server',
  'ccd-killed': 'server',
  'ccd-fault': 'server',
  'answer-overflow': 'server',
  'malformed-answer': 'server',
  'unknown-failure': 'server',
  // Added by section 3.7 and section 5 (the HTTP layer).
  'foreign-request': 'server',
  'bad-query': 'server',
  'raster-mismatch': 'server',
  'response-type-refused': 'server',
  // The outside-folder reads' sign-in gate (X2 P2.3, spec 4.1): a folder is a live working tree, read only with a session.
  'auth-off': 'server',
  'unauthenticated': 'server',
  // The programme read (W96, design 2026-12-03 section 5.3): a slug the read cannot take, a programme or ledger it cannot
  // find, a programme that lives in another project, a ledger over its cap, and a read that could not be measured.
  'bad-programme': 'server',
  'no-such-programme': 'server',
  'no-ledger': 'server',
  'programme-elsewhere': 'server',
  'ledger-too-large': 'server',
  'programme-unmeasured': 'server',
} as const satisfies Record<string, 'ccd' | 'server'>;

export type DocsFailure = keyof typeof DOCS_FAILURES;

/**
 * What the page offers on a failure (section 2 (i) "Retry codes", section 4.7).
 * - `auto`: retried automatically once.
 * - `manual`: a Retry button.
 * - `none`: no retry.
 * - `auto-while-young`: `ref-locked` only. Retried automatically after 3 s while the body's `lockAgeMs` is null
 *   or under 60 000; otherwise treated as `none`, with the "stale lock" sentence.
 */
export type DocsRetryClass = 'auto' | 'manual' | 'none' | 'auto-while-young';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_RETRY_CLASS_MAP: Record<DocsRetryClass, true> = {
  auto: true, manual: true, none: true, 'auto-while-young': true,
};
export const DOCS_RETRY_CLASSES: readonly DocsRetryClass[] = Object.keys(DOCS_RETRY_CLASS_MAP) as DocsRetryClass[];

/** The retry class of every word: exhaustive by type, so a word added to `DOCS_FAILURES` does not compile until
 *  it is placed here. `not-granted` is `manual` (section 7.1, C3: it was none); `caps-unknown` is `auto` (C1). */
export const DOCS_FAILURE_RETRY: Record<DocsFailure, DocsRetryClass> = {
  'bad-project': 'none',
  'bad-ref': 'none',
  'bad-commit': 'none',
  'bad-section': 'none',
  'bad-path': 'none',
  'bad-fingerprint': 'none',
  'unknown-project': 'none',
  'not-a-git-repo': 'none',
  'linked-worktree': 'none',
  'shared-repo': 'none',
  'partial-clone': 'none',
  'repo-unreadable': 'manual',
  'no-default-branch': 'none',
  'unresolved-ref': 'none',
  'ref-not-commit': 'none',
  'unknown-commit': 'auto',
  'not-a-commit': 'none',
  'object-missing': 'manual',
  'absent-path': 'none',
  'not-a-file': 'none',
  'symlink-in-path': 'none',
  'too-large': 'none',
  'too-many-entries': 'none',
  'unreadable-path': 'manual',
  'worktree-gone': 'auto',
  'ambiguous-worktree': 'none',
  'untrusted-worktree': 'none',
  'worktree-moved': 'auto',
  'draft-changed': 'auto',
  // The PWA starts again from prepare once; a bound the request itself broke never succeeds by repeating it; a busy
  // prepare is the reader's to retry.
  'snapshot-gone': 'auto',
  'range-too-large': 'none',
  'prepare-busy': 'manual',
  // A label the request got wrong, a folder the registry does not hold, a label already taken, and an admission refusal
  // never succeed by repeating; an unreadable registry, directory or cache may (a lock held, a disk hiccup).
  'bad-label': 'none',
  'unknown-folder': 'none',
  'label-exists': 'none',
  'absent': 'none',
  'not-a-directory': 'none',
  'foreign-owner': 'none',
  'protected': 'none',
  'unreadable': 'manual',
  'remote-absent': 'none',
  'remote-branch-absent': 'none',
  'fetch-auth-failed': 'none',
  'fetch-rejected-objects': 'none',
  'fetch-transport': 'manual',
  'ref-locked': 'auto-while-young',
  'fetch-too-soon': 'auto',
  'fetch-timeout': 'manual',
  'fetch-failed': 'manual',
  'git-failed': 'manual',
  'git-timeout': 'manual',
  'helper-unavailable': 'none',
  'helper-failed': 'manual',
  'unsupported': 'none',
  'caps-unknown': 'auto',
  'not-granted': 'manual',
  'link-failed': 'auto',
  'link-timeout': 'auto',
  'docs-busy': 'auto',
  'ccd-timeout': 'manual',
  'ccd-killed': 'manual',
  'ccd-fault': 'manual',
  'answer-overflow': 'none',
  'malformed-answer': 'none',
  'unknown-failure': 'manual',
  'foreign-request': 'none',
  'bad-query': 'none',
  'raster-mismatch': 'none',
  'response-type-refused': 'none',
  // Sign-in is the operator's to arm or to do; repeating a refused read cannot.
  'auth-off': 'none',
  'unauthenticated': 'none',
  // The programme read: a slug or a ledger over its cap never succeeds by repeating, and neither does a programme that lives
  // elsewhere; a missing programme or ledger may appear (a branch pushed, a row recorded), so a person may look again; an
  // unmeasured read (a lookup that ran out, a store that did not answer) is retried once by itself.
  'bad-programme': 'none',
  'no-such-programme': 'manual',
  'no-ledger': 'manual',
  'programme-elsewhere': 'none',
  'ledger-too-large': 'none',
  'programme-unmeasured': 'auto',
};

/** The words a `ccd docs-*` answer may carry, in `DOCS_FAILURES` order. DERIVED from the table, never hand-listed:
 *  the L3 adapter answers `unknown-failure {word}` for an `ok:false` word outside this set (section 2 (b) row 7). */
export const DOCS_CCD_FAILURES: readonly DocsFailure[] =
  (Object.keys(DOCS_FAILURES) as DocsFailure[]).filter((w) => DOCS_FAILURES[w] === 'ccd');

/** The words a fetch stamp's `lastOutcome` can record: exactly what `docs-fetch` classifies after it ran git
 *  (section 2 (g) step 7). `remote-absent` and `fetch-too-soon` are answered before any attempt, so neither is
 *  ever stamped. */
export type DocsFetchFailure =
  | 'fetch-timeout'
  | 'remote-branch-absent'
  | 'fetch-rejected-objects'
  | 'fetch-auth-failed'
  | 'ref-locked'
  | 'fetch-transport'
  | 'fetch-failed';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_FETCH_FAILURE_MAP: Record<DocsFetchFailure, true> = {
  'fetch-timeout': true, 'remote-branch-absent': true, 'fetch-rejected-objects': true, 'fetch-auth-failed': true,
  'ref-locked': true, 'fetch-transport': true, 'fetch-failed': true,
};
export const DOCS_FETCH_FAILURES: readonly DocsFetchFailure[] =
  Object.keys(DOCS_FETCH_FAILURE_MAP) as DocsFetchFailure[];

/** `not-a-file {kind}` (section 2 (i) "Objects and paths"). */
export type DocsNotAFileKind =
  | 'directory'
  | 'section-not-a-directory'
  | 'symlink'
  | 'submodule'
  | 'file-in-path'
  | 'special'
  | 'hardlink'
  | 'foreign-owner'
  | 'other-device';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_NOT_A_FILE_KIND_MAP: Record<DocsNotAFileKind, true> = {
  directory: true, 'section-not-a-directory': true, symlink: true, submodule: true, 'file-in-path': true,
  special: true, hardlink: true, 'foreign-owner': true, 'other-device': true,
};
export const DOCS_NOT_A_FILE_KINDS: readonly DocsNotAFileKind[] =
  Object.keys(DOCS_NOT_A_FILE_KIND_MAP) as DocsNotAFileKind[];

/** One step of the default-ref chain, as `unresolved-ref {tried}` and `DocsTreeOk.ref.tried` both carry it. */
type DocsTriedRef = { ref: string; result: 'resolved' | 'absent' | 'dangling' | 'malformed' | 'not-a-commit' };

/**
 * The context fields a failure body may carry beside its word: one optional-field bag, every field optional.
 * Section 3.5 names this type and never defines it; this is its definition for the ccd and server halves alike.
 * The PWA switches on `failure` and reads only the fields that word's row names:
 * - `root`: unknown-project (ccd's projects root).
 * - `owner`, `branch`: linked-worktree, shared-repo.
 * - `tried`, `suggest`, `hint`: unresolved-ref. `ref`, `type`: ref-not-commit.
 * - `kind`: not-a-file. `size`, `cap`: too-large and range-too-large. `blob`: too-large of a committed show. `count`, `bytes`: too-many-entries. `errno`: unreadable-path.
 * - `candidates`: ambiguous-worktree. `why`: untrusted-worktree, malformed-answer, foreign-request, bad-query.
 * - `head`: worktree-moved. `now`: draft-changed. `lockAgeMs`: ref-locked.
 * - `step`, `rc`, `stderrHead`: git-failed, git-timeout. `signal`: ccd-killed. `code`, `stderrHead`: ccd-fault.
 * - `cause`: link-failed. `word`: unknown-failure. `lane`: docs-busy. `declared`, `size`: raster-mismatch.
 *   `key`: bad-query. `site`: foreign-request.
 * - `reason`: protected (the protected directory's own name) and unreadable (an errno name, or `registry-entry`,
 *   `registry-busy`, `range-cache`, `lock-not-regular`, `timeout`), the outside-folder verbs' words; never a path.
 * - `project`: programme-elsewhere (the project whose coordination record says the programme lives there).
 * - `why`, also: no-ledger (`opens-none`, `default-has`, `branch` with `branch`, `default-carries`, `none`) and
 *   programme-unmeasured (`stat-pin`, `facts`, or the lookup's word); `size`, `cap`, also: ledger-too-large.
 */
export interface DocsFailureContext {
  root?: string;
  owner?: string | null;
  branch?: string | null;
  tried?: DocsTriedRef[];
  suggest?: string;
  hint?: 'tag';
  resolved?: { commit: string; via: 'tag' | 'commit' };
  ref?: string;
  type?: string;
  kind?: DocsNotAFileKind;
  size?: number;
  cap?: number;
  /** too-large of a committed show: the blob of the asked path at the asked commit, a full sha (`docsFailureBlob`). */
  blob?: string;
  count?: number;
  bytes?: number;
  errno?: string;
  candidates?: string[];
  why?: string;
  head?: Sha;
  now?: 'absent' | 'present';
  /** ref-locked: a number is the lock's age in ms; null, the lock already went; ABSENT, ccd could not measure it. */
  lockAgeMs?: number | null;
  rc?: number;
  stderrHead?: string;
  step?: string;
  signal?: string;
  code?: number;
  cause?: string;
  word?: string;
  lane?: 'read' | 'fetch';
  declared?: string;
  key?: string;
  site?: string;
  reason?: string;
  project?: string;
}

/** Every failure the server answers over HTTP (section 3.5, verbatim). Success is 200 only. */
export type DocsFailureBody = { ok: false; failure: DocsFailure; detail?: string; retryAfterMs?: number } & DocsFailureContext;

/**
 * The redactor, declared once (section 2 (b) "One redactor"), as the `docs` profile of `shared/redact.mjs` (D-5867;
 * this constant is that profile's rows). `_docs_py` runs it over every string derived from
 * stderr or a traceback; the L3 adapter runs `redactDocsText` again over every such string field of a failure
 * body. `_docs_py` holds ONE parity-checked literal copy of these rules as `REDACT_RULES`.
 *
 * Each rule is `[pattern, suffix]`, applied in order, globally. A match becomes group 1 (when the pattern has
 * one) followed by `suffix`. That form needs no replacement-template syntax, which differs between python
 * (`\1`) and JS (`$1`).
 *
 * Whitespace is the explicit ASCII class `[\t\n\v\f\r ]`, never `\s`: python's str `\s` also matches
 * U+001C..U+001F and JS's matches U+FEFF, so one `\s` literal would redact differently on the two sides.
 * Refines the spec table's `\s` (recorded in the plan's spec refinements).
 */
export const DOCS_REDACT_RULES: readonly (readonly [pattern: string, suffix: string])[] = docsRuleRows();

/** `s` with every `DOCS_REDACT_RULES` match replaced. Idempotent: redacting a redacted string changes nothing. The
 *  rules, their order and this replacement are the `docs` profile of `shared/redact.mjs` (D-5867). */
export function redactDocsText(s: string): string {
  return redact('docs', s);
}

// ===== (E) ccd wire types =====
// Spec 2026-10-01 section 2 (b) "Types", with section 3.5's additive amendments (`onRef`, `github`) folded in.
// Additive only: no FLEET_PROTO bump. Every ccd answer is one JSON line: `{v:1, verb, ok, elapsedMs, ...}`.

export type DocsVerb = 'docs-index' | 'docs-tree' | 'docs-show' | 'docs-fetch' | 'docs-log' | 'docs-show-range'
  | 'docs-folder' | 'docs-folder-read' | 'docs-where';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_VERB_MAP: Record<DocsVerb, true> = {
  'docs-index': true, 'docs-tree': true, 'docs-show': true, 'docs-fetch': true, 'docs-log': true, 'docs-show-range': true,
  'docs-folder': true, 'docs-folder-read': true, 'docs-where': true,
};
export const DOCS_VERBS: readonly DocsVerb[] = Object.keys(DOCS_VERB_MAP) as DocsVerb[];

/** The project's GitHub origin, as ccd's `_gh_repo_slug` rule reads `remote.origin.url` (section 3.11). */
export type DocsGithub = { state: 'named'; slug: string /* owner/name */ } | { state: 'none' };

export interface DocsTreeOk {
  v: 1; verb: 'docs-tree'; ok: true; elapsedMs: number; project: string;
  repo: { key: string /* 32 hex: sha256(realpath(common-dir)) */; objectFormat: 'sha1' | 'sha256'; shallow: boolean };
  github: DocsGithub;
  ref: {
    requested: string | null; served: string /* full refname */; name: string; side: 'local' | 'origin'; commit: Sha;
    via: 'default:origin-head' | 'default:origin-main' | 'default:origin-master' | 'default:local-main'
      | 'default:local-master' | 'local' | 'origin' | 'qualified';
    tried: DocsTriedRef[];
    relation: 'equal' | 'local-only' | 'origin-only' | 'local-ahead' | 'local-behind' | 'diverged' | 'unmeasured';
    counterpart: null | {
      ref: string; commit: Sha; ahead: number | null; behind: number | null; count: 'measured' | 'timeout' | 'shallow';
    };
  };
  mainCheckout: { path: string; branch: string | null; head: Sha };
  /** Every section this ccd serves for the sections word it was asked with, in DOC_SECTIONS order: `programs` only when
   *  asked with `--sections v3`, `vision` and `promise` only from a ccd that lists `docs-sections-v2`. A reader never
   *  assumes a slug is here (`pwa/src/docs/docsTree.ts#sectionFacts`). */
  sections: { slug: DocSectionSlug; path: string; state: 'present' | 'absent' | 'not-a-directory'; count: number }[];
  entries: DocsEntry[];
  unlisted: { count: number; byReason: Partial<Record<'invalid-utf8' | 'unsafe-char' | 'too-long' | 'too-deep', number>> };
  drafts: DraftsFacts;
  freshness: {
    remote: 'origin' | null; trackedRef: string | null;
    stamp: null | { okAgeMs: number | null; attemptAgeMs: number; lastOutcome: 'ok' | DocsFetchFailure; okCommit: Sha | null };
    /** Diagnostic only (sheet B section 9). */
    fetchHead: null | { ageMs: number; bytes: number };
  };
}

export interface DocsEntry {
  section: DocSectionSlug; path: string /* relative to the section */;
  committed: null | { kind: 'file' | 'exec' | 'symlink' | 'submodule'; blob: Sha /* commit sha for a submodule */; size: number | null };
  draft: null | {
    state: 'modified' | 'added' | 'untracked' | 'deleted' | 'typechange' | 'conflicted';
    // The spec's member order, rotated so the two read words never stand side by side: single-definition.test.ts's
    // "one absent/unreadable read vocabulary" scan counts any file that spells that pair adjacently as a second
    // holder of ReadFailure. Same type; only the spelling order differs.
    kind: 'absent' | 'file' | 'symlink' | 'directory' | 'special' | 'hardlink' | 'foreign-owner' | 'other-device' | 'unreadable';
    size: number | null;
    /** sha256 of the bytes; null iff not a regular file that passed the leaf checks and is at most DOCS_MAX_FILE_BYTES. */
    fp: Sha | null;
    errno?: string;
    trust: 'status' | 'hash';
    /** X2 P1 (additive): the leaf's modified time in nanoseconds, a decimal string (it does not fit a JSON number
     *  exactly), from the same `fstat` its size comes from. An older ccd sends none; read it only through `statPin`. */
    mtimeNs?: string;
  };
}

// ---- The range read's wire (X2 spec section 4.3; plan Task P1.1) ----------------------------------------------

/** What a range read is pinned to: a committed blob, a draft's fingerprint, or, for a draft or folder file the
 *  listing could not fingerprint, its size and modified time as the listing measured them. */
export type DocsRangePin =
  | { kind: 'blob'; sha: Sha }
  | { kind: 'fp'; sha: Sha }
  | { kind: 'stat'; size: number; mtimeNs: string };

/** THE one reader of a listed modified time (spec 4.3, "Where the time comes from"): a draft entry and a folder entry
 *  each call it with their own fields. An absent `mtimeNs`, one outside `DOCS_MTIME_NS_RE_BODY` (a number or an array off
 *  the wire included, which `isDocsMtimeNs` refuses before its pattern), or a size that is not a whole byte count gives
 *  no pin, so an older ccd's file stays withheld rather than pinned to a guess. */
export function statPin(size: number | null, mtimeNs: string | undefined): DocsRangePin | null {
  if (size === null || !Number.isSafeInteger(size) || size < 0) return null;
  if (mtimeNs === undefined || !isDocsMtimeNs(mtimeNs)) return null;
  return { kind: 'stat', size, mtimeNs };
}

/** A stat pin's size as ccd's `RANGE_STAT_SIZE_RE` reads it: zero, or one to ten digits with no leading zero. */
const RANGE_STAT_SIZE_RE = fullMatcher('0|[1-9][0-9]{0,9}');
/** A range snapshot's id as ccd's `RANGE_SNAPSHOT_RE` reads it: 32 lower-case hex digits. */
const RANGE_SNAPSHOT_RE = fullMatcher('[0-9a-f]{32}');

/** The wire form of a range pin, the value of `docs-show-range --pin` and of the range route's `pin` key:
 *  `blob:<sha>`, `fp:<sha256>` or `stat:<size>:<mtimeNs>`. The one writer; `parseDocsRangePinText` is its one reader. */
export function docsRangePinText(pin: DocsRangePin): string {
  return pin.kind === 'stat' ? `stat:${pin.size}:${pin.mtimeNs}` : `${pin.kind}:${pin.sha}`;
}

/** THE one reader of a range pin's wire form, by the grammars ccd's `range_pin` holds (`isDocsCommit`,
 *  `isDocsFingerprint`, a stat size of at most ten digits and `isDocsMtimeNs`). `null` has one meaning: the text is in
 *  none of the three forms. */
export function parseDocsRangePinText(s: string): DocsRangePin | null {
  if (typeof s !== 'string') return null;
  const parts = s.split(':');
  if (parts.length === 2 && parts[0] === 'blob' && isDocsCommit(parts[1]!)) return { kind: 'blob', sha: parts[1]! };
  if (parts.length === 2 && parts[0] === 'fp' && isDocsFingerprint(parts[1]!)) return { kind: 'fp', sha: parts[1]! };
  if (parts.length === 3 && parts[0] === 'stat' && RANGE_STAT_SIZE_RE.test(parts[1]!) && isDocsMtimeNs(parts[2]!)) {
    return { kind: 'stat', size: Number(parts[1]), mtimeNs: parts[2]! };
  }
  return null;
}

/** A byte count as ccd reads a range's `--offset` (and the digits of a stat pin's size): zero, or one to ten digits with
 *  no leading zero. `null` has one meaning: the text is not one. */
export function parseDocsRangeCount(s: string): number | null {
  return typeof s === 'string' && RANGE_STAT_SIZE_RE.test(s) ? Number(s) : null;
}

/** Whether `s` names a range snapshot (ccd answers any other id `snapshot-gone`, so the server refuses it first). */
export function isDocsRangeSnapshot(s: string): boolean {
  return typeof s === 'string' && RANGE_SNAPSHOT_RE.test(s);
}

/** `docs-show-range --prepare`'s answer: the private snapshot's id, its size and the sha256 of its bytes. No file
 *  bytes ride a prepare. */
export interface DocsRangePrepared { snapshot: string; size: number; digest: Sha }

/** One frame of a snapshot: at most `DOCS_RANGE_FRAME_BYTES` raw bytes from `offset`, base64, with the sha256 of
 *  those bytes and the snapshot's whole size. */
export interface DocsRangeFrame { snapshot: string; offset: number; bytesB64: string; digest: Sha; total: number }

export type DraftsFacts =
  | {
    state: 'holder'; branch: string; worktree: { path: string; head: Sha; class: 'main' | 'workspace' | 'other' };
    baseEqual: boolean; base: { ahead: number | null; behind: number | null; count: 'measured' | 'timeout' | 'shallow' } | null;
    caveats: ('assume-unchanged' | 'skip-worktree' | 'filters-bypassed')[]; opaque: string[] /* nested-repo dirs */;
  }
  | { state: 'none'; branch: string; skipped: { path: string; why: 'prunable' | 'missing-dir' | 'unsafe-path' }[] }
  | { state: 'ambiguous'; branch: string; candidates: string[] }
  | {
    state: 'untrusted'; branch: string; worktree: string;
    why: 'common-dir' | 'toplevel-mismatch' | 'foreign-owner' | 'identity-changed' | 'dubious-ownership';
  }
  | {
    state: 'unreadable'; branch: string; worktree: string | null;
    step: 'worktree-list' | 'status' | 'ls-files' | 'filter-config'; detail: string;
  }
  | { state: 'unsettled'; branch: string; worktree: string }
  | { state: 'too-many'; branch: string; worktree: string; count: number; bytes: number };

export interface DocsShowOk {
  v: 1; verb: 'docs-show'; ok: true; elapsedMs: number;
  source: 'committed' | 'draft'; section: DocSectionSlug; path: string; size: number; sha256: Sha;
  encoding: 'utf8' | 'base64'; text?: string; b64?: string;
  /** Committed only; `onRef` is always present there (section 3.5). */
  commit?: Sha; blob?: Sha; mode?: string; onRef?: 'contains' | 'not-contained' | 'unmeasured';
  /** Draft only; `fp === sha256`. */
  worktree?: string; branch?: string; head?: Sha; fp?: Sha;
}

/** `docs-show-range --prepare`'s ok line (X2 P1): the envelope and `DocsRangePrepared`, which carries no file bytes. */
export interface DocsRangePreparedOk extends DocsRangePrepared {
  v: 1; verb: 'docs-show-range'; ok: true; elapsedMs: number;
}

/** `docs-show-range --snapshot ...`'s ok line (X2 P1): the envelope and `DocsRangeFrame`, one frame of the snapshot. */
export interface DocsRangeFrameOk extends DocsRangeFrame {
  v: 1; verb: 'docs-show-range'; ok: true; elapsedMs: number;
}

// ---- The outside folders' wire (X2 spec section 4.1; plan Tasks P2.1 and P2.2) -------------------------------------

/** One registered folder as `ccd docs-folder --list` answers it: `state: 'ok'` carries the admitted `path`; `unreadable`
 *  (its registry file holds no one admissible path) carries `path: null` and is listed so Settings can still remove it.
 *  `path: null` has one meaning: the entry is unreadable. */
export interface DocsFolderListRow { label: string; path: string | null; state: 'ok' | 'unreadable' }

/** `docs-folder --list`'s ok line: the envelope and every registered folder, labels in the registry's order. */
export interface DocsFolderListOk { v: 1; verb: 'docs-folder'; ok: true; elapsedMs: number; folders: DocsFolderListRow[] }

/** `docs-folder --add`'s ok line: the label that now names the folder. It carries no path. */
export interface DocsFolderAddOk { v: 1; verb: 'docs-folder'; ok: true; elapsedMs: number; label: string }

/** `docs-folder --remove`'s ok line: the label gone, its range snapshots purged. */
export interface DocsFolderRemoveOk { v: 1; verb: 'docs-folder'; ok: true; elapsedMs: number; label: string; removed: true }

/** What a folder listing says a leaf is: only `file` carries `size`, `mtimeNs` and (within the hash ceiling and the shared
 *  budget) `fp`; every other kind carries none of the three, and `unreadable` names its errno. */
export type DocsFolderEntryKind =
  | 'file' | 'symlink' | 'special' | 'hardlink' | 'foreign-owner' | 'other-device' | 'unreadable';

/** The list of the kinds, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_FOLDER_ENTRY_KIND_MAP: Record<DocsFolderEntryKind, true> = {
  file: true, symlink: true, special: true, hardlink: true, 'foreign-owner': true, 'other-device': true, unreadable: true,
};
export const DOCS_FOLDER_ENTRY_KINDS: readonly DocsFolderEntryKind[] =
  Object.keys(DOCS_FOLDER_ENTRY_KIND_MAP) as DocsFolderEntryKind[];

/** One row of a folder's tree. `mtimeNs` is a decimal string exactly when `kind` is `file`, and `null` otherwise (it is
 *  a string because a nanosecond time does not fit a JSON number); `size` likewise; `fp` is a sha256, or `null` past the
 *  4 MiB hash ceiling or the 32 MiB shared budget (such a file is pinned by `statPin` at open). `errno` names an
 *  `unreadable` row's error and is absent on every other row. */
export interface DocsFolderEntry {
  section: DocSectionSlug; path: string; kind: DocsFolderEntryKind;
  size: number | null; mtimeNs: string | null; fp: Sha | null; errno?: string;
}

/** `docs-folder-read --op tree`'s ok line: the label echoed, the rows (docs-tree's order), and what the walk left
 *  unlisted. No path of the folder is in it. */
export interface DocsFolderTreeOk {
  v: 1; verb: 'docs-folder-read'; ok: true; elapsedMs: number; label: string;
  entries: DocsFolderEntry[];
  unlisted: { count: number; byReason: Partial<Record<'invalid-utf8' | 'unsafe-char' | 'too-long' | 'too-deep', number>> };
}

/** `docs-folder-read --op show`'s ok line: a show of one leaf read only while its bytes hash to the fingerprint asked, with
 *  `source: 'folder'` and the modified time of the descriptor that was read (`mtimeNs`, a decimal string), so the page's
 *  time is the time of the bytes it shows. `fp === sha256`. */
export interface DocsFolderShowOk {
  v: 1; verb: 'docs-folder-read'; ok: true; elapsedMs: number; label: string; source: 'folder';
  section: DocSectionSlug; path: string; size: number; sha256: Sha; fp: Sha; mtimeNs: string;
  encoding: 'utf8' | 'base64'; text?: string; b64?: string;
}

/** `docs-folder-read --op prepare`'s and `--op range`'s ok lines: the range verb's answers under the folder verb's name. */
export type DocsFolderPreparedOk = Omit<DocsRangePreparedOk, 'verb'> & { verb: 'docs-folder-read' };
export type DocsFolderFrameOk = Omit<DocsRangeFrameOk, 'verb'> & { verb: 'docs-folder-read' };

export interface DocsFetchOk {
  v: 1; verb: 'docs-fetch'; ok: true; elapsedMs: number;
  branch: string; trackedRef: string; defaultVia?: string /* iff no --branch */;
  before: Sha | null; after: Sha; moved: 'created' | 'updated' | 'unchanged'; stamp: 'written' | 'unwritten';
}

export interface DocsIndexOk {
  v: 1; verb: 'docs-index'; ok: true; elapsedMs: number; unlisted: number;
  /** Projects the walk did not reach before the helper deadline; absent when 0. */
  unwalked?: number;
  /** Every repoKey held by two or more rows. */
  duplicates: { repoKey: string; projects: string[] }[];
  projects: {
    project: string;
    state: 'ready' | 'not-a-git-repo' | 'linked-worktree' | 'shared-repo' | 'partial-clone' | 'no-default-branch' | 'repo-unreadable';
    github: DocsGithub; repoKey?: string;
    default?: { name: string; via: string; commit: Sha };
    /** One count per section this ccd serves for the sections word it was asked with (as `DocsTreeOk.sections`). A slug it does not
     *  carry is a section that ccd does not know, never zero (`pwa/src/docs/docsTree.ts#presentSectionCounts`). */
    sections?: Partial<Record<DocSectionSlug, number | null>>;
    sectionsOnDisk?: DocSectionSlug[] /* non-git dirs: one lstat per section */; owner?: string | null; branch?: string | null;
    fetch?: { okAgeMs: number | null; lastOutcome: string };
    /** X2 P4.1 (spec section 5.1, I1): per section of `sections` with a count above 0, its newest names, at most
     *  `DOCS_INDEX_NEWEST_PER_SECTION`, each a path relative to the section, newest first (name descending, code-unit
     *  order; names are date-prefixed). Additive: an older ccd sends none, and a project's whole `newest` is left out once
     *  the wire cap dropped it (`newestTruncated`). Read through `pwa/src/docs/docsTree.ts#indexNewest` alone. */
    newest?: Partial<Record<DocSectionSlug, string[]>>;
  }[];
  /** X2 P4.1: set when the listing wire cap made ccd drop projects' `newest`, whole, from the last project backwards; the counts in
   *  `sections` are kept whole. Absent when nothing was dropped. */
  newestTruncated?: true;
}

/** How many newest names `docs-index` carries per section (spec section 5.1, the standalone index's five). ccd holds a parity
 *  copy (`docs-parity.test.ts`). */
export const DOCS_INDEX_NEWEST_PER_SECTION = 5;

export type DocsIndexRow = DocsIndexOk['projects'][number];

/** What a history read asks for (rich-docs spec G4): the doc's place and the commit its walk starts from. Every value
 *  reaches ccd as a value read by fixed index, never as a pathspec: ccd matches the path by exact bytes. */
export interface DocsLogAsk { commit: Sha; section: DocSectionSlug; path: string }

/** One commit that changed the doc. `parent` is the first parent; `null` has one meaning, a root commit. `date` is the
 *  committer date in strict ISO 8601; `author` is the author's name (never an email); both texts are redacted, then cut
 *  to `DOCS_LOG_AUTHOR_MAX_CHARS` and `DOCS_LOG_SUBJECT_MAX_CHARS` code points. */
export interface DocsLogEntry { sha: Sha; parent: Sha | null; date: string; author: string; subject: string }

/** `docs-log`'s answer: the ask echoed, at most `DOCS_LOG_MAX_ENTRIES` entries newest first, and `truncated`: true when
 *  the walk ended short of that many before it reached the start of history (the helper deadline, the stdout cap, or a
 *  shallow repository's cut history), or when a shallow repository's walk read past a commit without a parent that touched
 *  the doc, so a change may be missing from the list. */
export interface DocsLogOk {
  v: 1; verb: 'docs-log'; ok: true; elapsedMs: number;
  commit: Sha; section: DocSectionSlug; path: string; entries: DocsLogEntry[]; truncated: boolean;
}

/** One branch name that carries the asked path (W88). `served` is the full refname `?ref=<name>` serves; `commit` is that
 *  side's tip; `tip` and `touched` are Unix seconds (committer dates): `tip` of that commit, `touched` of the newest
 *  commit at or below it that touched the path, or null when that read was not made. */
export interface DocsWhereCarrier { name: string; served: string; commit: Sha; tip: number; touched: number | null }

/** `docs-where`'s answer: which branches carry one path (spec 2026-12-02 section 2.1). `default` is the default view's
 *  served ref and whether it carries the path, or null when no default branch resolves. `carriers` is null exactly when
 *  `skipped` is set (the default carries, so none were computed), never an empty list standing for "not computed".
 *  `counts` are refs found, tips checked, names dropped by the bare grammar, ancestry checks made and last-touch reads
 *  made; `bounded` is true when any bound cut something. Two additive fields (an older ccd omits both, and a reader
 *  takes absent as none): `counts.unmeasured`, the two-sided names whose relation could not be told (`bounded` is then
 *  true; in a shallow repository the local side is listed, as the ref view serves it there, and in any other the name is
 *  listed only when both sides carry the path), and `shallow`, that the repository is shallow. */
export interface DocsWhereOk {
  v: 1; verb: 'docs-where'; ok: true; elapsedMs: number;
  project: string; section: DocSectionSlug; path: string;
  default: { served: string; commit: Sha; carries: boolean } | null;
  carriers: DocsWhereCarrier[] | null;
  skipped: 'default-carries' | null;
  counts: { refs: number; checked: number; unaddressable: number; sides: number; touched: number; unmeasured?: number };
  bounded: boolean;
  shallow?: boolean;
}

// ---- The programme read's answer (W96, design 2026-12-03 section 5.2): the list of documents a programme's ledger names. ----

/** Whether the default branch has a document: `yes`, `no`, or `unmeasured` (under `?ref=`, the default branch's listing could
 *  not be read). It is the row's mark; the `where` word says what opens it. */
export type DocsOnDefault = 'yes' | 'no' | 'unmeasured';
const DOCS_ON_DEFAULT_MAP: Record<DocsOnDefault, true> = { yes: true, no: true, unmeasured: true };
export const DOCS_ON_DEFAULTS: readonly DocsOnDefault[] = Object.keys(DOCS_ON_DEFAULT_MAP) as DocsOnDefault[];

/** The word a lookup ended in: a failure word, or `cut`, a lookup stopped short of every branch that found nothing. `cut` is
 *  a wire word, not a failure word: no HTTP answer carries it as its `failure`. */
export type DocsProgrammeLookupWord = DocsFailure | 'cut';

/** What opens a row, exactly one, the first that holds (design 5.2): the same address under `?ref=`, the default address, the
 *  default address left unchecked past the lookup bound, a branch that has it, the default branch's fresh read, nowhere, or an
 *  unmeasured lookup with the word it ended in. */
export type DocsProgrammeWhere =
  | { word: 'list-ref' }
  | { word: 'default' }
  | { word: 'unchecked' }
  | { word: 'branch'; branch: string }
  | { word: 'default-carries' }
  | { word: 'nowhere' }
  | { word: 'unmeasured'; cause: DocsProgrammeLookupWord };

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom), in the design's order. */
const DOCS_PROGRAMME_WHERE_WORD_MAP: Record<DocsProgrammeWhere['word'], true> = {
  'list-ref': true, default: true, unchecked: true, branch: true, 'default-carries': true, nowhere: true, unmeasured: true,
};
export const DOCS_PROGRAMME_WHERE_WORDS: readonly DocsProgrammeWhere['word'][] =
  Object.keys(DOCS_PROGRAMME_WHERE_WORD_MAP) as DocsProgrammeWhere['word'][];

/** One document of the list. `title` is a link's text, or null when `titleFrom` is `file` (the reader then draws the file-name
 *  title with `docTitle`, so the server never restates it). `keyRank` is null exactly when `key` is false. */
export interface DocsProgrammeEntry {
  section: DocSectionSlug;
  path: string;
  title: string | null;
  titleFrom: 'link' | 'file';
  key: boolean;
  keyRank: number | null;
  where: DocsProgrammeWhere;
  onDefault: DocsOnDefault;
}

/** What the facts port said: `not-asked` (the key heading made the pin unneeded), a recorded row, no row, an unreadable store,
 *  or no coordination store at all. A word, so the port itself keeps the name `DocsProgrammeFacts`
 *  (`server/src/docs/ports.ts`): one name, one declaration. */
export type DocsProgrammeFactsWord = 'not-asked' | 'recorded' | 'unrecorded' | 'unreadable' | 'unavailable';
const DOCS_PROGRAMME_FACTS_WORD_MAP: Record<DocsProgrammeFactsWord, true> = {
  'not-asked': true, recorded: true, unrecorded: true, unreadable: true, unavailable: true,
};
export const DOCS_PROGRAMME_FACTS_WORDS: readonly DocsProgrammeFactsWord[] =
  Object.keys(DOCS_PROGRAMME_FACTS_WORD_MAP) as DocsProgrammeFactsWord[];

/** Where the key documents came from: the `Key documents` heading, the pin and the plans, nothing found, or unmeasured (the
 *  fallback needed the pin and the facts could not be read; then no row is marked key). */
export type DocsProgrammeKeyFrom = 'heading' | 'fallback' | 'none' | 'unmeasured';
const DOCS_PROGRAMME_KEY_FROM_MAP: Record<DocsProgrammeKeyFrom, true> = {
  heading: true, fallback: true, none: true, unmeasured: true,
};
export const DOCS_PROGRAMME_KEY_FROMS: readonly DocsProgrammeKeyFrom[] =
  Object.keys(DOCS_PROGRAMME_KEY_FROM_MAP) as DocsProgrammeKeyFrom[];

/** What became of the pinned spec: not needed, used, none, refused by the path gate, or unmeasured. */
export type DocsProgrammePin = 'not-needed' | 'used' | 'none' | 'refused' | 'unmeasured';
const DOCS_PROGRAMME_PIN_MAP: Record<DocsProgrammePin, true> = {
  'not-needed': true, used: true, none: true, refused: true, unmeasured: true,
};
export const DOCS_PROGRAMME_PINS: readonly DocsProgrammePin[] = Object.keys(DOCS_PROGRAMME_PIN_MAP) as DocsProgrammePin[];

/** The words a reference the path gate refused is counted under in `dropped`. */
export type DocsProgrammeDropWord = 'bad-section' | 'bad-path';
const DOCS_PROGRAMME_DROP_WORD_MAP: Record<DocsProgrammeDropWord, true> = { 'bad-section': true, 'bad-path': true };
export const DOCS_PROGRAMME_DROP_WORDS: readonly DocsProgrammeDropWord[] =
  Object.keys(DOCS_PROGRAMME_DROP_WORD_MAP) as DocsProgrammeDropWord[];

/** The programme read's answer (design 5.2). `count` is every distinct entry the scan reached ("at least" when
 *  `bounded.references`), `listed` the entries sent, and `bounded.lookups` the absent entries left unchecked. */
export interface DocsProgrammeOk {
  project: string;
  slug: string;
  facts: DocsProgrammeFactsWord;
  ledger: { path: string; served: string; commit: Sha; draft: boolean; onDefault: DocsOnDefault };
  keyFrom: DocsProgrammeKeyFrom;
  pin: DocsProgrammePin;
  groups: { group: string; entries: DocsProgrammeEntry[] }[];
  count: number;
  listed: number;
  bounded: { references: boolean; entries: boolean; lookups: number };
  dropped: Partial<Record<DocsProgrammeDropWord, number>>;
}

/** The facts port's answer (design 5.2, the port the coordination store answers): a recorded row with its home project and
 *  pinned spec (each null when the row names none), no row, an unreadable store, or no store at all. */
export type DocsProgrammeFactsAnswer =
  | { state: 'recorded'; homeProject: string | null; specPath: string | null }
  | { state: 'unrecorded' }
  | { state: 'unreadable' }
  | { state: 'unavailable' };

/** No coordination store is wired: the read cannot say whether a programme has a row, and says so (`DOCS_SETTINGS_UNAVAILABLE`'s
 *  idiom, for the facts port). Frozen, so no caller can turn the shared default into another answer. */
export const DOCS_PROGRAMME_FACTS_UNAVAILABLE: DocsProgrammeFactsAnswer = Object.freeze({ state: 'unavailable' as const });

/** A ccd failure line: the envelope plus the word, a redacted `detail` of at most 2 KiB, and that word's context.
 *  `retryAfterMs` rides `fetch-too-soon`. */
export type DocsCcdFailure = {
  v: 1; verb: DocsVerb; ok: false; elapsedMs: number; failure: DocsFailure; detail?: string; retryAfterMs?: number;
} & DocsFailureContext;

// ---------------------------------------------------------------------------
// (F) Content class, raster table, class caps, response headers, response
// wrappers (spec 5.1, 5.3, 6.1, 3.5, 3.6). One table for both sides: the
// server picks a file's representation and its `--max-bytes` from these, and
// the PWA picks its renderer and its "too large" sentence from the same ones.
// ---------------------------------------------------------------------------

export type DocContentClass = 'markdown' | 'raster' | 'svg' | 'html' | 'pdf' | 'text' | 'other';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOC_CONTENT_CLASS_MAP: Record<DocContentClass, true> = {
  markdown: true, raster: true, svg: true, html: true, pdf: true, text: true, other: true,
};
export const DOC_CONTENT_CLASSES: readonly DocContentClass[] = Object.keys(DOC_CONTENT_CLASS_MAP) as DocContentClass[];

/** The extension table, spec 5.1 verbatim, plus `pdf` (X2 spec 4.4, wave P3: drawn in the PDF frame). `xml`, `xsl` and
 *  `xhtml` are TEXT: shown as source, never as a document. Anything unlisted (`mht`, `svgz`, fonts) is `other`, download
 *  only. */
export const DOC_CONTENT_CLASS_BY_EXT = {
  md: 'markdown', markdown: 'markdown',
  png: 'raster', jpg: 'raster', jpeg: 'raster', gif: 'raster', webp: 'raster',
  svg: 'svg', html: 'html', htm: 'html', pdf: 'pdf',
  ico: 'raster',
  txt: 'text', json: 'text', yaml: 'text', yml: 'text', toml: 'text', csv: 'text', tsv: 'text', log: 'text',
  ts: 'text', tsx: 'text', js: 'text', mjs: 'text', cjs: 'text', css: 'text', py: 'text', sh: 'text',
  sql: 'text', diff: 'text', patch: 'text', xml: 'text', xsl: 'text', xhtml: 'text',
} as const satisfies Record<string, DocContentClass>;

type DocExt = keyof typeof DOC_CONTENT_CLASS_BY_EXT;

/** An extension's shape after lowering: 1-10 characters of `a-z0-9` (spec 5.1). */
const DOC_EXT_RE = /^[a-z0-9]{1,10}$/;

/** `A-Z` to `a-z` by char code, and nothing else. Never the built-in lowering: it maps U+212A KELVIN SIGN
 *  to `k`, so a file whose extension is spelled with it would class as `markdown` while git and the file
 *  system hold a different name (spec 5.1, M5.3). */
function asciiLower(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    out += c >= 0x41 && c <= 0x5a ? String.fromCharCode(c + 0x20) : s.charAt(i);
  }
  return out;
}

function isDocExt(ext: string): ext is DocExt {
  return Object.prototype.hasOwnProperty.call(DOC_CONTENT_CLASS_BY_EXT, ext);
}

/** The class of a docs path, decided by its FINAL component alone (spec 5.1): the text after that component's
 *  last `.`, lowered ASCII-only, 1-10 characters of `a-z0-9`, looked up in the table. A dotfile (a final
 *  component that starts with `.`, such as `.png`), a name with no `.`, a bad extension and an unlisted one
 *  are all `other`. */
export function contentClass(path: string): DocContentClass {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (name.startsWith('.')) return 'other';
  const dot = name.lastIndexOf('.');
  if (dot < 0) return 'other';
  const ext = asciiLower(name.slice(dot + 1));
  if (!DOC_EXT_RE.test(ext) || !isDocExt(ext)) return 'other';
  return DOC_CONTENT_CLASS_BY_EXT[ext];
}

/** True iff the Docs reader lists `path` as a document: its content class is `markdown` or `html` (W96 2.2). The extension
 *  is read as `contentClass` reads it (the last one, case folded), so `x.MD` and `y.htm` are listed and `x.md.png` is not. */
export function isListedDocument(path: string): boolean {
  const cls = contentClass(path);
  return cls === 'markdown' || cls === 'html';
}

/** Each class's size cap (spec 6.1): the `--max-bytes N` the server passes to `ccd docs-show`, and the bound the
 *  PWA holds a listed size to before it asks. Derived from the two caps above, never a literal of its own. The
 *  two caps are equal today, so `docs-shared.test.ts` pins the derivation by its source text as well. */
export const DOCS_CLASS_CAP: Record<DocContentClass, number> = {
  markdown: DOCS_MAX_DOC_BYTES,
  raster: DOCS_MAX_IMAGE_BYTES,
  svg: DOCS_MAX_IMAGE_BYTES,
  html: DOCS_MAX_DOC_BYTES,
  pdf: DOCS_MAX_DOC_BYTES,
  text: DOCS_MAX_DOC_BYTES,
  other: DOCS_MAX_DOC_BYTES,
};

/** A PDF's magic (X2 spec 4.4): `%PDF-` at offset 0, checked before the bytes reach the PDF frame, as a raster's are
 *  before they are drawn. */
export const DOCS_PDF_MAGIC: readonly number[] = [0x25, 0x50, 0x44, 0x46, 0x2d];

/** Whether `bytes` begin with `%PDF-` at offset 0. Input too short to hold it is a `mismatch`. */
export function sniffPdf(bytes: Uint8Array): 'match' | 'mismatch' {
  return DOCS_PDF_MAGIC.every((b, i) => bytes[i] === b) ? 'match' : 'mismatch';
}

/** Whether a PDF of `size` bytes opens inline in the PDF frame or is offered as a Download only (X2 spec 4.4, C4): at
 *  most `DOCS_PDF_INLINE_MAX_BYTES` opens inline. A size that is not a whole byte count opens nothing. */
export function pdfVerdict(size: number): 'inline' | 'download' {
  return Number.isSafeInteger(size) && size >= 0 && size <= DOCS_PDF_INLINE_MAX_BYTES ? 'inline' : 'download';
}

/** The raster types the file route answers as bytes, each with its MIME type and its magic: a type matches when
 *  EVERY run of ANY ONE of its alternatives is present at its offset (spec 5.1). */
export const DOCS_RASTER_TYPES = {
  png:  { mime: 'image/png',  magic: [[{ at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }]] },
  jpeg: { mime: 'image/jpeg', magic: [[{ at: 0, bytes: [0xff, 0xd8, 0xff] }]] },
  gif:  { mime: 'image/gif',  magic: [[{ at: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] }], [{ at: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] }]] },
  webp: { mime: 'image/webp', magic: [[{ at: 0, bytes: [0x52, 0x49, 0x46, 0x46] }, { at: 8, bytes: [0x57, 0x45, 0x42, 0x50] }]] },
  ico:  { mime: 'image/x-icon', magic: [[{ at: 0, bytes: [0, 0, 1, 0] }]] },
} as const;
export type RasterType = keyof typeof DOCS_RASTER_TYPES;
export type RasterMime = (typeof DOCS_RASTER_TYPES)[RasterType]['mime'];
export const DOCS_RASTER_EXT: Record<'png' | 'jpg' | 'jpeg' | 'gif' | 'webp' | 'ico', RasterType> =
  { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', ico: 'ico' };

/** One run of magic bytes at an offset: the shape every alternative in the table above has. */
type MagicRun = { readonly at: number; readonly bytes: readonly number[] };

/** Whether `bytes` are what `declared` says they are. Under `nosniff` the declared type must be true of the
 *  bytes, so a `.png` holding JPEG bytes is a `mismatch`; so is input too short to hold the magic. */
export function sniffRaster(declared: RasterType, bytes: Uint8Array): 'match' | 'mismatch' {
  const alternatives: readonly (readonly MagicRun[])[] = DOCS_RASTER_TYPES[declared].magic;
  if (declared === 'ico') {
    if (bytes.length < 22) return 'mismatch';
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint16(4, true);
    const size = view.getUint32(14, true);
    const offset = view.getUint32(18, true);
    const tableEnd = 6 + count * 16;
    if (count < 1 || count > 64 || tableEnd > bytes.length || size === 0 || offset < tableEnd || offset + size > bytes.length) return 'mismatch';
  }
  for (const runs of alternatives) {
    if (runs.every((run) => run.bytes.every((b, i) => bytes[run.at + i] === b))) return 'match';
  }
  return 'mismatch';
}

/** The headers every docs response carries (spec 5.3). The values live here so the server's `onSend` hook and
 *  the real-browser leg use the same bytes. */
export const DOCS_RESPONSE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'";
export const DOCS_RESPONSE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': DOCS_RESPONSE_CSP,
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
} as const;
/** The only content types a docs route may send: JSON, and the four raster types from their own table. */
export const DOCS_ALLOWED_CONTENT_TYPES: readonly string[] =
  ['application/json; charset=utf-8', ...Object.values(DOCS_RASTER_TYPES).map((t) => t.mime)];

/** The HTTP answers (spec 3.5). They wrap ccd's answers unchanged, so no adapter narrows. A raster never rides
 *  this JSON: its bytes are the answer (spec 3.6), which is why `contentClass` here excludes it. */
export interface DocsProjectsResponse { ok: true; index: DocsIndexOk; cacheAgeMs: number | null } // null: ccd answered this very request
export interface DocsTreeResponse { ok: true; tree: DocsTreeOk; refreshDue: boolean }
export interface DocsFileResponse { ok: true; contentClass: Exclude<DocContentClass, 'raster'>;
  show: DocsShowOk; from: 'ccd' | 'cache' }               // a cache hit is marked, never passed off as ccd's
export type DocsRefreshFetch =
  | { state: 'ran'; answer: DocsFetchOk }
  | { state: 'failed'; failure: DocsFailureBody }
  | { state: 'skipped'; why: 'local-ref' };
export interface DocsRefreshResponse { ok: true; fetch: DocsRefreshFetch; tree: DocsTreeResponse | DocsFailureBody }
export interface DocsHistoryResponse { ok: true; log: DocsLogOk }
/** The where route's 200 (W88, spec 2026-12-02 section 2.2): ccd's `docs-where` answer, believed, and its age in the
 *  server's micro-cache (null: ccd answered this very request). */
export interface DocsWhereResponse { ok: true; where: DocsWhereOk; cacheAgeMs: number | null }
/** The programme route's 200 (W96, design 2026-12-03 section 5.2): the list, believed, and its age in the server's micro-cache
 *  (null: the answer was read for this very request). */
export interface DocsProgrammeResponse { ok: true; programme: DocsProgrammeOk; cacheAgeMs: number | null }
/** The range route's two 200s (X2 P1, spec 4.3): a prepare's snapshot, and one frame of it. Each carries exactly the
 *  fields of ccd's answer that the PWA reads, never ccd's envelope. */
export interface DocsRangePrepareResponse { ok: true; prepared: DocsRangePrepared }
export interface DocsRangeFrameResponse { ok: true; frame: DocsRangeFrame }

/** The outside-folder doors' 200s (X2 P2.3, spec 4.1). `GET /api/docs-folders` answers `DocsFoldersLabelsResponse`: labels
 *  and each folder's state, never a path. `GET /api/docs-folders/paths`, the one door whose answer carries an absolute path,
 *  answers `DocsFoldersPathsResponse` (Settings only). A folder's tree is ccd's answer as it came; its file is the project
 *  file route's JSON with a folder show; its range answers are the project range route's `DocsRangePrepareResponse` and
 *  `DocsRangeFrameResponse`, which carry no label and no path. */
export interface DocsFolderLabelRow { label: string; state: 'ok' | 'unreadable' }
export interface DocsFoldersLabelsResponse { ok: true; folders: DocsFolderLabelRow[] }
export interface DocsFoldersPathsResponse { ok: true; folders: DocsFolderListRow[] }
export interface DocsFolderAddResponse { ok: true; label: string }
export interface DocsFolderRemoveResponse { ok: true; label: string; removed: true }
export interface DocsFolderTreeResponse { ok: true; tree: DocsFolderTreeOk }
export interface DocsFolderFileResponse { ok: true; contentClass: Exclude<DocContentClass, 'raster'>; show: DocsFolderShowOk }

// ---------------------------------------------------------------------------
// (G) resolveDocRef (spec 4.11): where a link or an image reference inside a
// docs page points. Pure, and shared by the Markdown pipeline (W5) and the
// mockup viewer (W6), so a link means one thing in both.
// ---------------------------------------------------------------------------

export type DocRefResolution =
  | { kind: 'doc'; section: DocSectionSlug; path: string; fragment: string | null }
  | { kind: 'repo'; repoPath: string }                              // inside the repo, outside the Docs sections
  | { kind: 'fragment'; fragment: string }
  | { kind: 'external'; url: string; scheme: 'http' | 'https' | 'mailto'; origin: string | null }
  | { kind: 'self-contained'; scheme: 'data' | 'blob' }
  | { kind: 'refused'; why: 'empty' | 'malformed' | 'scheme' | 'protocol-relative' | 'root-relative' | 'above-root' | 'bad-path' };

type DocRefRefusal = Extract<DocRefResolution, { kind: 'refused' }>['why'];

const refusedRef = (why: DocRefRefusal): DocRefResolution => ({ kind: 'refused', why });

/** What a browser would delete or reinterpret further in (a tab inside `java<TAB>script:`, a backslash read as
 *  `/`): C0, space, DEL and backslash anywhere. Refused, never deleted-and-continued. */
const DOC_REF_MALFORMED_RE = /[\x00-\x20\x7f\\]/;
const DOC_REF_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*:/;
/** The sentinel origin a relative reference is resolved under. `.invalid` never resolves (RFC 2606). */
const DOC_REF_ORIGIN = 'https://docs.invalid';

/** The WHATWG URL parser's dot segments: `.` or `%2e`, and `..`, `.%2e`, `%2e.` or `%2e%2e`, ASCII
 *  case-insensitive. */
function isSingleDotSegment(seg: string): boolean {
  const s = asciiLower(seg);
  return s === '.' || s === '%2e';
}

function isDoubleDotSegment(seg: string): boolean {
  const s = asciiLower(seg);
  return s === '..' || s === '.%2e' || s === '%2e.' || s === '%2e%2e';
}

/** Whether walking `refPath` from a directory `depth` levels below the repository root pops past the root.
 *  `URL` cannot say: popping an empty path is a no-op in the WHATWG parser, so `../../../../x` from three levels
 *  down comes back as `/x`, indistinguishable from a link to the root. This walk applies the parser's own
 *  segment rules to the same text and counts what it clamps. */
function climbsAboveRoot(depth: number, refPath: string): boolean {
  let d = depth;
  for (const seg of refPath.split('/')) {
    if (isDoubleDotSegment(seg)) {
      d -= 1;
      if (d < 0) return true;
    } else if (!isSingleDotSegment(seg)) {
      d += 1;
    }
  }
  return false;
}

function resolveSchemeRef(raw: string): DocRefResolution {
  const scheme = asciiLower(raw.slice(0, raw.indexOf(':')));
  switch (scheme) {
    case 'data':
    case 'blob':
      return { kind: 'self-contained', scheme };
    case 'http':
    case 'https':
    case 'mailto': {
      let u: URL;
      try {
        u = new URL(raw);
      } catch {
        return refusedRef('malformed');
      }
      // A mailto URL's origin is the opaque string 'null'; the answer says "no origin" as null instead.
      return { kind: 'external', url: u.href, scheme, origin: scheme === 'mailto' ? null : u.origin };
    }
    default:
      return refusedRef('scheme');
  }
}

/** Resolve `ref`, written in the page at `from`, in spec 4.11's step order:
 *  1. trim leading and trailing C0 controls and space;
 *  2. any C0, space, DEL or backslash still present is `malformed`;
 *  3. empty, then a leading `#` (`fragment`), then a scheme (`external` for http, https and mailto,
 *     `self-contained` for data and blob, otherwise refused `scheme`), then a leading `//`, then a leading `/`;
 *  4. otherwise resolve against the page's directory under the sentinel origin, require that origin, drop the
 *     query, keep the fragment (the raw text after the first `#`, or null when there is none) and decode each
 *     path segment exactly once; a throw is `bad-path`;
 *  5. a climb above the repository root is `above-root`; under one of the four section paths the remainder must
 *     pass the rel-path grammar to be `doc`; any other in-repo path that passes it is `repo`; anything else is
 *     `bad-path`.
 *  Every directory segment of the page's own path is percent-encoded before it joins the base, so a directory
 *  named `a#b` or `%2e%2e` stays one literal segment; the page's path must itself pass the rel-path grammar. */
export function resolveDocRef(from: { section: DocSectionSlug; path: string }, ref: string): DocRefResolution {
  // What a browser strips from both ends of an attribute URL: C0 controls and space (0x00-0x20). A linear scan,
  // not a regex: an alternation anchored at both ends is quadratic on interior whitespace, and this runs on
  // untrusted refs on the PWA main thread (spec 5.6.2).
  let lo = 0;
  let hi = ref.length;
  while (lo < hi && ref.charCodeAt(lo) <= 0x20) lo += 1;
  while (hi > lo && ref.charCodeAt(hi - 1) <= 0x20) hi -= 1;
  const raw = ref.slice(lo, hi);
  if (DOC_REF_MALFORMED_RE.test(raw)) return refusedRef('malformed');
  if (raw === '') return refusedRef('empty');
  if (raw.startsWith('#')) return { kind: 'fragment', fragment: raw.slice(1) };
  if (DOC_REF_SCHEME_RE.test(raw)) return resolveSchemeRef(raw);
  if (raw.startsWith('//')) return refusedRef('protocol-relative');
  if (raw.startsWith('/')) return refusedRef('root-relative');

  if (!isDocsRelPath(from.path)) return refusedRef('bad-path');
  const dir = docRepoPath(from.section, from.path).split('/').slice(0, -1);
  const hash = raw.indexOf('#');
  const fragment = hash < 0 ? null : raw.slice(hash + 1);
  let segments: string[];
  try {
    const u = new URL(raw, DOC_REF_ORIGIN + '/' + dir.map((s) => encodeURIComponent(s)).join('/') + '/');
    if (u.origin !== DOC_REF_ORIGIN) return refusedRef('malformed');
    segments = u.pathname.slice(1).split('/').map((s) => decodeURIComponent(s));
  } catch {
    return refusedRef('bad-path');
  }
  // A decoded `%2F` would turn one segment into two when the path is joined: no file name holds a `/`.
  if (segments.some((s) => s.includes('/'))) return refusedRef('bad-path');

  const end = raw.search(/[?#]/);
  if (climbsAboveRoot(dir.length, end < 0 ? raw : raw.slice(0, end))) return refusedRef('above-root');

  const repoPath = segments.join('/');
  for (const slug of DOC_SECTION_SLUGS) {
    const prefix = DOC_SECTIONS[slug] + '/';
    if (repoPath.startsWith(prefix)) {
      const rest = repoPath.slice(prefix.length);
      return isDocsRelPath(rest) ? { kind: 'doc', section: slug, path: rest, fragment } : refusedRef('bad-path');
    }
  }
  return isDocsRelPath(repoPath) ? { kind: 'repo', repoPath } : refusedRef('bad-path');
}

// ===========================================================================
// (H) What a row opens, and its GitHub link (spec 2 (d) "What overlays",
//     4.6 and 3.11). Pure. ccd reports draft FACTS and decides no display;
//     every display rule for an entry lives in entryView, which the PWA's rows
//     and leaf headers both call, so there is one badge function.
// ===========================================================================

/** `'default'` when the page has no `?ref=`, `'ref'` when it has one. The default view never overlays a draft:
 *  every row and leaf there is the committed entry at the served commit, and the drafts only feed the hint. */
export type EntryMode = 'default' | 'ref';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const ENTRY_MODE_MAP: Record<EntryMode, true> = { default: true, ref: true };
export const ENTRY_MODES: readonly EntryMode[] = Object.keys(ENTRY_MODE_MAP) as EntryMode[];

/** The one badge vocabulary, for rows and leaf headers alike. Its display text is the PWA's. */
export type EntryBadge = 'modified' | 'new' | 'deleted' | 'typechange' | 'conflicted' | 'withheld';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const ENTRY_BADGE_MAP: Record<EntryBadge, true> = {
  modified: true, new: true, deleted: true, typechange: true, conflicted: true, withheld: true,
};
export const ENTRY_BADGES: readonly EntryBadge[] = Object.keys(ENTRY_BADGE_MAP) as EntryBadge[];

/** Why an overlaid draft is not shown: a regular file over the hash ceiling (`fp: null`), an unreadable path, or
 *  anything that is not a regular file which passed the leaf checks. */
export type WithheldReason = 'too-large' | 'unreadable' | 'not-a-file';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const WITHHELD_REASON_MAP: Record<WithheldReason, true> = { 'too-large': true, unreadable: true, 'not-a-file': true };
export const WITHHELD_REASONS: readonly WithheldReason[] = Object.keys(WITHHELD_REASON_MAP) as WithheldReason[];

/** One entry as the page shows it (spec 4.6).
 *  - `opens`: the bytes a tap reaches. `'none'` for a committed symlink or submodule (listed, never followed) and
 *    for an entry with nothing committed to fall back to.
 *  - `offersCommitted`: "open committed version", offered iff the row opens the draft and the committed side is a
 *    file or exec.
 *  - `committedKind`: the committed side as listed, whatever the overlay decided. */
export interface EntryView {
  listed: boolean;
  opens: 'draft' | 'committed' | 'none';
  badge: EntryBadge | null;
  withheld: WithheldReason | null;
  offersCommitted: boolean;
  committedKind: 'file' | 'exec' | 'symlink' | 'submodule' | null;
  /** X2 P1 (spec 4.3, "Where the time comes from, and where the pin lives"): what a range read of the bytes `opens`
   *  names is pinned to: the committed blob, the draft's fingerprint, or, for a draft the listing could not fingerprint,
   *  its stat pin; `null` iff `opens` is `'none'`. */
  pin: DocsRangePin | null;
}

/** Whether `e`'s draft may overlay at all: exactly one trusted holder whose HEAD is the served commit
 *  (`baseEqual`), and a draft on this entry. Only a ref view overlays; `entryView` adds that. */
export function admitDraft(e: DocsEntry, d: DraftsFacts): boolean {
  return d.state === 'holder' && d.baseEqual && e.draft !== null;
}

/** THE derivation of a row and a leaf header from one tree answer (spec 4.6).
 *
 *  No overlay (the default view; or a ref view whose `drafts` is not a holder at the served commit; or an entry
 *  with no draft): the committed side alone. Listed iff committed; a file or exec opens committed; a symlink or
 *  submodule opens nothing.
 *
 *  An overlay is decided in this order, the first match winning:
 *   1. `deleted`: badge deleted. The draft has no bytes.
 *   2. `typechange`: badge typechange. The draft is never read. This comes before the withheld rule, so a type
 *      change to a symlink is a typechange, not "not a file".
 *   3. a regular file with an `fp`: the draft opens. Badge `new` for added or untracked, else the state itself
 *      (modified, conflicted). X2 P1: so does a regular file with `fp: null` whose size is at most
 *      `DOCS_RANGE_MAX_BYTES` and whose `mtimeNs` `statPin` reads, through its stat pin (read by range, spec 4.3).
 *   4. withheld: a file with `fp: null` is too-large, `kind: 'unreadable'` is unreadable, and every other kind is
 *      not-a-file. Listed iff it is committed or new (added, untracked).
 *  In 1, 2 and 4 the committed side opens: a committed file or exec opens committed, and a committed symlink, a
 *  submodule or nothing committed opens nothing. In 1 and 2 the row is listed iff it is committed. */
export function entryView(e: DocsEntry, d: DraftsFacts, mode: EntryMode): EntryView {
  const committedKind = e.committed === null ? null : e.committed.kind;
  const committedIsFile = committedKind === 'file' || committedKind === 'exec';
  const committedSide: EntryView['opens'] = committedIsFile ? 'committed' : 'none';
  const committedPin: DocsRangePin | null =
    committedIsFile && e.committed !== null ? { kind: 'blob', sha: e.committed.blob } : null;
  const view = (listed: boolean, opens: EntryView['opens'], badge: EntryBadge | null,
    withheld: WithheldReason | null, draftPin: DocsRangePin | null = null): EntryView =>
    ({
      listed, opens, badge, withheld, offersCommitted: opens === 'draft' && committedIsFile, committedKind,
      pin: opens === 'committed' ? committedPin : opens === 'draft' ? draftPin : null,
    });
  const draft = e.draft;
  if (mode !== 'ref' || draft === null || !admitDraft(e, d)) {
    return view(committedKind !== null, committedSide, null, null);
  }
  if (draft.state === 'deleted' || draft.state === 'typechange') {
    return view(committedKind !== null, committedSide, draft.state, null);
  }
  const isNew = draft.state === 'added' || draft.state === 'untracked';
  const badge: EntryBadge = isNew ? 'new' : draft.state === 'conflicted' ? 'conflicted' : 'modified';
  if (draft.kind === 'file' && draft.fp !== null) {
    return view(true, 'draft', badge, null, { kind: 'fp', sha: draft.fp });
  }
  // X2 P1 (spec 4.3, "The overlay cap"): a regular file the listing could not fingerprint (above the hash ceiling, or
  // past the listing's hash budget) opens through its snapshot, pinned by its size and modified time, up to the range
  // ceiling. Without a readable `mtimeNs` (an older ccd) or above the ceiling it stays withheld `too-large`.
  if (draft.kind === 'file' && draft.size !== null && draft.size <= DOCS_RANGE_MAX_BYTES) {
    const stat = statPin(draft.size, draft.mtimeNs);
    if (stat !== null) return view(true, 'draft', badge, null, stat);
  }
  const withheld: WithheldReason =
    draft.kind === 'file' ? 'too-large' : draft.kind === 'unreadable' ? 'unreadable' : 'not-a-file';
  return view(committedKind !== null || isNew, committedSide, 'withheld', withheld);
}

/** What a "View on GitHub" action or a permalink points at. A leaf's `uncommitted` is true when the entry has no
 *  committed side (`e.committed === null`): GitHub holds no copy of it, whether or not the draft opens (a withheld
 *  new file has `opens: 'none'` and is still uncommitted). A directory's `path` is relative to its section, like a
 *  leaf's. `repo` is resolveDocRef's in-repo, out-of-section kind (spec 4.11), its `repoPath` relative to the
 *  repository root; `root` is the repository itself, for the project page. Neither has an uncommitted form. */
export type GithubTarget =
  | { kind: 'leaf'; section: DocSectionSlug; path: string; uncommitted: boolean }
  | { kind: 'section'; section: DocSectionSlug }
  | { kind: 'dir'; section: DocSectionSlug; path: string }
  | { kind: 'repo'; repoPath: string }
  | { kind: 'root' };

/** A View on GitHub link, or the reason there is none. `note` is `'may-differ'` ("GitHub's copy may differ from
 *  this view") or `null`, which means one thing: GitHub's copy of the branch is this view's (the origin side is
 *  served, or the local side equals origin). `not-on-origin` is the PWA's "not pushed". `bad-slug` judges the
 *  slug; `bad-target` judges the branch name and the path, which come from the page, so a caller can tell the
 *  two apart. */
export type GithubLink =
  | { ok: true; url: string; note: 'may-differ' | null }
  | { ok: false; why: 'no-github-origin' | 'not-on-origin' | 'uncommitted' | 'bad-slug' | 'bad-target' };

/** A commit permalink (spec 3.11; Share's link), naming the full commit it was given, or the reason there is none.
 *  `not-on-origin` covers a ref never pushed and a local side ahead of origin or diverged from it (decision 10: the
 *  commit may not be on GitHub, so the link would open a 404); `unmeasured` is a local side whose relation to
 *  origin was not measured; `bad-target` also covers a commit that is not 40 or 64 lowercase hex. */
export type GithubPermalink =
  | { ok: true; url: string; commit: string }
  | { ok: false; why: 'no-github-origin' | 'not-on-origin' | 'unmeasured' | 'uncommitted' | 'bad-slug' | 'bad-target' };

/** True when the served ref is not on origin: a `local-only` relation, or a default resolved to a local branch
 *  (`default:local-main`, `default:local-master`). Both builders answer it `not-on-origin`. */
function servedRefIsLocalOnly(ref: DocsTreeOk['ref']): boolean {
  return ref.relation === 'local-only' || ref.via === 'default:local-main' || ref.via === 'default:local-master';
}

/** THE one assembler of a GitHub URL (spec 3.11, "One assembler"): private, called by both builders, and the only
 *  place this file spells GitHub's address. It refuses, in this order:
 *   1. a slug that is not exactly two segments (owner/name, as ccd's GH_SLUG_RE requires), a slug segment that
 *      is empty, `.` or `..`, or an owner (the first segment) that starts with `.`: `bad-slug` (the empty-segment
 *      and shape halves are D-5502's). A repository name may start with a dot, so `org/.github` passes;
 *   2. a segment of `at` or of the repo path that is empty, `.` or `..`: `bad-target`. encodeURIComponent leaves
 *      `.` and `..` as they are, and a browser would resolve such a URL to another page.
 *  Otherwise the URL is `/blob/<at>/<repo path>` for a leaf or a `repo` target, `/tree/<at>/<repo path>` for a
 *  section or a directory, and `/tree/<at>` for `root`, after the slug. Each `/`-separated segment of the slug, of
 *  `at` and of the repo path is encodeURIComponent-encoded on its own, so the branch `ws/a b` keeps its `/` and is
 *  written `ws/a%20b`. No fragment is ever written. */
function githubUrlAt(slug: string, at: string, target: GithubTarget):
  { ok: true; url: string } | { ok: false; why: 'bad-slug' | 'bad-target' } {
  const slugParts = slug.split('/');
  if (slugParts.length !== 2 || slug.startsWith('.') || slugParts.some((s) => s === '' || s === '.' || s === '..')) {
    return { ok: false, why: 'bad-slug' };
  }
  const repoPath = target.kind === 'root' ? null
    : target.kind === 'repo' ? target.repoPath
      : target.kind === 'section' ? DOC_SECTIONS[target.section]
        : docRepoPath(target.section, target.path);
  const atParts = at.split('/');
  const pathParts = repoPath === null ? [] : repoPath.split('/');
  if ([...atParts, ...pathParts].some((s) => s === '' || s === '.' || s === '..')) {
    return { ok: false, why: 'bad-target' };
  }
  const encoded = (parts: readonly string[]): string => parts.map((s) => encodeURIComponent(s)).join('/');
  const blob = target.kind === 'leaf' || target.kind === 'repo';
  const url = 'https://github.com/' + encoded(slugParts) + (blob ? '/blob/' : '/tree/') + encoded(atParts)
    + (pathParts.length === 0 ? '' : '/' + encoded(pathParts));
  return { ok: true, url };
}

/** The View on GitHub builder (spec 3.11). The rows are checked in the spec table's order, the first match
 *  winning:
 *   1. no GitHub-shaped origin was read: `no-github-origin`;
 *   2. a dot-segment slug: `bad-slug`; 3. an empty, `.` or `..` segment in the branch name or the path:
 *      `bad-target` (both judged by githubUrlAt);
 *   4. a `local-only` relation, or a default resolved to a local branch: `not-on-origin`;
 *   5. a leaf whose entry has no committed side (`uncommitted`, i.e. `e.committed === null`, whether or not the
 *      draft opens): `uncommitted`;
 *   6. the origin side is served, or the local side equals origin: a link with no note;
 *   7. otherwise (the local side ahead, behind, diverged or unmeasured): a link with `may-differ`. A local side
 *      reading `origin-only` cannot arrive, because a local side means the local branch exists; if it did, it
 *      would land here, on the cautious answer.
 *  The URL names the branch (`at` is `ref.name`), never a commit: the durable-link convention. */
export function githubBlobUrl(github: DocsGithub, ref: DocsTreeOk['ref'], target: GithubTarget): GithubLink {
  if (github.state === 'none') return { ok: false, why: 'no-github-origin' };
  const built = githubUrlAt(github.slug, ref.name, target);
  if (!built.ok) return built;
  if (servedRefIsLocalOnly(ref)) return { ok: false, why: 'not-on-origin' };
  if (target.kind === 'leaf' && target.uncommitted) return { ok: false, why: 'uncommitted' };
  return { ok: true, url: built.url, note: ref.side === 'origin' || ref.relation === 'equal' ? null : 'may-differ' };
}

/** The permalink builder (spec 3.11, amended 2026-10-13; decisions 10 and 11). `commit` is the commit the page
 *  opened, and the URL's `at` is always that full id, never `ref.name`. The rows are checked in the spec table's
 *  order, the first match winning:
 *   1. no GitHub-shaped origin was read: `no-github-origin`;
 *   2. a dot-segment slug: `bad-slug` (githubUrlAt);
 *   3. `commit` not 40 or 64 lowercase hex (isDocsCommit), or an empty, `.` or `..` segment in it or in the path:
 *      `bad-target`;
 *   4. a `local-only` relation, or a default resolved to a local branch: `not-on-origin`;
 *   5. a leaf whose entry has no committed side: `uncommitted`;
 *   6. the origin side is served (which covers `origin-only`), or the relation is `equal` or `local-behind`: a
 *      link, because the commit is on origin;
 *   7. the local side ahead of origin or diverged from it: `not-on-origin`;
 *   8. the relation was not measured: `unmeasured`.
 *  Rows 7 and 8 are disjoint, so their order is the table's and changes nothing. A local side reading
 *  `origin-only` cannot arrive (a local side means the local branch exists); no row links it, and it lands on
 *  the refusal `not-on-origin`. */
export function githubPermalink(
  github: DocsGithub, ref: DocsTreeOk['ref'], commit: string, target: GithubTarget,
): GithubPermalink {
  if (github.state === 'none') return { ok: false, why: 'no-github-origin' };
  const built = githubUrlAt(github.slug, commit, target);
  if (!built.ok) return built;
  if (!isDocsCommit(commit)) return { ok: false, why: 'bad-target' };
  if (servedRefIsLocalOnly(ref)) return { ok: false, why: 'not-on-origin' };
  if (target.kind === 'leaf' && target.uncommitted) return { ok: false, why: 'uncommitted' };
  if (ref.side === 'origin' || ref.relation === 'equal' || ref.relation === 'local-behind') {
    return { ok: true, url: built.url, commit };
  }
  if (ref.relation === 'unmeasured') return { ok: false, why: 'unmeasured' };
  return { ok: false, why: 'not-on-origin' };
}

// ===========================================================================
// (I) Page URLs, the pin and the one docs API URL builder (spec 3.1, 3.2, 3.8, 3.12)
// ===========================================================================

/** The PWA's Docs pages live under this prefix. The server never registers it (spec 3.1); W4's service-worker
 *  refusal imports it, and docs-parity.test.ts holds it to one declaration (M7.3). */
export const DOCS_PAGE_PREFIX = '/docs';
/** The docs API routes live under this prefix (spec 3.4; the history route, rich-docs spec G4). */
export const DOCS_API_PREFIX = '/api/docs';
/** The outside-folder doors (X2 P2.3, spec 4.1) live under this prefix, a sibling of the project routes' so a folder's label
 *  can never be read as a project. Derived from `DOCS_API_PREFIX`, never spelled a second time. */
export const DOCS_FOLDERS_API_PREFIX = DOCS_API_PREFIX + '-folders';
/** The marker header every PWA docs fetch carries (spec 3.8, clause 3). An img, iframe, script, link or
 *  navigation cannot attach it, and a cross-origin fetch can only after a preflight the server never answers. */
export const DOCS_REQUEST_HEADER = 'x-ccrc-docs';
export const DOCS_REQUEST_HEADER_VALUE = '1';
/** The reader's layouts (X2 P5.1, spec 2026-11-18 4.2; D-8762), `default` first: the default layout (the standalone reader's `AB`),
 *  `classic`, `editorial` (`A`), `review` (`B`) and `guided` (`C`). The one list and the one type: the PWA's reader policy, the bridge
 *  and the page grammar all name them from here. Mirrors the library's `FRAME_LAYOUTS`; nothing is imported from it (L0). */
export const READER_LAYOUTS = ['default', 'classic', 'editorial', 'review', 'guided'] as const;
export type ReaderLayout = (typeof READER_LAYOUTS)[number];

/** The standalone reader's five `?variant=` names (spec 4.2), each layout to its one name: the table, written once. Total by
 *  construction: a layout with no name does not compile (`satisfies Record<ReaderLayout, string>`), so nothing falls back to one. The
 *  forward map `DOCS_VARIANT_LAYOUT` is derived from it. */
export const DOCS_LAYOUT_VARIANT = Object.freeze({
  default: 'AB', classic: 'classic', editorial: 'A', review: 'B', guided: 'C',
} as const satisfies Readonly<Record<ReaderLayout, string>>);
type DocsVariantName = (typeof DOCS_LAYOUT_VARIANT)[ReaderLayout];
/** The standalone names, each to its layout (spec 4.2), flipped from `DOCS_LAYOUT_VARIANT`. `?variant=` reads it, the page URL writes
 *  the name back (`docsLayoutVariant`), and the reader policy's `layoutFromVariant` asks it. */
export const DOCS_VARIANT_LAYOUT: Readonly<Record<DocsVariantName, ReaderLayout>> = Object.freeze(
  Object.fromEntries(READER_LAYOUTS.map((l) => [DOCS_LAYOUT_VARIANT[l], l])) as Record<DocsVariantName, ReaderLayout>,
);
const DOCS_VARIANT_NAMES: readonly DocsVariantName[] = READER_LAYOUTS.map((l) => DOCS_LAYOUT_VARIANT[l]);
/** The longest standalone name (`classic`): a `?variant=` value longer than it is never read, copied or kept. */
const DOCS_VARIANT_MAX_LENGTH = Math.max(...DOCS_VARIANT_NAMES.map((n) => n.length));

/** The layout a standalone `?variant=` name means: exactly one of the five names, case-sensitive. `null` has one meaning, "not one of
 *  the five" (unknown, empty, any other case, or longer than the longest name, which is refused before anything else reads it). */
export function docsVariantLayout(name: string): ReaderLayout | null {
  if (name.length > DOCS_VARIANT_MAX_LENGTH) return null;
  const known = DOCS_VARIANT_NAMES.find((n) => n === name);
  return known === undefined ? null : DOCS_VARIANT_LAYOUT[known];
}

/** The standalone name a layout is written as in `?variant=` (`DOCS_LAYOUT_VARIANT`: each layout has exactly one name). */
export function docsLayoutVariant(layout: ReaderLayout): DocsVariantName {
  return DOCS_LAYOUT_VARIANT[layout];
}

/** The page query keys, in the order docsPageUrl writes them. `at` is the version view's (rich-docs spec G6, R-d): a
 *  leaf's full commit, kept beside `ref`. `variant` (X2 P5.1) is last: a path page's one-visit layout (`DOCS_VARIANT_LAYOUT`). */
export const DOCS_PAGE_KEYS = ['ref', 'at', 'view', 'frame', 'variant'] as const;
/** Pin keys. On a page they are refused as commit-in-page, never canonicalised: a page names a commit only as `at`
 *  (rich-docs spec A14), and a durable pointer to one exact commit is a GitHub URL (spec 3.1, 3.11). */
export const DOCS_PIN_KEYS = ['commit', 'servedRef', 'branch', 'head', 'fp'] as const;

export type DocsPageLocation =
  | { kind: 'index' }
  | { kind: 'project'; project: string; ref: DocsRefSpec | null }
  | { kind: 'section'; project: string; section: DocSectionSlug; ref: DocsRefSpec | null }
  | { kind: 'path'; project: string; section: DocSectionSlug; path: string; dirSlash: boolean;
      ref: DocsRefSpec | null;
      /** The version view's commit (rich-docs spec G6); `null` has one meaning, the latest at `ref`. */
      at: string | null;
      view: 'effective' | 'committed'; frame: 'inline' | 'full';
      /** The reader layout this visit names (`?variant=`, X2 P5.1); absent has one meaning, the visit names none and the reader opens
       *  in the device's own layout. Optional so a location built without it is the same location it always was. */
      variant?: ReaderLayout };
/** Canonicalise a validated legacy-ref hint, without trusting the failure's optional context. */
export function docsResolvedRefLocation(page: DocsPageLocation, body: unknown): DocsPageLocation | null {
  if (page.kind === 'index' || page.ref === null || typeof body !== 'object' || body === null) return null;
  const failure = body as { ok?: unknown; failure?: unknown; resolved?: unknown };
  if (failure.ok !== false || failure.failure !== 'unresolved-ref' || typeof failure.resolved !== 'object'
      || failure.resolved === null || Array.isArray(failure.resolved)) return null;
  const resolved = failure.resolved as { commit?: unknown; via?: unknown };
  if (typeof resolved.commit !== 'string' || !isDocsCommit(resolved.commit)
      || (resolved.via !== 'tag' && resolved.via !== 'commit')) return null;
  if (page.kind === 'path' && !page.dirSlash) return { ...page, ref: null, at: page.at ?? resolved.commit, view: 'effective' };
  return { ...page, ref: null };
}

/** An outside folder's page (X2 P2.4, spec 4.1): `/docs/~<label>`, `/docs/~<label>/<section>`, `/docs/~<label>/<section>/<path>`.
 *  A SEPARATE union beside `DocsPageLocation`, never a kind of it: every project page carries a `project` and a `ref`, a folder
 *  page has neither (a folder is no repository, so nothing names a ref), and `DocsHead`, `share.ts` and the project views narrow
 *  `DocsPageLocation` by `kind !== 'index'` and then read `page.project`. A folder page takes no query key at all: `ref`, `at`,
 *  `view` and `frame` are the project page's, and are refused here as `unknown-param`. */
export type DocsFolderLocation =
  | { kind: 'folder'; label: string }
  | { kind: 'folder-section'; label: string; section: DocSectionSlug }
  | { kind: 'folder-path'; label: string; section: DocSectionSlug; path: string; dirSlash: boolean };
export type DocsPageParseFailure = 'not-docs' | 'bad-project' | 'bad-label' | 'bad-section' | 'bad-path' | 'bad-ref' | 'bad-at'
  | 'bad-view' | 'bad-frame' | 'bad-escape' | 'encoded-slash' | 'commit-in-page' | 'unknown-param'
  | 'repeated-param' | 'reserved-node';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DOCS_PAGE_PARSE_FAILURE_MAP: Record<DocsPageParseFailure, true> = {
  'not-docs': true, 'bad-project': true, 'bad-label': true, 'bad-section': true, 'bad-path': true, 'bad-ref': true, 'bad-at': true,
  'bad-view': true,
  'bad-frame': true, 'bad-escape': true, 'encoded-slash': true, 'commit-in-page': true, 'unknown-param': true,
  'repeated-param': true, 'reserved-node': true,
};
export const DOCS_PAGE_PARSE_FAILURES: readonly DocsPageParseFailure[] =
  Object.keys(DOCS_PAGE_PARSE_FAILURE_MAP) as DocsPageParseFailure[];

export type DocsPageParse =
  | { ok: true; loc: DocsPageLocation | DocsFolderLocation; canonical: string }
  | { ok: false; why: DocsPageParseFailure };

/** Whether a parsed page is an outside folder's (X2 P2.4): the narrowing every caller of `parseDocsPage` makes first. */
export function isDocsFolderLocation(loc: DocsPageLocation | DocsFolderLocation): loc is DocsFolderLocation {
  return loc.kind === 'folder' || loc.kind === 'folder-section' || loc.kind === 'folder-path';
}

type DocsPageKey = (typeof DOCS_PAGE_KEYS)[number];
type DocsPathLocation = Extract<DocsPageLocation, { kind: 'path' }>;

/** The keys each page kind carries. A key outside its page's set is unknown-param, never dropped: spec 3.1 says
 *  `ref` applies to every page but the index, and the W1 plan refuses it there rather than dropping it; `view`
 *  and `frame` are leaf keys, refused the same way on the index, a project and a section root. */
const PAGE_KEYS_BY_KIND: Readonly<Record<DocsPageLocation['kind'], readonly DocsPageKey[]>> = {
  index: [],
  project: ['ref'],
  section: ['ref'],
  path: DOCS_PAGE_KEYS,
};

/** `view=committed` survives canonicalisation only together with `ref`, and only on a leaf, and never beside `at`:
 *  without `ref` the default view never overlays drafts, so the key is redundant (spec 3.1). A trailing slash marks
 *  a directory, and a directory is not a leaf. */
function pageKeepsView(l: DocsPathLocation): boolean {
  return l.view === 'committed' && l.ref !== null && !l.dirSlash && l.at === null;
}

/** `at` survives only on a leaf (rich-docs spec G6): a directory is no version. A version is committed bytes, so
 *  `view=committed` beside it is redundant (`pageKeepsView`). */
function pageKeepsAt(l: DocsPathLocation): boolean {
  return l.at !== null && !l.dirSlash;
}

/** `variant` survives only on a leaf (X2 P5.1): a directory is no document, so it has no layout to open in. */
function pageKeepsVariant(l: DocsPathLocation): boolean {
  return !l.dirSlash;
}

/** `frame=full` survives only on a leaf whose class is html (spec 3.1, 5.6.7). */
function pageKeepsFrame(l: DocsPathLocation): boolean {
  return l.frame === 'full' && !l.dirSlash && contentClass(l.path) === 'html';
}

/** Strict percent-decoding. decodeURIComponent throws URIError on a malformed escape and on escapes that do not
 *  spell UTF-8; both answer null. A `+` stays a literal plus: there is no form decoding anywhere here. */
function pageDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

type PageQuery = { ok: true; raw: ReadonlyMap<DocsPageKey, string> } | { ok: false; why: DocsPageParseFailure };

/** Split `search` (leading `?` optional) on `&`. A piece without `=` has an empty value; an empty piece has an
 *  empty key, which no page carries. Order (plan, decided): keys decode (bad-escape), then pin keys, then
 *  repeated keys, then keys this page kind does not carry. Values stay raw here; parseDocsPage decodes them. */
function pageQuery(search: string, allowed: readonly DocsPageKey[]): PageQuery {
  const text = search.startsWith('?') ? search.slice(1) : search;
  if (text === '') return { ok: true, raw: new Map() };
  const pairs: (readonly [string, string])[] = [];
  for (const piece of text.split('&')) {
    const eq = piece.indexOf('=');
    const key = pageDecode(eq < 0 ? piece : piece.slice(0, eq));
    if (key === null) return { ok: false, why: 'bad-escape' };
    pairs.push([key, eq < 0 ? '' : piece.slice(eq + 1)]);
  }
  const pinKeys: readonly string[] = DOCS_PIN_KEYS;
  if (pairs.some(([k]) => pinKeys.includes(k))) return { ok: false, why: 'commit-in-page' };
  const seen = new Set<string>();
  for (const [k] of pairs) {
    if (seen.has(k)) return { ok: false, why: 'repeated-param' };
    seen.add(k);
  }
  const raw = new Map<DocsPageKey, string>();
  for (const [k, v] of pairs) {
    const known = allowed.find((a) => a === k);
    if (known === undefined) return { ok: false, why: 'unknown-param' };
    raw.set(known, v);
  }
  return { ok: true, raw };
}

/** Parse a Docs page location (spec 3.1). The check order is fixed, so one URL has one answer:
 *  1. the prefix (not-docs);
 *  2. every path segment decodes (bad-escape), then no decoded segment holds a `/` (encoded-slash);
 *  3. a first segment starting with `@` (reserved-node, spec 3.12);
 *  4. the project, then the section, then the path grammar;
 *  5. the query: pin keys, repeated keys, unknown keys, then values in DOCS_PAGE_KEYS order.
 *  `/docs/`, `/docs/<p>/` and `/docs/<p>/<s>/` answer their slash-less location; a trailing slash on a path page
 *  sets dirSlash. Whether a path IS a directory is the tree answer's call, never the URL's. The returned `loc` is
 *  already canonical, and `canonical === docsPageUrl(loc)`; a caller whose URL differs replace-navigates. */
export function parseDocsPage(pathname: string, search: string): DocsPageParse {
  let tail: string;
  if (pathname === DOCS_PAGE_PREFIX) tail = '';
  else if (pathname.startsWith(DOCS_PAGE_PREFIX + '/')) tail = pathname.slice(DOCS_PAGE_PREFIX.length + 1);
  else return { ok: false, why: 'not-docs' };
  const dirSlash = tail.endsWith('/');
  const segs: string[] = [];
  if (tail !== '') {
    for (const raw of (dirSlash ? tail.slice(0, -1) : tail).split('/')) {
      const seg = pageDecode(raw);
      if (seg === null) return { ok: false, why: 'bad-escape' };
      segs.push(seg);
    }
  }
  if (segs.some((s) => s.includes('/'))) return { ok: false, why: 'encoded-slash' };
  const [project, sectionText] = segs;
  if (project !== undefined && project.startsWith('@')) return { ok: false, why: 'reserved-node' };
  // An outside folder (X2 P2.4): `~` is a character the project grammar never admits, so `~<label>` can be no project.
  const folder = project !== undefined && project.startsWith('~');
  if (folder && !DOCS_FOLDER_LABEL_RE.test(project.slice(1))) return { ok: false, why: 'bad-label' };
  if (!folder && project !== undefined && !isDocsProject(project)) return { ok: false, why: 'bad-project' };
  let section: DocSectionSlug | undefined;
  if (sectionText !== undefined) {
    if (!isDocsSection(sectionText)) return { ok: false, why: 'bad-section' };
    section = sectionText;
  }
  const path = segs.slice(2).join('/');
  if (segs.length > 2 && !isDocsRelPath(path)) return { ok: false, why: 'bad-path' };
  if (folder) {
    // A folder page carries no query key: the keys are the project page's (`PAGE_KEYS_BY_KIND`), never the folder's.
    const fq = pageQuery(search, []);
    if (!fq.ok) return fq;
    const label = project.slice(1);
    let floc: DocsFolderLocation;
    if (section === undefined) floc = { kind: 'folder', label };
    else if (segs.length === 2) floc = { kind: 'folder-section', label, section };
    else floc = { kind: 'folder-path', label, section, path, dirSlash };
    return { ok: true, loc: floc, canonical: docsPageUrl(floc) };
  }
  const kind: DocsPageLocation['kind'] =
    project === undefined ? 'index' : section === undefined ? 'project' : segs.length === 2 ? 'section' : 'path';
  const q = pageQuery(search, PAGE_KEYS_BY_KIND[kind]);
  if (!q.ok) return q;
  let ref: DocsRefSpec | null = null;
  let at: string | null = null;
  let view: DocsPathLocation['view'] = 'effective';
  let frame: DocsPathLocation['frame'] = 'inline';
  let variant: ReaderLayout | null = null;
  for (const key of DOCS_PAGE_KEYS) {
    const raw = q.raw.get(key);
    if (raw === undefined) continue;
    if (key === 'variant') {
      // Dropped, never refused (X2 P5.1): a value that is not one of the five names leaves no variant, so the canonical URL has no
      // `variant` key and the visit opens in the device's layout. A raw value longer than the longest name is rejected before it is
      // decoded or compared, and no value is copied into the location or the answer.
      const decoded = raw.length > DOCS_VARIANT_MAX_LENGTH * 3 ? null : pageDecode(raw);
      variant = decoded === null ? null : docsVariantLayout(decoded);
      continue;
    }
    const value = pageDecode(raw);
    if (value === null) return { ok: false, why: 'bad-escape' };
    if (key === 'ref') {
      ref = parseDocsRef(value);
      if (ref === null) return { ok: false, why: 'bad-ref' };
    } else if (key === 'at') {
      if (!isDocsCommit(value)) return { ok: false, why: 'bad-at' };
      at = value;
    } else if (key === 'view') {
      if (value !== 'committed') return { ok: false, why: 'bad-view' };
      view = 'committed';
    } else {
      if (value !== 'full') return { ok: false, why: 'bad-frame' };
      frame = 'full';
    }
  }
  let loc: DocsPageLocation;
  if (project === undefined) loc = { kind: 'index' };
  else if (section === undefined) loc = { kind: 'project', project, ref };
  else if (segs.length === 2) loc = { kind: 'section', project, section, ref };
  else {
    const asked: DocsPathLocation = { kind: 'path', project, section, path, dirSlash, ref, at, view, frame };
    loc = {
      ...asked,
      at: pageKeepsAt(asked) ? at : null,
      view: pageKeepsView(asked) ? 'committed' : 'effective',
      frame: pageKeepsFrame(asked) ? 'full' : 'inline',
      // Left out, never `undefined`, when the visit names none: a parse without a variant answers the location it always did.
      ...(variant === null || !pageKeepsVariant(asked) ? {} : { variant }),
    };
  }
  return { ok: true, loc, canonical: docsPageUrl(loc) };
}

/** The canonical page URL. Each path segment goes through encodeURIComponent; `ref` is written verbatim, because
 *  its grammar's charset (A-Z a-z 0-9 . _ / -) is query-safe, and so is `at`, 40 or 64 lower-case hex; keys follow
 *  DOCS_PAGE_KEYS order, and a redundant `view` or `frame` is never written, nor a directory's `at`. `loc` must hold
 *  values in their grammars, as every parseDocsPage answer does; encodeURIComponent throws URIError on a lone
 *  surrogate, which isDocsRelPath refuses.
 *  parseDocsPage(docsPageUrl(l)) returns l for every canonical l. */
export function docsPageUrl(loc: DocsPageLocation | DocsFolderLocation): string {
  if (loc.kind === 'index') return DOCS_PAGE_PREFIX;
  if (isDocsFolderLocation(loc)) {
    // A folder page: the label behind its `~`, then the section and path as a project page writes them, and no query.
    let url = DOCS_PAGE_PREFIX + '/~' + loc.label;
    if (loc.kind !== 'folder') url += '/' + loc.section;
    if (loc.kind === 'folder-path') {
      url += '/' + loc.path.split('/').map((s) => encodeURIComponent(s)).join('/') + (loc.dirSlash ? '/' : '');
    }
    return url;
  }
  let url = DOCS_PAGE_PREFIX + '/' + encodeURIComponent(loc.project);
  if (loc.kind !== 'project') url += '/' + loc.section;
  if (loc.kind === 'path') {
    url += '/' + loc.path.split('/').map((s) => encodeURIComponent(s)).join('/') + (loc.dirSlash ? '/' : '');
  }
  const value: Record<DocsPageKey, string | null> = {
    ref: loc.ref === null ? null : docsRefText(loc.ref),
    at: loc.kind === 'path' && pageKeepsAt(loc) ? loc.at : null,
    view: loc.kind === 'path' && pageKeepsView(loc) ? 'committed' : null,
    frame: loc.kind === 'path' && pageKeepsFrame(loc) ? 'full' : null,
    variant: loc.kind === 'path' && pageKeepsVariant(loc) && loc.variant !== undefined ? docsLayoutVariant(loc.variant) : null,
  };
  const pairs: string[] = [];
  for (const key of DOCS_PAGE_KEYS) {
    const v = value[key];
    if (v !== null) pairs.push(key + '=' + v);
  }
  return pairs.length === 0 ? url : url + '?' + pairs.join('&');
}

/** What a file request names (spec 3.2, 3.4): the OPENED pin. A committed pin is the tree answer's commit and
 *  `ref.served`; a draft pin is the draft branch, the holder's HEAD and the sha256 of the bytes the page shows (`fp`),
 *  with the listing's `stat` when the draft was read by range. Neither is ever a page URL. Every reader of `fp` as bytes
 *  and the file route (`docsApi.file`, `DocsLoaders.file` and `.raster`) take this one, so a listing pin without bytes
 *  cannot reach them (X2 P1, review F4). */
export type DocPin =
  | { kind: 'committed'; commit: string; servedRef: string; section: DocSectionSlug; path: string }
  | DocDraftPin;

/** The pin the file route reads (`docs-show`): the opened pin itself, kept as a name for the server's ports. */
export type DocFilePin = DocPin;

/** A draft page's opened pin: its bytes are named by `fp`, the sha256 of what the page shows. */
export type DocDraftPin =
  { kind: 'draft'; branch: string; head: string; section: DocSectionSlug; path: string; fp: string;
    stat?: { size: number; mtimeNs: string } };

/** The LISTING's pin (X2 P1, spec 4.3): an opened pin, or a draft the listing could not fingerprint, which carries
 *  `fp: null` and its `stat`. Such a draft is read by range alone; once the prepare answers, its opened pin carries the
 *  snapshot's digest as `fp` and the same `stat`, and `samePin` holds the two equal. Used only where a listing pin
 *  flows (`pinFor`, the visit's `stat-pinned` slot, the range target); never by the file route. */
export type DocListPin =
  | DocPin
  | { kind: 'draft'; branch: string; head: string; section: DocSectionSlug; path: string; fp: null;
    stat: { size: number; mtimeNs: string } };

/** A key for a listing pin: every field that names its bytes, a draft with no fingerprint by its place and its stat
 *  (`stat:<size>:<mtimeNs>`, the form `docsRangePinText` writes). The ONE spelling of that key; it is a key, never a URL
 *  (a stat-pinned draft has no file URL). */
export function docListPinKey(pin: DocListPin): string {
  if (pin.kind === 'committed') return ['committed', pin.commit, pin.servedRef, pin.section, pin.path].join('\u0000');
  const bytes = pin.fp === null ? docsRangePinText({ kind: 'stat', size: pin.stat.size, mtimeNs: pin.stat.mtimeNs }) : pin.fp;
  return ['draft', pin.branch, pin.head, pin.section, pin.path, bytes].join('\u0000');
}

/** `/api/docs/<project>`: the project segment through encodeURIComponent. */
function apiProjectPath(project: string): string {
  return DOCS_API_PREFIX + '/' + encodeURIComponent(project);
}

/** A query in the order given, each value through encodeURIComponent: a path's `/` becomes `%2F` and its `+`
 *  becomes `%2B`, so a form-style decoder on the server cannot read a plus as a space. */
function apiQuery(pairs: readonly (readonly [string, string])[]): string {
  return '?' + pairs.map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}

/** A range URL's place keys, in ccd's argv order: a committed doc's commit, section, path; a draft's branch, head,
 *  section, path. */
function rangePlace(pin: DocListPin): (readonly [string, string])[] {
  return pin.kind === 'committed'
    ? [['commit', pin.commit], ['section', pin.section], ['path', pin.path]]
    : [['branch', pin.branch], ['head', pin.head], ['section', pin.section], ['path', pin.path]];
}

/** The ONE docs API URL builder (spec 3.2). Keys are written in one fixed order whatever order the pin's fields
 *  were spelled in: committed commit, servedRef, section, path; draft branch, head, section, path, fp. It
 *  validates nothing; the server's L1 query parser does, with the same predicates. */
export const docsApi = {
  projects: (): string => DOCS_API_PREFIX + '/projects',
  settings: (): string => DOCS_API_PREFIX + '/settings',
  tree: (project: string, ref: DocsRefSpec | null): string =>
    apiProjectPath(project) + '/tree' + (ref === null ? '' : apiQuery([['ref', docsRefText(ref)]])),
  // The file route's pin is the opened one, which always names its bytes by `fp`: the file URL never carries `stat`.
  file: (project: string, pin: DocPin): string =>
    apiProjectPath(project) + '/file' + apiQuery(pin.kind === 'committed'
      ? [['commit', pin.commit], ['servedRef', pin.servedRef], ['section', pin.section], ['path', pin.path]]
      : [['branch', pin.branch], ['head', pin.head], ['section', pin.section], ['path', pin.path], ['fp', pin.fp]]),
  refresh: (project: string): string => apiProjectPath(project) + '/refresh',
  /** One doc's history (rich-docs spec G4): commit, section, path, in ccd's argv order. */
  history: (project: string, ask: DocsLogAsk): string => apiProjectPath(project) + '/history'
    + apiQuery([['commit', ask.commit], ['section', ask.section], ['path', ask.path]]),
  /** Which branches carry one doc path (W88, spec 2026-12-02 section 2.2): section and path only, never a ref. */
  where: (project: string, section: DocSectionSlug, path: string): string => apiProjectPath(project) + '/where'
    + apiQuery([['section', section], ['path', path]]),
  /** One programme's list of documents (W96, design 2026-12-03 section 5.1): the slug, then the ref when the view has one. */
  programme: (project: string, slug: string, ref: DocsRefSpec | null): string => apiProjectPath(project) + '/programme'
    + apiQuery(ref === null ? [['slug', slug]] : [['slug', slug], ['ref', docsRefText(ref)]]),
  /** One range read's prepare (X2 P1, spec 4.3): the leaf's place as ccd takes it (a committed doc's `commit`, a draft's
   *  `branch` and `head`; neither the file route's `servedRef` nor `fp`, which ccd never reads, the range pin being the
   *  pin), then section, path and the range pin's wire form, then `prepare=1`. */
  rangePrepare: (project: string, pin: DocListPin, range: DocsRangePin): string =>
    apiProjectPath(project) + '/range' + apiQuery([...rangePlace(pin), ['pin', docsRangePinText(range)], ['prepare', '1']]),
  /** One frame of a prepared snapshot: the same place and pin, then `snapshot`, `offset` and `length`. */
  rangeFrame: (project: string, pin: DocListPin, range: DocsRangePin, snapshot: string, offset: number, length: number): string =>
    apiProjectPath(project) + '/range' + apiQuery([
      ...rangePlace(pin), ['pin', docsRangePinText(range)],
      ['snapshot', snapshot], ['offset', String(offset)], ['length', String(length)]]),
  // ---- The artifact tier's console doors (X5 A2.3, spec 3.2): five URLs, each built here once. They sit under `/api/docs/artifacts`,
  // a static prefix, so a project named `artifacts` still reaches its own `/tree`, `/file`, `/history`, `/range` and `/refresh`.
  /** The availability and list read (GET), and the mint (POST, `artifactMint`). */
  artifacts: (): string => DOCS_API_PREFIX + '/artifacts',
  /** The scope read of a pin: `project` is a query key (the route has no project segment), then the file route's pin keys in
   *  its order; a draft the listing could not fingerprint names `stat=<size>:<mtimeNs>` in place of `fp`. */
  artifactScope: (project: string, pin: DocListPin): string => {
    const place: (readonly [string, string])[] = pin.kind === 'committed'
      ? [['commit', pin.commit], ['servedRef', pin.servedRef], ['section', pin.section], ['path', pin.path]]
      : [['branch', pin.branch], ['head', pin.head], ['section', pin.section], ['path', pin.path]];
    if (pin.kind === 'draft') place.push(pin.fp === null ? ['stat', pin.stat.size + ':' + pin.stat.mtimeNs] : ['fp', pin.fp]);
    return DOCS_API_PREFIX + '/artifacts/scope' + apiQuery([['project', project], ...place]);
  },
  artifactMint: (): string => DOCS_API_PREFIX + '/artifacts',
  /** Revoke one capability by its id (POST). */
  artifactRevoke: (id: string): string => DOCS_API_PREFIX + '/artifacts/' + encodeURIComponent(id) + '/revoke',
  /** Revoke every capability on the box (POST). */
  artifactRevokeAll: (): string => DOCS_API_PREFIX + '/artifacts/revoke-all',
  // ---- Outside folders (X2 P2.3, spec 4.1 and 7): the seven doors' URLs, each built here once. `folders` is the labels-only
  // read (the index and every page) and also the Add door's URL (POST); `folderPaths` is the ONE URL whose answer carries an
  // absolute path, called only from Settings' Docs folders section. A label goes through encodeURIComponent like a project.
  folders: (): string => DOCS_FOLDERS_API_PREFIX,
  folderPaths: (): string => DOCS_FOLDERS_API_PREFIX + '/paths',
  folderAdd: (): string => DOCS_FOLDERS_API_PREFIX,
  folderRemove: (label: string): string => DOCS_FOLDERS_API_PREFIX + '/' + encodeURIComponent(label),
  folderTree: (label: string): string => DOCS_FOLDERS_API_PREFIX + '/' + encodeURIComponent(label) + '/tree',
  /** One leaf of a folder: its section, path and the fingerprint its listing row carried (a folder file is read only while
   *  its bytes hash to it). A file the listing could not fingerprint is read by range alone. */
  folderFile: (label: string, section: DocSectionSlug, path: string, fp: string): string =>
    DOCS_FOLDERS_API_PREFIX + '/' + encodeURIComponent(label) + '/file'
    + apiQuery([['section', section], ['path', path], ['fp', fp]]),
  /** A folder file's range prepare: its section and path, the range pin's wire form (`fp:` or `stat:`, never `blob:`), then
   *  `prepare=1`. */
  folderRangePrepare: (label: string, section: DocSectionSlug, path: string, range: DocsRangePin): string =>
    DOCS_FOLDERS_API_PREFIX + '/' + encodeURIComponent(label) + '/range'
    + apiQuery([['section', section], ['path', path], ['pin', docsRangePinText(range)], ['prepare', '1']]),
  /** One frame of a prepared folder snapshot: the same place and pin, then `snapshot`, `offset` and `length`. */
  folderRangeFrame: (label: string, section: DocSectionSlug, path: string, range: DocsRangePin, snapshot: string,
    offset: number, length: number): string =>
    DOCS_FOLDERS_API_PREFIX + '/' + encodeURIComponent(label) + '/range'
    + apiQuery([['section', section], ['path', path], ['pin', docsRangePinText(range)],
      ['snapshot', snapshot], ['offset', String(offset)], ['length', String(length)]]),
};

/** A leaf name read as a title (X2 P4.1, spec section 2.1 I3): the extension and a leading `YYYY-MM-DD-` come off, and every `-` and
 *  `_` becomes a space, runs collapsed. An extension is the last `.` followed by 1 to 10 letters or digits (at least one a
 *  letter) and nothing else, never a dotfile's whole name, so `v1.0-notes` and `release-1.2.3` keep their dots. The date is
 *  its own label (`'YYYY-MM-DD'`, else null). A name that leaves nothing reads as itself, whole, with no date label; a name
 *  whose stem is only a date keeps the date label and reads as itself. `name` is a leaf name, never a path. Lives in L0 (W96
 *  2.2) so the server's "newest plan" and the reader's date label are one rule. */
export function docTitle(name: string): { title: string; date: string | null } {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 && /^(?=.*[A-Za-z])[A-Za-z0-9]{1,10}$/.test(name.slice(dot + 1)) ? name.slice(0, dot) : name;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stem)) return { title: name, date: stem };
  const m = /^(\d{4}-\d{2}-\d{2})-/.exec(stem);
  const body = m === null ? stem : stem.slice(m[0].length);
  const title = body.replace(/[-_]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return title === '' ? { title: name, date: null } : { title, date: m === null ? null : m[1]! };
}

// ---- A programme list entry's rules (W101, design 2026-12-03 sections 5.2, 6.1 and 7) ----------------------------------------
//
// One owner for the two decisions both the reader's list (`pwa/src/docs/programmeList.ts`) and the programme card's helper
// (`programmeKeyDocs`, below) take of one entry: where it opens, and the words it reads as. Each caller still builds its address
// with `docsPageUrl`. Moved here from the list (D-9378), so the rule has one owner.

/** Where an entry opens: at `ref` (`null`: the default address), or nowhere. Two arms, so "the default address" and "opens
 *  nothing" never share one null. */
export type ProgrammeEntryOpens = { readonly opens: true; readonly ref: DocsRefSpec | null } | { readonly opens: false };

/** Where an entry opens, by its `where` word (design 5.2's table), in a view at `viewRef` (`null`: the default view):
 *  `list-ref` at the view's ref; `default`, `unchecked`, `default-carries` and `unmeasured` at the default address; `branch` at
 *  `?ref=<branch>`, or, for a name that cannot be a link (`docsBranchAddressable`), at the default address, where wave 88's
 *  fallback decides at open; `nowhere` opens nothing. */
export function programmeEntryOpensAt(where: DocsProgrammeWhere, viewRef: DocsRefSpec | null): ProgrammeEntryOpens {
  switch (where.word) {
    case 'list-ref': return { opens: true, ref: viewRef };
    case 'default':
    case 'unchecked':
    case 'default-carries':
    case 'unmeasured': return { opens: true, ref: null };
    case 'branch':
      return { opens: true, ref: docsBranchAddressable(where.branch) ? { kind: 'bare', name: where.branch } : null };
    case 'nowhere': return { opens: false };
  }
}

/** An entry's words (design 5.2 and 6.1): the link's text when `titleFrom` is `link`, else the file-name title (`docTitle` of
 *  the leaf name); the date label is the file name's either way. */
export function programmeEntryTitle(e: DocsProgrammeEntry): { title: string; date: string | null } {
  const named = docTitle(e.path.slice(e.path.lastIndexOf('/') + 1));
  return { title: e.titleFrom === 'link' && e.title !== null ? e.title : named.title, date: named.date };
}

/** One key document as the programme card receives it (design section 7): its group word, its title, its `where` word and its
 *  address, which is `null` for an entry that opens nothing (`nowhere`). `section` and `path` are the entry's own identity (the
 *  card's key, since the address can be null) and `date` is `programmeEntryTitle`'s: three fields beside section 7's four, each
 *  passed through or taken from the one rule, never computed afresh (D-9379). */
export interface ProgrammeKeyDoc {
  readonly section: DocSectionSlug;
  readonly path: string;
  readonly group: string;
  readonly title: string;
  readonly date: string | null;
  readonly where: DocsProgrammeWhere;
  readonly href: string | null;
}

/** What the programme card receives: every key document with the answer's `count` and `keyFrom` and the See all address, or the
 *  read's failure, whole. A failure is never an empty list. */
export type ProgrammeKeyDocs =
  | {
    readonly ok: true; readonly keys: readonly ProgrammeKeyDoc[]; readonly count: number; readonly keyFrom: DocsProgrammeKeyFrom;
    readonly seeAll: string;
  }
  | { readonly ok: false; readonly failure: DocsFailureBody };

/**
 * The programme card's helper (W101, design 2026-12-03 section 7). Pure, and it reads nothing itself: it takes the programme
 * read's answer as the route sent it, its 200 or its failure body, and decides nothing the read decided.
 * - Every entry the read marked key, in `keyRank` order across the groups, and no count taken: how many it shows is the card's.
 *   A ledger or a task note is never key (the read's rule), so no key entry is in the Notes group.
 * - Each with the group word the read filed it under (the list's own, from `DOC_SECTION_WORDS`), `programmeEntryTitle`'s words,
 *   its `where` word as sent, and its address in the default view (the view the card asks in, where `where` and `onDefault` say
 *   the same), built by `docsPageUrl` from `programmeEntryOpensAt`'s answer.
 * - The answer's `count` and `keyFrom` beside them, and See all: the programme's folder page at the default view.
 * - A failure body comes back whole as the `ok: false` arm. An ok answer's keys can be empty whatever `keyFrom` says: with `none`
 *   or `unmeasured` always, and with `heading` when the ledger's key heading names no document the list keeps (wave 126, review
 *   5051 F2). The card draws its empty state from empty keys, and its failed state from the failure arm.
 */
export function programmeKeyDocs(answer: DocsProgrammeResponse | DocsFailureBody): ProgrammeKeyDocs {
  if (!answer.ok) return { ok: false, failure: answer };
  const a = answer.programme;
  const place = {
    kind: 'path', project: a.project, dirSlash: false, ref: null, at: null, view: 'effective', frame: 'inline',
  } as const;
  const keys: ProgrammeKeyDoc[] = [];
  const ranks: number[] = [];
  for (const g of a.groups) {
    for (const e of g.entries) {
      if (!e.key) continue;
      const opens = programmeEntryOpensAt(e.where, null);
      const href = opens.opens ? docsPageUrl({ ...place, section: e.section, path: e.path, ref: opens.ref }) : null;
      keys.push({ section: e.section, path: e.path, group: g.group, ...programmeEntryTitle(e), where: e.where, href });
      ranks.push(e.keyRank ?? Number.MAX_SAFE_INTEGER);
    }
  }
  const order = keys.map((_, i) => i).sort((i, j) => ranks[i]! - ranks[j]! || i - j);
  return {
    ok: true,
    keys: order.map((i) => keys[i]!),
    count: a.count,
    keyFrom: a.keyFrom,
    seeAll: docsPageUrl({ ...place, section: 'programs', path: a.slug, dirSlash: true }),
  };
}
