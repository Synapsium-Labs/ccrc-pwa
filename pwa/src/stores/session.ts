// Per-session zustand store: chat reducer over the `/ws/session/:id` stream
// plus optimistic prompt sends. The reducer (`applySessionMsg`) is pure and
// exported for unit tests; the store wraps it with connection wiring and the
// pending-send lifecycle.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import {
  composePrompt,
  VIEWER_REFRESH_MS,
  SECRET_MASK,
  type AskPairing,
  type ChatEvent,
  type Dialog,
  type HookAsk,
  type MailSummary,
  type SessionStatus,
  type SessionStreamMsg,
  type TaskItem,
} from '../../../shared/api';
import type {
  AgentHelperView, HelperFrameMembers, HelperReportAnswer, HelperReportRequest, HelpersUnmeasured, WorkflowView,
} from '../../../shared/workflows';
import type { OlderPageRequest } from '../../../shared/olderPage';
import { OLDER_GAP_WORDS } from '@overlord/ui';
import { api, ApiError, sendErrorText, type Api } from '../lib/api';
import { ReconnectingSocket, wsUrl } from '../lib/ws';
import { onOnline, onPageHidden, onPageVisible } from '../lib/pageClock';
import { isLocalDivider } from '../session/localDivider';
import { freshOf } from '../session/eventIdentity';
import {
  BUSY_PAUSE_MS, GAP_PREFIX, NO_PAGING, answerPaging, opensFresh, pagingAsked, pagingOfBacklog, pagingOfDrop, pagingOfRotated,
  prependPage, requestOf, retryDue, type OlderPaging,
} from '../session/olderPages';

/** A staged image handed to send(). The path is what the server/dispatch see;
 *  the preview URL is carried only so the optimistic bubble can render the
 *  same thumbnail the composer chip did. */
export interface PendingAttachment {
  path: string;
  previewUrl?: string;
}

export interface PendingSend {
  key: string;
  text: string;
  state: 'sending' | 'failed';
  /** The sentence shown under the failed bubble. */
  error?: string;
  /** The server's own refusal token behind `error`. The bubble branches on
   *  this, never on the sentence. */
  code?: string;
  /** The box row the server READ, whenever a 409 carried one. Two failures
   *  carry it and they mean opposite things: on `draft-present` it is the
   *  OTHER text, already in the box, that this send refused to clobber (the
   *  Composer sheet shows it); on `enter-ignored` it is OUR OWN text, proven
   *  sitting in the box after both Enters were swallowed — which is what `Send
   *  it` sends back as its correspondence claim, so the rescue can only ever
   *  submit the message this bubble is showing. */
  draft?: string;
  /** The server PROVED `draft` is the whole message currently in the box and
   *  that one Enter would send exactly it. Read off the 409 body by
   *  `failureOf`, and cleared by `retry`/`resolve` alongside `code`/`draft`,
   *  because a stale flag would offer a button for a box the server has not
   *  re-measured.
   *
   *  ABSENT = no `Send it` button, and that is the safe direction rather than
   *  a gap: it is what an older server sends, and it is what today's server
   *  sends on the arms whose `draft` is somebody else's words or a failed
   *  clear's FRAGMENT. `draft` alone cannot carry this — it means three
   *  different things across the failure arms — which is why the flag is a
   *  separate field and not a synonym for a `code`. */
  submittable?: boolean;
  /** Remembered so retry() repeats the original call. */
  replaceDraft?: boolean;
  /** Staged images sent alongside text. Object-URL ownership lives here from
   *  send() until this pending is confirmed or explicitly abandoned (discard). */
  attachments?: PendingAttachment[];
  /** The API accepted this send and the session has not echoed it back yet —
   *  which is the ordinary fate of a message typed while the session is busy:
   *  the pane QUEUES it ("Press up to edit queued messages") and echoes it only
   *  when it gets to it.
   *
   *  A FLAG, NOT A STATE, deliberately. `ChatList`'s `PendingBubble` branches
   *  `state === 'sending'` against everything else, and everything else renders
   *  as the red "not sent" failure — so a third state token would paint a
   *  perfectly healthy queued message as an error. The renderer needs no change
   *  to stay correct today, and showing "queued" instead of "sending" is one
   *  line in it whenever that file is next open. */
  queued?: boolean;
  /** D-4952. The newest TRANSCRIPT timestamp this store held when the operator
   *  pressed send, in epoch ms: the BOX's clock, read off the events already
   *  on screen, never the phone's. Only an event strictly newer than this can
   *  be this message's echo (`isFresh`).
   *
   *  Stamped at `send()`, and RAISED at each re-send (`retry`/`resolve`) to the
   *  newest event on screen then, never lowered (`reSendBar`). What this
   *  excludes is history the operator had already been shown when they sent —
   *  which is what a backlog replays.
   *
   *  It is what THIS STORE had seen, not what the box had written: a screen
   *  that was stale at the send (the socket down, the backlog not yet in)
   *  admits a same-text message written in the gap, and that clears the bubble
   *  early — `main`'s behaviour, and the message itself still shows once it is
   *  delivered.
   *
   *  ABSENT when nothing from the transcript was on screen yet (before the
   *  first backlog, or right after a `rotated`): then there is no bar, and any
   *  matching event clears the bubble, exactly as before the field existed. */
  sentAfter?: number;
}

