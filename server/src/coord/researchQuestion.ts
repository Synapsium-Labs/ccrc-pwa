// The research question's check on the way out (Overlord spec §3.9 C91; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md,
// Task 7). Ring L1, context C5 (Coordination): pure, total, no I/O. Its caller is the shadow ask's verdict (`researchAsk.ts`,
// PR 3), behind the ask door (`single-definition/research-callers.test.ts`).
//
// IN ORDER. First the body's shape (`ask`, `fields`, `seeds` and nothing else, within Table 3.9c's caps): a breach answers
// `malformed` with a closed reason, and the door answers its body-shape word, like any malformed body. Then the four checks,
// over the ask, every field's name, every choice's options and every seed's host, each answering `egress-refused` with no
// detail at the door: the egress or storage mask changes a text part; a part, or any seed read whole (its path, query and fragment decoded),
// quotes an `overlord-only` entry (none exist before W4, so the check refuses nothing yet, and a case pins that it runs; the
// seed's own check answers this question's word, before its address rule answers it as a seed's reason); the private-name list
// hits a part, or cannot be read (`none`, no list ever uploaded, passes, as the decision model's screen reads it); the fleet
// names cannot be read (fix round 1, C1), or `fleetNameHits` hits a part. Last, every seed passes `fetchUrlVerdict`, which runs
// the same four checks over the whole URL. A passing seed still refuses if the storage mask rewrote it. The verdict carries
// each check's own word for the research log (PR 3) beside the one answer word.
import {
  RESEARCH_BOUNDS, RESEARCH_EGRESS_REFUSED, RESEARCH_FIELD_NAME_SOURCE, RESEARCH_FIELD_TYPES,
  type FetchUrlReason, type ResearchField, type ResearchFieldType, type ResearchQuestion, type ResearchQuestionCheck,
  type ResearchQuestionMalformed,
} from '../../../shared/research.js';
import { decisionEgressOf } from './decisionModel.js';
import { decodedRawOf, fetchUrlVerdict, hostSpellingsOf, type FetchUrlFacts } from './researchFetchTarget.js';
import { fleetNameHits } from './researchNames.js';

/** A URL's facts, the texts of the `overlord-only` entries among them (since fix round 1, A1, every URL's). */
export type QuestionFacts = FetchUrlFacts;

/** Whether the same pass that prepared this question for storage rewrote text parts or individual seeds. */
export interface QuestionStorageChanges {
  readonly text: boolean;
  readonly seeds: readonly boolean[];
}

export type ResearchQuestionVerdict =
  | { readonly verdict: 'ok'; readonly question: ResearchQuestion }
  | { readonly verdict: 'malformed'; readonly reason: ResearchQuestionMalformed }
  | { readonly verdict: typeof RESEARCH_EGRESS_REFUSED; readonly check: Exclude<ResearchQuestionCheck, 'seed'> }
  | { readonly verdict: typeof RESEARCH_EGRESS_REFUSED; readonly check: 'seed'; readonly seed: number; readonly reason: FetchUrlReason };

const QUESTION_KEYS: ReadonlySet<string> = new Set(['ask', 'fields', 'seeds']);
const FIELD_KEYS: ReadonlySet<string> = new Set(['name', 'type', 'options']);
const FIELD_NAME = new RegExp(RESEARCH_FIELD_NAME_SOURCE);
const TYPES: ReadonlySet<string> = new Set(RESEARCH_FIELD_TYPES);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const chars = (s: string): number => [...s].length;
const fold = (s: string): string => s.normalize('NFKC').toLowerCase();
const malformed = (reason: ResearchQuestionMalformed): ResearchQuestionVerdict => ({ verdict: 'malformed', reason });
const refused = (check: Exclude<ResearchQuestionCheck, 'seed'>): ResearchQuestionVerdict => ({ verdict: RESEARCH_EGRESS_REFUSED, check });

/** One declared field, or the reason it is malformed. */
function fieldOf(v: unknown): ResearchField | ResearchQuestionMalformed {
  if (!isObject(v) || Object.keys(v).some((k) => !FIELD_KEYS.has(k))) return 'field';
  const { name, type, options } = v;
  if (typeof name !== 'string' || chars(name) > RESEARCH_BOUNDS.fieldNameChars || !FIELD_NAME.test(name)) return 'field-name';
  if (typeof type !== 'string' || !TYPES.has(type)) return 'field-type';
  if (type !== 'choice') return options === undefined ? { name, type: type as ResearchFieldType } : 'options';
  if (!Array.isArray(options) || options.length === 0 || options.length > RESEARCH_BOUNDS.options) return 'options';
  if (!options.every((o) => typeof o === 'string' && o !== '' && chars(o) <= RESEARCH_BOUNDS.optionChars)) return 'options';
  if (new Set(options).size !== options.length) return 'options';
  return { name, type: 'choice', options: [...(options as string[])] };
}

