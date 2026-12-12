/**
 * Every refusal word a route answers in `error`, and the ONE status each one
 * is answered with (D-5381, audit ticket #547, ARCH-11a). L0: type imports, and `SWAP_REFUSALS` (D-5242: its three
 * codes key their rows below by the declaration, so no code is spelled a second time).
 *
 * `RouteRefusal` is the union of the refusal vocabularies the typed route
 * helpers already answered with — the claim door's (`ClaimRefusal`), the mail
 * ingress's (`MailRouteRefusal`, below), the update routes'
 * (`UpdateRouteError`) and the collect-lane door's (`CollectLaneRouteRefusal`,
 * below) — the swap route's (`SwapRefusal`, `SWAP_REFUSALS`: all three are 409s, D-5242 added `hibernated` and moved
 * the route's swap refusals onto `refuseRoute`) — plus `GenericRefusal`, every other word a route sends as a literal
 * `error`. `REFUSAL_STATUS` is a `Record` over that union, so a word with
 * no status, or a status for no word, is a compile error, and a word cannot
 * carry two statuses. The runtime list is derived from it (`ROUTE_REFUSALS`),
 * never hand-kept.
 *
 * The four typed helpers consult this table instead of taking a status:
 * `token/routes.ts`'s and `update/routes.ts`'s `refuse`, `coord/routes.ts`'s
 * mail `refuse` (which still calls `recordRejection` first: a mail refusal is a
 * recorded fact) and its `collectRefuse`, plus `refuseRoute`
 * (`server/src/refuse.ts`) for every other route.
 * `server/test/refusal-status.test.ts` scans every refusal send (`.code(S)` or
 * `.status(S)`, any `.header(…)` chain, an `ok: false` body in any key order)
 * and holds that each literal-status send with a literal `error` word answers
 * that word's status here, the measured splits below excepted and counted;
 * that each `GenericRefusal` is still sent somewhere; and that the counts of
 * literal-status and computed-status inline sends only fall. A send whose
 * status or word is computed is counted, not checked against the table.
 *
 * `registry-unmeasurable` answers the table's 502 everywhere (D-5971, #549,
 * ARCH-11b): `server.ts`'s eight sends answered 503 until then and now answer
 * through `refuseRoute`, and the scan holds that no send of the word uses
 * another status. Readers branch on the word, not the status.
 *
 * TWO MEASURED SPLITS, kept as they were:
 *   - `unauthenticated` answers 429 with verdict `locked-out` and a
 *     `retry-after` header from the three sign-in lockout sends in
 *     `server.ts`. The table's 401 is every other `unauthenticated`.
 *   - `bad-request` answers 413 from the claim route's error handler when
 *     Fastify refused an oversized body (spec 4.6 reshapes Fastify's own 413
 *     into the small claim body). That one send is `token/routes.ts`'s
 *     `refuseOversizedClaim`, not the table.
 */
import type { ClaimRefusal } from './box-token.js';
import type { AccountAuthRefusal, AccountGateRefusal, AccountRouteRefusal, AccountWriteRefusal, ApprovalRefusal, TestboxAdminRouteRefusal, ArchiveRefusal, CollectLaneRefusal, DigestRefusal, DoneRejectCode, MailRejectCode, QuestionDoorRefusal, ReclaimRefuseCode, RunRefuseCode, RunRouteRefuseCode, StepUpRefusal, SwapRefusal, UpdateRouteError } from './api.js';
import { ARCHIVE_REFUSALS, LEASE_DOOR_REFUSALS, SWAP_REFUSALS, type LeaseDoorRefusal } from './api.js';
import type { LinkingRefusal } from './linking.js';
import { DELEGATION_ADOPT_REFUSALS, type DelegationAdoptRefusal } from './delegation-adopt.js';
import { PROGRAMME_DOOR_REFUSALS, type ProgrammeDoorRefusal } from './programmeLifecycle.js';
import { DELEGATION_BACKFILL_REFUSALS, type DelegationBackfillRefusal } from './delegationBackfill.js';
import type { DispatchAbandonRefusal } from './dispatch-abandon.js';
import type { RunCloseRefusal } from './run-close.js';
import type { LandingInfrastructureCode, LandingMutationCode } from './landingLine.js';
import type { ItemMoveRefusal } from './ledgers.js';
import type { PlanRefusal } from './plan.js';
import type { LaneArmRefusal } from './lane-arm.js';

/**
 * The named workspace create's own words (named workspaces S5): decided by `planCreate` (`server/src/workspaceCreate.ts`,
 * L1) before any argv exists and sent by the route through `refuseRoute` with a computed word, so they are a typed
 * vocabulary of their own rather than `GenericRefusal`s, whose "still sent" scan reads only literal words at a send.
 */
export const WS_CREATE_REFUSALS = ['bad-project', 'name-too-long', 'bad-name', 'bad-wrapper', 'id-too-long'] as const;
export type WsCreateRefusal = (typeof WS_CREATE_REFUSALS)[number];

/**
 * The project add's words (`POST /api/projects`, add-project spec 2026-11-04 §4): `bad-source` is decided by
 * `planProjectAdd` (`server/src/projectAdd.ts`, L1) before any argv exists, `project-exists` is ccd's refusal read by
 * `classifyProjectAddFailure`, and `outcome-unknown` is that reader's answer for a runner that may have run ccd (its wait
 * expired, the link dropped), so the box may have added the project; the route sends all three through `refuseRoute`
 * with a computed word, so a typed vocabulary, like `WS_CREATE_REFUSALS`. `outcome-unknown` is the account routes' word
 * too (`ACCOUNT_ROUTE_REFUSALS`, `shared/api.ts`), with the same meaning and its ONE status row there (502): listed here
 * so every reader of this list (the sheet's sentences) answers it. It reuses `bad-request`, the create's `bad-project`
 * and `unsupported`.
 */
export const PROJECT_ADD_REFUSALS = ['bad-source', 'project-exists', 'outcome-unknown'] as const;
export type ProjectAddRefusal = (typeof PROJECT_ADD_REFUSALS)[number];

/**
 * The Linear proxy's own words (#1444, spec §6.8): the thirteen `/api/linear/proxy/*` routes (`linear/proxyRoutes.ts`)
 * answer them through `refuseRoute` with a computed word (the router's, the operation table's, a Linear answer's), so
 * they are a typed vocabulary of their own rather than `GenericRefusal`s, whose "still sent" scan reads only literal
 * words at a send. The words the proxy shares with older routes (`unauthenticated`, the attribution three,
 * `bad-request`, `not-found`, `not-configured`, `rate-limited`, `timeout`, `unreachable`, `malformed`,
 * `linear-unavailable`) keep their one row elsewhere in the table.
 */
export const LINEAR_PROXY_REFUSALS = [
  'bad-field', 'team-unknown', 'workspace-unknown', 'name-unknown', 'team-ambiguous', 'workspace-required', 'name-ambiguous',
  'issue-moved', 'policy-denied', 'policy-unavailable', 'journal-unavailable', 'linear-unauthorised', 'linear-forbidden',
  'linear-invalid', 'plan-owned',
] as const;
export type LinearProxyRefusal = (typeof LINEAR_PROXY_REFUSALS)[number];

/**
 * The workspace rename's own words (named workspaces S9, `POST /api/sessions/:id/title`), decided from ccd's refusal
 * sentences by `classifyTitleFailure` (`server/src/workspaceTitle.ts`, L1) and sent through `refuseRoute` with a
 * computed word, so a typed vocabulary of their own, like `WS_CREATE_REFUSALS`. The rename reuses the create's `bad-name`
 * and `name-too-long` for a name the grammar refuses, and the existing `bad-session-id`, `unknown-session`, `bad-request`
 * and `unsupported`; only what is new to it is listed here.
 */
export const WS_TITLE_REFUSALS = ['not-a-workspace', 'bad-title', 'title-not-saved'] as const;
export type WsTitleRefusal = (typeof WS_TITLE_REFUSALS)[number];

/** Why `bad-title`: the three rules ccd re-proves over a title the server already sanitised, so a refusal here means the
 *  two sanitisers disagree (an older or newer ccd), never a thing the operator typed past the field's own checks. */
export const BAD_TITLE_REASONS = ['blank', 'control-characters', 'too-long'] as const;
export type BadTitleReason = (typeof BAD_TITLE_REASONS)[number];

/** The mail codes a route answers in `error`. The done-authority codes travel
 *  as a run advance's `reject.code` and `undeliverable` is a delivery outcome;
 *  neither is an HTTP `error` word. */
export type MailRouteRefusal = Exclude<MailRejectCode, DoneRejectCode | 'undeliverable'>;

/** The collect-lane words `collectRefuse` answers. `confirm-required` and
 *  `confirm-stale` travel in a body that carries the effect and its key, never
 *  through the helper, so they are not route refusal words here. */
export type CollectLaneRouteRefusal = Exclude<CollectLaneRefusal, 'confirm-required' | 'confirm-stale'>;

/** Every word a route sends as a literal that none of the four vocabularies
 *  above holds. Eighteen of them were declared nowhere in `shared/` before
 *  D-5381; the others also belong to a narrower vocabulary of their own (the
 *  asks', the claims', the pools'), which this list does not replace. */
export const GENERIC_REFUSALS = [
  'application-failed', 'ask-mismatch', 'ask-unreadable', 'bad-account-id', 'bad-attachment', 'bad-path',
  'bad-pool-name', 'bad-session', 'bad-session-id', 'bad-transition', 'ceiling', 'child-unmeasurable',
  'claim-conflict', 'claim-terminal', 'claimant-changed', 'clip-unmeasurable', 'fable-operator-only', 'fleetFailed',
  'foreign-origin', 'gone', 'hetzner-error', 'incarnation-changed', 'internal', 'no-record',
  'no-session', 'no-such-passkey', 'not-found', 'not-held', 'not-owner', 'not-parent', 'not-ready', 'not-waiting',
  'not-remote', 'not-seeded', 'pool-mismatch', 'pool-unreadable', 'registry-unreadable', 'run-closed',
  'run-unreadable', 'runs-unreadable', 'sweep-stopped', 'too-large', 'unknown-ask', 'unknown-claim',
  'unknown-session', 'unmeasured', 'unrouteable-record', 'unsupported', 'unsupported-type',
  // The Linear routes (named workspaces S4 and S4b): the preview read's two and the connection routes' six.
  'bad-ref', 'ref-too-long', 'bad-key', 'key-rejected', 'key-forbidden', 'not-connected', 'unreachable', 'timeout', 'malformed',
  // The Linear routes with no rate service to ask (#1444, D-7684): nothing calls Linear.
  'linear-unavailable',
  // The Settings add (#1444, spec §10.1): the key's workspace already has a slot, and `replace` was not sent.
  'workspace-exists',
  // The named workspace create (named workspaces S5): ccd's three refusals, mapped by the route.
  'slug-taken', 'bad-slug', 'account-refused',
] as const;
export type GenericRefusal = (typeof GENERIC_REFUSALS)[number];