export interface SessionState {
  /** Each event once, by everything the parser gives it (`session/eventIdentity.ts`), oldest first: an older page's rows
   *  (desktop polish wave 175) before the backlog's, the live rows after. */
  events: ChatEvent[];
  offset: number;
  uuid: string | null;
  status: SessionStatus | null;
  statusUpdatedAt: number | null;
  dialog: Dialog | null;
  /** The hook-sourced envelope (`session-hook.sh` via the `ask`/`ask_cleared`
   *  stream frames) — see DialogSheet's header comment for the full
   *  rationale and how it relates to (and takes display priority over)
   *  `dialog` above. */
  ask: HookAsk | null;
  /** D-6325: has an `ask` or `ask_cleared` frame arrived on THIS connection? `ask` above survives a dropped socket
   *  (the automatic reconnect never calls `disconnect()`), so by itself it cannot tell "no envelope" from "not yet
   *  told": an ask surface treats the stream as `none` until this reads true (`askLive.ts`'s `askSource`). It is the
   *  surface's LIVENESS: false when the store is created, the moment the socket is anything but open (the drop, and
   *  every reconnect attempt, so before any open) and on `disconnect()`; a dialog frame never sets it. `dialog` falls
   *  with it at the drop, so a menu kept from before it is never read as current. While it is false the sheet that was
   *  showing stays up, read-only, and sends nothing (`the-ask-holds-through-a-reconnect`). Per connection, never
   *  persisted. */
  askFrameSeen: boolean;
  /** D-7184 (W7 Task C7f; ARCH-58's PWA half): which of the shown questions the pane is painting, as the server paired
   *  it (`AskPairing`), read off the frames and never computed here. ONE rule, the server's own
   *  (`server/src/sessionws.ts#paired`): every `ask`, `dialog` and `ask_cleared` frame replaces it with its own `pairing`,
   *  a frame without the field clearing it (D-7211: an `ask_cleared` carries the transcript copy's); a `dialog_cleared`
   *  frame and the socket leaving `open` clear it. So it is only ever the pairing the last frame carried, for the dialog
   *  the store holds, never an older frame's beside a newer dialog. The one writer that is not a frame is
   *  `applyAnswered` (D-7220), which clears it with every new dialog it writes (D-7367: not the one it holds). Null: no
   *  pairing (the sheet's unpaired view with a dialog, its constant unplaced view without one, D-7213). */
  pairing: AskPairing | null;
  /** R69: the client-side LIFECYCLE generation of the ask: a count, starting at 0, that the reducer raises one frame at a
   *  time (so a clear inside a batch of frames is counted whatever React batches) in exactly two cases:
   *  - an `ask_cleared` frame while the store HOLDS an envelope (`ask` not null): the hook ended its ask. With none held it
   *    clears nothing: it is a connection's first statement, which the server sends whenever there is no envelope;
   *  - a `dialog_cleared` frame while NO envelope is held: without the hook's envelope the pane's menu is all there is of
   *    the ask, so its vanishing ends it. For a hooked ask the hook is the lifecycle authority, and a poll that sees no
   *    menu for one tick does not end it.
   *  Nothing else moves it: not `ask`, `dialog` or `rotated`, and not the socket leaving `open` (`onState` lowers `dialog`
   *  with no frame). So a reconnect keeps the count, except when the store held an envelope that the new connection's
   *  first `ask_cleared` then clears. That frame, with an envelope held, means the server stated no envelope at that
   *  moment: the ask ended during the drop, OR the server flapped (a failed hook-state read, or an aged-envelope keep
   *  decision restarting). Either releases the keys, the safe direction. It is a lifecycle count, not a content
   *  identity and not an ask id: the keyboard's engagement (`DialogSheet`'s `askIdentity`) joins it to the envelope's
   *  content, so a clear plus a byte-identical ask is a new ask. Nothing persists it: no stored or offline state carries it,
   *  though the in-memory `SessionSnapshot` the reducer works on does, and a new store starts at 0. */
  askEpoch: number;
  tasks: TaskItem[]; // the session's task list, as the TUI's widget shows it
  /** D-5372: the tasks frame's `touchedAt` (newest task file mtime, epoch ms);
   *  absent when the frame carried none. Replaced with every tasks frame. */
  tasksTouchedAt?: number;
  /** D-5560: the workflows frame's rows — running, and finished inside Claude
   *  Code's 30 s — replaced wholesale like `tasks`. */
  workflows: WorkflowView[];
  /** The workflows frame said its rows could not be re-read (`unreadable`). */
  workflowsUnreadable: boolean;
  /** Session helpers H1b (D-8862): the same frame's Agent helper rows, why a helper's state was left out, and whether the
   *  helper tier rotated, each as the frame stated it, replaced wholesale with every frame; none when an older server's
   *  frame carries none. The store decides nothing about them; H2 draws them. */
  agents: AgentHelperView[];
  agentsUnmeasured: HelpersUnmeasured | null;
  readEvery: NonNullable<HelperFrameMembers['readEvery']> | null;
  /** H2 (D-8872): the server's answers to `helper-report` requests, by agent id, as stated (`report: null` is an answer that
   *  it holds none). An id with no entry has had no answer: an older server never gives one. Each answer is kept with the
   *  end its row had when it came (`end`), and only while the frame still draws that row with `hasReport` at that same end:
   *  a helper continued and ended again never shows its earlier report (review 3072 F2). Every reset site clears them
   *  with the rows. */
  reports: Readonly<Record<string, HelperReport>>;
  /** Outstanding mail for THIS session — queued or delivered, never acked or
   *  rejected (the server filters, `sessionws.ts`'s `checkMail`). Replaced
   *  wholesale like `tasks`, because the frame is a statement about the
   *  present and these streams never queue (`lib/ws.ts:12-17`). */
  mail: MailSummary[];
  missingFile: string | null; // backlog missing:true → the attempted transcript path
  /** The transcript `offset` above was taken in — kept from EVERY backlog,
   *  found or missing, and echoed back as `?sinceFile=` on reconnect (§5.3).
   *
   *  Not the same field as `missingFile` next door and not derivable from it:
   *  that one is gated on `missing:true` and exists to name a path in a
   *  banner, this one is the address half of a resume. Since the ladder
   *  (§5.1) one uuid can resolve to SEVERAL files, so a bare `uuid:offset`
   *  resume is a byte offset with no file attached — the server honours it
   *  against whatever it resolves to now, which after a swap carried the
   *  transcript elsewhere is a different file. `null` only before the first
   *  backlog and immediately after a `rotated`; the server reads a missing
   *  echo as an older client and falls back to today's uuid-only resume. */
  file: string | null;
  /** The OTHER account this transcript was read from — set only when the
   *  resolver answered at its foreign-glob rung (§5.1 rung 6). Null on every
   *  ordinary session, which is what "own account" looks like on the wire. */
  strandedAccount: string | null;
  /** Whether the resolver finished looking. False means a rung was SKIPPED
   *  because the fleet host could not be read — rule (b): an unmeasured
   *  absence is a different fact from a measured one, and collapsing them
   *  would reproduce this whole spec's defect one seam further out. Absent on
   *  the wire reads as `true`: every pre-ladder server did complete its
   *  (shorter) search. */
  searchComplete: boolean;
  /** Whether the transcript itself was MEASURED. False means the server's
   *  stat (or, since the body read is measured too, its read) failed for a
   *  reason that is not a proven ENOENT — rule (b) again, one seam further
   *  in than `searchComplete`: the search may well have finished and still
   *  have measured nothing. Absent on the wire reads as `true`: every
   *  pre-field server did stat the file. */
  fileMeasured: boolean;
  pending: PendingSend[]; // optimistic sends
  conn: 'connecting' | 'open' | 'down';
  /** Desktop polish wave 175: older chat pages on this stream (`session/olderPages.ts`): the continuation in hand, the
   *  request outstanding, and what the top of the chat says. Display only: nothing else in this store reads it. */
  older: OlderPaging;
  apply(msg: SessionStreamMsg): void;
  /** Decision `ask-answer-returns-next-screen`: the screen an answer route says the pane moved to (`DialogAnswered`'s
   *  `next`), applied by the sheet that sent the answer. It replaces `dialog` only while the store still holds the
   *  screen that was answered (`answeredId`), or no screen at all: a frame the stream delivered since is newer, and
   *  wins. A no-menu poll that cleared `dialog` before the answer came back is exactly what it overrides (the
   *  2026-10-16 report). `next: null` clears it, as `dialog_cleared` would.
   *  D-7220: whenever it writes a dialog it clears `pairing` in the same `set`, since the reply carries none and the
   *  `dialog` frame that pairs `next` travels on the socket, unordered with the reply; when it writes nothing (a frame
   *  delivered a newer dialog first) the pairing stays, the frame's. D-7367: a `next` with the id of the dialog the
   *  store holds is the same screen, which the stream sends no frame for, so its pairing stays too. */
  applyAnswered(answeredId: string, next: Dialog | null): void;
  connect(): void;
  disconnect(): void;
  send(text: string, opts?: { replaceDraft?: boolean; attachments?: PendingAttachment[] }): Promise<void>;
  retry(key: string): void;
  /** Re-send a pending in place after a draft conflict — same record, so the
   *  attachments and their preview URLs survive. */
  resolve(key: string, text: string, opts: { replaceDraft: boolean }): void;
  discard(key: string): void;
  /** H2 (D-8872): ask the server for one finished helper's report over the session socket. The store owns the ask: it
   *  sends once per id and end on one stream, records no ask that did not go (the socket was not open), and forgets every
   *  ask at each stream's first `workflows` frame (the server answers nothing before its first reading), so a row that
   *  still has no answer asks again (review 3072 F4). The answer arrives as a `helper-report` frame. */
  requestHelperReport(id: string): void;
  /** Desktop polish wave 175: ask for the page of chat records before the oldest one shown, when one can be asked: a
   *  continuation in hand, no request outstanding, and the socket open. One request at a time; the answer arrives as an
   *  `older-page` frame. */
  loadOlder(): void;
}

/** One answer to a `helper-report` request, as the store keeps it, with the end of the row it answered for. */
export type HelperReport = Pick<HelperReportAnswer, 'report' | 'cut'> & { readonly end: number | null };

export type SessionSnapshot = Pick<
  SessionState,
  'events' | 'offset' | 'uuid' | 'status' | 'statusUpdatedAt' | 'dialog' | 'ask' | 'tasks' | 'tasksTouchedAt' | 'mail'
