// The request record's deciders' mutant sets (Overlord W2 request record plan, Task A2). The cases are `requestCases.ts`, shared with
// `overlord-requests-policy.test.ts`; `mutation-floors.test.ts` runs each set against its textual mutants (D-8217's every-run floors).
// One mutant the real table cannot kill is left out on purpose: dropping `requestMoveEntersNeedsYou(move) ||` from the reason guard
// changes nothing while every move that enters needs-you also has a reason word, which the transitions test holds. Only a move that
// entered with no word could tell it apart.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet, SuiteCase } from './mutate.js';
import {
  answeredSinceNeedsYouCases, citationVerdictCases, closeUnownedVerdictCases, followUpAfterMoveCases, nextRequestIdCases,
  nextRequestStateCases, openMoveVerdictCases, parentClockAfterChildMoveCases, type RequestsModule,
} from '../requestCases.js';
import { bootSpendCases, citedMessagesForBootCases, type BootSpendModule, type CitedReaderModule } from '../bootCitationCases.js';
import {
  codeShortlistCases, touchedAnswerCases, touchedReadCases, touchedRequestCases, type ShortlistModule,
} from '../shortlistCases.js';
import { attestedQuoteCases, type AttestedQuoteModule } from '../attestedQuoteCases.js';
import { quoteNamesCases, type QuoteNamesModule } from '../quoteNamesCases.js';
import { citedReadCases, mailFetchVerdictCases, type CitedReadModule, type MailFetchVerdictModule } from '../mailFetchCases.js';
import { QUOTE_READS_MUTANT_SETS } from './quoteReadsSets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MODULE = path.join(ROOT, 'server/src/coord/overlordRequests.ts');
const KEY = 'server/src/coord/overlordRequests.ts';
type M = RequestsModule;

const set = (cases: (m: M) => Record<string, SuiteCase>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite: cases });

const TAKEN = "  if (actor === 'overlord' && ctx.takenFrom !== null) return refuse('taken');\n";
const ANSWERED = "  if (actor === 'overlord' && state === 'needs-you' && !ctx.answered) return refuse('not-answered');\n";
const NOT_FROM = "  if (!row.from.includes(state)) return refuse('not-from');\n";
const WRONG_ACTOR = "  if (actor !== row.actor) return refuse('wrong-actor');\n";
const NOT_ALLOWED = "  if (ctx.fields.some((f) => !allowed.includes(f))) return refuse('field-not-allowed');\n";
const REQUIRED = "  if (required.some((f) => !ctx.fields.includes(f))) return refuse('field-required');\n";

