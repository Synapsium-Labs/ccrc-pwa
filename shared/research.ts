/** The research lane's vocabulary (Overlord spec §3.9, C89 to C93; plan `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`,
 *  Task 4). Ring L0, context C5 (Coordination): pure vocabulary, no import at all, because the PWA bundles this directory.
 *
 *  The deciders that read it are L1 in C5 (`server/src/coord/research*.ts`, `registrableDomain.ts` and the classes of
 *  `decisionModel.ts`). Each refusal word joins `shared/refusal.ts` and Table 11.6 with the pull request whose route answers it
 *  (C95, the coordinator's ruling on question 3). PR 3 adds the rows' states and `RESEARCH_MOVES`, the shadow answer and the
 *  egress throttle's values; its ask door answers `research-shadow`, an answer, never a refusal.
 *
 *  Derived-enumeration discipline: each list is `as const` and its type derives from it, so no reader restates one. */

/** The dedicated project the research bodies run in (C89). The history store never takes in a session of it, and the history
 *  door refuses it as a target. `ccd/history/sweep.mjs` spells it once of its own (it imports no TypeScript); a test pins the
 *  two equal. */
export const RESEARCH_PROJECT = 'overlord-research' as const;

/** The research body's role word, as `FLEET_ROLES` and the launch profile's `<role>:<digest>` spell it. */
export const RESEARCHER_ROLE = 'researcher' as const;

/** The types a declared field may take (C91). */
export const RESEARCH_FIELD_TYPES = ['number', 'date', 'version', 'yes-no', 'url', 'choice', 'text'] as const;
export type ResearchFieldType = (typeof RESEARCH_FIELD_TYPES)[number];

/** The field types whose value a span can verify by its canonical literal (C92). A `yes-no` or `text` field is `sourced` at
 *  most. */
export const RESEARCH_LITERAL_TYPES = ['number', 'date', 'version', 'url', 'choice'] as const satisfies readonly ResearchFieldType[];

/** Table 3.9c, and the shape bounds the plan adds so each decider is total. Starred values of Table 3.9c are the
 *  `perDay`, `deadlineMs`, `fetches`, page and retention values; each lives in Table 11.5b once its pull request lands. */
export const RESEARCH_BOUNDS = {
  /** A question (C91): the ask in code points, the declared fields, a choice's options, the seed URLs. */
  askChars: 600, fields: 8, options: 8, seeds: 5,
  /** A record (C92): a `text` value in code points, the sources of one field, a span in code points. */
  textChars: 280, sourcesPerField: 3, spanChars: 400,
  /** Table 3.9c's budget. */
  perDay: 20, running: 2, queued: 4, deadlineMs: 10 * 60_000, fetches: 12,
  pageReadBytes: 2 * 1024 * 1024, pageReadMs: 20_000, pageKeptBytes: 64 * 1024, redirects: 5,
  questionRetentionDays: 180, pageRetentionDays: 7,
  /** The plan's own bounds, so the shape check is total: a field name's length, an option's length in code points, a URL's
   *  length in characters. */
  fieldNameChars: 40, optionChars: 100, urlChars: 2048,
  /** A `version` value's pre-release and build parts together, their `-` and `+` included (fix round 1, F2): short identifiers,
   *  never a channel for prose. */
  versionSuffixChars: 32,
} as const;

/** The lookup-only ignorable strip, also used when inspecting URL spellings. */
export const stripMaskIgnorables = (text: string): string => text.replace(/[\u0000\p{Default_Ignorable_Code_Point}]/gu, '');

/** The normalized spelling the shared mask reads a submitted text in (the registered lookup reads `registeredSpelling`).
 *  Projection folds pieces without trimming their edges. */
export const storageSpelling = (text: string, trimEdges = true): string => {
  const folded = stripMaskIgnorables(text.normalize('NFKC')).replace(/\p{White_Space}+/gu, ' ');
  return trimEdges ? folded.trim() : folded;
};

/** The registered lookup's one spelling (W2r PR 4, F2), read on both sides of it: `fingerprintRow`'s research row and the text
 *  `maskStorageTokens` looks a registered value up in. `storageSpelling`'s steps, with each `+`, `_` and `-` folded to a space
 *  after NFKC (so a full-width joiner folds too) and before white space collapses: a spaced value written with joiners for its
 *  spaces, in a URL query or a joined option, reads as saved. The shared-mask path keeps `storageSpelling`, where a shape
 *  needs its own `-` or `_`. Projection folds pieces without trimming their edges. */
