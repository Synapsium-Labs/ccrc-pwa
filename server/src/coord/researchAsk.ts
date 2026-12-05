// The research question's moves and the shadow ask's verdict (Overlord spec §3.9 C91, C95; plan
// docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Tasks 1 and 6). Ring L1, context C5 (Coordination): pure,
// total, no I/O, no clock.
//
// `researchMoveVerdict` reads the one table of moves (`RESEARCH_MOVES`, L0); the private store's mover asks it, and builds its
// `WHERE state IN (…)` from the same table.
//
// `researchShadowAskVerdict` decides what the ask door records and answers in shadow, and does nothing: the body's shape first
// (a malformed body is the door's `bad-request`, recorded nowhere and counted nowhere), then the egress throttle (a throttled ask
// gets a throttled refusal row, runs no check and adds nothing to the count), then every check of C91 and the seeds' URL rule
// (`researchQuestionVerdict`). A refused check is recorded `refused` with its own word and counted as an egress refusal; a
// passing question is recorded `recorded`. In every case the answer is `research-shadow` alone (ruling 4): a check's word is
// never answered, so shadow is no oracle. No name is resolved (D-9351): the seeds' address half (`fetchTargetVerdict`) is not
// asked, and the row records the seeds' addresses `unresolved`. The question is recorded with every part masked.
import {
  RESEARCH_ADDRESS_UNRESOLVED, RESEARCH_FAIL_CAUSES, RESEARCH_MOVES, RESEARCH_SHADOW, RESEARCH_THROTTLED, isResearchState,
  type ResearchQuestion, type ResearchQuestionMalformed, type ResearchVerdicts,
} from '../../../shared/research.js';
import { EGRESS_MASK } from '../../../shared/redact.js';
import { maskStorageTokens, seedNeedsMask, type RegisteredStorageSpans } from './researchFetchTarget.js';
import { questionOf, researchQuestionVerdict, type QuestionFacts, type QuestionStorageChanges } from './researchQuestion.js';

/** Why a move is refused, each word once: the store answers it to its caller, never a route's `error`. */
const RESEARCH_MOVE_REFUSAL_MAP = {
  'unknown-state': 'a state this build does not know', terminal: 'the question is settled', 'not-a-move': 'the move is not in the table',
  'cause-missing': 'failed without a cause', 'cause-unknown': 'a cause this build does not know', 'cause-unexpected': 'a cause on a state that takes none',
} as const;
export type ResearchMoveRefusal = keyof typeof RESEARCH_MOVE_REFUSAL_MAP;
export const RESEARCH_MOVE_REFUSALS = Object.keys(RESEARCH_MOVE_REFUSAL_MAP) as ResearchMoveRefusal[];
/** Whether `v` is a move refusal's word (the kebab census of `mail-routes.test.ts` admits this module's literals through it). */
export const isResearchMoveRefusal = (v: unknown): v is ResearchMoveRefusal =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(RESEARCH_MOVE_REFUSAL_MAP, v);
export type ResearchMoveVerdict = { readonly ok: true } | { readonly ok: false; readonly why: ResearchMoveRefusal };

const CAUSES: ReadonlySet<string> = new Set(RESEARCH_FAIL_CAUSES);

/** Whether a question may move from `from` to `to` with `cause`: the move must be in `RESEARCH_MOVES`, and `failed` takes one
 *  known cause while no other state takes any. A word this build does not know refuses. */
export function researchMoveVerdict(from: string, to: string, cause: string | null): ResearchMoveVerdict {
  if (!isResearchState(from) || !isResearchState(to)) return { ok: false, why: 'unknown-state' };
  const moves = RESEARCH_MOVES[from];
  if (moves.length === 0) return { ok: false, why: 'terminal' };
  if (!moves.includes(to)) return { ok: false, why: 'not-a-move' };
  if (to === 'failed') {
    if (cause === null) return { ok: false, why: 'cause-missing' };
    if (!CAUSES.has(cause)) return { ok: false, why: 'cause-unknown' };
    return { ok: true };
  }
  if (cause !== null) return { ok: false, why: 'cause-unexpected' };
  return { ok: true };
}

/** What the shadow ask reads: the checks' facts, whether the throttle stands, and the masker the recorded text passes. */
export interface ShadowAskFacts {
  readonly question: QuestionFacts;
  readonly throttled: boolean;
  readonly maskText: (text: string) => string;
  readonly registeredSpans: RegisteredStorageSpans;
}

export type ShadowAskVerdict =
  | { readonly kind: 'malformed'; readonly reason: ResearchQuestionMalformed }
  | {
    readonly kind: 'record';
    readonly state: 'recorded' | 'refused';
    /** The question with every part masked: never a part in the clear. */
    readonly question: ResearchQuestion;
    readonly verdicts: ResearchVerdicts;
    /** A passing ask writes no egress row; a throttled row is written but does not add to the count. */
    readonly egress: { readonly door: 'research'; readonly throttled: boolean } | null;
    readonly answer: typeof RESEARCH_SHADOW;
  };

const masked = (
  q: ResearchQuestion, { maskText: mask, registeredSpans }: ShadowAskFacts,
): { readonly question: ResearchQuestion; readonly storage: QuestionStorageChanges } => {
  const changes = (text: string): boolean => mask(text) !== text;
  const storeText = (text: string, kind: 'text' | 'seed' = 'text'): string => {
    const tokens = maskStorageTokens(text, changes, registeredSpans);
    if (kind === 'seed' && (tokens === EGRESS_MASK || seedNeedsMask(text, changes))) return EGRESS_MASK;
    const inherited = mask(text);
    if (tokens === text) return inherited;
    // As with the two inherited masks, two rewrites can erase each other's boundaries.
    return inherited === text ? tokens : EGRESS_MASK;
  };
  let textChanged = false;
  const part = (text: string): string => {
    const stored = storeText(text);
    textChanged ||= stored !== text;
    return stored;
  };
  const question: ResearchQuestion = {
    ask: part(q.ask),
    fields: q.fields.map(({ name, type, options }) => ({
      name: part(name), type,
      ...(options === undefined ? {} : { options: options.map(part) }),
    })),
    seeds: q.seeds.map((text) => storeText(text, 'seed')),
  };
  return { question, storage: { text: textChanged, seeds: question.seeds.map((seed, i) => seed !== q.seeds[i]) } };
};

/** The shadow ask's verdict: what to record and what to answer (see the header). */
export function researchShadowAskVerdict(body: unknown, f: ShadowAskFacts): ShadowAskVerdict {
  const shape = questionOf(body);
  if (typeof shape === 'string') return { kind: 'malformed', reason: shape };
  const { question, storage } = masked(shape, f);
  const record = (state: 'recorded' | 'refused', verdicts: Omit<ResearchVerdicts, 'addresses'>): ShadowAskVerdict => ({
    kind: 'record', state, question, verdicts: { ...verdicts, addresses: RESEARCH_ADDRESS_UNRESOLVED },
    egress: verdicts.refused === null ? null : { door: 'research', throttled: verdicts.refused === RESEARCH_THROTTLED },
    answer: RESEARCH_SHADOW,
  });
  if (f.throttled) return record('refused', { refused: RESEARCH_THROTTLED, seed: null });
  const v = researchQuestionVerdict(body, { ...f.question, storage });
  if (v.verdict === 'malformed') return { kind: 'malformed', reason: v.reason };
  if (v.verdict === 'ok') return record('recorded', { refused: null, seed: null });
  if (v.check === 'seed') return record('refused', { refused: 'seed', seed: { index: v.seed, reason: v.reason } });
  return record('refused', { refused: v.check, seed: null });
}