/**
 * The programme ledgers' coordinator routes' own words (plan PL3): a coordinator acting outside its programme, a spec pin
 * the Docs reader could not safely link, and an In short outside its bounds. Declared once, here, and spelled by the
 * routes through this table (the idiom of `SWAP_REFUSALS` and `ARCHIVE_REFUSALS`), so no code is spelled a second time
 * and the coord code-word census (`mail-routes.test.ts`) has no literal of theirs to find. An item move's four words
 * (`unknown-item`, `wrong-actor`, `not-open`, `programme-live`) are `shared/ledgers.ts`'s `ItemMoveRefusal`, below.
 */
export const LEDGER_ROUTE_REFUSALS = {
  notYourProgramme: 'not-your-programme', badSpecPath: 'bad-spec-path', badInShort: 'bad-in-short',
  // The operator's routes (plan PL4): a tick when the programme has no open run (`programme-ended`: dismiss the item), when its
  // only open run has no claimant (`programme-unclaimed`: abandon that run, a dismiss is refused `programme-live`), and a tick of
  // a secret item (`use-secret-route`: the value goes to its own route, never the tick).
  programmeEnded: 'programme-ended', programmeUnclaimed: 'programme-unclaimed', useSecretRoute: 'use-secret-route',
  // …and the tick's mail past the mail body cap (review 1335 F6): the generic `too-large` word, 413, its status declared with the generic ones.
  tooLarge: 'too-large',
  // The secret's own route (plan PL6): an item that is not a secret item (`not-a-secret-item`), and a stored programme or slot
  // name that fails its shape when the route re-checks both before building any path (`bad-slot`).
  notSecretItem: 'not-a-secret-item', badSlot: 'bad-slot',
  // The tick of a degraded renewal's item whose rebind of the renewed session's programme was refused (D-9495, review A4):
  // nothing is written and the item stays open; the body's `why` names the policy's or the writer's reason.
  renewalRebindRefused: 'rebind-refused',
  // ...and the one refusal with its own words (review F2): the item's programme is an unfiled placeholder bound to the renewed
  // session. A placeholder is not rebound until it is filed, and Hand over refuses it too, so the console says to file it.
  renewalRebindPlaceholder: 'rebind-placeholder',
  // …and every failure AFTER the value is in its slot (review 1389 F3): the value is stored, the item is not ticked.
  storedNotTicked: 'stored-not-ticked',
  // The PL6 follow-up: a value carrying a line break (`secret-not-one-line`, programme item 8: one line is enough);
  // a slot's chain still held by an earlier act past its deadline (`slot-busy`, review 1391 A-3); and the operator's
  // stored-secrets read and Remove door (programme item 9): a slot with no value stored (`secret-not-stored`), a store that
  // could not be read (`secrets-unreadable`, never folded into "no slots"), and a value file that could not be removed
  // (`remove-failed`).
  secretNotOneLine: 'secret-not-one-line', slotBusy: 'slot-busy',
  secretNotStored: 'secret-not-stored', secretsUnreadable: 'secrets-unreadable', removeFailed: 'remove-failed',
  // The secret's PUT, a programme or slot name that case-folds to a stored entry spelled differently (review 1416 F3): on a
  // case-insensitive filesystem the two are one directory or file, so it is refused before any write, on every platform.
  secretNameCollides: 'secret-name-collides',
  // The raise route (desktop-polish PL10, D-7952; spec D28): an item whose text links a document through an artifact page or a
  // document server outside the console (`outsideDocLink`, shared/ledgers.ts). A document link is its repository path.
  outsideDocLink: 'outside-doc-link',
  // The definition of done (D-8126): a list that is not 1 to 12 strings of 1 to 2,000 characters (`bad-done-when`), and a
  // modification that carries a list with neither a `ruling` nor an `itemId` to stand on (`done-when-needs-ruling`).
  badDoneWhen: 'bad-done-when', doneWhenNeedsRuling: 'done-when-needs-ruling',
  // The Seen door (D-8126): a call that is not a big one has nothing to be Seen.
  notBig: 'not-big',
  // The portfolio's rank door (Overlord W1, question 8): a write based on a revision that is no longer current.
  rankChanged: 'rank-changed',
  // The goals ratify door (Overlord W1, portfolio B, question 4): the pin changed since the operator read it.
  goalsChanged: 'goals-changed',
  // The answer-mark door (Overlord W1, §9.2.1 C70): the row exists and carries no box, or is not on the operator's list.
  notMarkable: 'not-markable',
  // The goal-conflict ruling door (Overlord W2 overlaps B, questions 13 and 1): the episode the operator was shown no longer
  // stands (`pair-changed`, with the standing episode or null), the standing pair is not a goal conflict this build can rule,
  // or the standing row could not be read (`pair-unreadable`: unread is never "no pair", nor "cannot be ruled").
  pairChanged: 'pair-changed', pairNotRulable: 'pair-not-rulable', pairUnreadable: 'pair-unreadable',
  // Switch items (overlord wave 311): a raise whose Shadow lanes row already reads the target (`lane-already`), a raise for a
  // row an open switch item already names (`switch-item-open`), and an actor the act's decider does not entrust
  // (`actor-not-entrusted`; only the account-gated operator today).
  laneAlready: 'lane-already', switchItemOpen: 'switch-item-open', actorNotEntrusted: 'actor-not-entrusted',
} as const;
export type LedgerRouteRefusal = (typeof LEDGER_ROUTE_REFUSALS)[keyof typeof LEDGER_ROUTE_REFUSALS];

/**
 * The coordinator's review-rounds door (D-8125), `POST /api/runs/:id/review-rounds`, in `LEDGER_ROUTE_REFUSALS`' idiom: an
 * object of literals the route and the census read. `run-closed`, `not-found`, `bad-request`, `not-your-programme`,
 * `run-unreadable` and `not-configured` are reused words, declared with their own tables.
 */
export const REVIEW_ROUNDS_REFUSALS = { capNotReached: 'cap-not-reached' } as const;
export type ReviewRoundsRefusal = (typeof REVIEW_ROUNDS_REFUSALS)[keyof typeof REVIEW_ROUNDS_REFUSALS];
const REVIEW_ROUNDS_WORDS: ReadonlySet<string> = new Set(Object.values(REVIEW_ROUNDS_REFUSALS));
/** Whether `word` is one of the review-rounds door's own words (the mail-routes code census admits them through this). */
export const isReviewRoundsRefusal = (word: string): word is ReviewRoundsRefusal => REVIEW_ROUNDS_WORDS.has(word);
/** The end-request route's own words (D-8076; spec 2026-11-04 §10): a session that is not the run's claimant, its worker or a
 *  review run's worker (`not-yours`), a run that already has an open request (`already-asked`, the item named in `detail`),
 *  and the same asker again inside 24 hours of a decline or a withdraw (`recently-asked`). A closed run is the generic
 *  `run-closed`. Box-facing, so the console has no sentence for them. */
export const END_REQUEST_REFUSALS = { notYours: 'not-yours', alreadyAsked: 'already-asked', recentlyAsked: 'recently-asked' } as const;
export type EndRequestRefusal = (typeof END_REQUEST_REFUSALS)[keyof typeof END_REQUEST_REFUSALS];
/** The card door's own word (Overlord W1a, the card piece; spec Table 13.2 `card-changed`): a later page names a card hash that
 *  no longer matches the current render, and the caller starts again at page 1. Box-facing, so the console has no sentence
 *  for it. */
export const CARD_REFUSALS = { cardChanged: 'card-changed' } as const;
export type CardRefusal = (typeof CARD_REFUSALS)[keyof typeof CARD_REFUSALS];
/** The replay quiz's record door's own word (W1a quiz record, review 2442 F3): five recorded runs already wait for the
 *  operator's Confirm or Discard, so a sixth is refused rather than added. Box-facing: `ccrc quiz-record` prints it. */
export const QUIZ_RECORD_REFUSALS = { pendingFull: 'quiz-pending-full' } as const;
export type QuizRecordRefusal = (typeof QUIZ_RECORD_REFUSALS)[keyof typeof QUIZ_RECORD_REFUSALS];
/** The loads door's own word (Overlord W1 sandbox, Task 5): a report whose `reportId` names no start the server has recorded
 *  for that session yet. 404, and the hook keeps the report and resends it, as it does for the start report's door. */
export const START_LOADS_REFUSALS = { unknownStart: 'unknown-start' } as const;
export type StartLoadsRefusal = (typeof START_LOADS_REFUSALS)[keyof typeof START_LOADS_REFUSALS];
/** The note door's own words (Overlord W1a, the notes piece; spec Table 13.2): a key that names no live row of the caller's,
 *  a cap of live notes reached, a field over its length cap, a handover thread whose reference names no live row of the
 *  caller's, and a handover sent while no handover was asked. A key the door could not read is the generic `unmeasured`
 *  (slug unmeasured-key-is-unmeasured), never one of these. Box-facing, so the console has no sentence for them. */
export const NOTE_REFUSALS = {
  keyUnknown: 'note-key-unknown', cap: 'note-cap', tooLong: 'note-too-long', referenceUnknown: 'reference-unknown',
  notAsked: 'note-not-asked',
} as const;
export type NoteRefusal = (typeof NOTE_REFUSALS)[keyof typeof NOTE_REFUSALS];
/** The hierarchy item acts' own word (review 2394 A-7, departure D-8736): the operator's Hand on a persistent-drift item whose
 *  binding is an Upkeep plan's, or a programme's with no coordinator, goes to the project's Linear owner, and with none usable
 *  (none named, or gone) it is refused and the item stays open. */
export const HIERARCHY_ITEM_REFUSALS = { noLinearOwner: 'no-linear-owner' } as const;
export type HierarchyItemRefusal = (typeof HIERARCHY_ITEM_REFUSALS)[keyof typeof HIERARCHY_ITEM_REFUSALS];
/** The probe door's own words (Overlord W1a, the probes piece; spec Table 11.6, m5): no round of the caller's is open, a
 *  round already answered, and (waves 350 and 351, the start probe race) a start round that is about to open: the caller's
 *  generation is `probing` with no failed start round, or `probing` with a failed one and a full read of its card made after
 *  that round was answered, or `carded` with a full read of its current card made before its deadline, and the round for its
 *  step has not opened yet, so a client may wait for it. Box-facing, so the console has no sentence for them. */
