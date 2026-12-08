// What the console is told of a session's generation, and its one reader (Overlord wave 355, the operator's request: the
// session's side panel shows its generation next to Renew now). Ring L0, context C3. It imports nothing: `shared/api.ts`
// imports a value from it, and that file's value imports come from import-free siblings (D-3021).

/** What a live generation is doing, when it is not plainly live. The server decides it from the generation's `state`
 *  column (the one the mail gate reads, never the shadow column, so a shadow walk renews nothing here): `renewing` from
 *  `draining` to `probing`, `degraded` when the renewal stopped and waits on the operator. Plainly live carries no phase. */
const GENERATION_PHASE_MAP = {
  renewing: 'a renewal is in flight: draining, checkpointed, clearing, carded or probing',
  degraded: 'the renewal stopped and waits on the operator',
} as const;
export type GenerationPhase = keyof typeof GENERATION_PHASE_MAP;
export const GENERATION_PHASES = Object.keys(GENERATION_PHASE_MAP) as GenerationPhase[];
export function isGenerationPhase(v: unknown): v is GenerationPhase {
  return typeof v === 'string' && (GENERATION_PHASES as readonly string[]).includes(v);
}

/** Whether the generation's row says a renewal is due (the lane's stored `dueWhy` and `dueClass`): the trigger's word and its
 *  class, `none` when the row says nothing is due, `unmeasured` when the two columns disagree (one set, the other not). The
 *  word is the server's (`RenewalTrigger`); this file imports nothing, so a reader checks it against the trigger list. */
export type GenerationDue =
  | { readonly kind: 'due'; readonly why: string; readonly cls: 'hard' | 'soft' }
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured' };

/** How close the generation is to the renewal rows that CAN be forecast, decided on the server (`renewalHeadroom`, beside
 *  `renewalDue`): the larger of the context against the hard cap for its window and the compactions in this generation against
 *  the two-compactions row, each only when the session's role takes that row. `row` names which was larger. Every other trigger
 *  is an event (a new install, a wave boundary, model drift) and is never forecast, so no countdown is promised. `none`: the
 *  role takes neither row. `unmeasured`: a reading the fraction needs was not measured; never 0. */
export type GenerationHeadroom =
  | { readonly kind: 'measured'; readonly fraction: number; readonly row: GenerationHeadroomRow }
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured'; readonly why: string };
const GENERATION_HEADROOM_ROW_MAP = {
  context: 'the context in tokens against the hard cap for its window',
  compactions: 'the compactions in this generation against the two-compactions row',
} as const;
export type GenerationHeadroomRow = keyof typeof GENERATION_HEADROOM_ROW_MAP;
export const GENERATION_HEADROOM_ROWS = Object.keys(GENERATION_HEADROOM_ROW_MAP) as GenerationHeadroomRow[];
/** A headroom row's own words, as the console's title names it. */
export const generationHeadroomRowWords = (r: GenerationHeadroomRow): string => GENERATION_HEADROOM_ROW_MAP[r];
const isHeadroomRow = (v: unknown): v is GenerationHeadroomRow =>
  typeof v === 'string' && (GENERATION_HEADROOM_ROWS as readonly string[]).includes(v);

/**
 * `FleetSession.generation` (wave 355): the continuity lane's live generation of the session's identity (the identity the lane
 * mints under, so the Overlord's designated body reads the `overlord` identity's). THREE conditions, kept apart:
 *
 *   - `live`: the identity has a generation that is not ended: its term, its number, `phase` when it is not plainly live, and
 *     `due` and `headroom` (each absent when this server did not say: an older one, or an assembly the lane fed nothing);
 *   - `none`: the read answered and the identity has no live generation (every role but the long-lived ones);
 *   - `unmeasured`: the generations or the designation could not be read this assembly; `what` names which.
 *
 * ADDITIVE and optional (`FLEET_PROTO` untouched). ABSENT says only that this server did not say: an older server, or one with
 * no coordination store. The live frame is CAST, so read it only through `sessionGenerationOf`.
 */
export type SessionGeneration =
  | { readonly kind: 'live'; readonly term: number; readonly n: number; readonly phase?: GenerationPhase; readonly due?: GenerationDue;
      readonly headroom?: GenerationHeadroom }
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured'; readonly what: string };

/** What a reader sees: the wire's three conditions, and `unknown` for an absent key or a value this build cannot read. A live
 *  generation's `due` and `headroom` read `null` when the server did not say or said something this build cannot read. */
export type SessionGenerationView =
  | { readonly kind: 'live'; readonly term: number; readonly n: number; readonly phase: GenerationPhase | null;
      readonly due: GenerationDue | null; readonly headroom: GenerationHeadroom | null }
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured'; readonly what: string }
  | { readonly kind: 'unknown' };

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseDue(v: unknown): GenerationDue | null {
  if (!isObject(v)) return null;
  if (v['kind'] === 'none' || v['kind'] === 'unmeasured') return { kind: v['kind'] };
  if (v['kind'] !== 'due' || typeof v['why'] !== 'string' || (v['cls'] !== 'hard' && v['cls'] !== 'soft')) return null;
  return { kind: 'due', why: v['why'], cls: v['cls'] };
}

function parseHeadroom(v: unknown): GenerationHeadroom | null {
  if (!isObject(v)) return null;
  if (v['kind'] === 'none') return { kind: 'none' };
  if (v['kind'] === 'unmeasured') return typeof v['why'] === 'string' ? { kind: 'unmeasured', why: v['why'] } : null;
  const f = v['fraction'];
  if (v['kind'] !== 'measured' || typeof f !== 'number' || !Number.isFinite(f) || f < 0 || !isHeadroomRow(v['row'])) return null;
  return { kind: 'measured', fraction: f, row: v['row'] };
}

/** A wire value as this build reads it, or null when it cannot (a malformed value, or a phase word it does not know: the
 *  words are never a guess). A `due` or `headroom` it cannot read is left out, and the generation is kept. */
function parseGeneration(v: unknown): SessionGeneration | null {
  if (!isObject(v)) return null;
  if (v['kind'] === 'none') return { kind: 'none' };
  if (v['kind'] === 'unmeasured') return typeof v['what'] === 'string' ? { kind: 'unmeasured', what: v['what'] } : null;
  const { term, n, phase } = v;
  if (v['kind'] !== 'live' || !isCount(term) || !isCount(n) || (phase !== undefined && !isGenerationPhase(phase))) return null;
  const due = parseDue(v['due']);
  const headroom = parseHeadroom(v['headroom']);
  return { kind: 'live', term, n, ...(phase === undefined ? {} : { phase }), ...(due === null ? {} : { due }),
    ...(headroom === null ? {} : { headroom }) };
}

/** THE ONE READER of `FleetSession.generation`, for a revived row and for a live frame, which is cast. */
export function sessionGenerationOf(s: { readonly generation?: unknown }): SessionGenerationView {
  const g = parseGeneration(s.generation);
  if (g === null) return { kind: 'unknown' };
  if (g.kind !== 'live') return g;
  return { kind: 'live', term: g.term, n: g.n, phase: g.phase ?? null, due: g.due ?? null, headroom: g.headroom ?? null };
}

/** `FleetSession.generation`'s persistence contract, spread into the revived row: a readable value is kept, and an absent key
 *  or a value this build cannot read leaves the key out (it reads `unknown`), never the row rejected. */
export function sessionGenerationKey(v: unknown): { readonly generation?: SessionGeneration } {
  const g = parseGeneration(v);
  return g === null ? {} : { generation: g };
}