> & {
  /** D-6325. Optional HERE only, like `workflows`: `snapshotOf` always carries it, and a snapshot built without it (the
   *  reducer's own suites) reads as false. */
  askFrameSeen?: boolean;
  /** R69. Optional HERE only, as `askFrameSeen`: `snapshotOf` always carries it, and a snapshot built without it reads 0. */
  askEpoch?: number;
  /** D-7184. Optional HERE only, as `askFrameSeen`: `snapshotOf` always carries it, and a snapshot built without it
   *  reads as none. */
  pairing?: AskPairing | null;
  /** D-5560. Optional HERE only: `snapshotOf` always carries both, and a
   *  snapshot built without them (the reducer's own suites) reads as no rows. */
  workflows?: WorkflowView[];
  workflowsUnreadable?: boolean;
  /** H1b. Optional HERE only, as `workflows`: `snapshotOf` always carries all three, and a snapshot built without them
   *  reads as none. */
  agents?: AgentHelperView[];
  agentsUnmeasured?: HelpersUnmeasured | null;
  readEvery?: NonNullable<HelperFrameMembers['readEvery']> | null;
  /** H2. Optional HERE only, as `agents`: `snapshotOf` always carries it, and a snapshot built without it reads as none. */
  reports?: Readonly<Record<string, HelperReport>>;
  /** Wave 175. Optional HERE only, as `agents`: `snapshotOf` always carries it, and a snapshot built without it reads as
   *  no paging. */
  older?: OlderPaging;
  missingFile: string | null;
  strandedAccount: string | null;
  searchComplete: boolean;
  fileMeasured: boolean;
  file: string | null;
};

// Locally minted system dividers (rotation markers, notices) — uuid-prefixed so
// the reducer can tell them apart from transcript events.
let localSeq = 0;
const localDivider = (text: string): ChatEvent => {
  localSeq += 1;
  return { kind: 'system', uuid: `local-${localSeq}`, ts: new Date().toISOString(), text };
};

/** Append `incoming` to `existing`, skipping events already present (`eventIdentity.ts`, one rule for a live frame and an
 *  older page). */
function dedupeAppend(existing: ChatEvent[], incoming: ChatEvent[]): ChatEvent[] {
  const fresh = freshOf(existing, incoming);
  return fresh.length === 0 ? existing : [...existing, ...fresh];
}

/** Wave 175: the marker an older page leaves where it skipped a record, a local row the list draws as `OlderGap`. Its time
 *  is the row it sits above, so it draws no time divider of its own (`olderPages.ts#prependPage`). */
const gapMarker = (ts: string): ChatEvent => {
  localSeq += 1;
  return { kind: 'system', uuid: `${GAP_PREFIX}${localSeq}`, ts, text: OLDER_GAP_WORDS };
};

/** Both files known and equal: the same session dir (D-5560). */
const sameTranscript = (was: string | null | undefined, now: string | null | undefined): boolean =>
  typeof was === 'string' && was !== '' && was === now;

/** D-5560: the helper rows belong to the session dir (the transcript path minus `.jsonl`), so a backlog onto ANOTHER transcript
 *  resets them; a reconnect, or a rotation in place, onto the same one keeps them. One decision, read by the reducer (the rows)
 *  and by the store (the asks with them), so the two cannot disagree (session helpers HF2, D-8877; review 3123 F14). */
const resetsHelpers = (file: string | null | undefined, msg: SessionStreamMsg): boolean =>
  msg.type === 'backlog' && !sameTranscript(file, msg.file);

/** H1b (D-8862): the helper members as none, fresh each time, where every reset site clears them with the workflow rows. */
const noHelpers = (): Pick<SessionState, 'agents' | 'agentsUnmeasured' | 'readEvery' | 'reports'> =>
  ({ agents: [], agentsUnmeasured: null, readEvery: null, reports: {} });

/** H2: the answers kept for the rows a frame still draws with a report at the end each answer came for; a row that left,
 *  lost its report or moved to another end takes its answer with it (review 3072 F2). */
const reportsFor = (reports: SessionSnapshot['reports'], agents: readonly AgentHelperView[]): Record<string, HelperReport> =>
  Object.fromEntries(agents.flatMap((a) => {
    const r = reports?.[a.id];
    return r !== undefined && a.hasReport && r.end === a.endedAt ? [[a.id, r]] : [];
  }));

