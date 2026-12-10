// L0, and no Node built-in, because the PWA bundles this file: page memory's vocabulary and every limit, defined once (design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2 values and limits, §5.1 the page key, §6.2 and
// §6.3 the wire; plan M1.1). The frame's helper, the port worker, the console and the server all read these one definitions:
// the key rule and the value rule are functions here, so no side keeps a second copy of a bound and a value the helper admits
// is a value the server admits.
//
// It imports two L0 files, each importing nothing: `refusal.ts`, for the one `no-memory-here` word a door also refuses with,
// and `utf8.ts`, the shared kernel's one UTF-8 byte counter, so page memory's sizes are counted by the counter every other
// limit uses and not by a second copy of it. The plan said "imports only `shared/refusal.ts`"; the byte counter is D-9436.
import { PAGE_MEMORY_NOT_HELD, PAGE_MEMORY_REFUSALS } from './refusal.js';
import { utf8Bytes } from './utf8.js';

// ===== The limits (design §4.2) =====

/** A key is 1 to this many Unicode code points (so at most 400 UTF-16 units and 800 UTF-8 bytes). Design §4.2, "Key". */
export const PAGE_MEMORY_MAX_KEY_CODE_POINTS = 200;
/** A value nests at most this many containers deep (design §4.2, "Value"): see `admitPageMemoryValue` for the counting. */
export const PAGE_MEMORY_MAX_DEPTH = 32;
/** One value is at most this many UTF-8 bytes of JSON text, the reader store's per-value limit (design §4.2, "One value"). */
export const PAGE_MEMORY_MAX_VALUE_BYTES = 65_536;
/** The rest of a `save` message's string fields besides the key and the value (design §4.2, "One `save` message"). */
export const PAGE_MEMORY_ENVELOPE_UNITS = 512;
/** A `save` message's most UTF-16 units across its string fields (design §4.2, "One `save` message"): the largest admitted
 *  value's JSON text (its UTF-16 length is never more than its UTF-8 bytes), the longest key (two units a code point at
 *  most) and the envelope, 66 448. Derived, never a second literal: a value the helper admits always fits. */
export const PAGE_MEMORY_MAX_MESSAGE_UNITS =
  PAGE_MEMORY_MAX_VALUE_BYTES + 2 * PAGE_MEMORY_MAX_KEY_CODE_POINTS + PAGE_MEMORY_ENVELOPE_UNITS;
/** A write request's body limit, set from this module and not left to the server framework's default (design §4.2, "One
 *  write request"). */
export const PAGE_MEMORY_MAX_BODY_BYTES = 1_048_576;
/** One page holds at most this many bytes, keys and values' JSON texts together (design §4.2, "One page"). */
export const PAGE_MEMORY_MAX_PAGE_BYTES = 262_144;
/** One page holds at most this many keys (design §4.2, "One page"). */
export const PAGE_MEMORY_MAX_KEYS = 1_000;
/** One project holds at most this many bytes, its outside folders counted together as one (design §4.2, "One project"). */
export const PAGE_MEMORY_MAX_PROJECT_BYTES = 4 * 1_048_576;
/** The whole box holds at most this many bytes (design §4.2, "The whole box"). */
export const PAGE_MEMORY_MAX_BOX_BYTES = 64 * 1_048_576;
/** The box keeps at most this many page rows. A batch that would make one more row (a set on a page with no row, with the box
 *  at the limit) is refused whole, `not-accepted`, the answer that is the same on every retry. A row that exists is never
 *  refused by it. A Clear keeps its row (that is what refuses a stale tab), so nothing frees a place yet (the coordinator's
 *  ruling of 2026-12-08). */
export const PAGE_MEMORY_MAX_PAGES = 4_096;
/** The helper's flush, and the console's one batch per tick: both every this many milliseconds (design §4.2, "Rate"). */
export const PAGE_MEMORY_FLUSH_MS = 500;
/** The port worker counts messages over a sliding window this long (design §4.2, "Rate"). */
export const PAGE_MEMORY_RATE_WINDOW_MS = 500;
/** One batch holds at most this many changes: one whole flush, the removals of the page's keys plus its keys set,
 *  1 000 + 1 000. One more is refused whole, `bad-batch`, before anything is read or written (design §6.3, amended
 *  2026-12-05; D-9433). Derived from the key limit. */
