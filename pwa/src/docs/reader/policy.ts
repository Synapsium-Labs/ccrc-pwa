// The reader frame's decisions (native Docs reader, W8a Task 5; the rich-docs spec's (amended 2026-10-31) M8.7, M8.11, M8.19,
// A15/G7 and section 4.4's `navigate`, `copy` and `hash` rows; the W8a plan's refinements (h), (l) and (n)). Ring L1 policy: pure
// deciders over plain values, no I/O, no timer, no DOM, and no runtime import of a `.tsx` (the `import type` from `../DocLink` is erased), a store, `lib/api.ts` or the
// shared Markdown library (`ReaderLink` mirrors the library's host-link shape instead of importing it). Delivery
// (`ReaderFrame.tsx`) asks these and acts on the answer: it decides nothing.
//
// A `relative` link goes through `docLinkTarget`, the one decision for a Markdown link on a Docs page, so the reader
// cannot route a link the plain view would refuse; an `external` link is re-derived from its URL (the scheme and host
// the classifier reported are not trusted), except the host of a `mailto`, which has no hostname to re-derive and keeps
// the host the classifier reported (empty when the first address names none; the sheet words that case without a host).
// Each `null` here has one meaning, stated at the function.
import { DOCS_PARSE_BUDGET_MS } from '../../lib/markdownLimits';
import { utf8ByteLength } from '../../lib/markdownGuard';
import {
  READER_BOOT_ALLOWANCE_MS, READER_COPY_WRITE_MAX_BYTES, READER_DOC_KEY_MAX_UNITS, READER_LAB_DRAW_WATCHDOG_MS, READER_STORE_PREFIX,
} from '../../lib/readerLimits';
import { docLinkTarget } from '../docLinkTarget';
import type { DocLinkContextValue } from '../DocLink';
import { READER_LAYOUTS, docsVariantLayout, isDocsCommit, type DocSectionSlug, type ReaderLayout } from '../../../../shared/docs';
import { isTrackerRuleName } from '../../../../shared/docsTracker';
import type { TrackerRule } from '../../../../shared/docsTrackerRule';
import type { TrackerLinksOutcome } from '../../lib/trackerLinkJob';
import type { ReaderHiddenChar } from './readerText';
import type { ReaderReading } from './readerMode';
import { READER_LAYOUTS_OFFERED } from './offeredLayouts';
import { READER_ADDRESSEES, READER_QUALIFIERS } from '../../lib/readerVocabulary';
import type { PortWrite, StoredRead } from '../../lib/storage';

/** The reader's layouts (X2 P5.1, D-8762): defined once, in `shared/docs.ts` (the page grammar's `?variant=` map names them too), and
 *  re-exported here so the mount's callers keep naming them from the policy. */
export { READER_LAYOUTS };
export type { ReaderLayout };

/** The layout a standalone `?variant=` name means (`AB`, `A`, `B`, `C`, `classic`; X2 P5.1), or `default` for anything else, `null`
 *  included. Reads the one map in `shared/docs.ts` (`docsVariantLayout`). */
export function layoutFromVariant(v: string | null): ReaderLayout {
  return v === null ? 'default' : docsVariantLayout(v) ?? 'default';
}

/** Whether `v` is a layout NAME (`default`, `classic`, `editorial`, `review`, `guided`), as the library's `prefs` object stores one:
 *  not a standalone `?variant=` name. */
function isReaderLayout(v: unknown): v is ReaderLayout {
  return typeof v === 'string' && (READER_LAYOUTS as readonly string[]).includes(v);
}

/** The prefs object the library keeps under the reader's `pref:prefs` key, as text parsed to a plain object, or `null` when the text is
 *  absent, does not parse, or is not a plain object. */
function prefsObject(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The device's layout from the stored prefs text (`ccrc:reader:v1:pref:prefs`, the library's own JSON object): its `layout` field when
 *  that is one of the five layout names, else `default` (absent, unparsable, not an object, or a name no build knows). */