/** Pure reducer over the session stream — one message in, next snapshot out. */
export function applySessionMsg(s: SessionSnapshot, msg: SessionStreamMsg): SessionSnapshot {
  switch (msg.type) {
    case 'backlog': {
      // A rotation leaves only local divider(s) behind; the follow-up backlog
      // for the same uuid keeps them on top so "Session context reset" survives.
      const keep =
        msg.uuid === s.uuid && s.events.length > 0 && s.events.every(isLocalDivider)
          ? s.events
          : [];
      return {
        ...s,
        events: [...keep, ...msg.events],
        uuid: msg.uuid,
        offset: msg.offset,
        // D-5560: the rows belong to the session dir — the transcript path
        // minus `.jsonl` — so a backlog onto ANOTHER transcript drops them. A
        // reconnect (or a rotation in place) onto the same one keeps them
        // until the server's restated frame replaces them: clearing there
        // unmounted the strip, collapsed it and jumped the conversation on
        // every foregrounding of the PWA.
        ...(resetsHelpers(s.file, msg) ? { workflows: [], workflowsUnreadable: false, ...noHelpers() } : {}),
        missingFile: msg.missing ? msg.file : null,
        // Unconditional, where `missingFile` above is gated: the file is the
        // address this `offset` is measured in, and a reconnect has to echo
        // it back (`connect()`'s `sinceFile`). `?? null` because this frame
        // is CAST, not revived (`ReconnectingSocket`'s `onMessage`) — the
        // same reason every other read on this path carries one.
        file: msg.file ?? null,
        // Wire names are `foreignAccount`/`searchComplete` (shared/api.ts's
        // `backlog` frame) — the store keeps `strandedAccount` as its own
        // name for the same fact (D4, §5.2), so `msg.foreignAccount` is the
        // one place the rename happens.
        strandedAccount: msg.foreignAccount ?? null,
        searchComplete: msg.searchComplete ?? true,
        fileMeasured: msg.fileMeasured ?? true,
        // Wave 175: paging starts again from this backlog's continuation, and a request outstanding is voided.
        older: pagingOfBacklog(s.older ?? NO_PAGING, msg.older),
      };
    }
    case 'events':
      return {
        ...s,
        events: dedupeAppend(s.events, msg.events),
        uuid: msg.uuid,
        offset: msg.offset,
      };
    case 'status':
      return { ...s, status: msg.status, statusUpdatedAt: msg.statusUpdatedAt };
    // D-7184: `pairing` follows the server's attach rule (`sessionws.ts#paired`): each of `dialog`, `ask` and
    // `ask_cleared` replaces it with its own, absent clearing it; `dialog_cleared` carries none.
    case 'dialog':
      return { ...s, dialog: msg.dialog, pairing: msg.pairing ?? null };
    case 'dialog_cleared':
      return { ...s, dialog: null, pairing: null, askEpoch: (s.askEpoch ?? 0) + (s.ask === null ? 1 : 0) };
    case 'tasks':
      return { ...s, tasks: msg.tasks, tasksTouchedAt: msg.touchedAt };
    case 'workflows':
      // H1b: the helper members are the same frame's, one reader each; an absent member is none.
      return {
        ...s, workflows: msg.workflows, workflowsUnreadable: msg.unreadable === true,
        agents: msg.agents ?? [], agentsUnmeasured: msg.agentsUnmeasured ?? null, readEvery: msg.readEvery ?? null,
        reports: reportsFor(s.reports, msg.agents ?? []),
      };
    // H2 (D-8872): the answer to one `helper-report` request, applied as stated, by id, for the row's end now; an answer
    // for a row the frame does not draw with a report is for no row and is not kept (review 3072 F2).
    case 'helper-report': {
      const row = (s.agents ?? []).find((a) => a.id === msg.id && a.hasReport);
      if (row === undefined) return s;
      return { ...s, reports: { ...s.reports, [msg.id]: { report: msg.report, cut: msg.cut, end: row.endedAt } } };
    }
    // Build 7 Task 6: the session's own outstanding mail, one row above the
    // plan (`@overlord/ui` mail-strip.tsx). Same replace-wholesale rule as `tasks`
    // just above.
    case 'mail':
      return { ...s, mail: msg.mail };
    // The hook-sourced envelope (Task 8, PR C). Its own `_cleared` message
    // (and the store's initial state) null it out, as `dialog_cleared` does
    // `dialog` above — `rotated` below touches events/uuid/offset only,
    // because a transcript switch does not itself mean a live menu (or the
    // hook's envelope for one) went away. One difference since D-6325: the
    // socket leaving `open` also lowers `dialog` (`onState`), and never `ask`,
    // which stays for the held surface while `askFrameSeen` says this
    // connection has not spoken about it.
    // Either frame is this connection's statement about the envelope, so either sets `askFrameSeen` (D-6325).
    case 'ask':
      return { ...s, ask: msg.ask, askFrameSeen: true, pairing: msg.pairing ?? null };
    case 'ask_cleared':
      return {
        ...s, ask: null, askFrameSeen: true, pairing: msg.pairing ?? null, askEpoch: (s.askEpoch ?? 0) + (s.ask === null ? 0 : 1),
      };
    case 'rotated':
      // FIVE transcript facts die with the transcript (final review, Minor 6;
      // `fileMeasured` joined them with the measured-read completion) — only
      // `events`/`uuid`/`offset` were reset here, so a rotation left
      // `strandedAccount` still naming the account the PREVIOUS file was
      // stranded under and `searchComplete` still reporting the PREVIOUS
      // search. The server normally follows `rotated` with a backlog on the
      // next statement, so it is usually a one-frame window — but that send
      // can fail and the socket can die between the two frames, and a banner
      // that outlives its cause reads as a statement about what is on screen
      // now. `missingFile` (the can't-find banner's path) and `file` (the
      // resume echo) go with them for the same reason; carrying `file`
      // forward in particular would echo a path belonging to the OLD uuid.
      // Every one of the five is re-stated by the backlog that follows.
      return {
        ...s,
        events: [localDivider('Session context reset')],
        uuid: msg.uuid,
        offset: 0,
        file: null,
        missingFile: null,
        strandedAccount: null,
        searchComplete: true,
        fileMeasured: true,
        older: pagingOfRotated(s.older ?? NO_PAGING),
      };
    case 'notice':
      return { ...s, events: [...s.events, localDivider(msg.message)] };
    // The heartbeat belongs to the socket (the watchdog in `lib/ws.ts` reads it); the store keeps its state.
    case 'beat':
      return s;
    // Desktop polish wave 175: an older page's answer. Display only: it prepends rows and moves the paging, and nothing
    // else (no question, approval, helper fact, status or pending send reads it).
    case 'older-page': {
      const { paging, page } = answerPaging(s.older ?? NO_PAGING, msg);
      if (page === null) return { ...s, older: paging };
      const events = prependPage(s.events, page, gapMarker);
      return { ...s, events, older: { ...paging, rows: paging.rows + events.length - s.events.length } };
    }
    default:
      // Two guarantees, not one. `satisfies never` keeps the compile-time
      // exhaustiveness this switch had before this arm existed: add a
      // variant to SessionStreamMsg and forget it here, and `tsc` fails
      // right at this line instead of silently compiling a build that drops
      // the frame. The `return s` beneath it is the runtime answer to a
      // DIFFERENT skew — an already-built old client meeting a newer
      // server's frame it was never compiled to know about. Shrug, not
      // corrupt: the snapshot comes back exactly as it went in, rather than
      // the `undefined` an unhandled case would return into the store.
      msg satisfies never;
      return s;
  }
}

const snapshotOf = (s: SessionState): SessionSnapshot => ({
  events: s.events,
  offset: s.offset,
  uuid: s.uuid,
  status: s.status,
  statusUpdatedAt: s.statusUpdatedAt,
  dialog: s.dialog,
  ask: s.ask,
  askFrameSeen: s.askFrameSeen,
  askEpoch: s.askEpoch,
  pairing: s.pairing,
  tasks: s.tasks,
  tasksTouchedAt: s.tasksTouchedAt,
  workflows: s.workflows,
  workflowsUnreadable: s.workflowsUnreadable,
  agents: s.agents,
  agentsUnmeasured: s.agentsUnmeasured,
  readEvery: s.readEvery,
  reports: s.reports,
  older: s.older,
  mail: s.mail,
  missingFile: s.missingFile,
  strandedAccount: s.strandedAccount,
  searchComplete: s.searchComplete,
  fileMeasured: s.fileMeasured,
  file: s.file,
});

/** Bare paths for dispatch/api.prompt — the only place attachments narrow
 *  down from the full { path, previewUrl } shape. Takes anything with an
 *  `attachments` field (a PendingSend, or send()'s own opts) so every caller
 *  can share this one narrowing rule. */
const pathsOf = (p: { attachments?: PendingAttachment[] }): string[] | undefined =>
  p.attachments?.length ? p.attachments.map((a) => a.path) : undefined;

/** D-6367, R38, R43: Retry sends `resume` (the server presses Enter on the box whole instead of typing again) when the
 *  refusal may have left OUR text in the box. Every `enter-ignored` resumes, drafted or not: a landed send can still
 *  be answered enter-ignored with a blind final read (no draft), and Retry must never type a second copy. The
 *  server's resume answers `nothing-to-submit` over an empty box (types nothing), presses one Enter over our own
 *  text, and answers `draft-present` over anything else. `verify-failed` resumes only with a non-empty draft. Every
 *  other code retries as today, `type-failed` included: the server's `type-failed` refusal carries no draft, so it
 *  retries without `resume` (R43 F3). */
const retryResumes = (code: string | undefined, draft: string | undefined): boolean =>
  code === 'enter-ignored' || (code === 'verify-failed' && typeof draft === 'string' && draft !== '');

/** Object URLs die with the pending that owned them. */
const revoke = (p: PendingSend | undefined): void => {
  for (const a of p?.attachments ?? []) if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
};

