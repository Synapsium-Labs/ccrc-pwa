// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): the capture's decisions, the scrub, the once-only rule and
// what the door refuses before it takes the capture. The capture door (`routes.ts`) acts on them and decides nothing itself;
// `attachedCapture.ts` asks Linear; `attachedCaptureStore.ts` keeps the record.
//
// L1 POLICY: pure and total, no I/O.
//
// THE SCRUB. The scrubbed answer becomes a fixture of a public repository, so every real value in it is a deterministic
// stand-in inside one answer: the same real value always maps to the same stand-in, assigned in the order the capture meets them
// (the slots, then each slot's calls in order, a call's nodes before its body). Workspaces are `workspace-1`, `workspace-2`… (a
// workspace's URL key `workspace-1-key`); team keys `TEAM-A`, `TEAM-B`…; identifiers `TEAM-A-1`, `TEAM-A-2`… under their team's
// stand-in, in the issue identifier grammar the shaper accepts (`LINEAR_IDENTIFIER_SHAPE`, `ops.ts`: either case, underscores, a
// key of up to sixteen characters), whether or not a node named the team; the issues the nodes name `issue-1`, `issue-2`…; any
// other UUID `id-1`, `id-2`…. The project is `project-1` and its taker `session-1`. A string of a body is scrubbed in ONE pass of
// one pattern over the original string, so a stand-in is never scrubbed again (a team key `A` never eats the `A` of `TEAM-A`).
// Every known word is matched in either case (review 5767's F2): the shaper accepts a lower-case team key, so `eng` is the team
// `ENG`, and a URL key or an `owner/repo` written in another case is the same one. A team an identifier in the string names is
// known before that pass, so a bare key after it in the same string is a stand-in too. The
// pull request URLs of a repository MEASURED public stay as they are; any other repository (measured private, never measured, or
// only overridden public by the operator) has each `owner/repo` replaced by `owner-1/repo-1`….
//
// WHAT IS KEPT. A four-kind scrub cannot show free text clean, so free text is never kept. A success keeps its parsed nodes and
// the `data` member of its body: GraphQL answers in `data` exactly the fields the query selects (an issue's id, identifier and
// team key), and any other member Linear adds beside it is dropped. A failure keeps its word and `runCcrcOp`'s own fields, the
// HTTP status of the response when one arrived, and the GraphQL error codes its body named (`extensions.code`, each in a code's
// grammar, scrubbed, then cut to its bound): never a message, and never any other string of its body. Codes come from a 200 the
// table refused or a 4xx other than a 401, a 403 or a 429: `callLinear` hands back an `errors` body for those alone, and answers a
// rate limit (a 429, or a `RATELIMITED` code on any status), a 5xx, a 401 and a 403 by their status alone, with no body (review
// 5767's A2, review 5770's F2). A code holding a known word, whole or as
// underscore-separated segments, is that word's stand-in whole (`StandIns.code`, review 5770's F1).
//
// THE ONCE-ONLY RULE. The capture is taken once: a record that names one, finished or still being taken, refuses every later
// call `capture-taken`, naming when and by whom (the stand-in), and carrying the stored capture to a coordinator of the project it
// was taken for only. A capture whose every call failed is taken all the same: a second try is the operator's decision, not a
// retry. A record that cannot be read refuses `unavailable`, never a second capture over it.
import type { ProjectLinkingWire } from '../../../shared/api.js';
import type {
  AttachedCapture, AttachedCaptureBody, AttachedCaptureCall, AttachedCaptureNode, AttachedCaptureSlot,
} from '../../../shared/linking.js';
import { LINEAR_IDENTIFIER_SHAPE } from '../linear/ops.js';
import { routableSlots, type LinearRouteSlot } from '../linear/route.js';
import type { LinearStoreRead } from '../linear/store.js';