const NEXT_SET = set(nextRequestStateCases, [
  { id: 'N1 a taken row is not read', old: TAKEN, new: '' },
  { id: 'N2 every actor meets a taken row', old: "actor === 'overlord' && ctx.takenFrom !== null", new: 'ctx.takenFrom !== null' },
  { id: 'N3 an unanswered row is not read', old: ANSWERED, new: '' },
  { id: 'N4 every actor meets an unanswered row', old: "actor === 'overlord' && state === 'needs-you' && !ctx.answered", new: "state === 'needs-you' && !ctx.answered" },
  { id: 'N5 every state is unanswered', old: "actor === 'overlord' && state === 'needs-you' && !ctx.answered", new: "actor === 'overlord' && !ctx.answered" },
  { id: 'N6 from is read before the taken row', old: TAKEN + ANSWERED + NOT_FROM, new: NOT_FROM + TAKEN + ANSWERED },
  { id: 'N7 from is not read', old: NOT_FROM, new: '' },
  { id: 'N8 the actor is not read', old: WRONG_ACTOR, new: '' },
  { id: 'N9 the actor is read before from', old: NOT_FROM + WRONG_ACTOR, new: WRONG_ACTOR + NOT_FROM },
  { id: 'N10 a hand back needs no taken state', old: "  if (HAND_BACK_MOVES.includes(move) && row.to !== ctx.takenFrom) return refuse('not-taken-from');\n", new: '' },
  { id: 'N11 a hand back needs any taken state', old: 'HAND_BACK_MOVES.includes(move) && row.to !== ctx.takenFrom', new: 'HAND_BACK_MOVES.includes(move) && ctx.takenFrom === null' },
  { id: 'N12 an answer needs no acknowledgement', old: "  if (move === 'answer' && !ctx.ownerAcknowledged) return refuse('not-acknowledged');\n", new: '' },
  { id: 'N13 the recorded answer needs the acknowledgement', old: "move === 'answer' && !ctx.ownerAcknowledged", new: "(move === 'answer' || move === 'answer-recorded') && !ctx.ownerAcknowledged" },
  { id: 'N14 close-unowned ignores open children', old: "['close-unowned', 'drop', 'escalate', ", new: "['drop', 'escalate', " },
  { id: 'N15 drop ignores open children', old: "['close-unowned', 'drop', 'escalate', ", new: "['close-unowned', 'escalate', " },
  { id: 'N16 escalate ignores open children', old: "['close-unowned', 'drop', 'escalate', ", new: "['close-unowned', 'drop', " },
  // Done tests B (review 4306 F1): a request's own close, verified or not, waits for its open children too.
  { id: 'N37 close ignores open children', old: "'escalate', 'close', 'close-unverified']", new: "'escalate', 'close-unverified']" },
  { id: 'N38 close-unverified ignores open children', old: "'escalate', 'close', 'close-unverified']", new: "'escalate', 'close']" },
  { id: 'N17 two open children are needed', old: 'ctx.openChildren > 0', new: 'ctx.openChildren > 1' },
  { id: 'N18 no children is open children', old: 'ctx.openChildren > 0', new: 'ctx.openChildren >= 0' },
  { id: 'N19 an open child is read for every move', old: 'NO_OPEN_CHILD_MOVES.includes(move) && ctx.openChildren > 0', new: 'ctx.openChildren > 0' },
  { id: 'N20 route ignores children', old: "['route', 're-relay', 'route-elsewhere']", new: "['re-relay', 'route-elsewhere']" },
  { id: 'N21 re-relay ignores children', old: "['route', 're-relay', 'route-elsewhere']", new: "['route', 'route-elsewhere']" },
  { id: 'N22 route-elsewhere ignores children', old: "['route', 're-relay', 'route-elsewhere']", new: "['route', 're-relay']" },
  { id: 'N23 a relay reads open children only', old: 'CHILDLESS_ONLY_MOVES.includes(move) && ctx.hasChildren', new: 'CHILDLESS_ONLY_MOVES.includes(move) && ctx.openChildren > 0' },
  { id: 'N24 any move reads children', old: 'CHILDLESS_ONLY_MOVES.includes(move) && ctx.hasChildren', new: 'ctx.hasChildren' },
  { id: 'N25 a field is not checked', old: NOT_ALLOWED, new: '' },
  { id: 'N26 one allowed field excuses the rest', old: 'ctx.fields.some((f) => !allowed.includes(f))', new: 'ctx.fields.every((f) => !allowed.includes(f))' },
  { id: 'N27 a required field is not checked', old: REQUIRED, new: '' },
  { id: 'N28 one required field excuses the rest', old: 'required.some((f) => !ctx.fields.includes(f))', new: 'required.every((f) => !ctx.fields.includes(f))' },
  { id: 'N29 the required field is read before the allowed ones', old: NOT_ALLOWED + "  const required = REQUEST_MOVE_REQUIRED_FIELDS[move] ?? [];\n" + REQUIRED,
    new: "  const required = REQUEST_MOVE_REQUIRED_FIELDS[move] ?? [];\n" + REQUIRED + NOT_ALLOWED },
  { id: 'N30 a move that must carry a reason need not', old: "  if ((requestMoveEntersNeedsYou(move) || reasons.length > 0) && ctx.reason === null) return refuse('reason-required');\n", new: '' },
  { id: 'N31 only an entering move must carry a reason', old: ' || reasons.length > 0) && ctx.reason === null', new: ') && ctx.reason === null' },
  { id: 'N32 a reason is not checked', old: "  if (ctx.reason !== null && !reasons.includes(ctx.reason)) return refuse('reason-not-allowed');\n", new: '' },
  { id: 'N33 a move with no reasons takes any', old: 'ctx.reason !== null && !reasons.includes(ctx.reason)', new: 'ctx.reason !== null && reasons.length > 0 && !reasons.includes(ctx.reason)' },
  { id: 'N34 the reasons are read before the fields', old: NOT_ALLOWED + "  const required = REQUEST_MOVE_REQUIRED_FIELDS[move] ?? [];\n" + REQUIRED + "  const reasons = reasonsOfMove(move);\n"
    + "  if ((requestMoveEntersNeedsYou(move) || reasons.length > 0) && ctx.reason === null) return refuse('reason-required');\n",
  new: "  const reasons = reasonsOfMove(move);\n  if ((requestMoveEntersNeedsYou(move) || reasons.length > 0) && ctx.reason === null) return refuse('reason-required');\n"
    + NOT_ALLOWED + "  const required = REQUEST_MOVE_REQUIRED_FIELDS[move] ?? [];\n" + REQUIRED },
  { id: 'N35 the answer lands on the state it left', old: '  return { ok: true, to: row.to };\n}\n\n/** The insert', new: '  return { ok: true, to: state };\n}\n\n/** The insert' },
  { id: 'N36 every move is read from the drop row', old: "const row = requestTransition(move);\n  if (actor === 'overlord'", new: "const row = requestTransition('drop');\n  if (actor === 'overlord'" },
]);

const OPEN_SET = set(openMoveVerdictCases, [
  { id: 'O1 the wrong actor opens', old: 'actor === row.actor ?', new: "actor !== 'server' ?" },
  { id: 'O2 a request opens in another state', old: "{ ok: true, to: row.to } : { ok: false", new: "{ ok: true, to: 'routed' } : { ok: false" },
  { id: 'O3 the row is another move\'s', old: "requestTransition('open')", new: "requestTransition('route')" },
  { id: 'O4 nobody opens', old: "{ ok: true, to: row.to } : { ok: false, why: 'wrong-actor' }", new: "{ ok: false, why: 'wrong-actor' } : { ok: false, why: 'wrong-actor' }" },
]);

const CLOCKED_LINE = '.filter((s) => !UNCLOCKED_REQUEST_STATES.includes(s))';

const FOLLOW_SET = set(followUpAfterMoveCases, [
  { id: 'F1 an open child leaves the clock', old: '  if (m.openChildren > 0) return null;\n', new: '' },
  { id: 'F2 two open children are needed', old: 'm.openChildren > 0', new: 'm.openChildren > 1' },
  { id: 'F3 every state is clocked', old: '  if (!CLOCKED_REQUEST_STATES.includes(m.to)) return null;\n', new: '' },
  { id: 'F4 the promise is ignored', old: 'm.promiseAt ?? m.at + REQUEST_NEXT_MOVE_MS', new: 'm.at + REQUEST_NEXT_MOVE_MS' },
  { id: 'F5 a promise of zero is none', old: 'm.promiseAt ?? m.at + REQUEST_NEXT_MOVE_MS', new: 'm.promiseAt || m.at + REQUEST_NEXT_MOVE_MS' },
  { id: 'F6 the clock is due at once', old: 'm.promiseAt ?? m.at + REQUEST_NEXT_MOVE_MS', new: 'm.promiseAt ?? m.at' },
  { id: 'F7 the unclocked states are clocked', old: CLOCKED_LINE, new: '.filter(() => true)' },
  { id: 'F8 only the unclocked states are clocked', old: CLOCKED_LINE, new: '.filter((s) => UNCLOCKED_REQUEST_STATES.includes(s))' },
]);

