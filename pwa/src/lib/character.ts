// The Overlord's character, the app's half (the Overlord face plan, Task 7) — modelled on `lib/skin.ts`.
//
// The CHOICE is one server row (`GET`/`POST /api/face`), so it follows a person to every device. This file keeps a
// device copy under `CHARACTER_STORAGE_KEY` for two jobs only: the first paint, before the server has answered, and
// offline. The server's answer replaces the copy; the copy never outranks it.
//
// THE COPY HOLDS A REAL CHOICE ONLY (the rebrand to Overlord, design 2026-11-29 §2.3, departure
// `device-copy-real-choice-only`). An answer whose `updatedAt` is 0 is the row of someone who never chose, so it removes
// the copy rather than writing the default into it: the first paint and offline then draw `DEFAULT_CHARACTER`, whatever
// it is in the build that paints. The key is versioned, because the build before the rebrand wrote every answer, the
// Orb for someone who never chose, so its copy cannot tell that person from one who chose the Orb; a copy under a
// retired key is never read, and boot removes it. Three places decide whether the copy is written, and each keeps the
// rule: an answer (`fold`), the boot seed (a copy is a real choice; none is not), and the settle after a refused or failed
// request (it keeps what was confirmed, chosen or not). THE COST, ACCEPTED (the coordinator's ruling on review 4408 F3):
// a person who chose the Orb, on a device that ran the older build, sees the Dark Lord on every surface that draws the
// character (the first signed-in paint, the standalone splash, Settings' selected card, every offline boot, and an Orb
// re-chosen offline whose write fails) until the first successful read on that device writes the new copy. Their stored
// choice on the server is never touched.
//
// APPLY, THEN WRITE, ONE AT A TIME. `setCharacter` sets the store and the copy at once, so the change shows with no
// reload, then asks the server. One write is in flight at a time (`inFlight`): a choice made meanwhile waits as the newest
// (`queued`, a newer choice replacing an older waiting one), and goes out when the write in flight settles, if it differs
// from what the server last answered. So the server receives writes in the order they were made, and the last one wins
// there as on screen. A refusal puts back the value the server last answered (`confirmed`), never a guess.
// A write whose OUTCOME IS UNKNOWN (no answer: a dropped connection, a truncated body, a 5xx) may or may not have been
// stored, so `confirmed` may be stale: the choice is read once more before anything is sent or put back, and a choice
// waiting is sent when it differs from what that read returned (`reconcile`).
// The choice is read again when sign-in is regained (`onAuthRegained`): a read refused at boot, on an armed box with no
// cookie yet, must not leave this device on its own copy. That read waits while a write is out (`readWanted`), so a read
// answered before the write's effect never wins over the write's answer.
import { useSyncExternalStore } from 'react';
import {
  CHARACTERS, DEFAULT_CHARACTER, isCharacter, parseCharacterName, type Character as CharacterName, type FaceNames,
} from '../../../shared/face';
import type { PoolNameView } from '../../../shared/namePool';
import { api, type FaceAnswer } from './api';
import { ApiError } from './apiError';
import { onAuthRegained } from './auth';
import { readKey, removeKey, writeKey } from './storage';

/** The device copy's key, versioned at the rebrand to Overlord (header). */
export const CHARACTER_STORAGE_KEY = 'ccrc-character-v2';
/** The keys older builds wrote the copy under: never read, removed at boot. */
export const RETIRED_CHARACTER_KEYS: readonly string[] = ['ccrc-character'];

/** The device copy: a real choice, or `null` when nothing valid is stored. */
function storedCharacter(): CharacterName | null {
  const v = readKey(CHARACTER_STORAGE_KEY);
  return isCharacter(v) ? v : null;
}

let current: CharacterName = DEFAULT_CHARACTER;
/** What the server last answered, in REQUEST order: an answer sets it only when its request is newer than the one
 *  that set it (`confirmedSeq`), so a late answer to an older request never overwrites a newer one. */
let confirmed: CharacterName = DEFAULT_CHARACTER;
/** Whether `confirmed` is a real choice (an answer with a non-zero `updatedAt`, or a copy, which holds only one), or the
 *  default of someone who never chose. */
