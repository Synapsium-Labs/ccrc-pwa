// The name pool's vocabulary (delegated rulings design 2026-12-02 sections 4.2, 6.1 to 6.3; plan `2026-12-04-dr-name-pool.md`
// Task 2). L0, context K: pure, importing only the face vocabulary and the lists.
//
// The Overlord writes names ahead of time into a pool per character; the die rolls from it at once (`rollName`, pool first).
// Every written name passes `poolNameShape` (the parser, then a narrower rule) before the server's duplicate and private-name
// checks (`server/src/face/namePool.ts`, L1), which read it through `poolNameReadings` and `poolNameKey`.
import { parseCharacterName, type Character } from './face.js';
import { joinName } from './faceNames.js';

/** A character's unused pool below this many names asks for a batch (section 4.2, the floor). */
export const NAME_POOL_FLOOR = 20;
/** The most names one batch may carry (section 4.2). */
export const NAME_POOL_BATCH = 10;
/** One batch a character an hour (section 4.2; Q3, ruled: the hour is per character). */
export const NAME_POOL_HOUR_MS = 3_600_000;
/** An ask left unanswered this long ends `expired`, so a new one can open (review 4812 C11; Q2, ruled: six hours). */
export const NAME_POOL_ASK_BOUND_MS = 6 * NAME_POOL_HOUR_MS;

/** The voice each character's names are written in, served with every ask (section 6.3; Q8, ruled: written here, the
 *  operator may change them later). */
export const NAME_POOL_THEME: Readonly<Record<Character, string>> = {
  'dark-lord': 'a dark lord who rules a fleet of coding sessions: grand, menacing, a little wry',
  orb: 'a calm, glowing orb that watches over the work: gentle, steady, bright',
};

/** The pool writer's ops (`CoordStore.writeNamePool`, `server/src/coord/namePoolStore.ts`), one transaction each. */
export const NAME_POOL_OPS = ['open-ask', 'store-batch', 'expire-ask', 'mark-used'] as const;
/** What the writer refuses: a second open ask for a character, a batch or an end for an ask that is not open, and a used mark
 *  for a row it does not hold unused. */
export const NAME_POOL_WRITE_REFUSALS = ['ask-open', 'not-open', 'unknown'] as const;
export type NamePoolWriteRefusal = (typeof NAME_POOL_WRITE_REFUSALS)[number];
/** Why a batch stored no name though it answered its ask (fail closed, section 4.2): the list could not be read, or a check
 *  threw. Recorded on the ask; a server word, never a name. */
export const NAME_POOL_WHYS = ['list-unreadable', 'check-threw'] as const;
export type NamePoolWhy = (typeof NAME_POOL_WHYS)[number];
/** Whether `w` is one of the pool's own words above: the coordination code-word census admits a token through this guard. The
 *  doors' refusal words are `shared/refusal.ts`'s, with their statuses. */
export function isNamePoolWord(w: string): boolean {
  return (NAME_POOL_OPS as readonly string[]).includes(w) || (NAME_POOL_WRITE_REFUSALS as readonly string[]).includes(w)
    || (NAME_POOL_WHYS as readonly string[]).includes(w);
}

/** The name pool read's answer (`GET /api/overlord/name-pool/:askId`): one open ask's content. `held` is every joined name the
 *  character's pool has held, used or not, so the Overlord writes new ones. Served inside the content fence. */
export interface NamePoolAsk {
  readonly askId: number;
  readonly character: Character;
  readonly theme: string;
  readonly most: number;
  readonly held: readonly string[];
}

/** One written name as the name pool door takes it. */
export interface NamePoolEntry {
  readonly name: string;
  readonly title: string;
}

/** The name pool door's body (`POST /api/overlord/name-pool`). */
export interface NamePoolBatch {
  readonly askId: number;
  readonly character: Character;
  readonly names: readonly NamePoolEntry[];
}

/** The name pool door's answer: counts only, never which check dropped a name (section 6.1). */
export interface NamePoolAnswer {
  readonly stored: number;
  readonly dropped: number;
}

/** One unused pool name as the face door serves it: its id is what `poolUsed` names. */
export interface PoolNameView {
  readonly id: number;
  readonly name: string;
}

/** The face door's `pool`: each character's served unused names, and whether its pool is empty. Absent from an older
 *  server, which the die reads as an empty pool. */
export type FacePool = Partial<Record<Character, { readonly names: readonly PoolNameView[]; readonly empty: boolean }>>;

/** What `poolNameShape` answers: a shaped name with its parts and the joined name, or why it was dropped. */
export type PoolNameShape =
  | { readonly kind: 'shaped'; readonly name: string; readonly title: string; readonly joined: string }
  | { readonly kind: 'dropped'; readonly why: 'shape' | 'latin' | 'length' };

/** After NFKC (the parser's), a name or a title holds Latin letters, spaces, hyphens and apostrophes only (section 4.2), so a
 *  lookalike letter of another script never reaches the private-name check. */
const POOL_PART = /^[A-Za-z' -]+$/;
/** The most code points a joined name holds: the parser's limit. */
const POOL_JOINED_MAX = 40;

/** The shape a written name must hold (section 4.2): the face parser on the name and the title (a refusal or an empty part is
 *  `shape`), then the narrower rule on each (`latin`), then the join by `joinName`, so the join grammar holds by construction
 *  and the joined name adds only the comma of the comma join, at most 40 code points (`length`), and the parser once more on
 *  the joined name. */
export function poolNameShape(rawName: unknown, rawTitle: unknown): PoolNameShape {
  const name = parseCharacterName(rawName);
  const title = parseCharacterName(rawTitle);
  if (name.kind === 'refused' && name.why === 'too-long') return { kind: 'dropped', why: 'length' };
  if (name.kind !== 'name' || title.kind !== 'name') return { kind: 'dropped', why: 'shape' };
  if (!POOL_PART.test(name.value) || !POOL_PART.test(title.value)) return { kind: 'dropped', why: 'latin' };
  const joined = joinName(name.value, title.value);
  if ([...joined].length > POOL_JOINED_MAX) return { kind: 'dropped', why: 'length' };
  const parsed = parseCharacterName(joined);
  if (parsed.kind !== 'name' || parsed.value !== joined) return { kind: 'dropped', why: 'shape' };
  return { kind: 'shaped', name: name.value, title: title.value, joined };
}

/** The texts the private-name check reads for one joined name (section 4.2): the name itself; its spaces, apostrophes and
 *  commas made hyphens; and them removed. So "Zz Alpha" and "Zz'Alpha" are hits wherever "Zz-Alpha" is. */
export function poolNameReadings(joined: string): readonly [string, string, string] {
  return [joined, joined.replace(/[ ',]/g, '-'), joined.replace(/[ ',]/g, '')];
}

/** The duplicate key (review 4812 C10; Q5, ruled): the joined name after NFKC, in lower case. A pool row stores it, and a
 *  written name whose key the pool has held, or a list name's, is dropped. */
export function poolNameKey(joined: string): string {
  return joined.normalize('NFKC').toLowerCase();
}
