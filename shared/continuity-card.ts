import type { KeyFact, NoteKind } from './continuity.js';
import type { FleetRole } from './fleetRoles.js';
import type { ItemKind, ItemState, NeededBy, RatifiedByKind } from './ledgers.js';
import type { WorkStatePhase } from './work-state.js';

/** The card's vocabulary (Overlord design spec §3.3.3, C38; §3.3.9, C50 to C52; the spec is
 *  `docs/superpowers/specs/2026-11-09-overlord-design.md`). Ring L0, context K: pure vocabulary, type-only imports of
 *  siblings, no runtime import.
 *
 *  A card is rendered from FACTS the server gathered for one session at one moment. A fact is either a reading or an
 *  `unmeasured` value naming what could not be read: a failed read is a fact the card renders as a line, never an empty
 *  list that would read as "nothing there" (no overloaded value at a seam). The renderers (`server/src/continuity/
 *  card.ts`) are L1 and take these values as their only input; the time of rendering is in the facts, so a renderer
 *  reads no clock. */

/** The renderer each role's card is drawn by, one per `FLEET_ROLES` row's `cardRenderer` column. `auditor` and
 *  `replay` take `plain` (C51). `overlord` draws the Overlord's W1 card (`overlord-v1`): its unsettled messages, its timers,
 *  its notes and its checkpoint. `none` is the null card (spec §3.9 C89; W2r PR 2, plan question 5): the research body's,
 *  which renders no section, so its start carries nothing of the fleet. The word is `none`, never `null`, so a jq or JSON
 *  reader never takes it for an absent value. */
export type CardRenderer = 'overlord' | 'coordinator' | 'worker' | 'reviewer' | 'plain' | 'none';
const CARD_RENDERER_MAP: Readonly<Record<CardRenderer, true>> = {
  overlord: true, coordinator: true, worker: true, reviewer: true, plain: true, none: true,
};
export const CARD_RENDERERS = Object.keys(CARD_RENDERER_MAP) as readonly CardRenderer[];

/** The card's budget, counted as a tool result (C38: 15k tokens). */
export const CARD_BUDGET_TOKENS = 15_000;
/** The size at which Claude Code stops showing a Bash tool result whole, in UTF-8 BYTES, as measured in a fleet pane on
 *  build 2.1.325 (2026-11-14): 29,900 ASCII characters arrived whole, while 30,050 characters, and 29,443 characters that were
 *  30,243 bytes, were each replaced by a 2 KB preview and a file path. So the cut counts bytes, at about 30,000 (slug
 *  card-page-chars). Re-measure it on a new build, and keep `CARD_PAGE_CHARS` under it. */
export const TOOL_RESULT_CUT_BYTES = 30_000;
/** One page of the card, in code points: `ccrc-api card` prints one page and a footer line per call, so a page of four-byte
 *  characters (28,000 bytes) still sits under `TOOL_RESULT_CUT_BYTES` with room for the footer. */
export const CARD_PAGE_CHARS = 7_000;
/** At most this many outstanding deliveries are listed on a card; `mailMore` says when more exist. */
export const CARD_MAIL_MAX = 100;
/** The UTF-8 bytes counted as one token when the card is measured against its budget. */
export const BYTES_PER_TOKEN = 3.2;

/** A reading, or what could not be read. `what` is a short noun phrase ("the runs", "the programme ledger"). */
export type Fact<T> =
  | { readonly kind: 'read'; readonly value: T }
  | { readonly kind: 'unmeasured'; readonly what: string };

/** One run the session claims (a coordinator) or serves (a worker or reviewer). */
export interface CardRun {
  readonly id: number;
  readonly programme: string;
  readonly wave: number;
  readonly waveOf: number | null;
  readonly state: string;
  readonly planPath: string | null;
  /** `work` or `review` (the run's kind). */
  readonly kind: string;
}