let confirmedChosen = false;
let confirmedSeq = 0;
/** One counter for every request, the boot read and each write. */
let seq = 0;
/** Whether a write is out, and the newest choice made while it is (`null`: none waiting). */
let inFlight = false;
let queued: CharacterName | null = null;
/** A read was asked for (sign-in regained) while a write was out: made when the write settles. */
let readWanted = false;
/** Bumped by the test reset, so an answer to a request of an earlier test settles nothing. */
let generation = 0;
const listeners = new Set<() => void>();

/** Draw `c`. A real choice is written to the device copy; the default of someone who never chose removes it (header).
 *  A refused write (a private window) changes nothing: the session keeps the choice anyway. */
function show(c: CharacterName, chosen: boolean): void {
  current = c;
  if (chosen) writeKey(CHARACTER_STORAGE_KEY, c);
  else removeKey(CHARACTER_STORAGE_KEY);
  for (const l of listeners) l();
}

// ── the character's names (delegated rulings PR 1; plan `2026-12-03-dr-naming.md` Task 5) ──
//
// The names ride the same answers as the character: every `GET`/`POST /api/face` answer carries them on a server that keeps
// them, so `foldNames` reads them from each answer, in request order (`namesSeq`, the counter `fold` uses for the character).
// An answer WITHOUT `names` is an older server's: the console draws no name field (`supported` false) and drops the copy.
// THE COPY. `CHARACTER_NAMES_STORAGE_KEY` keeps the last answered names for the first paint and offline, written only from a
// server answer, never from what a person typed. A name is not applied before the server stored it: the field keeps its own
// draft and saves through `saveCharacterName`, whose answer is folded like any other.
// THE POOL (delegated rulings PR 13). Each answer's `pool` is folded with its names; an answer without one reads an empty pool.
// A pool name the die shows is marked used through `markPoolNameUsed`, and this console never shows it again.

/** The device copy of the saved names. */
export const CHARACTER_NAMES_STORAGE_KEY = 'ccrc-character-names-v1';

/** Each character's unused pool names, with their ids (delegated rulings PR 13): a key only for a character the answer's
 *  `pool` carried well formed. Never kept on the device: the first paint and offline roll from the list. */
export type CharacterPool = Readonly<Partial<Record<CharacterName, readonly PoolNameView[]>>>;

/** The names as the console holds them: `supported` once an answer carried `names`; `cardEnded` true until an answer says
 *  the one-time card is still open, so the card never shows before the server has spoken; `pool` the answer's pool, empty
 *  when the answer carried none (an older server, or one that could not read its pool). */
export interface CharacterNamesState {
  readonly supported: boolean;
  readonly names: FaceNames;
  readonly cardEnded: boolean;
  readonly pool: CharacterPool;
}

const NAMES_FIRST: CharacterNamesState = { supported: false, names: {}, cardEnded: true, pool: {} };
let namesState: CharacterNamesState = NAMES_FIRST;
let namesSeq = 0;
/** The pool names this console has shown (and so marked used): kept out of every later answer, so a read answered before the
 *  mark's own answer never shows one again. */
const usedPoolIds = new Set<number>();

/** Only well-formed entries, keyed by a known character: a positive integer id and a name the parser keeps as it stands. */
function cleanPool(raw: unknown): CharacterPool {
  const out: Partial<Record<CharacterName, PoolNameView[]>> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const c of CHARACTERS) {
    const entry = (raw as Record<string, unknown>)[c];
    if (typeof entry !== 'object' || entry === null) continue;
    const names = (entry as { names?: unknown }).names;
    if (!Array.isArray(names)) continue;
    out[c] = names.flatMap((n: unknown): PoolNameView[] => {
      if (typeof n !== 'object' || n === null) return [];
      const { id, name } = n as { id?: unknown; name?: unknown };
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 || usedPoolIds.has(id)) return [];
      const parsed = parseCharacterName(name);
      return parsed.kind === 'name' && parsed.value === name ? [{ id, name: parsed.value }] : [];
    });
  }
  return out;
}