export const registeredSpelling = (text: string, trimEdges = true): string => {
  const folded = stripMaskIgnorables(text.normalize('NFKC')).replace(/[+_-]/g, ' ').replace(/\p{White_Space}+/gu, ' ');
  return trimEdges ? folded.trim() : folded;
};

/** A declared field's name: a lower-case word, digits, `-` or `_` after the first letter. */
export const RESEARCH_FIELD_NAME_SOURCE = '^[a-z][a-z0-9_-]*$';

/** The short common-word list (C91): a one-word fleet name on it never hits by itself, so a question about "the main
 *  branch" passes when a branch is named `main`. A name of more than one word is matched whole whatever its words. */
export const RESEARCH_COMMON_WORDS = [
  'main', 'master', 'trunk', 'dev', 'develop', 'development', 'test', 'tests', 'testing', 'docs', 'doc', 'stable', 'release',
  'releases', 'prod', 'production', 'staging', 'beta', 'alpha', 'next', 'latest', 'default', 'api', 'app', 'web', 'www', 'site',
  'server', 'client', 'core', 'lib', 'src', 'data', 'tools', 'demo', 'home', 'user', 'users', 'root', 'admin', 'build', 'local',
  'example', 'sample', 'public', 'private', 'shared', 'common', 'config', 'update', 'fix', 'feature', 'hotfix', 'patch',
] as const;

/** The shortest one-word fleet name that hits by itself (C91: fewer than four characters never does). */
export const RESEARCH_NAME_MIN_CHARS = 4;

/** What a fleet name is, as the caller measured it (C91). `fleetNameHits` answers the kind, never the name. */
export const FLEET_NAME_KINDS = [
  'project', 'programme', 'session', 'account', 'host', 'console', 'user', 'home', 'remote-owner', 'remote-repository',
  'branch',
] as const;
export type FleetNameKind = (typeof FLEET_NAME_KINDS)[number];
export interface FleetName { readonly kind: FleetNameKind; readonly name: string }

/** One hit of `fleetNameHits`: the kind and the index of the name in the caller's list. Never the name itself. */
export interface FleetNameHit { readonly kind: FleetNameKind; readonly index: number }

/** The classes the address classifier answers (C93; `decisionModel.ts#addressClassOf`). `global` is the only class a fetch
 *  may reach. `embedded-v4` is every IPv6 form that carries an IPv4 address (mapped, compatible, NAT64, 6to4, Teredo);
 *  `reserved` is every special-purpose range of the two address registries the other classes do not name; `unparsed` is
 *  anything the parsers refuse, a name included. */
export const ADDRESS_CLASSES = [
  'global', 'loopback', 'unspecified', 'private', 'shared', 'link-local', 'multicast', 'unique-local', 'embedded-v4',
  'reserved', 'unparsed',
] as const;
export type AddressClass = (typeof ADDRESS_CLASSES)[number];

/** The suffixes of a name no fetch reaches (C93): a local name has no public owner. */
export const RESEARCH_LOCAL_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa'] as const;

/** The query parameter names that carry a link's own access (C93): a signature, a token, an expiry of a signed link, a
 *  key. One closed list; compared case-folded. `RESEARCH_CREDENTIAL_PARAM_PREFIXES` names the signed-link families. */
export const RESEARCH_CREDENTIAL_PARAMS = [
  'token', 'access_token', 'id_token', 'refresh_token', 'auth', 'authorization', 'jwt', 'key', 'api_key', 'apikey', 'api-key',
  'secret', 'client_secret', 'password', 'passwd', 'pwd', 'session', 'sessionid', 'session_id', 'sid', 'sig', 'signature',
  'expires', 'expiry', 'exp', 'policy', 'key-pair-id', 'awsaccesskeyid', 'private_token', 'code', 'ticket', 'se', 'sp', 'sv',
  'sr', 'st', 'skoid', 'sktid', 'skt', 'ske', 'sks', 'skv',
] as const;
export const RESEARCH_CREDENTIAL_PARAM_PREFIXES = ['x-amz-', 'x-goog-', 'x-oss-', 'x-cos-'] as const;