const PARENT_SET = set(parentClockAfterChildMoveCases, [
  { id: 'P1 a parent with an open child is clocked', old: '  if (p.openChildrenAfter !== 0) return null;\n', new: '' },
  { id: 'P2 one open child is none', old: 'p.openChildrenAfter !== 0', new: 'p.openChildrenAfter > 1' },
  { id: 'P3 every parent state is clocked', old: '  if (!CLOCKED_REQUEST_STATES.includes(p.parentState)) return null;\n', new: '' },
  { id: 'P4 the clock is due at once', old: 'p.at + REQUEST_NEXT_MOVE_MS', new: 'p.at' },
  { id: 'P5 the unclocked states are clocked', old: CLOCKED_LINE, new: '.filter(() => true)' },
]);

const ANSWERED_SET = set(answeredSinceNeedsYouCases, [
  { id: 'A1 an entry does not withdraw an answer', old: 'if (enters) { entered = true; answered = false; }', new: 'if (enters) { entered = true; }' },
  { id: 'A2 an answer always answers', old: "answered = entered;", new: 'answered = true;' },
  { id: 'A3 an unknown word is not an entry', old: ": m.toState === 'needs-you';", new: ': false;' },
  { id: 'A4 every word is read by its toState', old: "isRequestMove(m.move) ? requestMoveEntersNeedsYou(m.move) : m.toState === 'needs-you'", new: "m.toState === 'needs-you'" },
  { id: 'A5 an entry is not remembered', old: 'if (enters) { entered = true; answered = false; }', new: 'if (enters) { answered = false; }' },
  { id: 'A6 an answer needs no entry', old: 'let entered = false;', new: 'let entered = true;' },
  { id: 'A7 any move to needs-you answers', old: "else if (m.move === 'answer-recorded') answered = entered;", new: "else if (m.toState === 'needs-you') answered = entered;" },
  { id: 'A8 the answer is not read', old: "else if (m.move === 'answer-recorded') answered = entered;", new: '' },
  { id: 'A9 a move that enters is read by the first answer only', old: 'if (enters) {', new: 'if (enters && !answered) {' },
]);

const CLOSE_SET = set(closeUnownedVerdictCases, [
  { id: 'C1 any state closes', old: "  if (f.state !== 'received') return 'not-received';\n", new: '' },
  { id: 'C2 done is not received', old: "f.state !== 'received'", new: "f.state === 'done'" },
  { id: 'C3 an open child is not read', old: "  if (f.openChildren > 0) return 'has-open-children';\n", new: '' },
  { id: 'C4 two open children are needed', old: 'f.openChildren > 0', new: 'f.openChildren > 1' },
  { id: 'C5 an act is not read', old: "  if (f.actKindsOnIt.some((k) => !CLOSE_UNOWNED_ACT_KINDS.includes(k))) return 'has-acts';\n", new: '' },
  { id: 'C6 every act must be foreign', old: 'f.actKindsOnIt.some((k) => !CLOSE_UNOWNED_ACT_KINDS.includes(k))', new: 'f.actKindsOnIt.every((k) => !CLOSE_UNOWNED_ACT_KINDS.includes(k))' },
  { id: 'C7 the acts are read before the children',
    old: "  if (f.openChildren > 0) return 'has-open-children';\n  if (f.actKindsOnIt.some((k) => !CLOSE_UNOWNED_ACT_KINDS.includes(k))) return 'has-acts';\n",
    new: "  if (f.actKindsOnIt.some((k) => !CLOSE_UNOWNED_ACT_KINDS.includes(k))) return 'has-acts';\n  if (f.openChildren > 0) return 'has-open-children';\n" },
  { id: 'C8 its own open is an act', old: "CLOSE_UNOWNED_ACT_KINDS: readonly string[] = ['open-request']", new: 'CLOSE_UNOWNED_ACT_KINDS: readonly string[] = []' },
  { id: 'C9 the state is read after the children',
    old: "  if (f.state !== 'received') return 'not-received';\n  if (f.openChildren > 0) return 'has-open-children';\n",
    new: "  if (f.openChildren > 0) return 'has-open-children';\n  if (f.state !== 'received') return 'not-received';\n" },
]);

const BOUND = "  if (c.ids.length > REQUEST_BOUNDS.cites) return refused('too-large', 'too-many', null);\n";
const REPEAT = "    if (seen.has(id)) return refused('bad-request', 'repeated', id);\n";
const MISSING = "    if (fact === undefined) return refused('unmeasured', 'unread', id, 'no fact was read for this id');\n";
const UNMEASURED = "    if (fact.read === 'unmeasured') return refused('unmeasured', 'unread', id, fact.why);\n";
const ABSENT = "  for (const { id, fact } of measured) if (fact.read === 'absent') return refused('said-not-operator', 'absent', id);\n";
const CHANGED = "  for (const { id, fact } of ok) if (!fact.hashMatches) return refused('said-not-operator', 'changed', id);\n";
const SPENT = "    for (const { id, fact } of ok) if (fact.state === 'spent') return refused('said-not-operator', 'spent', id);\n";
const WINDOW = "    for (const { id, fact } of ok) if (c.now - fact.at > ROOT_FOUND_WINDOW_MS) return refused('said-not-operator', 'spent', id);\n";