export const PAGE_MEMORY_MAX_CHANGES = 2 * PAGE_MEMORY_MAX_KEYS;
/** The port worker refuses `too-fast` past this many messages in one window: room for two whole flushes, each at most
 *  `PAGE_MEMORY_MAX_CHANGES`, 2 x (1 000 + 1 000) (design §4.2, "Rate"). Derived from the batch's own bound. */
export const PAGE_MEMORY_RATE_MAX = 2 * PAGE_MEMORY_MAX_CHANGES;
/** The batches whose answers a page's row remembers, so a retried batch id is answered and not applied twice (design §6.3).
 *  What one remembered answer holds, and the bound on all of them, is the policy's (`pageMemoryPolicy.ts`,
 *  `PAGE_MEMORY_MAX_KEPT_BYTES`). */
export const PAGE_MEMORY_RECENT_BATCHES = 8;
/** After this many dropped messages in one mount the console closes the page's port and ends its worker (design §7.2, "A
 *  message that fails"; threat T10). */
export const PAGE_MEMORY_DROP_LIMIT = 16;
/** The console's first wait before it tries a batch again, and the ceiling its waits grow to (design §6.3). */
export const PAGE_MEMORY_RETRY_FIRST_MS = 1_000;
export const PAGE_MEMORY_RETRY_CEILING_MS = 30_000;
/** A batch id: the console mints one a batch, 32 lower-case hex characters (design §6.3). */
export const PAGE_MEMORY_BATCH_ID_RE = /^[0-9a-f]{32}$/;

/** The seed M2a writes into the frame (design §7.2): each value as the JSON text the store keeps and the wire carries, so the
 *  helper parses it on every read and hands the page a fresh copy (design §4.1). Whether the opening may save is not in the
 *  seed: the helper writer reads it from the opening's mode, its one home. */
export interface PageMemorySeed {
  readonly nonce: string;
  readonly epoch: number;
  readonly revision: number;
  readonly values: readonly (readonly [key: string, valueJson: string, rev: number])[];
}

/** Why a save was refused, a closed set (design §4.2, "What the page is told at a limit"). `no-memory-here` is the one word a
 *  door also refuses with, so its text is written once, in `refusal.ts`, and taken from there. */
export const PAGE_MEMORY_WHY = [
  'value-too-large', 'page-full', 'project-full', 'box-full', 'too-fast', 'looks-secret',
  'changed-elsewhere', 'cleared-elsewhere', 'not-kept-here', PAGE_MEMORY_NOT_HELD, 'not-accepted',
] as const;
export type PageMemoryWhy = typeof PAGE_MEMORY_WHY[number];

// ===== The page key (design §5.1) =====

/** The view of a page read at the default branch's committed content. The bare-branch grammar never admits `:`, so no branch
 *  name can spell it (design §5.1, "View, default"). */
export const DEFAULT_VIEW = ':default';
/** The view of an outside folder's page, which has one view only (design §5.1). */
export const FOLDER_VIEW = '-';

/** The view of a page read at a branch: `refs/heads/<branch>`, built from the branch the read resolved, one spelling per
 *  branch (design §5.1, "View, branch"). */
export function branchView(branch: string): string {
  return `refs/heads/${branch}`;
}

/** The scope of an outside folder's page: `folder:<label>@<digest16>`, the digest the first 16 hex characters of the SHA-256
 *  of the folder's registered absolute path, so a label re-added for another folder is another scope (design §5.1, "Scope"). */
export function folderScope(label: string, digest16: string): string {
  return `folder:${label}@${digest16}`;
}

/** Is `tok` one of page memory's own words: a `why` or a refusal word (`PAGE_MEMORY_REFUSALS`)? The coordination directory's
 *  kebab-word census admits the decider's, the store's and the doors' words through this guard, as it does for
 *  `isDocCommentWord`. */
export function isPageMemoryWord(tok: string): boolean {
  return (PAGE_MEMORY_WHY as readonly string[]).includes(tok) || (Object.keys(PAGE_MEMORY_REFUSALS) as string[]).includes(tok);
}

// ===== The wire (design §6.2, §6.3) =====

/** One stored value as the read carries it: the key, the value's JSON text, and the revision it was last written at. */
export interface PageMemoryValueRow {
  readonly key: string;
  readonly value: string;
  readonly rev: number;
}

