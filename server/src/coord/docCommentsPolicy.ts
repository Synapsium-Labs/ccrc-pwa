// L1 policy, context Coordination (C5): who owns a document, and who receives a comment on it (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5; plan SC1.3). Pure: no I/O, no clock, no registry
// read. The facts come from `docCommentsStore.ts#ownerFactsOf` (L3) and one registry reading the route makes (L4).
//
// Each filter has ONE home (plan, the review's A5):
//   * `tiesOf`        which ties a document asks: the run tie on a branch view only (a branch other than the project's
//                     resolved default), the spec tie for the `specs` section only;
//   * the store's SQL the run tie's open (non-terminal) and not-in-place runs (D-9220: only a branch the server's dispatch
//                     minted is ownership evidence), and the spec tie's byte-for-byte `specPath` and `homeProject`;
//   * `ownerOf`       the candidates, live, ambiguity over distinct live programmes, and the order of the non-live words;
//   * `recipientOf`   the uuid rule, through `coordinatorLineOf` (`shared/programmeLifecycle.ts`), never a second copy.
// `defaultBranchOf` reads the project's resolved default from the server's own read of the Docs index (`docs-index`'s
// `default.name`), never from a client; anything it cannot read is unmeasured, and the route answers `owner-unmeasured`.
//
// SC2 (spec §6, §9; plan SC2.3, SC2.5), one home each as well:
//   * `parseSendBody`  the send's path check, before any read; `parseListQuery` the console list's query;
//   * `replayVerdict`  the replay: the same comment by place, committed pin (a draft's derived with no read), lines and text
//                      digest, never by the actor (S9); for an erased row, the key alone suffices after the door parses the
//                      body and admits its text;
//   * `ownerChanged`   whether the owner or its binding moved between the slow reads and the transaction;
//   * `countsVerdict`  the two counts of §9; `docCommentStateOf` a state from its times; `eraseDue` the retention clock.
import {
  DOC_COMMENT_LIST_DEFAULT, DOC_COMMENT_LIST_MAX, DOC_COMMENT_OPEN_PER_PROGRAMME_MAX, DOC_COMMENT_PER_HOUR_MAX,
  DOC_COMMENT_REQUEST_ID_RE, DOC_COMMENT_RETENTION_MS, committedPinOf, type DocCommentCoordRow, type DocCommentReceipt,
  type DocCommentRecord, type DocCommentSendAsk, type DocCommentState, type DocCommittedPin, type DocSectionLines,
} from '../../../shared/docComments.js';
import {
  DOCS_PIN_KEYS, docRepoPath, docSectionTakesComments, isDocsBareRef, isDocsProject, isDocsRelPath, isDocsSection, type DocPin,
  type DocSectionSlug, type DocsIndexOk,
} from '../../../shared/docs.js';
import { parseFilePin } from '../docs/policy.js';
import {
  coordinatorLineOf, isEnded, lifecycleOf, type CoordinatorBinding, type CoordinatorRegistryReading, type ProgrammeDoorRefusal,
  type ProgrammeLifecycle, type ProgrammeRunFacts,
} from '../../../shared/programmeLifecycle.js';
import type { DocCommentRefusal } from '../../../shared/refusal.js';
import { isProgramSlug } from '../../../shared/ledgers.js';

/** What the owner read is asked: the document's place, the pin's branch (null when the pin names none), and the
 *  project's resolved default branch (measured before the read; the route answers `owner-unmeasured` without one). */
export interface DocOwnerQuery {
  readonly project: string;
  readonly section: DocSectionSlug;
  readonly path: string;
  readonly branch: string | null;
  readonly defaultBranch: string;
}

/** The ties a document asks: a branch for the run tie (null: none), a repository path for the spec tie (null: none). */
export interface DocTies {
  readonly runBranch: string | null;
  readonly specPath: string | null;
}

/** Spec §5: the run tie applies on a branch view only, and the spec tie to the `specs` section only. */
export function tiesOf(q: DocOwnerQuery): DocTies {
  return {
    runBranch: q.branch !== null && q.branch !== q.defaultBranch ? q.branch : null,
    specPath: q.section === 'specs' ? docRepoPath('specs', q.path) : null,
  };
}