/** D-4952. The newest timestamp among the TRANSCRIPT events in `events`, epoch
 *  ms — the bar a pending's echo has to clear (`PendingSend.sentAfter`).
 *
 *  WHY THE BOX'S CLOCK, and not a `Date.now()` stamped at send. A backlog is a
 *  replay: it re-sends up to the last fifty events of history (a reconnect, a
 *  swap repoint, a fork follow, the registry catch-up), and with a pending now
 *  living ten minutes, an old "yes" in that window used to clear a new,
 *  undelivered "yes". Telling the replay from the echo needs a statement of
 *  "after the send", and the two candidates fail differently:
 *  - a phone-clock stamp compares the phone's clock with timestamps Claude
 *    Code wrote on the box. Any skew lands straight in the answer: a phone a
 *    few seconds AHEAD refuses an idle session's echo, which arrives about a
 *    second after the send, and a phone BEHIND re-admits the very history this
 *    exists to refuse. Phone clocks are user-settable, and a skew allowance
 *    wide enough to be safe is a window of replayed history let back in.
 *  - a uuid seen-set is skew-free but answers a different question ("has this
 *    store seen this record?"): a store holds only what its last backlog's
 *    window showed it plus what it tailed since, so history it missed while
 *    disconnected reads as new, and a copy under fresh uuids would pass it.
 *  Both operands here come from ONE clock: the bar is the newest event on
 *  screen when the operator pressed send, the echo's time is the record Claude
 *  Code writes after it, and both were written by Claude Code on the same box
 *  (a swap moves a session between accounts on its box; a fork stays on it).
 *  A copy keeps its timestamps. Read in the 2.1.296 binary, not measured: no
 *  fork pair survives in the fleet's transcripts. A `[bg]` fork copies the old
 *  transcript byte for byte into a snapshot, and the successor resumes from it
 *  with `--fork-session`. The successor then records that history through
 *  Claude Code's ordinary transcript writer, which spreads each record
 *  (`{...record, sessionId: <new>, cwd, version, …}`). Neither that writer nor
 *  its metadata helper sets `timestamp`, so the original `uuid` and `timestamp`
 *  carry over. (`/branch` is a different copy path, the one that adds
 *  `forkedFrom`; the `[bg]` successor writes no `forkedFrom`.)
 *
 *  It errs two ways, in opposite directions:
 *  - the box's clock stepping BACKWARDS between the bar and the echo refuses
 *    the echo, and the bubble waits for the ten-minute fallback;
 *  - the bar is the newest event THIS STORE had seen, not the box's state at
 *    the send. A screen that was stale when the operator pressed send (the
 *    socket down, a reconnect's backlog not yet in) has a low bar, and a
 *    same-text message written in that gap passes it and clears the bubble
 *    early. That is what `main` did for every replay; the message itself still
 *    shows once it is delivered. A uuid seen-set has the same hole (above).
 *
 *  The bar is the MAX over the events on screen, never the first or the last:
 *  transcript order is not time order, because that same writer appends a
 *  resumed or copied record under the time it was first stamped.
 *
 *  Local dividers are skipped: they are minted here with the PHONE's clock
 *  (`localDivider`), and one on screen would raise the bar to phone time. An
 *  event whose `ts` does not parse is skipped too — a NaN in the running max
 *  would make every later comparison false and no echo could ever clear. */
function newestTranscriptTs(events: ChatEvent[]): number | undefined {
  let newest: number | undefined;
  for (const e of events) {
    if (isLocalDivider(e)) continue;
    const t = Date.parse(e.ts);
    if (Number.isNaN(t)) continue;
    if (newest === undefined || t > newest) newest = t;
  }
  return newest;
}

/** D-4952. Whether `e` can be `p`'s echo at all: newer than the bar `p` was
 *  sent over. Strictly newer — the bar IS an event the operator had already
 *  seen. An event whose own time does not parse cannot be shown to be newer,
 *  so against a bar it never clears; with no bar it is accepted as before. */
const isFresh = (e: ChatEvent, p: PendingSend): boolean =>
  p.sentAfter === undefined || Date.parse(e.ts) > p.sentAfter;

/** D-4952. The bar a RE-send (`retry`, `resolve`) carries: the newest event on
 *  screen at the re-send, and never lower than the bar `p` already had.
 *
 *  RAISED, because everything the store has shown by the time the operator
 *  presses Retry or Send it is history to this message, exactly as it is to a
 *  first send: a same-text message that landed while the pending sat failed (a
 *  "yes" typed in the terminal) would otherwise pass the first send's bar on a
 *  later replay and clear a re-send that has not been delivered.
 *
 *  NEVER LOWERED, because "the newest event now" can be no bar at all — right
 *  after a `rotated`, before its backlog, nothing from a transcript is on
 *  screen — and dropping the first send's bar would re-admit the history it
 *  refused.
 *
 *  The cost: an echo of an EARLIER attempt that was delivered after all (a
 *  failure reported on a send that landed) and is no newer than the re-send's
 *  bar no longer clears it. The re-send is delivered too and its own echo
 *  clears it; an error toward the ten-minute fallback, never toward clearing. */
function reSendBar(p: PendingSend, events: ChatEvent[]): number | undefined {
  const now = newestTranscriptTs(events);
  if (now === undefined) return p.sentAfter;
  return p.sentAfter === undefined ? now : Math.max(p.sentAfter, now);
}

/** D-4951. The command a pending would run, when it is one: the first word of
 *  the composed text if that text starts with `/` (`/effort ultracode` ->
 *  `/effort`), else null.
 *
 *  A slash command's echo is a `system` row whose text is the command NAME
 *  alone (`transcript/parse.ts`'s `harnessEnvelope` reads `<command-name>`;
 *  the arguments ride a separate `<command-args>` member and never come back
 *  in the text). Measured over the fleet's 60 most recent transcripts, every
 *  command an operator typed carries its slash in that member (`/effort`,
 *  `/compact`, `/model`, `/clear`, …); the slashless ones are skills the model
 *  loaded itself, which no pending sent.
 *
 *  Prose is null on purpose. A command's own stdout is a `system` row too and
 *  can be a single word, so "a system row equal to the text" would let one
 *  clear an operator's "ok". Read off the COMPOSED text, so a send with
 *  attachments — whose composed text leads with a clip path, and which the
 *  pane therefore never ran as a command — names a path no echo carries. */
const slashCommandOf = (p: PendingSend): string | null => {
  const composed = composePrompt(p.text, pathsOf(p) ?? []);
  return composed.startsWith('/') ? composed.split(/\s/, 1)[0]! : null;
};

/** Drop 'sending' pendings whose echo just arrived. Two echo shapes:
 *  - a `user` event whose text is the pending's composed text — the server
 *    injects composePrompt(text, paths), so matching on p.text alone would
 *    never fire for an attachment send. Since D-4950 this includes a message
 *    the session absorbed mid-turn, which the parser now reads as a user event.
 *  - a `system` event naming the pending's slash command (D-4951). Before it,
 *    the long fallback timer was the only thing that ever cleared a command's
 *    bubble — five seconds once, ten minutes since the queued stage, which left
 *    a "sending /compact" under the compaction it had visibly run. The timer
 *    stays as the fallback for a command that echoes nothing.
 *  Either way the event must be newer than the send (D-4952, `isFresh`).
 *
 *  Returns the KEYS it dropped alongside the next list — this function is pure
 *  and outside the store closure, so it cannot cancel a pending's own timer
 *  itself; the call site does that with `cleared`. */
/** The transcript's wrapper around a message Claude Code collapsed into a paste
 *  chip: `<pasted_content id="…">` and its closing tag (measured on Claude Code
 *  2.1.300, with blank lines added around it). */
const PASTED_WRAPPER = /<\/?pasted_content id="[^"]*">/g;

/** Is `echoed` the transcript's record of `sent`? Exactly, or (D-5087) once the
 *  paste-chip wrapper and ALL whitespace are removed from both: the server now
 *  submits our own chip, and the transcript gives the text back wrapped, with
 *  blank lines around it. Every visible character must still match. */
function sameSent(sent: string, echoed: string): boolean {
  if (sent === echoed || maskedEcho(sent, echoed)) return true;
  if (!echoed.includes('<pasted_content id="')) return false;
  const bare = (t: string): string => t.replace(PASTED_WRAPPER, '').replace(/\s+/g, '');
  return bare(sent) === bare(echoed) || maskedEcho(bare(sent), echoed, bare);
}

/** Is `echoed` `sent` with credential shapes masked (D-5995)? The server masks every frame, so a prompt holding a
 *  key echoes with `SECRET_MASK` in its place: the echo's literal parts must match the sent text in order, anchored
 *  at both ends, and each mask must stand for one or more characters with no blank among them (a masked span is a
 *  credential's run, never prose). `norm`: the paste-chip arm's normalization,
 *  already applied to `sent`. */
function maskedEcho(sent: string, echoed: string, norm: (t: string) => string = (t) => t): boolean {
  if (!echoed.includes(SECRET_MASK)) return false;
  const parts = echoed.split(SECRET_MASK).map(norm);   // the mask itself holds a space: split before normalizing
  const head = parts[0]!;
  const tail = parts[parts.length - 1]!;
  if (!sent.startsWith(head) || !sent.endsWith(tail)) return false;
  const end = sent.length - tail.length;
  let at = head.length;
  const masked = (a: number, b: number): boolean => b > a && !/\s/.test(sent.slice(a, b));
  for (const part of parts.slice(1, -1)) {
    const i = sent.indexOf(part, at + 1);   // the leftmost place, after a non-empty gap, leaves the most room
    if (i < 0 || !masked(at, i)) return false;
    at = i + part.length;
  }
  return masked(at, end);
}