/** The capture before its scrub, as `attachedCapture.ts` returns it (declared here, by its consumer, so this file imports no L4). */
export interface RawCaptureInput {
  urls: readonly string[];
  slots: ReadonlyArray<{
    workspaceId: string; urlKey: string | null; teamKeys: readonly string[];
    calls: ReadonlyArray<{ url: string; outcome: RawCallOutcome }>;
  }>;
}
export type RawCallOutcome =
  | { ok: true; nodes: ReadonlyArray<{ issueId: string; identifier: string; teamKey: string }>; body?: unknown; status?: number }
  | {
    ok: false; word: string; retryAfterS?: number; from?: 'share' | 'linear'; maybeSent?: boolean; outsideTable?: true;
    body?: unknown; status?: number;
  };

/** The capture's project and taker: one capture per box, so one stand-in each. */
export const CAPTURE_PROJECT = 'project-1';
export const CAPTURE_BY = 'session-1';

/** The most error codes one failed call keeps, and the most characters of each, cut after its scrub. */
const ERROR_CODES_MAX = 10;
const ERROR_CODE_MAX = 64;
/** A GraphQL error code (`INPUT_ERROR`): anything else in `extensions.code` is not kept. */
const ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

const UUID = '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}';
/** The shaper's identifier grammar, unanchored: ONE definition (`LINEAR_IDENTIFIER_SHAPE`), so the scrub finds every identifier
 *  the table accepts and no third copy of the pattern can drift from it. */
const IDENTIFIER = LINEAR_IDENTIFIER_SHAPE.source.replace(/^\^/, '').replace(/\$$/, '');
/** A UUID or an identifier, each standing alone: the first two alternatives of the scrub's pattern, and the whole of the pass
 *  that meets a string's identifiers before it is scrubbed. */
