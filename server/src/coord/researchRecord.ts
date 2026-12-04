// The research record's check on the way in (Overlord spec §3.9 C92; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md,
// Task 8). Ring L1, context C5 (Coordination): pure, total, no I/O. The research lane (PR 5) is its first caller; nothing calls
// it at this tip (`single-definition/research-callers.test.ts`).
//
// IN ORDER. First the shape: `fields` and `band` and nothing else; one entry per declared field and no other, each a value
// with at most three sources or `notFound`; each source a URL and a span of at most 400 characters; a `text` value at most
// 280. Then each value's grammar: a `number` (an optional sign, digits, an optional fraction, no exponent, no separators), a
// `date` (`YYYY-MM-DD`, a real calendar day), a `version` (two or three numeric parts, an optional pre-release and build part
// of at most 32 characters together, an optional leading `v`), a `choice` among its options, a `url` passing `fetchUrlVerdict`,
// `yes` or `no`. A breach of either
// answers `record-malformed` with a closed reason, for the log; the second refusal's rule is the lane's (PR 5), not this one's.
// A `url` value whose check reads a list the caller could not read answers `record-unmeasured` with that list's own word
// instead: no fault of the body's, so it never counts as a malformed record (fix round 2, F2).
//
// Then the words, which code computes and the body never states. A span is `found` when, whitespace folded, it is a span of a
// page the fetcher served for this question at the source's URL, starting and ending on the page's own token boundaries (a
// search result alone is no page, so never found). A literal
// field (`number`, `date`, `version`, `url`, `choice`) is `verified` when a found span holds its canonical literal as a whole
// token, and `corroborated` when such spans come from two registrable domains of the pinned ICANN section; a `yes-no` or
// `text` field with a found span is `sourced` at most. Every span, a `text` or `version` value, and a `url` value whole and
// decoded pass the `instructs` argument as written, the checker doing its own folding (the code pattern list and
// `passage.instructs` are W3's; plan question 7; the contract is on `RecordFacts.instructs`): flagged text
// is withheld, named by id, and counts toward no word. A source no served page matches shows the Overlord its URL's host, the
// body's own text: its URL passes `fetchUrlVerdict` and its host `instructs`, or the source is dropped from the record, by id
// with its reason (fix round 1, F3).
import {
  RECORD_MALFORMED, RECORD_UNMEASURED, RESEARCH_BANDS, RESEARCH_BOUNDS, RESEARCH_RECORD_UNMEASURED, RESEARCH_SOURCE_HOST_INSTRUCTS,
  type FetchUrlReason, type ResearchBand, type ResearchField, type ResearchFieldType, type ResearchFieldWord,
  type ResearchQuestion, type ResearchRecordMalformed, type ResearchRecordUnmeasured, type ResearchSourceDrop,
  type ResearchSpanWord,
} from '../../../shared/research.js';
import { fetchUrlVerdict, type FetchUrlFacts } from './researchFetchTarget.js';
import { registrableDomainOf } from './registrableDomain.js';

/** A page the fetcher served: the question it was fetched for, its URL, its host and its text. */
export interface ServedPage {
  readonly questionId: string;
  readonly url: string;
  readonly host: string;
  readonly text: string;
}

/** A URL value's facts, and the instruction check (true flags the text). */
export interface RecordFacts extends FetchUrlFacts {
  /** The instruction check's contract (fix round 2): every text, a value and an unfound source's host included, arrives AS
   *  WRITTEN, with its `-`, `.`, `_` and `+` intact, and the checker folds those four to a space itself. This decider folds
   *  nothing for it, so there is one normaliser, the checker's (W3 and PR 5). */
  readonly instructs: (text: string) => boolean;
}

/** One checked source: its id, the host the Overlord reads, its span (null when withheld) and its word. */
export interface CheckedSource {
  readonly id: string;
  readonly host: string | null;
  readonly span: string | null;
  readonly word: ResearchSpanWord;
}

/** One checked field: not found, or its canonical value (null when withheld), its word and its sources. */
export type CheckedField =
  | { readonly notFound: true; readonly word: null }
  | { readonly value: string | null; readonly word: ResearchFieldWord | null; readonly sources: readonly CheckedSource[] };