/** Why a URL is refused (C93), one closed word each, for the research log (PR 3). The body hears `fetch-refused` alone. The
 *  first group is the URL's own (`fetchUrlVerdict`); the second needs its resolved addresses (`fetchTargetVerdict`). A list the
 *  caller could not read refuses with its own `-unmeasured` word, never reads as empty (fix round 1, C1). */
export const FETCH_URL_REASONS = [
  'bad-url', 'secret', 'scheme', 'port', 'user-part', 'bad-host', 'address-literal', 'local-name', 'refused-suffix',
  'console-hosts-unmeasured', 'console-host', 'blocklist-unmeasured', 'blocklist', 'overlord-only', 'private-name',
  'private-names-unreadable', 'fleet-names-unmeasured', 'fleet-name', 'credential-param',
] as const;
export const FETCH_ADDRESS_REASONS = [
  'own-unmeasured', 'own-name', 'no-address', 'unparsed-address', 'not-global', 'own-address',
] as const;
/** Why the lane refuses a fetch before its URL is read (C93, W2r PR 4): the console's sign-in is dark, read at every fetch. A
 *  log reason, never a word a door answers. */
export const FETCH_LANE_REASONS = ['sign-in-dark'] as const;
export type FetchUrlReason = (typeof FETCH_URL_REASONS)[number];
export type FetchRefusalReason = (typeof FETCH_LANE_REASONS)[number] | FetchUrlReason | (typeof FETCH_ADDRESS_REASONS)[number];

/** Why a fetch the rule allowed did not bring a page (W2r PR 4), one closed word each for the research log: the name did not
 *  resolve, the connection or its TLS failed, the whole fetch passed its 20 s, a sixth redirect, a redirect with no usable
 *  `Location`, a type or encoding the lane does not read, or the child process answered nothing it could read. */
export const FETCH_FAIL_REASONS = [
  'resolve-failed', 'connect-failed', 'tls-failed', 'timeout', 'redirects', 'bad-redirect', 'content-type', 'child-failed',
] as const;
export type FetchFailReason = (typeof FETCH_FAIL_REASONS)[number];

/** The media types a fetch reads (C93): HTML, plain text, Markdown and JSON, and any type with the `+json` suffix. */
export const RESEARCH_PAGE_TYPES = ['text/html', 'text/plain', 'text/markdown', 'text/x-markdown', 'application/json'] as const;
export const RESEARCH_PAGE_TYPE_SUFFIXES = ['+json'] as const;

/** The fetcher's one user agent (C93): it names the product and no operator, box or account. */
export const RESEARCH_FETCH_USER_AGENT = 'Overlord-research/1';

/** The one word the body hears for a refused target (C93). */
export const FETCH_REFUSED = 'fetch-refused' as const;

/** The question's four checks, and the seeds' address rule, in the order they run (C91). The verdict carries the check's
 *  own word for the log; the door answers `egress-refused` alone. */
export const RESEARCH_QUESTION_CHECKS = [
  'mask', 'overlord-only', 'private-name', 'private-names-unreadable', 'fleet-names-unmeasured', 'fleet-name', 'seed',
] as const;
export type ResearchQuestionCheck = (typeof RESEARCH_QUESTION_CHECKS)[number];

/** The one word every refusal of the question's checks answers (C91): `REFUSAL_STATUS`'s `egress-refused`, which a test
 *  holds equal. */
export const RESEARCH_EGRESS_REFUSED = 'egress-refused' as const;

/** Why a question fails its body shape (C91), for the log; the door answers its body-shape word. */
export const RESEARCH_QUESTION_MALFORMED = [
  'not-an-object', 'unknown-key', 'ask', 'fields', 'field', 'field-name', 'field-type', 'duplicate-field', 'options', 'seeds',
] as const;
export type ResearchQuestionMalformed = (typeof RESEARCH_QUESTION_MALFORMED)[number];

/** A declared field: its name, its type, and a `choice`'s options (absent on every other type). */
export interface ResearchField {
  readonly name: string;
  readonly type: ResearchFieldType;
  readonly options?: readonly string[];
}

/** The question the Overlord asks (C91): nothing else is sent. */
export interface ResearchQuestion {
  readonly ask: string;
  readonly fields: readonly ResearchField[];
  readonly seeds: readonly string[];
}