const CITE_SET = set(citationVerdictCases, [
  { id: 'Q1 nine ids is not too many', old: 'c.ids.length > REQUEST_BOUNDS.cites', new: 'c.ids.length > REQUEST_BOUNDS.cites + 1' },
  { id: 'Q2 eight ids is too many', old: 'c.ids.length > REQUEST_BOUNDS.cites', new: 'c.ids.length >= REQUEST_BOUNDS.cites' },
  { id: 'Q3 the bound is not read', old: BOUND, new: '' },
  { id: 'Q4 a repeat is not read', old: REPEAT, new: '' },
  { id: 'Q5 a repeat is not remembered', old: '    seen.add(id);\n', new: '' },
  { id: 'Q6 a missing fact is absent', old: MISSING, new: "    if (fact === undefined) return refused('said-not-operator', 'absent', id);\n" },
  { id: 'Q7 a missing fact is not read', old: MISSING, new: "    if (fact === undefined) continue;\n" },
  { id: 'Q8 an unmeasured fact is not read', old: UNMEASURED, new: '' },
  { id: 'Q9 an unmeasured fact is absent', old: UNMEASURED, new: "    if (fact.read === 'unmeasured') return refused('said-not-operator', 'absent', id);\n" },
  { id: 'Q10 an unmeasured fact loses its reason', old: "refused('unmeasured', 'unread', id, fact.why)", new: "refused('unmeasured', 'unread', id)" },
  { id: 'Q11 absent is read before unmeasured, id by id',
    old: UNMEASURED + '    measured.push({ id, fact });\n',
    new: "    if (fact.read === 'absent') return refused('said-not-operator', 'absent', id);\n" + UNMEASURED + '    measured.push({ id, fact });\n' },
  { id: 'Q12 an absent id is not read', old: ABSENT, new: '' },
  { id: 'Q13 a changed hash is not read', old: CHANGED, new: '' },
  { id: 'Q14 a changed hash is read before absence', old: ABSENT + "  const ok = measured.map((m) => ({ id: m.id, fact: m.fact as Extract<CitationFact, { read: 'ok' }> }));\n" + CHANGED,
    new: "  const ok = measured.map((m) => ({ id: m.id, fact: m.fact as Extract<CitationFact, { read: 'ok' }> }));\n" + CHANGED + ABSENT },
  { id: 'Q15 a spent state is not read', old: SPENT, new: '' },
  { id: 'Q16 the window is not read', old: WINDOW, new: '' },
  { id: 'Q17 exactly a day is spent', old: 'c.now - fact.at > ROOT_FOUND_WINDOW_MS', new: 'c.now - fact.at >= ROOT_FOUND_WINDOW_MS' },
  { id: 'Q18 a day and an hour is the window', old: 'c.now - fact.at > ROOT_FOUND_WINDOW_MS', new: 'c.now - fact.at > ROOT_FOUND_WINDOW_MS + 3_600_000' },
  { id: 'Q19 the window is read before the state', old: SPENT + WINDOW, new: WINDOW + SPENT },
  { id: 'Q20 a child meets the root rules', old: '  if (c.root) {\n', new: '  if (true) {\n' },
  { id: 'Q21 a root meets the child rule', old: '  } else {\n    for (const { id } of ok)', new: '  }\n  {\n    for (const { id } of ok)' },
  { id: 'Q22 a null root list cites everything', old: 'c.rootCites === null || !c.rootCites.has(id)', new: 'c.rootCites !== null && !c.rootCites.has(id)' },
  { id: 'Q23 the root list is not read', old: 'c.rootCites === null || !c.rootCites.has(id)', new: 'c.rootCites === null' },
  { id: 'Q24 a cite is always a root cite', old: 'root: c.root }', new: 'root: true }' },
  { id: 'Q25 a cite loses its hash', old: 'sha256: fact.sha256,', new: "sha256: ''," },
  { id: 'Q26 the cites come back reversed', old: 'cites: ok.map(', new: 'cites: [...ok].reverse().map(' },
  { id: 'Q27 the first of the cites only', old: 'cites: ok.map(', new: 'cites: ok.slice(0, 1).map(' },
  { id: 'Q28 a refusal loses its id', old: "): CitationAnswer => ({ kind: 'refused', word, detail, id, why });",
    new: "): CitationAnswer => ({ kind: 'refused', word, detail, id: null, why });" },
]);

const ID_SET = set(nextRequestIdCases, [
  { id: 'R1 the lower of the two', old: 'Math.max(', new: 'Math.min(' },
  { id: 'R2 the highest itself', old: '?? 0) + 1;', new: '?? 0) + 0;' },
  { id: 'R3 the store only', old: 'Math.max(storeHighest ?? 0, journalHighest ?? 0)', new: '(storeHighest ?? 0)' },
  { id: 'R4 the journal only', old: 'Math.max(storeHighest ?? 0, journalHighest ?? 0)', new: '(journalHighest ?? 0)' },
  { id: 'R5 a null store is one', old: 'storeHighest ?? 0', new: 'storeHighest ?? 1' },
  { id: 'R6 a null journal is one', old: 'journalHighest ?? 0', new: 'journalHighest ?? 1' },
  { id: 'R7 the sum of the two', old: 'Math.max(storeHighest ?? 0, journalHighest ?? 0)', new: '((storeHighest ?? 0) + (journalHighest ?? 0))' },
]);