/** One candidate programme's facts, as `lifecycleOf` and `coordinatorLineOf` read them. */
export interface DocOwnerCandidate {
  readonly slug: string;
  readonly state: string;
  readonly placeholder: string | null;
  readonly runs: ProgrammeRunFacts;
  readonly binding: CoordinatorBinding;
}

/** The owner read's answer: the programmes each tie names (distinct, sorted) and every named programme's facts; or a
 *  store that could not be read (doubt, never absence). */
export type DocOwnerFacts =
  | { readonly ok: true; readonly runTie: readonly string[]; readonly specTie: readonly string[]; readonly programmes: readonly DocOwnerCandidate[] }
  | { readonly ok: false };

/** The words the owner decision answers; each keeps its one status in `shared/refusal.ts`. */
export type DocOwnerRefusal =
  | Extract<DocCommentRefusal, 'document-unowned' | 'owner-ambiguous' | 'owner-unmeasured'>
  | Extract<ProgrammeDoorRefusal, 'programme-unknown' | 'programme-provisional'>
  | 'programme-ended';

export type DocOwner =
  | { readonly ok: true; readonly programme: string; readonly binding: CoordinatorBinding }
  | { readonly ok: false; readonly why: Exclude<DocOwnerRefusal, 'owner-ambiguous'> }
  | { readonly ok: false; readonly why: 'owner-ambiguous'; readonly programmes: readonly string[] };

const LIVE: ReadonlySet<ProgrammeLifecycle> = new Set(['open', 'active', 'idle', 'paused']);
const ENDED: ReadonlySet<ProgrammeLifecycle> = new Set(['done', 'abandoned']);

/** A real programme (no placeholder) whose shown lifecycle is Open, Active, Idle or Paused. */
const isLive = (c: DocOwnerCandidate): boolean =>
  c.placeholder === null && LIVE.has(lifecycleOf(c.state, c.placeholder, c.runs) as ProgrammeLifecycle);

/** Spec §5's one rule. The candidates are the run tie's programmes; when it names none (or was not asked), the spec tie's.
 *  Among them only live ones count: one is the owner, two or more are ambiguous; with none live, the first word that
 *  applies, ended before unknown before provisional; with no candidate at all, no programme owns the document. */
export function ownerOf(facts: DocOwnerFacts): DocOwner {
  if (!facts.ok) return { ok: false, why: 'owner-unmeasured' };
  const names = facts.runTie.length > 0 ? facts.runTie : facts.specTie;
  const bySlug = new Map(facts.programmes.map((p) => [p.slug, p]));
  const candidates = names.map((n) => bySlug.get(n)).filter((c): c is DocOwnerCandidate => c !== undefined);
  if (candidates.length !== names.length) return { ok: false, why: 'owner-unmeasured' };
  const live = candidates.filter(isLive);
  if (live.length === 1) return { ok: true, programme: live[0]!.slug, binding: live[0]!.binding };
  if (live.length > 1) return { ok: false, why: 'owner-ambiguous', programmes: live.map((c) => c.slug).sort() };
  if (candidates.length === 0) return { ok: false, why: 'document-unowned' };
  const shown = candidates.map((c) => (c.placeholder === null ? lifecycleOf(c.state, c.placeholder, c.runs) : null));
  if (shown.some((s) => s !== null && ENDED.has(s))) return { ok: false, why: 'programme-ended' };
  if (shown.some((s) => s === 'unknown')) return { ok: false, why: 'programme-unknown' };
  return { ok: false, why: 'programme-provisional' };
}

/** Who receives a comment on a document the live programme owns (spec §5's coordinator table), from one registry reading
 *  of its bound session. `coordinatorLineOf` decides: `led` delivers, with the uuid the registry read; `no-coordinator`
 *  and `unmeasured` refuse, never folded into each other. */
export type DocRecipient =
  | { readonly ok: true; readonly session: string; readonly uuid: string }
  | { readonly ok: false; readonly why: Extract<DocCommentRefusal, 'coordinator-unmeasured'> | Extract<ProgrammeDoorRefusal, 'no-coordinator'> };

