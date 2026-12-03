// L1 policy, context C12 (Kit): the credential gateway's one verdict (Kit W4, Task 2; spec 2026-11-27 §5). Every gateway call is
// decided here, from facts the doors (L4) measured: the service and the tool, the launch's attribution, the credential it
// presented, the launch record ccd wrote, the kit, the lane and the budget. Pure: no `fs`, no fastify, no clock; the digest and
// the comparison are injected, so `node:crypto` (and `timingSafeEqual` over equal-length buffers) stays with the caller.
//
// A launch credential is attribution and an accident guard on one Unix user, not a wall: any process of that user can read
// another's files and environment. It makes a cross-session use impossible by accident and ties every call to one launch.
//
// The order, each refusal answering at once: service, tool (for a passthrough service, its sign-in and then the tool from its
// catalog, below); attribution (a fleet launch's word is the attribution's own, in either lane: identity is the box-token lanes'
// check, not the gateway's to shadow); no credential presented; the record absent or unmeasured; the digest not the record's; the
// kit (a fleet launch's pin, a hand launch's record); a hand launch asking a write tool (`hand-write-refused`: a hand run may
// only read, the Linear programme's ruling); then the lane, where shadow answers what live would have; last, live only, the
// budget. An unmeasured read never passes and never reads as "no". The checks before the attribution answer first for every
// caller, one the registry does not vouch for included (the plan's order; Linear's `unknown-tool` did so before Kit W5): such a
// caller can learn that a tool is unknown or a service's sign-in state, and only the box token limits who may ask.
//
// Beside it (Task 5), the doors' other decisions, pure too: the call's verdict with the budget kept only on a pass
// (`gatewayCallVerdict`), the tools door's verdict over the same launch checks (`gatewayToolsVerdict`), who a body says it is
// (`gatewayCallerOf`, `gatewayCallBodyOf`) and a tool's input as the Linear proxy's route reads its request (`gatewayLinearParts`).
//
// A PASSTHROUGH SERVICE (Kit W5, Task 7: a remote OAuth MCP service the console signed in to, Atlassian first) has its own order:
// the service; the sign-in (`service-signed-out`, `service-sign-in-expired`, `service-unmeasured`); the tool, from the service's
// stored catalog (`unknown-tool`, or `service-tools-unmeasured` when no catalog is held or it cannot be read); then the launch's
// checks, the kit and hand-write exactly as for Linear; then the lane (the service row's own, which the door reads); last the
// budget. Linear's order is unchanged: a Linear call reads no sign-in and no catalog. Beside it, the passthrough's pure helpers:
// the sign-in fact from the store's view (`passthroughSignInOf`), whether the tools door refreshes a catalog
// (`passthroughCatalogDue`), the input with every key and string leaf masked by the masker the door hands in and then by the
// egress profile (`gatewayPassthroughInput`), and a remote failure as the caller is answered (`passthroughRefusal`).
import {
  GATEWAY_IDENTITY_RE, GATEWAY_SERVICES, GATEWAY_TOOLS, HAND_LAUNCH_ID_RE, isGatewayService as isService, passthroughRowOf,
  type GatewayLinearVerb, type GatewayService, type GatewayTool, type GatewayWord, type LaunchRecord, type PassthroughGatewayTool,
} from '../../../shared/gateway.js';
import { KIT_LANE_WORDS, type KitEntry, type KitPin, type SignInService } from '../../../shared/kit.js';
import type { AttributionRead, AttributionRefusal } from '../coord/openRun.js';
import { redactShapedCount } from '../coord/redact.js';
import { LINEAR_OPS } from '../linear/ops.js';
import { budgetAfter, gatewayBudgetTake, type BudgetState, type BudgetVerdict } from './gatewayBudget.js';

/** A read as the gateway's reads answer it (`gatewayReads.ts`): the value, a proven absence, or why it could not be measured. */
export type Measured<T> = { kind: 'read'; value: T } | { kind: 'absent' } | { kind: 'unmeasured'; detail: string };