// The boot pass's reader of cited messages (Task A4): its three answers kept apart, and the filter that reads roots only. It is an
// L3 reader, not a decider, and has its set because its two sets decide what the boot pass spends (the first part's review).
const STORE_MODULE = path.join(ROOT, 'server/src/coord/overlordRequestStore.ts');
const STORE_KEY = 'server/src/coord/overlordRequestStore.ts';
const BOOT_READ_SET: MutantSet<CitedReaderModule> = { modulePath: STORE_MODULE, suite: citedMessagesForBootCases, mutants: [
  { id: 'B1 every citation is a root', old: '      if (num(r.root) === 1) rootCited.add(id);\n', new: '      rootCited.add(id);\n' },
  { id: 'B2 a non-root is not cited', old: '      cited.add(id);\n      if (num(r.root) === 1) rootCited.add(id);\n',
    new: '      if (num(r.root) === 1) { cited.add(id); rootCited.add(id); }\n' },
  { id: 'B3 no table is measured and empty', old: "if (t === undefined) return { kind: 'absent' };",
    new: "if (t === undefined) return { kind: 'measured', cited: new Set<number>(), rootCited: new Set<number>() };" },
  { id: 'B4 a bad id is skipped', old: "if (id === null) return { kind: 'unmeasured', why: 'a citation row holds no integer message id' };",
    new: 'if (id === null) continue;' },
  { id: 'B5 a failed read is absent', old: "    return { kind: 'unmeasured', why: errText(e) };\n", new: "    return { kind: 'absent' };\n" },
  { id: 'B6 any root value is a root', old: 'if (num(r.root) === 1) rootCited.add(id);', new: 'if (num(r.root) !== null) rootCited.add(id);' },
  { id: 'B7 a bad request id is skipped', old: "if (requestId === null) return { kind: 'unmeasured', why: 'a citation row holds no integer request id' };",
    new: 'if (requestId === null) continue;' },
  { id: 'B8 a pair is not kept', old: '      citing.push({ requestId, messageId: id });\n', new: '' },
  { id: 'B9 the pairs in table order', old: ' ORDER BY requestId, messageId', new: '' },
] };

// The spend arm's decider (Task A4, RQ11, F14), in the private store's messages file; its set lives here beside the reader's.
const MESSAGES_MODULE = path.join(ROOT, 'server/src/operatorModel/messages.ts');
const MESSAGES_KEY = 'server/src/operatorModel/messages.ts';
const FLOOR = "if (floor !== undefined && floor.kind === 'floor' && row.id <= floor.id) return 'spend';";
const SPEND_SET: MutantSet<BootSpendModule> = { modulePath: MESSAGES_MODULE, suite: bootSpendCases, mutants: [
  { id: 'S1 a spent row is judged again', old: "  if (row.state === 'spent') return 'keep';\n", new: '' },
  { id: 'S2 an unmeasured read is judged', old: "cites.kind === 'not-applicable' || cites.kind === 'unmeasured'", new: "cites.kind === 'not-applicable'" },
  { id: 'S3 a not-applicable read is judged', old: "cites.kind === 'not-applicable' || cites.kind === 'unmeasured'", new: "cites.kind === 'unmeasured'" },
  { id: 'S4 a root citation is not read', old: "  if (cites.rootCited?.has(row.id) === true) return 'spend';\n", new: '' },
  { id: 'S5 any citation spends', old: 'cites.rootCited?.has(row.id) === true', new: 'cites.cited.has(row.id)' },
  { id: 'S6 the floor itself is kept', old: 'row.id <= floor.id', new: 'row.id < floor.id' },
  { id: 'S7 one above the floor spends', old: 'row.id <= floor.id', new: 'row.id <= floor.id + 1' },
  { id: 'S8 any floor word spends', old: FLOOR, new: "if (floor !== undefined && (floor.kind !== 'floor' || row.id <= floor.id)) return 'spend';" },
  { id: 'S9 the floor is not read', old: `  ${FLOOR}\n`, new: '' },
] };

// The attested quote's decider (request ids B, Task B2, Table 5), in the private store's context; its cases are the oracle's,
// written from Table 5 without the decider (`attestedQuoteCases.ts`). Q1 and Q2 are the plan's two mutants.
const QUOTE_MODULE = path.join(ROOT, 'server/src/operatorModel/attestedQuote.ts');
const QUOTE_KEY = 'server/src/operatorModel/attestedQuote.ts';
const HASH_GUARD = '      if (r.sha256 !== c.storedSha) return { messageId, noLongerOnRecord: true };\n';
const QUOTE_UNMEASURED = "case 'unmeasured': return { messageId, unmeasured: true };";
const UNKNOWN = 'default: return { messageId, unmeasured: true };';
const QUOTE_SET: MutantSet<AttestedQuoteModule> = { modulePath: QUOTE_MODULE, suite: attestedQuoteCases, mutants: [
  { id: 'Q1 a hash mismatch passes', old: 'if (r.sha256 !== c.storedSha)', new: 'if (r.sha256 === c.storedSha)' },
  { id: 'Q2 unmeasured is withdrawn', old: QUOTE_UNMEASURED, new: "case 'unmeasured': return { messageId, withdrawn: true };" },
  { id: 'Q3 unmeasured is no longer on record', old: QUOTE_UNMEASURED, new: "case 'unmeasured': return { messageId, noLongerOnRecord: true };" },
  { id: 'Q4 the hash is not read', old: HASH_GUARD, new: '' },
  { id: 'Q5 gone is no longer on record', old: "case 'gone': return { messageId, withdrawn: true };",
    new: "case 'gone': return { messageId, noLongerOnRecord: true };" },
  { id: 'Q6 absent is withdrawn', old: "case 'absent': return { messageId, noLongerOnRecord: true };",
    new: "case 'absent': return { messageId, withdrawn: true };" },
  { id: 'Q7 an unknown read is withdrawn', old: UNKNOWN, new: 'default: return { messageId, withdrawn: true };' },
  { id: 'Q8 the input order is kept', old: '[...cites].sort((a, b) => a.messageId - b.messageId).map(lineOf)', new: 'cites.map(lineOf)' },
  { id: 'Q9 the newest first', old: 'a.messageId - b.messageId', new: 'b.messageId - a.messageId' },
  { id: 'Q10 the request id is lost', old: 'return { requestId, lines };', new: 'return { requestId: 0, lines };' },
  { id: 'Q11 an attested line loses its time', old: 'return { messageId, at: r.at, text: r.text };',
    new: 'return { messageId, at: 0, text: r.text };' },
  { id: 'Q12 the input is sorted in place', old: '[...cites].sort(', new: '(cites as CitedRead[]).sort(' },
  { id: 'Q13 the compare ignores case', old: 'if (r.sha256 !== c.storedSha)', new: 'if (r.sha256.toLowerCase() !== c.storedSha.toLowerCase())' },
  { id: 'Q14 a prefix of the stored hash passes', old: 'if (r.sha256 !== c.storedSha)', new: 'if (!c.storedSha.startsWith(r.sha256))' },
  { id: 'Q15 a changed text keeps its words', old: HASH_GUARD,
    new: '      if (r.sha256 !== c.storedSha) return { messageId, at: r.at, text: r.text };\n' },
  { id: 'Q16 an unknown read is attested', old: UNKNOWN, new: "default: return { messageId, at: 0, text: '' };" },
] };

