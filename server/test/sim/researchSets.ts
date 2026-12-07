// The research lane's mutant sets (Overlord W2r PR 2, the guards; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md,
// Tasks 1 to 8). Each set runs the cases of `../researchCases.ts` over a mutated copy of its module. Registered in
// mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADDRESS_CLASS_CASES, FETCH_TARGET_CASES, FETCH_URL_CASES, NAME_CASES, QUESTION_CASES, RECORD_CASES, REGISTRABLE_CASES, ROLE_CASES,
  HISTORY_REQUEST_CASES, MASK_ROW_CASES, REGISTERED_SPELLING_CASES, ROLE_OF_CASES, SANDBOX_LIST_CASES, STORAGE_CASES,
  STORAGE_SPELLING_CASES, SUFFIX_CASES, HOP_CASES, FETCHER_CASES, type FetcherModule, type HopModule,
  FACTS_CASES, OWN_CASES, BOX_NAMES_CASES, type FactsModule, type OwnModule, type BoxNamesModule, type MaskRowModule, type RegisteredSpellingModule,
  type AddressModule, type FetchModule, type HistoryRequestModule, type NamesModule, type QuestionModule, type RecordModule, type RegistrableModule,
  type RoleModule, type RoleOfModule, type SandboxListModule, type StorageModule, type StorageSpellingModule, type SuffixTrapsModule,
} from '../researchCases.js';
import {
  MOVE_CASES, RETENTION_CASES, SHADOW_ASK_CASES, THROTTLE_CASES,
  type MoveModule, type RetentionModule, type ShadowAskModule, type ThrottleModule,
} from '../researchLaneCases.js';
import { CHILD_CASES, type ChildModule } from '../researchChildCases.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** A set over one module, named from the repository root, judged by one list of cases. */
function setOver<M>(file: string, cases: readonly { name: string; run: (m: M) => void }[],
  mutants: MutantSet<M>['mutants']): MutantSet<M> {
  return {
    modulePath: path.join(ROOT, file), mutants,
    suite: (m: M): Record<string, SuiteCase> => Object.fromEntries(cases.map((c) => [c.name, () => c.run(m)])),
  };
}

// ── Task 1: the classifier's classes (RA-ADDR) ───────────────────────────────────────────────────────────────────────────

const address = (mutants: MutantSet<AddressModule>['mutants']): MutantSet<AddressModule> =>
  setOver('server/src/coord/decisionModel.ts', ADDRESS_CLASS_CASES, mutants);

export const ADDRESS_CLASS_SET = address([
  // The plan's rows: each embedded form dropped, the shared range dropped, link-local v4 dropped, the allowlist turned over.
  { id: 'RA-ADDR-1 no mapped form', old: '  if (zeros(5) && g[5] === 0xffff) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-2 no compatible form', old: '  if (zeros(6)) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-3a no NAT64 well-known prefix', old: 'g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return \'embedded-v4\';', new: 'false) return \'embedded-v4\';' },
  { id: 'RA-ADDR-3b no NAT64 local prefix', old: '  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-4 no 6to4', old: '  if (g[0] === 0x2002) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-5 no Teredo', old: '  if (g[0] === 0x2001 && g[1] === 0) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-6 no shared range', old: '  if (a === 100 && b >= 64 && b <= 127) return \'shared\';\n', new: '' },
  { id: 'RA-ADDR-7 no link-local v4', old: '  if (a === 169 && b === 254) return \'link-local\';\n', new: '' },
  { id: 'RA-ADDR-8 an unparsed address reads global', old: "return v6 === null ? 'unparsed' : v6ClassOf(v6);", new: "return v6 === null ? 'global' : v6ClassOf(v6);" },
  // Each other range, and each edge.
  { id: 'RA-ADDR-9 no this-network', old: "  if (a === 0) return 'unspecified';\n", new: '' },
  { id: 'RA-ADDR-10 no v4 loopback', old: "  if (a === 127) return 'loopback';\n", new: '' },
  { id: 'RA-ADDR-11 no v4 private', old: "  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';\n", new: '' },
  { id: 'RA-ADDR-12 172.16/12 too wide', old: '(a === 172 && b >= 16 && b <= 31)', new: '(a === 172 && b >= 16 && b <= 32)' },
  { id: 'RA-ADDR-13 the shared range too narrow', old: 'b >= 64 && b <= 127) return \'shared\'', new: 'b >= 64 && b <= 126) return \'shared\'' },
  { id: 'RA-ADDR-14 no v4 multicast', old: "  if (a >= 224 && a <= 239) return 'multicast';\n", new: '' },
  { id: 'RA-ADDR-15 no 240/4', old: "  if (a >= 240) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-16 no 192.0.0/24 or the first documentation net', old: "  if (a === 192 && b === 0 && (c === 0 || c === 2)) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-17 no 6to4 relay net', old: "  if (a === 192 && b === 88 && c === 99) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-18 no benchmarking', old: "  if (a === 198 && (b === 18 || b === 19)) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-19 no second documentation net', old: "  if (a === 198 && b === 51 && c === 100) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-20 no third documentation net', old: "  if (a === 203 && b === 0 && c === 113) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-21 no v6 unspecified', old: "  if (zeros(8)) return 'unspecified';\n", new: '' },
  { id: 'RA-ADDR-22 no v6 loopback', old: "  if (zeros(7) && g[7] === 1) return 'loopback';\n", new: '' },
  { id: 'RA-ADDR-23 no v6 multicast', old: "  if ((g[0]! & 0xff00) === 0xff00) return 'multicast';\n", new: '' },
  { id: 'RA-ADDR-24 no unique local', old: "  if ((g[0]! & 0xfe00) === 0xfc00) return 'unique-local';\n", new: '' },
  { id: 'RA-ADDR-25 no v6 link-local', old: "  if ((g[0]! & 0xffc0) === 0xfe80) return 'link-local';\n", new: '' },
  { id: 'RA-ADDR-26 global outside 2000::/3', old: "  if ((g[0]! & 0xe000) !== 0x2000) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-27 no 2001::/23', old: "  if (g[0] === 0x2001 && g[1]! < 0x200) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-28 no v6 documentation', old: "  if (g[0] === 0x2001 && g[1] === 0xdb8) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-29 no second v6 documentation', old: "  if (g[0] === 0x3fff && g[1]! < 0x1000) return 'reserved';\n", new: '' },
]);

export const GLOBAL_UNICAST_SET = address([
  { id: 'RA-ADDR-30 a denylist of unparsed only', old: "return addressClassOf(address) === 'global';", new: "return addressClassOf(address) !== 'unparsed';" },
]);

export const ADDRESS_KEY_SET = address([
  { id: 'RA-ADDR-31 the text, not the address', old: "  return v6 === null ? null : v6.map((x) => x.toString(16)).join(':');", new: '  return v6 === null ? null : address.toLowerCase();' },
  { id: 'RA-ADDR-32 a name keyed', old: "  return v6 === null ? null : v6.map((x) => x.toString(16)).join(':');", new: "  return v6 === null ? address : v6.map((x) => x.toString(16)).join(':');" },
  // Fix round 1, F4: the IPv4-mapped form folds to its IPv4 address, and nothing else does.
  { id: 'RA-ADDR-33 the mapped form not folded', old: '  if (v6 !== null && v6.slice(0, 5).every((x) => x === 0) && v6[5] === 0xffff) return', new: '  if (false) return' },
  { id: 'RA-ADDR-34 the fold too wide', old: 'v6.slice(0, 5).every((x) => x === 0) && v6[5] === 0xffff) return [', new: 'v6.slice(0, 4).every((x) => x === 0) && v6[5] === 0xffff) return [' },
]);

// ── Task 2: the fetcher's refused subset (RA-SUF) ────────────────────────────────────────────────────────────────────────

export const SUFFIX_SET = setOver<SuffixTrapsModule>('shared/suffixTraps.ts', SUFFIX_CASES, [
  { id: 'RA-SUF-1 github.io refused', old: "'ngrok.app', 'trycloudflare.com',\n];", new: "'ngrok.app', 'trycloudflare.com', 'github.io',\n];" },
  { id: 'RA-SUF-2 duckdns.org not refused', old: "'ts.net', 'tailscale.net', 'duckdns.org', 'nip.io', 'sslip.io', 'ngrok.io',", new: "'ts.net', 'tailscale.net', 'nip.io', 'sslip.io', 'ngrok.io'," },
]);

// ── Task 3: the registrable domain (RA-PSL) ──────────────────────────────────────────────────────────────────────────────