/** One goal of a programme. Every goal is untrusted data, ratified or not (C50, §3.8): its text is session-written, and a
 *  goal's ratifier may be the coordinator (Overlord W1, portfolio B). `ratifiedBy` names who ratified a ratified goal, so the
 *  card can say it (review 2240 F8); absent on an unratified one. */
export interface CardGoal { readonly text: string; readonly ratified: boolean; readonly ratifiedBy?: RatifiedByKind }
/** One decision recorded in a programme's ledger. */
export interface CardDecision { readonly at: number; readonly text: string }

/** One item: an open item of a programme's ledger, or an item this session raised. Its text is untrusted. */
export interface CardItem {
  readonly id: number;
  readonly programme: string;
  readonly kind: ItemKind;
  readonly state: ItemState;
  readonly neededBy: NeededBy;
  readonly at: number;
  readonly text: string;
  /** True when the operator ever ticked it (its `tickedAt` is set), even if it was returned to `open` since: a ticked
   *  item carries a ruling, so an abstention probe never asks about one (review 1999, F2a). */
  readonly everTicked: boolean;
  /** Still inside its coordinator-first hold (`heldUntil` in the future): the operator is not shown it yet. Only the card of
   *  the coordinator whose hold it is carries a held item (the coordinator's ruling F14 on review 2023). */
  readonly held: boolean;
}

/** One programme's ledger, by slug. */
export interface CardProgramme {
  readonly slug: string;
  readonly goals: readonly CardGoal[];
  readonly openItems: readonly CardItem[];
  readonly decisions: readonly CardDecision[];
}

/** One claim the session holds. No lease expiry: a lease renews while its holder runs, so it would change the card
 *  and its snapshot with no row changing (plan review A4). */
export interface CardClaim {
  readonly id: number;
  readonly paths: readonly string[];
  readonly runId: number | null;
}

/** One delivery addressed to the session and not yet answered. Its subject is untrusted. */
export interface CardMail {
  readonly deliveryId: number;
  readonly fromId: string;
  readonly at: number;
  readonly subject: string;
  /** The delivery lane stopped retrying it (a terminal delivery state that the mailbox still shows): it never reached the
   *  session as a nudge. */
  readonly parked: boolean;
}

/** One live note of the session's identity (the notes piece, spec §3.3.2 C37): what a thread waits on and what comes next,
 *  keyed to a row. `key` is the key as one phrase (`noteKeyText`), and `keyFact` what that row is now: a note whose row is
 *  gone stays on the card and says so, never dropped. Its `waitsOn` and `next` are untrusted. */
export interface CardNote {
  readonly id: number;
  readonly at: number;
  readonly kind: NoteKind;
  readonly key: string;
  readonly keyFact: KeyFact;
  readonly waitsOn: string;
  readonly next: string;
}

/** One thread of a handover note, its reference as one phrase (`noteKeyText`). Untrusted. */
export interface CardHandoverThread { readonly ref: string; readonly waitsOn: string; readonly next: string }
/** The handover note the generation before this one wrote in `checkpointed` (the notes piece), its status words already
 *  dropped (`dropped` counts them). Its claims of done, ids, promises, authority and preferences are never rows (C37), and
 *  all of its text is untrusted. */
export interface CardHandover {
  readonly generation: number;
  readonly dropped: number;
  readonly threads: readonly CardHandoverThread[];
  readonly cautions: readonly string[];
  readonly tone: string;
}
/** One live note as the checkpoint kept it when the generation before this one renewed: the note's own fields, its key as one
 *  phrase (`noteKeyText`), and no key fact (the row is read as it was then). Its `waitsOn` and `next` are untrusted. */
export interface CardCheckpointNote {
  readonly id: number;
  readonly at: number;
  readonly kind: NoteKind;
  readonly key: string;
  readonly waitsOn: string;
  readonly next: string;
}
/** One ruling a coordinator's checkpoint carries (the renewal-act piece): the operator's decision, sent to it as mail, kept as
 *  stored. `source` is the door's word (`tick` or `correction`); `subject` and `text` are untrusted. */