// The code shortlist (Tasks B1 and B2, §7): its four deciders, in `requestShortlist.ts`, with the cases of `shortlistCases.ts`.
const SHORTLIST_MODULE = path.join(ROOT, 'server/src/coord/requestShortlist.ts');
const SHORTLIST_KEY = 'server/src/coord/requestShortlist.ts';
const shortSet = (cases: (m: ShortlistModule) => Record<string, SuiteCase>, mutants: MutantSet<ShortlistModule>['mutants']):
  MutantSet<ShortlistModule> => ({ modulePath: SHORTLIST_MODULE, mutants, suite: cases });
const RANK = 'b.claimHits - a.claimHits || b.touchedHits - a.touchedHits';

const SHORTLIST_SET = shortSet(codeShortlistCases, [
  { id: 'K1 history outranks a claim (the first two keys swapped)', old: RANK, new: 'b.touchedHits - a.touchedHits || b.claimHits - a.claimHits' },
  { id: 'K2 no cut', old: 'candidates.slice(0, SHORTLIST_MAX)', new: 'candidates' },
  { id: 'K3 a programme not live is a candidate', old: '.filter((p) => live.has(p))', new: '' },
  { id: 'K4 a claim of another project meets the path', old: 'c.project === e.project && c.paths', new: 'c.paths' },
  { id: 'K5 a touched hit of another project counts', old: 'h.project === e.project && h.file === e.path', new: 'h.file === e.path' },
  { id: 'K6 touched matches by directory', old: 'h.file === e.path', new: 'pathsOverlap(e.path, h.file)' },
  { id: 'K7 claims match exactly', old: 'c.paths.some((p) => pathsOverlap(e.path, p))', new: 'c.paths.some((p) => p === e.path)' },
  { id: 'K8 a programme with no hit is kept', old: '    if (claimHits + touchedHits === 0) continue;\n', new: '' },
  { id: 'K9 the newest is not read', old: '|| (b.newest ?? -1) - (a.newest ?? -1) ', new: '' },
  { id: 'K10 the oldest ranks first', old: '(b.newest ?? -1) - (a.newest ?? -1)', new: '(a.newest ?? -1) - (b.newest ?? -1)' },
  { id: 'K11 an unknown time ranks first', old: '(b.newest ?? -1) - (a.newest ?? -1)', new: '(b.newest ?? Infinity) - (a.newest ?? Infinity) || 0' },
  { id: 'K12 slugs rank backwards', old: "(a.programme < b.programme ? -1 : a.programme > b.programme ? 1 : 0)", new: "(a.programme < b.programme ? 1 : a.programme > b.programme ? -1 : 0)" },
  { id: 'K13 claims-only counts claims, not paths', old: "new Set(own.flatMap((c) => c.paths.map((p) => `${c.project}\\0${p}`))).size", new: 'own.length' },
  { id: 'K15 a partial read counts nothing', old: "input.touched.kind === 'measured' || input.touched.kind === 'partial' ? input.touched.hits : []", new: "input.touched.kind === 'measured' ? input.touched.hits : []" },
  { id: 'K16 a repeated path counts twice', old: 'input.expected.filter((e, i) => input.expected.findIndex((x) => sameExpected(x, e)) === i)', new: 'input.expected' },
  { id: 'K17 an unreadable live read admits every programme', old: "input.live.kind === 'measured' ? input.live.live : new Set<string>()", new: "input.live.kind === 'measured' ? input.live.live : { has: () => true }" },
  { id: 'K18 the touched words are dropped', old: "    : input.touched.kind === 'unmeasured' ? [input.touched.why] : [];", new: '    : [];' },
  { id: 'K19 claim hits count claims', old: '        if (meeting.length > 0) claimHits += 1;\n', new: '        claimHits += meeting.length;\n' },
]);

const REQUEST_SET = shortSet(touchedRequestCases, [
  { id: 'Q1 every path is read', old: 'expected.slice(0, SHORTLIST_TOUCHED_PATHS)', new: 'expected' },
  { id: 'Q2 a ninth path is not named', old: "(w === 'more-than-eight' && expected.length > SHORTLIST_TOUCHED_PATHS) || ", new: '' },
  { id: 'Q3 a refused path is asked', old: "    if (!touchedPathOk(e.path)) { refused = true; continue; }\n", new: '' },
  { id: 'Q4 a refused path is not named', old: " || (w === 'path-refused' && refused)", new: '' },
  { id: 'Q5 a repeated path is asked twice', old: 'if (!paths.includes(e.path)) paths.push(e.path);', new: 'paths.push(e.path);' },
  { id: 'Q6 an empty request is sent', old: '  if (paths.length === 0) return null;\n', new: '' },
  { id: 'Q7 a leading dash is a path', old: "typeof p === 'string' && !p.startsWith('-') && ", new: "typeof p === 'string' && " },
  { id: 'Q8 any character is a path', old: 'PATH_CHARS.test(p) && ', new: '' },
  { id: 'Q9 the path bound is not read', old: ' && utf8Bytes(p) <= OVERLORD_HISTORY_TOUCHED_PATH_MAX', new: '' },
  { id: 'Q10 a path need not be normalised', old: '\n    && normalizeClaimPath(p) === p', new: '' },
  // Fix round 1 (review 4232 F1): the bound is touched's own, never the request record's 512.
  { id: "Q11 the path bound is the request record's", old: ' && utf8Bytes(p) <= OVERLORD_HISTORY_TOUCHED_PATH_MAX', new: ' && utf8Bytes(p) <= 512' },
]);