export const REGISTRABLE_SET = setOver<RegistrableModule>('server/src/coord/registrableDomain.ts', REGISTRABLE_CASES, [
  // The plan's rows: ignore exceptions, ignore wildcards, read the private section's github.io as a suffix.
  { id: 'RA-PSL-1 no exceptions', old: '    if (RULES.has(`!${name}`)) { suffix = n - 1; break; }\n', new: '' },
  { id: 'RA-PSL-2 no wildcards', old: "    else if (n >= 2 && RULES.has(`*.${labels.slice(i + 1).join('.')}`)) suffix = n;\n", new: '' },
  { id: 'RA-PSL-3 the private section\'s github.io', old: 'new Set(RESEARCH_PUBLIC_SUFFIXES)', new: "new Set([...RESEARCH_PUBLIC_SUFFIXES, 'github.io'])" },
  { id: 'RA-PSL-4 no default rule', old: '  let suffix = 1;', new: '  let suffix = 0;' },
  { id: 'RA-PSL-5 a bare suffix is its own domain', old: '  if (suffix >= labels.length) return null;', new: '  if (suffix > labels.length) return null;' },
  { id: 'RA-PSL-6 case kept', old: '  let h = host.toLowerCase();', new: '  let h = host;' },
  { id: 'RA-PSL-7 trailing dot kept', old: "  if (h.endsWith('.')) h = h.slice(0, -1);\n", new: '' },
  { id: 'RA-PSL-8 an address literal read as a name', old: " || addressClassOf(h) !== 'unparsed'", new: '' },
  { id: 'RA-PSL-9 an empty label read', old: " || labels.some((l) => l === '')", new: '' },
]);

// ── Task 5: fleetNameHits (RA-NAME) ──────────────────────────────────────────────────────────────────────────────────────

export const NAME_SET = setOver<NamesModule>('server/src/coord/researchNames.ts', NAME_CASES, [
  // The plan's rows: drop the whole-name match, match substrings, skip the short rule, skip the common rule, ignore the
  // public set, stop folding case.
  { id: 'RA-NAME-1 one-word names only', old: '    if (needle.length === 0) return;', new: '    if (needle.length !== 1) return;' },
  { id: 'RA-NAME-2 substrings', old: '    if (occursIn(needle, hay)) hits.push', new: "    if (text.normalize('NFKC').toLowerCase().includes(folded)) hits.push" },
  { id: 'RA-NAME-3 no short rule', old: '[...needle[0]!].length < RESEARCH_NAME_MIN_CHARS || ', new: '' },
  { id: 'RA-NAME-4 no common rule', old: ' || COMMON.has(needle[0]!)', new: '' },
  { id: 'RA-NAME-5 no public set', old: '    if (open.has(folded)) return;\n', new: '' },
  { id: 'RA-NAME-6 case kept', old: "  return text.normalize('NFKC').toLowerCase().split(", new: "  return text.normalize('NFKC').split(" },
  { id: 'RA-NAME-7 split on spaces alone', old: '.split(/[^\\p{L}\\p{N}]+/u)', new: '.split(/\\s+/u)' },
  { id: 'RA-NAME-8 ASCII letters alone', old: '.split(/[^\\p{L}\\p{N}]+/u)', new: '.split(/[^a-zA-Z0-9]+/u)' },
  { id: 'RA-NAME-9 the public set\'s owner kept', old: "publicRepositories.map((r) => r.slice(r.lastIndexOf('/') + 1).normalize", new: 'publicRepositories.map((r) => r.normalize' },
]);

// ── Task 6: the address rule (RA-FT) ─────────────────────────────────────────────────────────────────────────────────────

const FT = 'server/src/coord/researchFetchTarget.ts';
const drop = (line: string): { old: string; new: string } => ({ old: `${line}\n`, new: '' });
const STORAGE_SET = setOver<StorageModule>(FT, STORAGE_CASES, [
  { id: 'RA-STOR-1 a normalized match across runs is ignored', ...drop('  if (normalizedHit && maskChanges(storageSpelling(masked))) return EGRESS_MASK;') },
  { id: 'RA-STOR-2 a registered match crossing tokens is left readable', old: 'if (!mark(parts, direct)) return EGRESS_MASK;', new: 'if (!mark(parts, direct)) return raw;' },
  { id: 'RA-STOR-3 an uninspected field is left readable', old: '  if (direct === null) return EGRESS_MASK;', new: '  if (direct === null) return raw;' },
  { id: 'RA-STOR-3b an uninspected normalized spelling is left readable', old: '    if (folded === null) return EGRESS_MASK;', new: '    if (folded === null) return raw;' },
  { id: 'RA-STOR-4 opaque runs including controls are kept', ...drop('  if (OPAQUE_STORAGE_RUN.test(text)) return EGRESS_MASK;') },
  { id: 'RA-STOR-7 normalized registered matches are skipped', old: '    const folded = registered(normalized);', new: '    const folded: readonly (readonly [number, number])[] = [];' },
  { id: 'RA-STOR-12 the normalized lookup dropped (an exact row is found in the registered spelling only)',
    old: '= [storageSpelling, registeredSpelling];', new: '= [registeredSpelling];' },
  { id: 'RS-F2-4 joiners folded on the saved side only', old: '= [storageSpelling, registeredSpelling];', new: '= [storageSpelling];' },
  { id: 'RA-STOR-8 only the registered rewrite is kept when both masks change text', old: 'return masked === raw ? exact : EGRESS_MASK;', new: 'return exact;' },
  { id: 'RA-STOR-9 a malformed percent does not carry opacity across punctuation', old: 'earlierColon ||= opaque || firstColon !== -1;', new: 'earlierColon ||= firstColon !== -1;' },
  { id: 'RA-STOR-10 a folded span with delimiters can be masked as a single token',
    old: 'joined.trim() !== normalized || folded.some(([a, b]) => STORAGE_DELIMITERS.test(normalized.slice(a, b)))',
    new: 'joined.trim() !== normalized' },
  { id: 'RA-STOR-11 an offset from the trimmed spelling is used in the untrimmed pieces',
    old: 'mark(spellings, folded, joined.length - joined.trimStart().length)', new: 'mark(spellings, folded)' },
  { id: 'RA-STOR-5 a seed with literal whitespace is kept', ...drop('  if (SEED_WHITE_OR_CONTROL.test(raw)) return true;') },
  { id: 'RA-STOR-6 the opaque path is not checked', old: " || (!isHttp(parts.url) && parts.decoded[0].includes('@'))", new: '' },
]);

const SPELLING_STEPS = String.raw`stripMaskIgnorables(text.normalize('NFKC')).replace(/\p{White_Space}+/gu, ' ')`;
const STORAGE_SPELLING_SET = setOver<StorageSpellingModule>('shared/research.ts', STORAGE_SPELLING_CASES, [
  { id: 'RA-SPELL-1 normalize, collapse, strip', old: SPELLING_STEPS,
    new: String.raw`stripMaskIgnorables(text.normalize('NFKC').replace(/\p{White_Space}+/gu, ' '))` },
  { id: 'RA-SPELL-2 strip, normalize, collapse', old: SPELLING_STEPS,
    new: String.raw`stripMaskIgnorables(text).normalize('NFKC').replace(/\p{White_Space}+/gu, ' ')` },
  { id: 'RA-SPELL-3 strip, collapse, normalize', old: SPELLING_STEPS,
    new: String.raw`stripMaskIgnorables(text).replace(/\p{White_Space}+/gu, ' ').normalize('NFKC')` },
  { id: 'RA-SPELL-4 collapse, normalize, strip', old: SPELLING_STEPS,
    new: String.raw`stripMaskIgnorables(text.replace(/\p{White_Space}+/gu, ' ').normalize('NFKC'))` },
  { id: 'RA-SPELL-5 collapse, strip, normalize', old: SPELLING_STEPS,
    new: String.raw`stripMaskIgnorables(text.replace(/\p{White_Space}+/gu, ' ')).normalize('NFKC')` },
  { id: 'RA-SPELL-6 lookup edges not trimmed', old: `${SPELLING_STEPS};\n  return trimEdges ? folded.trim() : folded;`,
    new: `${SPELLING_STEPS};\n  return folded;` },
]);

