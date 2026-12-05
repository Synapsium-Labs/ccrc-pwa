// L1, context C3 (Session Conversation): the session hook's report, narrowed (Overlord spec §3.6 H1, Table 11.1e "The hook's
// reports"; plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-door-process.md`, Task 7). Pure: the body arrives as an
// argument; nothing reads a clock, a file or the store.
//
// `hookReportOf` is the report door's one narrowing: it bounds every string, refuses an unknown kind (unlike the loads report,
// a kind is the whole of a report, so there is nothing to drop), and names the first field that does not narrow. Optional
// fields the body leaves out read as null, never as an empty string. The hook's clock `at` is kept as sent; every window the
// server reads uses its own `receivedAt` (the store's column), so a hook with a wrong clock moves no window.
import {
  AGENT_TYPE_MAX, DENY_RULE_RE, DOOR_TOOL_NAME_RE, DOOR_TOOL_PREFIX, LOOP_FP_RE, REPORT_MODEL_MAX, TOOL_NAME_MAX, TURN_END_TEXT_MAX_BYTES,
  WITNESS_KEY_SHAPE, isAgentId, isHookReportKind, isLoopSource, isModelSwitchHow, isTurnEndWord, READER_STALE_MS, WITNESS_WINDOW_MS,
  type HookReport, type ModelSwitchHow,
} from '../../../shared/continuity-reports.js';
import { isHookDenyArm } from '../../../shared/hook-deny-arms.js';
import { REPLY_ANSWERS_MAX, REPLY_CARRIES_MAX, REPLY_REPORT_MAX_BYTES } from '../../../shared/operatorMessages.js';
import { utf8Bytes } from '../../../shared/utf8.js';
import type { WitnessVerdict } from '../coord/overlordGate.js';