/** The pool without the names this console has shown. */
function withoutUsed(pool: CharacterPool): CharacterPool {
  const out: Partial<Record<CharacterName, readonly PoolNameView[]>> = {};
  for (const c of CHARACTERS) {
    const names = pool[c];
    if (names !== undefined) out[c] = names.filter((n) => !usedPoolIds.has(n.id));
  }
  return out;
}

/** Only the names `parseCharacterName` accepts, keyed by a known character: what a copy or an answer may hold. */
function cleanNames(raw: unknown): FaceNames {
  const out: FaceNames = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const c of CHARACTERS) {
    const p = parseCharacterName((raw as Record<string, unknown>)[c]);
    if (p.kind === 'name') out[c] = p.value;
  }
  return out;
}

function storedNames(): FaceNames {
  const v = readKey(CHARACTER_NAMES_STORAGE_KEY);
  if (v === null) return {};
  try { return cleanNames(JSON.parse(v)); } catch { return {}; }
}

function showNames(next: CharacterNamesState): void {
  namesState = next;
  if (next.supported && Object.keys(next.names).length > 0) writeKey(CHARACTER_NAMES_STORAGE_KEY, JSON.stringify(next.names));
  else removeKey(CHARACTER_NAMES_STORAGE_KEY);
  for (const l of listeners) l();
}

/** Fold an answer's names when its request is the newest answered so far. */
function foldNames(id: number, answer: FaceAnswer | null): void {
  if (answer === null || id <= namesSeq) return;
  namesSeq = id;
  const supported = typeof answer.names === 'object' && answer.names !== null;
  showNames(supported
    ? { supported, names: cleanNames(answer.names), cardEnded: answer.nameCardEnded === true, pool: cleanPool(answer.pool) }
    : { supported: false, names: {}, cardEnded: true, pool: {} });
}

/** What a name save answered: stored (the answer is folded), refused by the server (a 4xx), or not known (no answer). */
export type NameSaveOutcome = 'saved' | 'refused' | 'failed';

async function nameWrite(request: () => Promise<FaceAnswer>): Promise<NameSaveOutcome> {
  const gen = generation;
  const id = ++seq;
  try {
    const a = await request();
    if (gen === generation) foldNames(id, a);
    return 'saved';
  } catch (err: unknown) {
    return outcomeOf(err) === 'refused' ? 'refused' : 'failed';
  }
}

/** Save `value` as `character`'s name (an empty value clears it), and end the one-time card with it when `endCard`. */
export function saveCharacterName(character: CharacterName, value: string, endCard = false): Promise<NameSaveOutcome> {
  return nameWrite(() => api.setFaceName(character, value, endCard));
}

/** End the one-time card ("Not now"). */
export function endNameCard(): Promise<NameSaveOutcome> {
  return nameWrite(() => api.endNameCard());
}

/** Mark the pool name the die has just shown for `character` as used (section 4.2): it leaves this console's pool at once and
 *  never comes back, whatever the server answers; the die never waits on the answer, which is folded like any other. The
 *  character scopes the server's mark to that character's row (review 4890 F7). */
export function markPoolNameUsed(character: CharacterName, id: number): Promise<NameSaveOutcome> {
  usedPoolIds.add(id);
  showNames({ ...namesState, pool: withoutUsed(namesState.pool) });
  return nameWrite(() => api.markPoolNameUsed(character, id));
}

/** The names in force. Re-renders on every answer that changes them. */
export function useCharacterNames(): CharacterNamesState {
  return useSyncExternalStore(subscribe, () => namesState, () => NAMES_FIRST);
}

/** The saved name of the character in force, or null when none is saved: what every speaker label reads (design Table 4f). */
export function useSavedName(): string | null {
  const character = useCharacter();
  return useCharacterNames().names[character] ?? null;
}

/** Fold an answer into `confirmed` when its request is the newest answered so far, and its names into the names. */
function fold(id: number, answer: FaceAnswer | null): void {
  foldNames(id, answer);
  if (answer !== null && isCharacter(answer.character) && id > confirmedSeq) {
    confirmed = answer.character;
    confirmedChosen = answer.updatedAt !== 0;
    confirmedSeq = id;
  }
}

/** The boot read (or the read after sign-in) settled, answered or failed (`null`). Unless a write is out or waiting
 *  (it will settle the display), show what the server last answered. */