export const PROBE_REFUSALS = { noneOpen: 'probe-none-open', closed: 'probe-closed', notYet: 'probe-not-yet-open' } as const;
export type ProbeRefusal = (typeof PROBE_REFUSALS)[keyof typeof PROBE_REFUSALS];
/** The timer doors' own words (Overlord W1a, the timers piece; spec §11.6, the `timer-*` words), each with its one status,
 *  declared once here and spread into `REFUSAL_STATUS` (`LEASE_DOOR_REFUSALS`' idiom). CHOSEN, not measured: 409 for the
 *  caller's cap and for a timer no longer pending, 429 for the hourly rate, 400 for a body the caller can fix, 503 for a
 *  stamp or binding the box could not read (a box fault never reads as "not yours"), 403 for a key or a timer that is not
 *  the caller's, 404 for an id no row has, to the operator only. Decided by `server/src/continuity/timers.ts`. */
export const TIMER_REFUSALS = {
  'timer-cap': 409, 'timer-rate': 429, 'timer-too-soon': 400, 'timer-too-late': 400, 'timer-too-long': 400,
  'timer-masked': 400, 'timer-unmeasured': 503, 'timer-key-unknown': 403, 'timer-not-yours': 403, 'timer-not-pending': 409,
  // The operator's cancel of an id that names no row (timers PR B, review 2052 F5): the session's own cancel never answers it.
  'timer-not-found': 404,
} as const;
export type TimerRefusal = keyof typeof TIMER_REFUSALS;
/** The renewal hand-offs' words (Overlord W1a, plan `w1a-renewal-handoffs.md` Tasks 1 and 2; spec §3.3.11 "Before the message
 *  record exists"), each with its one status, spread into `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). CHOSEN, not measured: 409
 *  for each, a state of the world. `renewing`: the console's prompt route, while the session is between conversations (its
 *  live generation's `state` is `clearing` or `carded`), and the console keeps the draft. `renew-not-long-lived`: the Renew now
 *  door, for a session with no live generation of a long-lived role. `renew-pending`: the same door, while a request of the
 *  session's waits for the generations lane. */
export const HANDOFF_REFUSALS = { renewing: 409, 'renew-not-long-lived': 409, 'renew-pending': 409 } as const;
export type HandoffRefusal = keyof typeof HANDOFF_REFUSALS;
/** The next-step tap's two words (W2 home requests A, plan `w2-home-requests.md` HQ5 and F16), each with its one status,
 *  spread into `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). A tap is the operator's own prompt to a coordinator (spec §3.8),
 *  through the console's prompt route, so this group is that route's and stays out of the designated session's groups and
 *  Table 11.6. CHOSEN, not measured: 409 for each, a state of the world. `no-owner`: the request has ended, or no programme
 *  owns it. `no-coordinator`: its programme has no coordinator to send to. Decided by
 *  `server/src/coord/nextStep.ts#tapTargetOf`. */
export const NEXT_STEP_TAP_REFUSALS = { 'no-owner': 409, 'no-coordinator': 409 } as const;
export type NextStepTapRefusal = keyof typeof NEXT_STEP_TAP_REFUSALS;
/** The Overlord's W1 and W2 refusal words (Overlord W1 and W2, the vocabulary pieces; spec §11.6 and Table 11.6), grouped
 *  by door, each with its one status, declared once here and spread into `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). A
 *  word is declared before its door: each W1 and W2 piece ships its door and reads its word from here, and no W2 door sends
 *  one until its piece lands. Each status is CHOSEN, not measured, by this file's family rule: 400 for a body the caller
 *  can fix (as `timer-too-soon`), 403 for a caller that is not allowed (as `not-owner`), 409 for a state of the world (as
 *  `note-not-asked`), 429 for a rate (as `timer-rate`), 501 for a build that lacks what the door needs (as `unsupported`
 *  and `auth-off`), 503 for a box fault (as `journal-unreadable`). Later waves' words join this group with their doors. */
export const OVERLORD_REFUSALS = {
  // Every Overlord door, and designate and rebind: ccd does not advertise a capability word the door needs. 501, the
  // `unsupported` case (ruled, review 2102 F6): the build lacks it, which no state of the world can change. In W1a the
  // client's word only (`ccrc-api timer`, which still answers it locally for `timers-v1`).
  'capability-missing': 501,
  // Every Overlord door: the caller is not the designated session (gates B). 403, a caller that is not allowed.
  'not-the-overlord': 403,
  // The operator's rung is `off`, at every door but card, probe and note (the ladder). 409, a state of the world.
  'overlord-off': 409,
  // Every write door: the effective rung does not allow this act kind (the ladder). 403, the caller is not allowed it.
  'rung-below': 403,
  // Designate: a session is bound, or pending (designation A). 409.
  'overlord-exists': 409,
  // Rebind: the old session does not measure dead or absent (designation B). 409.
  'overlord-body-alive': 409,
  // Rebind: an attempt is pending on the designation's one slot (designation B; the designation plan, question 9). 409.
  'overlord-attempt-pending': 409,
  // The start consent's Try again (auto-start PR 1): the consent is off. 409, a state of the world.
  'consent-off': 409,
  // The start consent's Try again (auto-start PR 1, D-9289): the consent is not confirmed, never or held by a foreign boot. 409.
  'consent-unconfirmed': 409,
  // Designate, rebind and the account set's Settings row: fewer than two accounts (designation A and C). 409.
  'overlord-single-account': 409,
  // Designate and rebind: a property of the sandbox check failed (sandbox B). 409.
  'overlord-sandbox-unmet': 409,
  // Designate and a rebind that starts a body: a lane the body needs (continuity, launch-profile, anchor-slot) is not live
  // (overlord-v1's guard, call 1887). 409, a state of the world the operator changes on Settings' Shadow lanes card.
  'overlord-lanes-unarmed': 409,
  // Recorded on the row, never answered: the journal refused the go-live record until the deadline (designation B;
  // the designation plan, question 10). 503, a box fault.
  'authority-unrecorded': 503,
  // Every door but card, probe and note: the session's profile digest is not the designation's (sandbox B). 409.
  'launch-profile-unmet': 409,
  // Every door but card, probe and note: boot coherence failed, the authority journal rolled back (authority journal A).
  // 503, a box fault.
  'authority-rolled-back': 503,
  // Every write door: the call carries an older term, or a wrong generation or act key (gates B). 409. The prompt route's chat
  // send and a forced rebind's pair (home C, slug forced-rebind-names-the-session-it-stops) answer it too, for a designation
  // that no longer binds the session at the term the console sent.
  'stale-designation': 409, 'stale-generation': 409,
  // Every door but card, probe and note: this generation has not read the current card (gates B). 409.
  'card-unread': 409,
  // Every write door: the hook reported no matching call before it (gates B, door process B). 409.
  'unwitnessed': 409,
  // The report door's picked-up report: the message id names no operator message on record (door process B1). 404, a row the
  // catalogue does not hold, as `decision-row-unknown`.
  'unknown-message': 404,
  // Peer mail, item raise, claims, the claimant's question door and coordinator intent (other-lane refusals). 403.
  'overlord-uses-its-doors': 403,
  // Run open: the designated session may never open a run (other-lane refusals). 403 (ruled, review 2102 F6), with
  // `not-the-overlord`, unlike its neighbour `not-coordinator` (409): it refuses an identity, not a role that can change.
  'overlord-not-a-coordinator': 403,
  // The history door: no connected agent, or more than one, serves the history store (board and history B). 503.
  'history-unreachable': 503,
  // Every Overlord read door: the read rate's ceiling is reached (the inbox piece; the W1 index's question 32). 429, a
  // rate, as `act-ceiling`.
  'read-ceiling': 429,
  // The W2 words (the W2 vocabulary plan, Table V1). Every Overlord write door: the act kind's ceiling for its window is
  // reached (the act catalogue piece). 429, a rate.
  'act-ceiling': 429,
  // `overlordMayAct` and grants: the caller's identity strength is under the act's or the grant's least (the act
  // catalogue piece). 403.
  'identity-too-weak': 403,
  // `overlordMayAct`: a member of the act's effective class is not covered (C25, C26; the act catalogue piece). 403.
  'operator-only': 403,
  // Every Overlord write door, after `overlordMayAct` allowed: the `OverlordPolicy` port refused the act, or its adapter threw
  // or answered no check (the act catalogue B, plan question 7). 403, the caller is not allowed it.
  'policy-refused': 403,
  // Grants, commands, learning and `overlordMayAct`: the server shares a user with fleet sessions (the act catalogue
  // piece). 409, a state of the world: how the box is installed.
  'server-not-isolated': 409,
  // The answer doors, `return-over-asked` and the Overlord's request moves: the row has already reached the operator, or
  // the operator took the request (`takenFrom` is set), or the Overlord would drop a `needs-you` request the operator has
  // not answered (the request record and doors pieces). 409.
  'operator-has-it': 409,
  // Open request, relay, kickoff and start, `acknowledge` and `messages`: a cited message is not on record, spent or
  // changed (the request record piece; the W1 inbox plan chose 409 too). 409.
  'said-not-operator': 409,
  // `POST /api/runs`: the run's programme is not the request's owner (the request ids piece). 403, as `not-owner`.
  'request-not-yours': 403,
  // The owner's `blocked` door: the dependency would close a cycle (the coordinator request doors piece). 409.
  'dependency-cycle': 409,
  // Relay, answer, kickoff and brief: the body quotes an `overlord-only` entry or hits the private-name list (the relay
  // piece). 403, one word with no detail, counted and throttled, so the status says nothing a fix could use.
  'egress-refused': 403,
  // The relay: the decision model flags the Overlord's part as prescribing a method (the relay piece). 400, a body the
  // caller can fix.
  'relay-carries-method': 400,
  // The relay: it would deepen a goal conflict the operator has not ruled on (the relay piece). 409.
  'goal-conflict-open': 409,
  // Every Overlord door that writes an act row, at the gate's step 7k: the call's operation key already names an act of this
  // session and generation, made by another door, on another target or with another body (act rows A, plan §5). 409.
  'op-key-reused': 409,
  // Every Overlord door that writes an act row: another act already holds this act's natural key and is not settled `refused`
  // (act rows A, the coordinator's ruling on review 2275, F8). 409.
  'act-key-taken': 409,
} as const;
export type OverlordRefusal = keyof typeof OVERLORD_REFUSALS;
/** The group's words, in its order. */
export const OVERLORD_REFUSAL_WORDS = Object.keys(OVERLORD_REFUSALS) as OverlordRefusal[];
/** The group's guard: the `includes` form, never `in`, so an inherited key such as `constructor` is never a word. */
export function isOverlordRefusal(v: unknown): v is OverlordRefusal {
  return typeof v === 'string' && (OVERLORD_REFUSAL_WORDS as readonly string[]).includes(v);
}

/** The Overlord's decision-model doors (Overlord W2, decision model B; plan question 13; spec Table 11.6), each with its one
 *  status, declared once here and spread into `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). CHOSEN by this file's family rule:
 *  404 for a row the catalogue does not hold, 400 for a body the operator can fix, 409 for a state of the world (no key, a
 *  private-state row on a hosted host, no admitted line, an incomplete or crossed canary, a new origin without its key, a row
 *  changed since it was read), 503 for a key stored whose host record was not written (as `stored-not-ticked` is). The
 *  journal's refusals reuse `authority-rolled-back` and `journal-unreadable`. Decided by `server/src/coord/decisionLines.ts`. */