export interface GatewayFacts {
  service: string;
  tool: string;
  launch: { kind: 'fleet'; id: string; attribution: AttributionRead } | { kind: 'hand'; id: string };
  /** The credential the call presented, or null when it presented none. */
  presented: string | null;
  record: Measured<LaunchRecord>;
  /** The fleet launch's pin; null for a hand launch, whose entries ride its record. */
  pin: Measured<KitPin> | null;
  lane: 'live' | 'shadow';
  budget: BudgetVerdict;
  /** A passthrough service's sign-in (Kit W5): signed in or expired, signed out (`absent`), or why it could not be read. Linear
   *  reads none. For a passthrough service, a fact not handed over reads as unmeasured, never as signed in. */
  signIn?: Measured<'signed-in' | 'expired'>;
  /** A passthrough service's stored catalog (Kit W5), the tools the gateway offers for it. Linear reads none. For a passthrough
   *  service, a catalog not held, not readable or not handed over is `service-tools-unmeasured`, never an empty list. */
  catalog?: Measured<readonly PassthroughGatewayTool[]>;
}

/** The words the checks before the lane can answer: every gateway word but the budget's (decided after the lane, in live only) and
 *  the shadow word itself. The shadow verdict's `would` is one of these or a pass, so the type keeps `gateway-budget` out of it. */
export type CheckedWord = Exclude<GatewayWord, 'gateway-budget' | 'gateway-shadow'>;

export type GatewayVerdict =
  | { kind: 'pass'; tool: GatewayTool }
  | { kind: 'shadow'; would: 'pass' | CheckedWord }
  | { kind: 'refused'; word: GatewayWord | AttributionRefusal; retryAfterS?: number };

/** The facts about the launch alone (who, the credential, the record, the kit): what both doors check, the tools door with no
 *  service and no tool. */
export type GatewayLaunchFacts = Pick<GatewayFacts, 'launch' | 'presented' | 'record' | 'pin'>;

const names = (entries: readonly KitEntry[], pkg: string): boolean => entries.some((e) => e.name === pkg);

/** The kit check: the word, or null when the kit names the service's package. A fleet launch's kit is its pin (absent: no kit
 *  names it; unmeasured, or no pin handed over at all: not measured); a hand launch's is its record's entries (none: no kit). */
function kitWord(f: GatewayLaunchFacts, record: LaunchRecord, pkg: string): CheckedWord | null {
  if (f.launch.kind === 'hand') return record.entries !== null && names(record.entries, pkg) ? null : 'kit-lacks-service';
  if (f.pin === null || f.pin.kind === 'unmeasured') return 'kit-unmeasured';
  if (f.pin.kind === 'absent') return 'kit-lacks-service';
  return pinComposed(f.pin.value) && names(f.pin.value.entries, pkg) ? null : 'kit-lacks-service';
}

/** True when the pin's launch composed its entries: mode `live`, and a record that is `ok` or a bare lane word (a fact of the lane,
 *  which ccd's `_kit_pin_read` reads as `ok` and the spawn re-checks). A shadow pin's entries are a prediction (a shadow launch
 *  composes nothing), and a refusal record means the launch did not load them; the record is compared WHOLE, so a lane word that
 *  carries a detail is no lane word, as in ccd. */
function pinComposed(pin: KitPin): boolean {
  if (pin.mode !== 'live') return false;
  return pin.record === 'ok' || (pin.recordDetail === null && (KIT_LANE_WORDS as readonly string[]).includes(pin.record));
}

/** A hand launch (`ccrc run`) may only read: its write tools are refused before any Linear call (the Linear programme's ruling). */
const handWrite = (f: GatewayLaunchFacts, tool: GatewayTool): boolean => f.launch.kind === 'hand' && tool.write;

/** Every check before the lane, in order: the first gateway word, the attribution's own word, or the tool when all hold. */
type Checked = { kind: 'word'; word: CheckedWord } | { kind: 'identity'; word: AttributionRefusal } | { kind: 'tool'; tool: GatewayTool };
const word = (w: CheckedWord): { kind: 'word'; word: CheckedWord } => ({ kind: 'word', word: w });

/** The launch's own checks, in order: the attribution, the credential presented, the record, the digest. The record when all
 *  hold. Both doors ask exactly these, so there is one order. */
