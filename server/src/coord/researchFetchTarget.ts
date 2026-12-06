// The research fetcher's address rule (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md,
// Task 6). Ring L1, context C5 (Coordination): pure, total, no I/O, no clock. Two halves:
//   - `fetchUrlVerdict` reads a URL alone, before anything resolves: the question's four checks over its whole length, the
//     secret mask, a credential-shaped query parameter, the scheme, the port, a user part, an address literal, a name that is
//     not well formed, a local name, the refused suffixes, the console's own names and the operator's blocklist;
//   - `fetchTargetVerdict` reads the URL and the addresses its name resolved to, at every hop: every address global unicast
//     (`decisionModel.ts#isGlobalUnicast`'s allowlist), none the server's own, and the server's own measured, failing closed.
//     Its first part, `fetchHostVerdict` (W2r PR 4), is what a fetch checks before it resolves anything: the console's sign-in,
//     then the URL half, then the server's own names; the fetcher (`researchFetcher.ts`) asks it before its one lookup a hop.
// Every fact arrives as an argument: the lists, the names, the mask and the server's own addresses. PR 4's fetcher asks this at
// every hop and connects only to an address it passed; it makes no decision of its own. The shadow ask door calls the URL half
// alone; the fetcher, built in PR 4 and composed by PR 5's fetch door, calls the other two (`single-definition/research-callers.test.ts`).
//
// FIRST REFUSAL, TOP TO BOTTOM. Each refusal answers one closed reason for the research log (PR 3); the body hears
// `fetch-refused` alone (C93), because a detailed refusal is an oracle.
import { domainToUnicode } from 'node:url';
import {
  RESEARCH_BOUNDS, RESEARCH_CREDENTIAL_PARAM_PREFIXES, RESEARCH_CREDENTIAL_PARAMS, RESEARCH_LOCAL_SUFFIXES,
  registeredSpelling, storageSpelling, stripMaskIgnorables, type FetchRefusalReason, type FetchUrlReason, type FleetName,
} from '../../../shared/research.js';
import { FETCH_REFUSED_SUFFIXES } from '../../../shared/suffixTraps.js';
import { EGRESS_MASK } from '../../../shared/redact.js';
import type { NameList } from '../../../shared/private-names.mjs';
import { addressClassOf, addressKeyOf, decisionEgressOf } from './decisionModel.js';
import { fleetNameHits } from './researchNames.js';

/** The private-name list as the caller read it: none ever uploaded, unreadable, or the list (`decisionEgressOf`'s three). */
export type ResearchNameListState =
  | { readonly state: 'none' } | { readonly state: 'unreadable' } | { readonly state: 'list'; readonly list: NameList };

/** What a URL is checked against, all measured by the caller. A list the caller could not read is `unmeasured`, which refuses
 *  every URL with its own word: an empty list means nothing to refuse, so a failed read never passes as one (fix round 1, C1). */
export interface FetchUrlFacts {
  /** The console's origin host and its relying-party name. */
  readonly consoleHosts: readonly string[] | 'unmeasured';
  /** The operator's blocklist in Settings: names refused with every name under them. */
  readonly blocklist: readonly string[] | 'unmeasured';
  readonly privateNames: ResearchNameListState;
  readonly fleetNames: readonly FleetName[] | 'unmeasured';
  /** The repositories the operator marked public (`fleetNameHits`). */
  readonly publicRepositories: readonly string[];
  /** Whether the egress mask (the secret masker and the egress shapes) changes a text. */
  readonly maskChanges: (text: string) => boolean;
  /** The texts of the `overlord-only` entries (empty until W4's entries exist): every URL passes the question's four checks
   *  (C93), this one included (fix round 1, A1). */
  readonly overlordOnly: readonly string[];
}

/** A URL's facts, and what the server measures of itself: every address it measures for itself and for each connected agent
 *  and its exposure's public addresses, and its exposure's names; or `unmeasured`, which refuses every fetch. */
export interface FetchTargetFacts extends FetchUrlFacts {
  readonly own: ResearchOwn | 'unmeasured';
  /** Whether the console's sign-in is armed, read at every fetch (C93): false refuses `sign-in-dark` first (W2r PR 4). */
  readonly signedIn: boolean;
}