export function recipientOf(owner: Extract<DocOwner, { ok: true }>, reading: CoordinatorRegistryReading): DocRecipient {
  const line = coordinatorLineOf(owner.binding, reading);
  if (line === 'unmeasured') return { ok: false, why: 'coordinator-unmeasured' };
  if (line === 'no-coordinator') return { ok: false, why: 'no-coordinator' };
  // `led` holds only for a present reading with a readable uuid and a bound session.
  if (reading.kind !== 'present' || reading.uuid === null || owner.binding.session === null) return { ok: false, why: 'coordinator-unmeasured' };
  return { ok: true, session: owner.binding.session, uuid: reading.uuid };
}

/** The destination read's query as Fastify hands it over (an own key per name, an array for a repeated key). */
export type DocDestinationQuery = Readonly<Record<string, unknown>>;

/** The four keys the destination read takes. No other key is read, so no recipient can come from the query (T3). */
const DESTINATION_KEYS: readonly string[] = ['project', 'section', 'path', 'branch'];

/** The path check (spec §4's table, §5's preview), before any read: every key known and a single string; the project, the
 *  section and the path admitted by the Docs reader's own grammar; the branch, when given, a bare branch name; then a section
 *  that takes no section comments (`docSectionTakesComments`: the programmes folder, spec 2026-12-03 N16) is
 *  `section-no-comments`; then a path not ending in `.md` is `not-markdown`. A malformed query is `bad-request`. No branch
 *  means no run tie is asked. */
export function parseDestinationQuery(query: DocDestinationQuery):
  | { readonly ok: true; readonly project: string; readonly section: DocSectionSlug; readonly path: string; readonly branch: string | null }
  | { readonly ok: false; readonly why: Extract<DocCommentRefusal, 'not-markdown' | 'section-no-comments'> | 'bad-request' } {
  const keys = Object.keys(query);
  if (keys.some((k) => !DESTINATION_KEYS.includes(k))) return { ok: false, why: 'bad-request' };
  const { project, section, path, branch } = query;
  if (typeof project !== 'string' || !isDocsProject(project)) return { ok: false, why: 'bad-request' };
  if (typeof section !== 'string' || !isDocsSection(section)) return { ok: false, why: 'bad-request' };
  if (typeof path !== 'string' || !isDocsRelPath(path)) return { ok: false, why: 'bad-request' };
  if (branch !== undefined && (typeof branch !== 'string' || !isDocsBareRef(branch))) return { ok: false, why: 'bad-request' };
  if (!docSectionTakesComments(section)) return { ok: false, why: 'section-no-comments' };
  if (!path.endsWith('.md')) return { ok: false, why: 'not-markdown' };
  return { ok: true, project, section, path, branch: typeof branch === 'string' ? branch : null };
}

// ===== SC2: the send's deciders (spec §5's Figure 1, §6; plan SC2.3, SC2.5) =====

/** The send's six keys. Nothing else is read, so no recipient can come from the body (T3). */
const SEND_KEYS: readonly string[] = ['requestId', 'project', 'pin', 'section', 'expect', 'text'];
/** A pin's keys: its kind, the file read's pin keys, and its place. A draft the listing could not fingerprint (`stat`) has no
 *  `fp` and is no pin a comment can name. */
