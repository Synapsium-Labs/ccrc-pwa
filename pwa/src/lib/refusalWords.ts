// The PWA's refusal words: every text table, and the one function that reads a code off a failed call against one.
// Pure (L1): no fetch, no store, no component. `lib/api.ts` re-exports all of it, so each existing import and every
// screen keeps its line (ARCH-13b, #557).
import type {
  AskRefuseCode, InterruptRefusal, MoveSkipWhy, QuestionDoorRefusal, RunRouteRefuseCode, SetAccountPoolsRefuseCode, UpdateRouteError,
} from '../../../shared/api';
import { ARCHIVE_REFUSALS, type ArchiveRefusal } from '../../../shared/api';
import { SWAP_REFUSALS, TESTBOX_ADMIN_ROUTE_REFUSALS, TESTBOX_PARITY_REQUIRED_SENTENCE, type SwapRefusal, type TestboxAdminRouteRefusal } from '../../../shared/api';
import { TESTBOX_ADMIN_CODE_SENTENCE, readTestboxBusyHolder } from '../../../shared/testbox-admin';
import type { LinkingRefusal } from '../../../shared/linking';
import type { DecisionModelRefusal, HandoffRefusal, NextStepTapRefusal, RouteRefusal } from '../../../shared/refusal';
import { ANSWER_MAX, type LinearItemAct } from '../../../shared/ledgers';
import { LANE_ARM_TEXT, isLaneArmLane } from '../../../shared/lane-arm';
import { ApiError } from './apiError';
import { busyHolderSentence } from '../fleet/testboxAdminWords';
import { laneActRefusal } from '../fleet/accountWords';

/** The send and submit tables share this sentence: a resumed Retry (D-6367) and `/submit` both answer `nothing-to-submit`. */
const NOTHING_TO_SUBMIT_TEXT = 'The box is empty — nothing was sent from here. Check the transcript before sending again.';

/** Send failures the server names by code. Left raw these surfaced as bare
 *  slugs under the failed bubble ("dialog-open"), which says nothing about what
 *  to do next. `draft-present` is absent on purpose — it has its own sheet. */
const SEND_ERROR_TEXT: Record<string, string> = {
  'nothing-to-submit': NOTHING_TO_SUBMIT_TEXT, // a resumed Retry (D-6367) over an emptied box answers it
  'dialog-open': "Claude is asking a question — answer that first, then send.",
  // No longer "open the terminal to check": the text is verified sitting in the
  // box, the server knows it, and the failed bubble now carries a Send it
  // button that presses one more Enter. A sentence that sends the operator
  // somewhere else to do something the UI can do is the dead end this build set
  // out to close.
  'enter-ignored': "Typed it, but the session didn't take it.",
  // Replaced, not reworded. The old sentence ("The session never showed the
  // text — open the terminal to check.") went false twice in Build 8: the
  // ordinary path now REFUSES rather than clearing, so the text is still in
  // the box, and the box-scoped echo check makes this refusal fire more often.
  // A message that tells the operator to go somewhere else and do something
  // the UI can do is the dead end `enter-ignored`'s own copy was rewritten to
  // close; this is its neighbour, in the same register, and deliberately not
  // the same string — the two failures are different (nothing came back at
  // all, versus it came back and then would not go).
  'verify-failed': 'Typed it, but the session never echoed it back.',
  // D-5046: tmux refused a line of the message, so nothing was submitted, but
  // the lines before it may be sitting in the box (Retry sees them as a draft).
  'type-failed': "Couldn't type the whole message, so it wasn't sent.",
  'draft-clear-failed': "Couldn't clear the existing draft — open the terminal.",
  // The box is TALLER THAN THE PANE, so its `❯` row has scrolled out of the
  // capture the server reads and nothing in the box can be read at all
  // (`send.ts`'s `box-unreadable`, measured on a live session 2026-09-18).
  // This sentence has to name the remedy, because it is the one failure the
  // PWA genuinely cannot fix from here: nothing typed from this app can shrink
  // that draft — every attempt used to make it taller. The operator clears the
  // box in the terminal (Ctrl-C once), and sends work again immediately.
  'box-unreadable': 'The session’s input box is too full to read — clear it in the terminal (Ctrl-C once), then send again.',
  'not-alive': 'That session is not running.',
  // D-2368/D-2369: the recipient's OWN limit recovery is armed (any keystroke
  // cancels it) — only the mail lane's `holdIfAutoContinueArmed` opt-in ever
  // produces this code (dialog.ts's `autoContinueArmed`, send.ts's own doc).
  'auto-continue-armed': 'Claude is waiting out a usage limit and will continue by itself — sending now would cancel that.',
  // Worker stall watch §4.1: the recipient's pane shows a turn running ("esc to
  // interrupt"). Only the mail lane's `refuseIfTurnRunning` opt-in ever produces
  // this code (dialog.ts's `turnRunning`, send.ts's own doc); it holds the nudge
  // for a minute and counts no attempt.
  'turn-running': 'Claude is in the middle of a turn — the message waits until it finishes.',
  // Overlord W1a hand-offs: the console's prompt route refuses, before anything is typed, while the session is between
  // conversations: a renewal, or a long-lived session's start or wake before its card is read (review 2312 F7). The failed
  // bubble keeps the text and Retry resends it.
  renewing: 'Between conversations (starting or renewing) — your message is kept; send it again in a moment.',
};

/**
 * `verify-failed` has TWO outcomes and one code, so the sentence cannot come
 * from the code alone. The server sets `submittable` when the box row it read
 * back is a paste chip — Claude Code's own rendering of a large burst it holds
 * in full — which means the opposite of the table's entry: the session DID take
 * the text, it just showed a chip instead of the characters, and the `Send it`
 * button beside this sentence presses the one Enter that sends it.
 *
 * Telling the operator "never echoed it back" next to a button that sends it is
 * the contradiction this exists to remove. The flag is the discriminator here
 * for the same reason it is one in `ChatList`'s gate: the code is shared, the
 * proof is not.
 */
const VERIFY_FAILED_COLLAPSED = 'Typed it, and the session folded it into a paste chip instead of showing it.';

export const sendErrorText = (code: string, submittable?: boolean): string =>
  (code === 'verify-failed' && submittable === true)
    ? VERIFY_FAILED_COLLAPSED
    : (SEND_ERROR_TEXT[code] ?? code);

/** The Renew now door's two words of its own (Overlord W1a hand-offs), keyed by the L0 words. */
export const RENEW_NOW_REFUSAL_TEXT: Readonly<Record<Exclude<HandoffRefusal, 'renewing'>, string>> = {
  'renew-not-long-lived': 'This session has no long-lived conversation to renew.',
  'renew-pending': 'A Renew now for this session is already waiting.',
};
/** The next-step tap's two words of its own (W2 home requests A, HQ5), keyed by the L0 words: nothing was sent, because the
 *  request cannot be addressed at the tap. The tap's other answers are the prompt route's own (`sendErrorText`). */
export const NEXT_STEP_TAP_REFUSAL_TEXT: Readonly<Record<NextStepTapRefusal, string>> = {
  'no-owner': 'That request has ended or no programme owns it, so nothing was sent.',
  'no-coordinator': "That request's programme has no coordinator right now, so nothing was sent.",
};
/** The door's answer for a recorded press (wave 357, fix I: "once its turn ends" read as a claim that an idle session was
 *  mid-turn). Renew now is a hard renewal, which skips `checkpointed`, so it asks no handover note. */
export const RENEW_NOW_RECORDED_TEXT = 'Renew now recorded: the renewal starts once the session is drained.';
/** The door's answer for a press while the `continuity` row is shadow (review 2312 F1, F5): recorded, and nothing renews. */
export const RENEW_NOW_SHADOW_TEXT = 'Renew now recorded in shadow: no renewal happens while continuity is in shadow.';
/** A failed Renew now in words: the door's own sentence, else the PWA's generic failure text. */
export const renewNowText = (err: unknown): string => refusalText(err, RENEW_NOW_REFUSAL_TEXT) ?? failedTo('renew', err);

/** `POST /submit`'s own refusals. Separate from SEND_ERROR_TEXT because they
 *  answer a different question — not "why didn't my message send" but "why
 *  didn't the rescue work".
 *
 *  Not one of them is good news, and `nothing-to-submit` used to be written as
 *  if it were ("it went through after all"). An empty box is not proof that
 *  this message was sent: the draft-conflict sheet's "Replace draft" empties
 *  the box with `C-u` and types a different message over it, so the operator
 *  could be told their text went through at the exact moment it was destroyed.
 *  The server proves the box is empty; only the transcript can say what left
 *  it. */
const SUBMIT_ERROR_TEXT: Record<string, string> = {
  'nothing-to-submit': NOTHING_TO_SUBMIT_TEXT,
  'blank-first-row': "The box's first line is blank, so what would be sent can't be proven — open the terminal.",
  'box-mismatch': 'The box holds something else now — open the session and look before sending.',
  'dialog-open': 'A question is up — answer that first.',
  'not-alive': 'That session is not running.',
  'enter-ignored': "Still not taking it — open the terminal.",
  // `submitEnter`'s own copy of the refusal above. Same remedy, and the same
  // reason it cannot be done from here.
  'box-unreadable': 'The box is too full to read — clear it in the terminal (Ctrl-C once).',
};

export const submitErrorText = (code: string): string => SUBMIT_ERROR_TEXT[code] ?? code;

/** Upload failures the server names by code. Same reason as SEND_ERROR_TEXT,
 *  sharper consequence: a failed chip's only affordance is retry, and for a 413
 *  retry can never succeed — so the chip has to say what went wrong, in words
 *  that imply what to do instead. */
const UPLOAD_ERROR_TEXT: Record<string, string> = {
  'too-large': 'That file is too large — 12 MB is the limit.',
  // Any file is admitted (2026-11-24): the server refuses only a name with no
  // extension of the admitted shape. The composer gives every name such an
  // extension before upload (a declared picture's, or `.noext`), reading its
  // type table with no prototype to inherit from, so this is another client's
  // or an older build's refusal.
  'unsupported-type': "Can't attach that — its name has no extension the server can store.",
  'bad-request': "That upload didn't arrive — try attaching it again.",
  'unknown-session': 'That session is not running.',
  'bad-session-id': 'That session is not running.',
};