const UUID_OR_IDENTIFIER = `(?<![0-9A-Za-z])(${UUID})(?![0-9A-Za-z])|(?<![A-Za-z0-9_-])(${IDENTIFIER})(?![A-Za-z0-9_-])`;
/** Read with `matchAll` only, which copies it, so its own `lastIndex` never moves. */
const UUID_OR_IDENTIFIER_RE = new RegExp(UUID_OR_IDENTIFIER, 'g');
const PULL_URL = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/([0-9]+)$/;
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** `A`…`Z`, then `AA`…: a team's letter by its order. */
const letters = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letters(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/** The stand-ins of one answer. One instance per scrub: nothing survives between two answers. */
class StandIns {
  private readonly workspaces = new Map<string, string>();
  private readonly urlKeys = new Map<string, string>();
  private readonly teams = new Map<string, string>();
  private readonly identifiers = new Map<string, string>();
  private readonly perTeam = new Map<string, number>();
  private readonly issues = new Map<string, string>();
  private readonly others = new Map<string, string>();
  private readonly slugs = new Map<string, number>();
  private pattern: RegExp | null = null;

  constructor(private readonly publicUrls: boolean) {}

  private static next(map: Map<string, string>, key: string, make: (n: number) => string): string {
    const had = map.get(key);
    if (had !== undefined) return had;
    const v = make(map.size + 1);
    map.set(key, v);
    return v;
  }

  /** A workspace; its URL key is a known word in either case (keyed in lower case). */
  workspace(id: string, urlKey: string | null): string {
    const w = StandIns.next(this.workspaces, id.toLowerCase(), (n) => `workspace-${n}`);
    const k = urlKey?.toLowerCase() ?? '';
    if (k !== '' && !this.urlKeys.has(k)) { this.urlKeys.set(k, `${w}-key`); this.pattern = null; }
    return w;
  }

  team(key: string): string {
    const k = key.toUpperCase();
    if (!this.teams.has(k)) this.pattern = null;
    return StandIns.next(this.teams, k, (n) => `TEAM-${letters(n - 1)}`);
  }

  /** An identifier, its team's stand-in and the next number under it; either case is one issue (`eng-12` is `ENG-12`). */
  identifier(id: string): string {
    const k = id.toUpperCase();
    const had = this.identifiers.get(k);
    if (had !== undefined) return had;
    const cut = k.lastIndexOf('-');
    const team = this.team(cut > 0 ? k.slice(0, cut) : k);
    const n = (this.perTeam.get(team) ?? 0) + 1;
    this.perTeam.set(team, n);
    const v = `${team}-${n}`;
    this.identifiers.set(k, v);
    return v;
  }

  /** An issue a node names; a UUID already met in a string keeps the stand-in it was given there. */
  issue(id: string): string {
    const k = id.toLowerCase();
    return this.others.get(k) ?? StandIns.next(this.issues, k, (n) => `issue-${n}`);
  }

  /** A UUID a string names: a known workspace or issue keeps its stand-in; any other is `id-N`. */
  private uuid(id: string): string {
    const k = id.toLowerCase();
    return this.workspaces.get(k) ?? this.issues.get(k) ?? StandIns.next(this.others, k, (n) => `id-${n}`);
  }

  /** A repository's number; `owner/repo` in any case is one repository (keyed in lower case). */
  private slug(owner: string, repo: string): number {
    const k = `${owner}/${repo}`.toLowerCase();
    const had = this.slugs.get(k);
    if (had !== undefined) return had;
    this.slugs.set(k, this.slugs.size + 1);
    this.pattern = null;
    return this.slugs.size;
  }

  /** A pull request URL as the answer carries it: itself for a repository measured public, its `owner/repo` a stand-in otherwise. */
  url(u: string): string {
    if (this.publicUrls) return u;
    const m = PULL_URL.exec(u);
    if (m === null) return this.text(u);
    const n = this.slug(m[1]!, m[2]!);
    return `https://github.com/owner-${n}/repo-${n}/pull/${m[3]!}`;
  }

  /** A string, every real value in it a stand-in, in ONE pass over the original string: a stand-in is never scrubbed again. The
   *  string's identifiers are met first (in the order the pass meets them), so a team one of them names is a known word for the
   *  whole pass, a bare key later in the same string included. */
  text(s: string): string {
    for (const m of s.matchAll(UUID_OR_IDENTIFIER_RE)) if (m[2] !== undefined) this.identifier(m[2]);
    this.pattern ??= this.build();
    return s.replace(this.pattern, (hit: string, uuid?: string, ident?: string) => {
      if (uuid !== undefined) return this.uuid(uuid);
      if (ident !== undefined) return this.identifier(ident);
      const k = hit.toLowerCase();
      const key = this.urlKeys.get(k);
      if (key !== undefined) return key;
      const slug = this.slugs.get(k);
      if (slug !== undefined) return `owner-${slug}/repo-${slug}`;
      return this.team(hit);
    });
  }

  /** A GraphQL error code (review 5770's F1). `_` is a word character, so `text`'s known-word border never falls inside a code: a
   *  code with a known word as one or more of its underscore-separated segments (`ENG_LIMIT`, `RATE_ENG_LIMIT`, `LIMIT_ENG`, team
   *  key `Eng`) is that word's stand-in whole, exactly as a code that is the word whole is in `text`, so nothing partial of the
   *  key survives. Any other code goes through `text`; a code's grammar holds no hyphen, so no UUID or identifier is in one. */
  code(c: string): string {
    const runs = `_${c.toLowerCase()}_`;
    const word = this.knownWords().find((w) => runs.includes(`_${w.toLowerCase()}_`));
    return this.text(word ?? c);
  }

  /** Every known word, longest first: the URL keys, the `owner/repo`s of a repository not measured public, and the team keys. */
  private knownWords(): string[] {
    return [...this.urlKeys.keys(), ...(this.publicUrls ? [] : [...this.slugs.keys()]), ...this.teams.keys()]
      .sort((a, b) => b.length - a.length);
  }

  private build(): RegExp {
    const words = this.knownWords().map(escape);
    // An identifier is tried first at each place, so a key followed by a hyphen and digits takes an identifier's stand-in (a URL
    // key shaped like one, letters then a hyphen and digits, does too: still a stand-in). A known word stands alone between
    // non-word characters; a hyphen may border it (`AAA-related`). The pattern ignores case: the UUID and identifier grammars
    // already take either case, and a known word is matched in any (`eng` is `ENG`), its stand-in looked up in the case it is
    // keyed in.
    const known = words.length === 0 ? '' : `|(?<![A-Za-z0-9_])(?:${words.join('|')})(?![A-Za-z0-9_])`;
    return new RegExp(`${UUID_OR_IDENTIFIER}${known}`, 'gi');
  }

  /** A body: every string scrubbed, the structure kept. */
  value(v: unknown): unknown {
    if (typeof v === 'string') return this.text(v);
    if (Array.isArray(v)) return v.map((x) => this.value(x));
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.value(x)]));
    return v;
  }
}