const PIN_KEYS: readonly string[] = ['kind', ...DOCS_PIN_KEYS, 'section', 'path'];

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === 'object' && v !== null && !Array.isArray(v);
const onlyKeys = (r: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean =>
  Object.keys(r).every((k) => keys.includes(k)) && keys.every((k) => Object.hasOwn(r, k));
const isLineNumber = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 200;

/** The send's body, parsed (Figure 1's path check, before any read): `bad-request` for a body that is not exactly the six
 *  keys, a project or a pin the Docs reader's own grammar refuses (the file read's `parseFilePin`, its kind the kind its keys
 *  name), section lines that are not three positive integers, an `expect` that is not two names, a `requestId` outside
 *  `DOC_COMMENT_REQUEST_ID_RE`, or a text that is not a string; then a pin whose section takes no section comments is
 *  `section-no-comments` (asked once, of the parsed pin's section: spec 2026-12-03 N16); then a path not ending in `.md` is
 *  `not-markdown`. The text is handed on as sent: the text rule comes next, and is `admitNoteText`'s. */
export function parseSendBody(body: unknown):
  | { readonly ok: true; readonly ask: DocCommentSendAsk }
  | { readonly ok: false; readonly why: Extract<DocCommentRefusal, 'not-markdown' | 'section-no-comments'> | 'bad-request' } {
  const bad = { ok: false, why: 'bad-request' } as const;
  if (!isRecord(body) || !onlyKeys(body, SEND_KEYS)) return bad;
  const { requestId, project, pin, section, expect, text } = body;
  if (typeof project !== 'string' || !isDocsProject(project)) return bad;
  if (!isRecord(pin) || !Object.keys(pin).every((k) => PIN_KEYS.includes(k))) return bad;
  const parsed = parseFilePin(pin);
  if (!parsed.ok || parsed.pin.kind !== pin['kind']) return bad;
  if (!isRecord(section) || !onlyKeys(section, ['line', 'lineEnd', 'level'])) return bad;
  const { line, lineEnd, level } = section;
  if (!isLineNumber(line) || !isLineNumber(lineEnd) || !isLineNumber(level) || level > 6) return bad;
  if (!isRecord(expect) || !onlyKeys(expect, ['programme', 'coordinator'])) return bad;
  if (!isName(expect['programme']) || !isName(expect['coordinator'])) return bad;
  if (typeof requestId !== 'string' || !DOC_COMMENT_REQUEST_ID_RE.test(requestId)) return bad;
  if (typeof text !== 'string') return bad;
  if (!docSectionTakesComments(parsed.pin.section)) return { ok: false, why: 'section-no-comments' };
  if (!parsed.pin.path.endsWith('.md')) return { ok: false, why: 'not-markdown' };
  return {
    ok: true,
    ask: { requestId, project, pin: parsed.pin, section: { line, lineEnd, level }, text,
      expect: { programme: expect['programme'] as string, coordinator: expect['coordinator'] as string } },
  };
}

/** What a stored comment's replay is compared on: its place, its committed pin, its lines and its text digest, and whether
 *  it has been erased. `actor` is carried and NEVER compared: the key is `requestId` alone (S9), so a retry after a re-sign-in
 *  (a new actor) is the same comment. */
export interface DocCommentKeyRow {
  readonly id: number;
  readonly project: string;
  readonly pin: DocCommittedPin;
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
  readonly textDigest: string | null;
  readonly actor: string;
  readonly program: string;
  readonly sentTo: string;
  readonly at: number;
  readonly erasedAt: number | null;
}

/** The request the replay is asked about: its place, the pin as sent, its lines, its actor and its text digest. */
export interface DocCommentKeyAsk {
  readonly project: string;
  readonly pin: DocPin;
  readonly section: DocSectionLines;
  readonly actor: string;
  readonly textDigest: string;
}

/** Spec §6's replay, after the door has parsed the body and admitted its text. No stored row: a new comment. An erased row:
 *  its receipt, without comparing content. Otherwise the request is the same comment, and answers the first receipt, only
 *  when its project, its COMMITTED pin (a draft request's derived with no read, `committedPinOf`), its lines and its text
 *  digest all equal the row's; anything else is `key-conflict` (K6). */
export function replayVerdict(row: DocCommentKeyRow | null, ask: DocCommentKeyAsk): 'new' | 'replay' | 'key-conflict' {
  if (row === null) return 'new';
  if (row.erasedAt !== null) return 'replay';
  const pin = committedPinOf(ask.pin);
  const same = row.project === ask.project
    && row.pin.commit === pin.commit && row.pin.servedRef === pin.servedRef
    && row.pin.section === pin.section && row.pin.path === pin.path
    && row.line === ask.section.line && row.lineEnd === ask.section.lineEnd && row.level === ask.section.level
    && row.textDigest === ask.textDigest;
  return same ? 'replay' : 'key-conflict';
}

/** The first receipt again, from a stored row (`replay: true`). */
export function receiptOf(row: Pick<DocCommentKeyRow, 'id' | 'program' | 'sentTo' | 'at'>, replay: boolean): DocCommentReceipt {
  return { ok: true, id: row.id, programme: row.program, sentTo: row.sentTo, at: row.at, replay };
}

/** Did the owner move between the slow reads and the transaction (spec §6's step 2)? The owner the transaction re-reads must be
 *  the same programme with the same binding, session and stored uuid, as the one the slow reads decided on. */
export function ownerChanged(before: { readonly programme: string; readonly binding: CoordinatorBinding }, after: DocOwner): boolean {
  if (!after.ok) return true;
  return after.programme !== before.programme
    || after.binding.session !== before.binding.session || after.binding.uuid !== before.binding.uuid;
}

/** The two counts a send is held to (spec §9): comments of the programme not yet answered (Read ones included, erased ones
 *  not), and comments accepted on this console in the last hour. */
export interface DocCommentCounts { readonly open: number; readonly lastHour: number }

export function countsVerdict(c: DocCommentCounts): { readonly ok: true } | { readonly ok: false; readonly why: 'too-many' } {
  if (c.open >= DOC_COMMENT_OPEN_PER_PROGRAMME_MAX || c.lastHour >= DOC_COMMENT_PER_HOUR_MAX) return { ok: false, why: 'too-many' };
  return { ok: true };
}

/** A comment's state, from its times (spec §3): Answered once answered, Read once read, else Queued. */
export function docCommentStateOf(t: { readonly readAt: number | null; readonly answeredAt: number | null }): DocCommentState {
  if (t.answeredAt !== null) return 'answered';
  return t.readAt !== null ? 'read' : 'queued';
}

/** What the erase decides on, for one stored comment: whether it still holds words (its text, its answer or either digest),
 *  when it was answered, and its programme's stored state and end time (null when the programme has no row). */
export interface DocCommentEraseFacts {
  readonly hasWords: boolean;
  readonly answeredAt: number | null;
  readonly programme: { readonly state: string; readonly planEndAt: number | null } | null;
}

/** Spec §9's retention (the recommended default), clocked on `answeredAt`, or for an unanswered comment on its programme's
 *  `planEndAt`: due once that time is `DOC_COMMENT_RETENTION_MS` past. An unanswered comment of a programme that has not ended,
 *  of one ended with no `planEndAt` (an older end the lifecycle migration kept), or of a programme with no row has no clock and
 *  is never erased by age; a reopen clears `planEndAt`, so a pending erase stops. A row with no words left has nothing to erase;
 *  a restored row whose words came back is due again. */
export function eraseDue(row: DocCommentEraseFacts, now: number): boolean {
  if (!row.hasWords) return false;
  if (row.answeredAt !== null) return now - row.answeredAt >= DOC_COMMENT_RETENTION_MS;
  const p = row.programme;
  if (p === null || !isEnded(p.state) || p.planEndAt === null) return false;
  return now - p.planEndAt >= DOC_COMMENT_RETENTION_MS;
}

/** The console list's query (`GET /api/doc-comments`): every key optional; `project`, `section` and `path` filter by place
 *  (a section or a path needs the keys before it), `before` is the last id of the page before, `limit` 1 to
 *  `DOC_COMMENT_LIST_MAX`. Any other key, a repeated key or a malformed value is `bad-request`. */
export interface DocCommentListQuery {
  readonly project: string | null;
  readonly section: DocSectionSlug | null;
  readonly path: string | null;
  readonly before: number | null;
  readonly limit: number;
}

const LIST_KEYS: readonly string[] = ['project', 'section', 'path', 'before', 'limit'];
const COUNT_RE = /^[1-9][0-9]{0,15}$/;

export function parseListQuery(query: DocDestinationQuery):
  { readonly ok: true; readonly q: DocCommentListQuery } | { readonly ok: false; readonly why: 'bad-request' } {
  const bad = { ok: false, why: 'bad-request' } as const;
  if (Object.keys(query).some((k) => !LIST_KEYS.includes(k))) return bad;
  const { project, section, path, before, limit } = query;
  for (const v of [project, section, path, before, limit]) if (v !== undefined && typeof v !== 'string') return bad;
  if (project !== undefined && !isDocsProject(project as string)) return bad;
  if (section !== undefined && (project === undefined || !isDocsSection(section as string))) return bad;
  if (path !== undefined && (section === undefined || !isDocsRelPath(path as string))) return bad;
  if (before !== undefined && !COUNT_RE.test(before as string)) return bad;
  if (limit !== undefined && (!COUNT_RE.test(limit as string) || Number(limit) > DOC_COMMENT_LIST_MAX)) return bad;
  return {
    ok: true,
    q: {
      project: (project as string | undefined) ?? null, section: (section as DocSectionSlug | undefined) ?? null,
      path: (path as string | undefined) ?? null, before: before === undefined ? null : Number(before),
      limit: limit === undefined ? DOC_COMMENT_LIST_DEFAULT : Number(limit),
    },
  };
}

/** The project's resolved default branch from the Docs index the server read itself: the one `ready` row of the project
 *  with a `default`. A failed read, no row, two rows, a row in another state or a row with no default is unmeasured. */
export function defaultBranchOf(index: { readonly ok: true; readonly answer: DocsIndexOk } | { readonly ok: false }, project: string):
  { readonly ok: true; readonly name: string } | { readonly ok: false } {
  if (!index.ok) return { ok: false };
  const rows = index.answer.projects.filter((r) => r.project === project);
  if (rows.length !== 1) return { ok: false };
  const row = rows[0]!;
  if (row.state !== 'ready' || row.default === undefined || row.default.name === '') return { ok: false };
  return { ok: true, name: row.default.name };
}

// ===== SC3: the coordinator's side (spec §7, §10; plan SC3.1 to SC3.4) =====
//   * `parseCommentId`, `parseCoordCaller`  a door's id and the caller's pair, before any read;
//   * `answerVerdict`   the answer's one rule: the first answer is stored, the same answer replays, another is refused, and an
//                       erased comment never answered is `gone` (D-9284);
//   * `readStampDue`    the read's Read stamp: once, and never on a comment whose words were erased (D-9284);
//   * `renotifyVerdict` Notify's: an unknown id, a comment already Read or answered, a replay to the same incarnation;
//   * `coordRowOf`, `recordOf`  what the coordinator is shown, with no words and no label outside the envelope.

/** One detail for every `comment-not-yours` (spec §7): a missing comment, another programme's, one of a programme the caller no
 *  longer leads, and a slug it does not lead all read the same, so the answer tells a caller nothing about another programme. */
export const DOC_COMMENT_NOT_YOURS_DETAIL = 'no comment of a programme you lead has this id';

/** A door's `:id`: a positive decimal integer with no leading zero, or null. */
export function parseCommentId(raw: unknown): number | null {
  return typeof raw === 'string' && COUNT_RE.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
}

const CALLER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

/** The caller's attributed pair (`byId`, `byUuid`), from a list's query or a body: two non-empty strings of the registry's
 *  alphabet, or null. Attribution itself is the lane's check, after this. */
export function parseCoordCaller(raw: unknown): { readonly byId: string; readonly byUuid: string } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { byId, byUuid } = raw as Record<string, unknown>;
  return typeof byId === 'string' && CALLER_RE.test(byId) && typeof byUuid === 'string' && CALLER_RE.test(byUuid)
    ? { byId, byUuid } : null;
}