export const DECISION_MODEL_REFUSALS = {
  'decision-row-unknown': 404, 'key-unset': 409, 'key-required': 409, 'private-state-host': 409, 'line-not-admitted': 409,
  'canary-unmet': 409, 'bad-ceiling': 400, 'bad-endpoint': 400, 'row-changed': 409, 'stored-not-applied': 503,
  'removed-not-held': 503,
} as const;
export type DecisionModelRefusal = keyof typeof DECISION_MODEL_REFUSALS;

/** The console's host fence (X5 plan Task A1.3, `server/src/artifacts/routes.ts#installConsoleHostFence`): a request on the
 *  console's listener that names an artifact host, refused before the auth gate. CHOSEN, not measured: 421, Misdirected Request. */
export const ARTIFACT_FENCE_REFUSALS = { misdirected: 421 } as const;
export type ArtifactFenceRefusal = keyof typeof ARTIFACT_FENCE_REFUSALS;

/** The artifact scope read's and mint's own refusals (X5 plan Task A2.3, spec section 3.2). CHOSEN, not measured, eight new words,
 *  each declared once here: 409 for the tier not being on or the pinned version having moved (the operator can reload), 503 for
 *  a listener that is down (a server condition), 400 for what the operator can retype (a page that is not HTML, an origin outside
 *  the grammar), 429 for the live limit, 413 for a page or draft above its ceiling. The gate's words and `unmeasured` are already
 *  in the table. */
export const ARTIFACT_MINT_REFUSALS = {
  'artifact-host-unset': 409, 'artifact-listener-down': 503, 'not-html': 400, 'too-many': 429, 'bad-origin': 400,
  'pin-moved': 409, 'page-too-large': 413, 'draft-too-large': 413,
} as const;
export type ArtifactMintRefusal = keyof typeof ARTIFACT_MINT_REFUSALS;
/** Comments on a document section's own words (spec `2026-11-30-docs-section-comments-design.md` §10), each with its one
 *  status, declared once here and spread into `REFUSAL_STATUS` (`ARTIFACT_MINT_REFUSALS`' idiom). CHOSEN, not measured. Each
 *  word joins in the wave whose door first sends it; none is in `GENERIC_REFUSALS`, and `no-owner` is not reused. SC1, the
 *  destination read: 400 for a path that is not Markdown, 409 for a document no programme or two programmes own, 503 for an
 *  owner or a coordinator this server could not measure. The words it shares with older tables (`programme-ended`,
 *  `programme-unknown`, `programme-provisional`, `no-coordinator`, `auth-off`, `bad-request`) keep those tables' statuses.
 *  SC2, the send: 409 for a section that is not at the stated lines, a draft whose bytes are not its head's, a version that
 *  moved and an owner or coordinator that changed since the preview; 503 for a version the server could not read; 400 for a
 *  text that is too long or empty after the text rule. `key-conflict`, `too-large`, `too-many` and `unavailable` keep
 *  their tables' statuses. */
export const DOC_COMMENT_REFUSALS = {
  'not-markdown': 400, 'document-unowned': 409, 'owner-ambiguous': 409, 'owner-unmeasured': 503, 'coordinator-unmeasured': 503,
  'section-not-found': 409, 'draft-uncommitted': 409, 'version-moved': 409, 'owner-changed': 409, 'version-unreadable': 503,
  'too-long': 400, 'empty': 400,
  // SC3 (spec §7, §10): the coordinator's doors answer one word for a comment that is missing, of another programme, or of one
  // the caller no longer leads; an answer after another one, and a Notify of a comment already Read, are states.
  'comment-not-yours': 404, 'already-answered': 409, 'not-queued': 409,
  // Programme documents (spec 2026-12-03 section 3.3): a section whose `takesComments` is false (programme ledgers and task
  // notes) takes no comment, at the destination read and at the send alike.
  'section-no-comments': 400,
} as const;
export type DocCommentRefusal = keyof typeof DOC_COMMENT_REFUSALS;
/** The page's own word for a place whose memory is not kept (design §5.1), its text written once, here: a folder twin's read or
 *  revision of a label the folder list no longer holds is refused with it at 409 below, and `shared/pageMemory.ts`'
 *  per-key `PAGE_MEMORY_WHY` takes it from here (the coordinator's ruling of 2026-12-05, condition a). */
export const PAGE_MEMORY_NOT_HELD = 'no-memory-here' as const;
/** Docs interactive pages' page memory, the three words its doors add (design 2026-12-04-docs-interactive-pages-design.md §6.2,
 *  §6.3; plan M1.4), each with its one status, declared once here and spread into `REFUSAL_STATUS` (`DOC_COMMENT_REFUSALS`'
 *  idiom). CHOSEN, not measured: 400 for a malformed batch, which the console would send the same way again; 503 for an
 *  outside folder's list the server could not read, which can change; 409 for a folder twin's read or revision of a label the
 *  folder list no longer holds (design §5.1: "answered `no-memory-here`", the page's own word; a write answers it per key
 *  instead). Every other refusal a memory door answers reuses an older table's word with that table's status. */
export const PAGE_MEMORY_REFUSALS = { 'bad-batch': 400, 'folder-unmeasured': 503, [PAGE_MEMORY_NOT_HELD]: 409 } as const;
export type PageMemoryRefusal = keyof typeof PAGE_MEMORY_REFUSALS;
/** The one attached-issues capture's own words (linear-hierarchy wave 8, `POST /api/linking/attached-capture`), each with its one
 *  status, spread into `REFUSAL_STATUS` (`DOC_COMMENT_REFUSALS`' idiom); the door's whole vocabulary is
 *  `linking.ts#ATTACHED_CAPTURE_REFUSALS`. CHOSEN, not measured: 409 both, a request the server's state refuses now: no merged
 *  pull request URL the sweep has read (it may read one later), and a capture already taken (it stays taken). */
export const ATTACHED_CAPTURE_OWN_REFUSALS = { 'no-urls': 409, 'capture-taken': 409 } as const;
export type AttachedCaptureOwnRefusal = keyof typeof ATTACHED_CAPTURE_OWN_REFUSALS;
/** The box frames read's own words (Desktop polish wave 187, `GET /api/testbox/frames`), each with its one status, spread into
 *  `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). CHOSEN, not measured: 400 for a build or a frame id the caller can fix, 404 for a
 *  frame with no stored text (set aside past the newest four builds, or never stored), 503 for a frames store the box could
 *  not read. */
export const FRAMES_READ_REFUSALS = { 'bad-build': 400, 'bad-frame': 400, 'no-text': 404, 'unreadable': 503 } as const;
export type FramesReadRefusal = keyof typeof FRAMES_READ_REFUSALS;

/** The class an item raise and an ask release state (collaboration spec 2026-12-01 §4.5): a missing class while the
 *  `ask-class` Shadow lanes row is live, a class outside the list, a not-an-ask code (with its own text in the detail), and
 *  O8 or O7 without its proof. Decided by `server/src/coord/askClass.ts`. CHOSEN, not measured: 400 for each, a body the
 *  coordinator can fix, as `bad-request`. Item raises (delegated rulings spec 2026-12-02 §2.3, D-9355 to D-9357) add two,
 *  each 400 for the same reason: `bad-effect` (not a catalogue effect, a carrier, or a server act) and `effect-mismatch` (a
 *  stated `none` without `pick-option`, or `pick-option` without a stated `none` on a `decide` item). */
export const ASK_CLASS_REFUSALS = {
  'class-required': 400, 'bad-class': 400, 'not-an-ask': 400, 'needs-reservation': 400, 'needs-reason': 400,
  'bad-effect': 400, 'effect-mismatch': 400,
} as const;
export type AskClassRefusal = keyof typeof ASK_CLASS_REFUSALS;

/** The Flows doors' own word (Flows wave 2, D-9211): `DELETE /api/flows/:id` on a flow a programme pins, refused with
 *  "pinned by N programmes" and nothing deleted. CHOSEN, not measured: 409, a state that exists and is not this caller's to
 *  change. Its own word, not `conflict`, which the same doors answer for a document that breaks the flow rules. */
export const FLOW_DOOR_REFUSALS = { 'flow-pinned': 409 } as const;
export type FlowDoorRefusal = keyof typeof FLOW_DOOR_REFUSALS;

/** The name pool's own words (delegated rulings PR 13; design 2026-12-02 section 6.1), each with its one status, spread into
 *  `REFUSAL_STATUS` (`TIMER_REFUSALS`' idiom). They are the pool's, not the gate's, so they stay out of spec Table 11.6
 *  (slug name-pool-words-outside-table-11-6). CHOSEN, not measured: 409 for an ask that is not open (none, answered, expired or
 *  of the other character) and for a used mark naming a pool row the face door does not hold, each a state of the world; 429
 *  for the second batch of a character within the hour, a rate. A batch longer than an ask allows reuses `too-many` (429). */
export const NAME_POOL_REFUSALS = { 'not-asked': 409, 'pool-ceiling': 429, 'unknown-pool-name': 409 } as const;
export type NamePoolRefusal = keyof typeof NAME_POOL_REFUSALS;

/** The work state door's own words (collaboration section 3, plan 2026-12-05 Task 1, D-9407), each with its one status, spread
 *  into `REFUSAL_STATUS` (`NAME_POOL_REFUSALS`' idiom). CHOSEN, not measured: 400, each a malformed write: a phase moved
 *  without its reason, and a phase that is not one of `WORK_STATE_PHASES`. The door's other refusals reuse `too-large`,
 *  `not-owner`, `run-closed`, `bad-request`, `unmeasured` and `unavailable`. */
export const WORK_STATE_REFUSALS = { 'phase-needs-reason': 400, 'bad-phase': 400 } as const;
export type WorkStateRefusal = keyof typeof WORK_STATE_REFUSALS;