export function readerLayoutOfPref(raw: string | null): ReaderLayout {
  const layout = prefsObject(raw)?.['layout'];
  return isReaderLayout(layout) ? layout : 'default';
}

/** The prefs text with `layout` set and every other field exactly as it was (the library owns the rest and keeps fields it does not
 *  know); unparsable or non-object text becomes `{"layout": …}` alone. */
export function withLayoutInPref(raw: string | null, layout: ReaderLayout): string {
  return JSON.stringify({ ...(prefsObject(raw) ?? {}), layout });
}

/** The storage key of the library's reader prefs object (`pref:prefs` under the reader's prefix): where the `layout` field lives, and
 *  the one key whose writes by the frame the storage port rewrites (`withStoredLayoutKept`). */
export const READER_PREFS_KEY = `${READER_STORE_PREFIX}pref:prefs`;

/** The act the frame's write of its prefs key becomes (`act`: `set` a text, or `remove` the key, which is what the library does with the
 *  JSON text `null`; `stored` is what the store holds under the key now; both are the storage port's words, `lib/storage.ts#rewritingWrites`,
 *  named here by type import only), so the frame cannot
 *  change the `layout` field by a well-formed object write, by a removal or by a write that is no object (`layoutPref.ts` is the field's
 *  one writer, I1, I-3). THE SCOPE: it holds while the stored value can be read. Then:
 *  - an object write carries the stored field as it is, whatever its value (every other field of the write is kept as it came, in its
 *    order), or none when none is stored (absent, no field, not an object);
 *  - a removal, or a write that is no JSON object, leaves `{"layout": <stored>}` and nothing else when a layout is stored (the frame's
 *    other prefs go, which is what it asked for; the choice stays), and is itself when none is stored.
 *  When the READ of the stored value threw (`unreadable`) the stored layout cannot be known, so the write cannot be said to keep it: an
 *  object write is stripped of its own `layout` (a snapshot's layout may be stale, and a write nobody chose must not look chosen), and a
 *  write that is no object, or a removal, is itself (it names no layout; a removal is never refused, or the key could not be cleared).
 *  A store that throws on a read rarely takes the write either, so what stays open is the case of a store that reads badly and writes
 *  well, and it stays the lesser harm: the field reads `default` until the device chooses again. */
export function withStoredLayoutKept(act: PortWrite, stored: StoredRead): PortWrite {
  const keptObject = stored.kind === 'text' ? prefsObject(stored.text) : null;
  const hasStored = keptObject !== null && 'layout' in keptObject;
  const next = act.kind === 'set' ? prefsObject(act.value) : null;
  if (next === null) {
    // A removal, or a write that is no object: nobody's prefs. The stored layout, when there is one, is all that stays.
    return hasStored ? { kind: 'set', value: JSON.stringify({ layout: keptObject['layout'] }) } : act;
  }
  if (hasStored) return { kind: 'set', value: JSON.stringify({ ...next, layout: keptObject['layout'] }) };
  if (!('layout' in next)) return act;
  const { layout: _dropped, ...rest } = next;
  return { kind: 'set', value: JSON.stringify(rest) };
}

/** The layout a mount is made in: reader mode on for this document means `default` whatever the device, the visit or the page says
 *  (reader mode reads in the default layout, D-8975; this is X6.68's layout half); else the layout this page's reader chose from the
 *  Layout row (`chosen`, `null` for none), else the visit's (`?variant=`) when it names one, else the device's. A layout that is not
 *  OFFERED (`offeredLayouts.ts`, the one list that holds a layout back, D-9177) is passed over, whichever of the three names it: a
 *  held-back `?variant=` opens the device's layout, and a held-back device layout opens `default`. */
export function readerMountLayout(
  i: { pref: ReaderLayout; visit: ReaderLayout | null; chosen: ReaderLayout | null; readingOn: boolean },
): ReaderLayout {
  if (i.readingOn) return 'default';
  return [i.chosen, i.visit, i.pref].find((l): l is ReaderLayout => l !== null && READER_LAYOUTS_OFFERED.includes(l)) ?? 'default';
}