/** The list door's programme slug (review 4591 F2): the one programme slug grammar, asked of the shared predicate
 *  `isProgramSlug` (shared/ledgers.ts: `shapeProgramSlug`'s letters, digits, `_` and `-`, at most `PROGRAM_SLUG_MAX_CHARS`,
 *  held exactly), so a slug the grammar would trim is not this slug. Null: refused. */
export function parseProgrammeSlug(raw: unknown): string | null {
  return isProgramSlug(raw) ? raw : null;
}

/** The facts the answer rule reads off a stored comment. */
export interface DocCommentAnswerFacts {
  readonly answeredAt: number | null;
  readonly answerDigest: string | null;
  readonly erasedAt: number | null;
}

/** Spec §7's answer rule. An unanswered comment takes the answer, unless its words were erased: then nobody can read what it
 *  would answer, so it is refused `gone` (review 4591 F8b, D-9284), and nothing is written or raised. An answered one replays
 *  the same answer (by its digest) and refuses another (`already-answered`). An answered comment whose words were erased has no
 *  digest left to compare, so any answer replays: the first answer stands, nothing is written and nothing is raised (the send's
 *  erased-key rule, §6). Asked only after the caller's ownership of the comment's programme passed, so `gone` never tells a
 *  caller who does not lead it that the comment exists. */