/** The approval routes' own words (plan Task 16, D-5298): typed from the start, as D-5381 set out to make them. */
export type RouteRefusal = ClaimRefusal | MailRouteRefusal | UpdateRouteError | CollectLaneRouteRefusal | SwapRefusal | GenericRefusal
  | ApprovalRefusal | DigestRefusal | StepUpRefusal | AccountGateRefusal | WsCreateRefusal | WsTitleRefusal | ProjectAddRefusal
  | ArchiveRefusal
  // The coordinator's route door (D-6735, ARCH-20): `decideRoute` answers a `RunRouteRefuseCode`, sent through `refuseRoute`.
  | RunRouteRefuseCode
  // The question door family (W3 Q3f, D-7030): its one word of its own, `kind-mismatch`.
  | QuestionDoorRefusal
  // The dead-dispatch switch door (D-7319): its one word of its own, `state-unreadable`.
  | DispatchAbandonRefusal
  // The renewal hand-offs (Overlord W1a): the prompt route's `renewing` and the Renew now door's two words.
  | HandoffRefusal
  // The next-step tap (W2 home requests A): its two words, `no-owner` and `no-coordinator`.
  | NextStepTapRefusal
  // The run-close switch door (D-8077, Task 26): its two words of its own, a lane held by a pause and a registry that would not list.
  | RunCloseRefusal
  // The programme ledgers' coordinator routes (plan PL3): an item move's four words, declared once in `ledgers.ts`.
  | ItemMoveRefusal | LedgerRouteRefusal
  // The coordinator's review-rounds door (D-8125): its two words of its own.
  | ReviewRoundsRefusal
  // The end-request route (D-8076): its three words of its own.
  | EndRequestRefusal
  // The programme lifecycle's doors (W2): their words, each with its status in `PROGRAMME_DOOR_REFUSALS`.
  | ProgrammeDoorRefusal
  // The card door (Overlord W1a): its one word of its own.
  | CardRefusal
  // The replay quiz's record door: its one word of its own.
  | QuizRecordRefusal
  // The loads door (Overlord W1 sandbox): its one word of its own.
  | StartLoadsRefusal
  // The note door (Overlord W1a): its five words of its own.
  | NoteRefusal
  // The probe door (Overlord W1a, the probes piece): its two words of its own.
  | ProbeRefusal
  // The hierarchy item acts' word (D-8736): `no-linear-owner`.
  | HierarchyItemRefusal
  // The timer doors (Overlord W1a, the timers piece): their ten words, each with its status in `TIMER_REFUSALS`.
  | TimerRefusal
  // The Overlord's W1 and W2 words (the vocabulary pieces), each with its status in `OVERLORD_REFUSALS`.
  | OverlordRefusal
  // The decision-model doors (Overlord W2, decision model B): their ten words, each with its status in `DECISION_MODEL_REFUSALS`.
  | DecisionModelRefusal
  // The lane routes, Check and the kill switch (accounts plan Task A14, D-7732): their four words of their own.
  | AccountRouteRefusal
  // The test box connect routes (D-8166): their one word of their own.
  | TestboxAdminRouteRefusal
  // The box frames read (Desktop polish wave 187): its four words, each with its status in `FRAMES_READ_REFUSALS`.
  | FramesReadRefusal
  // The class on an item raise and an ask release (collaboration spec §4.5), and the effect of a raise: seven words, with their status in `ASK_CLASS_REFUSALS`.
  | AskClassRefusal
  // The Flows doors (Flows wave 2, D-9211): their one word of their own, with its status in `FLOW_DOOR_REFUSALS`.
  | FlowDoorRefusal
  // The name pool's doors and the face door's used mark (delegated rulings PR 13): their three words, each with its status in
  // `NAME_POOL_REFUSALS`.
  | NamePoolRefusal
  // The work state door (collaboration section 3): its two words, each with its status in `WORK_STATE_REFUSALS`.
  | WorkStateRefusal
  // The Linear proxy's routes (#1444, spec §6.8): their fourteen words of their own.
  | LinearProxyRefusal
  // The write routes (accounts plan Task A17, D-7739): their words of their own.
  | AccountWriteRefusal
  // The sign-in routes (accounts plan Task A21, D-7793): their nine words of their own.
  | AccountAuthRefusal
  // The landing line's guarded entrances (wave 5f): the infrastructure words and the mutation words, one closed family.
  | LandingInfrastructureCode | LandingMutationCode
  // The lease doors (delegation broker wave 5 PR8): their words and statuses are declared once, `api.ts#LEASE_DOOR_REFUSALS`.
  | LeaseDoorRefusal
  // The adoption switch's door (delegation broker wave 5 PR8b, D-8113): declared once, `delegation-adopt.ts#DELEGATION_ADOPT_REFUSALS`.
  | DelegationAdoptRefusal
  // The one-time pass's door (session helpers S2, D-8874): its one word, declared once, `delegationBackfill.ts#DELEGATION_BACKFILL_REFUSALS`.
  | DelegationBackfillRefusal
  // The console's host fence (X5 A1.3): its one word, declared once, `ARTIFACT_FENCE_REFUSALS` above.
  | ArtifactFenceRefusal
  // The artifact scope read's and mint's words (X5 A2.3): declared once, `ARTIFACT_MINT_REFUSALS` above.
  | ArtifactMintRefusal
  // Comments on a document section (spec 2026-11-30 §10): declared once, `DOC_COMMENT_REFUSALS` above.
  | DocCommentRefusal
  // Docs interactive pages' page memory (design 2026-12-04 §6.2, §6.3): declared once, `PAGE_MEMORY_REFUSALS` above.
  | PageMemoryRefusal
  // The linking standard's words (D-8147): declared once, `linking.ts#LINKING_REFUSALS`, each with its status below.
  | LinkingRefusal
  // The one attached-issues capture's own two words (linear-hierarchy wave 8): declared once, `ATTACHED_CAPTURE_OWN_REFUSALS` above.
  | AttachedCaptureOwnRefusal
  // The plan verbs' and the hierarchy routes' words (Linear hierarchy design, D-8181): declared once, `plan.ts#PLAN_REFUSALS`.
  | PlanRefusal
  // The Shadow lanes card's own words, `lane-arm.ts#LANE_ARM_REFUSALS`: Live refused while a row's gate stands (review 2003
  // F3), Live on a W1a row before the replay quiz's baseline is recorded (Overlord W1a, W0-28), and Live on a floored row
  // whose shadow record is short of its floor (Kit wave 15, `LANE_ARM_RECORD_MIN`).
  | Extract<LaneArmRefusal, 'lane-gated' | 'baseline-missing' | 'shadow-record-short'>
  // The kit doors' words (Kit W1 A8): declared once, `KIT_DOOR_REFUSALS` below, each with its status.
  | KitDoorRefusal
  // The credential gateway's words (Kit W4): declared once, `KIT_GATEWAY_REFUSALS` below, each with its status.
  | KitGatewayRefusal
  // The console's OAuth sign-in words (Kit W5): declared once, `KIT_OAUTH_REFUSALS` below, each with its status.
  | KitOauthRefusal;

/** The kit doors' (`server/src/kit/routes.ts`, Kit W1 A8) own words, each with its one status, declared once here and spread
 *  into `REFUSAL_STATUS` (`DECISION_MODEL_REFUSALS`' idiom). CHOSEN, not measured, new words. 400 for a body or a path the
 *  operator can fix (`bad-project` and `bad-request` are the table's own, reused); 404 for a source the store does not hold;
 *  409 for a state of the world (the store was seeded, the census moved since it was read, no home read); 503 for a read this
 *  server could not make, each its own word because each has its own remedy. A failed store write answers the table's
 *  `write-failed`. */
export const KIT_DOOR_REFUSALS = {
  'bad-scope': 400, 'bad-role': 400, 'unknown-package': 400, 'overlord-hook': 400,
  'unknown-source': 404,
  'census-changed': 409, 'already-seeded': 409, 'seed-first': 409, 'role-layers-exist': 409, 'no-homes-read': 409,
  // `GET /api/kit/route` (Kit W3 PR B): the store's state refuses the hand run's kit; the decider's own word rides `refusal`.
  'kit-refused': 409,
  'store-unavailable': 503, 'store-unreadable': 503, 'census-unreadable': 503, 'ccd-too-old': 503, 'fleet-unmeasured': 503,
} as const;
export type KitDoorRefusal = keyof typeof KIT_DOOR_REFUSALS;

/** The credential gateway's (Kit W4, spec 2026-11-27 §5) own words, each with its one status, declared once here and spread into
 *  `REFUSAL_STATUS` (`KIT_DOOR_REFUSALS`' idiom); `shared/gateway.ts#GatewayWord` is this union. CHOSEN, not measured, new words.
 *  404 for a service or a tool the gateway does not offer; 401 for a call that presents no launch credential; 403 for a credential
 *  no record stands for or that is not the record's, for a kit that does not name the service, and for a write tool asked by a hand
 *  launch (`ccrc run`), which may only read (the Linear programme's ruling); 503 for a record or a pin this
 *  server could not read, each its own word because each has its own remedy (never a pass, never a "no"); 429 for the gateway's
 *  own budget, with its wait; 409 for a call the Shadow lanes row only records. */
export const KIT_GATEWAY_REFUSALS = {
  'unknown-service': 404, 'unknown-tool': 404,
  'launch-credential-missing': 401,
  'launch-credential-absent': 403, 'launch-credential-mismatch': 403, 'kit-lacks-service': 403, 'hand-write-refused': 403,
  'launch-credential-unmeasured': 503, 'kit-unmeasured': 503,
  'gateway-budget': 429,
  'gateway-shadow': 409,
  // A passthrough service (Kit W5): 409 for the sign-in's state (signed out, expired: the operator signs in again), 503 for what
  // this server could not measure, 502 for the remote service's own failure, each its own word because each has its own remedy.
  'service-signed-out': 409, 'service-sign-in-expired': 409, 'service-unmeasured': 503,
  'service-unreachable': 502, 'service-refused': 502, 'service-answer-too-large': 502, 'service-tools-unmeasured': 503,
} as const;
export type KitGatewayRefusal = keyof typeof KIT_GATEWAY_REFUSALS;

/** The console's OAuth sign-in doors' own words (Kit W5), each with its one status, declared once here and spread into
 *  `REFUSAL_STATUS` (`KIT_GATEWAY_REFUSALS`' idiom). CHOSEN, not measured, new words. 409 for a state of the world (no origin
 *  set, the service offers no registration, the operator denied, a sign-in already running); 502 for a remote answer that was
 *  refused; 400 for a callback state the server cannot use, and 403 for one that is another session's; 404 for a service the
 *  kit does not know. */
export const KIT_OAUTH_REFUSALS = {
  'origin-unset': 409,
  'oauth-metadata-refused': 502, 'oauth-registration-unoffered': 409, 'oauth-registration-refused': 502,
  'oauth-state-unknown': 400, 'oauth-state-expired': 400, 'oauth-state-used': 400, 'oauth-state-foreign': 403,
  'oauth-denied': 409, 'oauth-exchange-refused': 502, 'oauth-busy': 409,
  'kit-service-unknown': 404,
} as const;
export type KitOauthRefusal = keyof typeof KIT_OAUTH_REFUSALS;

/** The landing family's statuses, declared once (wave 5f, shared contract §5): every infrastructure word is 503, a
 *  missing thing 404, a refused graph or identity 409, an unreadable dependency 503. Spread into `REFUSAL_STATUS` and
 *  `ADVANCE_REJECT_STATUS`; chosen, not measured: new words. */