export const FETCH_URL_SET = setOver<FetchModule>(FT, FETCH_URL_CASES, [
  // One per reason row dropped (the plan's rows), then the edges of each.
  { id: 'RA-FT-1 no length cap', old: " || raw.length > RESEARCH_BOUNDS.urlChars) return refuse('bad-url');", new: ") return refuse('bad-url');" },
  { id: 'RA-FT-2 no secret mask', ...drop("  if (f.maskChanges(raw) || urlPartsMaskChanges(parts, f.maskChanges)) return refuse('secret');") },
  { id: 'RA-FT-3 the mask over the raw URL alone', old: 'f.maskChanges(raw) || urlPartsMaskChanges(parts, f.maskChanges)', new: 'f.maskChanges(raw)' },
  { id: 'RA-FT-4 no scheme rule', ...drop("  if (!isHttp(url)) return refuse('scheme');") },
  { id: 'RA-FT-5 no port rule', ...drop("  if (url.port !== '' && url.port !== '80' && url.port !== '443') return refuse('port');") },
  { id: 'RA-FT-6 no user part rule', ...drop("  if (hasUserPart(url)) return refuse('user-part');") },
  { id: 'RA-FT-7 no address literal rule', ...drop("  if (host.startsWith('[') || addressClassOf(host) !== 'unparsed') return refuse('address-literal');") },
  { id: 'RA-FT-8 a bracketed literal read as a name', old: "  if (host.startsWith('[') || addressClassOf(host)", new: '  if (addressClassOf(host)' },
  { id: 'RA-FT-9 no well-formed name rule', ...drop("  if (!wellFormedName(host)) return refuse('bad-host');") },
  { id: 'RA-FT-10 no local suffixes', old: " || RESEARCH_LOCAL_SUFFIXES.some((s) => isUnder(host, s))) return refuse('local-name');", new: ") return refuse('local-name');" },
  { id: 'RA-FT-11 a single label passes', old: "  if (!host.includes('.') || RESEARCH_LOCAL_SUFFIXES", new: '  if (RESEARCH_LOCAL_SUFFIXES' },
  { id: 'RA-FT-12 no refused suffixes', ...drop("  if (FETCH_REFUSED_SUFFIXES.some((s) => isUnder(host, s))) return refuse('refused-suffix');") },
  { id: 'RA-FT-13 no console names', ...drop("  if (f.consoleHosts.some((n) => isUnder(host, fold(n)))) return refuse('console-host');") },
  { id: 'RA-FT-14 no blocklist', ...drop("  if (f.blocklist.some((n) => isUnder(host, fold(n)))) return refuse('blocklist');") },
  { id: 'RA-FT-15 no private names', ...drop("  if (egress === 'hit') return refuse('private-name');") },
  { id: 'RA-FT-16 an unreadable list passes', ...drop("  if (egress === 'unreadable') return refuse('private-names-unreadable');") },
  { id: 'RA-FT-17 the names checks skip the decoded parts', old: '...hosts, ...decoded, raw, decodedRaw];', new: '...hosts, raw];' },
  { id: 'RA-FT-18 no fleet names', ...drop("  if (texts.some((t) => fleetNameHits(t, fleetNames, f.publicRepositories).length > 0)) return refuse('fleet-name');") },
  { id: 'RA-FT-19 no credential parameters', ...drop("  if (hasCredentialParam(url)) return refuse('credential-param');") },
  { id: 'RA-FT-20 credential names case-sensitive', old: '  const k = key.toLowerCase();', new: '  const k = key;' },
  { id: 'RA-FT-21 no signed-link prefixes', old: ' || RESEARCH_CREDENTIAL_PARAM_PREFIXES.some((p) => k.startsWith(p))', new: '' },
  { id: 'RA-FT-22 a suffix matched without its dot', old: '(host === name || host.endsWith(`.${name}`))', new: '(host === name || host.endsWith(name))' },
  // Fix round 1 (review 4893, call 3286): F1, the mask over the host in every spelling; A1, the overlord-only check; C1, a list
  // the caller could not read never passes.
  { id: 'RA-FT-32 the mask skips the host', old: 'hosts.some(maskChanges) || decoded.some(matches)', new: 'decoded.some(matches)' },
  { id: 'RA-FT-33 the host not percent-decoded', old: 'const parsed = [hostname, decodeURIComponent(hostname), ', new: 'const parsed = [hostname, ' },
  { id: 'RA-FT-34 the host\'s spellings not case folded', old: 'return [...parsed, ...parsed.map(foldText), spelledHostOf(raw)]', new: 'return [...parsed, spelledHostOf(raw)]' },
  // Fix round 2, F1: the host as the URL spells it, its case kept, decoded, NFKC and without default-ignorable code points.
  { id: 'RA-FT-43 the host as the URL spells it not masked', old: ', ...parsed.map(foldText), spelledHostOf(raw)]', new: ', ...parsed.map(foldText)]' },
  { id: 'RA-FT-44 the spelled host lower-cased', old: "stripMaskIgnorables(decodeURIComponent(host).normalize('NFKC'));", new: "stripMaskIgnorables(decodeURIComponent(host).normalize('NFKC')).toLowerCase();" },
  { id: 'RA-FT-45 default-ignorable code points kept', old: "stripMaskIgnorables(decodeURIComponent(host).normalize('NFKC'))", new: "decodeURIComponent(host).normalize('NFKC')" },
  { id: 'RA-FT-46 the spelled host not NFKC', old: "decodeURIComponent(host).normalize('NFKC')", new: 'decodeURIComponent(host)' },
  { id: 'RA-FT-47 the spelled host not percent-decoded', old: "stripMaskIgnorables(decodeURIComponent(host).normalize('NFKC'))", new: "stripMaskIgnorables(host.normalize('NFKC'))" },
  // Fix round 2, A1 and A2: the name checks read the host as Unicode, the raw URL decoded, and the raw URL itself.
  { id: 'RA-FT-48 the host not read as Unicode', old: ', domainToUnicode(hostname)]', new: ']' },
  { id: 'RA-FT-49 the name checks skip the host\'s spellings', old: 'const texts = [host, ...hosts, ', new: 'const texts = [host, ' },
  { id: 'RA-FT-50 the raw URL decoded not read', old: '...decoded, raw, decodedRaw];', new: '...decoded, raw];' },
  { id: 'RA-FT-51 the raw URL dropped from the name checks', old: '...decoded, raw, decodedRaw];', new: '...decoded, decodedRaw];' },
  { id: 'RA-FT-35 no overlord-only check', ...drop("  if (quoted.some((t) => entries.some((e) => t.includes(e)))) return refuse('overlord-only');") },
  { id: 'RA-FT-36 overlord-only entries not folded', old: 'const entries = f.overlordOnly.map(foldText)', new: 'const entries = f.overlordOnly.map((e) => e)' },
  { id: 'RA-FT-37 a plus in the query not read as a space for overlord-only', old: ", ...[url.search, url.hash].map((p) => decodeURIComponent(p.replace(/\\+/g, ' ')))]", new: ']' },
  { id: 'RA-FT-38 an empty overlord-only entry kept', old: ".map(foldText).filter((e) => e !== '');", new: '.map(foldText);' },
  { id: 'RA-FT-39 unmeasured console names pass', old: "  if (f.consoleHosts === 'unmeasured') return refuse('console-hosts-unmeasured');", new: "  if (f.consoleHosts === 'unmeasured') return { verdict: 'ok', url: url.href, host };" },
  { id: 'RA-FT-40 an unmeasured blocklist passes', old: "  if (f.blocklist === 'unmeasured') return refuse('blocklist-unmeasured');", new: "  if (f.blocklist === 'unmeasured') return { verdict: 'ok', url: url.href, host };" },
  { id: 'RA-FT-41 unmeasured fleet names pass', old: "  if (f.fleetNames === 'unmeasured') return refuse('fleet-names-unmeasured');", new: "  if (f.fleetNames === 'unmeasured') return { verdict: 'ok', url: url.href, host };" },
]);