function launchChecked(f: GatewayLaunchFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean):
  Exclude<Checked, { kind: 'tool' }> | { kind: 'record'; record: LaunchRecord } {
  // The attribution reaches the caller as the proxy reads it (`linear/proxyRoutes.ts`, `attributed.error`): its word is the
  // refusal, unchanged. That mapping has no exported owner beyond `AttributionRead` itself, so it is read the same way here.
  if (f.launch.kind === 'fleet' && !f.launch.attribution.ok) return { kind: 'identity', word: f.launch.attribution.error };
  if (f.presented === null) return word('launch-credential-missing');
  if (f.record.kind === 'absent') return word('launch-credential-absent');
  if (f.record.kind === 'unmeasured') return word('launch-credential-unmeasured');
  if (!same(digestOf(f.presented), f.record.value.digest)) return word('launch-credential-mismatch');
  return { kind: 'record', record: f.record.value };
}

/** A passthrough service's sign-in as a word, or null when it is signed in. Not handed over reads as unmeasured. */
function signInWord(signIn: Measured<'signed-in' | 'expired'> | undefined): CheckedWord | null {
  if (signIn === undefined || signIn.kind === 'unmeasured') return 'service-unmeasured';
  if (signIn.kind === 'absent') return 'service-signed-out';
  return signIn.value === 'expired' ? 'service-sign-in-expired' : null;
}

/** The tool a call names: Linear's from the gateway's table; a passthrough service's from its catalog, after its sign-in. */
function toolChecked(f: GatewayFacts, service: GatewayService): { kind: 'word'; word: CheckedWord } | { kind: 'tool'; tool: GatewayTool } {
  if (GATEWAY_SERVICES[service].kind === 'passthrough') {
    const s = signInWord(f.signIn);
    if (s !== null) return word(s);
    if (f.catalog === undefined || f.catalog.kind !== 'read') return word('service-tools-unmeasured');
    const tool = f.catalog.value.find((t) => t.service === service && t.name === f.tool);
    return tool === undefined ? word('unknown-tool') : { kind: 'tool', tool };
  }
  const tool = GATEWAY_TOOLS.find((t) => t.service === service && t.name === f.tool);
  return tool === undefined ? word('unknown-tool') : { kind: 'tool', tool };
}

function checked(f: GatewayFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean): Checked {
  if (!isService(f.service)) return word('unknown-service');
  const t = toolChecked(f, f.service);
  if (t.kind === 'word') return t;
  const tool = t.tool;
  const l = launchChecked(f, digestOf, same);
  if (l.kind !== 'record') return l;
  const kit = kitWord(f, l.record, GATEWAY_SERVICES[f.service].package);
  if (kit !== null) return word(kit);
  if (handWrite(f, tool)) return word('hand-write-refused');
  return { kind: 'tool', tool };
}

export function gatewayVerdict(f: GatewayFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean): GatewayVerdict {
  const c = checked(f, digestOf, same);
  // An identity refusal is never shadowed: once the checks reach the attribution, a launch the registry does not vouch for is
  // refused in either lane. The checks before it (the service and the tool; for a passthrough service its sign-in and its
  // catalog) answer first, so a call they refuse is answered by their word, in shadow as a `would`, whoever the caller is.
  if (c.kind === 'identity') return { kind: 'refused', word: c.word };
  if (f.lane === 'shadow') return { kind: 'shadow', would: c.kind === 'word' ? c.word : 'pass' };
  if (c.kind === 'word') return { kind: 'refused', word: c.word };
  return f.budget.ok ? { kind: 'pass', tool: c.tool } : { kind: 'refused', word: 'gateway-budget', retryAfterS: f.budget.retryAfterS };
}

/** One call's verdict and the budget state the door keeps after it. The budget is taken only for a service the gateway offers
 *  (an unknown one is refused before the budget is read), and the taken state is kept only when the call passes (`budgetAfter`):
 *  a refused call, and a call in shadow, spend nothing. */
export function gatewayCallVerdict(f: Omit<GatewayFacts, 'budget'>, state: BudgetState, now: number,
  digestOf: (s: string) => string, same: (a: string, b: string) => boolean): { verdict: GatewayVerdict; budget: BudgetState } {
  if (!isService(f.service)) return { verdict: gatewayVerdict({ ...f, budget: { ok: true } }, digestOf, same), budget: state };
  const take = gatewayBudgetTake(state, { launch: f.launch.id, service: f.service }, now);
  const verdict = gatewayVerdict({ ...f, budget: take.verdict }, digestOf, same);
  return { verdict, budget: budgetAfter(verdict, state, take.next) };
}