const ANSWER_SET = shortSet(touchedAnswerCases, [
  { id: 'A1 no agent is always not served', old: "no(linkDown ? 'link-down' : 'not-served')", new: "no('not-served')" },
  { id: 'A2 a lost read is not served', old: "    case 'lost': return no('answer-lost');\n", new: "    case 'lost': return no('not-served');\n" },
  { id: 'A3 a busy slot is a deadline', old: "    case 'busy': return no('busy');\n", new: "    case 'busy': return no('deadline');\n" },
  { id: 'A4 an older agent is refused', old: "refusedAsUnknownVerb(a.word) ? 'not-served' : 'refused'", new: "'refused'" },
  { id: 'A4b every refused request is not served', old: "refusedAsUnknownVerb(a.word) ? 'not-served' : 'refused'", new: "'not-served'" },
  { id: 'A5 an unreadable history is a refusal', old: "    case 'store-refused': return no('history-unreadable');\n", new: "    case 'store-refused': return no('refused');\n" },
  { id: 'A6 an item naming another path is taken', old: " || v['file'] !== file", new: '' },
  { id: 'A7 an item for another index is taken', old: " || v['asked'] !== i) return null;", new: ') return null;' },
  { id: 'A9 a session id is not checked', old: "!isRegistryId(s['ccrcId']) || ", new: "typeof s['ccrcId'] !== 'string' || " },
  { id: 'A10 a session time is not checked', old: " || !timeOk(s['latestMs'])", new: '' },
  { id: 'A11 the sessions bound is not read', old: '  if (sessions.length > OVERLORD_HISTORY_TOUCHED_SESSIONS_MAX) return null;\n', new: '' },
  { id: 'A13 fewer items is not budget', old: 'a.items.length < asked.paths.length || ', new: '' },
  { id: 'A14 an item that is not whole is whole', old: '    if (!it.whole) cut = true;\n', new: '' },
  { id: 'A15 a refused item is not named', old: " || (w === 'item-refused' && refused)", new: '' },
  { id: 'A16 the request words are dropped', old: 'asked.partial.includes(w) || ', new: '' },
  { id: 'A17 a timeout is link-down', old: "    case 'timeout': return no('deadline');\n", new: "    case 'timeout': return no('link-down');\n" },
  // Fix round 1 (review 4232): F3, lost keeps its own word; F4, a time is a safe count; F1, a path the runner refused costs
  // that path alone, and only at its own index and path.
  { id: 'A18 a lost read is the link', old: "    case 'lost': return no('answer-lost');\n", new: "    case 'lost': return no('link-down');\n" },
  { id: 'A19 a fractional or unsafe time is a time', old: 'Number.isSafeInteger(v) && v >= 0', new: 'v >= 0' },
  { id: 'A20 a refused path is a refused item', old: "  if (v['pathRefused'] === true) return 'path-refused';\n", new: '' },
  { id: 'A21 a refused path is not named', old: " || (w === 'path-refused' && pathRefused)", new: '' },
  { id: "A22 a refused path's index and path are not checked",
    old: "  if (file === undefined || v['file'] !== file) return null;\n  if (v['pathRefused'] === true) return 'path-refused';\n",
    new: "  if (v['pathRefused'] === true) return 'path-refused';\n  if (file === undefined || v['file'] !== file) return null;\n" },
  // The carries of review 4244 (F3, F6): a refused path at a later index and beside a cut, and the forged item that marks a
  // path refused and carries sessions, whose answer is pinned as measured behaviour.
  { id: 'A23 a refused path is taken at the first index only', old: "  if (v['pathRefused'] === true) return 'path-refused';\n", new: "  if (v['pathRefused'] === true && i === 0) return 'path-refused';\n" },
  { id: 'A24 a refused path hides the budget', old: "(w === 'budget' && budget)", new: "(w === 'budget' && budget && !pathRefused)" },
  { id: 'A25 a refused path that carries sessions is read', old: "  if (v['pathRefused'] === true) return 'path-refused';\n", new: "  if (v['pathRefused'] === true && !Array.isArray(v['sessions'])) return 'path-refused';\n" },
  { id: 'A26 a refused path that carries sessions is refused', old: "  if (v['pathRefused'] === true) return 'path-refused';\n", new: "  if (v['pathRefused'] === true) return Array.isArray(v['sessions']) ? null : 'path-refused';\n" },
]);

const READ_SET = shortSet(touchedReadCases, [
  { id: 'R1 only the first programme counts', old: 'for (const run of runs.runs.get(r.ccrcId) ?? [])', new: 'for (const run of (runs.runs.get(r.ccrcId) ?? []).slice(0, 1))' },
  { id: 'R2 an unreadable runs read is empty', old: "  if (runs.kind === 'unmeasured') return { kind: 'unmeasured', why: 'runs-unreadable' };\n", new: "  if (runs.kind === 'unmeasured') return { kind: 'measured', hits: [] };\n" },
  { id: 'R3 a partial read is measured', old: "answer.partial.length === 0 ? { kind: 'measured', hits }", new: "true ? { kind: 'measured', hits }" },
]);