/** The GraphQL error codes a failure body named (`errors[].extensions.code`), each in a code's grammar, at most
 *  `ERROR_CODES_MAX`; null when it named none. Messages and every other string of the body are never read here. */
function errorCodes(body: unknown): string[] | null {
  if (!isObj(body) || !Array.isArray(body['errors'])) return null;
  const out = body['errors'].slice(0, ERROR_CODES_MAX)
    .map((e) => (isObj(e) && isObj(e['extensions']) ? e['extensions']['code'] : undefined))
    .filter((c): c is string => typeof c === 'string' && ERROR_CODE.test(c));
  return out.length === 0 ? null : out;
}

function scrubCall(s: StandIns, url: string, o: RawCallOutcome): AttachedCaptureCall {
  const u = s.url(url);
  if (o.ok) {
    const nodes: AttachedCaptureNode[] = o.nodes.map((n) => ({ issueId: s.issue(n.issueId), identifier: s.identifier(n.identifier), teamKey: s.team(n.teamKey) }));
    // The query's own selection only: `data`, never a member Linear adds beside it.
    return isObj(o.body) && 'data' in o.body ? { url: u, ok: true, nodes, body: { data: s.value(o.body['data']) } } : { url: u, ok: true, nodes };
  }
  const call: Extract<AttachedCaptureCall, { ok: false }> = { url: u, ok: false, word: o.word };
  if (o.retryAfterS !== undefined) call.retryAfterS = o.retryAfterS;
  if (o.from !== undefined) call.from = o.from;
  if (o.maybeSent !== undefined) call.maybeSent = o.maybeSent;
  if (o.outsideTable === true) call.outsideTable = true;
  if (o.status !== undefined) call.status = o.status;
  const codes = errorCodes(o.body);
  // Scrub first, then cut: a value the cut would split is already a stand-in.
  if (codes !== null) call.codes = codes.map((c) => s.code(c).slice(0, ERROR_CODE_MAX));
  return call;
}

/** The capture as it may be stored and answered: every real value a stand-in, and nothing free (see the file's head).
 *  Deterministic: the same input scrubs to the same answer. */
export function scrubAttachedCapture(raw: RawCaptureInput, meta: { at: number; publicUrls: boolean }): AttachedCapture {
  const s = new StandIns(meta.publicUrls);
  // Workspaces and the team keys each slot's key reaches first, in slot order, so the stand-ins follow the slots.
  const heads = raw.slots.map((slot) => ({ workspace: s.workspace(slot.workspaceId, slot.urlKey), teamKeys: slot.teamKeys.map((k) => s.team(k)) }));
  const urls = raw.urls.map((u) => s.url(u));
  const slots: AttachedCaptureSlot[] = raw.slots.map((slot, i) => ({
    ...heads[i]!, calls: slot.calls.map((c) => scrubCall(s, c.url, c.outcome)),
  }));
  return { project: CAPTURE_PROJECT, at: meta.at, by: CAPTURE_BY, urls, slots };
}

/** One grammar for all four body fields: letters, digits, `_` and `-`, at most 128 characters, so a name with a dot is refused
 *  here, by its shape (review 5767's A4). For `byId` and `byUuid` it is the linking doors' `IDENTITY_RE` (`policy.ts`,
 *  `routes.ts`). For `project` and `programme` it is stricter than those doors' project check, `isWsProject` (`shared/slug.ts`),
 *  which allows a dot (review 5770's F4): a project whose name has a dot cannot take the capture through this door. */
const NAME_RE = /^[A-Za-z0-9_-]{1,128}$/;
const BODY_KEYS = ['byId', 'byUuid', 'programme', 'project'] as const;

/** `POST /api/linking/attached-capture`'s body, closed: exactly `byId`, `byUuid`, `project` and `programme`, each a name. No URL
 *  and nothing else: the URLs are the server's own. */