export const uploadErrorText = (code: string): string => UPLOAD_ERROR_TEXT[code] ?? code;

/**
 * THE APP'S ONE SENTENCE FOR A WRITE THAT DID NOT GO THROUGH, written out
 * thirteen times across seven files before this.
 *
 * It sat under every census's floor: `literal-census` reads strings of 25+
 * characters and `Couldn't stop — ` is sixteen, so nothing could see that the
 * app's whole failure voice was being re-typed per call site. One reword, or
 * one call site that said "failed to" instead, and the voice drifts with no
 * suite between.
 *
 * `apiErrorText`, never `err.message`: the runCcd routes fail as
 * 502 `{ok, stderr}` with no `error` key, so `err.message` yields the generic
 * "request failed (502)" and ccd's own refusal never reaches anyone.
 *
 * The VERB is the caller's and stays at the call site — it is the one half of
 * the sentence that is about what the operator just tried to do.
 */
export const failedTo = (verb: string, err: unknown): string =>
  `Couldn't ${verb} — ${apiErrorText(err)}`;

/**
 * The one sentence for a fleet host whose `ccd` predates the verb being
 * called — for the LIFECYCLE routes (`archive`/`restore`/PR sweep) only.
 *
 * `PrKeycap.tsx`'s `REASON_TEXT.unsupported` already owned it — it is what the
 * cap says when the PR SWEEP hits the same skew. This is the definition and
 * that map imports it, rather than the two spelling the same fact differently:
 * the reader who sees the greyed cap and the reader who taps Archive are
 * looking at one condition on one box.
 *
 * NOT the COORDINATION surfaces' 501 text (`COORD_UNSUPPORTED_TEXT`, just
 * below — spec §4.2's own literal "the fleet host needs the newer ccd").
 * That IS a second spelling of the same fact — a deliberate one, not the
 * drift this docstring used to argue against: the spec quotes its own phrase
 * verbatim and `coord-banner.test.tsx` pins it, so editing THIS constant does
 * not change what the pause banner or the abandon sheet renders.
 *
 * TWO constants, THREE call sites, and this names all three (review M2, which
 * found the previous wording had reasoned about exactly this question and then
 * listed only two of them, missing the one the same wave shipped):
 *   1. lifecycle routes (`PrKeycap.tsx`'s `REASON_TEXT.unsupported`,
 *      `PrSheet`'s archive/restore toasts) → THIS constant;
 *   2. the pause banner (`CoordBanner.tsx`'s `inlinePauseError`) → and
 *   3. the abandon sheet (`AbandonSheet.tsx`'s `ABANDON_COPY.unsupported`)
 *      → both `COORD_UNSUPPORTED_TEXT`.
 * If a fourth route ever needs the same refusal, wire it to whichever of the
 * two its own spec/test actually names — neither is universal.
 */
export const UNSUPPORTED_VERB_TEXT =
  'The fleet host is running a ccd that does not have this verb yet.';

/**
 * The same fact as `UNSUPPORTED_VERB_TEXT`, in the COORDINATION surfaces'
 * words — spec §4.2's literal phrase, pinned verbatim by
 * `coord-banner.test.tsx` and `abandon-sheet.test.tsx`.
 *
 * It lives here rather than in either component because it has TWO renderers
 * and they are in different files: `CoordBanner`'s 501 arm and
 * `AbandonSheet`'s `ABANDON_COPY.unsupported` shipped it as two byte-identical
 * literals (review M2). One box, one skew, one sentence — a reader who taps
 * Pause and a reader who taps Abandon on the same stale host must not be told
 * two different things, and two literals is how that starts.
 *
 * Lower-case and un-terminated on purpose: both sites render it as inline
 * refusal copy inside their own surface, not as a standalone sentence the way
 * `UNSUPPORTED_VERB_TEXT` reaches a toast.
 */
export const COORD_UNSUPPORTED_TEXT = 'the fleet host needs the newer ccd';

/**
 * The 404 both the abandon and the reclaim doors answer with: the run the tap
 * named is not on the board any more.
 *
 * TWO MAPS, ONE SENTENCE. `ABANDON_COPY` and `RECLAIM_COPY` each spelled it,
 * and the literal census is what found them — a copy inside a `Record` is
 * invisible to a census that reads `className=` attributes or JSX trees.
 * Those two maps stay separate and SHOULD: every other member differs, and
 * `RECLAIM_COPY`'s own comment argues one of the differences. This is the one
 * member they agree on, and it agrees for a reason — the same 404, about the
 * same board, with the same remedy (wait).
 *
 * Lower-case and un-terminated, `COORD_UNSUPPORTED_TEXT`'s rule: both sites
 * render it as inline refusal copy inside their own surface.
 */
export const UNKNOWN_RUN_TEXT = 'that run is gone — the board will catch up';

/**
 * ccd's own refusal for an empty hold reason (`cmd_ws_hold`, `ccd/ccd`),
 * verbatim: "empty reason — say which program holds this". The server's
 * `/hold` route refuses the identical input before building any argv (400
 * `bad-request`, no reason text on the wire back), so the ONLY place this
 * sentence can come from for a same-session client-side refusal is this
 * constant — copied, not fetched, because refusing before a network round
 * trip is the whole point of catching it here. `SessionActionsSheet` is the
 * one caller; keeping the string here rather than inline keeps it beside
 * `UNSUPPORTED_VERB_TEXT`, this file's other copy of a truth that also lives
 * in ccd.
 */
export const HOLD_EMPTY_REASON_TEXT = 'empty reason — say which program holds this';

/**
 * The archive door's refusals in words (workspace lifecycle spec §5.2) — one sentence per `ARCHIVE_REFUSALS` code,
 * keyed by the L0 const, never by a second spelling of a code. A `Record` over `ArchiveRefusal`, so a code added there
 * without a sentence here is a compile error. `API_ERROR_TEXT` spreads it, so every surface that toasts an archive
 * refusal through `apiErrorText` (the PR sheet, "Archive all") says the same thing the archive sheet does. None of
 * these codes is one `uploadErrorText`, `kickoffErrorText` or `sendErrorText` owns (`api.test.ts` asserts it).
 */
export const ARCHIVE_REFUSAL_TEXT: Readonly<Record<ArchiveRefusal, string>> = {
  [ARCHIVE_REFUSALS.runOpen]: 'A run still claims this workspace.',
  [ARCHIVE_REFUSALS.sessionBusy]: 'It is working — archiving now would lose the turn in progress.',
  [ARCHIVE_REFUSALS.coordinatorHasOpenRuns]: 'It coordinates open runs.',
  [ARCHIVE_REFUSALS.programmePartlyEnded]: 'The programme was only partly ended. Nothing was stopped or archived.',
  [ARCHIVE_REFUSALS.worktreeGone]: 'Its worktree is gone, so it cannot be described for the archive record.',
  [ARCHIVE_REFUSALS.statusUnknown]: 'Its status cannot be read, so it will not be archived on a guess.',
  [ARCHIVE_REFUSALS.manifestUnbuildable]: 'It cannot be described truthfully for the archive record. Nothing was touched.',
  // D-8199: a release or hand-over of its runs was refused; the sheet names which runs and why.
  [ARCHIVE_REFUSALS.claimsNotMoved]: 'Its runs could not be moved. Nothing was stopped or archived.',
};

/**
 * The swap route's refusals in words (D-5240, working-state spec §5.9), keyed by `SWAP_REFUSALS`, never a second
 * spelling. Not spread into `API_ERROR_TEXT`: the two codes are archive's too, and a toast that reads an archive
 * sentence about a swap would be wrong, so `SwapSheet` reads this map itself. A first `sessionBusy` is answered with
 * the "swap anyway" confirm, not with this sentence; the sentence is for a refusal no consent is left to answer.
 */
export const SWAP_REFUSAL_TEXT: Readonly<Record<SwapRefusal, string>> = {
  [SWAP_REFUSALS.sessionBusy]: 'It is working — moving it now would lose the turn in progress and its background tasks.',
  [SWAP_REFUSALS.statusUnknown]: 'Its status cannot be read, so it will not be moved on a guess. Stop it first, then move it.',
  // D-5242: the row is asleep; nothing runs to move. Waking it is the session screen's (plan Task 18).
  [SWAP_REFUSALS.hibernated]: 'It is asleep, so there is nothing running to move. Wake it, then move it.',
};

/**
 * Failures the LIFECYCLE routes name by CODE rather than by ccd's stderr. Same
 * reason as `SEND_ERROR_TEXT` and `UPLOAD_ERROR_TEXT` above: left raw these
 * reach a toast as a bare slug.
 *
 * svc's round-4 residual. `/archive` and `/restore` grew a `verbSupported` gate
 * that answers `501 { error: 'unsupported' }` — a 501 has no `stderr`, so
 * `apiErrorText` fell through to `err.message`, which `ApiError`'s constructor
 * sets from `body.error`, and `PrSheet`'s toast read "Archiving failed —
 * unsupported". That is a slug where the reader needs the one thing that tells
 * them the tap will never work until the box is updated.
 *
 * Deliberately keyed on `body.error`, not on the message: the code is what the
 * server states, and a message that merely happens to equal a code should not
 * be rewritten into a sentence about the host.
 */