// The request ids B fetch's three deciders (Task B3): the fetch-time name check, the recipient rule and the store read's mapping.
// Their cases are `quoteNamesCases.ts` and `mailFetchCases.ts`. QN1 to QN3 are the coordinator's three for the name check.
const NAMES_MODULE = path.join(ROOT, 'server/src/operatorModel/quoteNames.ts');
const NAMES_KEY = 'server/src/operatorModel/quoteNames.ts';
const NAMES_VERDICT = 'return hits.some((h) => !own.has(h)) ? withheld(l.messageId) : l;';
const NAMES_UNREADABLE = 'quote.lines.map((l) => (isAttested(l) ? withheld(l.messageId) : l))';
const NAMES_SET: MutantSet<QuoteNamesModule> = { modulePath: NAMES_MODULE, suite: quoteNamesCases, mutants: [
  { id: 'QN1 the own names are not subtracted', old: NAMES_VERDICT, new: 'return hits.length > 0 ? withheld(l.messageId) : l;' },
  { id: 'QN2 an unreadable list renders', old: NAMES_UNREADABLE, new: 'quote.lines' },
  { id: 'QN3 a hit is rendered', old: NAMES_VERDICT, new: 'return hits.some((h) => !own.has(h)) ? l : l;' },
  { id: 'QN4 a list never uploaded withholds', old: "  if (list.state === 'none') return { requestId: quote.requestId, lines: quote.lines };\n", new: '' },
  { id: 'QN5 a list the matcher refuses renders', old: 'catch { return withheld(l.messageId); }', new: 'catch { return l; }' },
  { id: 'QN6 the own names hashed under the salt', old: 'entriesOf(name, mode, key)', new: 'entriesOf(name, mode)' },
  { id: 'QN7 an unreadable list withholds every line', old: NAMES_UNREADABLE, new: 'quote.lines.map((l) => withheld(l.messageId))' },
] };
const FETCH_MODULE = path.join(ROOT, 'server/src/coord/requestMail.ts');
const FETCH_KEY = 'server/src/coord/requestMail.ts';
const FETCH_SET: MutantSet<MailFetchVerdictModule> = { modulePath: FETCH_MODULE, suite: mailFetchVerdictCases, mutants: [
  { id: 'MF1 the recipient is not compared', old: "  if (c.pair.fromId !== mail.toId) return { refuse: 'unknown-recipient' };\n", new: '' },
  { id: 'MF2 the console widens ordinary mail', old: "return c.token ? { serve: 'as-before' }", new: "return c.token || c.console ? { serve: 'as-before' }" },
  { id: 'MF3 no console arm', old: "  if (c.console) return { serve: 'quoted', via: 'console' };\n", new: '' },
  { id: 'MF4 no pair needed', old: "  if (c.pair === 'absent') return { refuse: 'bad-kind' };\n", new: '' },
  { id: 'MF5 no token needed', old: "  if (!c.token) return { refuse: 'unauthenticated' };\n", new: '' },
  { id: 'MF6 every mail is under the rule', old: '(mailFromId: string): boolean => mailFromId === OVERLORD_IDENTITY;',
    new: "(mailFromId: string): boolean => mailFromId !== '';" },
] };
const CITED_MODULE = path.join(ROOT, 'server/src/coord/mailFetch.ts');
const CITED_KEY = 'server/src/coord/mailFetch.ts';
const CITED_SET: MutantSet<CitedReadModule> = { modulePath: CITED_MODULE, suite: citedReadCases, mutants: [
  { id: 'CR1 off the record is absent', old: "return { messageId, storedSha, read: { kind: 'off-record' } };",
    new: "return { messageId, storedSha, read: { kind: 'absent' } };" },
  { id: 'CR2 unmeasured is absent', old: "if (r.kind === 'unmeasured') return { messageId, storedSha, read: { kind: 'unmeasured' } };",
    new: "if (r.kind === 'unmeasured') return { messageId, storedSha, read: { kind: 'absent' } };" },
  { id: 'CR3 the stored hash stands for the rehash', old: 'sha256: v.rehash', new: 'sha256: storedSha' },
  { id: 'CR4 off the record read as on it', old: "if (v.kind === 'on-record')", new: "if (v.kind !== 'absent')" },
] };

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const REQUEST_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#nextRequestState`]: NEXT_SET as MutantSet<never>,
  [`${KEY}#openMoveVerdict`]: OPEN_SET as MutantSet<never>,
  [`${KEY}#followUpAfterMove`]: FOLLOW_SET as MutantSet<never>,
  [`${KEY}#parentClockAfterChildMove`]: PARENT_SET as MutantSet<never>,
  [`${KEY}#answeredSinceNeedsYou`]: ANSWERED_SET as MutantSet<never>,
  [`${KEY}#closeUnownedVerdict`]: CLOSE_SET as MutantSet<never>,
  [`${KEY}#citationVerdict`]: CITE_SET as MutantSet<never>,
  [`${KEY}#nextRequestId`]: ID_SET as MutantSet<never>,
  [`${STORE_KEY}#citedMessagesForBoot`]: BOOT_READ_SET as MutantSet<never>,
  [`${MESSAGES_KEY}#bootSpend`]: SPEND_SET as MutantSet<never>,
  [`${SHORTLIST_KEY}#codeShortlist`]: SHORTLIST_SET as MutantSet<never>,
  [`${SHORTLIST_KEY}#touchedRequestOf`]: REQUEST_SET as MutantSet<never>,
  [`${SHORTLIST_KEY}#touchedAnswerOf`]: ANSWER_SET as MutantSet<never>,
  [`${SHORTLIST_KEY}#touchedReadOf`]: READ_SET as MutantSet<never>,
  [`${QUOTE_KEY}#attestedQuoteOf`]: QUOTE_SET as MutantSet<never>,
  [`${NAMES_KEY}#quoteNamesOf`]: NAMES_SET as MutantSet<never>,
  [`${FETCH_KEY}#mailFetchVerdict`]: FETCH_SET as MutantSet<never>,
  [`${CITED_KEY}#citedReadOf`]: CITED_SET as MutantSet<never>,
  ...QUOTE_READS_MUTANT_SETS,   // the quote's builders, beside CR1-CR4 (request ids B, review 4319 F3)
};