/** The body's own band (C92). */
export const RESEARCH_BANDS = ['low', 'medium', 'high'] as const;
export type ResearchBand = (typeof RESEARCH_BANDS)[number];

/** One source of a field: the page it read and the span it quotes. */
export interface ResearchSource { readonly url: string; readonly span: string }

/** One field of a record: a value of the field's type with its sources, or not found. Every value travels as its literal
 *  text (a `yes-no` value is `yes` or `no`). */
export type ResearchRecordField =
  | { readonly value: string; readonly sources: readonly ResearchSource[] }
  | { readonly notFound: true };

/** The record a body submits (C92). */
export interface ResearchRecord {
  readonly fields: Readonly<Record<string, ResearchRecordField>>;
  readonly band: ResearchBand;
}

/** Why a record is refused `record-malformed` (C92), one closed word each, for the log. */
export const RESEARCH_RECORD_MALFORMED = [
  'not-an-object', 'unknown-key', 'missing-field', 'undeclared-field', 'bad-field', 'bad-value', 'text-cap', 'sources-cap',
  'bad-source', 'span-cap', 'bad-band',
] as const;
export type ResearchRecordMalformed = (typeof RESEARCH_RECORD_MALFORMED)[number];

/** The one word a refused record answers (C92). */
export const RECORD_MALFORMED = 'record-malformed' as const;

/** The lists a `url` value's check reads that the caller could not read (fix round 2, F2): no fault of the body's, so a record
 *  with a `url` value under one answers `record-unmeasured` with that list's own word, never `record-malformed`'s `bad-value`.
 *  Each is `fetchUrlVerdict`'s own word. */
export const RESEARCH_RECORD_UNMEASURED = [
  'console-hosts-unmeasured', 'blocklist-unmeasured', 'private-names-unreadable', 'fleet-names-unmeasured',
] as const satisfies readonly FetchUrlReason[];
export type ResearchRecordUnmeasured = (typeof RESEARCH_RECORD_UNMEASURED)[number];

/** The one word a record answers when a list its check reads was not measured (fix round 2, F2). */
export const RECORD_UNMEASURED = 'record-unmeasured' as const;

/** Why a source the fetcher never served is dropped from a record (fix round 1, F3): its URL's own refusal, or its host flagged
 *  by the instruction check, since the Overlord reads that host. */
export const RESEARCH_SOURCE_HOST_INSTRUCTS = 'host-instructs' as const;
export type ResearchSourceDrop = FetchUrlReason | typeof RESEARCH_SOURCE_HOST_INSTRUCTS;

/** A span's word: `found` when it is an exact span, whitespace folded, of a page the fetcher served for the question. */
export const RESEARCH_SPAN_WORDS = ['found', 'unfound'] as const;
export type ResearchSpanWord = (typeof RESEARCH_SPAN_WORDS)[number];

/** A field's word (C92), computed by code, never the body's. A field with none carries `null`. */
export const RESEARCH_FIELD_WORDS = ['verified', 'corroborated', 'sourced'] as const;
export type ResearchFieldWord = (typeof RESEARCH_FIELD_WORDS)[number];

// ── The rows (Overlord W2r PR 3, C95; plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Task 1) ────────

/** A research question's states (C95's rows): `recorded` and `refused` are the shadow ask's (each terminal), `queued` the live
 *  ask's insert, then `running`, and the three ends. */
export const RESEARCH_STATES = ['recorded', 'refused', 'queued', 'running', 'answered', 'failed', 'withdrawn'] as const;
export type ResearchState = (typeof RESEARCH_STATES)[number];
export const isResearchState = (w: unknown): w is ResearchState => typeof w === 'string' && (RESEARCH_STATES as readonly string[]).includes(w);

/** The states a question is inserted at: `recorded` or `refused` in shadow, `queued` live. */
export const RESEARCH_INSERT_STATES = ['recorded', 'refused', 'queued'] as const satisfies readonly ResearchState[];
export type ResearchInsertState = (typeof RESEARCH_INSERT_STATES)[number];

/** The one table of moves (C95, `RESEARCH_MOVES`): a state with no move is terminal. Every writer of a question's state goes
 *  through it (`researchMoveVerdict`, and the store's `WHERE state IN (…)` built from it). */