export const FETCH_TARGET_SET = setOver<FetchModule>(FT, FETCH_TARGET_CASES, [
  { id: 'RA-FT-23 own addresses unmeasured read as none', old: "  if (f.own === 'unmeasured') return refuse('own-unmeasured');", new: "  if (f.own === 'unmeasured') return { verdict: 'ok', url: u.url, host: u.host, own: { addresses: [], names: [] } };" },
  // W2r PR 4: the console's sign-in, read first at every fetch.
  { id: 'RA-FETCH-1 sign-in dark checked after the URL',
    old: "  if (!f.signedIn) return refuse('sign-in-dark');\n  const u = fetchUrlVerdict(raw, f);\n  if (u.verdict !== 'ok') return u;\n",
    new: "  const u = fetchUrlVerdict(raw, f);\n  if (u.verdict !== 'ok') return u;\n  if (!f.signedIn) return refuse('sign-in-dark');\n" },
  { id: 'RA-FETCH-1b sign-in dark passes', ...drop("  if (!f.signedIn) return refuse('sign-in-dark');") },
  { id: 'RA-FETCH-1c the host half\'s refusal skipped', old: "  if (h.verdict !== 'ok') return h;", new: "  if (h.verdict !== 'ok' && raw === '') return h;" },
  { id: 'RA-FT-24 no own names', ...drop("  if (f.own.names.some((n) => isUnder(u.host, fold(n)))) return refuse('own-name');") },
  { id: 'RA-FT-25 no address passes', ...drop("  if (addresses.length === 0) return refuse('no-address');") },
  { id: 'RA-FT-26 an unparsed address left to the class rule', ...drop("  if (classes.some((c) => c === 'unparsed')) return refuse('unparsed-address');") },
  { id: 'RA-FT-27 some for every', old: "  if (!classes.every((c) => c === 'global'))", new: "  if (!classes.some((c) => c === 'global'))" },
  { id: 'RA-FT-28 no global rule', ...drop("  if (!classes.every((c) => c === 'global')) return refuse('not-global');") },
  { id: 'RA-FT-29 no own addresses', ...drop("  if (addresses.some((a) => own.has(addressKeyOf(a)!))) return refuse('own-address');") },
  { id: 'RA-FT-30 own addresses by spelling', old: '  if (addresses.some((a) => own.has(addressKeyOf(a)!)))', new: '  if (addresses.some((a) => f.own.addresses.includes(a)))' },
  { id: 'RA-FT-31 the URL\'s refusal skipped', old: "  if (u.verdict !== 'ok') return u;", new: "  if (u.verdict !== 'ok' && raw === '') return u;" },
  // Fix round 1, A2: an own address no key can be made of.
  { id: 'RA-FT-42 an own address without a key dropped', ...drop("  if (f.own.addresses.some((a) => addressKeyOf(a) === null)) return refuse('own-unmeasured');") },
]);

// ── Task 7: the question's check (RA-Q) ──────────────────────────────────────────────────────────────────────────────────

const RQ = 'server/src/coord/researchQuestion.ts';
export const QUESTION_SET = setOver<QuestionModule>(RQ, QUESTION_CASES, [
  // The plan's rows: drop each of the four checks, skip the seeds' hosts, skip the seeds' address rule, read an unreadable
  // list as none, lengthen a cap by one, accept an extra key.
  { id: 'RA-Q-1 no mask check', ...drop("  if (f.storage.text || parts.some((t) => f.maskChanges(t))) return refused('mask');") },
  { id: 'RA-Q-25 storage text rewrites do not refuse', old: 'f.storage.text || parts.some', new: 'parts.some' },
  { id: 'RA-Q-26 storage seed rewrites do not refuse', ...drop("    if (f.storage.seeds[seed]) return { verdict: RESEARCH_EGRESS_REFUSED, check: 'seed', seed, reason: 'secret' };") },
  { id: 'RA-Q-2 no overlord-only check', ...drop("  if (quoted.some((t) => entries.some((e) => fold(t).includes(e)))) return refused('overlord-only');") },
  { id: 'RA-Q-19 overlord-only check reads seed hosts only', old: '  const quoted = [...parts, ...question.seeds.flatMap(seedTextsOf)];', new: '  const quoted = parts;' },
  { id: 'RA-Q-20 seed path and query not decoded for overlord-only', old: "    return [seed, decodedRawOf(seed), ...[url.pathname, url.search, url.hash].map((p) => decodeURIComponent(p.replace(/\\+/g, ' ')))];", new: '    return [seed, decodedRawOf(seed)];' },
  { id: 'RA-Q-21 a plus in a seed query not read as a space', old: "decodeURIComponent(p.replace(/\\+/g, ' '))", new: 'decodeURIComponent(p)' },
  { id: 'RA-Q-3 no private-name check', ...drop("  if (egress === 'hit') return refused('private-name');") },
  { id: 'RA-Q-4 no fleet-name check', ...drop("  if (parts.some((t) => fleetNameHits(t, fleetNames, f.publicRepositories).length > 0)) return refused('fleet-name');") },
  { id: 'RA-Q-5 the seeds\' hosts skipped', old: '[...textParts, ...question.seeds.flatMap(hostOf)]', new: 'textParts' },
  { id: 'RA-Q-6 the seeds\' address rule skipped', old: '    if (v.verdict !== \'ok\') return { verdict: RESEARCH_EGRESS_REFUSED, check: \'seed\', seed, reason: v.reason };', new: '' },
  { id: 'RA-Q-7 an unreadable list read as none', ...drop("  if (egress === 'unreadable') return refused('private-names-unreadable');") },
  { id: 'RA-Q-8 the ask one longer', old: 'chars(ask) > RESEARCH_BOUNDS.askChars)', new: 'chars(ask) > RESEARCH_BOUNDS.askChars + 1)' },
  { id: 'RA-Q-9 an extra key accepted', ...drop("  if (Object.keys(body).some((k) => !QUESTION_KEYS.has(k))) return 'unknown-key';") },
  { id: 'RA-Q-10 one field more', old: 'fields.length > RESEARCH_BOUNDS.fields)', new: 'fields.length > RESEARCH_BOUNDS.fields + 1)' },
  { id: 'RA-Q-11 one option more', old: 'options.length > RESEARCH_BOUNDS.options)', new: 'options.length > RESEARCH_BOUNDS.options + 1)' },
  { id: 'RA-Q-12 one seed more', old: 'seeds.length > RESEARCH_BOUNDS.seeds)', new: 'seeds.length > RESEARCH_BOUNDS.seeds + 1)' },
  { id: 'RA-Q-13 a duplicate field accepted', ...drop("    if (names.has(field.name)) return 'duplicate-field';") },
  { id: 'RA-Q-14 options on a field that is no choice', old: "  if (type !== 'choice') return options === undefined ? { name, type: type as ResearchFieldType } : 'options';", new: "  if (type !== 'choice') return { name, type: type as ResearchFieldType };" },
  { id: 'RA-Q-15 overlord-only entries not folded', old: "const fold = (s: string): string => s.normalize('NFKC').toLowerCase();", new: 'const fold = (s: string): string => s;' },
  { id: 'RA-Q-16 an empty entry kept', old: ".map(fold).filter((e) => e !== '');", new: '.map(fold);' },
  { id: 'RA-Q-17 a field name past its length', old: 'chars(name) > RESEARCH_BOUNDS.fieldNameChars || ', new: '' },
  { id: 'RA-Q-18 an empty ask', old: " || ask.trim() === ''", new: '' },
  // Fix round 1, C1: fleet names the caller could not read never pass.
  { id: 'RA-Q-22 unmeasured fleet names pass', old: "  if (f.fleetNames === 'unmeasured') return refused('fleet-names-unmeasured');", new: "  if (f.fleetNames === 'unmeasured') return { verdict: 'ok', question };" },
  // Fix round 2, F1 and A1: a seed's host in every spelling the URL rule reads, and a seed decoded whole.
  { id: 'RA-Q-23 a seed\'s host as parsed only', old: 'try { return hostSpellingsOf(seed, new URL(seed).hostname); }', new: 'try { return [new URL(seed).hostname]; }' },
  { id: 'RA-Q-24 a seed not read decoded whole', old: 'return [seed, decodedRawOf(seed), ', new: 'return [seed, ' },
]);

// ── Task 8: the record's check (RA-R) ────────────────────────────────────────────────────────────────────────────────────