/** A link as the host's classifier of the frame's href yields it (mirrors the library's host-link shape; nothing is
 *  imported from it). The frame's content is untrusted: `external` is re-derived from its `url` before it is used. */
export type ReaderLink =
  | { kind: 'fragment'; id: string }
  | { kind: 'relative'; path: string; fragment: string | null }
  | { kind: 'external'; url: string; scheme: 'http' | 'https' | 'mailto'; host: string };

/** What the host does with a link. `in-app`: navigate to a Docs page (`fragment` is the link's, for the visit to
 *  scroll to once that page renders). `hash`: move to an anchor in this page; `reopen` says whether the frame must be mounted
 *  again at that anchor: false for a `fragment` link (the frame scrolls to an anchor it finds by itself, and reports to the
 *  host only an `#id` it did not find), true for a `relative` link to this very page with a fragment (`this.md#sec`, which
 *  the frame sends to the host as a navigate and does not scroll). `sheet`: ask before opening a URL
 *  (`foreign`: its host is not the console's own). `inert`: nothing. */
export type ReaderRoute =
  | { kind: 'in-app'; href: string; fragment: string | null }
  | { kind: 'hash'; id: string; reopen: boolean }
  | { kind: 'sheet'; url: string; scheme: string; host: string; foreign: boolean }
  | { kind: 'inert' };

/** The only schemes a sheet may offer to open. */
const SHEET_SCHEMES: readonly string[] = ['http', 'https', 'mailto'];

/** The sheet for a URL, or `inert` when `scheme` is not http, https or mailto. A host is foreign when it is not
 *  exactly the console's own, both lower-cased (the W8a plan's refinement (h): `pwa/src` has no public-suffix data, so the stricter
 *  exact comparison stands in for "registrable name"). `hostRaw` and `ownHostRaw` are hostnames, with no port. */
function sheetFor(url: string, scheme: string, hostRaw: string, ownHostRaw: string): ReaderRoute {
  if (!SHEET_SCHEMES.includes(scheme)) return { kind: 'inert' };
  const host = hostRaw.toLowerCase();
  const ownHost = ownHostRaw.toLowerCase();
  return { kind: 'sheet', url, scheme, host, foreign: host !== ownHost };
}

/** The route of one link reported by the frame. A `relative` link is rebuilt as its path plus `#fragment` and goes
 *  through `docLinkTarget`, so a root-relative link, a climb above the repository and every refused spelling are
 *  inert exactly as in the plain view; an external or GitHub resolution is a sheet. A `fragment` link is a `hash` with
 *  `reopen: false`; a `relative` link that `docLinkTarget` resolves to this very page with a fragment is a `hash` with
 *  `reopen: true`. */
export function routeReaderLink(ctx: DocLinkContextValue, link: ReaderLink, ownHost: string): ReaderRoute {
  switch (link.kind) {
    case 'fragment':
      return { kind: 'hash', id: link.id, reopen: false };
    case 'external': {
      // Re-derive from the URL: a parse failure or a protocol outside the allowlist is inert. http(s) takes the
      // parse's hostname (no port, the shape of `ownHost`); mailto keeps the link's host, because its hostname is ''.
      let u: URL;
      try {
        u = new URL(link.url);
      } catch {
        return { kind: 'inert' };
      }
      const scheme = u.protocol.slice(0, -1);
      return sheetFor(link.url, scheme, scheme === 'mailto' ? link.host : u.hostname, ownHost);
    }
    case 'relative': {
      const target = docLinkTarget(ctx, link.fragment === null ? link.path : `${link.path}#${link.fragment}`);
      switch (target.kind) {
        case 'in-app':
          return { kind: 'in-app', href: target.href, fragment: target.fragment };
        case 'fragment':
          return { kind: 'hash', id: target.fragment, reopen: true };
        case 'inert':
          return { kind: 'inert' };
        case 'external':
        case 'github': {
          let u: URL;
          try {
            u = new URL(target.href);
          } catch {
            return { kind: 'inert' };
          }
          return sheetFor(target.href, u.protocol.slice(0, -1), u.hostname, ownHost);
        }
      }
    }
  }
}