export const LANDING_REFUSAL_STATUS: Readonly<Record<LandingInfrastructureCode | LandingMutationCode, number>> = {
  'landing-journal-unavailable': 503, 'landing-journal-unreadable': 503, 'landing-journal-invalid': 503, 'landing-journal-missing': 503,
  'landing-journal-cursor': 503, 'landing-journal-changed': 503, 'landing-journal-durability': 503, 'landing-journal-append': 503,
  'landing-db-unavailable': 503, 'landing-db-apply': 503, 'landing-db-commit': 503, 'landing-fenced': 503,
  'landing-projection-unreadable': 503,
  'landing-entry-exists': 409, 'landing-entry-missing': 404, 'landing-after-missing': 409, 'landing-after-cross-project': 409,
  'landing-cycle': 409, 'landing-dependencies-unreadable': 503, 'landing-recovery-unresolved': 409, 'landing-identity-conflict': 409,
  'landing-id-overflow': 409, 'landing-sequence-overflow': 409,
  // The operator's doors (landing order wave 5j-b, D-9049): CHOSEN, not measured, new words. 409 for a state that exists (a
  // terminal entry, a pin time that moved), 404 for a project the line has never seen, 500 for a record the server built and
  // its own journal parser refuses.
  'landing-entry-terminal': 409, 'landing-entry-moved': 409, 'landing-project-unknown': 404, 'landing-record-unparseable': 500,
};

/** Each route refusal word's one status (D-5381). Measured from the sends on
 *  landing day, never chosen: changing one is a behaviour change. */