function clearConfirmed(
  pending: PendingSend[], msg: SessionStreamMsg,
): { pending: PendingSend[]; cleared: string[] } {
  if (msg.type !== 'events' && msg.type !== 'backlog') return { pending, cleared: [] };
  let next = pending;
  const cleared: string[] = [];
  for (const e of msg.events) {
    let echoes: (p: PendingSend) => boolean;
    if (e.kind === 'user') echoes = (p) => sameSent(composePrompt(p.text, pathsOf(p) ?? []), e.text);
    else if (e.kind === 'system') echoes = (p) => slashCommandOf(p) === e.text;
    else continue;
    const i = next.findIndex((p) => p.state === 'sending' && isFresh(e, p) && echoes(p));
    if (i >= 0) {
      revoke(next[i]);
      cleared.push(next[i]!.key);
      next = [...next.slice(0, i), ...next.slice(i + 1)];
    }
  }
  return { pending: next, cleared };
}

const failureOf = (e: unknown): { error: string; code?: string; draft?: string; submittable?: boolean } => {
  if (e instanceof ApiError) {
    const body = e.body;
    const b = typeof body === 'object' && body !== null
      ? (body as { error?: unknown; draft?: unknown; submittable?: unknown })
      : {};
    if (b.error === 'draft-present') {
      return { error: 'draft-present', code: 'draft-present', draft: typeof b.draft === 'string' ? b.draft : '' };
    }
    // `error` is the SENTENCE and `code` the server's token. They are kept
    // separate because the bubble now branches on the token (only
    // `enter-ignored` earns a Send it button) while still rendering the
    // sentence — reading the branch off the humanised text would break the
    // moment someone rewords it.
    //
    // The `draft` rides along whenever the refusal carried one. `enter-ignored`
    // does, and it is not decoration: it is the box row `Send it` must hand
    // back for the server's correspondence gate, and a bubble without it gets
    // no button at all rather than a button that submits an unproven box.
    //
    // `submittable` rides alongside `draft` with the SAME `typeof` discipline
    // — absence-permits, so an older server (and today's server on the arms
    // that withhold it) simply yields no flag, never a default of true. It is
    // NOT a synonym for the code: `draft` carries three meanings across the
    // failure arms and this is the only thing that tells the one the rescue
    // may act on from the one it must not.
    return {
      // The flag is read BEFORE the sentence, because `verify-failed` has two
      // outcomes under one code and only the flag separates them.
      error: sendErrorText(e.message, typeof b.submittable === 'boolean' ? b.submittable : undefined),
      code: e.message,
      ...(typeof b.draft === 'string' ? { draft: b.draft } : {}),
      ...(typeof b.submittable === 'boolean' ? { submittable: b.submittable } : {}),
    };
  }
  return { error: e instanceof Error ? e.message : 'send failed' };
};

export interface SessionStoreDeps {
  api?: Pick<Api, 'prompt'>;
  makeSocket?: (url: string) => WebSocket;
  /** How long a confirmed-by-api pending lingers waiting for its echo event
   *  before it is marked QUEUED (stage one — see `queuedTimeoutMs` below). */
  confirmTimeoutMs?: number;
  /** How long a QUEUED pending survives before it is retired. The five-second
   *  `confirmTimeoutMs` used to delete it, which is the defect: a busy session
   *  cannot echo inside five seconds, so the operator watched their own message
   *  vanish. The deletion is not removed — it is the terminal condition for
   *  every pending whose echo never comes (a command that writes no
   *  `<command-name>` row, a box clock that stepped back — `isFresh` — and an
   *  echo this store never receives) — it is moved to a horizon where a bubble
   *  quietly retiring is no longer a surprise.
   *
   *  THE BACKLOG WINDOW IS ONE OF THOSE (D-4952). Every backlog the server
   *  sends after the file on screen changed — a reconnect whose `sinceFile`
   *  no longer matches, a fork follow, a repoint, a registry catch-up, even
   *  one delayed by the resolver's back-off — replays only the newest fifty
   *  events (`BACKLOG_N` in `server/src/sessionws.ts`). An echo written while
   *  this store was not receiving, and pushed out of that window by fifty
   *  later events, is never seen: the bubble stays `sending`, truthfully, and
   *  retires here. The fix is server-side and not built: widen a backlog back
   *  to the first event newer than the client's oldest pending `sentAfter`
   *  (within a cap), after which `isFresh` and the echo match clear it with
   *  no change here.
   *
   *  When this landed, a slash command's `system` echo was not matched at all
   *  and this timer was the only way its bubble ever cleared; D-4951 made it
   *  the fallback. */
  queuedTimeoutMs?: number;
}

export type SessionStore = UseBoundStore<StoreApi<SessionState>>;