export function parseAttachedCapture(v: unknown): { ok: true; value: AttachedCaptureBody } | { ok: false; field: string } {
  if (!isObj(v)) return { ok: false, field: 'body' };
  const extra = Object.keys(v).filter((k) => !(BODY_KEYS as readonly string[]).includes(k));
  if (extra.length > 0) return { ok: false, field: extra[0]! };
  for (const k of BODY_KEYS) if (typeof v[k] !== 'string' || !NAME_RE.test(v[k])) return { ok: false, field: k };
  return { ok: true, value: { byId: v['byId'] as string, byUuid: v['byUuid'] as string, project: v['project'] as string, programme: v['programme'] as string } };
}

/** Whether the capture's URLs stay as they are: only for a repository the visibility lane MEASURED public. The measurement, never
 *  the linking mode: an operator's override of `public` on a repository measured private or never measured does not count, so a
 *  repository nothing has shown to be public never has its name in a capture. */
export const urlsStayFor = (measured: ProjectLinkingWire['measured']): boolean =>
  measured.state === 'measured' && measured.visibility === 'public';

/** Who may take the capture for `project`: the coordinator the programme is bound to (`claimsProgramme`), of a programme homed
 *  in that project (`programHome`). Anything else is `not-your-programme` (a programme with no row, or none homed there,
 *  included); a read that threw is `run-unreadable`, never a pass and never "not yours", and its detail says so. */
export function captureOwnerVerdict(
  who: { byId: string; programme: string; project: string }, read: { coordinates: boolean; home: string | null } | 'unmeasured',
): { ok: true } | { ok: false; error: 'not-your-programme' | 'run-unreadable'; detail: string } {
  if (read === 'unmeasured') {
    return { ok: false, error: 'run-unreadable', detail: `the coordinator or the home of ${who.programme} could not be read; nothing was taken` };
  }
  return read.coordinates && read.home === who.project ? { ok: true }
    : { ok: false, error: 'not-your-programme', detail: `${who.byId} does not coordinate a programme homed in ${who.project} named ${who.programme}` };
}

/** What the store holds of the one capture (`attachedCaptureStore.ts`'s read): nothing, a capture being taken (or one a crash left
 *  half-written), a finished one, or a record it could not read. `projectKey` is the digest of the project it was taken for
 *  (`captureProjectKey`), never its name. */
export type CaptureRecordRead =
  | { kind: 'absent' }
  | { kind: 'taking'; at: number; projectKey: string }
  | { kind: 'taken'; at: number; projectKey: string; capture: AttachedCapture }
  | { kind: 'unreadable'; detail: string };

/** The exclusive create's answer (the store's, `attachedCaptureStore.ts`, declared here by its consumer): the record is this
 *  call's own, another call's was there (`taken`), or the create failed. */
export type CaptureReserveAnswer = 'reserved' | 'taken' | { failed: string };

/** What a refusal of the once-only rule carries on the wire beside its word. */
export type CaptureOnceExtra = { at?: number; by?: string; capture?: AttachedCapture; detail?: string };

/**
 * The once-only rule, asked twice: before the record is created, from the record read then, and after the exclusive create,
 * from the create's answer (`reserve`) and the record read after it. A capture may be taken only when none was: a record that
 * names one, finished or still being taken, is `capture-taken` with when and by whom (the stand-in), and the stored capture goes
 * back only to a caller asking for the project it was taken for (`projectKey`, the caller's own, compared with the record's). A
 * record that cannot be read is `unavailable`, before the create. After it: `reserved` goes on; `taken` is a race lost
 * (review 5767's A3), `capture-taken` whatever the re-read shows, carrying what it can show (nothing, when it shows no record);
 * a create that failed is `write-failed`, naming why.
 */