/** The tools door's first step: the launch's own checks (`launchChecked`, the call's order with the service and tool steps
 *  skipped), then the services the launch's kit names, in the table's order. A kit that does not name a service leaves it out; a
 *  kit that could not be measured refuses (never read as "no tools"). The door asks a passthrough service's facts (and, in live,
 *  refreshes its catalog) only for a service named here, so a launch that fails its checks makes no call to any service. */
export function gatewayToolsServices(f: GatewayLaunchFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean):
  { kind: 'services'; services: GatewayService[] } | { kind: 'refused'; word: GatewayWord | AttributionRefusal } {
  const l = launchChecked(f, digestOf, same);
  if (l.kind !== 'record') return { kind: 'refused', word: l.word };
  const services: GatewayService[] = [];
  for (const service of Object.keys(GATEWAY_SERVICES) as GatewayService[]) {
    const kit = kitWord(f, l.record, GATEWAY_SERVICES[service].package);
    if (kit === 'kit-unmeasured') return { kind: 'refused', word: kit };
    if (kit === null) services.push(service);
  }
  return { kind: 'services', services };
}

/** A passthrough service's facts as the tools door hands them over: its sign-in and its stored catalog. */
export type PassthroughToolsFacts = Readonly<Partial<Record<PassthroughGatewayTool['service'],
  { signIn: Measured<'signed-in' | 'expired'>; catalog: Measured<readonly PassthroughGatewayTool[]> }>>>;

/** A named service whose tools could not be measured, and why: the tools door answers it beside the measured tools. */
export type GatewayToolsUnmeasured = {
  service: string; word: Extract<GatewayWord, 'service-unmeasured' | 'service-tools-unmeasured' | 'service-sign-in-expired'>;
};

/** The tools door's verdict: the first step's services (`gatewayToolsServices`), each with its tools. Linear's are the table's; a
 *  passthrough service's are its catalog's: none while signed out (a proven "no"), the held catalog while signed in or expired (a
 *  call is then told it expired). A passthrough service whose sign-in cannot be read or whose facts were not handed over
 *  (`service-unmeasured`), or that holds no readable catalog (`service-tools-unmeasured`, or `service-sign-in-expired` when its
 *  sign-in has expired, the word its call would answer), offers no tools and is named in
 *  `unmeasured` (absent when empty): never read as "no tools", and never a refusal of the whole list, so one service's gap (its
 *  row in shadow included) never takes another service's measured tools away (the controller's ruling). The whole list is refused
 *  only by the launch's checks and an unmeasured kit, which are every service's. A hand launch is offered no write tool, which it
 *  could only be refused (`hand-write-refused`; an unmarked passthrough tool is a write). The lane does not change the list: a
 *  call in shadow is still a call to record. */
export function gatewayToolsVerdict(f: GatewayLaunchFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean,
  passthrough: PassthroughToolsFacts = {}):
  { kind: 'tools'; tools: GatewayTool[]; unmeasured?: GatewayToolsUnmeasured[] } | { kind: 'refused'; word: GatewayWord | AttributionRefusal } {
  const named = gatewayToolsServices(f, digestOf, same);
  if (named.kind === 'refused') return named;
  const tools: GatewayTool[] = [];
  const unmeasured: GatewayToolsUnmeasured[] = [];
  for (const service of named.services) {
    const pt = passthroughRowOf(service);
    if (pt === null) {
      tools.push(...GATEWAY_TOOLS.filter((t) => t.service === service && !handWrite(f, t)));
      continue;
    }
    const facts = passthrough[pt.service];
    if (facts === undefined || facts.signIn.kind === 'unmeasured') { unmeasured.push({ service, word: 'service-unmeasured' }); continue; }
    if (facts.signIn.kind === 'absent') continue;
    if (facts.catalog.kind !== 'read') {
      // An expired sign-in with no readable catalog is named by the word its call would answer (review 4749 F9b), not as tools
      // unmeasured: what it needs is a sign-in again.
      unmeasured.push({ service, word: facts.signIn.value === 'expired' ? 'service-sign-in-expired' : 'service-tools-unmeasured' });
      continue;
    }
    tools.push(...facts.catalog.value.filter((t) => t.service === pt.service && !handWrite(f, t)));
  }
  return unmeasured.length === 0 ? { kind: 'tools', tools } : { kind: 'tools', tools, unmeasured };
}

// ─── A passthrough service's pure helpers (Kit W5, Task 7) ─────────────────────────────────────────────────────────