export interface CardRuling {
  readonly at: number;
  readonly source: string;
  readonly subject: string;
  readonly text: string;
}
/** The checkpoint carried across a renewal: what the generation this one replaced stored when the lane renewed it (the
 *  renewal-act piece). `at` is when the lane stored it. ADDITIVE: the handover note is `null` for a hard renewal (none is
 *  asked), and `notes` and `rulings` are absent in a snapshot stored before they existed, which reads as none. */
export interface CardCheckpoint {
  readonly at: number;
  readonly handover: CardHandover | null;
  readonly notes?: readonly CardCheckpointNote[];
  readonly rulings?: readonly CardRuling[];
}

/** One pending timer of the session's own (the timers piece of W1a, plan `w1a-timers.md` Task 10): its id, its due time
 *  (an absolute stamp), the first words of its note (`timerPreview`, the one cut: the note itself never rides the card),
 *  and the run or programme it is bound to. The preview is untrusted. */
export interface CardTimer {
  readonly id: number;
  readonly dueAt: number;
  readonly preview: string;
  readonly runId: number | null;
  readonly programme: string | null;
}

/** One unsettled operator message on the Overlord's card (Overlord W1, `overlord-v1`): facts only, never its text, which the
 *  Overlord reads through the `messages` door and its read ledger (slug card-lists-message-facts-not-text). `state` is the
 *  private store's word, or `unknown` for one this build does not know; `cut` says the stored text was cut at its cap. */
export interface CardMessage {
  readonly id: number; readonly at: number; readonly term: number; readonly state: string; readonly cut: boolean;
}

/** The history line's facts: the verb that reads a node, and this session's newest node when a read names it. */
export interface CardHistory { readonly verb: string; readonly node: string | null }

export interface CardFacts {
  readonly sessionId: string;
  readonly role: FleetRole | 'undecided';
  readonly roleWhy: string;
  /** The server's time of rendering, epoch milliseconds. Never rendered, and kept out of the snapshot id's hash, so one
   *  card's text and id are stable across requests (plan review A4). */
  readonly at: number;
  readonly runs: Fact<readonly CardRun[]>;
  readonly ledger: Fact<readonly CardProgramme[]>;
  readonly claims: Fact<readonly CardClaim[]>;
  readonly intent: Fact<boolean>;
  readonly itemsRaised: Fact<readonly CardItem[]>;
  readonly mailOutstanding: Fact<readonly CardMail[]>;
  /** More outstanding deliveries exist than the card read (`CARD_MAIL_MAX`). */
  readonly mailMore: boolean;
  /** The identity's live notes, newest first. */
  readonly notes: Fact<readonly CardNote[]>;
  /** Null while the generation this one replaced wrote no handover note (or there is none). */
  readonly checkpoint: Fact<CardCheckpoint | null>;
  /** The session's own pending timers, oldest due first (the timers piece). */
  readonly timers: Fact<readonly CardTimer[]>;
  readonly history: Fact<CardHistory>;
  /** The private store's unsettled operator messages, in id order and never trimmed (I8), a plain `Fact`: its unmeasured arm
   *  carries `what` and nothing else, because `snapshotFactsJson` stores a fact whole (review 3889 F1, call 1374). Present on
   *  the Overlord's card only, read or unmeasured; absent on every other card, so no other snapshot's JSON or id moves (slug
   *  card-messages-field-is-optional). The card's one reader of it is `card.ts#messagesFactOf`, which reads an absent field
   *  as unmeasured, never as no messages. */
  readonly messages?: Fact<readonly CardMessage[]>;
  /** The name the operator saved for the character in force (delegated rulings PR 1), or `name: null` when none is saved.
   *  Present on the Overlord's card only, as `messages` is, so no other card's snapshot JSON or id moves; its one reader is
   *  `card.ts#characterNameFactOf`, which reads an absent field as no name saved. Never a rolled or default name. */
  readonly characterName?: Fact<CardCharacterName>;
  /** The session's work state (collaboration section 3), present only while the work-state Shadow lanes row is Live and the
   *  state is worth printing (not empty, not `done`, its run not closed); read or unmeasured. ABSENT otherwise, so no card of a
   *  shadow row, an empty or finished state keeps anything but main's snapshot JSON and id (slug
   *  card-work-state-field-is-optional). Its one reader is `cardWorkStateOf`: an absent field is "no section", never unmeasured. */
  readonly workState?: Fact<CardWorkState>;
}