export function captureOnceVerdict(read: CaptureRecordRead, projectKey: string, reserve?: CaptureReserveAnswer):
  | { ok: true }
  | { ok: false; error: 'capture-taken' | 'unavailable' | 'write-failed'; extra: CaptureOnceExtra } {
  if (reserve === 'reserved') return { ok: true };
  if (reserve !== undefined && reserve !== 'taken') {
    return { ok: false, error: 'write-failed', extra: { detail: `the capture record could not be created (${reserve.failed})` } };
  }
  const lost = reserve === 'taken';
  switch (read.kind) {
    case 'absent': return lost ? { ok: false, error: 'capture-taken', extra: {} } : { ok: true };
    case 'taking': return { ok: false, error: 'capture-taken', extra: { at: read.at, by: CAPTURE_BY } };
    case 'taken': return read.projectKey === projectKey
      ? { ok: false, error: 'capture-taken', extra: { at: read.at, by: CAPTURE_BY, capture: read.capture } }
      : { ok: false, error: 'capture-taken', extra: { at: read.at, by: CAPTURE_BY } };
    default: return lost ? { ok: false, error: 'capture-taken', extra: {} } : { ok: false, error: 'unavailable', extra: { detail: read.detail } };
  }
}

/** Why the one rate service refused one slot's hold (`LinearRateService.hold`), declared here by its consumer. */
export interface CaptureHoldRefusal { ok: false; detail: 'linear' | 'workspace' | 'session'; retryAfterS: number }

const HOLD_DETAIL: Readonly<Record<CaptureHoldRefusal['detail'], string>> = {
  linear: 'a Linear workspace is closed after Linear\'s own rate limit',
  workspace: 'a Linear workspace\'s calls are short of the calls the capture needs',
  session: 'the session\'s Linear calls are spent',
};

/**
 * The grant of the capture's calls (review 5767's A5), from each slot's hold, taken before the record is created: every slot's
 * calls granted goes on, each slot with its taker; any slot refused is `rate-limited` with the longest wait and the reason of the
 * slot that waits longest, and the door then releases every hold and creates nothing, so the one capture is never spent on
 * answers the share refused. Generic over the slot and the taker, which this file never looks into.
 */
export function captureGrantVerdict<S, T>(holds: ReadonlyArray<{ slot: S; hold: { ok: true; taker: T } | CaptureHoldRefusal }>):
  | { ok: true; held: Array<{ slot: S; rate: T }> }
  | { ok: false; error: 'rate-limited'; extra: { retryAfterS: number; detail: string } } {
  let worst: CaptureHoldRefusal | null = null;
  const held: Array<{ slot: S; rate: T }> = [];
  for (const { slot, hold } of holds) {
    if (hold.ok) held.push({ slot, rate: hold.taker });
    else if (worst === null || hold.retryAfterS > worst.retryAfterS) worst = hold;
  }
  if (worst === null) return { ok: true, held };
  return { ok: false, error: 'rate-limited', extra: { retryAfterS: worst.retryAfterS, detail: `${HOLD_DETAIL[worst.detail]}; nothing was taken` } };
}

/** Whether the capture can be taken now, from what the door read before it creates the record: the pull request sweep's URLs
 *  (null: none read), the project's linking reading (`'unmeasured'`: the read threw, told apart from a repository never measured),
 *  the Linear store (null: the read threw) and the Linear call deps (null: this server built no Linear services). Every refusal
 *  here comes before the record exists, so none uses up the capture. Generic over the deps, which this file never looks into. */
export function captureReadyVerdict<D>(read: {
  urls: readonly string[] | null; measured: ProjectLinkingWire['measured'] | 'unmeasured'; store: LinearStoreRead | null; call: D | null;
}):
  | { ok: true; urls: string[]; slots: LinearRouteSlot[]; call: D; publicUrls: boolean }
  | { ok: false; error: 'no-urls' | 'unavailable' | 'not-configured'; detail: string } {
  if (read.urls === null || read.urls.length === 0) {
    return { ok: false, error: 'no-urls', detail: 'the pull request sweep has read no merged pull request of this project' };
  }
  if (read.measured === 'unmeasured') return { ok: false, error: 'unavailable', detail: 'the project\'s linking reading could not be read' };
  if (read.store === null || read.store.kind !== 'listed') return { ok: false, error: 'unavailable', detail: 'the Linear store could not be read' };
  const slots = routableSlots(read.store);
  if (slots.length === 0) return { ok: false, error: 'not-configured', detail: 'no Linear workspace is connected' };
  if (read.call === null) return { ok: false, error: 'unavailable', detail: 'this server has no Linear services' };
  return { ok: true, urls: [...read.urls], slots, call: read.call, publicUrls: urlsStayFor(read.measured) };
}