/** The server's own addresses and names, measured (`researchOwnFacts.ts#researchOwnOf`). */
export interface ResearchOwn { readonly addresses: readonly string[]; readonly names: readonly string[] }

/** The host half's answer: the URL and its host, and the own facts it measured, or one closed reason. */
export type FetchHostVerdict =
  | { readonly verdict: 'ok'; readonly url: string; readonly host: string; readonly own: ResearchOwn }
  | { readonly verdict: 'fetch-refused'; readonly reason: FetchRefusalReason };

export type FetchUrlVerdict =
  | { readonly verdict: 'ok'; readonly url: string; readonly host: string }
  | { readonly verdict: 'fetch-refused'; readonly reason: FetchUrlReason };

export type FetchTargetVerdict =
  | { readonly verdict: 'ok'; readonly url: string; readonly host: string; readonly addresses: readonly string[] }
  | { readonly verdict: 'fetch-refused'; readonly reason: FetchRefusalReason };

const refuse = <R extends FetchRefusalReason>(reason: R): { readonly verdict: 'fetch-refused'; readonly reason: R } =>
  ({ verdict: 'fetch-refused', reason });

/** A name folded as a URL's host is: lower case, one trailing dot removed. */
const fold = (name: string): string => {
  const n = name.toLowerCase();
  return n.endsWith('.') ? n.slice(0, -1) : n;
};

/** `host` is `name` or a name under it. */
const isUnder = (host: string, name: string): boolean => name !== '' && (host === name || host.endsWith(`.${name}`));

/** A name a resolver could be asked for: letters, digits and hyphens in labels of 1 to 63, no label starting or ending with
 *  a hyphen, at most 253 characters. */
const wellFormedName = (host: string): boolean => host.length <= 253
  && host.split('.').every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l));

const CREDENTIAL_PARAMS: ReadonlySet<string> = new Set(RESEARCH_CREDENTIAL_PARAMS);
const credentialShaped = (key: string): boolean => {
  const k = key.toLowerCase();
  return CREDENTIAL_PARAMS.has(k) || RESEARCH_CREDENTIAL_PARAM_PREFIXES.some((p) => k.startsWith(p));
};

/** A text as the `overlord-only` check and the question read it: NFKC, case folded. */
const foldText = (s: string): string => s.normalize('NFKC').toLowerCase();

/** The URL parser's own first step: leading and trailing controls and spaces stripped, every tab and newline removed. */
const strippedOf = (raw: string): string => {
  let first = 0;
  let end = raw.length;
  while (first < end && raw.charCodeAt(first) <= 0x20) first += 1;
  while (end > first && raw.charCodeAt(end - 1) <= 0x20) end -= 1;
  return raw.slice(first, end).replace(/[\t\n\r]/g, '');
};

/** Decode the seed name check's raw spelling without form semantics. URL validity is decided separately. */
const decodePercentRuns = (text: string): string =>
  text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => new URLSearchParams(`v=${run}`).get('v')!);

/** The raw URL decoded, as the name checks read it (fix round 2, A1). URL validity still uses the strict parser and decoder. */
export const decodedRawOf = (raw: string): string => decodePercentRuns(strippedOf(raw));

/** The host as `raw` spells it (fix round 2, F1): the authority less its user part and port, percent-decoded, NFKC and every
 *  default-ignorable code point removed (a soft hyphen goes), and its case KEPT. The parser lower-cases the host, and the
 *  masker's key shapes are upper case, so this is the one spelling they can match. An http or https URL may spell its slashes
 *  any way the parser takes; any other scheme names a host only after `//`. A malformed escape throws, so the URL refuses
 *  `bad-url`. */
const spelledHostOf = (raw: string): string => {
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):([/\\]*)([^/?#\\]*)/.exec(strippedOf(raw));
  if (m === null) return '';
  const special = /^https?$/i.test(m[1]!);
  if (!special && m[2] !== '//') return '';
  const authority = m[3]!;
  const host = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '');
  return stripMaskIgnorables(decodeURIComponent(host).normalize('NFKC'));
};

/** The host in every spelling it parses to (fix rounds 1 and 2, F1 and A1): as parsed, percent-decoded (a scheme that is not
 *  http or https keeps its host's escapes), as Unicode (an international name the parser wrote in its ASCII form), each of
 *  those NFKC case folded, and the host as the URL spells it, its case kept. The mask, the `overlord-only` check, the
 *  private-name list and the fleet names read them all, and so do the question's seed hosts. A malformed escape throws. */