const RR = 'server/src/coord/researchRecord.ts';
export const RECORD_SET = setOver<RecordModule>(RR, RECORD_CASES, [
  // The plan's rows.
  { id: 'RA-R-1 an undeclared field accepted', ...drop("  if (Object.keys(fields).some((k) => !declared.has(k))) return 'undeclared-field';") },
  { id: 'RA-R-2 the number grammar skipped', old: "case 'number': return NUMBER.test(value) ? value.replace(/^\\+/, '') : null;", new: "case 'number': return value;" },
  { id: 'RA-R-3 the date grammar skipped', old: "case 'date': return realDay(value) ? value : null;", new: "case 'date': return value;" },
  { id: 'RA-R-4 the version grammar skipped', old: "case 'version': return VERSION.test(value) && versionSuffixChars(value) <= RESEARCH_BOUNDS.versionSuffixChars ? value.replace(/^v/, '') : null;", new: "case 'version': return value.replace(/^v/, '');" },
  { id: 'RA-R-5 spans not whitespace folded', old: 'const span = foldSpace(s.span);', new: 'const span = s.span;' },
  { id: 'RA-R-6 a page of another question matched', old: 'pages.filter((p) => p.questionId === questionId)', new: 'pages.filter(() => true)' },
  { id: 'RA-R-7 verified for a text field', old: "new Set(['number', 'date', 'version', 'url', 'choice'])", new: "new Set(['number', 'date', 'version', 'url', 'choice', 'text'])" },
  { id: 'RA-R-8 corroborated from one domain\'s two hosts', old: 'new Set(holding.map(registrableDomainOf).filter((d) => d !== null))', new: 'new Set(holding)' },
  { id: 'RA-R-9 corroborated across the private section', old: 'holding.map(registrableDomainOf)', new: "holding.map((h) => (h.endsWith('.github.io') ? h : registrableDomainOf(h)))" },
  { id: 'RA-R-10 instructs skipped on spans', old: 'const flagged = f.instructs(s.span);', new: 'const flagged = false;' },
  { id: 'RA-R-11 one source more', old: 'sources.length > RESEARCH_BOUNDS.sourcesPerField)', new: 'sources.length > RESEARCH_BOUNDS.sourcesPerField + 1)' },
  { id: 'RA-R-12 a span one longer', old: 'chars(span) > RESEARCH_BOUNDS.spanChars)', new: 'chars(span) > RESEARCH_BOUNDS.spanChars + 1)' },
  // Each other rule.
  { id: 'RA-R-13 a text value one longer', old: 'chars(value) > RESEARCH_BOUNDS.textChars)', new: 'chars(value) > RESEARCH_BOUNDS.textChars + 1)' },
  { id: 'RA-R-14 instructs skipped on a value', old: 'if (checkedTextsOf(field.type, entry.value).some((t) => f.instructs(t)))', new: 'if (false)' },
  { id: 'RA-R-15 a literal held inside a longer token', old: "  return token(literal).test(text) || (type === 'version' && token(`v${literal}`).test(text));", new: '  return text.includes(literal);' },
  { id: 'RA-R-16 a version\'s leading v not allowed in the span', old: " || (type === 'version' && token(`v${literal}`).test(text))", new: '' },
  { id: 'RA-R-17 a choice outside its options', old: "case 'choice': return (field.options ?? []).includes(value) ? value : null;", new: "case 'choice': return value;" },
  { id: 'RA-R-18 a url value not checked', old: "if (v.verdict === 'ok') return v.url;", new: 'return value;' },
  { id: 'RA-R-19 any yes-no word', old: "case 'yes-no': return value === 'yes' || value === 'no' ? value : null;", new: "case 'yes-no': return value;" },
  { id: 'RA-R-20 an empty text value', old: "case 'text': return value.trim() !== '' ? value : null;", new: "case 'text': return value;" },
  { id: 'RA-R-21 a span matched on any served page', old: 'p.href === s.href && ', new: '' },
  { id: 'RA-R-22 a missing field read as a bad one', ...drop("    if (!Object.hasOwn(fields, field.name)) return 'missing-field';") },
  { id: 'RA-R-23 a flagged span counted toward the word', old: 'if (page !== undefined && !flagged) {', new: 'if (page !== undefined) {' },
  { id: 'RA-R-24 a withheld value given a word', old: '    if (value === null) {\n      word = null;\n    } else if (LITERAL_TYPES', new: '    if (LITERAL_TYPES' },
  { id: 'RA-R-25 an unknown key accepted', ...drop("  if (Object.keys(record).some((k) => !RECORD_KEYS.has(k))) return 'unknown-key';") },
  { id: 'RA-R-26 any day of a month', old: 'return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;', new: 'return true;' },
  { id: 'RA-R-27 the page text not folded', old: 'text: foldSpace(p.text)', new: 'text: p.text' },
  { id: 'RA-R-28 a missing band accepted', old: "if (typeof band !== 'string' || !BANDS.has(band)) return 'bad-band';", new: "if (band !== undefined && !BANDS.has(band as string)) return 'bad-band';" },
  { id: 'RA-R-29 a source with an extra key', old: "if (!isObject(s) || !sameKeys(s, ['url', 'span'])) return 'bad-source';", new: "if (!isObject(s)) return 'bad-source';" },
  { id: 'RA-R-30 a blank span accepted', old: " || foldSpace(span) === ''", new: '' },
  { id: 'RA-R-31 a notFound of false accepted', old: "sameKeys(v, ['notFound']) && v.notFound === true", new: "sameKeys(v, ['notFound'])" },
  // The span's page boundaries, and the url value's instruction check (both after a background review of Task 8's commit).
  { id: 'RA-R-32 a span matched inside a page token', old: 'spanOfPage(p.text, span)', new: 'p.text.includes(span)' },
  { id: 'RA-R-33 a span\'s start boundary not read', old: '(!isWord(span[0]) || openSide(text, i - 1, -1))', new: 'true' },
  { id: 'RA-R-34 a span\'s end boundary not read', old: '(!isWord(span[span.length - 1]) || openSide(text, j, 1))', new: 'true' },
  { id: 'RA-R-35 a digit joined by a point read as a boundary', old: '\n  && !(text[i] !== undefined && JOINER.test(text[i]!) && text[i + step] !== undefined && DIGIT_CHAR.test(text[i + step]!))', new: '' },
  { id: 'RA-R-36 a url value not checked', old: "  if (type !== 'url') return [];", new: '  return [];' },
  { id: 'RA-R-37 a url value\'s decoded parts not checked', old: "    return [value, ...[u.pathname, u.search, u.hash].map((p) => decodeURIComponent(p.replace(/\\+/g, ' ')))];", new: '    return [value];' },
  { id: 'RA-R-38 a plus in a url value not read as a space', old: "decodeURIComponent(p.replace(/\\+/g, ' '))", new: 'decodeURIComponent(p)' },
  // Fix round 1 (review 4893, call 3286): F2, a version's suffix capped and read by the instruction check; F3, an unfound
  // source's URL and host checked.
  { id: 'RA-R-39 no version suffix cap', old: ' && versionSuffixChars(value) <= RESEARCH_BOUNDS.versionSuffixChars', new: '' },
  { id: 'RA-R-40 the version suffix one longer', old: '<= RESEARCH_BOUNDS.versionSuffixChars ?', new: '<= RESEARCH_BOUNDS.versionSuffixChars + 1 ?' },
  { id: 'RA-R-41 instructs skipped on a version value', old: "if (type === 'text' || type === 'version') return [value];", new: "if (type === 'text') return [value];" },
  { id: 'RA-R-42 an unfound source\'s URL not checked', old: "        if (u.verdict !== 'ok') { dropped.push({ id, reason: u.reason }); continue; }\n", new: "        if (u.verdict !== 'ok') { sources.push({ id, host: new URL(s.href).hostname, span: s.span, word: 'unfound' }); continue; }\n" },
  { id: 'RA-R-43 an unfound source\'s host not checked', ...drop('        if (f.instructs(u.host)) { dropped.push({ id, reason: RESEARCH_SOURCE_HOST_INSTRUCTS }); continue; }') },
  // Fix round 2, A2: an unfound source shows the host its URL passed as.
  { id: 'RA-R-44 an unfound source\'s host as parsed', old: '        host = u.host;\n', new: '        host = new URL(s.href).hostname;\n' },
  // Fix round 2, F2: a list the caller could not read keeps its own word.
  { id: 'RA-R-45 an unmeasured list folded into bad-value', old: 'return unmeasured === null ? null : { unmeasured };', new: 'return null;' },
  { id: 'RA-R-46 record-unmeasured answered as malformed', old: "  if ('unmeasured' in shaped) return { verdict: RECORD_UNMEASURED, reason: shaped.unmeasured };", new: "  if ('unmeasured' in shaped) return { verdict: RECORD_MALFORMED, reason: 'bad-value' };" },
]);

// ── Task 10: the researcher role (RA-ROLE; rows 4 to 6 sit in the sandbox, launch-row and card sets) ──────────────────────

export const ROLE_SET = setOver<RoleModule>('shared/fleetRoles.ts', ROLE_CASES, [
  { id: 'RA-ROLE-1 a tool added to the surface', old: "  tools: ['WebSearch'],", new: "  tools: ['WebSearch', 'WebFetch']," },
  { id: 'RA-ROLE-2 the web fetch not denied', old: "'NotebookEdit', 'WebFetch', 'Agent',", new: "'NotebookEdit', 'Agent'," },
  { id: 'RA-ROLE-1b a reader type declared', old: '  readerTypes: {},', new: "  readerTypes: { r: { description: 'd', prompt: 'p', model: 'sonnet', tools: ['mcp__door__read'] } }," },
  { id: 'RA-ROLE-1c the plain card for the researcher', old: "    cardRenderer: 'none',", new: "    cardRenderer: 'plain'," },
  { id: 'RA-ROLE-2b the agent tool not denied', old: "'WebFetch', 'Agent', 'Skill',", new: "'WebFetch', 'Skill'," },
  { id: 'RA-ROLE-4 the marketplace switch dropped', old: "\n      CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1' }", new: ' }' },
]);