export type ResearchRecordVerdict =
  | { readonly verdict: typeof RECORD_MALFORMED; readonly reason: ResearchRecordMalformed }
  /** A list a `url` value's check reads was not measured: no fault of the body's, so never a malformed record (fix round 2, F2). */
  | { readonly verdict: typeof RECORD_UNMEASURED; readonly reason: ResearchRecordUnmeasured }
  | {
    readonly verdict: 'ok';
    readonly fields: Readonly<Record<string, CheckedField>>;
    readonly band: ResearchBand;
    readonly withheld: readonly string[];
    /** The sources dropped from the record, by id, each with its reason for the log (fix round 1, F3). */
    readonly dropped: readonly { readonly id: string; readonly reason: ResearchSourceDrop }[];
  };

const RECORD_KEYS: ReadonlySet<string> = new Set(['fields', 'band']);
const BANDS: ReadonlySet<string> = new Set(RESEARCH_BANDS);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const chars = (s: string): number => [...s].length;
const foldSpace = (s: string): string => s.replace(/\s+/g, ' ').trim();
const hrefOf = (u: string): string | null => {
  try { return new URL(u).href; } catch { return null; }
};
const sameKeys = (v: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));

const NUMBER = /^[+-]?\d+(\.\d+)?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VERSION = /^v?\d+\.\d+(\.\d+)?(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
/** A version's pre-release and build parts together, their `-` and `+` included (fix round 1, F2). */
const versionSuffixChars = (value: string): number => value.replace(/^v?\d+\.\d+(\.\d+)?/, '').length;

const realDay = (value: string): boolean => {
  const m = DATE.exec(value);
  if (m === null) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};

const UNMEASURED: ReadonlySet<string> = new Set(RESEARCH_RECORD_UNMEASURED);
/** A fetch refusal's own word when it is a list the caller could not read, else null (the URL's own fault). */
const unmeasuredOf = (reason: FetchUrlReason): ResearchRecordUnmeasured | null =>
  UNMEASURED.has(reason) ? (reason as ResearchRecordUnmeasured) : null;
interface Unmeasured { readonly unmeasured: ResearchRecordUnmeasured }

/** A value's canonical literal under its field's grammar, or null when it is outside it. A `url` value answers the fetch
 *  verdict's reason when that reason is a list the caller could not read, in its own word (fix round 2, F2). */
function canonicalOf(field: ResearchField, value: string, f: RecordFacts): string | null | Unmeasured {
  switch (field.type) {
    case 'number': return NUMBER.test(value) ? value.replace(/^\+/, '') : null;
    case 'date': return realDay(value) ? value : null;
    case 'version': return VERSION.test(value) && versionSuffixChars(value) <= RESEARCH_BOUNDS.versionSuffixChars ? value.replace(/^v/, '') : null;
    case 'choice': return (field.options ?? []).includes(value) ? value : null;
    case 'url': {
      const v = fetchUrlVerdict(value, f);
      if (v.verdict === 'ok') return v.url;
      const unmeasured = unmeasuredOf(v.reason);
      return unmeasured === null ? null : { unmeasured };
    }
    case 'yes-no': return value === 'yes' || value === 'no' ? value : null;
    case 'text': return value.trim() !== '' ? value : null;
  }
}

const LITERAL_TYPES: ReadonlySet<ResearchFieldType> = new Set(['number', 'date', 'version', 'url', 'choice']);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `text` holds `literal` as a whole token: no letter or digit on either side, and no `.` or `,` joining it to a digit, so
 *  `625` is not in `1625` and `1.3` is not in `1.3.1`. A version may carry its leading `v` in the text. */
const holdsLiteral = (text: string, literal: string, type: ResearchFieldType): boolean => {
  const token = (lit: string): RegExp =>
    new RegExp(`(?<![\\p{L}\\p{N}])(?<![\\p{N}][.,])${escape(lit)}(?![\\p{L}\\p{N}])(?![.,][\\p{N}])`, 'u');
  return token(literal).test(text) || (type === 'version' && token(`v${literal}`).test(text));
};

const WORD_CHAR = /[\p{L}\p{N}]/u;
const DIGIT_CHAR = /\p{N}/u;
const JOINER = /[.,]/;
const isWord = (c: string | undefined): boolean => c !== undefined && WORD_CHAR.test(c);
/** Position `i` of `text` is a token boundary on the side away from `step`: the character there is no letter or digit, and no
 *  `.` or `,` joining a digit beyond it. */
const openSide = (text: string, i: number, step: 1 | -1): boolean => !isWord(text[i])
  && !(text[i] !== undefined && JOINER.test(text[i]!) && text[i + step] !== undefined && DIGIT_CHAR.test(text[i + step]!));
/** `span` is a span of `text` that starts and ends on the page's own token boundaries, so a span never cuts a token on the
 *  page (`625 kB` is no span of `1625 kB`) and the whole-token reading of a literal inside it is the page's reading too. An
 *  edge that is itself no letter or digit needs no boundary beyond it. */
const spanOfPage = (text: string, span: string): boolean => {
  for (let i = text.indexOf(span); i !== -1; i = text.indexOf(span, i + 1)) {
    const j = i + span.length;
    if ((!isWord(span[0]) || openSide(text, i - 1, -1)) && (!isWord(span[span.length - 1]) || openSide(text, j, 1))) return true;
  }
  return false;
};

/** A value's texts the instruction check reads: a `text` value; a `version` value whole, since its pre-release and build parts
 *  are words (fix round 1, F2); a `url` value whole and its path, query and fragment decoded (it already passed
 *  `fetchUrlVerdict`, which decodes them too). Every other type's grammar admits no prose. */
const checkedTextsOf = (type: ResearchFieldType, value: string): string[] => {
  if (type === 'text' || type === 'version') return [value];
  if (type !== 'url') return [];
  try {
    const u = new URL(value);
    return [value, ...[u.pathname, u.search, u.hash].map((p) => decodeURIComponent(p.replace(/\+/g, ' ')))];
  } catch { return [value]; }
};

interface Shaped {
  readonly field: ResearchField;
  readonly entry: { readonly value: string; readonly sources: readonly { readonly url: string; readonly href: string; readonly span: string }[] } | null;
}

/** One field's entry, the reason it is malformed, or the list its check could not read. */
function entryOf(field: ResearchField, v: unknown, f: RecordFacts): Shaped | ResearchRecordMalformed | Unmeasured {
  if (!isObject(v)) return 'bad-field';
  if (Object.hasOwn(v, 'notFound')) return sameKeys(v, ['notFound']) && v.notFound === true ? { field, entry: null } : 'bad-field';
  if (!sameKeys(v, ['value', 'sources'])) return 'bad-field';
  const { value, sources } = v;
  if (typeof value !== 'string') return 'bad-value';
  if (field.type === 'text' && chars(value) > RESEARCH_BOUNDS.textChars) return 'text-cap';
  if (!Array.isArray(sources)) return 'bad-source';
  if (sources.length > RESEARCH_BOUNDS.sourcesPerField) return 'sources-cap';
  const out: { url: string; href: string; span: string }[] = [];
  for (const s of sources) {
    if (!isObject(s) || !sameKeys(s, ['url', 'span'])) return 'bad-source';
    const { url, span } = s;
    if (typeof url !== 'string' || url.length > RESEARCH_BOUNDS.urlChars || typeof span !== 'string') return 'bad-source';
    const href = hrefOf(url);
    if (href === null || foldSpace(span) === '') return 'bad-source';
    if (chars(span) > RESEARCH_BOUNDS.spanChars) return 'span-cap';
    out.push({ url, href, span });
  }
  const canonical = canonicalOf(field, value, f);
  if (canonical === null) return 'bad-value';
  if (typeof canonical !== 'string') return canonical;
  return { field, entry: { value: canonical, sources: out } };
}

/** The record's shape, the reason it is malformed, or the list a check could not read. */
function shapeOf(
  record: unknown, question: ResearchQuestion, f: RecordFacts,
): { readonly band: ResearchBand; readonly fields: Shaped[] } | ResearchRecordMalformed | Unmeasured {
  if (!isObject(record)) return 'not-an-object';
  if (Object.keys(record).some((k) => !RECORD_KEYS.has(k))) return 'unknown-key';
  const { fields, band } = record;
  if (typeof band !== 'string' || !BANDS.has(band)) return 'bad-band';
  if (!isObject(fields)) return 'bad-field';
  const declared = new Set(question.fields.map((x) => x.name));
  if (Object.keys(fields).some((k) => !declared.has(k))) return 'undeclared-field';
  const out: Shaped[] = [];
  for (const field of question.fields) {
    if (!Object.hasOwn(fields, field.name)) return 'missing-field';
    const shaped = entryOf(field, fields[field.name], f);
    if (typeof shaped === 'string' || 'unmeasured' in shaped) return shaped;
    out.push(shaped);
  }
  return { band: band as ResearchBand, fields: out };
}

/** The record's verdict: its shape and grammars, then each span against the served pages, each field's word, and the
 *  instruction check. */
export function researchRecordVerdict(
  record: unknown, question: ResearchQuestion, questionId: string, pages: readonly ServedPage[], f: RecordFacts,
): ResearchRecordVerdict {
  const shaped = shapeOf(record, question, f);
  if (typeof shaped === 'string') return { verdict: RECORD_MALFORMED, reason: shaped };
  if ('unmeasured' in shaped) return { verdict: RECORD_UNMEASURED, reason: shaped.unmeasured };
  const served = pages.filter((p) => p.questionId === questionId)
    .map((p) => ({ href: hrefOf(p.url), host: p.host.toLowerCase(), text: foldSpace(p.text) }));
  const withheld: string[] = [];
  const dropped: { id: string; reason: ResearchSourceDrop }[] = [];
  const fields: Record<string, CheckedField> = {};
  for (const { field, entry } of shaped.fields) {
    if (entry === null) { fields[field.name] = { notFound: true, word: null }; continue; }
    let value: string | null = entry.value;
    if (checkedTextsOf(field.type, entry.value).some((t) => f.instructs(t))) { value = null; withheld.push(`${field.name}.value`); }
    const holding: string[] = [];
    let found = false;
    const sources: CheckedSource[] = [];
    for (const [i, s] of entry.sources.entries()) {
      const id = `${field.name}.sources.${i}`;
      const span = foldSpace(s.span);
      const page = served.find((p) => p.href === s.href && spanOfPage(p.text, span));
      // An unfound source's host is the body's own text, and the Overlord reads it: its URL passes the fetch rule, scheme and
      // host included, and its host the instruction check, or the source is dropped with its reason (fix round 1, F3).
      let host: string;
      if (page === undefined) {
        const u = fetchUrlVerdict(s.url, f);
        if (u.verdict !== 'ok') { dropped.push({ id, reason: u.reason }); continue; }
        if (f.instructs(u.host)) { dropped.push({ id, reason: RESEARCH_SOURCE_HOST_INSTRUCTS }); continue; }
        host = u.host;
      } else {
        host = page.host;
      }
      const flagged = f.instructs(s.span);
      if (flagged) withheld.push(id);
      if (page !== undefined && !flagged) {
        found = true;
        if (LITERAL_TYPES.has(field.type) && holdsLiteral(span, entry.value, field.type)) holding.push(page.host);
      }
      sources.push({ id, host, span: flagged ? null : s.span, word: page === undefined ? 'unfound' : 'found' });
    }
    let word: ResearchFieldWord | null = null;
    if (value === null) {
      word = null;
    } else if (LITERAL_TYPES.has(field.type)) {
      const domains = new Set(holding.map(registrableDomainOf).filter((d) => d !== null));
      word = domains.size >= 2 ? 'corroborated' : holding.length > 0 ? 'verified' : null;
    } else if (found) {
      word = 'sourced';
    }
    fields[field.name] = { value, word, sources };
  }
  return { verdict: 'ok', fields, band: shaped.band, withheld, dropped };
}