/** What the host does with a copy request. `write`: put `text` on the clipboard. `sheet`: ask first, naming each
 *  hidden character (`hidden` is the list the host's own scan of the copy text produced). */
export type CopyDecision =
  | { kind: 'write'; text: string }
  | { kind: 'sheet'; text: string; hidden: readonly ReaderHiddenChar[] };

/** Write only text with no hidden character and at most `READER_COPY_WRITE_MAX_BYTES` UTF-8 bytes; anything else asks. */
export function copyDecision(text: string, hidden: readonly ReaderHiddenChar[]): CopyDecision {
  if (hidden.length === 0 && utf8ByteLength(text) <= READER_COPY_WRITE_MAX_BYTES) return { kind: 'write', text };
  return { kind: 'sheet', text, hidden };
}

/** The key of a document's per-doc state: `project:section:path`. `null` has one meaning, "no per-doc state for this
 *  doc": the key is over 1024 code units or holds a control character (C0, DEL or C1). */
export function readerDocKey(project: string, section: string, path: string): string | null {
  const key = `${project}:${section}:${path}`;
  if (key.length > READER_DOC_KEY_MAX_UNITS) return null;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    if (c <= 0x1f || (c >= 0x7f && c <= 0x9f)) return null;
  }
  return key;
}

/** A palette as the reader reads it: the console's theme id and which way it reads. (Mirrors the design system's
 *  theme row; nothing is imported from it, the caller hands the rows in.) */
export interface ReaderPalette {
  readonly id: string;
  readonly mode: 'light' | 'dark';
}

/** The frame's theme preference for the console's theme choice: a palette in `palettes` gives its own mode, so a pinned
 *  dark palette reads dark; `system`, and an id no palette has, follow the device. */
export function readerPrefsOf(
  themeChoice: string, palettes: readonly ReaderPalette[],
): { theme: 'light' | 'dark' | 'auto' } {
  if (themeChoice === 'system') return { theme: 'auto' };
  const palette = palettes.find((x) => x.id === themeChoice);
  return palette === undefined ? { theme: 'auto' } : { theme: palette.mode };
}

/** The frame's start watchdog for a document of `bytes` UTF-8 bytes: the frame's boot allowance (`READER_BOOT_ALLOWANCE_MS`)
 *  plus the Docs parse budget (D-9512, wave 123). The budget scales with the bytes; the allowance is the frame's own start,
 *  a fixed cost the budget never counted, and the page's waits before the mount keep the budget alone (`assetWaitMs` of
 *  `readerMountPlan`). No allowance for Mermaid: `ready` waits for it neither on request (the W8a plan's
 *  refinement (c)) nor after `ready` (the library 1.1 take-up plan, refinement (c)). */
export function readerWatchdogMs(bytes: number): number {
  return READER_BOOT_ALLOWANCE_MS + DOCS_PARSE_BUDGET_MS(bytes);
}

/** Who mounts (the reader lab plan, refinement (k)): no profile is the Docs reader; `lab-draw` is the reader lab's timed
 *  mount, and only the lab passes it. */
export type ReaderMountProfile = 'lab-draw';

/** What the reader lab's E17 `mermaid` line read (the take-up plan, refinement (b)), in the lab's own words for that
 *  line's three outcomes. Mirrors the lab's verdicts; nothing is imported from the lab. */
export type ReaderE17Reading = 'holds' | 'does-not-hold' | 'not-measured';