export const SANDBOX_LIST_SET = setOver<SandboxListModule>('shared/overlord-sandbox.ts', SANDBOX_LIST_CASES, [
  { id: 'RA-ROLE-3 start-context dropped from the researcher\'s list', old: "[...SANDBOX_PROPERTIES, 'start-context'] as const;", new: '[...SANDBOX_PROPERTIES] as const;' },
  { id: 'RA-ROLE-3b the researcher reads the Overlord\'s list', old: '  researcher: RESEARCHER_SANDBOX_PROPERTIES,', new: '  researcher: SANDBOX_PROPERTIES,' },
]);

const DM = 'server/src/coord/decisionModel.ts#';

// ── Task 13: the history door refuses the research project (RA-HIST-1) ────────────────────────────────────────────────

export const HISTORY_REQUEST_SET = setOver<HistoryRequestModule>('shared/overlordHistory.ts', HISTORY_REQUEST_CASES, [
  { id: 'RA-HIST-1 the research project check dropped', old: "  if (kind === 'project' && raw['project'] === RESEARCH_PROJECT) return 'research-project';\n", new: '' },
]);

// ── Task 11: roleOf's researcher arm (RA-ROLE-7) ────────────────────────────────────────────────────────────────────────

export const ROLE_OF_SET = setOver<RoleOfModule>('server/src/roleOf.ts', ROLE_OF_CASES, [
  { id: 'RA-ROLE-7 the researcher arm dropped', old: "  if (f.researchBody) return is('researcher');\n", new: '' },
  { id: 'RA-ROLE-7b the arm tested after the child mark',
    old: "  if (f.researchBody) return is('researcher');\n  if (f.child.kind === 'unreadable') return between('worker-or-reviewer');\n  if (f.child.kind === 'child') {\n    if (f.childRunKind === 'work') return is('worker');\n    if (f.childRunKind === 'review') return is('reviewer');\n    return between('worker-or-reviewer');\n  }\n",
    new: "  if (f.child.kind === 'unreadable') return between('worker-or-reviewer');\n  if (f.child.kind === 'child') {\n    if (f.childRunKind === 'work') return is('worker');\n    if (f.childRunKind === 'review') return is('reviewer');\n    return between('worker-or-reviewer');\n  }\n  if (f.researchBody) return is('researcher');\n" },
  { id: 'RA-ROLE-7c the arm tested before the designation', old: "  if (f.designation === 'pending' || f.designation === 'live') return is('overlord');\n",
    new: "  if (f.researchBody) return is('researcher');\n  if (f.designation === 'pending' || f.designation === 'live') return is('overlord');\n" },
]);

// ── W2r PR 3 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Tasks 1, 3, 4 and 6) ────────────────────

const RA = 'server/src/coord/researchAsk.ts';
export const MOVE_SET = setOver<MoveModule>(RA, MOVE_CASES, [
  { id: 'RA-MOVE-1 a move not in the table passes', ...drop("  if (!moves.includes(to)) return { ok: false, why: 'not-a-move' };") },
  { id: 'RA-MOVE-2 a move out of a terminal state is not named terminal', ...drop("  if (moves.length === 0) return { ok: false, why: 'terminal' };") },
  { id: 'RA-MOVE-3 failed without a cause', ...drop("    if (cause === null) return { ok: false, why: 'cause-missing' };") },
  { id: 'RA-MOVE-4 a cause on another state', ...drop("  if (cause !== null) return { ok: false, why: 'cause-unexpected' };") },
  { id: 'RA-MOVE-5 an unknown cause', ...drop("    if (!CAUSES.has(cause)) return { ok: false, why: 'cause-unknown' };") },
  { id: 'RA-MOVE-6 an unknown state', ...drop("  if (!isResearchState(from) || !isResearchState(to)) return { ok: false, why: 'unknown-state' };") },
]);

export const SHADOW_ASK_SET = setOver<ShadowAskModule>(RA, SHADOW_ASK_CASES, [
  { id: 'RA-ASK-1 the check\'s word answered', old: '    answer: RESEARCH_SHADOW,', new: '    answer: (verdicts.refused ?? RESEARCH_SHADOW) as typeof RESEARCH_SHADOW,' },
  { id: 'RA-ASK-2 a refused check recorded as recorded', old: "  return record('refused', { refused: v.check, seed: null });", new: "  return record('recorded', { refused: v.check, seed: null });" },
  { id: 'RA-ASK-3 the throttle skipped', ...drop("  if (f.throttled) return record('refused', { refused: RESEARCH_THROTTLED, seed: null });") },
  { id: 'RA-ASK-4 a throttled ask counted', old: 'throttled: verdicts.refused === RESEARCH_THROTTLED', new: 'throttled: false' },
  { id: 'RA-ASK-5 a malformed body recorded', ...drop("  if (typeof shape === 'string') return { kind: 'malformed', reason: shape };") },
  { id: 'RA-ASK-6 the question recorded unmasked', old: '  const { question, storage } = masked(shape, f);', new: '  const { storage } = masked(shape, f);\n  const question = shape;' },
  { id: 'RA-ASK-11 the whole-field fallback is skipped', old: 'return inherited === text ? tokens : EGRESS_MASK;', new: 'return tokens;' },
  { id: 'RA-ASK-12 storage never reports a changed seed', old: 'question.seeds.map((seed, i) => seed !== q.seeds[i])',
    new: 'question.seeds.map(() => false)' },
  { id: 'RA-ASK-7 a refused check not counted', old: 'egress: verdicts.refused === null ? null', new: "egress: verdicts.refused === null || verdicts.refused === 'private-name' ? null" },
  { id: 'RA-ASK-8 the refused seed\'s index lost', old: "seed: { index: v.seed, reason: v.reason } });", new: 'seed: null });' },
  { id: 'RA-ASK-9 the checks run before the throttle', old: "  if (f.throttled) return record('refused', { refused: RESEARCH_THROTTLED, seed: null });\n  const v = researchQuestionVerdict(body, { ...f.question, storage });\n",
    new: "  const v = researchQuestionVerdict(body, { ...f.question, storage });\n  if (f.throttled) return record('refused', { refused: RESEARCH_THROTTLED, seed: null });\n" },
  { id: 'RA-ASK-10 a throttled ask writes no egress row', old: 'egress: verdicts.refused === null ? null',
    new: 'egress: verdicts.refused === null || verdicts.refused === RESEARCH_THROTTLED ? null' },
]);

const RT = 'server/src/coord/researchRetention.ts';
export const RETENTION_SET = setOver<RetentionModule>(RT, RETENTION_CASES, [
  { id: 'RA-RET-1 pages at the setting\'s age', old: '    pagesBefore: now - RESEARCH_BOUNDS.pageRetentionDays * DAY_MS,', new: '    pagesBefore: setting.ok ? now - setting.days * DAY_MS : now - RESEARCH_BOUNDS.pageRetentionDays * DAY_MS,' },
  { id: 'RA-RET-2 questions deleted on an unreadable setting', old: 'setting.ok ? now - setting.days * DAY_MS : null,', new: 'setting.ok ? now - setting.days * DAY_MS : now - RESEARCH_BOUNDS.questionRetentionDays * DAY_MS,' },
  { id: 'RA-RET-5 no page cutoff on an unreadable setting', old: '    pagesBefore: now - RESEARCH_BOUNDS.pageRetentionDays * DAY_MS,', new: '    pagesBefore: setting.ok ? now - RESEARCH_BOUNDS.pageRetentionDays * DAY_MS : 0,' },
]);

const ET = 'server/src/coord/egressThrottle.ts';
export const THROTTLE_SET = setOver<ThrottleModule>(ET, THROTTLE_CASES, [
  { id: 'RA-THR-1 past the cap, not at it', old: 'counted >= values.refusals', new: 'counted > values.refusals' },
  { id: 'RA-THR-2 throttled asks counted', old: 'r.at > start && !r.throttled', new: 'r.at > start' },
  { id: 'RA-THR-3 a fixed window', old: 'r.at > start && !r.throttled', new: 'r.at > Math.floor(now / values.windowMs) * values.windowMs && !r.throttled' },
  { id: 'RA-THR-4 the window ignored', old: 'r.at > start && !r.throttled', new: '!r.throttled' },
  { id: 'RA-THR-5 an unmeasured count passes', old: "  if (rows === 'unmeasured') return { throttled: true, why: 'unmeasured' };", new: "  if (rows === 'unmeasured') return { throttled: false };" },
]);

// ── W2r PR 4, Task 4: the hop decider (RA-FETCH) ────────────────────────────────────────────────────────────────────────