export const hostSpellingsOf = (raw: string, hostname: string): string[] => {
  const parsed = [hostname, decodeURIComponent(hostname), domainToUnicode(hostname)].filter((h) => h !== '');
  return [...parsed, ...parsed.map(foldText), spelledHostOf(raw)].filter((h) => h !== '');
};

const urlPartsOf = (raw: string) => {
  const url = new URL(raw);
  const hosts = hostSpellingsOf(raw, url.hostname);
  // Decode the original as well: the parser can discard a path segment before we inspect its contents.
  const decodedRaw = decodeURIComponent(strippedOf(raw));
  const decoded = [decodeURIComponent(url.pathname), decodeURIComponent(url.search), decodeURIComponent(url.hash)] as const;
  const formQuery = decodeURIComponent(url.search.replace(/\+/g, ' '));
  return { url, hosts, decodedRaw, decoded, formQuery };
};

const withMaskIgnorablesStripped = (text: string, maskChanges: FetchUrlFacts['maskChanges']): boolean => {
  const stripped = stripMaskIgnorables(text);
  return text !== stripped && maskChanges(stripped);
};

const urlPartsMaskChanges = ({ hosts, decodedRaw, decoded, formQuery }: ReturnType<typeof urlPartsOf>, maskChanges: FetchUrlFacts['maskChanges']): boolean => {
  const matches = (text: string): boolean => maskChanges(text) || withMaskIgnorablesStripped(text, maskChanges);
  return hosts.some(maskChanges) || decoded.some(matches) || matches(decodedRaw) || matches(formQuery);
};

const hasUserPart = (url: URL): boolean => url.username !== '' || url.password !== '';
const hasCredentialParam = (url: URL): boolean => [...url.searchParams.keys()].some(credentialShaped);
const isHttp = (url: URL): boolean => url.protocol === 'http:' || url.protocol === 'https:';