export const REFUSAL_STATUS: Readonly<Record<RouteRefusal, number>> = {
  // The lease doors (delegation broker wave 5 PR8): spread FIRST, so a word the table below already holds keeps the table's status;
  // `lease-routes.test.ts` holds every lease door word's status equal to this table's. CHOSEN, not measured, for the new words.
  ...LEASE_DOOR_REFUSALS,
  // The adoption switch's door (D-8113): three new words, CHOSEN, each with its status in `DELEGATION_ADOPT_REFUSALS`.
  ...DELEGATION_ADOPT_REFUSALS,
  // The one-time pass's door (D-8874): one new word, CHOSEN, with its status in `DELEGATION_BACKFILL_REFUSALS`.
  ...DELEGATION_BACKFILL_REFUSALS,
  // The console's host fence (X5 A1.3): one new word, CHOSEN, with its status in `ARTIFACT_FENCE_REFUSALS`.
  ...ARTIFACT_FENCE_REFUSALS,
  // The artifact scope read and mint (X5 A2.3): eight new words, CHOSEN, with their statuses in `ARTIFACT_MINT_REFUSALS`.
  ...ARTIFACT_MINT_REFUSALS,
  // Comments on a document section (spec 2026-11-30 §10): CHOSEN, each status declared once in `DOC_COMMENT_REFUSALS`.
  ...DOC_COMMENT_REFUSALS,
  // The one attached-issues capture (linear-hierarchy wave 8): CHOSEN, each status declared once in `ATTACHED_CAPTURE_OWN_REFUSALS`.
  ...ATTACHED_CAPTURE_OWN_REFUSALS,
  // Docs interactive pages' page memory (design 2026-12-04 §6.2, §6.3): CHOSEN, each status declared once in `PAGE_MEMORY_REFUSALS`.
  ...PAGE_MEMORY_REFUSALS,
  // The programme lifecycle's doors (W2): CHOSEN, each status declared once in `PROGRAMME_DOOR_REFUSALS`.
  ...PROGRAMME_DOOR_REFUSALS,
  // The linking standard (D-8147): CHOSEN, not measured, new words. 400 for what the operator can retype (a team key or an
  // override the grammar refuses), 404 for a project the box does not know, 409 for a request the project's state refuses
  // now (the repository is public, nothing is measured yet, the template is there, no key is set, a tracker id or a
  // ticket slug would reach a public repository).
  'bad-team-key': 400, 'bad-override': 400, 'no-project': 404,
  'repo-public': 409, 'repo-unmeasured': 409, 'template-exists': 409, 'no-team-key': 409, 'tracker-id-public': 409,
  'ticket-slug-public': 409, 'override-private-public': 409,
  // D-8808: a suggestion for a project that already has a team: nothing to suggest.
  'team-set': 409,
  // D-8808 (review 2971 F7): a suggestion from a session that claims no open run, so is no programme's coordinator. 403: who
  // the caller is, as `not-your-programme`; it is a role, so it can change (the session opens or takes a run).
  'not-a-coordinator': 403,
  // 502: the template pull request's ccd act failed (a fetch, a push or a create), with ccd's stderr beside the word.
  'template-failed': 502,
  // 400
  'bad-request': 400, 'bad-tag': 400, 'bad-kind': 400, 'bad-account-id': 400, 'bad-attachment': 400,
  'bad-path': 400, 'bad-pool-name': 400, 'bad-session-id': 400, 'urgent-wrong-run': 400,
  // 401, 403
  'unauthenticated': 401,
  'wrong-node': 403, 'unknown-sender': 403, 'stale-uuid': 403, 'foreign-origin': 403, 'not-owner': 403,
  'not-parent': 403, 'sign-in-unarmed': 403, 'urgent-not-allowed': 403,
  // 404, 410
  'no-claim': 404, 'unknown-recipient': 404, 'unknown-run': 404, 'unknown-scope': 404, 'unknown-node': 404,
  'gone': 404, 'no-such-passkey': 404, 'not-found': 404, 'unknown-ask': 404, 'unknown-claim': 404,
  'unknown-session': 404,
  'code-expired': 410, 'code-used': 410,
  // 409
  'duplicate': 409, 'key-conflict': 409, 'superseded': 409, 'busy': 409, 'auto-needs-rollback-gate': 409, 'no-channel': 409,
  'unknown-tag': 409, 'not-newer': 409, 'refused-by-node': 409, 'stamp-unread': 409, 'floor-unread': 409,
  'no-detach-cap': 409, 'no-rollback-cap': 409, 'agent-predates-update-op': 409, 'halted': 409,
  'no-bundle': 409, 'no-previous': 409, 'no-desired': 409, 'urgent-outstanding': 409,
  'ask-mismatch': 409, 'bad-session': 409, 'bad-transition': 409, 'ceiling': 409, 'child-unmeasurable': 409,
  'claim-conflict': 409, 'claim-terminal': 409, 'claimant-changed': 409, 'no-record': 409, 'no-session': 409,
  'not-held': 409, 'not-waiting': 409, 'not-remote': 409, 'not-seeded': 409, 'pool-mismatch': 409, 'run-closed': 409,
  'sweep-stopped': 409, 'floor': 409, 'no-effort-rungs': 409, 'unrouteable-record': 409, 'marker-still-controls': 409, 'conflict': 409,
  'incarnation-changed': 409, 'fable-operator-only': 409, 'lane-gated': 409, 'baseline-missing': 409, 'shadow-record-short': 409,
  [SWAP_REFUSALS.sessionBusy]: 409, [SWAP_REFUSALS.statusUnknown]: 409, [SWAP_REFUSALS.hibernated]: 409,
  // 413, 415, 429
  'oversize': 413, 'too-large': 413,
  'unsupported-type': 415,
  'rate-limited': 429, 'peer-quota': 429,
  // 500, 501, 502, 503
  'internal': 500,
  'not-configured': 501, 'unsupported': 501,
  'registry-unmeasurable': 502, 'clip-unmeasurable': 502, 'fleetFailed': 502, 'hetzner-error': 502,
  'unmeasured': 502,
  'unavailable': 503, 'journal-unreadable': 503, 'journal-unwritable': 503, 'ask-unreadable': 503,
  'pool-unreadable': 503, 'registry-unreadable': 503, 'run-unreadable': 503, 'runs-unreadable': 503,
  'state-unmeasurable': 503, 'write-failed': 503, 'application-failed': 503, 'not-ready': 503, 'urgent-unmeasured': 503,
  // The approval routes (plan Task 16, D-5298): CHOSEN, not measured — new words. 404 for a row the caller cannot
  // name (another nonce reads as no row), 503 for a row that could not be read back, 409 for every other refusal,
  // the conflict status spec §6.3 names them with.
  'unknown-approval': 404, 'approval-unreadable': 503,
  'not-a-child': 409, 'approvals-disabled': 409, 'single-box': 409, 'deny-not-engaged': 409, 'digest-mismatch': 409,
  'version-unverified': 409, 'approval-released': 409, 'parent-changed': 409, 'guard-forbidden': 409,
  'guard-escalate': 409, 'declined': 409, 'hook-gone': 409, 'already-ruled': 409,
  // Approvals PR 0: an allow of a row whose child runs under older deny rules than the box's. CHOSEN: the conflict
  // status of the approval routes' other refusals.
  'deny-not-current': 409,
  // Approvals PR 3: a second principal's ruling on a park that holds an unspent one, and an allow on a key whose park
  // records the coordinator's deny. CHOSEN: the conflict status of the approval routes' other refusals.
  'park-ruled': 409, 'coordinator-denied': 409,
  // The digest routes (plan Task 17, D-5300): CHOSEN, not measured — new words, the approval routes' statuses.
  'not-coordinator': 409, 'digest-unreadable': 503, 'unknown-call': 404,
  // The Overlord's act doors (Overlord W2 act reads A and the overturn): CHOSEN, not measured — an act no row holds is a 404, one
  // that cannot be overturned a 409, the digest routes' statuses for the same two facts.
  'unknown-act': 404, 'not-overturnable': 409,
  // The step-up routes (D-5512, plan Task A5): CHOSEN, not measured — new words. 403 for a session that is signed
  // in and not fresh (never 401, which raises the login screen over a live session), 429 for a spent budget, 409
  // for the passphrase arm on a box with a passkey, and 501 for a dark gate, the status the other auth routes
  // answer dark (`not-configured`), which keeps them in the gate sweep's `FLAG_AWARE` set (D-5618).
  'step-up-required': 403, 'step-up-locked': 429, 'passkey-enrolled': 409, 'auth-off': 501,
  // The account gate (D-5511, D-5620, plan Task A7): CHOSEN, not measured — one new word. 403, the status `foreign-origin`
  // answers, and never 401: the credential is fine, the box's own origin is not, and a 401 with a verdict would raise
  // the PWA's login screen, which no passphrase could clear. Its other four words are defined above.
  'insecure-origin': 403,
  // The lane routes (accounts plan Task A14, D-7732): CHOSEN, not measured — new words. 409 for a lane the box's state
  // refuses to act on now (the lock held, the last placeable lane, a verb's own refusal: the request was well formed),
  // and 502 for an outcome the server could not learn, the status `fleetFailed` answers for a fleet that did not
  // answer, because the box may have acted and the cure is the re-read, never the caller's retry.
  'lane-busy': 409, 'last-enabled-home': 409, 'lane-act-refused': 409, 'testbox-admin-refused': 409, 'parity-required': 409, 'outcome-unknown': 502, 'check-unrecorded': 502,
  // The write routes (accounts plan Task A17, D-7739): CHOSEN, not measured — new words, on the lane routes' rule. 400
  // for what the operator can retype (a secret's bytes, the typed confirm, the stated account), 409 for a lane the box's
  // state refuses to act on now, and 503 for a provider that did not answer the probe (`unreachable`'s status: a retry
  // may help, and nothing was saved).
  'key-charset': 400, 'confirm-mismatch': 400, 'bad-stated': 400, 'org-looks-like-an-id': 400,
  'not-discardable': 409, 'lane-exists': 409, 'config-dir-exists': 409, 'live-sessions': 409, 'sleeping-sessions': 409,
  'upstream': 409, 'last-home-able': 409, 'auth-in-progress': 409, 'not-a-token-lane': 409, 'duplicate-id': 409,
  'token-unverified': 503,
  // The sign-in routes (accounts plan Task A21, D-7793): CHOSEN, not measured — new words, on the write routes' rule. 400
  // for a code the operator can paste again, 403 for a session that did not start the attempt (never 401: it is signed
  // in), 409 for an attempt or a lane whose state refuses the act now, and 501 for a node that cannot run a sign-in at
  // all, the status `unsupported` answers.
  'bad-code': 400, 'not-your-attempt': 403,
  'code-already-sent': 409, 'no-auth-attempt': 409, 'auth-url-untrusted': 409, 'method-unmeasured': 409, 'node-changed': 409,
  'not-a-sign-in-lane': 409,
  'auth-unsupported-here': 501,
  // The Linear routes (named workspaces S4, S4b): CHOSEN, not measured — new words. 400 for what the caller sent
  // (a ref with no text or over its cap, a key the shape rule refuses, a key Linear rejected or forbade: all things the
  // operator can fix and none a fault of the box), 409 for a check with no usable stored key, and 503 for Linear
  // not answering, one word per arm (`timeout` and `malformed` are not folded into `unreachable`: a retry helps
  // the first and not the second).
  'bad-ref': 400, 'ref-too-long': 400, 'bad-key': 400, 'key-rejected': 400, 'key-forbidden': 400,
  'not-connected': 409,
  'unreachable': 503, 'timeout': 503, 'malformed': 503,
  // The Linear routes with no rate service (#1444, D-7684): CHOSEN — 503, the box's composition is missing a service
  // it needs, which is the box's fault and not the caller's, the status `unavailable` answers.
  'linear-unavailable': 503,
  // The Settings add (#1444, spec §10.1): the status the spec gives it — 409, the request was well-formed and the box's
  // state (a slot already holding the workspace) refused it, until the operator confirms the replace.
  'workspace-exists': 409,
  // The named workspace create (named workspaces S5): CHOSEN — 400 for a name, project or wrapper the operator can
  // retype, 409 for a slug already in use and an account ccd will not place this workspace on (the request was
  // well-formed; the box's state refused it). A missing ccd cap answers the existing `unsupported` (501).
  'bad-project': 400, 'name-too-long': 400, 'bad-name': 400, 'bad-wrapper': 400, 'bad-slug': 400,
  // `id-too-long`: the project plus the slug would pass ccd's id cap (`WS_ID_MAX`), which ccd refuses with nothing made.
  'id-too-long': 400,
  'slug-taken': 409, 'account-refused': 409,
  // The project add (add-project spec 2026-11-04 §4): CHOSEN, not measured. 400 for a repo the operator can retype (not a
  // GitHub repository in one of the accepted shapes), 409 for a name a directory under the projects root already holds
  // (the request was well-formed; the box's state refused it).
  'bad-source': 400, 'project-exists': 409,
  // The workspace rename (named workspaces S9): CHOSEN — `not-a-workspace` is 409, the request was well-formed and the
  // row's own state (a main checkout) refuses it; `bad-title` is 400, the one thing the operator can retype, though only
  // an older or newer ccd's sanitiser reaches it; `title-not-saved` is 502, the box could not write its registry fields,
  // which is the box's fault and not the operator's, and the one answer here whose cure is to try again.
  'not-a-workspace': 409, 'bad-title': 400, 'title-not-saved': 502,
  // The archive door (ARCH-36, #559): every one answered 409 from its own sends (`decideArchive`, `refusedAtStop`,
  // `archiveOutcome`) before the door answered through `refuseRoute`. `session-busy` and `status-unknown` are the swap
  // route's rows above (the same two words, D-5242), declared once.
  [ARCHIVE_REFUSALS.runOpen]: 409, [ARCHIVE_REFUSALS.coordinatorHasOpenRuns]: 409,
  [ARCHIVE_REFUSALS.programmePartlyEnded]: 409, [ARCHIVE_REFUSALS.worktreeGone]: 409,
  [ARCHIVE_REFUSALS.manifestUnbuildable]: 409,
  // D-8199: CHOSEN, not measured — a new word. 409, the request was well-formed and the heir's or the store's state
  // refused the move (the heir not live, not known, a worker elsewhere); nothing was stopped or archived.
  [ARCHIVE_REFUSALS.claimsNotMoved]: 409,
  // The question door family (W3 Q3f, D-7030): CHOSEN, not measured — a new word. 400: an id of the other principal's
  // kind, or a body kind that disagrees with the id's, is the caller's to fix, like a malformed body.
  'kind-mismatch': 400,
  // The dead-dispatch switch door (D-7319): CHOSEN, not measured — a new word. 503, the status the other `-unreadable`
  // words answer: the switch's one row could not be read, which is the box's fault and not the operator's.
  'state-unreadable': 503,
  // The run-close switch door (D-8077, Task 26): CHOSEN, not measured — new words. 409 for a pause the operator can lift, 503 for a registry
  // the box could not list, the status the other unreadable words answer.
  'coordination-paused': 409, 'registry-unread': 503,
  // The programme ledgers' coordinator routes (plan PL3): CHOSEN, not measured — new words. 403 for a coordinator acting
  // outside its programme (the family of `not-owner` and `not-parent`), 400 for what the caller sent (the spec path and
  // the In short copy), and an item move's four words from `shared/ledgers.ts`: 404 for an item that is not there, 409 for
  // an item that is not in a state the move starts from, for the wrong actor and for a programme still running.
  [LEDGER_ROUTE_REFUSALS.notYourProgramme]: 403, [LEDGER_ROUTE_REFUSALS.badSpecPath]: 400, [LEDGER_ROUTE_REFUSALS.badInShort]: 400,
  'unknown-item': 404, 'not-open': 409, 'wrong-actor': 409, 'programme-live': 409,
  // The operator's routes (plan PL4): CHOSEN, not measured. 409 for each: the item's programme is in a state the tick cannot
  // act in, or the item is of a kind whose door is another route; none is a fault in what the operator sent.
  [LEDGER_ROUTE_REFUSALS.programmeEnded]: 409, [LEDGER_ROUTE_REFUSALS.programmeUnclaimed]: 409, [LEDGER_ROUTE_REFUSALS.useSecretRoute]: 409,
  // The secret's route (plan PL6): CHOSEN, not measured. 409 for both: the item is of a kind this door does not take, or names a
  // slot this server will not build a path from; neither is a fault in the value the operator sent.
  [LEDGER_ROUTE_REFUSALS.notSecretItem]: 409, [LEDGER_ROUTE_REFUSALS.badSlot]: 409,
  // CHOSEN, not measured: 409. The programme's binding is not in the state the tick needs (the registry, the incarnation or
  // another binding refused it); nothing in the operator's request is at fault, and the item stays open to tick again.
  [LEDGER_ROUTE_REFUSALS.renewalRebindRefused]: 409,
  // CHOSEN, not measured: 409, as `rebind-refused`. The programme is still a placeholder; filing it changes the answer.
  [LEDGER_ROUTE_REFUSALS.renewalRebindPlaceholder]: 409,
  // CHOSEN, not measured: 503, as `write-failed`. The box failed partway (a write, an fsync, the tick's transaction); the value
  // the operator sent is stored, and saving it again finishes the act.
  [LEDGER_ROUTE_REFUSALS.storedNotTicked]: 503,
  // The PL6 follow-up: CHOSEN, not measured. 400 for a value with a line break (what the operator sent, theirs to fix,
  // as `bad-request`); 404 for a slot with nothing stored (as `unknown-item`); 503 for a slot still busy, a store that could
  // not be read and a value file that could not be removed (the box's fault, as `write-failed` and the `-unreadable` words).
  [LEDGER_ROUTE_REFUSALS.secretNotOneLine]: 400, [LEDGER_ROUTE_REFUSALS.secretNotStored]: 404,
  [LEDGER_ROUTE_REFUSALS.slotBusy]: 503, [LEDGER_ROUTE_REFUSALS.secretsUnreadable]: 503, [LEDGER_ROUTE_REFUSALS.removeFailed]: 503,
  [LEDGER_ROUTE_REFUSALS.secretNameCollides]: 409,
  // Desktop-polish PL10 (D-7952): CHOSEN, not measured. 400: the item's text is what the coordinator sent, theirs to fix (it
  // writes the repository path instead), as `bad-spec-path`.
  [LEDGER_ROUTE_REFUSALS.outsideDocLink]: 400,
  // The end-request route (D-8076): CHOSEN, not measured. 403 for a session that is no party to the run (the family of
  // `not-owner`); 409 for a request already open and for one repeated inside the 24 hours (the family of `duplicate`).
  [END_REQUEST_REFUSALS.notYours]: 403, [END_REQUEST_REFUSALS.alreadyAsked]: 409, [END_REQUEST_REFUSALS.recentlyAsked]: 409,
  // The card door (Overlord W1a): CHOSEN, not measured. 409: the card the caller pages through was superseded by a newer render.
  [CARD_REFUSALS.cardChanged]: 409,
  // The replay quiz's record door: CHOSEN, not measured. 409, as `timer-cap`: the cap is a state of the box, not a fault in the
  // body; a Confirm or a Discard on the card frees a place.
  [QUIZ_RECORD_REFUSALS.pendingFull]: 409,
  // The loads door (Overlord W1 sandbox): CHOSEN, not measured. 404: no start of this session's own, a startup or a resume,
  // carries the report's id yet; the hook keeps the report and resends it, as for the start door's 404.
  [START_LOADS_REFUSALS.unknownStart]: 404,
  // The note door (Overlord W1a): CHOSEN, not measured. 403 for a key that is not a live row of the caller's (as `not-owner`);
  // 409 for a cap held and for a handover nobody asked (a state of the world, not a fault in the body); 400 for a field over
  // its cap and for a handover thread naming no live row (the caller's text to fix).
  [NOTE_REFUSALS.keyUnknown]: 403, [NOTE_REFUSALS.cap]: 409, [NOTE_REFUSALS.tooLong]: 400,
  [NOTE_REFUSALS.referenceUnknown]: 400, [NOTE_REFUSALS.notAsked]: 409,
  // The probe door (Overlord W1a): CHOSEN, not measured. 409 for all three, as `note-not-asked`: no round open, a round already
  // answered and a start round not open yet are each a state of the world, not a fault in the body.
  [PROBE_REFUSALS.noneOpen]: 409, [PROBE_REFUSALS.closed]: 409, [PROBE_REFUSALS.notYet]: 409,
  // The hierarchy item acts' word (D-8736, review 2394 A-7): CHOSEN, not measured. 409: the item is there and the act is a valid one; the
  // project has no live Linear owner to hand it to, a state of the world the operator cures by naming one.
  [HIERARCHY_ITEM_REFUSALS.noLinearOwner]: 409,
  // The timer doors (Overlord W1a): CHOSEN, not measured, each status declared once in `TIMER_REFUSALS`.
  ...TIMER_REFUSALS,
  // The Overlord's W1 and W2 words: CHOSEN, not measured, each status declared once in `OVERLORD_REFUSALS`. No W2 door
  // sends one until its piece lands.
  ...OVERLORD_REFUSALS,
  ...HANDOFF_REFUSALS,
  ...NEXT_STEP_TAP_REFUSALS,
  ...DECISION_MODEL_REFUSALS,
  // The kit doors (Kit W1 A8): CHOSEN, not measured, each status declared once in `KIT_DOOR_REFUSALS`.
  ...KIT_DOOR_REFUSALS,
  // The credential gateway (Kit W4): CHOSEN, not measured, each status declared once in `KIT_GATEWAY_REFUSALS`.
  ...KIT_GATEWAY_REFUSALS,
  // The console's OAuth sign-in (Kit W5): CHOSEN, not measured, each status declared once in `KIT_OAUTH_REFUSALS`.
  ...KIT_OAUTH_REFUSALS,
  // D-8126: CHOSEN, not measured. 400 for both: the coordinator sent a list of the wrong shape, or a change with nothing
  // to stand on; either is theirs to fix, as `bad-in-short`.
  [LEDGER_ROUTE_REFUSALS.badDoneWhen]: 400, [LEDGER_ROUTE_REFUSALS.doneWhenNeedsRuling]: 400,
  // The Seen door (D-8126): CHOSEN, not measured. 409 as `not-open`: the row is there, in a state this door does not act on.
  [LEDGER_ROUTE_REFUSALS.notBig]: 409,
  [LEDGER_ROUTE_REFUSALS.rankChanged]: 409,
  [LEDGER_ROUTE_REFUSALS.goalsChanged]: 409,
  [LEDGER_ROUTE_REFUSALS.notMarkable]: 409,
  // Overlaps B: CHOSEN, not measured. 409 for all three, as `rank-changed`: the pair is there, in a state this ruling does not
  // fit. An unreadable stored row is a state of the row, not a failed read (the read succeeded and answers the same again), so
  // it is 409, not the 503 of a read that may work on a retry.
  [LEDGER_ROUTE_REFUSALS.pairChanged]: 409, [LEDGER_ROUTE_REFUSALS.pairNotRulable]: 409,
  [LEDGER_ROUTE_REFUSALS.pairUnreadable]: 409,
  // Switch items (overlord wave 311): CHOSEN, not measured. 409 for the two raise refusals, as `lane-gated`: the row or the item
  // is there, in a state this raise does not fit; 403 for an actor the act does not entrust, as `sign-in-unarmed`.
  [LEDGER_ROUTE_REFUSALS.laneAlready]: 409, [LEDGER_ROUTE_REFUSALS.switchItemOpen]: 409,
  [LEDGER_ROUTE_REFUSALS.actorNotEntrusted]: 403,
  // The Linear proxy (#1444, spec §6.8): CHOSEN, not measured — new words, the statuses the spec's table gives them. 400
  // for a body or query field the caller can fix; 404 for a team, a workspace or a name no slot or directory holds; 409
  // for a call that names more than one, or names an issue that now lives in another team; 403 for the policy point's
  // deny and Linear's own 403; 503 for a policy or a journal that could not answer, the box's fault; 502 for a stored key
  // Linear rejected (the box's key is bad, never the caller's request); 422 for an input Linear refused.
  'bad-field': 400,
  'team-unknown': 404, 'workspace-unknown': 404, 'name-unknown': 404,
  'team-ambiguous': 409, 'workspace-required': 409, 'name-ambiguous': 409, 'issue-moved': 409,
  'policy-denied': 403, 'linear-forbidden': 403,
  'policy-unavailable': 503, 'journal-unavailable': 503,
  'linear-unauthorised': 502,
  'linear-invalid': 422,
  // The coordinator's review-rounds door (D-8125): CHOSEN, not measured. 409: the run is not at its cap, which is not a fault in
  // what the coordinator sent. (The lift is always on, D-8165: there is no refusal for a box that turned it off.)
  [REVIEW_ROUNDS_REFUSALS.capNotReached]: 409,
  ...LANDING_REFUSAL_STATUS,
  // The plan's words (D-8181): CHOSEN, not measured. Who may not 403, an absent plan object 404, a body that cannot be a plan
  // 400, every refusal of a state that exists 409.
  'not-plan-owner': 403, 'not-linear-owner': 403, 'unknown-epic': 404, 'unknown-checkpoint': 404, 'unknown-ticket': 404,
  'plan-too-large': 400, 'plan-bad-body': 400, 'waves-not-contiguous': 400, 'dropped-needs-reason': 400,
  'wave-overlap': 409, 'ticket-workspace-mismatch': 409, 'linear-text-public': 409, 'plan-owned': 409, 'map-rewrites-plan': 409,
  'map-incomplete': 409, 'migration-in-flight': 409, 'not-managed': 409, 'issue-not-inbound': 409, 'item-act-mismatch': 409,
  'plan-closed': 409, 'plan-runs-open': 409,
  // The phase words (programme work map WM0, D-8715): a reference to a plan object or phase that is not there, or is dropped,
  // reads like the other absent objects; a refused carry is a state that exists.
  'unknown-ref': 404, 'bad-carry': 409,
  // Programme work map WM1 (D-8727): evidence that does not verify is a refusal of a state that exists.
  'evidence-unverified': 409,
  ...FRAMES_READ_REFUSALS,
  ...ASK_CLASS_REFUSALS,
  ...FLOW_DOOR_REFUSALS,
  // The name pool (delegated rulings PR 13): CHOSEN, not measured, each status declared once in `NAME_POOL_REFUSALS`.
  ...NAME_POOL_REFUSALS,
  // The work state door (collaboration section 3): CHOSEN, not measured, each status declared once in `WORK_STATE_REFUSALS`.
  ...WORK_STATE_REFUSALS,
};