/** The sign-in fact from the store's view (`OAuthStore.view`): signed in and expired are read, signed out is absent, and an
 *  unmeasured view keeps its detail. */
export function passthroughSignInOf(view: Pick<SignInService, 'state' | 'detail'>): Measured<'signed-in' | 'expired'> {
  if (view.state === 'signed-in' || view.state === 'expired') return { kind: 'read', value: view.state };
  if (view.state === 'signed-out') return { kind: 'absent' };
  return { kind: 'unmeasured', detail: view.detail ?? 'the sign-in could not be read' };
}

/** How old a passthrough service's catalog may be before the tools door, in live, fetches it again (open choice 6). */
export const PASSTHROUGH_CATALOG_MAX_AGE_MS = 10 * 60_000;

/** Whether the tools door fetches a passthrough service's catalog before it answers: in live only (in shadow no session's request
 *  reaches the service), for a sign-in that is signed in (a fetch for any other could only be refused), when the stored catalog is
 *  older than `PASSTHROUGH_CATALOG_MAX_AGE_MS` or none is held (`at` null: absent or unreadable). */
export function passthroughCatalogDue(lane: 'live' | 'shadow', signIn: Measured<'signed-in' | 'expired'>, at: number | null, now: number): boolean {
  if (lane !== 'live' || signIn.kind !== 'read' || signIn.value !== 'signed-in') return false;
  return at === null || now - at > PASSTHROUGH_CATALOG_MAX_AGE_MS;
}

/** Whether the tools door waits for a due catalog fetch before it answers (final review I2): only when no catalog is held (`at`
 *  null), and then within the composition's one answer budget; a held catalog is answered as it stands and refreshed behind the
 *  answer, so a slow service never delays the session's tool list. */
export const passthroughCatalogAwaited = (at: number | null): boolean => at === null;

/** Two keys of one object that mask to the same text: the input is refused rather than one of them silently dropped. */
class MaskedKeyCollision extends Error {}

/** A copy of a JSON value with every string, object KEY and leaf alike, put through `mask`. Keys are defined as own properties
 *  (`Object.fromEntries`), so no key can reach a prototype. It does not reuse `walkStrings` (`accounts/shapes.ts`), which masks
 *  only leaves: this walk masks keys too, and refuses two keys that mask to the same text rather than dropping one (review 4756
 *  F5, the recorded reason for a second walk). */
function maskKeysAndLeaves(v: unknown, mask: (text: string) => string): unknown {
  if (typeof v === 'string') return mask(v);
  if (Array.isArray(v)) return v.map((x) => maskKeysAndLeaves(x, mask));
  if (v !== null && typeof v === 'object') {
    const entries = Object.entries(v).map(([k, x]): [string, unknown] => [mask(k), maskKeysAndLeaves(x, mask)]);
    if (new Set(entries.map(([k]) => k)).size !== entries.length) throw new MaskedKeyCollision();
    return Object.fromEntries(entries);
  }
  return v;
}

/** A passthrough call's input as it reaches the remote service (review 4749 F3 and the controller's ruling on it): every string
 *  at any depth, each object KEY as well as each leaf, masked by BOTH, composed, in this order: first `mask`, the server's one
 *  answer masker handed in by the door (`SecretMasker.maskText`: the operator's registered values and the credential shapes),
 *  then the egress profile of the one rule table (`redactShapedCount('egress', …)`, `shared/redact.mjs`: header values, Bearer,
 *  URL userinfo, PEM private-key blocks, known-prefix tokens, assignments and flags), which masks more than the answer masker's
 *  shapes. This function is the one owner of that composition; it adds no masker. A copy: the input is not changed. An input
 *  nested too deep to walk, or one with two keys of an object that mask to the same text, is refused (`ok: false`) and never
 *  sent. */