/** The reading this build's draw was decided on (the take-up plan, refinement (b)): every block the operator sent reads
 *  `holds` on its `mermaid` line, or one reads `does not hold`, or none was measured. Two blocks arrived (2026-11-06),
 *  both from the reader lab's `auto` mode on library build 0079625cc30a, and both are kept:
 *  block 1: "reader-lab 1 · Blink 156 · Android · 8 cores · worker yes · frame sandbox yes · csp attribute yes · library 0079625cc30a"
 *  and "mermaid            does not hold (longest gap 217 ms, all six together; worst single: figure 4, 150 ms)";
 *  block 2: "reader-lab 1 · Blink 156 · Android · 8 cores · worker yes · frame sandbox yes · csp attribute yes · library 0079625cc30a"
 *  and "mermaid            holds (ready; longest gap 192 ms, all six together; worst single: figure 5, 150 ms)".
 *  The failing block decides: a block that holds never replaces one that does not, and neither is averaged away. A new
 *  reading is an edit here, its pin in reader-policy.test.ts, and the rich-docs spec's E17 row. */
export const READER_E17_MERMAID: ReaderE17Reading = 'does-not-hold';

/** The Docs reader's draw for an E17 reading: on open, after `ready`, only when the line holds; otherwise on request, as
 *  W8a shipped it (the rich-docs spec's `reader-mermaid-on-tap`). */
export function docsDrawFor(e17: ReaderE17Reading): 'after-ready' | 'on-request' {
  return e17 === 'holds' ? 'after-ready' : 'on-request';
}

/** Whose bar a mount has (the take-up plan, refinement (g)): `frame-bar`, the reader frame's own; `host-bar`, ccrc's, with
 *  the frame's bar off, its top space trimmed and its progress reported. */
export type ReaderChrome = 'frame-bar' | 'host-bar';

/** A mount asks for ccrc's bar only at the compact width, read as the mount starts (refinement (f)). */
export function readerChromeFor(compactWidth: boolean): ReaderChrome {
  return compactWidth ? 'host-bar' : 'frame-bar';
}

/** How one mount draws, waits, stores, and whose bar it has. */
export interface ReaderMountPlan {
  readonly draw: 'auto' | 'on-request' | 'after-ready';
  /** The frame's start watchdog, handed to the library's mount. */
  readonly watchdogMs: number;
  /** How long the page waits, before the mount, for an asset it seeds the frame with: the Mermaid text when it is inlined, and
   *  the reader's faces when the mount is hosted. The frame does not exist yet, so the Docs reader's is the parse budget alone,
   *  never the frame's boot allowance (D-9512; review 5626, F2, call 4675); the reader lab's is its watchdog. */
  readonly assetWaitMs: number;
  /** Whether the mount is handed the reader's storage port. */
  readonly store: boolean;
  readonly chrome: ReaderChrome;
  /** Whether the mount carries the doc's history: the version seed's commits and day filter, and the `changes` and
   *  `openVersion` adapters (completion plan Task 12). The reader lab's mounts never do. */
  readonly history: boolean;
  readonly appearance: boolean;
}

/** What a mount asks of the frame for reader mode (X6 XR1.4 with XR2.1), beside its plan: kept apart from `ReaderMountPlan`, whose
 *  shape the existing pins hold whole. */
export interface ReaderMountAsks {
  /** Whether the mount asks the frame for `progress` (rich-docs §4.4, D-8805): every production mount, never the reader lab's.
   *  Asked on either bar: the frame's bar stays on a `frame-bar` mount, and ccrc's own bar and reader mode's activity read the share. */
  readonly progress: boolean;
  /** Whether the mount asks the frame for its `reader` acts (`onReader`, reader mode LX6.1): a Docs mount only. */
  readonly reader: boolean;
  /** The reading (reader mode's turn, or `off`) a mount made under is sent before its `ready`: each of ccrc's mounts is a new
   *  `DocFrame`, and the library replays a `setReading` only within one. `off` sends nothing: a fresh mount is off. */
  readonly reading: ReaderReading;
}

/** Reader mode's reading as the library's `setReading` takes it: screen pages, a plain scroll, or reader mode off. Mirrors
 *  the library's `ReadingMode`; nothing is imported from it. Defined once, in `readerMode.ts` (L1, where the turn lives);
 *  re-exported here so the mount's callers keep naming it from the policy. */
export type { ReaderReading };

/** The acts of the frame's `reader` op, as the library parses them (a closed set): the top band's `menu`, `exit`, `toggle`, and
 *  `active` (a sideways scroll or a figure's pan or zoom). Mirrors the library's `ReaderAct`; nothing is imported from it. */