const HOP = 'server/src/coord/researchFetchHop.ts';
const HOP_SET = setOver<HopModule>(HOP, HOP_CASES, [
  { id: 'RA-FETCH-2 a sixth redirect allowed', old: 'state.redirects >= RESEARCH_BOUNDS.redirects', new: 'state.redirects > RESEARCH_BOUNDS.redirects' },
  { id: 'RA-FETCH-3 a redirect kept as a page, never checked again', old: '  if (REDIRECT_STATUSES.has(answer.status)) {', new: '  if (false) {' },
  { id: 'RA-FETCH-4 an unlisted type accepted', ...drop("    if (!readable(mediaTypeOf(answer.contentType))) return failed('content-type');") },
  { id: 'RA-FETCH-5 a relative Location taken as absolute', old: 'next = new URL(answer.location, state.url);', new: 'next = new URL(answer.location);' },
  { id: 'RA-FETCH-6 a non-2xx keeps its text', old: "  return { step: 'page', status: answer.status, text: null, sha256: null, cut: false };",
    new: "  return { step: 'page', status: answer.status, text: answer.text, sha256: answer.sha256, cut: answer.cut };" },
  { id: 'RA-FETCH-7 no `+json` suffix', old: "\n  || RESEARCH_PAGE_TYPE_SUFFIXES.some((s) => type.endsWith(s) && !type.endsWith(`/${s}`));", new: ';' },
  { id: 'RA-FETCH-8 an empty Location followed', old: "    if (answer.location === null || answer.location === '') return failed('bad-redirect');",
    new: "    if (answer.location === null) return failed('bad-redirect');" },
  { id: 'RA-FETCH-9 a child failure read as a page', old: '  if (answer.kind === \'failed\') return failed(answer.reason);\n', new: '' },
  { id: 'RA-FETCH-10 a failure word the lane does not have read as the child\'s', old: 'FAIL_WORDS.has(a.reason)', new: 'true' },
  { id: 'RA-FETCH-11 a text past the kept cap read', old: '.length <= RESEARCH_BOUNDS.pageKeptBytes', new: '.length >= 0' },
  { id: 'RA-FETCH-12 a text without its sha256 read', ...drop('  if ((a.text === null) !== (a.sha256 === null)) return bad;') },
  { id: 'RA-FETCH-13 any status read', old: "(a.status as number) < 100 || (a.status as number) > 599", new: 'false' },
]);

const FETCHER = 'server/src/coord/researchFetcher.ts';
const FETCHER_SET = setOver<FetcherModule>(FETCHER, FETCHER_CASES, [
  { id: 'RA-FETCHER-1 the name resolved again before connecting', old: '      child ??= deps.child(deadlineAt);', new: '      await deps.resolver.lookup(host.host);\n      child ??= deps.child(deadlineAt);' },
  { id: 'RA-FETCHER-2 the child connects by name', old: 'connect: target.addresses[0]!', new: 'connect: target.host' },
  { id: 'RA-FETCHER-3 a redirect\'s addresses not checked again', old: 'const target = fetchTargetVerdict(url, addresses, facts);',
    new: "const target = redirects > 0 ? { verdict: 'ok', url, host: host.host, addresses } : fetchTargetVerdict(url, addresses, facts);" },
  { id: 'RA-FETCHER-4 the facts (sign-in among them) read once, at the first fetch', old: 'const facts = await deps.facts();', new: 'const facts = await (deps.cached ??= deps.facts());' },
  { id: 'RA-FETCHER-5 only the first address checked', old: 'fetchTargetVerdict(url, addresses, facts)', new: 'fetchTargetVerdict(url, addresses.slice(0, 1), facts)' },
  { id: 'RA-FETCHER-6 the child left running', old: '(child as FetchChildLink | null)?.kill();', new: '' },
  { id: 'RA-FETCHER-7 a lookup answered past the deadline goes on', ...drop("      if (over) return failed('timeout');") },
  { id: 'RA-FETCHER-8 the child started before the hop is checked', old: '      const addresses = await deps.resolver.lookup(host.host);\n',
    new: '      child ??= deps.child(deadlineAt);\n      const addresses = await deps.resolver.lookup(host.host);\n' },
  { id: 'RA-FETCHER-9 no TLS server name', old: 'servername: target.host', new: "servername: ''" },
  { id: 'RA-FETCHER-10 the host half skipped, the lookup first', old: "      if (host.verdict !== 'ok') return { kind: 'refused', reason: host.reason };\n",
    new: "      if (host.verdict !== 'ok') { await deps.resolver.lookup(new URL(url).hostname); return { kind: 'refused', reason: host.reason }; }\n" },
  { id: 'RA-FETCHER-11 a throw passed to the caller', old: 'walk().catch(() => failed(\'child-failed\'))', new: 'walk()' },
  { id: 'RA-FETCHER-12 the child bounded by the full bound, not the fetch\'s deadline', old: 'child ??= deps.child(deadlineAt);',
    new: 'child ??= deps.child(Date.now() + RESEARCH_BOUNDS.pageReadMs);' },
]);

// W2r PR 4, Task 8: the fleet names the server now measures, its own facts, and the ready field's one reader.
const FACTS = 'server/src/coord/researchFacts.ts';
const FACTS_SET = setOver<FactsModule>(FACTS, FACTS_CASES, [
  { id: 'RA-FACTS-1 an unmeasured repo cell read as none', ...drop("      if (cell.state === 'unmeasured') throw new Error('a project repository unmeasured');") },
  { id: 'RA-FACTS-2 a listed project with no cell read as none', ...drop("    if (unseen.size > 0) throw new Error('a listed project with no repository cell');") },
  { id: 'RA-FACTS-3 no cells yet read as none', old: 'const repos = s.repos();', new: 'const repos = s.repos() ?? new Map();' },
  { id: 'RA-FACTS-4 the remote owner left out', old: "add('remote-owner', parts[0]); ", new: '' },
  { id: 'RA-FACTS-5 the fleet box unmeasured read as none', old: "    if (box === 'unmeasured') throw new Error('the fleet box names unmeasured');\n", new: "    if (box === 'unmeasured') return out;\n" },
  { id: 'RA-FACTS-6 the agent\'s field absent read as an empty list', old: "return read?.kind === 'names' ? read.names : 'unmeasured';", new: "return read?.kind === 'names' ? read.names : { host: '', addresses: [] };" },
  { id: 'RA-FACTS-7 the fleet box\'s host left out', old: "    if (box !== 'none') add('host', box.host);\n", new: '' },
]);

const OWN = 'server/src/coord/researchOwnFacts.ts';
const OWN_SET = setOver<OwnModule>(OWN, OWN_CASES, [
  { id: 'RA-OWN-1 one failed own source dropped instead of unmeasured', old: "if (answer === 'failed') return 'unmeasured';", new: "if (answer === 'failed') continue;" },
  { id: 'RA-OWN-2 the fleet box\'s addresses left out', old: "...(box === 'none' ? [] : box.addresses), ", new: '' },
  { id: 'RA-OWN-3 the console\'s resolved addresses left out', old: ', ...resolved];', new: '];' },
  { id: 'RA-OWN-4 a console that does not parse read as none', old: "if (consoleHosts === 'unmeasured') return 'unmeasured';", new: "if (consoleHosts === 'unmeasured') return { addresses: [...server.addresses], names: [server.host] };" },
  { id: 'RA-OWN-5 the fleet box unmeasured read as none', old: "if (box === 'unmeasured') return 'unmeasured';", new: "if (box === 'unmeasured') return { addresses: [...server.addresses], names: [server.host] };" },
  { id: 'RA-OWN-6 a throw answers an empty list', old: "  } catch {\n    return 'unmeasured';", new: "  } catch {\n    return { addresses: [], names: [] };" },
  { id: 'RA-OWN-7 the fleet box\'s host left out of the names', old: ", ...(box === 'none' ? [] : [box.host])]", new: ']' },
]);

const PROTOCOL = 'shared/agent-protocol.ts';
const BOX_NAMES_SET = setOver<BoxNamesModule>(PROTOCOL, BOX_NAMES_CASES, [
  { id: 'RA-BOX-1 an absent field read as an empty list', old: "  if (raw === undefined) return { kind: 'absent' };\n  if (raw === 'unmeasured') return { kind: 'unmeasured' };\n  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { kind: 'malformed' };",
    new: "  if (raw === undefined) return { kind: 'names', names: { host: '', addresses: [] } };\n  if (raw === 'unmeasured') return { kind: 'unmeasured' };\n  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { kind: 'malformed' };" },
  { id: 'RA-BOX-2 an address off the grammar skipped', old: '!BOX_ADDRESS.test(a)) return { kind: \'malformed\' };', new: '!BOX_ADDRESS.test(a)) continue;' },
  { id: 'RA-BOX-3 an unknown key kept', ...drop("  if (Object.keys(r).some((k) => k !== 'host' && k !== 'addresses')) return { kind: 'malformed' };") },
  { id: 'RA-BOX-4 no bound on the address count', old: 'r.addresses.length > BOX_NAMES_BOUNDS.addresses', new: 'false' },
  { id: 'RA-BOX-5 a blank host read', old: "r.host.trim() === '' || ", new: '' },
]);