/** The bytes left before a ceiling would refuse a write: this page's, this project's and the box's (design §4.2, §6.2: the
 *  read answers "its room left"). Plan's call: three byte counts, one per ceiling the write can meet. */
export interface PageMemoryRoom {
  readonly page: number;
  readonly project: number;
  readonly box: number;
}

/** The read's answer, one arm per fact: a page with a row, and a page with no row yet, which has no values, no anchor, no
 *  default ref and no handle (the console seeds it as revision 0, epoch 0 with no values, the numbers the first landing batch
 *  creates a row with). */
export type PageMemoryRead =
  | {
    readonly ok: true;
    readonly held: true;
    readonly values: readonly PageMemoryValueRow[];
    readonly revision: number;
    readonly epoch: number;
    readonly anchor: string | null;
    readonly defaultRef: string | null;
    readonly room: PageMemoryRoom;
    readonly handle: string;
  }
  | { readonly ok: true; readonly held: false; readonly room: PageMemoryRoom };

/** Where the page was served from, which the write states so the server can check it against the row's anchor (design §6.3). */
export type PageMemoryPlace =
  | { readonly kind: 'default'; readonly servedRef: string; readonly servedVia: string }
  | { readonly kind: 'branch'; readonly servedAt?: string }
  | { readonly kind: 'folder' };

/** One change of a batch: a removal has no `value`; a set carries the value's JSON text; `seenRev` is the revision the
 *  console last saw for the key (compare-and-set, design §6.3). */
export interface PageMemoryChange {
  readonly key: string;
  readonly value?: string;
  readonly seenRev: number;
}

/** The write's whole body; the page itself rides the query string, as on the read. */
export interface PageMemoryBatch {
  readonly id: string;
  readonly epoch: number;
  readonly place: PageMemoryPlace;
  readonly changes: readonly PageMemoryChange[];
}

/** One row of an answer, one per change in the batch's order. A key refused as secret-looking has the keyless row, with no
 *  `key` property at all, because the key itself is what the mask would alter. */
export type PageMemoryResult =
  | { readonly key: string; readonly ok: true; readonly rev: number }
  | { readonly key: string; readonly ok: false; readonly why: PageMemoryWhy }
  | { readonly ok: false; readonly why: 'looks-secret' };

export interface PageMemoryAnswer {
  readonly ok: true;
  readonly revision: number;
  readonly prev: number;
  readonly results: readonly PageMemoryResult[];
}

/** The cheap read of a page's revision and epoch, to tell whether the seed is still current. */
export interface PageMemoryRevision {
  readonly ok: true;
  readonly revision: number;
  readonly epoch: number;
}

/** One page in the settings list. `project` names a project's page, `label` an outside folder's; `earlierFolder` marks a
 *  folder scope whose label has since been re-registered for another path. */
export interface PageMemoryListRow {
  readonly handle: string;
  readonly project?: string;
  readonly label?: string;
  readonly earlierFolder?: boolean;
  readonly view: string;
  readonly section: string;
  readonly path: string;
  readonly keys: number;
  readonly bytes: number;
  readonly savedAt: number | null;
}

/** The list (design §6.2). While sign-in is dark: project pages only, with `folderPages` counting the outside-folder pages it
 *  hides. Armed: every page, and `foldersUnchecked` when the folder list could not be read, so no row could be marked
 *  `earlierFolder` (an unmeasured list is said, never read as "no folder changed"). */
export interface PageMemoryList {
  readonly ok: true;
  readonly rows: readonly PageMemoryListRow[];
  readonly folderPages?: number;
  readonly foldersUnchecked?: true;
}

/** The clear door's request body: some pages by handle, every page of one project, or all of them. */
export type PageMemoryClear =
  | { readonly handles: readonly string[] }
  | { readonly project: string }
  | { readonly all: true };

export interface PageMemoryCleared {
  readonly ok: true;
  readonly cleared: number;
}

// ===== The key rule and the value rule (design §4.2) =====

/** The UTF-8 byte length of `s`, as `TextEncoder` writes it (a lone surrogate counts as the three bytes of U+FFFD): the
 *  shared kernel's one counter, `utf8.ts#utf8Bytes`, under the name page memory's sizes are spelled with. */
export function pageMemoryUtf8Bytes(s: string): number {
  return utf8Bytes(s);
}