/** The question's shape, or the reason it is malformed. Exported for the shadow ask (PR 3), which reads the shape before the
 *  throttle and runs the checks only past it. */
export function questionOf(body: unknown): ResearchQuestion | ResearchQuestionMalformed {
  if (!isObject(body)) return 'not-an-object';
  if (Object.keys(body).some((k) => !QUESTION_KEYS.has(k))) return 'unknown-key';
  const { ask, fields, seeds = [] } = body;
  if (typeof ask !== 'string' || ask.trim() === '' || chars(ask) > RESEARCH_BOUNDS.askChars) return 'ask';
  if (!Array.isArray(fields) || fields.length === 0 || fields.length > RESEARCH_BOUNDS.fields) return 'fields';
  const out: ResearchField[] = [];
  const names = new Set<string>();
  for (const f of fields) {
    const field = fieldOf(f);
    if (typeof field === 'string') return field;
    if (names.has(field.name)) return 'duplicate-field';
    names.add(field.name);
    out.push(field);
  }
  if (!Array.isArray(seeds) || seeds.length > RESEARCH_BOUNDS.seeds) return 'seeds';
  if (!seeds.every((s) => typeof s === 'string' && s.length <= RESEARCH_BOUNDS.urlChars)) return 'seeds';
  return { ask, fields: out, seeds: [...(seeds as string[])] };
}

/** A seed's host in every spelling `fetchUrlVerdict` reads (fix round 2, F1 and A1: its case kept for the mask, and as
 *  Unicode), or none when it does not parse or decode (the seeds' address rule then refuses it). */
const hostOf = (seed: string): string[] => {
  try { return hostSpellingsOf(seed, new URL(seed).hostname); } catch { return []; }
};

/** A seed read whole for the question's `overlord-only` check, as `fetchUrlVerdict` reads a URL for its name checks: the raw
 *  URL, the raw URL decoded (fix round 2, A1), then its path, query and fragment decoded (only the raw URL when it does not
 *  parse or decode; the address rule then refuses it). The question runs this check over its seeds before the seeds' own
 *  address rule runs it again, so a seed that quotes an entry answers the question's word. */
const seedTextsOf = (seed: string): string[] => {
  try {
    const url = new URL(seed);
    return [seed, decodedRawOf(seed), ...[url.pathname, url.search, url.hash].map((p) => decodeURIComponent(p.replace(/\+/g, ' ')))];
  } catch { return [seed]; }
};

/** The question's verdict: its shape, then the four checks, then the seeds' address rule. */
export function researchQuestionVerdict(
  body: unknown, f: QuestionFacts & { readonly storage: QuestionStorageChanges },
): ResearchQuestionVerdict {
  const question = questionOf(body);
  if (typeof question === 'string') return malformed(question);
  const textParts = [question.ask, ...question.fields.map((x) => x.name), ...question.fields.flatMap((x) => x.options ?? [])];
  const parts = [...textParts, ...question.seeds.flatMap(hostOf)];
  if (f.storage.text || parts.some((t) => f.maskChanges(t))) return refused('mask');
  const entries = f.overlordOnly.map(fold).filter((e) => e !== '');
  const quoted = [...parts, ...question.seeds.flatMap(seedTextsOf)];
  if (quoted.some((t) => entries.some((e) => fold(t).includes(e)))) return refused('overlord-only');
  const egress = decisionEgressOf(parts, f.privateNames);
  if (egress === 'hit') return refused('private-name');
  if (egress === 'unreadable') return refused('private-names-unreadable');
  if (f.fleetNames === 'unmeasured') return refused('fleet-names-unmeasured');
  const fleetNames = f.fleetNames;
  if (parts.some((t) => fleetNameHits(t, fleetNames, f.publicRepositories).length > 0)) return refused('fleet-name');
  for (const [seed, url] of question.seeds.entries()) {
    const v = fetchUrlVerdict(url, f);
    if (v.verdict !== 'ok') return { verdict: RESEARCH_EGRESS_REFUSED, check: 'seed', seed, reason: v.reason };
    if (f.storage.seeds[seed]) return { verdict: RESEARCH_EGRESS_REFUSED, check: 'seed', seed, reason: 'secret' };
  }
  return { verdict: 'ok', question };
}
