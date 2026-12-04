// The name pool's decisions (delegated rulings design 2026-12-02 sections 4.2, 6.1 to 6.3; plan `2026-12-04-dr-name-pool.md`
// Task 4). L1, context C6: pure, no store, no reply, no clock. The name pool door's route (`overlordNamePoolRoutes.ts`, L4)
// narrows its body here, reads the facts, asks `namePoolArrival` and writes what it answers; the ask lane
// (`namePoolAskLane.ts`, L4) asks `namePoolAskVerdict` per character; the face door asks `namePoolServed`.
//
// THE PRIVATE-NAME CHECK FAILS CLOSED (section 4.2): the built-in names always, and the uploaded list once one exists, read in
// each window of the name's words read on its own (`poolNameWindows`). A list that cannot be read, or a matcher that throws, stores no name of the batch at
// all; the batch still closes its ask and spends the hour, and the reason is a server word on the ask's record. The same
// shape as the decision model's hosted screen (`decisionModel.ts#decisionEgressOf`), with the built-in names added.
import { isCharacter, type Character } from '../../../shared/face.js';
import { listNames } from '../../../shared/faceNames.js';
import {
  NAME_POOL_ASK_BOUND_MS, NAME_POOL_BATCH, NAME_POOL_FLOOR, NAME_POOL_HOUR_MS, poolNameKey, poolNameShape, poolNameWindows,
  type NamePoolWhy, type PoolNameView,
} from '../../../shared/namePool.js';
import type { Rung } from '../../../shared/overlord-ladder.js';
import { hitsIn, privateNameHits, type NameList, type PRIVATE_NAMES } from '../../../shared/private-names.mjs';

/** The built-in private names, as `PRIVATE_NAMES` holds them: the route passes that list, a test its own fixture. */
export type BuiltInNames = typeof PRIVATE_NAMES;

/** The uploaded private-name list as `readPrivateNameList` answers it, narrowed to what the pool reads: never uploaded, a list
 *  under its generation, or unreadable. */
export type PoolListRead =
  | { readonly state: 'none' }
  | { readonly state: 'unreadable' }
  | { readonly state: 'list'; readonly list: NameList; readonly generation: number };

/** What the check answers for one name's texts. */
export type PoolNameCheck = 'clear' | 'hit' | NamePoolWhy;

/** The private-name check of one written name (section 4.2): every text (`poolNameWindows`) against the built-in names and, for
 *  a `list`, the uploaded list. An unreadable list answers `list-unreadable`; a matcher that throws, `check-threw`. */
export function poolNameCheck(texts: readonly string[], list: PoolListRead, builtIn: BuiltInNames): PoolNameCheck {
  if (list.state === 'unreadable') return 'list-unreadable';
  try {
    for (const text of texts) {
      if (hitsIn(text, '', builtIn).length > 0) return 'hit';
      if (list.state === 'list' && privateNameHits(text, list.list).length > 0) return 'hit';
    }
    return 'clear';
  } catch {
    return 'check-threw';
  }
}

/** The name pool door's body, narrowed: the ask it answers, its character and the names as sent (each decided later). */
export type NamePoolBody =
  | { readonly kind: 'batch'; readonly askId: number; readonly character: Character; readonly names: readonly unknown[] }
  | { readonly kind: 'refused'; readonly error: 'bad-request' };

export function namePoolBody(body: unknown): NamePoolBody {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { kind: 'refused', error: 'bad-request' };
  const b = body as { askId?: unknown; character?: unknown; names?: unknown };
  if (typeof b.askId !== 'number' || !Number.isSafeInteger(b.askId) || b.askId < 1) return { kind: 'refused', error: 'bad-request' };
  if (!isCharacter(b.character) || !Array.isArray(b.names)) return { kind: 'refused', error: 'bad-request' };
  return { kind: 'batch', askId: b.askId, character: b.character, names: b.names };
}

/** One ask's record, as the store reads it. */
export interface PoolAskRow {
  readonly askId: number;
  readonly character: Character;
  readonly askedAt: number;
  readonly endedAt: number | null;
}

/** What the arrival reads: the ask the body names (null when the store holds none), this character's newest answered batch,
 *  every key its pool has held, the list, the built-in names, and the time. */
export interface NamePoolArrivalFacts {
  readonly ask: PoolAskRow | null;
  readonly lastAnsweredAt: number | null;
  readonly held: ReadonlySet<string>;
  readonly list: PoolListRead;
  readonly builtIn: BuiltInNames;
  readonly now: number;
}

/** One name to store. */
export interface PoolNameRow {
  readonly name: string;
  readonly title: string;
  readonly joined: string;
  readonly folded: string;
}

/** The arrival's answer: a refusal of the whole body, or what to store and how the ask closes. `why` is set only when the
 *  check could not run, and then `rows` is empty. `generation` is the list's (0 when none was ever uploaded, C13). */
export type NamePoolArrival =
  | { readonly kind: 'refused'; readonly error: 'not-asked' | 'too-many' | 'pool-ceiling' }
  | {
    readonly kind: 'store'; readonly askId: number; readonly character: Character; readonly generation: number;
    readonly rows: readonly PoolNameRow[]; readonly dropped: number; readonly why: NamePoolWhy | null;
  };

/** The checks on arrival (section 4.2; C10, C12). Refuses `not-asked` (no such ask, an ended one, or a body naming another
 *  character than the ask's), `too-many` (more than a batch), `pool-ceiling` (an answered batch for this character within the
 *  hour). A list that cannot be read then stores nothing and records `list-unreadable`, whether or not any name would have
 *  reached the check (review 4890 F4). Else it decides each name in order: its shape (`poolNameShape`), the duplicate check (a
 *  key the pool has held, used or not; one of the character's list names; one earlier in the batch), then the private-name
 *  check on each window of its words (`poolNameWindows`). */