export function gatewayPassthroughInput(input: Record<string, unknown>, mask: (text: string) => string):
  { ok: true; input: Record<string, unknown> } | { ok: false } {
  const both = (text: string): string => redactShapedCount('egress', mask(text)).text;
  try {
    return { ok: true, input: maskKeysAndLeaves(input, both) as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

/** A passthrough call's failure as the caller is answered: the composition's word (its one retry already turned a second refused
 *  token into `service-sign-in-expired`), and its detail, when it gave one, masked by the egress profile, since a detail can carry
 *  the remote's own text. */
export function passthroughRefusal(word: CheckedWord, detail: string | undefined): { word: CheckedWord; detail?: string } {
  return detail === undefined ? { word } : { word, detail: redactShapedCount('egress', detail).text };
}

// ─── The call's input, as the Linear proxy reads a request ────────────────────────────────────────────────────────

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Who a gateway body says it is: a fleet launch when it carries `byUuid` (attributed by the registry), a hand launch when
 *  `byId` is a hand run's id and no `byUuid` rides beside it; anything else names the field that is not of its grammar. */
export type GatewayCaller = { kind: 'fleet'; id: string; uuid: string } | { kind: 'hand'; id: string };
export function gatewayCallerOf(body: unknown): { ok: true; caller: GatewayCaller } | { ok: false; field: string } {
  if (!isPlain(body)) return { ok: false, field: 'body' };
  const id = body['byId'];
  const uuid = body['byUuid'];
  if (typeof id !== 'string' || !GATEWAY_IDENTITY_RE.test(id)) return { ok: false, field: 'byId' };
  if (uuid !== undefined) {
    if (typeof uuid !== 'string' || !GATEWAY_IDENTITY_RE.test(uuid)) return { ok: false, field: 'byUuid' };
    return { ok: true, caller: { kind: 'fleet', id, uuid } };
  }
  return HAND_LAUNCH_ID_RE.test(id) ? { ok: true, caller: { kind: 'hand', id } } : { ok: false, field: 'byUuid' };
}

/** A `POST /api/gateway/call` body: the caller, the service, the tool and its input (an object; absent is no field). */
export type GatewayCallBody = { caller: GatewayCaller; service: string; tool: string; input: Record<string, unknown> };
export function gatewayCallBodyOf(body: unknown): { ok: true; call: GatewayCallBody } | { ok: false; field: string } {
  if (!isPlain(body)) return { ok: false, field: 'body' };
  const who = gatewayCallerOf(body);
  if (!who.ok) return who;
  const { service, tool, input } = body;
  if (typeof service !== 'string') return { ok: false, field: 'service' };
  if (typeof tool !== 'string') return { ok: false, field: 'tool' };
  if (input !== undefined && !isPlain(input)) return { ok: false, field: 'input' };
  return { ok: true, call: { caller: who.caller, service, tool, input: input ?? {} } };
}

/** A tool's input as the matching proxy route reads its request: `id` is the path's issue reference, the verb's declared query
 *  keys (`LINEAR_OPS[verb].query`) ride the query as the strings a URL carries (a number is written as one), and every other
 *  field is the body, which a verb with no body is handed only when a field is left over, so the proxy's one validator refuses it.
 *  Nothing is checked here: the bounds and grammars are the validator's (`validateLinearCall`), which refuses a field out of them. */
export function gatewayLinearParts(verb: GatewayLinearVerb, input: Record<string, unknown>):
  { params: Record<string, string>; query: Record<string, unknown>; body: unknown } {
  const row = LINEAR_OPS[verb];
  const params: [string, string][] = [];
  const query: [string, unknown][] = [];
  const rest: [string, unknown][] = [];
  for (const [k, v] of Object.entries(input)) {
    if (k === 'id' && typeof v === 'string') params.push([k, v]);
    else if ((row.query as readonly string[]).includes(k)) query.push([k, typeof v === 'number' ? String(v) : v]);
    else rest.push([k, v]);
  }
  // Built by `Object.fromEntries`, which defines each key as an own property, so no field name can reach a prototype.
  const body = Object.fromEntries(rest);
  return {
    params: Object.fromEntries(params), query: Object.fromEntries(query),
    body: row.body === null ? (rest.length > 0 ? body : undefined) : body,
  };
}

/** A refusal word as the service's entry answers one: ccrc's word grammar, so the record never keeps free text. */
const ANSWER_WORD_RE = /^[a-z][a-z0-9-]{0,63}$/;

/** What the record keeps for a call that passed the gateway, from the service's answer (review 4650 m1): `pass` only on its ok,
 *  else the entry's own refusal word, else `http-<status>` when the answer carries no word of the grammar. */
export function gatewayAnswerOutcome(status: number, payload: unknown): string {
  if (status < 400) return 'pass';
  const word = isPlain(payload) ? payload['error'] : undefined;
  return typeof word === 'string' && ANSWER_WORD_RE.test(word) ? word : `http-${status}`;
}