const STORAGE_DELIMITERS = /([\p{White_Space}"'`“”‘’()[\]{}<>,;|]+)/u;
const CONTROL_JOINED_RUN = /(?:[^\p{White_Space}]|\p{Cc})+/gu;
const SEED_WHITE_OR_CONTROL = /[﻿\p{White_Space}\p{Cc}]/u;
const OPAQUE_STORAGE_RUN = /[^\x21-\x7e]|%[0-9A-Fa-f]{2}/;
const hasOpaquePercent = (text: string): boolean => text.includes('%') && !/^\d+(?:\.\d+)?%$/.test(text);

/** Exact registered matches in the supplied spelling as UTF-16 offsets, in start order; null if inspection was bounded out. */
export type RegisteredStorageSpans = (text: string) => readonly (readonly [start: number, end: number])[] | null;

/** An opaque run cannot be kept in the original spelling, even if punctuation would split its printable pieces. */
const maskStorageRun = (raw: string, maskChanges: FetchUrlFacts['maskChanges']): string => {
  const text = raw.normalize('NFKC');
  if (OPAQUE_STORAGE_RUN.test(text)) return EGRESS_MASK;
  const tokens = text.split(STORAGE_DELIMITERS);
  let earlierColon = false;
  for (let i = 0; i < tokens.length; i += 2) {
    const token = tokens[i]!;
    const firstColon = token.indexOf(':');
    const lastAt = token.lastIndexOf('@');
    const opaque = hasOpaquePercent(token);
    // Punctuation can be inside userinfo. A marker on each side makes the whole run unsafe.
    if (earlierColon && (opaque || lastAt !== -1)) return EGRESS_MASK;
    earlierColon ||= opaque || firstColon !== -1;
    if (opaque || (firstColon !== -1 && firstColon < lastAt)) tokens[i] = EGRESS_MASK;
  }
  const masked = tokens.join('');
  if (text !== raw) {
    // Normalization can move boundaries. Never store normalized text or reuse its offsets here.
    return masked !== text || maskChanges(text) ? EGRESS_MASK : raw;
  }
  return masked;
};

/** The spellings the registered lookup reads a text in besides the text itself (W2r PR 4, F2): the normalized one, where every
 *  lane's exact row matches as it did, and the registered one, where `+`, `_` and `-` read as a space, as an operator slot's
 *  research row is spelled (`fingerprintRow`). Each folds a piece of the text the same way for the projection. */
const LOOKUP_SPELLINGS: readonly ((text: string, trimEdges?: boolean) => string)[] = [storageSpelling, registeredSpelling];

/** Locate matches in original token boundaries. A match crossing a boundary, or one we cannot map, masks the field. */
const maskRegisteredTokens = (raw: string, registered: RegisteredStorageSpans): string => {
  const direct = registered(raw);
  if (direct === null) return EGRESS_MASK;
  const read = new Set([raw]);
  const hits: { spell: (typeof LOOKUP_SPELLINGS)[number]; normalized: string; folded: NonNullable<ReturnType<RegisteredStorageSpans>> }[] = [];
  for (const spell of LOOKUP_SPELLINGS) {
    const normalized = spell(raw);
    if (read.has(normalized)) continue;
    read.add(normalized);
    const folded = registered(normalized);
    if (folded === null) return EGRESS_MASK;
    if (folded.length !== 0) hits.push({ spell, normalized, folded });
  }
  if (direct.length === 0 && hits.length === 0) return raw;
  const parts = raw.split(STORAGE_DELIMITERS);
  const marked = new Set<number>();
  const mark = (pieces: readonly string[], spans: NonNullable<ReturnType<RegisteredStorageSpans>>, leftTrim = 0): boolean => {
    let i = 0;
    let offset = -leftTrim;
    for (const [from, to] of spans) {
      while (i < pieces.length && offset + pieces[i]!.length <= from) offset += pieces[i++]!.length;
      if (i === pieces.length || i % 2 !== 0 || to > offset + pieces[i]!.length) return false;
      marked.add(i);
    }
    return true;
  };
  if (!mark(parts, direct)) return EGRESS_MASK;
  for (const { spell, normalized, folded } of hits) {
    const spellings = parts.map((part) => spell(part, false));
    const joined = spellings.join('');
    if (joined.trim() !== normalized || folded.some(([a, b]) => STORAGE_DELIMITERS.test(normalized.slice(a, b)))
      || !mark(spellings, folded, joined.length - joined.trimStart().length)) return EGRESS_MASK;
  }
  return parts.map((part, i) => marked.has(i) ? EGRESS_MASK : part).join('');
};

/** Mask a stored text's unsafe tokens without depending on a URL's scheme, host, or parser. */
export function maskStorageTokens(raw: string, maskChanges: FetchUrlFacts['maskChanges'], registered?: RegisteredStorageSpans): string {
  const normalized = storageSpelling(raw);
  const normalizedHit = normalized !== raw && maskChanges(normalized);
  // Controls are part of the run, not separators that could split a stored secret into readable pieces.
  const masked = raw.replace(CONTROL_JOINED_RUN, (run) => maskStorageRun(run, maskChanges));
  // A shared-mask match across runs (for example a header) has no reliable whole-token span in the original.
  if (normalizedHit && maskChanges(storageSpelling(masked))) return EGRESS_MASK;
  if (registered === undefined || masked === EGRESS_MASK) return masked;
  const exact = maskRegisteredTokens(raw, registered);
  if (exact === raw || exact === masked) return masked;
  return masked === raw ? exact : EGRESS_MASK;
}

/** Seeds also reject literal whitespace and controls, unparseable spellings, and URL-specific credential forms. */
export function seedNeedsMask(raw: string, maskChanges: FetchUrlFacts['maskChanges']): boolean {
  if (SEED_WHITE_OR_CONTROL.test(raw)) return true;
  let parts: ReturnType<typeof urlPartsOf>;
  try { parts = urlPartsOf(raw); } catch { return true; }
  // A non-HTTP parser can put apparent userinfo in the path instead of username/password.
  return hasUserPart(parts.url) || (!isHttp(parts.url) && parts.decoded[0].includes('@'))
    || hasCredentialParam(parts.url) || urlPartsMaskChanges(parts, maskChanges);
}

/** The URL half: a URL alone, before anything resolves. */
export function fetchUrlVerdict(raw: string, f: FetchUrlFacts): FetchUrlVerdict {
  if (typeof raw !== 'string' || raw.length > RESEARCH_BOUNDS.urlChars) return refuse('bad-url');
  let parts: ReturnType<typeof urlPartsOf>;
  try { parts = urlPartsOf(raw); } catch { return refuse('bad-url'); }
  const { url, hosts, decodedRaw, decoded } = parts;
  if (f.maskChanges(raw) || urlPartsMaskChanges(parts, f.maskChanges)) return refuse('secret');
  if (!isHttp(url)) return refuse('scheme');
  if (url.port !== '' && url.port !== '80' && url.port !== '443') return refuse('port');
  if (hasUserPart(url)) return refuse('user-part');
  const host = fold(url.hostname);
  if (host.startsWith('[') || addressClassOf(host) !== 'unparsed') return refuse('address-literal');
  if (!wellFormedName(host)) return refuse('bad-host');
  if (!host.includes('.') || RESEARCH_LOCAL_SUFFIXES.some((s) => isUnder(host, s))) return refuse('local-name');
  if (FETCH_REFUSED_SUFFIXES.some((s) => isUnder(host, s))) return refuse('refused-suffix');
  if (f.consoleHosts === 'unmeasured') return refuse('console-hosts-unmeasured');
  if (f.consoleHosts.some((n) => isUnder(host, fold(n)))) return refuse('console-host');
  if (f.blocklist === 'unmeasured') return refuse('blocklist-unmeasured');
  if (f.blocklist.some((n) => isUnder(host, fold(n)))) return refuse('blocklist');
  // The name checks read every spelling of the host, the decoded parts, the raw URL and the raw URL decoded (fix round 2, A1).
  const texts = [host, ...hosts, ...decoded, raw, decodedRaw];
  const entries = f.overlordOnly.map(foldText).filter((e) => e !== '');
  const quoted = [...texts, ...[url.search, url.hash].map((p) => decodeURIComponent(p.replace(/\+/g, ' ')))].map(foldText);
  if (quoted.some((t) => entries.some((e) => t.includes(e)))) return refuse('overlord-only');
  const egress = decisionEgressOf(texts, f.privateNames);
  if (egress === 'hit') return refuse('private-name');
  if (egress === 'unreadable') return refuse('private-names-unreadable');
  if (f.fleetNames === 'unmeasured') return refuse('fleet-names-unmeasured');
  const fleetNames = f.fleetNames;
  if (texts.some((t) => fleetNameHits(t, fleetNames, f.publicRepositories).length > 0)) return refuse('fleet-name');
  if (hasCredentialParam(url)) return refuse('credential-param');
  return { verdict: 'ok', url: url.href, host };
}

/** The host half (W2r PR 4): everything a fetch checks before its name is resolved, so a refusal here asks no resolver. The
 *  console's sign-in first, read at every fetch (C93): a fetch while it is dark refuses before its URL is read. Then the URL
 *  half, then the server's own names and whether its own addresses are measured. */
export function fetchHostVerdict(raw: string, f: FetchTargetFacts): FetchHostVerdict {
  if (!f.signedIn) return refuse('sign-in-dark');
  const u = fetchUrlVerdict(raw, f);
  if (u.verdict !== 'ok') return u;
  if (f.own === 'unmeasured') return refuse('own-unmeasured');
  // An own address no key can be made of is an own address unmeasured, never one dropped from the set (fix round 1, A2).
  if (f.own.addresses.some((a) => addressKeyOf(a) === null)) return refuse('own-unmeasured');
  if (f.own.names.some((n) => isUnder(u.host, fold(n)))) return refuse('own-name');
  return { ...u, own: f.own };
}

/** The address half: the URL and every address its name resolved to, at every hop. */
export function fetchTargetVerdict(raw: string, addresses: readonly string[], f: FetchTargetFacts): FetchTargetVerdict {
  const h = fetchHostVerdict(raw, f);
  if (h.verdict !== 'ok') return h;
  if (addresses.length === 0) return refuse('no-address');
  const classes = addresses.map((a) => addressClassOf(a));
  if (classes.some((c) => c === 'unparsed')) return refuse('unparsed-address');
  if (!classes.every((c) => c === 'global')) return refuse('not-global');
  const own = new Set(h.own.addresses.map((a) => addressKeyOf(a)).filter((k): k is string => k !== null));
  if (addresses.some((a) => own.has(addressKeyOf(a)!))) return refuse('own-address');
  return { verdict: 'ok', url: h.url, host: h.host, addresses: [...addresses] };
}