export function answerVerdict(row: DocCommentAnswerFacts, digest: string): 'answer' | 'gone' | 'replay' | 'already-answered' {
  if (row.answeredAt === null) return row.erasedAt === null ? 'answer' : 'gone';
  if (row.erasedAt !== null || row.answerDigest === digest) return 'replay';
  return 'already-answered';
}

/** The one detail of `gone` on the answer door (D-9284): server words, no word of the comment or the answer. */
export const DOC_COMMENT_GONE_DETAIL = 'its words were erased before it was answered, so it takes no answer; nothing was stored';

/** Spec §7's Read stamp: the read door records Read only while unset and only while the comment still holds its words (review
 *  4591 F8b, D-9284). An erased comment's envelope carries no words, so reading it is not the leading coordinator receiving
 *  them, and its times stay as they are. */
export function readStampDue(row: { readonly readAt: number | null; readonly erasedAt: number | null }): boolean {
  return row.readAt === null && row.erasedAt === null;
}

/** The facts Notify reads off a stored comment (null: no such comment). */
export interface DocCommentNotifyFacts {
  readonly id: number;
  readonly program: string;
  readonly readAt: number | null;
  readonly answeredAt: number | null;
  readonly erasedAt: number | null;
  readonly sentTo: string;
  readonly sentToUuid: string;
  readonly notifiedAt: number;
}