const API_ERROR_TEXT: Record<string, string> = {
  unsupported: UNSUPPORTED_VERB_TEXT,
  ...ARCHIVE_REFUSAL_TEXT,
  // Two of the kickoff route's four codes (program-leverage wave 4). Without
  // these the operator reads a bare slug at the one moment the sheet has stopped
  // being able to retry for them — and a box with no `coord.db` is an ordinary,
  // silent state, not an error anybody has seen before.
  //
  // The other two — `unknown-session` and `bad-session-id` — are DELIBERATELY
  // absent, and the tree said so before this comment did: `uploadErrorText`
  // consumes THIS function's output as a KEY, so a code it owns must survive
  // `apiErrorText` unchanged or the upload translator gets a sentence to look up
  // and finds nothing. Adding `unknown-session` here reds
  // "does not shadow any code the UPLOAD translator owns", measured. The
  // start-program sheet says what it needs to about those two in its own
  // sentence, where the session id is in scope anyway.
  'not-configured': 'This box does not run coordination — there is no mail store to queue a kickoff into.',
  'registry-unmeasurable': 'The session registry could not be read, so this box cannot say whether that session exists.',
  // D-8147: the pull request and the workspace create answer it when the project's linking or the branch's commits could
  // not be read, which the rule needs before it can say nothing carries a ticket id; the linking routes, with no store.
  unavailable: 'This box could not do that just now, so nothing was changed or sent. Try again in a minute.',
  // D-8181: a plan verb (and the plan sync before each write) refuses text a public repository's tracker must not carry;
  // the box names the class in its own detail, which is never shown.
  'linear-text-public': 'This text names a ticket id, a person or a private name, and this project is public, so it was not saved or sent. Say it in words a stranger could read.',
  // D-8182: the hierarchy item route answers it when the item's action does not take that act.
  'item-act-mismatch': 'That item does not take this action, so nothing was changed. Reload the item and choose again.',
  // D-8183: `plan triage` answers `not-linear-owner` to a caller that does not own the team's Linear issues, and `plan triage` and
  // `plan take` answer `issue-not-inbound` for an issue that is not waiting for that caller; the box names neither the owner nor the issue.
  'not-linear-owner': 'Only the Linear owner of this team decides what becomes of an issue filed in Linear, so nothing was changed. Ask the owner, or name another one on the project.',
  'issue-not-inbound': 'That issue is not waiting for this decision: it was already decided, or it was not handed to you. Nothing was changed.',
  // D-8736: Hand on a persistent-drift item answers it when the object's project has no Linear owner to hand it to; the item stays open.
  'no-linear-owner': 'This project has no Linear owner to hand it to, so the item stays open. Name a Linear owner for the project, or keep the plan.',
  // D-8183: the Linear proxy answers it to a session that creates a ticket in a team the plan manages, or updates one the plan bound;
  // the plan files and writes those tickets itself.
  'plan-owned': 'The plan owns the tickets of this Linear team, so nothing was written to Linear. File the work through the plan instead.',
  // Account pools (spec §5.6). Three codes, three different things the box
  // established — and NOT one sentence between them, because the remedies are
  // not the same: cross on purpose, fix a file on the fleet box, or type a
  // legal name. `unsupported` above already covers the 501 both pool routes
  // can answer with, so no fourth entry is added for it.
  //
  // None of these is a code `uploadErrorText`, `kickoffErrorText` or
  // `sendErrorText` owns — they consume this function's OUTPUT as a KEY, so a
  // sentence here for a code one of them owns would lose its wording. The
  // suite asserts that in both directions.
  'pool-mismatch': 'That account is in a different pool from this project. Use a flow that can disclose and confirm a pool crossing, or change the project\'s pool.',
  'pool-unreadable': 'The project\'s pool tag could not be read on the fleet host, so nothing here can decide. Fix or clear its file under ~/.cc-sessions/pools/ and try again.',
  'bad-pool-name': 'A pool name starts with a lowercase letter and holds only lowercase letters, digits and hyphens.',
};

/** `registry-unmeasurable`, read off the WORD (D-5971, #549, ARCH-11b). The
 *  server answers it at the table's 502 everywhere (`shared/refusal.ts`), and
 *  until then `server.ts` answered 503, so a reader that branched on the
 *  status rendered it as a box failure or as a reason it did not recognise.
 *  The four sheets that render it inline ask this BEFORE their status arms. */
export const isRegistryUnmeasurable = (err: unknown): boolean =>
  err instanceof ApiError && typeof err.body === 'object' && err.body !== null
  && (err.body as { error?: unknown }).error === 'registry-unmeasurable';

/** Human-readable failure text for a caught error.
 *
 *  Lifecycle send sites answer `{ ok:false, stderr }`; coded send sites answer
 *  `{ ok:false, error, ...fields }`. Those server shapes are disjoint, so these
 *  branches do not express precedence between two fields on one response. The
 *  bare message stays the floor. */