export type ReaderAct = 'menu' | 'exit' | 'toggle' | 'active';

/** What a mount is made under, beyond who mounts: reader mode's state. Absent fields read `off`. */
export interface ReaderMountState {
  readonly reading?: ReaderReading;
}

/** The one decision: the Docs reader draws as the E17 reading says (`docsDrawFor`), waits `readerWatchdogMs(bytes)` for the
 *  frame and the parse budget alone for an asset before the mount, keeps reader state, carries the doc's history and has the bar
 *  it asked for; the reader lab's `lab-draw` draws on open in the library's `auto` mode (where `ready` waits for the figures, so the
 *  lab's gap window still times the draw: refinement (d)), waits READER_LAB_DRAW_WATCHDOG_MS for both, keeps nothing, carries no
 *  history and has the frame's own bar, whatever the reading and the bar asked for. */
export function readerMountPlan(
  profile: ReaderMountProfile | undefined, bytes: number, chrome: ReaderChrome, e17: ReaderE17Reading,
): ReaderMountPlan {
  return profile === 'lab-draw'
    ? {
      draw: 'auto', watchdogMs: READER_LAB_DRAW_WATCHDOG_MS, assetWaitMs: READER_LAB_DRAW_WATCHDOG_MS, store: false, chrome: 'frame-bar',
      history: false, appearance: false,
    }
    : {
      draw: docsDrawFor(e17), watchdogMs: readerWatchdogMs(bytes), assetWaitMs: DOCS_PARSE_BUDGET_MS(bytes), store: true, chrome,
      history: true, appearance: true,
    };
}

// The reader's words (the ID qualifiers and the addressees, X2 P5.4) live in `lib/readerVocabulary.ts` (X2 P5.5), so print mode in the
// worker reads the very set the frame is seeded with; re-exported here for the callers that read them from the policy.
export { READER_QUALIFIERS } from '../../lib/readerVocabulary';

/** What a Docs mount's `features` object holds (X2 P5.4, parity spec 5.6): the reading-layer flags (`rules`, the In short switch and
 *  the vocabulary) beside, on ccrc's bar, the chrome switches (the frame's bar off, its top space trimmed), in one object. */
export interface ReaderFeatures {
  readonly rules: true;
  readonly inShort: true;
  readonly vocabulary: {
    readonly addressees: string[]; readonly qualifiers: string[];
    /** The item words (X2 P5.2, `readerItemWords`); present only on a mount that is handed them. */
    readonly itemFields?: string[]; readonly itemHeadings?: string[];
  };
  readonly chrome?: { readonly bar: false; readonly topSpace: false };
}

/** The `features` a mount seeds, or `null` for none: the reader lab's `lab-draw` mount seeds none (it is a timed draw, not a reading),
 *  and every Docs mount seeds the flags, with the chrome switches too on ccrc's bar (`host-bar`). A mount handed the item words
 *  (`words`, `readerItemWords`' answer) adds them to the vocabulary; one handed none seeds exactly what it did before item links. A
 *  fresh object, and fresh lists, every call: the library holds what it is handed. */
export function readerFeatures(
  profile: ReaderMountProfile | undefined, chrome: ReaderChrome, words?: ReaderItemWords | null,
): ReaderFeatures | null {
  if (profile === 'lab-draw') return null;
  return {
    ...(chrome === 'host-bar' ? { chrome: { bar: false as const, topSpace: false as const } } : {}),
    rules: true,
    inShort: true,
    vocabulary: {
      addressees: [...READER_ADDRESSEES], qualifiers: [...READER_QUALIFIERS],
      ...(words === undefined || words === null ? {} : { itemFields: [...words.itemFields], itemHeadings: [...words.itemHeadings] }),
    },
  };
}

/** The heading word of the item line in ccrc's own spec format (the `item:` line under a `Promise delta` section): fixed, because it is
 *  ccrc's format and no tracker's, so no setting and no rule names it. */