/** Notify's first question, asked before the slow reads: an unknown id is `not-found`; a comment already Read (or answered,
 *  which stamps Read) is `not-queued`, and so is one whose words were erased (D-9284, review 4781 F1): a read of it stamps
 *  nothing, so without this Notify would stay open and queue a notice for words nobody can read. */
export function queuedVerdict(row: Pick<DocCommentNotifyFacts, 'readAt' | 'answeredAt' | 'erasedAt'> | null):
  'not-found' | 'not-queued' | 'queued' {
  if (row === null) return 'not-found';
  return row.readAt !== null || row.answeredAt !== null || row.erasedAt !== null ? 'not-queued' : 'queued';
}

/** Spec §7's Notify rule, asked again inside its transaction: `queuedVerdict`, then a comment whose notice already went to this
 *  session and uuid (one incarnation) replays with no mail; anything else notifies the current coordinator once. */
export function renotifyVerdict(row: DocCommentNotifyFacts | null, to: { readonly session: string; readonly uuid: string }):
  'not-found' | 'not-queued' | 'replay' | 'notify' {
  const q = queuedVerdict(row);
  if (q !== 'queued') return q;
  return row!.sentTo === to.session && row!.sentToUuid === to.uuid ? 'replay' : 'notify';
}

/** One stored comment as the coordinator's doors read it (`docCommentsStore.ts#coordCommentOf`). `text`, `label` and `answer`
 *  reach the envelope alone; `signIn` is the sign-in's hash, never the actor. */
export interface DocCommentCoordFacts {
  readonly id: number; readonly program: string; readonly project: string; readonly pin: DocCommittedPin;
  readonly line: number; readonly lineEnd: number; readonly level: number; readonly label: string;
  readonly text: string | null; readonly signIn: string; readonly sentTo: string; readonly notifiedAt: number;
  readonly at: number; readonly readAt: number | null; readonly answeredAt: number | null; readonly erasedAt: number | null;
}

/** The read door's record: the comment's facts with no words, no label and no answer. */
export function recordOf(f: DocCommentCoordFacts): DocCommentRecord {
  return {
    id: f.id, programme: f.program, project: f.project, pin: f.pin, line: f.line, lineEnd: f.lineEnd, level: f.level,
    state: docCommentStateOf(f), signIn: f.signIn, at: f.at, readAt: f.readAt, answeredAt: f.answeredAt, erasedAt: f.erasedAt,
  };
}

/** One row of the coordinator's list: place, pin, lines, state and times, with no words and no label. */
export function coordRowOf(f: Omit<DocCommentCoordFacts, 'label' | 'text' | 'signIn' | 'program' | 'answeredAt' | 'erasedAt'>): DocCommentCoordRow {
  return {
    id: f.id, project: f.project, pin: f.pin, line: f.line, lineEnd: f.lineEnd, level: f.level, state: docCommentStateOf({ ...f, answeredAt: null }),
    at: f.at, readAt: f.readAt, sentTo: f.sentTo, notifiedAt: f.notifiedAt,
  };
}