/** Is `key` a page memory key: a string of 1 to 200 Unicode code points, no control character (C0 U+0000 to U+001F, DEL
 *  U+007F, C1 U+0080 to U+009F) and well formed, a lone surrogate refused because it does not survive UTF-8 (design §4.2,
 *  "Key")? Counted in code points, so a pair of surrogates is one. */
export function admitPageMemoryKey(key: unknown): boolean {
  if (typeof key !== 'string' || key.length === 0) return false;
  let points = 0;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    if (c <= 0x1f || (c >= 0x7f && c <= 0x9f)) return false;
    if (c >= 0xd800 && c <= 0xdbff) {
      if (i + 1 >= key.length || (key.charCodeAt(i + 1) & 0xfc00) !== 0xdc00) return false;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return false;
    }
    points += 1;
    if (points > PAGE_MEMORY_MAX_KEY_CODE_POINTS) return false;
  }
  return true;
}

/** What `admitPageMemoryValue` answers: the JSON text the store keeps and its UTF-8 byte count, or the one word that
 *  refused it. `not-json` is a value JSON cannot carry (or too deep, or a cycle); `value-too-large` is one that is JSON but
 *  past `PAGE_MEMORY_MAX_VALUE_BYTES`. */
export type PageMemoryValueVerdict =
  | { readonly ok: true; readonly json: string; readonly bytes: number }
  | { readonly ok: false; readonly why: 'value-too-large' | 'not-json' };

/** Is every part of `v` something JSON carries, within the depth bound? `depth` is the number of containers around `v`
 *  already; entering a container makes it one deeper, and a scalar adds none, so `[[]]` is depth 2 and 32 nested arrays are
 *  admitted, 33 refused. The recursion never goes past the bound, so a very deep value is refused, not a stack overflow, and
 *  a container met again on its own path (a cycle) is refused. */
function jsonShaped(v: unknown, depth: number, path: Set<object>): boolean {
  if (v === null) return true;
  switch (typeof v) {
    case 'string': case 'boolean': return true;
    case 'number': return Number.isFinite(v);
    case 'object': break;
    default: return false; // undefined, function, symbol, bigint
  }
  const o = v as object;
  const isArray = Array.isArray(o);
  if (!isArray) {
    const proto = Object.getPrototypeOf(o) as unknown;
    if (proto !== Object.prototype && proto !== null) return false; // a Date, a Map, a class instance...
  }
  if (depth + 1 > PAGE_MEMORY_MAX_DEPTH || path.has(o)) return false;
  path.add(o);
  try {
    if (isArray) {
      const a = o as readonly unknown[];
      for (let i = 0; i < a.length; i += 1) if (!jsonShaped(a[i], depth + 1, path)) return false;
    } else {
      const r = o as Record<string, unknown>;
      for (const k of Object.keys(r)) if (!jsonShaped(r[k], depth + 1, path)) return false;
    }
  } finally {
    path.delete(o);
  }
  return true;
}

/** Admit a value for page memory (design §4.2, "Value" and "One value"): what JSON can carry, a string, a finite number,
 *  `true`, `false`, `null`, or an array or a plain object (prototype `Object.prototype` or none) of those, at most 32
 *  containers deep. NaN, an infinity, a Date, a class instance, `undefined`, a function, a symbol, a bigint and a cycle are
 *  `not-json`; a value whose JSON text is over 65 536 UTF-8 bytes is `value-too-large`. A getter that throws is `not-json`.
 *  A lone surrogate inside a string is no refusal here: JSON text writes it as an escape, which is well formed UTF-8. */
export function admitPageMemoryValue(value: unknown): PageMemoryValueVerdict {
  let json: string;
  try {
    if (!jsonShaped(value, 0, new Set())) return { ok: false, why: 'not-json' };
    json = JSON.stringify(value);
  } catch {
    return { ok: false, why: 'not-json' };
  }
  if (typeof json !== 'string') return { ok: false, why: 'not-json' };
  // UTF-16 units never exceed UTF-8 bytes, so a text longer in units than the bound is over it in bytes: no count needed.
  if (json.length > PAGE_MEMORY_MAX_VALUE_BYTES) return { ok: false, why: 'value-too-large' };
  const bytes = pageMemoryUtf8Bytes(json);
  if (bytes > PAGE_MEMORY_MAX_VALUE_BYTES) return { ok: false, why: 'value-too-large' };
  return { ok: true, json, bytes };
}