function settleRead(gen: number, id: number, answer: FaceAnswer | null): void {
  if (gen !== generation) return;
  fold(id, answer);
  if (!inFlight && queued === null) show(confirmed, confirmedChosen);
}

/** The write in flight (and any reconciling read) is over. Send the newest choice made meanwhile, if the server does not
 *  already hold it, or else show what the server last answered (a refusal puts the last confirmed value back); then make
 *  a read that was asked for while the write was out. */
function endWrite(): void {
  inFlight = false;
  const next = queued;
  queued = null;
  if (next !== null && next !== confirmed) { send(next); return; }
  show(confirmed, confirmedChosen);
  if (readWanted) { readWanted = false; readNow(); }
}

/** The write in flight settled: `answered`, `refused` (a 4xx: the server did not store it) or `unknown` (anything else,
 *  which may have been stored). Only an unknown outcome is read again. */
function settleWrite(gen: number, id: number, outcome: FaceAnswer | 'refused' | 'unknown'): void {
  if (gen !== generation) return;
  if (outcome === 'unknown') { reconcile(gen); return; }
  fold(id, outcome === 'refused' ? null : outcome);
  endWrite();
}

/** After a write of unknown outcome: read the row once (the write stays "in flight", so a press meanwhile still queues),
 *  fold the answer, then `endWrite` sends a queued choice that differs from what the server holds. */
function reconcile(gen: number): void {
  readWanted = false; // this read comes after the sign-in that asked for one
  const id = ++seq;
  api.getFace().then((a) => { if (gen === generation) { fold(id, a); endWrite(); } },
    () => { if (gen === generation) endWrite(); });
}

const outcomeOf = (err: unknown): 'refused' | 'unknown' =>
  err instanceof ApiError && err.status < 500 ? 'refused' : 'unknown';

function send(c: CharacterName): void {
  inFlight = true;
  const gen = generation;
  const id = ++seq;
  api.setFace(c).then(
    (a) => settleWrite(gen, id, isCharacter(a?.character) ? a : 'unknown'),
    (err: unknown) => settleWrite(gen, id, outcomeOf(err)),
  );
}

/** Ask the server for the row, once no write is out (sign-in regained, boot). */
function readServer(): void {
  if (inFlight) { readWanted = true; return; }
  readNow();
}

function readNow(): void {
  const gen = generation;
  const id = ++seq;
  api.getFace().then((a) => settleRead(gen, id, a), () => settleRead(gen, id, null));
}

/** Drop the older builds' copies, read the device copy, then the server's row, at boot (main.tsx). A failed read keeps
 *  the copy, or the default where there is none. */
export function initCharacter(): void {
  for (const k of RETIRED_CHARACTER_KEYS) removeKey(k);
  const copy = storedCharacter();
  confirmed = copy ?? DEFAULT_CHARACTER;
  confirmedChosen = copy !== null;
  confirmedSeq = 0;
  current = confirmed;
  // The names' first paint: the copy's names, not yet supported, so no field or card draws before the server answers.
  namesState = { ...NAMES_FIRST, names: storedNames() };
  namesSeq = 0;
  for (const l of listeners) l();
  readServer();
}

// Sign-in regained: read the row again. It does not touch the device copy or the display, so a choice made since boot
// stays in force until its own answer or this read's, in request order.
onAuthRegained(readServer);

/** Apply a choice now, then write it (at once, or when the write in flight settles). */
export function setCharacter(c: CharacterName): void {
  show(c, true);
  if (inFlight) queued = c;
  else send(c);
}

/** Back to the module's first state, for tests: the store, the order counters and the write queue. An answer still on
 *  its way from an earlier case settles nothing. */
export function resetCharacterForTests(): void {
  generation += 1;
  current = DEFAULT_CHARACTER;
  confirmed = DEFAULT_CHARACTER;
  confirmedChosen = false;
  confirmedSeq = 0;
  seq = 0;
  inFlight = false;
  queued = null;
  readWanted = false;
  namesState = NAMES_FIRST;
  namesSeq = 0;
  usedPoolIds.clear();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

/** The character in force. Re-renders on every `setCharacter`, wherever it is called. */
export function useCharacter(): CharacterName {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT_CHARACTER);
}