// The child's `hop` runs in this process here, against loopback servers (`researchChildCases.ts`). Its process boundary, the
// empty environment, is the adapter's spawn, measured by hand (the note's mutation table): a copy of the adapter cannot find
// the child file beside it.
const CHILD = 'server/src/coord/researchFetchChild.ts';
const CHILD_SET = setOver<ChildModule>(CHILD, CHILD_CASES, [
  { id: 'RA-CHILD-1 no cap on the decoded bytes', old: 'const room = req.readBytes - size;', new: 'const room = Infinity;' },
  // Dropping `servername` alone is an equivalent mutant: Node then derives it from the `Host` header, which is the same name.
  { id: 'RA-CHILD-2 the TLS server name taken from the address', old: '{ servername: req.servername, rejectUnauthorized: true }', new: '{ servername: req.connect, rejectUnauthorized: true }' },
  { id: 'RA-CHILD-3 the certificate not checked', old: '{ servername: req.servername, rejectUnauthorized: true }', new: '{ servername: req.servername, rejectUnauthorized: false }' },
  { id: 'RA-CHILD-4 a name resolved', ...drop("      lookup: (_host, _opts, cb) => { (cb as (e: Error) => void)(new Error('the fetch child resolves no name')); },") },
  { id: 'RA-CHILD-5 a redirect read as a page', old: 'if (status < 200 || status > 299) {', new: 'if (status < 200 || status > 399) {' },
  { id: 'RA-CHILD-6 no user agent', old: "'user-agent': req.userAgent, ", new: '' },
  { id: 'RA-CHILD-7 no brotli asked', old: "'accept-encoding': 'gzip, deflate, br'", new: "'accept-encoding': 'gzip, deflate'" },
  { id: 'RA-CHILD-8 another method', old: "method: 'GET'", new: "method: 'POST'" },
  { id: 'RA-CHILD-9 the sha256 of the bytes read, not of the text kept', old: ".update(kept.text, 'utf8')", new: '.update(Buffer.concat(chunks))' },
  { id: 'RA-CHILD-10 scripts kept', ...drop(String.raw`    .replace(/<(script|style|noscript|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, ' ')`) },
  { id: 'RA-CHILD-11 entities left encoded', ...drop('    .replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/gu, entity)') },
  { id: 'RA-CHILD-12 comments kept', ...drop(String.raw`    .replace(/<!--[\s\S]*?(?:-->|$)/gu, ' ')`) },
  { id: 'RA-CHILD-13 a pair split at the kept cap', ...drop(String.raw`  if (end > 0 && /[\ud800-\udbff]/u.test(text[end - 1]!)) end -= 1;`) },
  { id: 'RA-CHILD-14 an unread encoding passed through', old: "    default: return 'unread';", new: '    default: return null;' },
  { id: 'RA-CHILD-15 the cut cap read from the kept text alone', old: 'cut: cut || kept.cut', new: 'cut: kept.cut' },
  { id: 'RA-CHILD-16 the name check off, the chain still verified', old: '{ servername: req.servername, rejectUnauthorized: true }', new: '{ servername: req.servername, rejectUnauthorized: true, checkServerIdentity: () => undefined }' },
]);

// ── W2r PR 4, the storage edges (RS-F1, RS-F2; call 3615) ───────────────────────────────────────────────────────────────

const JOINERS = String.raw`.replace(/[+_-]/g, ' ')`;
const REGISTERED_SPELLING_SET = setOver<RegisteredSpellingModule>('shared/research.ts', REGISTERED_SPELLING_CASES, [
  { id: 'RS-F2-1 no `+` in the joiner class', old: JOINERS, new: String.raw`.replace(/[_-]/g, ' ')` },
  { id: 'RS-F2-2 no `_` in the joiner class', old: JOINERS, new: String.raw`.replace(/[+-]/g, ' ')` },
  { id: 'RS-F2-3 no `-` in the joiner class', old: JOINERS, new: String.raw`.replace(/[+_]/g, ' ')` },
  { id: 'RS-F2-6 the registered spelling\'s edges not trimmed', old: `${JOINERS}${String.raw`.replace(/\p{White_Space}+/gu, ' ')`};\n  return trimEdges ? folded.trim() : folded;`,
    new: `${JOINERS}${String.raw`.replace(/\p{White_Space}+/gu, ' ')`};\n  return folded;` },
  { id: 'RS-F2-7 joiners folded before NFKC', old: String.raw`stripMaskIgnorables(text.normalize('NFKC')).replace(/[+_-]/g, ' ')`,
    new: String.raw`stripMaskIgnorables(text.replace(/[+_-]/g, ' ').normalize('NFKC'))` },
]);

const MASK = 'server/src/accounts/mask.ts';
const MASK_ROW_SET = setOver<MaskRowModule>(MASK, MASK_ROW_CASES, [
  { id: 'RS-F1-1 the padding set aside before the fold only', old: String.raw`registeredSpelling(bare).replace(/=+$/, '')`, new: 'registeredSpelling(bare)' },
  { id: 'RS-F1-2 one `=` set aside after the fold', old: String.raw`registeredSpelling(bare).replace(/=+$/, '')`, new: String.raw`registeredSpelling(bare).replace(/=$/, '')` },
  { id: 'RS-F2-5 joiners folded on the text side only', old: "import { registeredSpelling } from '../../../shared/research.js';",
    new: "import { storageSpelling as registeredSpelling } from '../../../shared/research.js';" },
]);

export const RESEARCH_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'shared/research.ts#registeredSpelling': REGISTERED_SPELLING_SET as MutantSet<never>,
  [`${HOP}#fetchHopVerdict`]: HOP_SET as MutantSet<never>,
  [`${FETCHER}#researchFetcher`]: FETCHER_SET as MutantSet<never>,
  [`${CHILD}#hop`]: CHILD_SET as MutantSet<never>,
  [`${FACTS}#fleetNamesOf`]: FACTS_SET as MutantSet<never>,
  [`${OWN}#researchOwnOf`]: OWN_SET as MutantSet<never>,
  [`${PROTOCOL}#readReadyBoxNames`]: BOX_NAMES_SET as MutantSet<never>,
  [`${MASK}#fingerprintRow`]: MASK_ROW_SET as MutantSet<never>,
  'shared/research.ts#storageSpelling': STORAGE_SPELLING_SET as MutantSet<never>,
  [`${FT}#maskStorageTokens`]: STORAGE_SET as MutantSet<never>,
  [`${RA}#researchMoveVerdict`]: MOVE_SET as MutantSet<never>,
  [`${RA}#researchShadowAskVerdict`]: SHADOW_ASK_SET as MutantSet<never>,
  [`${RT}#researchRetentionCutoffs`]: RETENTION_SET as MutantSet<never>,
  [`${ET}#egressThrottleVerdict`]: THROTTLE_SET as MutantSet<never>,
  'server/src/roleOf.ts#roleOf': ROLE_OF_SET as MutantSet<never>,
  'shared/overlordHistory.ts#RESEARCH_PROJECT': HISTORY_REQUEST_SET as MutantSet<never>,
  [`${RQ}#researchQuestionVerdict`]: QUESTION_SET as MutantSet<never>,
  [`${RR}#researchRecordVerdict`]: RECORD_SET as MutantSet<never>,
  'shared/fleetRoles.ts#RESEARCHER_SURFACE': ROLE_SET as MutantSet<never>,
  'shared/overlord-sandbox.ts#RESEARCHER_SANDBOX_PROPERTIES': SANDBOX_LIST_SET as MutantSet<never>,
  [`${FT}#fetchUrlVerdict`]: FETCH_URL_SET as MutantSet<never>,
  [`${FT}#fetchTargetVerdict`]: FETCH_TARGET_SET as MutantSet<never>,
  'server/src/coord/registrableDomain.ts#registrableDomainOf': REGISTRABLE_SET as MutantSet<never>,
  'server/src/coord/researchNames.ts#fleetNameHits': NAME_SET as MutantSet<never>,
  'shared/suffixTraps.ts#FETCH_REFUSED_SUFFIXES': SUFFIX_SET as MutantSet<never>,
  [`${DM}addressClassOf`]: ADDRESS_CLASS_SET as MutantSet<never>,
  [`${DM}isGlobalUnicast`]: GLOBAL_UNICAST_SET as MutantSet<never>,
  [`${DM}addressKeyOf`]: ADDRESS_KEY_SET as MutantSet<never>,
};