export const READER_ITEM_HEADINGS: readonly string[] = ['Promise delta'];

/** The most words the library takes in one list (its own cap), also the bound on the field words here. */
const READER_ITEM_WORDS_MAX = 200;

/** The item words a document of one project is rendered and mounted with (X2 P5.2, spec 2026-11-18 section 4.5): the labels the library
 *  reads an item key after (`itemFields`: the byline's and the header's) and the one heading word (`itemHeadings`). */
export interface ReaderItemWords {
  readonly itemFields: string[];
  readonly itemHeadings: string[];
}

/** The item words for `project`, or `null` for none (one meaning: no rule applies, or none has a name the reader can take, so nothing
 *  is asked of the library, no item is listed and no job is made). The labels are the NAMES of the rules that apply to the project (a
 *  rule with no `projects`, an empty list, or one naming it), and nothing else: no fixed list of tracker words and no setting. A name
 *  is passed on exactly as it is stored, or left out: the store's own bound (`isTrackerRuleName`: 1 to 64 code units, no control
 *  character) plus the library's word rule (no white space at either end), never trimmed or changed into one that fits, because the
 *  label the document uses is the name the operator wrote. Each name once, in rule order, at most 200. */
export function readerItemWords(rules: readonly TrackerRule[], project: string): ReaderItemWords | null {
  const fields: string[] = [];
  for (const rule of rules) {
    if (fields.length >= READER_ITEM_WORDS_MAX) break;
    const applies = rule.projects === undefined || rule.projects.length === 0 || rule.projects.includes(project);
    if (!applies || !isTrackerRuleName(rule.name) || rule.name !== rule.name.trim() || fields.includes(rule.name)) continue;
    fields.push(rule.name);
  }
  return fields.length === 0 ? null : { itemFields: fields, itemHeadings: [...READER_ITEM_HEADINGS] };
}

/** The links a tracker job's answer seeds: those of a `links` outcome, none for any other (a timeout, a failure, a worker that cannot
 *  be had). One meaning for the empty list: the document mounts rendered with its items as text, never in the plain view. */
export function readerTrackerLinks(outcome: TrackerLinksOutcome): readonly { readonly value: string; readonly href: string }[] {
  return outcome.kind === 'links' ? outcome.links : [];
}

/** The word the console logs when a tracker job gave no links for a reason: the outcome's kind (`timeout`, `threw`, `worker-failed`,
 *  `worker-unavailable`), never a value, a rule or an error text; `null` for a `links` answer, empty or not (nothing to say). */
export function readerTrackerWhy(outcome: TrackerLinksOutcome): string | null {
  return outcome.kind === 'links' ? null : outcome.kind;
}

/** The word for a tracker job that was rejected and not by its body's own abort (the runner rejects only on an abort or a dispose). */
export const READER_TRACKER_REJECTED = 'rejected';

/** The comparison base a mount seeds (X2 P5.4): the stored one (`raw`, what `readerHistory` kept for this doc in this tab, or what an
 *  input handed) only when the mount carries history and the value is a full sha (40 or 64 lower-case hex digits); else `null`, one
 *  meaning: "seed no base". */
export function readerSeedChangesBase(history: boolean, raw: string | null): string | null {
  return history && raw !== null && isDocsCommit(raw) ? raw : null;
}

/** Reader mode's asks of one mount (`readerMountPlan` takes reader mode's state through this, X6 XR1.4): a Docs mount asks for
 *  progress on either bar and for the frame's reader acts, and is sent the reading it is made under (`state.reading`, absent
 *  `off`); the reader lab's `lab-draw` asks for none of them and is sent no reading, whatever the state says. */
export function readerMountAsks(profile: ReaderMountProfile | undefined, state: ReaderMountState = {}): ReaderMountAsks {
  return profile === 'lab-draw'
    ? { progress: false, reader: false, reading: 'off' }
    : { progress: true, reader: true, reading: state.reading ?? 'off' };
}