export function createSessionStore(id: string, deps: SessionStoreDeps = {}): SessionStore {
  const apiImpl = deps.api ?? api;
  const confirmTimeoutMs = deps.confirmTimeoutMs ?? 5_000;
  const queuedTimeoutMs = deps.queuedTimeoutMs ?? 10 * 60_000;
  let socket: ReconnectingSocket | null = null;
  /** H2 (review 3072 F4): the report asks this stream sent, by id, with the row's end each was for. Forgotten at each
   *  stream's first `workflows` frame (`framed` falls when the socket is anything but open): the server answers nothing
   *  before its first reading, so an ask made before that frame is made again after it. */
  const asked = new Map<string, number | null>();
  let framed = false;
  /** The presence heartbeat's timer — see `beat` below. */
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  // The page clock's stops for this connection's subscriptions (D-7191): visible, hidden and online.
  let stopPageClock: (() => void)[] = [];
  let keySeq = 0;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** The timer key of an older page's `busy` retry: not a pending send's key (those are minted by `keySeq`). */
  const OLDER_RETRY = 'older-page-retry';

  /** Arm a deadline for `key`, disarming whatever this key had before.
   *
   *  A bare `timers.set` replaces the MAP ENTRY and leaves the old
   *  `setTimeout` running — and that stray timer still holds this key, so when
   *  it fires it deletes a pending that a re-send has since put back in
   *  flight. That is the "my message vanished while waiting" defect arriving
   *  through the rescue path, which is why both arming sites go through here
   *  rather than remembering to clear first. */
  const arm = (key: string, ms: number, fn: () => void): void => {
    const prev = timers.get(key);
    if (prev !== undefined) clearTimeout(prev);
    timers.set(key, setTimeout(fn, ms));
  };

  const store = create<SessionState>()((set, get) => {
    // Api accepted the prompt but no echo event arrived, even after the long
    // QUEUED horizon: retire it. Abandoning the pending abandons its object
    // URLs with it — the same rule clearConfirmed and discard follow.
    const expireConfirmed = (key: string): void => {
      timers.delete(key);
      set((s) => {
        const p = s.pending.find((x) => x.key === key);
        if (!p || p.state !== 'sending') return {};
        revoke(p);
        return { pending: s.pending.filter((x) => x.key !== key) };
      });
    };

    // Api accepted the prompt and the echo has not arrived. STAGE ONE: say so
    // — mark the pending queued rather than deleting it (a busy session cannot
    // possibly echo inside `confirmTimeoutMs`) — then arm STAGE TWO, the long
    // retirement deadline above.
    const markQueued = (key: string): void => {
      set((s) => {
        const p = s.pending.find((x) => x.key === key);
        if (!p || p.state !== 'sending') return {};
        return { pending: s.pending.map((x) => (x.key === key ? { ...x, queued: true } : x)) };
      });
      if (get().pending.some((x) => x.key === key && x.state === 'sending')) {
        arm(key, queuedTimeoutMs, () => expireConfirmed(key));
      }
    };

    const dispatch = async (
      key: string,
      text: string,
      opts: { replaceDraft?: boolean; attachments?: string[]; resume?: boolean } = {},
    ): Promise<void> => {
      try {
        await apiImpl.prompt(id, text, opts);
        arm(key, confirmTimeoutMs, () => markQueued(key));
      } catch (e) {
        const { error, code, draft, submittable } = failureOf(e);
        set((s) => ({
          pending: s.pending.map((p) =>
            p.key === key ? { ...p, state: 'failed' as const, error, code, draft, submittable } : p,
          ),
        }));
      }
    };

    const nudge = (): void => socket?.nudge();

    /**
     * Tell the server whether this session is on the operator's screen, so it
     * can suppress notifications for it (`server/src/viewer.ts`, read by the
     * watcher's `pushOne`). A notification for the pane you are looking at
     * teaches you to dismiss notifications.
     *
     * Best-effort by design: a frame that cannot be sent right now is dropped
     * rather than queued, because it is a claim about the present moment.
     * `onOpen` re-states the current truth on every connect.
     */
    const reportVisible = (visible = document.visibilityState === 'visible'): void => {
      socket?.send({ type: 'visible', visible });
    };

    const onVisible = (): void => {
      if (document.visibilityState === 'visible') nudge();
      reportVisible();
    };

    /**
     * The heartbeat behind that claim, and the reason the server can believe
     * it. A claim held for the socket's lifetime survives the socket's DEATH
     * whenever no close frame arrives — a phone in a lift or a tunnel sends no
     * FIN — and every notification for this session would then be suppressed
     * for a viewer who is long gone, indefinitely. So the server expires a
     * claim it has not heard for `VIEWER_TTL_MS` and this re-states it every
     * `VIEWER_REFRESH_MS` (three refreshes of slack, both defined together
     * in `shared/api.ts`).
     *
     * WHATEVER the visibility (D-5242's presence contract): the server also
     * keeps an OPEN claim per connection, re-stamped by every frame, and it is
     * what holds this session awake while the screen is open — so a hidden tab
     * repeats `visible:false` on the same beat, and an open claim that needs a
     * beat gets one. A hidden frame still deletes only the VISIBLE claim, so
     * notifications behave exactly as before.
     */
    const beat = (): void => {
      reportVisible();
    };

    return {
      events: [],
      offset: 0,
      uuid: null,
      status: null,
      statusUpdatedAt: null,
      dialog: null,
      ask: null,
      askFrameSeen: false,
      askEpoch: 0,
      pairing: null,
      tasks: [],
      workflows: [],
      workflowsUnreadable: false,
      ...noHelpers(),
      mail: [],
      missingFile: null,
      strandedAccount: null,
      searchComplete: true,
      fileMeasured: true,
      file: null,
      pending: [],
      conn: 'connecting',
      older: NO_PAGING,

      applyAnswered(answeredId, next) {
        // D-7220: a dialog written here clears the pairing (the reply carries none; `next`'s `dialog` frame pairs it).
        // D-7367: except `next` the store already holds (the same dialog id): the stream sends no frame for an unchanged
        // screen (`sessionws.ts#nextDialogFrame`), so the pairing the last frame carried is still the one for it.
        set((s) => (s.dialog === null || s.dialog.id === answeredId
          ? { dialog: next, pairing: next !== null && s.dialog !== null && next.id === s.dialog.id ? s.pairing : null }
          : {}));
      },

      apply(msg) {
        if (msg.type === 'workflows' && !framed) { framed = true; asked.clear(); }
        // `asked` is an ask with no answer yet (review 3099 F1): an answer, kept or dropped, ends it, and a reset of the
        // helper rows (a backlog onto another transcript) forgets every ask with them. The other reset, `disconnect()`,
        // needs no clear of its own: it drops `framed`, so the next stream's first frame forgets them (above).
        if (msg.type === 'helper-report') asked.delete(msg.id);
        if (resetsHelpers(get().file, msg)) asked.clear();
        set((s) => {
          const confirmed = clearConfirmed(s.pending, msg);
          for (const key of confirmed.cleared) {
            const t = timers.get(key);
            if (t !== undefined) { clearTimeout(t); timers.delete(key); }
          }
          return {
            ...applySessionMsg(snapshotOf(s), msg),
            pending: confirmed.pending,
          };
        });
        // A `busy` answer is asked again on its own, after a pause (fix round 1, A6; `olderPages.ts`, BUSY IS ASKED AGAIN).
        if (msg.type === 'older-page' && retryDue(get().older)) {
          arm(OLDER_RETRY, BUSY_PAUSE_MS, () => {
            timers.delete(OLDER_RETRY);
            if (retryDue(get().older)) get().loadOlder();
          });
        }
      },

      connect() {
        if (socket) return;
        // Fix round 2, F2: a chat opened while its older edge reads `expired` connects as a first open does, without its
        // resume position, until that open's backlog comes (`olderPages.ts#opensFresh`): only a backlog brings a new
        // continuation. Decided here, when the screen opens; a reconnect of the open screen resumes as before.
        let fresh = opensFresh(get().older);
        socket = new ReconnectingSocket({
          // Recomputed on EVERY attempt (`ReconnectingSocket`), so an
          // automatic reconnect carries whatever the last frame left behind.
          //
          // `sinceFile` is not decoration: since §5.1's ladder one uuid can
          // resolve to several files, so `uuid:offset` alone is a byte count
          // with no file attached. Reproduced on this branch — backlog at
          // offset 6620 of a stranded copy, socket drops, a swap carries the
          // transcript to its exact address, and a uuid-only resume replays
          // byte 6620 of a DIFFERENT file: messages 41-80 of the carried copy
          // stitched onto 40 of the stranded one with the real 1-40 silently
          // absent. It self-heals only when the new file is smaller than the
          // stale offset; a growing conversation goes through silently.
          // `sessionws.ts`'s `start()` compares this echo against the file it
          // is about to tail and resends the backlog on a mismatch.
          //
          // Omitted, never sent empty, when there is no file yet (before the
          // first backlog, and between a `rotated` and its backlog): the
          // server falls back to the uuid-only resume, which at those two
          // moments is the correct answer rather than a compatibility shrug.
          // Both of them carry `offset: 0` — the store's initial state, and
          // `rotated`'s own reset — and that is exactly what the server now
          // requires of an echo-less resume, so a pre-fix build's non-zero
          // offset gets a backlog instead of being honoured against a file
          // nobody agreed on.
          url: () => {
            const { uuid, offset, file } = get();
            const base = wsUrl(`/ws/session/${encodeURIComponent(id)}`);
            if (uuid === null || fresh) return base;
            const since = `${base}?since=${encodeURIComponent(uuid)}:${offset}`;
            return file === null ? since : `${since}&sinceFile=${encodeURIComponent(file)}`;
          },
          onMessage: (m) => {
            if ((m as SessionStreamMsg).type === 'backlog') fresh = false;
            get().apply(m as SessionStreamMsg);
          },
          // D-6325 (`the-ask-holds-through-a-reconnect`): the flag is the surface's LIVENESS, so it falls the moment the
          // socket is anything but open, not only when the next one opens. A new connection has said nothing about the
          // envelope yet: the `ask` the store holds is the last connection's, and it is not current until this one's
          // first `ask` or `ask_cleared` frame sets the flag again. Every connect passes through a non-open state first
          // (`ReconnectingSocket.connect` reports `connecting`, and a drop reports `down`), so the flag is already down
          // before any open and `onOpen` below needs no reset of its own. From the drop to that first frame nothing is
          // live: the sheet keeps what it showed, read-only (`DialogSheet`).
          // `dialog` falls with it (review 843's F1): a new stream frames the menu it sees before its first `ask` frame,
          // but never the absence of one, so a menu kept from before the drop would be read as current once that frame
          // arrived, and offered live. The sheet's hold keeps its own copy. A connect whose first pane read fails shows no
          // menu until the next tick frames one.
          // D-7184: the pairing falls with the dialog it was for; the new stream's first frames send their own.
          // Wave 175: a request outstanding on the socket that left can never be answered on the next one.
          onState: (conn) => {
            if (conn !== 'open') framed = false;
            set((s) => (conn === 'open'
              ? { conn }
              : { conn, askFrameSeen: false, dialog: null, pairing: null, older: pagingOfDrop(s.older) }));
          },
          // Re-stated on EVERY open, automatic reconnects included: the
          // server's presence registry is keyed per connection, so a reconnect
          // starts with no claim at all and a session the operator is still
          // looking at would quietly start pushing notifications again.
          onOpen: () => reportVisible(),
          makeSocket: deps.makeSocket,
        });
        socket.start();
        stopPageClock = [onPageVisible(onVisible), onPageHidden(onVisible), onOnline(nudge)];
        heartbeat ??= setInterval(beat, VIEWER_REFRESH_MS);
      },

      disconnect() {
        framed = false;
        for (const stop of stopPageClock) stop();
        stopPageClock = [];
        if (heartbeat !== null) { clearInterval(heartbeat); heartbeat = null; }
        // Say so before the socket goes: leaving the session screen means the
        // operator is no longer looking at it, and a close alone would let the
        // server infer that only from the disconnect — true here, but not for
        // the automatic reconnects that share this code path's socket.
        reportVisible(false);
        socket?.stop();
        socket = null;
        // Fix round 1 (I1): a dropped connection must not leave a stale hook
        // ask sitting in the store forever. The server's own per-connection
        // sentinel (sessionws.ts's checkHookAsk) now guarantees an explicit
        // ask_cleared on every fresh connect when nothing is really pending,
        // but `ReconnectingSocket`'s automatic reconnects never call this
        // function — only an explicit teardown (leaving the session screen,
        // a swap/compact cycle) does. This is the belt to that fix's braces:
        // whatever the next connect delivers is authoritative, never a
        // leftover from before the drop. `dialog` is not cleared here: a drop
        // lowers it through the socket's own state (`onState`, D-6325),
        // because a new stream frames the menu it sees but never the absence
        // of one; after this explicit teardown nothing renders it.
        //
        // `mail` gets the identical belt-and-braces (fix round 1, finding 3's
        // named residual): `sessionws.ts`'s own per-connection sentinel now
        // sends an explicit `{type:'mail', mail:[]}` on every fresh connect
        // when nothing is outstanding, the same discipline `checkHookAsk`
        // already had — but only while `deps.coord` exists on that server
        // process. A box that starts without a coordination database sends
        // no `mail` frame at all, ever, on any connection; clearing here
        // means an explicit teardown can never leave a stale list on screen
        // even in that corner, the same way `ask: null` covers `checkHookAsk`'s
        // corner.
        //
        // `status` joins them, and its own server-side half is `start()`'s
        // opening statement (`server/src/sessionws.ts`): that channel reports
        // CHANGE, against a seed the client cannot see, so a reading learned
        // in one connection used to still be on screen in the next one. This
        // store is kept per session id for the life of the tab
        // (`getSessionStore` below) and `status` is written by that frame and
        // nothing else, so nothing else could ever correct it. MEASURED
        // 2026-09-10: a lane swap took the pane away for 4.8s, the open screen
        // was told `dead`, the socket that would have corrected it on its next
        // poll was replaced rather than kept — and the operator read "Not
        // running — the chat is read-only" over a disabled composer while that
        // same view streamed the session's live transcript.
        //
        // `null` is not a guess about liveness — it is this store's own
        // initial state, and `SessionScreen`'s `status ?? live?.status` falls
        // through to the fleet snapshot exactly as it does before the first
        // frame of any connection. That is also why the server's cold start
        // is the primary fix and this is the belt: it covers the arms that
        // have nothing to state (a resolve that could not measure the
        // registry), where silence is the honest answer and a stale word
        // would be the lie.
        //
        // `workflows` too (D-5560): its server half states the first read on
        // every connect (`lastWorkflowsJson`), and an explicit teardown clears
        // the rows here so a finished workflow is never left on screen as running.
        //
        // `askFrameSeen` (D-6325) goes with the `ask` it qualifies: the next connection has not spoken yet.
        set((s) => ({
          ask: null, askFrameSeen: false, pairing: null, mail: [], status: null, statusUpdatedAt: null, workflows: [], workflowsUnreadable: false,
          ...noHelpers(), older: pagingOfDrop(s.older),
        }));
      },

      async send(text, opts = {}) {
        keySeq += 1;
        const key = `p${keySeq}`;
        set((s) => ({ pending: [...s.pending, {
          key, text, state: 'sending',
          replaceDraft: opts.replaceDraft, attachments: opts.attachments,
          // D-4952: the bar this message's echo has to clear, on the box's clock.
          sentAfter: newestTranscriptTs(s.events),
        }] }));
        await dispatch(key, text, { replaceDraft: opts.replaceDraft, attachments: pathsOf(opts) });
      },

      retry(key) {
        const p = get().pending.find((x) => x.key === key);
        if (!p || p.state !== 'failed') return;
        const resume = retryResumes(p.code, p.draft); // before the set below clears both
        // Spread, never re-list: an object literal here is exactly why
        // `attachments` used to vanish on retry, and it would swallow every
        // field added after it too.
        set((s) => ({
          pending: s.pending.map((x) =>
            x.key === key ? { ...x, state: 'sending' as const, error: undefined, code: undefined, draft: undefined,
                              submittable: undefined, queued: undefined,
                              sentAfter: reSendBar(x, s.events) } : x),
        }));
        void dispatch(key, p.text, { replaceDraft: p.replaceDraft, attachments: pathsOf(p), ...(resume ? { resume } : {}) });
      },

      /** Re-send a pending in place after a draft conflict — same record, so the
       *  attachments and their preview URLs survive. Replaces the old
       *  discard-then-send, which dropped both. */
      resolve(key, text, opts) {
        const p = get().pending.find((x) => x.key === key);
        if (!p) return;
        set((s) => ({
          pending: s.pending.map((x) =>
            x.key === key
              ? { ...x, text, state: 'sending' as const, error: undefined, code: undefined, draft: undefined,
                  submittable: undefined, queued: undefined, replaceDraft: opts.replaceDraft,
                  sentAfter: reSendBar(x, s.events) }
              : x),
        }));
        void dispatch(key, text, { replaceDraft: opts.replaceDraft, attachments: pathsOf(p) });
      },

      discard(key) {
        const t = timers.get(key);
        if (t !== undefined) {
          clearTimeout(t);
          timers.delete(key);
        }
        set((s) => {
          revoke(s.pending.find((x) => x.key === key));
          return { pending: s.pending.filter((x) => x.key !== key) };
        });
      },

      requestHelperReport(id) {
        const end = get().agents.find((a) => a.id === id)?.endedAt ?? null;
        if (asked.has(id) && asked.get(id) === end) return;
        if (socket?.send({ type: 'helper-report', id } satisfies HelperReportRequest) === true) asked.set(id, end);
      },

      loadOlder() {
        const continuation = requestOf(get().older);
        if (continuation === null) return;
        if (socket?.send({ type: 'older-page', continuation } satisfies OlderPageRequest) === true) {
          set((s) => ({ older: pagingAsked(s.older, continuation) }));
        }
      },
    };
  });

  return store;
}

// One live store per session id — screens for the same session share state.
const stores = new Map<string, SessionStore>();

export function getSessionStore(id: string): SessionStore {
  let s = stores.get(id);
  if (!s) {
    s = createSessionStore(id);
    stores.set(id, s);
  }
  return s;
}

/** True while any session's send is unresolved: in flight, or failed and showing Retry (console speed, Task C3:
 *  a release's full-page reload waits for it). A queued send was accepted, so it does not hold. */
export function anySendUnresolved(): boolean {
  for (const s of stores.values()) if (s.getState().pending.some((p) => p.state === 'failed' || !p.queued)) return true;
  return false;
}