/** The part of a work-state fold the card draws: no times, so one state is one snapshot. Every text in it is untrusted. */
export interface CardWorkState {
  readonly goal: string | null;
  readonly phase: WorkStatePhase | null;
  readonly reason: string | null;
  readonly tried: readonly { readonly what: string; readonly why: string }[];
  readonly artifacts: readonly { readonly label: string; readonly ref: string }[];
  /** Stored entries the reader could not read: said on the card, never folded into "nothing there". */
  readonly unreadable: number;
}

/** The one reader of the optional `workState` fact: an absent field is no section (null), as `characterNameFactOf` reads an
 *  absent name. A read that FAILED is the gatherer's `unmeasured` fact, kept apart from this absence. */
export function cardWorkStateOf(f: CardFacts): Fact<CardWorkState> | null {
  return f.workState ?? null;
}

/** The Overlord's saved character name, read from the face door's rows (`CoordStore.faceNames`). */
export interface CardCharacterName { readonly name: string | null }

/** THE ANCHOR (C38; plan `w1a-anchor.md`): the card's short part, which the session hook prints in its first slot at a
 *  start, and once after an automatic compaction that brought no start. Its ceilings, counted in UTF-8 BYTES, so the text
 *  fits them under any count Claude Code or a bash in any locale makes (a byte bound is also a character and a UTF-16
 *  bound; slug anchor-cap-in-bytes). The hook's own clip (`ANCHOR_CARD_MAX_CHARS` in `ccd/session-hook.sh`) is the same
 *  number, so a server answer never meets it. */
export const ANCHOR_CARD_MAX_CHARS = 1_500;
/** The prompt's anchor after an automatic compaction: the canaries and the instruction only (W0-04 measured a 600-character
 *  UserPromptSubmit context arriving with the prompt). */
export const ANCHOR_PROMPT_MAX_CHARS = 600;
/** The anchor's forms: `start` (role, canaries, counts, instruction), `prompt` (canaries and instruction), `fork` (no
 *  text: the door answers whether the slot is live, and the hook prints its one refusal line) and `delta` (one line, the
 *  canaries then the counts, which the door process caches for the hook's every prompt: Overlord W1 door process A2). */
const ANCHOR_FORM_MAP: Readonly<Record<'start' | 'prompt' | 'fork' | 'delta', true>> = { start: true, prompt: true, fork: true, delta: true };
export type AnchorForm = keyof typeof ANCHOR_FORM_MAP;
export const ANCHOR_FORMS = Object.keys(ANCHOR_FORM_MAP) as readonly AnchorForm[];
export function isAnchorForm(v: unknown): v is AnchorForm {
  return typeof v === 'string' && (ANCHOR_FORMS as readonly string[]).includes(v);
}
/** The generation canary's facts: the identity's live generation (its term and `n`, and whether a newer start of the
 *  session is not yet minted, which reads `n+1 starting`), `none` when the identity has no live generation, or what could
 *  not be read. */
export type AnchorGeneration =
  | { readonly kind: 'live'; readonly term: number; readonly n: number; readonly starting: boolean }
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured'; readonly what: string };

/** One part of a rendered card. Sections are in reading order (stable first, live last); `rank` orders what trimming
 *  drops (lowest first), and a `keep` section is never dropped. */
export interface CardSection {
  readonly key: string;
  readonly rank: number;
  readonly keep: boolean;
  readonly text: string;
}