export const RESEARCH_MOVES: Readonly<Record<ResearchState, readonly ResearchState[]>> = {
  recorded: [], refused: [], queued: ['running', 'withdrawn'], running: ['answered', 'failed', 'withdrawn'],
  answered: [], failed: [], withdrawn: [],
};

/** Why a question failed (C95): the deadline passed, the host's rules were not met, or every record was malformed. `failed`
 *  carries one; no other state carries any. */
export const RESEARCH_FAIL_CAUSES = ['deadline', 'host-unmet', 'record-malformed'] as const;
export type ResearchFailCause = (typeof RESEARCH_FAIL_CAUSES)[number];

/** How a question was asked: in shadow (recorded, nothing leaves) or live (a body runs). The row keeps the word. */
export const RESEARCH_MODES = ['shadow', 'live'] as const;
export type ResearchMode = (typeof RESEARCH_MODES)[number];

/** The ask door's answer in shadow (C95): an answer, never a refusal, with the question's id and nothing else. */
export const RESEARCH_SHADOW = 'research-shadow' as const;

/** The check word a throttled ask is recorded with: it ran no check, and it does not count toward the throttle. */
export const RESEARCH_THROTTLED = 'throttled' as const;
export type ResearchAskCheck = ResearchQuestionCheck | typeof RESEARCH_THROTTLED;

/** A seed's address verdict in shadow (D-9351): no name is resolved, because a lookup leaves the box. */
export const RESEARCH_ADDRESS_UNRESOLVED = 'unresolved' as const;

/** The verdicts a question is recorded with: the first refusal's check (null when every check passed), the refused seed's
 *  index and reason when the seed check refused, and the seeds' address verdict. Never a name. */
export interface ResearchVerdicts {
  readonly refused: ResearchAskCheck | null;
  readonly seed: { readonly index: number; readonly reason: FetchUrlReason } | null;
  readonly addresses: typeof RESEARCH_ADDRESS_UNRESOLVED;
}

/** The egress throttle's starting values (ruling 5; starred for the operator, a Settings row is PR 6's): at most `refusals`
 *  egress refusals in a rolling window of `windowMs`, across every egress door. A throttled ask does not count. */
export const EGRESS_THROTTLE = { refusals: 10, windowMs: 60 * 60_000 } as const;

/** The egress doors that count toward the throttle: the ask door now; W2's relay, answer, kickoff and brief doors join it when
 *  their routes are wired. */
export const EGRESS_DOORS = ['research'] as const;
export type EgressDoor = (typeof EGRESS_DOORS)[number];

/** How long an egress refusal's count row is kept: the window's need, with a day's margin. */
export const EGRESS_REFUSAL_KEEP_MS = 24 * 60 * 60_000;

/** Every word the research deciders in `server/src/coord` spell as a literal, from the lists above that declare them. The
 *  mail routes' code scan admits a quoted word of those modules through `isResearchWord`: each rides a verdict's reason for
 *  the research log or a door's one word, never a mail or run refusal. */
const RESEARCH_WORDS: ReadonlySet<string> = new Set<string>([
  ...RESEARCH_FIELD_TYPES, ...FLEET_NAME_KINDS, ...ADDRESS_CLASSES, ...FETCH_URL_REASONS, ...FETCH_ADDRESS_REASONS, FETCH_REFUSED,
  ...FETCH_LANE_REASONS, ...FETCH_FAIL_REASONS,
  ...RESEARCH_QUESTION_CHECKS, RESEARCH_EGRESS_REFUSED, ...RESEARCH_QUESTION_MALFORMED, ...RESEARCH_BANDS,
  ...RESEARCH_RECORD_MALFORMED, RECORD_MALFORMED, RECORD_UNMEASURED, RESEARCH_SOURCE_HOST_INSTRUCTS, ...RESEARCH_SPAN_WORDS, ...RESEARCH_FIELD_WORDS,
  ...RESEARCH_STATES, ...RESEARCH_FAIL_CAUSES, RESEARCH_SHADOW, RESEARCH_THROTTLED, RESEARCH_ADDRESS_UNRESOLVED,
]);
export const isResearchWord = (w: string): boolean => RESEARCH_WORDS.has(w);