export function namePoolArrival(batch: NamePoolBody & { kind: 'batch' }, facts: NamePoolArrivalFacts): NamePoolArrival {
  const ask = facts.ask;
  if (ask === null || ask.askId !== batch.askId || ask.endedAt !== null || ask.character !== batch.character) {
    return { kind: 'refused', error: 'not-asked' };
  }
  if (batch.names.length > NAME_POOL_BATCH) return { kind: 'refused', error: 'too-many' };
  if (facts.lastAnsweredAt !== null && facts.now - facts.lastAnsweredAt < NAME_POOL_HOUR_MS) {
    return { kind: 'refused', error: 'pool-ceiling' };
  }
  const generation = facts.list.state === 'list' ? facts.list.generation : 0;
  const answer = (rows: readonly PoolNameRow[], why: NamePoolWhy | null) =>
    ({ kind: 'store', askId: ask.askId, character: ask.character, generation, rows, dropped: batch.names.length - rows.length, why } as const);
  if (facts.list.state === 'unreadable') return answer([], 'list-unreadable');
  const taken = new Set<string>([...facts.held, ...listNames(ask.character).map(poolNameKey)]);
  const rows: PoolNameRow[] = [];
  for (const entry of batch.names) {
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as { name?: unknown; title?: unknown };
    const shaped = poolNameShape(e.name, e.title);
    if (shaped.kind === 'dropped') continue;
    const folded = poolNameKey(shaped.joined);
    if (taken.has(folded)) continue;
    taken.add(folded);
    const check = poolNameCheck(poolNameWindows(shaped.joined), facts.list, facts.builtIn);
    if (check === 'list-unreadable' || check === 'check-threw') return answer([], check);
    if (check === 'hit') continue;
    rows.push({ name: shaped.name, title: shaped.title, joined: shaped.joined, folded });
  }
  return answer(rows, null);
}

/** What the ask lane reads for one character. */
export interface NamePoolAskFacts {
  readonly designated: 'yes' | 'no' | 'unmeasured';
  readonly rung: Rung | 'unmeasured';
  /** The character's unused names checked under the list in force (the names the die can roll), or unmeasured. */
  readonly unused: number | 'unmeasured';
  /** The character's open ask, none, or unmeasured (a read that failed). */
  readonly openAsk: { readonly askId: number; readonly askedAt: number } | null | 'unmeasured';
  readonly lastAnsweredAt: number | null | 'unmeasured';
  readonly now: number;
}

/** Why the lane does not ask. */
export type NamePoolHold = 'rung-off' | 'rung-unmeasured' | 'not-designated' | 'at-floor' | 'ask-open' | 'hour-spent' | 'unmeasured';

export type NamePoolAskVerdict =
  | { readonly kind: 'open' }
  | { readonly kind: 'expire'; readonly askId: number }
  | { readonly kind: 'hold'; readonly why: NamePoolHold };

/** The ask, per character (sections 4.2, 6.3; C11). An open ask past its bound ends first, at any rung. Then: no ask while no
 *  Overlord is designated or the rung is `off` (only `off` stops the asks: Pause lowers to `chat`, which asks), while one is
 *  open, at or above the floor, or within the hour of the last answered batch. Anything unmeasured holds. */
export function namePoolAskVerdict(f: NamePoolAskFacts): NamePoolAskVerdict {
  const hold = (why: NamePoolHold): NamePoolAskVerdict => ({ kind: 'hold', why });
  if (f.openAsk === 'unmeasured') return hold('unmeasured');
  if (f.openAsk !== null && f.now - f.openAsk.askedAt >= NAME_POOL_ASK_BOUND_MS) return { kind: 'expire', askId: f.openAsk.askId };
  if (f.designated === 'unmeasured') return hold('unmeasured');
  if (f.designated === 'no') return hold('not-designated');
  if (f.rung === 'unmeasured') return hold('rung-unmeasured');
  if (f.rung === 'off') return hold('rung-off');
  if (f.openAsk !== null) return hold('ask-open');
  if (f.unused === 'unmeasured') return hold('unmeasured');
  if (f.unused >= NAME_POOL_FLOOR) return hold('at-floor');
  if (f.lastAnsweredAt === 'unmeasured') return hold('unmeasured');
  if (f.lastAnsweredAt !== null && f.now - f.lastAnsweredAt < NAME_POOL_HOUR_MS) return hold('hour-spent');
  return { kind: 'open' };
}

/** One stored unused row, as the face door's read takes it. */
export interface PoolServedRow {
  readonly id: number;
  readonly joined: string;
  readonly listGeneration: number;
}

/** The generation a pool name is served and marked used under (C13): the list's, 0 when no list was ever uploaded, and
 *  `unreadable` while the list cannot be read, under which no name is served and no mark lands (review 4890 F7). */
export function poolGenerationOf(list: PoolListRead): number | 'unreadable' {
  return list.state === 'unreadable' ? 'unreadable' : list.state === 'list' ? list.generation : 0;
}

/** Which unused names the face door serves (C13; Q6, ruled): only those checked under the list in force. While the list is
 *  unreadable it serves none and answers `list-unreadable`, never an empty list, so the caller tells withheld names from an
 *  empty pool (review 4890 F5): the face door leaves `pool` out, and the die rolls from the character's list. */
export function namePoolServed(rows: readonly PoolServedRow[], list: PoolListRead): PoolNameView[] | 'list-unreadable' {
  const generation = poolGenerationOf(list);
  if (generation === 'unreadable') return 'list-unreadable';
  return rows.filter((r) => r.listGeneration === generation).map((r) => ({ id: r.id, name: r.joined }));
}