/** The runtime list, derived from the table (`PR_REASONS`'s idiom). */
export const ROUTE_REFUSALS = Object.keys(REFUSAL_STATUS) as RouteRefusal[];

/** The run refusals `POST /api/runs` answers in `refused` — a `RunRefuseCode`
 *  body key with its own field (`by`, `pr` or `detail`), never an `error` word,
 *  so they are not `RouteRefusal`s (D-5384, audit ticket ARCH-21). */
export type OpenRunConflict = Extract<RunRefuseCode,
  'project-mismatch' | 'home-mismatch' | 'claimant-is-a-worker' | 'workspace-spent' | 'spent-unmeasured'
  | 'claimed-by-another' | 'review-in-flight' | 'attribution-required' | 'not-a-child' | 'cap-review-rounds'
  | 'wave-epic-mismatch' | 'plan-missing' | 'reserved-programme' | 'ticket-unavailable' | 'plan-closed' | 'ticket-required'
  // Programme lifecycle W1 (D-8983, D-8993): the lifecycle's open refusals.
  | 'programme-paused' | 'programme-unknown' | 'programme-provisional' | 'owns-another-programme' | 'not-your-programme'>;

/** Each one's status (D-5384). Measured from the open route's inline sends on
 *  landing day — every one answered 409 — never chosen. */
export const RUN_REFUSAL_STATUS: Readonly<Record<OpenRunConflict, number>> = {
  'project-mismatch': 409, 'home-mismatch': 409, 'claimant-is-a-worker': 409,
  'workspace-spent': 409, 'spent-unmeasured': 409, 'claimed-by-another': 409, 'review-in-flight': 409,
  // D-5298 (coordinator-first Task 11b, spec §6.4): chosen, not measured — new
  // words, both 409 as the spec names them, the family's conflict status.
  'attribution-required': 409, 'not-a-child': 409,
  // D-6795: chosen, not measured — a new word, 409 like its family.
  'cap-review-rounds': 409,
  // D-8181: chosen, not measured — the plan's five words, 409 like the family.
  'wave-epic-mismatch': 409, 'plan-missing': 409, 'reserved-programme': 409, 'ticket-unavailable': 409, 'plan-closed': 409,
  // Programme work map WM1 (D-8727): chosen, not measured — a new word, 409 like the plan's five.
  'ticket-required': 409,
  // Programme lifecycle W1 (D-8983, D-8993): chosen, not measured — the family's 409.
  'programme-paused': 409, 'programme-unknown': 409, 'programme-provisional': 409, 'owns-another-programme': 409,
  'not-your-programme': 409,
};

/** The reclaim ladder's own words (`ReclaimRefuseCode`) at the one status the reclaim door sends them with (programme lifecycle W2). */
export const RECLAIM_REFUSAL_STATUS: Readonly<Record<ReclaimRefuseCode, 409>> = {
  'claimant-alive': 409, 'no-claimant': 409, 'heir-is-a-worker': 409,
};

/** The `reject.code` words `POST /api/runs/:id/advance` answers (D-6733, audit ticket ARCH-33,
 *  GitHub #550). They travel in a `reject` object, never an `error` key, so they are neither `RouteRefusal`s nor
 *  `OpenRunConflict`s. `unknown-run` and `bad-session` are not `RunRefuseCode`s: the route sent them as bare literals. */
export type AdvanceRejectCode = 'unknown-run' | 'bad-session'
  | Extract<RunRefuseCode, 'bad-transition' | 'not-dispatched' | 'review-in-flight' | 'cap-concurrency' | 'ejection-not-merging'>
  // The landing line's closed code family (wave 5f): what `advanceLanding` answers when the line refuses or fails.
  | LandingInfrastructureCode | LandingMutationCode;

/** Each one's status, measured from the advance route's inline sends on landing day, never chosen: 404 for the one
 *  absent run, 409 for every refusal of a run that exists. */
export const ADVANCE_REJECT_STATUS: Readonly<Record<AdvanceRejectCode, number>> = {
  'unknown-run': 404, 'bad-transition': 409, 'not-dispatched': 409, 'review-in-flight': 409,
  'cap-concurrency': 409, 'bad-session': 409, 'ejection-not-merging': 409,   // D-7619: chosen, not measured — the family's 409
  ...LANDING_REFUSAL_STATUS,
};