export type HookReportVerdict = { readonly ok: true; readonly report: HookReport } | { readonly ok: false; readonly field: string };

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isPos = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
/** A bounded printable string: 1 to `max` characters, no control character. */
const text = (max: number) => (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
/** An optional field: absent or null reads null; a present value must narrow, else `undefined` (the caller refuses it). */
const opt = <T>(v: unknown, ok: (x: unknown) => x is T): T | null | undefined => (v === null || v === undefined ? null : ok(v) ? v : undefined);
const isTool = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith(DOOR_TOOL_PREFIX) && DOOR_TOOL_NAME_RE.test(v.slice(DOOR_TOOL_PREFIX.length));
const isKey = (v: unknown): v is string => typeof v === 'string' && WITNESS_KEY_SHAPE.test(v);
/** A transcript entry's uuid, as Claude Code writes it: lowercase 8-4-4-4-12 hex. */
const ENTRY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isEntryUuid = (v: unknown): v is string => typeof v === 'string' && ENTRY_UUID.test(v);
/** A reply's text: 1 to `REPLY_REPORT_MAX_BYTES` UTF-8 bytes. Line breaks and tabs are the text's own, so control characters are
 *  not refused here; the store keeps what it is given, masked and cut. */
const isReplyText = (v: unknown): v is string => typeof v === 'string' && v !== '' && utf8Bytes(v) <= REPLY_REPORT_MAX_BYTES;
/** A turn-end's text (collaboration G): 1 to `TURN_END_TEXT_MAX_BYTES` UTF-8 bytes, the text's own line breaks kept. */
const isTurnEndText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && utf8Bytes(v) <= TURN_END_TEXT_MAX_BYTES;
const isToolName = text(TOOL_NAME_MAX);
const isDenyRule = (v: unknown): v is string => typeof v === 'string' && DENY_RULE_RE.test(v);
const isLoopFp = (v: unknown): v is string => typeof v === 'string' && LOOP_FP_RE.test(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

const no = (field: string): HookReportVerdict => ({ ok: false, field });

export function hookReportOf(body: Record<string, unknown>): HookReportVerdict {
  const kind = body['kind'];
  if (!isHookReportKind(kind)) return no('kind');
  const at = body['at'];
  if (!isCount(at)) return no('at');
  switch (kind) {
    case 'witness': {
      const key = body['key'];
      const tool = body['tool'];
      if (!isKey(key)) return no('key');
      if (!isTool(tool)) return no('tool');
      const agentId = opt(body['agentId'], isAgentId);
      if (agentId === undefined) return no('agentId');
      return { ok: true, report: { kind, key, tool, agentId, at } };
    }
    case 'reader-start': {
      const agentId = body['agentId'];
      if (!isAgentId(agentId)) return no('agentId');
      const agentType = opt(body['agentType'], text(AGENT_TYPE_MAX));
      if (agentType === undefined) return no('agentType');
      return { ok: true, report: { kind, agentId, agentType, at } };
    }
    case 'reader-stop': {
      const agentId = body['agentId'];
      if (!isAgentId(agentId)) return no('agentId');
      return { ok: true, report: { kind, agentId, at } };
    }
    case 'readers-clear':
      return { ok: true, report: { kind, at } };
    case 'model-switch': {
      const how = body['how'];
      if (!isModelSwitchHow(how)) return no('how');
      const from = opt(body['from'], text(REPORT_MODEL_MAX));
      if (from === undefined) return no('from');
      const to = opt(body['to'], text(REPORT_MODEL_MAX));
      if (to === undefined) return no('to');
      return { ok: true, report: { kind, how, from, to, at } };
    }
    case 'picked-up': {
      const messageId = body['messageId'];
      if (!isPos(messageId)) return no('messageId');
      return { ok: true, report: { kind, messageId, at } };
    }
    case 'reply': {
      // A refusal names the field only, never the text (a reply is the Overlord's words about the operator's affairs).
      const entryUuid = body['entryUuid'];
      if (!isEntryUuid(entryUuid)) return no('entryUuid');
      const turnAt = body['turnAt'];
      if (!isCount(turnAt)) return no('turnAt');
      const text = body['text'];
      if (!isReplyText(text)) return no('text');
      const truncated = body['truncated'];
      if (typeof truncated !== 'boolean') return no('truncated');
      const droppedBefore = opt(body['droppedBefore'], isPos);
      if (droppedBefore === undefined) return no('droppedBefore');
      // The ids the turn's own prompt rows name (call 1953 condition 2): REQUIRED, and may be empty. An adapter that cannot name ids
      // sends `[]` and gets the server's window alone; past REPLY_ANSWERS_MAX the hook sends the newest with `answersCut: true`.
      const answers = body['answers'];
      if (!Array.isArray(answers) || answers.length > REPLY_ANSWERS_MAX || !answers.every(isPos)) return no('answers');
      const answersCut = opt(body['answersCut'], (x): x is boolean => typeof x === 'boolean');
      if (answersCut === undefined) return no('answersCut');
      // What opened the turn (chat B carries, rule 1), read here and nowhere else: only the word `prompt` is a prompt. An absent field
      // (an older hook) or any other word reads `other`, never a refusal, because the hook drops a refused body for good and a lost
      // reply is worse than one taken off the record (rule 5).
      const opener = body['opener'] === 'prompt' ? 'prompt' : 'other';
      // The launching turns' keys (shape B): optional (an older hook carries none), else at most REPLY_CARRIES_MAX entry keys. Given
      // a doubt, no key list is read at all (ruling 2161): the reply is off the record whatever the keys say, and keys beside a doubt
      // (an older hook's truncated list) are dropped, never refused, because a refused body is a lost reply.
      const carries = answersCut === true ? []
        : opt(body['carries'], (x): x is string[] => Array.isArray(x) && x.length <= REPLY_CARRIES_MAX && x.every(isEntryUuid));
      if (carries === undefined) return no('carries');
      return { ok: true, report: { kind, entryUuid, turnAt, text, truncated, droppedBefore, answers: answers as number[], answersCut: answersCut === true,
        opener, carries: carries ?? [], at } };
    }
    // Collaboration G (design 2026-12-01 §6.3, §6.2, §2.2). Any other key a body carries (a command among them) is not read.
    case 'deny': {
      const arm = body['arm'];
      if (!isHookDenyArm(arm)) return no('arm');
      const tool = body['tool'];
      if (!isToolName(tool)) return no('tool');
      const rule = opt(body['rule'], isDenyRule);
      if (rule === undefined) return no('rule');
      return { ok: true, report: { kind, arm, tool, rule, at } };
    }
    case 'loop': {
      const fp = body['fp'];
      if (!isLoopFp(fp)) return no('fp');
      const n = body['n'];
      if (!isCount(n) || n < 2) return no('n');
      const source = body['source'];
      if (!isLoopSource(source)) return no('source');
      const tool = body['tool'];
      if (!isToolName(tool)) return no('tool');
      const firstAt = body['firstAt'];
      if (!isCount(firstAt)) return no('firstAt');
      const lastAt = body['lastAt'];
      if (!isCount(lastAt) || lastAt < firstAt) return no('lastAt');
      return { ok: true, report: { kind, fp, n, source, tool, firstAt, lastAt, at } };
    }
    case 'turn-end': {
      // A refusal names the field only, never the text (a child's turn is its own words).
      const word = body['word'];
      if (!isTurnEndWord(word)) return no('word');
      const stopAt = body['stopAt'];
      if (!isCount(stopAt)) return no('stopAt');
      const text = opt(body['text'], isTurnEndText);
      if (text === undefined || (word === 'text') !== (text !== null)) return no('text');
      const truncated = opt(body['truncated'], isBool);
      if (truncated === undefined) return no('truncated');
      const tools = opt(body['tools'], isCount);
      if (tools === undefined) return no('tools');
      const plumb = opt(body['plumb'], isCount);
      if (plumb === undefined) return no('plumb');
      // A turn whose start was not in the tail measured nothing: its counts are absent, never 0 (§6.1).
      if (word === 'start-not-in-tail' && (tools !== null || plumb !== null)) return no('tools');
      // Counts cut at the hook's per-turn budget (review 4958 F1) say so; an absent flag (an older hook) reads false. A cut
      // needs counts to cut.
      const toolsCut = opt(body['toolsCut'], isBool);
      if (toolsCut === undefined || (toolsCut === true && tools === null)) return no('toolsCut');
      // The previous Stop's stamp (X5c): absent reads null, never 0; a present one is a count and cannot postdate this Stop.
      const sinceAt = opt(body['sinceAt'], isCount);
      if (sinceAt === undefined || (sinceAt !== null && sinceAt > stopAt)) return no('sinceAt');
      return { ok: true, report: { kind, word, text, truncated: truncated === true, stopAt, tools, plumb, toolsCut: toolsCut === true, sinceAt, at } };
    }
  }
}

// THE READINGS (Overlord W1 door process B1, plan Task 9; spec §3.3.11, §7.5, Table 7.5a). Each answers `Read<>`: a value, or
// why it could not be measured. No unmeasured input is ever folded into `false` or `0`. The reads they take (the switches, the
// reader events) are the hook report store's, passed in structurally, so this file imports nothing outward.
//
// CLASS WORDS: one vocabulary. The status line sidecar's `class` (`usage.ts`, `familyClassOf`), a model id's class
// (`familyClassOf` again, applied by the composition to a start's or a switch's model id) and the designation's model class
// (`OverlordModelClass`, `fable` or `opus`, a subset of `ModelClass`) are the same words, so they compare as strings. A model
// id that names no class is `null`: unknown, never a class of its own.

/** A read's answer, in the hook report store's own shape (`HookStoreRead`): the value, or the read's failure. */
export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly detail: string };
/** The status line sidecar's latest reading as the readings take it. `stale` and `absent` are no evidence of the model: a
 *  stale reading was true once, and an absent one says nothing. A fresh reading that names no class says nothing either. */
export type SidecarClass =
  | { readonly kind: 'fresh'; readonly class: string | null }
  | { readonly kind: 'stale' }
  | { readonly kind: 'absent' };
/** One reported model switch, its target model already classed by the composition (`null`: the id names no class). */
export interface SwitchReading { readonly how: ModelSwitchHow; readonly toClass: string | null }
/** One reader event, as `readerEventsSince` reads it (oldest first), narrowed to what the reading uses. */
export type ReaderEventIn =
  | { readonly kind: 'reader-start'; readonly agentId: string; readonly receivedAt: number }
  | { readonly kind: 'reader-stop'; readonly agentId: string; readonly receivedAt: number }
  | { readonly kind: 'readers-clear'; readonly receivedAt: number };

export interface OffModelInput {
  readonly designatedClass: string;
  /** The live generation's start model, as a class; `null` when the start's model is unknown. */
  readonly startClass: string | null;
  /** The model switches reported since the generation's start. */
  readonly switches: Read<readonly SwitchReading[]>;
  readonly sidecarClass: SidecarClass;
}

/** The off-model condition's input (Table 7.5a): is the designated generation running a class other than the designation's?
 *  True when the start's class, any `switched` report since the start (a `typed-refused` one changed nothing) or a FRESH
 *  sidecar's class differs. A STALE or ABSENT sidecar is not evidence either way: it neither makes the answer true nor
 *  unmeasured on its own. Unmeasured when nothing measured says true and the start class is unknown, the switches could not
 *  be read, or a reported switch names no known class. A measured difference outranks an unmeasured input: the answer then
 *  is true, as `any ... differs` reads.
 *  WHAT IT CANNOT SEE (review 2870 F3, the coordinator's ruling): off-model sees only the start's class, reported switches and a
 *  fresh sidecar. Nothing sends a `model-switch` report until door process B2, so in W1 the switch list is always empty, and a
 *  switch made while the sidecar is stale (30 minutes) or absent goes unseen until the next start report: the answer stays
 *  false and the condition `lifted`. Reading a stale sidecar as unmeasured instead would brake the Overlord in routine idle
 *  time, so it is not done (slug `off-model-sees-reported-switches-and-a-fresh-sidecar`). */
export function offModelOf({ designatedClass, startClass, switches, sidecarClass }: OffModelInput): Read<boolean> {
  let unmeasuredWhy: string | undefined;
  if (startClass !== null && startClass !== designatedClass) return { ok: true, value: true };
  if (startClass === null) unmeasuredWhy = 'the generation start model class is unknown';
  if (!switches.ok) unmeasuredWhy ??= `the model switches could not be read: ${switches.detail}`;
  for (const s of switches.ok ? switches.value : []) {
    if (s.how !== 'switched') continue;
    if (s.toClass === null) unmeasuredWhy ??= 'a reported switch names no known class';
    if (s.toClass !== null && s.toClass !== designatedClass) return { ok: true, value: true };
  }
  if (sidecarClass.kind === 'fresh' && sidecarClass.class !== null && sidecarClass.class !== designatedClass) return { ok: true, value: true };
  return unmeasuredWhy === undefined ? { ok: true, value: false } : { ok: false, detail: unmeasuredWhy };
}

export interface ModelDriftInput {
  readonly startClass: string | null;
  readonly switches: Read<readonly SwitchReading[]>;
  readonly sidecarClass: SidecarClass;
}

/** A renewal reading, for the renewal readings piece to wire: did the generation's model change since its start? True on a
 *  reported switch other than `typed-refused`, or a fresh sidecar class that differs from the start's. A stale or absent
 *  sidecar with no switch report is UNMEASURED: whether Claude Code's own switch fires a hook event is itself unmeasured
 *  (W0-12 calls it inconclusive), so only the sidecar is sure to see it. An unknown start class, or a switches read that
 *  failed, is unmeasured too unless something measured already says true. */
export function modelDriftOf({ startClass, switches, sidecarClass }: ModelDriftInput): Read<boolean> {
  if (switches.ok) {
    const moved = switches.value.some((s) => s.how === 'switched');
    if (moved) return { ok: true, value: true };
  }
  if (sidecarClass.kind === 'fresh' && sidecarClass.class !== null && startClass !== null && sidecarClass.class !== startClass) return { ok: true, value: true };
  if (!switches.ok) return { ok: false, detail: `the model switches could not be read: ${switches.detail}` };
  if (startClass === null) return { ok: false, detail: 'the generation start model class is unknown' };
  if (sidecarClass.kind !== 'fresh' || sidecarClass.class === null) return { ok: false, detail: 'no fresh sidecar class and no switch report: a switch Claude Code makes itself may fire no event' };
  return { ok: true, value: false };
}

export interface ReadersRunningInput {
  readonly events: Read<readonly ReaderEventIn[]>;
  /** The live generation's start, on the server's clock (the events' `receivedAt`'s). */
  readonly generationStartedAt: number;
  readonly now: number;
}

/** A renewal reading, for the renewal readings piece to wire: how many readers run now. The starts since the generation's
 *  start, or since its latest `readers-clear` (a quiet turn's end: no background work, so a lost stop heals), with no stop. A
 *  start older than `READER_STALE_MS` with no stop or clear makes the whole answer unmeasured, naming that agent id, never a
 *  count that leaves it out. A failed events read is unmeasured, never zero. */
export function readersRunning({ events, generationStartedAt, now }: ReadersRunningInput): Read<number> {
  if (!events.ok) return { ok: false, detail: events.detail };
  const open = new Map<string, number>();
  const ordered = events.value.map((e, i) => ({ e, i })).sort((a, b) => a.e.receivedAt - b.e.receivedAt || a.i - b.i);
  for (const { e } of ordered) {
    if (e.receivedAt < generationStartedAt) continue;
    if (e.kind === 'reader-start') open.set(e.agentId, e.receivedAt);
    else if (e.kind === 'reader-stop') open.delete(e.agentId);
    else if (e.kind === 'readers-clear') open.clear();
  }
  for (const [agentId, startedAt] of open) {
    if (now - startedAt > READER_STALE_MS) return { ok: false, detail: `reader ${agentId} started over ${READER_STALE_MS} ms ago and no stop or clear was reported` };
  }
  return { ok: true, value: open.size };
}

// THE WITNESS (Overlord W1 door process B1, plan Task 9 "The witness", ruled F5; gates B's step 7a asks it). A witness is the
// session hook's `PreToolUse` report of a door call's digest (`key`), received by the server (`receivedAt`, the server's
// clock: a hook with a wrong clock moves no window). The verdict is gates B's `WitnessVerdict`, imported, never redeclared.
//
// It takes the NEWEST (by `receivedAt`, then the higher id) main-thread witness, no agent id, received at most
// `WITNESS_WINDOW_MS` before `now` (exactly the window counts, one ms past does not) and at or after the generation's start,
// that is not already used. A missing key is `none`. When nothing qualifies the reason names the NEAREST miss, one precedence
// for every mixture: `used` (it would have stood), then `before-generation`, then `stale`, then `reader-scope` (a reader's
// call, never the main thread's). Each witness is classed by its FIRST failing test, in that order of cause: reader scope,
// then stale, then before the generation, then used. No witness at all is `none`. A failed read of either input is
// `unmeasured` and counts nothing (gates B refuses 502); a missing key is decided before any read is consulted.

/** One witness row, as `witnessesFor` reads it, narrowed to what the verdict uses. */
export interface Witness { readonly id: number; readonly agentId: string | null; readonly receivedAt: number }

type WitnessMiss = Extract<WitnessVerdict, { kind: 'unwitnessed' }>['why'];

const newer = (a: Witness, b: Witness): boolean =>
  a.receivedAt > b.receivedAt || (a.receivedAt === b.receivedAt && a.id > b.id);

// THE RETRIED ARM (W2 act rows A, plan question 4; slugs a-retried-witness-is-not-unwitnessed and, from fix round 2,
// retry-prefers-its-own-spent-witness): when the call carries an operation key and a witness of this call's key was already
// spent under that same key (`usedUnder`, the key each used witness was spent under), the call is the transport's retry of a
// send that passed and lost its answer, and reads `retried` FIRST. It is decided before any other unspent witness of the key may
// stand for the call (a refused call's, whose input was the same, would otherwise let the retry apply the act a second time),
// and before the window or the generation start class the spent one (so a retry past the window reads `retried`, not `stale`).
// Only a call whose own key has spent nothing may take an unspent witness. A call with no key, or a witness spent under another
// key or none, reads as before: `used` among the misses.
export function witnessVerdict(i: {
  readonly witnesses: Read<readonly Witness[]>; readonly used: Read<ReadonlySet<number>>;
  readonly key: string | null; readonly generationStartedAt: number; readonly now: number;
  readonly opKey?: string | null; readonly usedUnder?: ReadonlyMap<number, string | null>;
}): WitnessVerdict {
  if (i.key === null) return { kind: 'unwitnessed', why: 'none' };
  if (!i.witnesses.ok) return { kind: 'unmeasured', why: i.witnesses.detail };
  if (!i.used.ok) return { kind: 'unmeasured', why: i.used.detail };
  const spent = i.used.value;
  const own = i.opKey ?? null;
  const under = i.usedUnder;
  if (own !== null && under !== undefined && i.witnesses.value.some((w) => spent.has(w.id) && under.get(w.id) === own)) {
    return { kind: 'unwitnessed', why: 'retried' };
  }
  const miss = new Set<WitnessMiss>();
  let best: Witness | null = null;
  for (const w of i.witnesses.value) {
    if (w.agentId !== null) { miss.add('reader-scope'); continue; }
    if (w.receivedAt < i.now - WITNESS_WINDOW_MS) { miss.add('stale'); continue; }
    if (w.receivedAt < i.generationStartedAt) { miss.add('before-generation'); continue; }
    if (i.used.value.has(w.id)) {
      miss.add('used');
      continue;
    }
    if (best === null || newer(w, best)) best = w;
  }
  if (best !== null) return { kind: 'witnessed', witnessId: best.id };
  for (const why of ['used', 'before-generation', 'stale', 'reader-scope'] as const) {
    if (miss.has(why)) return { kind: 'unwitnessed', why };
  }
  return { kind: 'unwitnessed', why: 'none' };
}

// THE UNWITNESSED LATCH (plan Task 9 "The latch", ruled F27; Table 7.5a, cause `unwitnessed-third`, cap `advise`): the third
// unwitnessed write in a day raises it. `count` is `unwitnessedSince` over `latchWindowStart`, the later of a day ago and the
// operator's last clear of this latch (so a clear starts the count again); no latch of the cause standing.
export const UNWITNESSED_LATCH_AT = 3;
export const UNWITNESSED_WINDOW_MS = 24 * 3_600_000;

export function unwitnessedLatchDue(i: { readonly count: number; readonly latchStanding: boolean }): boolean {
  return !i.latchStanding && i.count >= UNWITNESSED_LATCH_AT;
}

/** The unwitnessed checks the latch does not count (W2 act rows A, plan question 4, review 2275 F17): of a session's `retried`
 *  checks (`rows`, every one the store keeps, oldest first), the FIRST under each operation key is a transport retry and is not
 *  counted; a second under the same key is counted, as any unwitnessed is. Answers how many of the uncounted ones fall at or after
 *  `since`, which the store's count subtracts. A row with no key is always counted. */
export function uncountedRetries(rows: readonly { readonly opKey: string | null; readonly at: number }[], since: number): number {
  const seen = new Set<string>();
  let n = 0;
  for (const r of rows) {
    if (r.opKey === null || seen.has(r.opKey)) continue;
    seen.add(r.opKey);
    if (r.at >= since) n += 1;
  }
  return n;
}

/** Where the count starts: a day before `now`, or the operator's last clear of the latch when that is later (`null`: never cleared). */
export function latchWindowStart(i: { readonly now: number; readonly clearedAt: number | null }): number {
  return Math.max(i.now - UNWITNESSED_WINDOW_MS, i.clearedAt ?? -Infinity);
}