export function apiErrorText(err: unknown): string {
  if (err instanceof ApiError && typeof err.body === 'object' && err.body !== null) {
    const code = (err.body as { error?: unknown }).error;
    // The linking standard's words speak before any stderr (D-8147): `template-failed` carries the box's own text beside
    // its word, and that text is never shown, only the word's fixed sentence.
    if (typeof code === 'string' && !Object.hasOwn(API_ERROR_TEXT, code)) {
      const named = Object.hasOwn(LINKING_NAMED_TEXT, code) ? LINKING_NAMED_TEXT[code]!(err.body as Record<string, unknown>) : null;
      if (named !== null) return named;
      const linking = refusalText(err, LINKING_REFUSAL_TEXT);
      if (linking !== null) return linking;
    }
    const stderr = (err.body as { stderr?: unknown }).stderr;
    if (typeof stderr === 'string' && stderr.trim().length > 0) return stderr.trim();
    if (code === 'pool-mismatch') {
      const { accountPool, projectPool } = err.body as {
        accountPool?: unknown;
        projectPool?: unknown;
      };
      if (typeof accountPool === 'string' && typeof projectPool === 'string') {
        return `The account pool (${accountPool}) differs from the project pool (${projectPool}).`;
      }
    }
    if (code === 'pool-unreadable') {
      const state = (err.body as { state?: unknown }).state;
      if (state === 'malformed') {
        return 'The project\'s pool tag contains an invalid pool name. Fix or clear its file under ~/.cc-sessions/pools/ and try again.';
      }
    }
    if (typeof code === 'string') {
      const text = API_ERROR_TEXT[code];
      if (text !== undefined) return text;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * The linking standard's refusals (D-8147; `LINKING_REFUSALS`, `shared/linking.ts`) in the operator's words, one fixed
 * sentence per word; the box's own text never reaches the screen. A `Record`, so a word the list gains without a sentence
 * is a compile error. `apiErrorText` falls back to it, so the PR sheet, the workspace sheet and the Settings card say the
 * same sentence for the same word.
 */
export const LINKING_REFUSAL_TEXT: Readonly<Record<LinkingRefusal, string>> = {
  'bad-team-key': 'That is not a Linear team key. A team key starts with a capital letter and has up to 16 capital letters, digits or underscores, like KEY.',
  'bad-override': 'The server did not accept that visibility. Choose Automatic, Private or Public.',
  'no-project': 'The server does not know that project. Reload the list and try again.',
  'repo-public': 'This repository is public, so it takes no ticket id and no template pull request. Nothing was opened.',
  'repo-unmeasured': "Overlord has not read this repository's visibility yet. Try again in a few minutes.",
  'template-exists': 'This repository already has a pull request template. Nothing was opened.',
  'no-team-key': "Set this project's Linear team key first, then open the template pull request.",
  'tracker-id-public': 'This repository is public: remove the ticket id from the title and body. Link the ticket from Linear instead.',
  'ticket-slug-public': 'This repository is public, so a workspace name cannot be just a ticket id. Name the workspace in words.',
  'template-failed': 'The template pull request could not be opened. Nothing was changed. Try again.',
  'override-private-public': 'GitHub reads this repository as public, so it cannot be set to Private: a private rule would write ticket ids into a public repository. Choose Automatic or Public.',
  'team-unknown': 'That team and workspace pair is not in any connected Linear workspace. Choose a workspace that holds the key, or check the workspace key.',
  'team-set': 'This project already has a Linear team, so a suggestion is not needed.',
  'team-ambiguous': 'More than one connected Linear workspace has that team key. Choose the workspace, then link it.',
  'not-a-coordinator': 'Only a coordinator of a programme can suggest a Linear team. Nothing was recorded.',
};

/** The words the linking POST routes answer beside the fixed table (D-8147): not in `LINKING_REFUSAL_TEXT`, because
 *  `bad-request` belongs to the upload and kickoff translators, which read `apiErrorText`'s output as a key. The Settings
 *  card and the add-project sheet read them through `linkingErrorText`. */
export const LINKING_ROUTE_TEXT: Readonly<Record<'write-failed' | 'bad-request', string>> = {
  'write-failed': 'The server could not save that. Nothing was changed. Try again.',
  'bad-request': 'The server did not accept that request. Reload the page and try again.',
};

/** A linking route's failure in words: the route words first, then every other refusal's sentence. */
export const linkingErrorText = (err: unknown): string => refusalText(err, LINKING_ROUTE_TEXT) ?? apiErrorText(err);

/** The migration's own refusals (D-8186): `POST /api/projects/:project/hierarchy/migrate` answers `no-team-key`, `migration-in-flight`
 *  and `unreachable` (no readable Linear key serves the team, or its Linear owner is not measured; nothing was written). `no-team-key` is said here for the migration, not as the
 *  template sentence of `LINKING_REFUSAL_TEXT`, which names the template pull request. */
export const MIGRATE_REFUSAL_TEXT: Readonly<Record<'no-team-key' | 'migration-in-flight' | 'unreachable', string>> = {
  'no-team-key': "Set this project's Linear team key first, then reshape the team in Linear. Nothing was changed.",
  'migration-in-flight': 'Teams are reshaped one team at a time: another team\'s migration is still open, or this team is already migrated. Nothing was changed.',
  unreachable: 'Overlord could not find a readable Linear key for this team, or could not measure its Linear owner, so nothing was asked of Linear. Check the workspace in Settings, then try again.',
};
/** The migration's refusal in its fixed sentence, or null for a word that is not one of its own. */
export const migrateRefusalText = (err: unknown): string | null => refusalText(err, MIGRATE_REFUSAL_TEXT);

/** `POST /api/items/:id/linear`'s words that have no sentence above (D-8184, D-8186); its other refusals read `linkingErrorText`. On an
 *  item act `migration-in-flight` is Put back after the team's next migration started: refused for good (review 2892 A3). */
export const LINEAR_ITEM_REFUSAL_TEXT: Readonly<Record<'not-found' | 'migration-in-flight', string>> = {
  'not-found': 'The server does not know that item. Reload the page.',
  'migration-in-flight': 'The team\'s next migration has started, so this one can no longer be put back. Nothing was changed.',
};
/** The words an item act's refusal says the same for every act: `unreachable` is the owner's measurement failing on Hand and
 *  Return alike (nothing was changed; D-8186, D-8808); `not-open` is the ledger doors' own sentence (`LEDGER_REFUSAL_TEXT`), said once. */
const LINEAR_ITEM_ALL_ACTS_TEXT = (): Readonly<Record<string, string>> => ({
  ...LINEAR_ITEM_REFUSAL_TEXT,
  'not-open': LEDGER_REFUSAL_TEXT['not-open'],
  unreachable: 'The Linear owner could not be measured, so nothing was changed. Try again.',
});
/** The sentences only one act says, read through `refusalText` like the rest. Return's two owner refusals keep the map and the
 *  note (the item stays open); Hand's `no-linear-owner` stays in `LINKING_REFUSAL_TEXT`. */
const LINEAR_ITEM_ACT_TEXT: Readonly<Partial<Record<LinearItemAct, Readonly<Record<string, string>>>>> = {
  return: {
    'no-linear-owner': "This project has no Linear owner to return the map to, so the map and your note are kept. Name a Linear owner for the project, then return it again.",
    'team-ambiguous': 'More than one connected Linear workspace has this team key, so the map and your note are kept. Choose the project\'s workspace in Settings, then return it again.',
  },
};
/** An item act's refusal in words: the act's own sentences first, then the words every act shares, then the linking sentences. */
export const linearItemErrorText = (err: unknown, act: LinearItemAct): string =>
  refusalText(err, { ...LINEAR_ITEM_ALL_ACTS_TEXT(), ...(LINEAR_ITEM_ACT_TEXT[act] ?? {}) }) ?? linkingErrorText(err);

/** The sentences that name what the answer carries, keyed by word and read by `Object.hasOwn` (never a literal branch on a
 *  code). `null`: the answer did not carry it, so the fixed sentence above is what is said. */
const LINKING_NAMED_TEXT: Readonly<Record<string, (body: Record<string, unknown>) => string | null>> = {
  /** The PR sheet: "This repository is public: remove KEY-123 from the title and body. Link the ticket from Linear instead." */
  'tracker-id-public': (body) => {
    const ids = Array.isArray(body['ids']) ? body['ids'].filter((i): i is string => typeof i === 'string' && /^[A-Z][A-Z0-9_]{0,15}-\d{1,9}$/.test(i)) : [];
    if (ids.length === 0) return null;
    // The head branch carries the id (the workspace was named before the project was known to be public): no edit of the
    // sheet fixes it, so the sentence says what does.
    const unread = body['mode'] === 'unknown';
    if (body['in'] === 'branch') {
      if (unread) return `Overlord has not read this repository's visibility yet, and this workspace's branch carries ${ids.join(', ')}, so it will not open the pull request. Try again in a few minutes, or set the visibility in Settings.`;
      return `This repository is public and this workspace's branch is named for ${ids.join(', ')}, so Overlord will not open the pull request. Add a new workspace named in words and move the work there.`;
    }
    if (body['in'] === 'commits') {
      return `${unread ? "Overlord has not read this repository's visibility yet, and a" : 'This repository is public and a'} commit on this branch names ${ids.join(', ')}, so Overlord will not open the pull request. Reword that commit first.`;
    }
    if (unread) return `Overlord has not read this repository's visibility yet, so ${ids.join(', ')} stays out of the pull request. Try again in a few minutes, or set the visibility in Settings.`;
    return `This repository is public: remove ${ids.join(', ')} from the title and body. Link the ticket from Linear instead.`;
  },
};

/**
 * `POST /api/sessions/:id/kickoff`'s own refusals (wave-4 review, MINOR 3,
 * D-1120). The fourth per-surface map in this file, composed exactly as
 * `useAttachImage.ts` composes the upload one: `kickoffErrorText(apiErrorText(err))`.
 *
 * WHY IT IS NOT MORE ENTRIES IN `API_ERROR_TEXT`. Three of the five codes that
 * route can answer with are OWNED by `uploadErrorText`, which consumes
 * `apiErrorText`'s OUTPUT as a KEY — so a sentence there hands the upload
 * translator a sentence to look up instead of a code, and its own upload
 * wording is lost. The suite says so in both directions, for all three
 * translators. Everything `API_ERROR_TEXT` already turns into a sentence passes
 * through here untouched, because a sentence matches no key.
 *
 * These are the sentences a phone shows above a retry button, so each says what
 * the box actually established and, where the answer is terminal, stops short of
 * implying a retry will help. `unknown-session` in particular used to reach the
 * operator as a bare slug inside a sentence that ALSO asserted the session was
 * running — the exact fact the registry had just denied.
 */
const KICKOFF_ERROR_TEXT: Record<string, string> = {
  'unknown-session': 'That session is no longer in the registry — nothing can be queued for it.',
  'bad-session-id': 'That session id is not one this box will accept.',
  // NOT "did not arrive": since the shared kickoff verdict, this code also
  // answers a name that DID arrive and was refused on its shape or length, and
  // a blank title. The server sends a `detail` naming which; `kickoffErrorText`
  // is the fallback for when it does not.
  'bad-request': 'That program name or title was refused — check the name is letters, numbers, '
    + 'underscores or hyphens and within the length limit, and that the title is not blank.',
  oversize: 'That program title is too long to send as mail — shorten it and start again.',
};

export const kickoffErrorText = (text: string): string => KICKOFF_ERROR_TEXT[text] ?? text;

/** Wave 8 item C: the no-bundle refusal's words, with the tag when the caller knows it (a release or node row) and
 *  without a literal placeholder when it does not (a 409 answered to a sheet or a toast). ONE spelling:
 *  UPDATE_ERROR_TEXT['no-bundle'] is this with `null`. */
export function noBundleRollbackText(tag: string | null): string {
  const how = tag === null
    ? 'On the node itself, ccrc rollback --to with that tag flips to a kept copy if the node keeps one; otherwise ccrc update --to with that tag, plus --downgrade --allow-unsigned, installs it.'
    : `On the node itself, ccrc rollback --to ${tag} flips to a kept copy if the node keeps one; otherwise ccrc update --to ${tag} --downgrade --allow-unsigned installs it.`;
  return `The catalogue lists no provenance bundle for ${tag ?? 'that release'} and the node’s install is verified, so it is not sent from here: a verified node refuses to download a release without --allow-unsigned, which a one-tap never passes. ${how} Tap Refresh if a bundle was published since the last poll, or pick a newer release.`;
}

/**
 * The update routes' refusals (W2 Task 13's route table), the sixth code table
 * in this file (after SEND, SUBMIT, UPLOAD, API and KICKOFF) — and the first
 * that is read CODE-FIRST rather than composed after `apiErrorText`
 * (D-3302).
 *
 * WHY NOT `updateText(apiErrorText(err))`, the way `kickoffErrorText` composes.
 * Two of these words already have owners: `not-configured` is `API_ERROR_TEXT`'s
 * kickoff sentence ("does not run coordination — there is no mail store to
 * queue a kickoff into"), which is false on this surface, and `bad-request` is
 * the upload and kickoff tables'. Composed after `apiErrorText`, the update
 * screen would show the kickoff sentence; composed into it, every other surface
 * would show the update one. Read first, against its own keys, each surface
 * says its own thing — and `apiErrorText` is the floor only for a code this
 * table does not own. It consumes no translator's output and no translator
 * consumes its output, so the shadowing the mutual-exclusion suite guards
 * cannot arise here; `api.test.ts` pins the other direction, that the five
 * existing tables pass every update-only word through unchanged.
 *
 * Keyed by W2's union: a word W2 adds to `UpdateRouteError` is a compile error
 * here until it has a sentence. `unauthenticated` is excluded, because a 401
 * raises the login screen through `request()` before any sentence matters.
 * `rate-limited` claims a REQUEST, never a landed answer: the route answers it
 * inside the route's derived `REFRESH_MIN_INTERVAL_MS` of the poller's last
 * request (`lastRequestAt()`, D-3203), which a failed request and the
 * scheduled poll both set, so `lastOkAt` may still be null — and nothing says
 * "checked" while it is (spec §18).
 */
const UPDATE_ERROR_TEXT: Record<Exclude<UpdateRouteError, 'unauthenticated'> | 'waiting-for-fleet', string> = {
  'not-configured': 'This box has no update control plane — it runs without a coordination database.',
  'bad-tag': 'That is not a release tag this server accepts — tags look like v0.0.9, with no leading zeros.',
  'bad-request': 'The server refused the shape of that request — reload the screen and try again.',
  'unknown-scope': 'That node has no identity yet — it follows the fleet setting until an install gives it one.',
  'unknown-node': 'That node is no longer in the inventory.',
  superseded: 'That node was reinstalled under a new identity — reload to see it.',
  // Shown for three different callers — the ack route's own 409, an apply/rollback 409, and an `{all}` skip —
  // so this sentence must read true in all three, not only the one it was first written for.
  busy: 'That node is in the middle of a move — wait for it to settle, then try again.',
  'auto-needs-rollback-gate': 'Auto-install needs the rollback gate on every node, and at least one does not carry it yet.',
  'rate-limited': 'GitHub was asked too recently — try again in a few minutes.',
  'no-channel': 'A stored channel is one this build cannot read — choose the channel again.',
  'journal-unreadable': 'The server cannot read its intent journal — nothing was changed.',
  'journal-unwritable': 'The server cannot write its intent journal — nothing was changed.',
  'unknown-tag': 'That tag is not a release this node can move to — choose one from the release list.',
  'not-newer': 'That release is not newer than what that node runs, or than its floor after a rollback — use Roll back to move it there.',
  'refused-by-node': 'That node refused this release when it failed verification — acknowledge the node to clear the refusal first.',
  'stamp-unread': 'That node’s build stamp could not be read, so nothing can say whether the release is newer — nothing was requested.',
  'floor-unread': 'That node’s floor has not been measured yet, so nothing can say whether the release is above it — nothing was requested.',
  // False on macOS, where `--detach` never exists: corrected to name both readings rather than the one that
  // assumes a Linux box behind an old ccrc.
  'no-detach-cap': 'Overlord on that node predates the one-tap — update it once from its own shell — or it is macOS, which cannot be moved from here.',
  'no-rollback-cap': 'That node cannot roll back on request yet — update it once from its own shell.',
  'no-bundle': noBundleRollbackText(null),
  'agent-predates-update-op': 'That node’s agent predates the update op — update the node once by hand, then it can be moved from here.',
  // Programme wave 14, R15(b) (D-4268): names WHERE the remedy is. The operator read the earlier "acknowledge that
  // node" with the only Ack on another screen, labelled Ack, not "acknowledge".
  halted: 'An update failed or was reverted, and nothing moves until that node is acknowledged — tap Ack on it in the halt banner on the fleet screen, or on its row in Settings.',
  'no-previous': 'That node records no previous release to roll back to — pick a tag from the release list.',
  'no-desired': 'That node has no resolved release to install — choose a tag, or check its channel and pin.',
  // Never an HTTP 409 (the route answers it only through `{all: true}`'s per-node skip, never a single-node
  // move's own refusal) — a key `moveSkipText` needs that `updateErrorText`'s own table never looks up. The
  // skip holds EVERY non-fleet row (`dispatchRank` != 0) that is not itself halting — a server-role node and a
  // `role: null` one alike (a halting one is skipped `halted` first) — whenever a fleet row was itself skipped
  // busy or halted in the same call (D-3408).
  'waiting-for-fleet': 'Nothing was requested for that node — it is held behind a fleet node’s own move. Tap again once that node’s move settles or it is acknowledged.',
  // `satisfies` is what makes `moveSkipText`'s claim below true: the annotation above is keyed by
  // `UpdateRouteError`, which does not follow `MoveSkipWhy`, so without this a skip word added to `MoveSkipWhy`
  // alone would compile with no sentence. (`& Record<string, string>` keeps the extra keys legal.)
} satisfies Record<MoveSkipWhy, string> & Record<string, string>;

/** Operator-facing text for a failed update-route call: the code in
 *  `UPDATE_ERROR_TEXT` (OWN keys only — `Object.hasOwn`, so a body naming
 *  `toString` is not a code this table owns), else `apiErrorText`'s answer. */
export function updateErrorText(err: unknown): string {
  if (err instanceof ApiError && typeof err.body === 'object' && err.body !== null) {
    const code = (err.body as { error?: unknown }).error;
    if (typeof code === 'string' && Object.hasOwn(UPDATE_ERROR_TEXT, code)) {
      return UPDATE_ERROR_TEXT[code as keyof typeof UPDATE_ERROR_TEXT];
    }
  }
  return apiErrorText(err);
}

/** A raw wire word `UPDATE_ERROR_TEXT` has no sentence for, made printable rather than rendered raw — the same
 *  collapse `shared/agent-protocol.ts`'s `firstStderrLine` applies to a stderr line: every run outside printable
 *  ASCII (0x20–0x7E) becomes one space, the ends are trimmed, and the result is bounded so a long or hostile word
 *  cannot grow the sentence around it. */
function printableSkipWord(raw: string): string {
  const cleaned = raw.replace(/[^\x20-\x7e]+/g, ' ').trim();
  return (cleaned === '' ? '(blank)' : cleaned).slice(0, 40);
}

/** The sentence for a word `{all: true}`'s 202 skipped a node with (`MoveRequestAnswer.skipped`, programme wave 5).
 *  `MoveSkipWhy` is a subset of `UPDATE_ERROR_TEXT`'s keys, so this is the table's own sentence — the one a
 *  single-node 409 of the same word renders — and a MoveSkipWhy variant with no sentence is a compile error at
 *  `UPDATE_ERROR_TEXT`'s own definition.
 *
 *  Read with `Object.hasOwn`, never a bare index (review MINOR 2). The value arrives over the wire — additive
 *  discipline (README) means a CACHED OLDER PWA can face a NEWER server that skips for a word this build's
 *  `MoveSkipWhy` union does not carry — so `why`'s type also admits any string, the honest wire type. A bare
 *  `UPDATE_ERROR_TEXT[why]` would render the literal `"undefined"` for such a word, and would hand back the
 *  `Object.prototype` method itself for an inherited key such as `'toString'`; `hasOwn` refuses both, and the
 *  fallback names the raw word, made printable, rather than pretending nothing was skipped. */
export function moveSkipText(why: MoveSkipWhy | (string & {})): string {
  return Object.hasOwn(UPDATE_ERROR_TEXT, why)
    ? UPDATE_ERROR_TEXT[why as keyof typeof UPDATE_ERROR_TEXT]
    : `An update reason this build doesn't recognise (${printableSkipWord(why)}).`;
}

/**
 * ONE READER OF A REFUSAL CODE, against a table that owns it (ARCH-13b, #557). The code is `err.body.error` of an
 * `ApiError`, read with `Object.hasOwn` so a body naming `toString` is not a code any table owns. A code the table
 * does not own is `null`, never the raw code: the caller says what a refusal it cannot name looks like, which is how a
 * bare slug stops reaching a toast. Pair it with a `Record<Union, string>`, so a member the union gains without a
 * sentence is a compile error.
 */
export function refusalText<K extends string>(err: unknown, table: Readonly<Record<K, string>>): string | null {
  if (!(err instanceof ApiError) || typeof err.body !== 'object' || err.body === null) return null;
  const code = (err.body as { error?: unknown }).error;
  return typeof code === 'string' && Object.hasOwn(table, code) ? (table as Record<string, string>)[code]! : null;
}

/**
 * The Waiting on you routes' refusals (`POST /api/items/:id/tick` and `/dismiss`, and `GET /api/waiting`; desktop-polish
 * PL4, read by the item view and the list, PL5a) in the operator's words. Each is a refusal with the item unchanged, so
 * each sentence says what to do next, and `programme-unclaimed` names the abandon door for the open run and never says
 * "dismiss": an open run with no claimant refuses dismiss `programme-live` (review 1328 F2). Declared a `Record` over its
 * keys so a sentence cannot be dropped, and `pwa/test/item-view.test.tsx` holds the keys to the routes' own codes
 * (`LEDGER_ROUTE_REFUSALS`, `ITEM_MOVE_REFUSALS`), so a code a route gains is a red test until it has its sentence
 * (review 1359 F4); the code words themselves are `shared/refusal.ts`'s and `shared/ledgers.ts`'s.
 */
export const LEDGER_REFUSAL_TEXT: Readonly<Record<
  'programme-ended' | 'programme-unclaimed' | 'not-open' | 'duplicate' | 'programme-live' | 'use-secret-route'
  | 'not-a-secret-item' | 'bad-slot' | 'stored-not-ticked' | 'secret-not-one-line' | 'slot-busy' | 'secret-not-stored'
  | 'secrets-unreadable' | 'remove-failed' | 'secret-name-collides' | 'outside-doc-link' | 'bad-request' | 'too-large' | 'unknown-item' | 'not-big' | 'rank-changed' | 'goals-changed' | 'not-markable' | 'unknown-ask'
  | 'ask-unreadable' | 'not-configured' | 'pair-changed' | 'pair-not-rulable' | 'pair-unreadable'
  | 'lane-already' | 'switch-item-open' | 'actor-not-entrusted' | 'rebind-refused' | 'rebind-placeholder', string
>> = {
  'programme-ended': 'This programme has no open run, so no coordinator is waiting for this. Dismiss the item instead.',
  'programme-unclaimed': 'This programme has an open run, but no coordinator holds it, so nobody would see your tick. Abandon that run from the Runs screen first, or wait for a coordinator to take it.',
  'not-open': 'This item is not open any more: it was already marked done, or the coordinator closed it. The list will update.',
  'duplicate': 'An earlier reply for this item is still waiting for the coordinator, so a second one was not sent.',
  'programme-live': 'Dismiss is only for a programme with no open run, and this one still has one.',
  'use-secret-route': 'This item asks for a secret. A secret is given on its own panel, never by marking the item done.',
  // The secret's own route (plan PL6).
  'not-a-secret-item': 'This item does not ask for a secret.',
  'bad-slot': 'This item names a place for the secret that the box will not use. Ask the coordinator to raise it again.',
  'stored-not-ticked': 'The secret is stored, but the item was not marked done. Refresh and try again.',
  // The PL6 follow-up: one line (programme item 8), a slot still busy, and the stored secrets' read and Remove (item 9).
  'secret-not-one-line': 'A secret is one line. Take out the line break and save it again.',
  'slot-busy': 'An earlier save or removal of this secret has not finished yet, so nothing was done. Try again in a moment.',
  'secret-not-stored': 'No secret is stored there any more. The list will update.',
  'secrets-unreadable': 'The stored secrets of this programme could not be read on the box.',
  'remove-failed': "The box couldn't remove that secret, so it is still stored. Try again.",
  // A programme or slot name that differs from a stored one only by capital letters (review 1416 F3). The recourse is the
  // stored one's Remove, which also removes a programme folder it empties (review 1440 F2), or a hand removal on the box.
  'secret-name-collides': "A secret for this programme is already stored under a name spelled differently, only in capital letters, so nothing was saved. Remove that stored secret from its programme's Stored secrets (or from the box by hand), then save this one again.",
  // The raise route's word (desktop-polish PL10, D-7952): the coordinator's own refusal, said here in case one reaches the console.
  'outside-doc-link': 'That item linked a document outside the console, so it was not raised. A document link is its repository path, which opens in Docs.',
  'bad-request': `The server did not accept that answer. An answer is between 1 and ${ANSWER_MAX} characters; shorten it and try again.`,
  'too-large': 'That answer, with its note, is too long to send to the coordinator. Shorten it and try again.',
  'unknown-item': 'The server has no such item any more. The list will update.',
  // The Seen door (D-8126): only a big call can be marked Seen.
  'not-big': 'That call is not a big one, so there is nothing to mark as seen. The list will update.',
  // The portfolio's rank door (Overlord W1): the rank changed since this screen read it, in another tab or window.
  'rank-changed': 'The order of the programmes changed since this screen read it, so your order was not saved. Read it again and reorder.',
  'goals-changed': 'The goals changed since this screen showed them, so nothing was ratified. They have been read again: check them and ratify again.',
  // The answer-mark door (Overlord W1): the row left the operator's list, or carries no box.
  'not-markable': 'This row has left your list, so it cannot be marked any more. The list will update.',
  // Its ask arm (answer marks B): an ask the server no longer holds, or one this box could not read.
  'unknown-ask': 'This question is no longer on record, so it cannot be marked.',
  'ask-unreadable': 'This box could not read that question, so it was not marked. Try again.',
  'not-configured': 'This box has no coordination database, so there is no Waiting on you list here.',
  // The goal-conflict ruling door (Overlord W2 overlaps B): the pair moved on since this screen read it, it cannot be ruled,
  // or its stored row could not be read.
  'pair-changed': 'This conflict changed since this screen read it, so your ruling was not saved. It has been read again: check it and rule again.',
  'pair-not-rulable': 'This pair is not a goal conflict that can be ruled, so nothing was saved. The list will update.',
  'pair-unreadable': 'This pair is stored in a form this server cannot read, so your ruling was not saved. It cannot be ruled from here until that is fixed.',
  // Switch items (overlord wave 311): the two raise refusals are the coordinator's, said here in case one reaches the console;
  // the third is the tap's, for a caller the switch is not entrusted to.
  'lane-already': 'That Shadow lanes row already reads what the item asked for, so no switch item was raised.',
  'switch-item-open': 'Another open item already asks to switch that Shadow lanes row, so a second one was not raised.',
  'actor-not-entrusted': 'Only the operator, signed in to this console, can switch a Shadow lanes row from an item, so nothing was changed.',
  // The tick of a degraded renewal's item (D-9495, review A4): its programme could not follow the renewed session to its new
  // conversation, so the tick was refused and the item stays open.
  'rebind-refused': 'The renewed session\'s programme could not be moved to its new conversation, so this item was not marked done. Check that the session is running and is the same one that was renewed, then try again, or hand the programme over from its page.',
  // ...and when that programme is still a placeholder (review F2): a placeholder is not moved, and Hand over refuses it too.
  // No operator door files a programme (review G2), so the sentence names the one way to close the item: Dismiss, which the
  // item model admits only while the programme has no open run (`programme-live`).
  'rebind-placeholder': 'This item\'s programme is not filed yet, so it cannot be moved to the renewed session\'s new conversation, and this item was not marked done. Dismiss closes the item once the programme has no open run.',
};

/** The account gate's three refusals of a switch item's tap (`POST /api/items/:id/act`, overlord wave 311, review 4828 C), in
 *  the operator's words: the gate sends these codes with no detail, so the card reads this table first and never shows a code.
 *  Each refusal changed nothing. */
export const SWITCH_ITEM_GATE_TEXT: Readonly<Record<'auth-off' | 'unauthenticated' | 'insecure-origin', string>> = {
  'auth-off': 'Sign-in is off on this console, and a Shadow lanes row is switched from an item only by a signed-in operator. Nothing was changed.',
  'unauthenticated': 'Your sign-in has lapsed, so nothing was changed. Sign in again, then tap it again.',
  'insecure-origin': 'This console is not served over HTTPS, and a Shadow lanes row is switched from an item only over HTTPS. Nothing was changed.',
};

/** What a switch item's "Not now" says when the server did not answer: the item may or may not have closed. */
export const SWITCH_ITEM_DECLINE_UNANSWERED = 'The server did not answer, so the item may or may not have closed. The list will update.';

/**
 * The interrupt route's refusals (`InterruptRefusal`, each a 409 with zero keys pressed), in the one sentence the
 * session screen has always toasted for all three: from the operator's chair they are the same fact, nothing is
 * running that Escape would stop. `background-only` has its own, richer toast when its body carries a readable count
 * (`backgroundOnlyRefusal`); this sentence is what an unreadable one falls back to, exactly as before.
 */
export const INTERRUPT_REFUSAL_TEXT: Readonly<Record<InterruptRefusal, string>> = {
  'not-alive': "Claude isn't working right now — nothing to stop",
  'not-busy': "Claude isn't working right now — nothing to stop",
  'background-only': "Claude isn't working right now — nothing to stop",
};

/**
 * The background work a `background-only` refusal names (ARCH-13a, `backgroundOnlyRefusal`), as one clause with no
 * framing: "2 background tasks (workflow) are still running", or "a background shell or monitor is still running" when
 * the body carries no count. The session screen frames it with what Escape would not stop, the approval's Deny with
 * "the request already resolved"; the count-and-kinds wording has this one owner.
 */
export function backgroundTasksClause(bg: { count: number | null; kinds: string[] }): string {
  if (bg.count === null) return 'a background shell or monitor is still running';
  return `${bg.count} background ${bg.count === 1 ? 'task' : 'tasks'}`
    + `${bg.kinds.length > 0 ? ` (${bg.kinds.join(', ')})` : ''} ${bg.count === 1 ? 'is' : 'are'} still running`;
}

/**
 * The review cap's two routes (D-6910, D-6911) in words. `GET /api/coord/review-cap/:id` refuses with all four, its
 * `run-unreadable` when the store read fails (D-6912); `POST /api/coord/review-cap` with the other three. `LiftCapSheet`
 * reads both calls' failures through this table and then `apiErrorText`. Keyed by `Extract` from the server's refusal
 * union, so a word that leaves the union is a compile error; a word a route stops sending is not, and the route rows in
 * `run-routes.test.ts` pin what each one sends.
 */
export const REVIEW_CAP_REFUSAL_TEXT: Readonly<Record<Extract<RouteRefusal, 'bad-request' | 'not-found' | 'run-unreadable' | 'not-configured'>, string>> = {
  'bad-request': 'The server refused the run id.',
  'not-found': 'That run is not a work run, so it has no review cap to lift.',
  'run-unreadable': 'The server could not read that run just now.',
  'not-configured': 'This box has no coordination database, so there is no review cap here.',
};

/**
 * The coordinator's route door (`RunRouteRefuseCode`) in words. No screen renders these yet: the table exists so the
 * first one that does cannot ship a bare slug, and a code added to the union without a sentence is a compile error.
 */
export const RUN_ROUTE_REFUSAL_TEXT: Readonly<Record<RunRouteRefuseCode, string>> = {
  'no-session': 'That run has no session to change the model of.',
  'bad-session': 'That run names a session id this box will not accept.',
  'no-record': 'That session has no routing record yet, so there is nothing to change.',
  'unrouteable-record': 'That session\'s routing record holds a value the ladder does not know, so it is left alone.',
  'registry-unreadable': 'The session registry could not be read just now — try again in a moment.',
  'run-closed': 'That run is not in a state that can be re-routed.',
  ceiling: 'Already at the top of the ladder — nothing higher to move to.',
  floor: 'Already at the bottom of the ladder — nothing lower to move to.',
  'no-effort-rungs': 'That session runs a model with no effort setting — pick a model instead.',
  'fable-operator-only': 'That model is the operator\'s to select, not a coordinator\'s.',
};

/**
 * An ask answer's refusals (`AskRefuseCode`) in words, for the surfaces that answer a held question. Not rendered by
 * any screen yet (the sheets read `DIALOG_REFUSE_TEXT`, a different union); the table is the compile-time guard.
 */
export const ASK_REFUSE_TEXT: Readonly<Record<AskRefuseCode, string>> = {
  'not-alive': 'That session is not running.',
  'not-waiting': 'That session is not waiting on a question.',
  'stale-ask': 'That question has moved on — read the current one first.',
  'ask-mismatch': 'The answer does not match the question on screen.',
  'multi-question': 'That screen asks several questions at once and cannot be answered in one go.',
  range: 'That choice is outside the options offered.',
  multiselect: 'That question allows several choices — answer it as a set.',
  'duplicate-index': 'The same option was chosen twice.',
  'no-menu': 'There is no menu on screen to answer.',
  'menu-mismatch': 'The menu on screen is not the one this answer was written for.',
  'unknown-ask': 'No such question is held.',
  'not-held': 'That question is not held for an answer.',
  'ask-moved': 'The child repainted its question — read the current one and answer that.',
  'not-parent': 'Only the run\'s own coordinator can answer that question.',
  'child-unmeasurable': 'This box could not read the child, so nothing can say whether the question changed.',
  declined: 'That question was released by the coordinator, so it cannot be answered later.',
  'already-answered': 'That question was already answered.',
};

/**
 * The notification's words for the refusals `POST /api/sessions/:id/ask` can return (W7 C7e, D-7183; OA-C17 (a), D-7265),
 * moved from `public/push-sw.js`'s `REFUSAL` table byte for byte. The operator reads them with no app open and no way to
 * ask a follow-up question. `push-sw.js` is a classic script that cannot import this module, so its copy is a generated
 * region rendered from this table (`pwa/test/answerRegion.ts`) and held byte-equal by `push-sw.test.ts`.
 *
 * The set is the route's own union (`server/src/inject/ask.ts`), not a subset: `multiselect` and `duplicate-index`
 * cannot be produced by a one-index tap today, but they stay because the route owns that union and a future action shape
 * could send more than one index. An unlisted token falls back to the worker's generic sentence rather than showing the
 * operator a bare error code. It words some tokens differently from `ASK_REFUSE_TEXT` on purpose (`stale-ask` is "That
 * question is gone." here), and W7 changes neither.
 */
export const NOTIFICATION_REFUSAL_TEXT: Readonly<Record<string, string>> = {
  'stale-ask': 'That question is gone.',
  'not-waiting': 'The session has moved on.',
  'ask-mismatch': 'The question changed — open the session and read it.',
  'multi-question': 'This one asks more than one thing — open the session.',
  'multiselect': 'This one takes more than one answer — open the session.',
  'duplicate-index': 'That option was sent twice — open the session.',
  'range': 'That option is no longer there.',
  'no-menu': 'The question is no longer on screen.',
  'menu-mismatch': 'The terminal is showing something else now.',
  'not-alive': 'That session is no longer running.',
  'unknown-session': 'That session is gone.',
};

/**
 * The notification's words for W3 Q3f's door family's own refusal (W7 C7g, D-7185, D-7485), beside
 * `NOTIFICATION_REFUSAL_TEXT`, which stays as it was: on a `questions-v1` server the notification answers through
 * `POST /api/questions/session-<id>/answer`, which can also refuse `kind-mismatch` (an id or body of the other
 * principal's kind; the worker builds neither). `push-sw.js`'s generated region renders both tables into its one
 * `REFUSAL` lookup. Total over `shared/api.ts#QUESTION_DOOR_REFUSALS`.
 */
export const NOTIFICATION_QUESTION_DOOR_TEXT: Readonly<Record<QuestionDoorRefusal, string>> = {
  'kind-mismatch': "That answer didn't fit this session's question — open the session.",
};

/** An account-pool write's refusals (`SetAccountPoolsRefuseCode`) in words. No screen renders it yet. */
export const SET_ACCOUNT_POOLS_REFUSAL_TEXT: Readonly<Record<SetAccountPoolsRefuseCode, string>> = {
  'multi-pool-not-supported': 'An account can be in only one pool.',
};

/**
 * The test box connect routes' words (D-8166; `GET /api/testbox/admin`, `POST /api/testbox/admin/:sub`,
 * `POST /api/testbox/switch`), one fixed sentence per word and none naming a value. `testbox-admin-refused` carries a closed
 * `code` beside it, said through `TESTBOX_ADMIN_CODE_SENTENCE`; the word's own sentence is the floor for a code this build
 * does not know. `auth-off` and `insecure-origin` are the account gate's two dark answers: the card says sign-in is required
 * and draws no button. Keyed by the vocabulary the routes answer with, so a word gained without a sentence reads `null`
 * here and the card's own floor, never a bare slug.
 */
export const TESTBOX_ROUTE_TEXT: Readonly<Record<TestboxAdminRouteRefusal | 'auth-off' | 'insecure-origin' | 'unsupported' | 'unauthenticated' | 'outcome-unknown' | 'fleetFailed' | 'bad-request', string>> = {
  'testbox-admin-refused': 'The test box refused that.',
  'parity-required': TESTBOX_PARITY_REQUIRED_SENTENCE,
  'auth-off': 'Sign-in is off on this console, and connecting a test box needs it.',
  'insecure-origin': 'This console is not served over HTTPS, and connecting a test box needs it.',
  'unsupported': 'The fleet host is too old to connect a test box from here. Update it first.',
  'unauthenticated': 'Sign in again to go on.',
  'outcome-unknown': 'No answer came back in time, so it is not known whether that went through.',
  'fleetFailed': 'The fleet host could not do that just now.',
  'bad-request': 'The server did not accept that request. Reload the page and try again.',
};

/** The two words that mean the account gate is dark (`auth-off`, `insecure-origin`): the card draws no button for them. */
export const TESTBOX_GATE_DARK_TEXT: Readonly<Record<'auth-off' | 'insecure-origin', string>> = {
  'auth-off': TESTBOX_ROUTE_TEXT['auth-off'],
  'insecure-origin': TESTBOX_ROUTE_TEXT['insecure-origin'],
};

/** A failed test box call in its words, or `null` for a refusal this build does not name (the caller's floor speaks). The
 *  closed `code` of `testbox-admin-refused` wins over the word; both are read off the body, never branched on a literal. */
export function testboxRouteText(err: unknown): string | null {
  if (err instanceof ApiError && typeof err.body === 'object' && err.body !== null) {
    const body = err.body as { error?: unknown; code?: unknown; holder?: unknown };
    if (body.error === TESTBOX_ADMIN_ROUTE_REFUSALS[0] && typeof body.code === 'string') {
      const said = refusalText(new ApiError(err.status, { error: body.code }), TESTBOX_ADMIN_CODE_SENTENCE);
      // D-8899: a refusal that names the act holding the lock (the route sends one with `busy` alone) says which
      // act it is and the latest time it can end.
      const holder = readTestboxBusyHolder(body.holder);
      if (said !== null) return holder === null ? said : `${said} ${busyHolderSentence(holder)}`;
    }
  }
  return refusalText(err, TESTBOX_ROUTE_TEXT);
}

/**
 * The Overlord place's door refusals (Overlord W1 home B, Tasks 4 and 5; plan Global Constraints, "Refusals"): the ladder's
 * doors (rung, Pause, a latch's Clear), Start, Rebind and Restart, keyed by the words those doors answer (`OVERLORD_REFUSALS`
 * in `shared/refusal.ts`, and the shared `unavailable`, `not-found` and `auth-off`). `overlordRefusalText` reads
 * them, adding what the answer carries where the word names it; a word outside this table is drawn raw, the vocabulary plan's
 * rule for an older console, and never swallowed. `step-up-required` is not here: `useStepUp` shows the step for it.
 */
export const OVERLORD_PLACE_REFUSAL_TEXT: Readonly<Record<
  | 'capability-missing' | 'authority-rolled-back' | 'journal-unreadable' | 'unavailable' | 'overlord-exists' | 'overlord-single-account'
  | 'launch-profile-unmet' | 'overlord-sandbox-unmet' | 'overlord-body-alive' | 'overlord-attempt-pending' | 'auth-off' | 'not-found'
  | 'overlord-lanes-unarmed',
  string>> = {
  'capability-missing': 'This server does not advertise a capability word this needs, so nothing was changed.',
  'authority-rolled-back': "The Overlord's authority reads rolled back, so nothing was changed. Confirm the restore first.",
  'journal-unreadable': "The Overlord's authority journal could not record this, so nothing was changed.",
  unavailable: "The Overlord's state could not be read just now, so nothing was changed. Try again in a minute.",
  'overlord-exists': 'An Overlord is already running or starting, so a second one was not started.',
  'overlord-single-account': 'The Overlord needs at least two accounts that can serve it. Widen its account set.',
  'launch-profile-unmet': "The Overlord's launch profile is not engaged, so it was not started.",
  'overlord-sandbox-unmet': "The Overlord's sandbox check failed, so it was not started.",
  'overlord-body-alive': 'The Overlord session in place does not measure dead, so it was not replaced.',
  'overlord-attempt-pending': 'A start is already pending on the designation. Wait for it to go live or fail.',
  'auth-off': 'Sign-in must be on to start The Overlord.',
  'not-found': 'No Overlord is designated, so there is nothing to act on.',
  // overlord-v1's guard (call 1887): Start and a Rebind that starts a body, while a lane the body needs is not live; and Restart,
  // while the anchor slot is not live (call 1941).
  'overlord-lanes-unarmed': 'A lane The Overlord needs is not live, so it was not started. Set it live in Settings, on the Shadow lanes card.',
};

/** How a lane the refusal names reads, in the card's words (overlord-v1's guard): the server's three readings only. */
const LANE_READING_TEXT: Readonly<Record<string, string>> = { shadow: 'in shadow', gated: 'set live, but its gate is closed', unread: 'could not be read' };
/** The lanes an `overlord-lanes-unarmed` answer names, by the Shadow lanes card's own row names, or null when the answer's list
 *  is not one this console can read (the sentence is then drawn alone). */
function unarmedLanesText(b: Record<string, unknown>): string | null {
  if (!Array.isArray(b.lanes) || b.lanes.length === 0) return null;
  const parts: string[] = [];
  for (const x of b.lanes as unknown[]) {
    if (typeof x !== 'object' || x === null) return null;
    const { lane, reads } = x as Record<string, unknown>;
    if (!isLaneArmLane(lane) || typeof reads !== 'string' || !Object.hasOwn(LANE_READING_TEXT, reads)) return null;
    parts.push(`${LANE_ARM_TEXT.rows[lane].legend} (${LANE_READING_TEXT[reads]!})`);
  }
  return `Not live: ${parts.join(', ')}.`;
}

/** The place's Rebind refused `stale-designation`: the binding its forced call named has moved (home C). */
export const REBIND_MOVED_TEXT = 'The Overlord changed since you looked, so nothing was stopped. The page reads it again.';

/** The Overlord's doors, by the act the operator pressed (review 3998 M3): the place's, and Settings › Overlord's three
 *  designation doors (home C). A word whose sentence depends on the act reads it here. */
export type OverlordDoorAct = 'start' | 'rebind' | 'restart' | 'pause' | 'lower' | 'raise' | 'clear' | 'retire' | 'model' | 'account-set';

/** The words whose sentence names the act: `auth-off` refuses a door that asks the account gate while sign-in is off, and
 *  "to start the Overlord" is true of Start alone. Only the acts whose door asks the gate have a sentence (home C's carried
 *  4a): Pause and a lowered rung never do (the server asks sign-in only of a raise), so a word one of them never answers is
 *  drawn raw rather than claimed. Keyed by word and read by `Object.hasOwn`, never a literal branch. */
const OVERLORD_ACT_TEXT: Readonly<Record<string, Readonly<Partial<Record<OverlordDoorAct, string>>>>> = {
  'auth-off': {
    start: OVERLORD_PLACE_REFUSAL_TEXT['auth-off'],
    rebind: 'Sign-in must be on to rebind The Overlord.',
    restart: 'Sign-in must be on to restart The Overlord.',
    raise: "Sign-in must be on to raise The Overlord's rung.",
    clear: "Sign-in must be on to clear a latch of The Overlord's ladder.",
    retire: 'Sign-in must be on to retire The Overlord.',
    model: "Sign-in must be on to change The Overlord's model class.",
    'account-set': "Sign-in must be on to change The Overlord's account set.",
  },
  // A forced rebind whose pair (the session and term it was offered on) the designation no longer holds (home C, ruled calls
  // 1675 and 1685). Keyed by the act: the word is also the prompt route's and every write door's, whose screens say it their
  // own way, so no other act or screen draws this sentence; another act answered it is drawn raw.
  'stale-designation': { rebind: REBIND_MOVED_TEXT },
};

/** The words whose answer's `detail` is drawn beside the sentence (the plan: the authority words, `overlord-body-alive`'s
 *  `unmeasured`, and the ladder's `unavailable`). */
const OVERLORD_DETAIL_WORDS: ReadonlySet<string> = new Set(['authority-rolled-back', 'journal-unreadable', 'overlord-body-alive', 'unavailable']);

/** The words whose answer names one more fact, each with the sentence that adds it, or null when the answer lacks it. Keyed by
 *  word and read by `Object.hasOwn`, never a literal branch (the refusal-branch ratchet). */
const OVERLORD_NAMED_TEXT: Readonly<Record<string, (body: Record<string, unknown>) => string | null>> = {
  'capability-missing': (b) => (typeof b.needs === 'string' ? `It needs ${b.needs}.` : null),
  'overlord-single-account': (b) => (typeof b.count === 'number' ? `It counts ${b.count}.` : null),
  'overlord-lanes-unarmed': unarmedLanesText,
};

/** A failed Overlord door in words: its word's sentence, with the capability word a raise `needs`, the accounts counted, or the
 *  answer's detail where the word names one; a word whose sentence depends on the act (`OVERLORD_ACT_TEXT`) says the act that
 *  was refused; a word this build does not know is drawn raw; a failure with no word (a network failure, a timeout) is its
 *  message. */
export function overlordRefusalText(err: unknown, act: OverlordDoorAct): string {
  if (!(err instanceof ApiError) || typeof err.body !== 'object' || err.body === null) return err instanceof Error ? err.message : String(err);
  const body = err.body as Record<string, unknown>;
  const word = body.error;
  if (typeof word !== 'string') return err.message;
  if (Object.hasOwn(OVERLORD_ACT_TEXT, word)) return OVERLORD_ACT_TEXT[word]![act] ?? `Refused: ${word}`;
  const said = refusalText(err, OVERLORD_PLACE_REFUSAL_TEXT);
  if (said === null) return `Refused: ${word}`;
  const named = Object.hasOwn(OVERLORD_NAMED_TEXT, word) ? OVERLORD_NAMED_TEXT[word]!(body) : null;
  if (named !== null) return `${said} ${named}`;
  if (OVERLORD_DETAIL_WORDS.has(word) && typeof body.detail === 'string' && body.detail.length > 0) return `${said} (${body.detail})`;
  return said;
}

/**
 * Settings › Overlord's refusals (Overlord W1 home C, Tasks 8 and 9). The three designation doors (Retire, the model class, the
 * account set) read the place's table through `overlordRefusalText`, except `not-found`. That word means "no designation row"
 * only after the store has answered the designation (plan question 3): any unknown `/api` route also answers 404 `not-found`,
 * so before an answer it says the door did not answer. The backstop, the retention and a hold's Clear have their own words
 * here, with the server's detail drawn where it names the fault, and a word this build does not know is drawn raw.
 */
export type OverlordSettingsAct = 'retire' | 'model' | 'account-set' | 'backstop' | 'retention' | 'hold-clear'
  // Overlord W2 Settings: a decision-model row's moves (arm, off, Resume, Approve and its ceiling), the key's save and removal,
  // and the private-name list's upload (its Clear included).
  | 'decision-row' | 'decision-key' | 'decision-key-remove' | 'name-list';

/** The decision model's doors' own words (`shared/refusal.ts#DECISION_MODEL_REFUSALS`, eleven), one sentence each. Typed over the
 *  shared list, so a word it gains without a sentence is a compile error, and `decision-model-words.test.ts` holds the keys to the
 *  list both ways. A sentence never names a value the operator sent: the doors' details are their own fixed text. */
export const DECISION_MODEL_REFUSAL_TEXT: Readonly<Record<DecisionModelRefusal, string>> = {
  'decision-row-unknown': 'This server does not know that decision-model row, so nothing was changed.',
  'key-unset': 'Set the host and its key first, so nothing was changed.',
  'key-required': 'A new endpoint origin needs its key: type the key, then save again.',
  'private-state-host': 'This row carries your words, so it is never asked of a hosted model. Choose a local or zero-retention host first.',
  'line-not-admitted': "No admitted line stands for this row under today's host and model, so it cannot be armed yet. Leave it in shadow until one is admitted.",
  'canary-unmet': "The line's canary has not held, so the row cannot be armed on it yet.",
  'bad-ceiling': 'The server refused that ceiling, so nothing was saved.',
  'bad-endpoint': 'The server refused that endpoint, so nothing was saved.',
  'row-changed': 'This row changed since you read it. Look again, then try again.',
  'stored-not-applied': 'Only part of the change was written.',
  'removed-not-held': 'The key was removed, but the armed gates were not held. Remove it again.',
};

export const OVERLORD_SETTINGS_REFUSAL_TEXT = {
  'no-row': 'There is no Overlord designation row any more, so nothing was changed. The page reads it again.',
  'no-door': 'This server did not answer that door (not-found): it may be older than this console. Nothing was changed.',
  'no-hold': 'No hold stands on this account any more, so there was nothing to clear.',
  'bad-request': 'The server refused the value, so nothing was saved.',
  'write-failed': 'The server could not write it, so nothing was saved. Try again.',
  unavailable: 'It could not be read just now, so nothing was changed. Try again in a minute.',
  'not-configured': 'This server keeps no coordination database, so this setting is not kept here.',
  'retention-auth-off': 'Sign-in must be on to lower the response retention.',
  'decision-auth-off': 'Sign-in must be on to change the decision model.',
  'names-auth-off': 'Sign-in must be on to change the private-name list.',
  'key-bad-request': 'The server refused the host or the key, so nothing was saved.',
  'names-bad-request': 'The server refused the list, so nothing was uploaded.',
  'slot-busy': 'An earlier change has not finished yet, so nothing was done. Try again in a moment.',
  oversize: 'That is larger than the server takes, so nothing was sent.',
  'journal-refused': 'The authority journal could not record the change, so nothing was changed.',
} as const;

type DesignationSettingsAct = Extract<OverlordSettingsAct, OverlordDoorAct>;
const SETTINGS_DESIGNATION_ACTS: ReadonlySet<OverlordSettingsAct> = new Set<DesignationSettingsAct>(['retire', 'model', 'account-set']);
interface SettingsCtx { readonly act: OverlordSettingsAct; readonly answered: boolean; readonly detail: string | null }
const ST = OVERLORD_SETTINGS_REFUSAL_TEXT;
const withDetail = (said: string) => (c: SettingsCtx): string => (c.detail === null ? said : `${said} (${c.detail})`);
/** The designation doors' own words: only `not-found`, ruled by whether the store has answered. The rest are the place's. */
const DESIGNATION_SETTINGS_WORDS: Readonly<Record<string, (c: SettingsCtx) => string>> = {
  'not-found': (c) => (c.answered ? ST['no-row'] : ST['no-door']),
};
/** `auth-off` by the act that asked the account gate (home C's carried 4a: only an act whose door asks it has a sentence). */
const AUTH_OFF_BY_ACT: Readonly<Partial<Record<OverlordSettingsAct, string>>> = {
  retention: ST['retention-auth-off'],
  'decision-row': ST['decision-auth-off'], 'decision-key': ST['decision-auth-off'], 'decision-key-remove': ST['decision-auth-off'],
  'name-list': ST['names-auth-off'],
};
/** `bad-request` by the act: the key door and the list's upload have their own (ruling 5), every other door the shared one. */
const BAD_REQUEST_BY_ACT: Readonly<Partial<Record<OverlordSettingsAct, string>>> = {
  'decision-key': ST['key-bad-request'], 'name-list': ST['names-bad-request'],
};
/** The decision model's words whose answer's `detail` (the door's own fixed text) is drawn beside the sentence: `bad-ceiling`'s
 *  is the range (review 4139 F3), so the console never restates the bounds. */
const DECISION_DETAIL_WORDS: ReadonlySet<string> = new Set(['bad-endpoint', 'bad-ceiling', 'stored-not-applied', 'removed-not-held']);
const DECISION_SETTINGS_ACTS: ReadonlySet<OverlordSettingsAct> = new Set<OverlordSettingsAct>(['decision-row', 'decision-key', 'decision-key-remove']);
/** The backstop's, the retention's, a Clear's, the decision model's and the list's other words, each keyed by the word and read by
 *  `Object.hasOwn`. */
const OTHER_SETTINGS_WORDS: Readonly<Record<string, (c: SettingsCtx) => string | null>> = {
  'not-found': (c) => (c.act === 'hold-clear' ? ST['no-hold'] : ST['no-door']),
  'auth-off': (c) => AUTH_OFF_BY_ACT[c.act] ?? null,
  'bad-request': (c) => withDetail(BAD_REQUEST_BY_ACT[c.act] ?? ST['bad-request'])(c),
  'write-failed': withDetail(ST['write-failed']),
  unavailable: withDetail(ST.unavailable),
  'not-configured': () => ST['not-configured'],
  'slot-busy': () => ST['slot-busy'],
  oversize: () => ST.oversize,
  'authority-rolled-back': withDetail(ST['journal-refused']),
  'journal-unreadable': withDetail(ST['journal-refused']),
};

export function overlordSettingsRefusalText(err: unknown, act: OverlordSettingsAct, storeAnswered: boolean): string {
  const body = err instanceof ApiError && typeof err.body === 'object' && err.body !== null ? err.body as Record<string, unknown> : null;
  const word = body === null ? null : body.error;
  if (typeof word !== 'string') return err instanceof Error ? err.message : String(err);
  const ctx: SettingsCtx = { act, answered: storeAnswered, detail: typeof body!.detail === 'string' && body!.detail.length > 0 ? body!.detail : null };
  if (SETTINGS_DESIGNATION_ACTS.has(act)) {
    return Object.hasOwn(DESIGNATION_SETTINGS_WORDS, word) ? DESIGNATION_SETTINGS_WORDS[word]!(ctx) : overlordRefusalText(err, act as DesignationSettingsAct);
  }
  if (DECISION_SETTINGS_ACTS.has(act) && Object.hasOwn(DECISION_MODEL_REFUSAL_TEXT, word)) {
    const said = DECISION_MODEL_REFUSAL_TEXT[word as DecisionModelRefusal];
    return DECISION_DETAIL_WORDS.has(word) ? withDetail(said)(ctx) : said;
  }
  return (Object.hasOwn(OTHER_SETTINGS_WORDS, word) ? OTHER_SETTINGS_WORDS[word]!(ctx) : null) ?? `Refused: ${word}`;
}

/** An account fact's refusal (home C, Task 9), from its code only. An older fleet node's `ccrc account set` does not know the
 *  fact's flag and answers `unknown-argument`, which the door carries as `lane-act-refused` with that verb code: nothing was
 *  written. `outcome-unknown` is a result nobody measured, so the card reads the roster again. Every other word is the lane
 *  acts' own sentence (`laneActRefusal`). */
export const ACCOUNT_FACT_REFUSAL_TEXT = {
  older: 'This fleet node is older: update it to set this. Nothing was written.',
  unknown: 'The result was not measured, so it may or may not have been written. The roster is read again.',
} as const;
const ACCOUNT_FACT_WORDS: Readonly<Record<string, (body: Record<string, unknown>) => string | null>> = {
  'lane-act-refused': (b) => (b.verbCode === 'unknown-argument' ? ACCOUNT_FACT_REFUSAL_TEXT.older : null),
  'outcome-unknown': () => ACCOUNT_FACT_REFUSAL_TEXT.unknown,
};
export function accountFactRefusalText(err: unknown, lane: string): string {
  const body = err instanceof ApiError && typeof err.body === 'object' && err.body !== null ? err.body as Record<string, unknown> : null;
  const word = body === null ? null : body.error;
  const said = typeof word === 'string' && Object.hasOwn(ACCOUNT_FACT_WORDS, word) ? ACCOUNT_FACT_WORDS[word]!(body!) : null;
  return said ?? laneActRefusal('placement', lane, err);
}