/** Hosted only when the contract, the mount plan and the caller all permit it. */
export function isHostedMount(plan: ReaderMountPlan, supported: boolean, hasRoot: boolean): boolean {
  return supported && plan.appearance && hasRoot;
}

/** Whether the library's mount focuses the frame as it inserts it (the completion plan's D-8729). The Docs reader yields
 *  to a host element that owns focus: it focuses the frame only when `hostOwnsFocus` is false, where `hostOwnsFocus` is
 *  the bridge's reading, taken as the mount starts, that a connected element outside the reader holds focus. The reader
 *  lab's `lab-draw` mount keeps its unconditional focus, whoever owns it. Explicit reader commands are not decided here:
 *  they focus the frame themselves. */
export function readerMountFocusFor(profile: ReaderMountProfile | undefined, hostOwnsFocus: boolean): boolean {
  return profile === 'lab-draw' ? true : !hostOwnsFocus;
}

/** The reader's tools a host may run without the frame's bar: the library's `DocFrame.command` names, held equal by
 *  reader-commands.test-d.ts (the quick jump, the reading settings, the contents drawer and a plan's Outline). */
export type ReaderCommand = 'jump' | 'settings' | 'contents' | 'outline';

const ONE_BAR_TOOLS: readonly ReaderCommand[] = ['jump', 'contents'];
const ONE_BAR_PLAN_TOOLS: readonly ReaderCommand[] = ['jump', 'contents', 'outline'];

/** The tools the one bar draws, in the frame's own bar's order (refinement (j)): the quick jump and the contents, and a
 *  plan's Outline on a plans leaf. The reading settings stay the frame's own button (question Q2). */
export function oneBarTools(section: DocSectionSlug): readonly ReaderCommand[] {
  return section === 'plans' ? ONE_BAR_PLAN_TOOLS : ONE_BAR_TOOLS;
}

/** The one bar's title (refinement (h)): the document's first level-1 heading as the library's render read it (the
 *  frame's own title), else the file name ccrc already shows. */
export function readerBarTitle(metaTitle: string | null, fileName: string): string {
  return metaTitle !== null && metaTitle.trim() !== '' ? metaTitle : fileName;
}

/** Where one body (one `bodyKey`) is. `fallback` and `plain` are terminal for the key: the body stays there until its
 *  key changes, so there is no remount loop (M8.11). `reason` and `why` go to the console, never to the page.
 *  `budgetMs` on `plain` is present exactly when the render timed out: the plain text with the timeout note, no second
 *  parse. Absent, the plain view formats the body itself. */
export type ReaderBodyState =
  | { s: 'rendering' }
  | { s: 'mounting' }
  | { s: 'ready' }
  | { s: 'fallback'; reason: string }
  | { s: 'plain'; why: string; budgetMs?: number };

/** What happens to a body: `mount` (the render answered and the frame is being mounted), `ready` (the frame said so),
 *  `fallback` (the frame or its start failed) and `plain` (the plain view was chosen, which is decided before a
 *  mount, so only from `rendering`). */
export type ReaderBodyEvent =
  | { e: 'mount' }
  | { e: 'ready' }
  | { e: 'fallback'; reason: string }
  | { e: 'plain'; why: string; budgetMs?: number };

/** The next state of a body. A terminal state answers itself (the same object); `ready` is only reached from
 *  `mounting`, `plain` only from `rendering`, and a failure from any live state is a fallback. */
export function readerBodyReducer(state: ReaderBodyState, ev: ReaderBodyEvent): ReaderBodyState {
  if (state.s === 'fallback' || state.s === 'plain') return state;
  switch (ev.e) {
    case 'fallback':
      return { s: 'fallback', reason: ev.reason };
    case 'plain':
      if (state.s !== 'rendering') return state;
      return ev.budgetMs === undefined ? { s: 'plain', why: ev.why } : { s: 'plain', why: ev.why, budgetMs: ev.budgetMs };
    case 'mount':
      return state.s === 'rendering' ? { s: 'mounting' } : state;
    case 'ready':
      return state.s === 'mounting' ? { s: 'ready' } : state;
  }
}
