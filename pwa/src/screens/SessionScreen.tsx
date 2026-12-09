// Session screen (route `/s/:id`) — a thin renderer over the per-session
// store: SessionHeader (live name, interrupt keycap, terminal keycap),
// banners for every degraded state (offline, dead/read-only, missing
// transcript), the chat list, and the optimistic composer. The fleet store
// (connected app-wide in app.tsx) supplies the header's live identity.
// DialogSheet mounts between the transcript and the strips (its card is inline at the desk), the TerminalDrawer at the
// bottom.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { backgroundOnlyRefusal, repoLabel, sessionWithCoordinator, substrateFault, type FleetSession, type RouteField, type SessionStatus } from '../../../shared/api';
import { ATTENTION_DOT, Button, MailStrip, Skeleton, TaskStrip, toast, useNow } from '@ccrc/ui';
import { staleFor } from '../session/taskStaleness';
import { SwapSheet } from '../fleet/SwapSheet';
import { ArchiveSheet, restoreSession } from '../fleet/ArchiveSheet';
import { isPutAway } from '../fleet/archivePutAway';
import { accountHue, accountLabel, accountProvider, entryFor } from '../lib/accounts';
import { api, ApiError, failedTo, INTERRUPT_REFUSAL_TEXT, refusalText } from '../lib/api';
import { backgroundTasksClause } from '../lib/refusalWords';
import { dayKey } from '../lib/clock';
import { useKeyboardInset } from '../lib/keyboard';
import { navigate } from '../lib/router';
import { FLEET_PATH } from '../lib/routes';
import { ack } from '../lib/seen';
import { onPageHidden, onPageVisible } from '../lib/pageClock';
import { useFleetStore, type FleetStore } from '../stores/fleet';
import { getSessionStore, type SessionStore } from '../stores/session';
import { ChatList } from '../session/ChatList';
import { ChatRefsContext } from '../session/chatRefsContext';
import { claimsRunElsewhere, type ChatRefContext } from '../lib/chatRefs';
import { Composer } from '../session/Composer';
import { DialogSheet } from '../session/DialogSheet';
import { heldAskLine } from '../session/askWords';
import { deepLinkFallback, heldCoordinatorWords } from '../session/sessionHeaderView';
import { sessionLabel } from '../fleet/sessionLabel';
import { PickSheet } from '../session/PickSheet';
import { ReapSheet } from '../session/ReapSheet';
import { useQueuedRoute } from '../session/useQueuedRoute';
import { ensureSession, useEnsure } from '../session/useEnsure';
import { routeView } from '../session/routeView';
import { routingLine } from '../session/routingLine';
import { substrateFaultTitle } from '../fleet/substrateWords';
import { SessionChromeInputs, SessionHeader, type SessionHeaderProps } from '../session/SessionHeader';
import { useFrameSet } from '../skins/frame';
import { HelpersStripFor } from '../inspector/HelpersSection';
import { OverviewCard } from '../inspector/OverviewCard';
import { OverviewHandle } from '../inspector/OverviewHandle';
import { overviewDoor, overviewHoldsStrips, overviewPlacement } from '../inspector/overviewPlacement';
import { useMeasured } from '../lib/useMeasured';
import { useDesk } from '../lib/useMediaQuery';
import { SessionFlows, type SessionActions } from '../session/SessionFlows';
import { openerNow, placeAfterClose, type Opener } from '../session/openerReturn';

/** The commands whose rows a closing Move or Archive sheet hands the focus to: its own row, or for Archive the Restore row
 *  that takes its place once the session is put away. */
const SWAP_DOORS = ['session-swap'] as const;
const ARCHIVE_DOORS = ['session-archive', 'session-restore'] as const;
import { useEscapeInterrupt } from '../session/useEscapeInterrupt';
import { liveStatus } from '../session/liveStatus';
import { childRunContext, coordinationOf, parentIdOf, workersBusyOf } from '../fleet/fleetTree';
import { readDelegation } from '../fleet/delegationWords';
import { worktreeSidesKey, worktreesOf } from '../fleet/sessionWorktrees';
import { sessionFacts } from '../fleet/sessionFacts';
import { coordinatorPresence } from '../fleet/presence';
import { orphanGuidance } from '../fleet/orphanWords';
import { placementOfRow, poolOfPlacement } from '../fleet/placementWords';
import { isRunClosed, programmeTitle, sessionProgramme } from '../fleet/runWords';
import { HistoryTab } from '../session/HistoryTab';
import { SessionTimersProvider } from '../session/sessionTimers';
import { TerminalDrawer } from '../session/TerminalDrawer';
import { DocsDrawer } from '../docs/DocsDrawer';
import { DocsDrawerOpenerContext } from '../session/docsDrawerOpener';
import { useSessionDocsDrawer } from '../session/useSessionDocsDrawer';
import { modelOptions, effortOptions, lanePickerNote, type PickOption } from '../lib/models';
import { useLaneModelsView } from '../lib/useLaneModels';
import '../session/chat.css';
import { answerControlLabel, askSource } from '../session/askLive';
import { liveWaitOf } from '../session/toolActivity';
import { hibernatedSince, hibernatedWords } from '../fleet/hibernated';
import { fleetClaudeLatest, laneClaudeLatest } from '../../../shared/claudeVersion';

/** Keyboard discipline: the bottom inset the on-screen keyboard covers. The
 *  screen pads its shell by this much so the composer stays above the
 *  keyboard and the list shrinks in place — focusing the box never scrolls
 *  the chat away. Thin wrapper over the shared lib/keyboard hook (kept as a
 *  named export — tests and later tasks import it from here). `active: false`
 *  while a layer that follows the keyboard itself is open over the session (the
 *  Docs drawer, spec 2026-11-30 §6.2), so a field in it moves nothing here. */
export function useKeyboardInsets(o: { readonly active?: boolean } = {}): number {
  return useKeyboardInset({ pinTop: true, active: o.active ?? true });
}

/** `background-aware-working` (D-5231): does the chat wear its working pulse?
 *  It reads the server's BUCKET once a snapshot row exists, and the live word
 *  only before it, so card, header and chat cannot disagree: a wedged `busy`
 *  that the ladder filed `done` stops pulsing, and delegated work after a Stop
 *  keeps it. A dead session never pulses. */
export function chatPulsing(
  live: (Pick<FleetSession, 'bucket'> & { withCoordinator?: unknown }) | null, effectiveStatus: SessionStatus | null,
): boolean {
  if (effectiveStatus === 'dead') return false;
  // D-5296: while the parent holds the question the ladder files the row
  // `working`, but nothing runs; the header reads it in the calm tint, so the
  // chat does not pulse either (D-5390).
  if (live !== null && sessionWithCoordinator(live) !== null) return false;
  return live !== null ? live.bucket === 'working' : effectiveStatus === 'busy';
}

/** The wake trigger's phase (D-5242). `armed`: an automatic wake may fire. `pending`: one `ensure` is in flight.
 *  `sent`: it answered, and nothing fires again on its own until the row reads alive (then `armed`). A failure
 *  re-arms: the operator's next return to the page, or Wake, tries again. */
type WakePhase = 'armed' | 'pending' | 'sent';

/**
 * WAKE ON OPEN (D-5242, `hibernate-long-idle-sessions`, plan Task 18). A mounted session screen wakes its session once
 * whenever its fleet row reads hibernated (`hibernatedSince`: `dead` with `hibernatedAt`) while the page is visible:
 * at mount, when the page becomes visible again (a returning operator, a resumed phone), and when a frame turns the
 * row hibernated while it is in view. At most one `POST /api/sessions/:id/ensure` is in flight per screen; once one
 * answers, nothing fires on its own again until the row reads alive (or the call fails). The server counts each in the
 * fleet-wide wake budget and never refuses it (the operator asked).
 *
 * It reads the ROW, never the session stream: the stream says `dead` for a crash too, and opening a crashed session
 * must never restart it silently. And it never fires under a substrate fault (`fault`), the same gate the dead
 * banner's Restart keeps: nobody can measure that pane (`wake-on-open-surfaces`, D-5430).
 */
export function useWakeOnOpen(
  id: string, live: FleetSession | null, fault: unknown,
): { asleepAt: number | null; waking: boolean; pending: boolean; wake: () => void } {
  const asleepAt = live === null ? null : hibernatedSince(live);
  const asleep = asleepAt !== null;
  // The row as it reads NOW, for a call that returns after a frame: ccd's ensure starts the pane and then waits for
  // it to settle, so the row usually reads alive before the call is back (D-5242).
  const asleepRef = useRef(asleep);
  asleepRef.current = asleep;
  const blocked = fault !== null && fault !== undefined;
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const phase = useRef<WakePhase>('armed');
  const [shown, setShown] = useState<WakePhase>('armed');
  const set = (p: WakePhase): void => { phase.current = p; setShown(p); };

  useEffect(() => {
    const onChange = (): void => { setVisible(document.visibilityState === 'visible'); };
    const stops = [onPageVisible(onChange), onPageHidden(onChange)];
    return () => { for (const stop of stops) stop(); };
  }, []);

  // One screen per id: a screen re-pointed at another session starts that session's wake from scratch.
  useEffect(() => { set('armed'); }, [id]);

  // Never re-entered while a call is out: the trigger below fires only from `armed`, Wake is disabled while
  // `pending`, and a failure toast's Wake checks before it calls.
  const wake = useCallback((): void => {
    set('pending');
    ensureSession(id).then(
      // A row still asleep stays `sent` (nothing more until it reads alive); a row that already reads alive
      // re-arms here, since the effect below skipped it while the call was out.
      () => { if (phase.current === 'pending') set(asleepRef.current ? 'sent' : 'armed'); },
      (err: unknown) => {
        set('armed');
        // The toast outlives this call: a later wake may be out by the time it is tapped.
        toast(failedTo('wake', err), 'error', { label: 'Wake', onClick: () => { if (phase.current !== 'pending') wake(); } });
      },
    );
  }, [id]);

  useEffect(() => {
    if (!asleep) { if (phase.current !== 'pending') set('armed'); return; }
    if (visible && !blocked && phase.current === 'armed') wake();
  }, [asleep, visible, blocked, wake]);

  return { asleepAt, waking: asleep && shown !== 'armed', pending: shown === 'pending', wake };
}

/** The ids in a comma-joined key, as numbers (empty: none). */
const idSet = (key: string): ReadonlySet<number> => new Set(key === '' ? [] : key.split(',').map(Number));

/** The session pane's width as measured: `overviewPlacement` reads the number itself. */
const paneWidthOf = (width: number): number => width;

export function SessionScreen({
  id,
  store,
  fleet,
}: {
  id: string;
  store?: SessionStore; // injectable for tests
  fleet?: FleetStore; // injectable for tests
}): ReactNode {
  const useStore = store ?? getSessionStore(id);
  const useFleet = fleet ?? useFleetStore;
  const events = useStore((s) => s.events);
  const pending = useStore((s) => s.pending);
  const status = useStore((s) => s.status);
  const statusUpdatedAt = useStore((s) => s.statusUpdatedAt);
  const uuid = useStore((s) => s.uuid);
  const conn = useStore((s) => s.conn);
  const missingFile = useStore((s) => s.missingFile);
  const strandedAccount = useStore((s) => s.strandedAccount);
  const searchComplete = useStore((s) => s.searchComplete);
  const fileMeasured = useStore((s) => s.fileMeasured);
  const file = useStore((s) => s.file);
  const tasks = useStore((s) => s.tasks);
  // D-5372: read beside `tasks`, not through its own selector. The reducer sets
  // `tasksTouchedAt` only together with `tasks`, and every tasks frame brings a
  // new array, so the `tasks` selector above already re-renders on each change.
  // (A further `useStore(…)` call site adds one more CodeQL
  // unvalidated-dynamic-method-call false positive on the route-keyed store.)
  const tasksTouchedAt = useStore.getState().tasksTouchedAt;
  const mail = useStore((s) => s.mail);
  // Desktop polish wave 175: the older chat pages the list draws at its top and asks for (`session/olderPages.ts`). Its own
  // selector: an answer that only moves the top's words (loading, an end) changes no other field read here.
  const older = useStore((s) => s.older);
  // Build 4 Task 18, spec §2.3: the ask card's second derivation source. A
  // live `ask` (hook envelope) and a live `dialog` (scraped pane menu) are
  // hosted by the SAME sheet, so either one makes a resultless ask card
  // answerable — and neither, on its own, says which question it belongs to,
  // which is why the card's own `tool_result` wins over both.
  const liveAsk = useStore((s) => s.ask);
  const liveDialog = useStore((s) => s.dialog);
  const liveAskFrameSeen = useStore((s) => s.askFrameSeen);
  // D-6325: pending exactly when the LIVE inputs make the sheet something (`askSource`, the one decider). On a first
  // connection, before its first ask frame the sheet is nothing, so a control offered then would raise nothing. A
  // reconnect's gap is different: the sheet there is the held surface, but the card follows the connection, not the hold,
  // so while `askFrameSeen` is down it reads unanswered without its Answer control until the new connection decides.
  // The sheet's own hold through the gap is `DialogSheet`'s.
  const liveSource = askSource({ ask: liveAsk, dialog: liveDialog, askFrameSeen: liveAskFrameSeen });
  const askPending = liveSource.kind !== 'none';
  // Desktop polish wave 168, review 3478 F2: what KIND of wait it is, so the transcript ties it to a call only when it
  // identifies one (an approval or a menu names none).
  const askWait = liveWaitOf(liveSource);
  // Decision `ask-answer-control-says-submit`: while the pane is on an ask's review screen, the transcript's control
  // says what the sheet it raises is waiting on, so a hidden sheet is one labelled click from Submit.
  const answerLabel = answerControlLabel(liveDialog);
  // This session's fleet entry — live name, account, dialogPending badge.
  const live = useFleet((s) => s.sessions.find((x) => x.id === id) ?? null);
  const roster = useFleet((s) => s.roster);
  const projects = useFleet((s) => s.projects);
  // D-5527: the fleet tree's facts about who this session works for, read off
  // the same sessions and active runs the fleet's rows are drawn from. Only the
  // PARENT's row is subscribed (C6, D-6438): `parentIdOf` and `coordinationOf`
  // read no other row, so a fleet frame that changes another session's row must
  // not re-render this screen, and a change to the coordinator's row must.
  const parent = useFleet((s) => {
    const self = s.sessions.find((x) => x.id === id);
    if (self === undefined) return null;
    const pid = parentIdOf(self, s.runs.filter((r) => !isRunClosed(r)));
    return pid === null ? null : s.sessions.find((x) => x.id === pid) ?? null;
  });
  const fleetRuns = useFleet((s) => s.runs);
  const fleetFrameSeen = useFleet((s) => s.fleetFrameSeen);
  // Delegation visibility (spec §5): the header lists every entry this session started, whatever its placement.
  const delegation = useFleet((s) => s.delegation);
  // D-8782: this session's worktrees, which the overview card's Worktrees section lists (wave 231). The labels each row names come from the fleet's sessions, read as ONE
  // primitive (the key), so a fleet frame that changes no label re-renders nothing here (C6, D-6438).
  const worktreeKey = useFleet((s) => (s.delegation === null ? '[]' : worktreeSidesKey(id, readDelegation(s.delegation), s.sessions)));
  // D-8276: the fleet's newest Claude Code build, so the header names this session's build against it, and the newest
  // on its own lane, which is what a restart reaches.
  const claudeLatest = useFleet((s) => fleetClaudeLatest(s.sessions));
  const claudeLaneLatest = useFleet((s) => (live === null ? null : laneClaudeLatest(s.sessions, live.wrapper)));
  // Desktop polish wave 173: whether a worker of this session, and of its coordinator, is still working or spawning
  // (`workersBusyOf`, the fleet row's own reader). Each a `WorkerWait`, a primitive (a boolean, or the newest spawn's
  // stamp, which only the clock below reads as in flight or stalled), so a frame that changes neither answer re-renders
  // nothing (C6).
  const workersBusy = useFleet((s) => (live === null ? false : workersBusyOf(live, s.sessions, s.runs)));
  const parentWorkersBusy = useFleet((s) => (parent === null ? false : workersBusyOf(parent, s.sessions, s.runs)));

  // The Docs drawer over this session (spec 2026-11-30 §6): its state, its one history entry and its opener. While it is open
  // the session's keyboard handling is off and its inset reads 0, never its last value (§6.2).
  const docsDrawer = useSessionDocsDrawer();
  const kbMeasured = useKeyboardInsets({ active: !docsDrawer.open });
  const kbInset = docsDrawer.open ? 0 : kbMeasured;
  const { busy: restarting, ensure: ensureNow } = useEnsure();
  const [terminalOpen, setTerminalOpen] = useState(false);
  // D-286 (was D-B4-13)'s nonce. Bumped by the transcript's one `Answer` control; read by
  // `DialogSheet` to clear a dismissal the reader had made. It carries no
  // answer and cannot send — raising the sheet is the entire contract.
  const [raise, setRaise] = useState(0);
  // D-6326: is the INLINE ask card mounted (the desk)? Told by `DialogSheet` through `AskSurface`, so one fact answers
  // for the transcript (its live ask card points at the card), the Escape interrupt (it stands down) and the composer
  // (Send holds). A phone's sheet never reports, so none of the three changes there.
  const [askInline, setAskInline] = useState(false);
  // The transcript's row callbacks keep their identity across this screen's renders (desktop polish Task C7): each is a
  // prop of every row, so a new one on every render (a roster answer, a status word) would draw every row again.
  // D-6326 (R89): Retry is a send, held while the inline card is mounted (the bubble's button is disabled for the same
  // fact); nothing is queued to go when the card leaves.
  const onRetry = useCallback((key: string): void => {
    if (askInline) return;
    useStore.getState().retry(key);
  }, [askInline, useStore]);
  const onDiscard = useCallback((key: string): void => { useStore.getState().discard(key); }, [useStore]);
  const onLoadOlder = useCallback((): void => { useStore.getState().loadOlder(); }, [useStore]);
  const onAnswer = useCallback((): void => { setRaise((n) => n + 1); }, []);
  // Lifecycle surfaces behind the overview card's closing rows (the header's ⋯ menu until desktop polish wave 232).
  const [swapOpen, setSwapOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  // Where each was opened from, read as it opens, for the focus on its close when the opener has gone (`openerReturn.ts`):
  // the Archive row turns into Restore once the session is put away.
  const swapFrom = useRef<Opener | null>(null);
  const archiveFrom = useRef<Opener | null>(null);
  // Archive and Restore (desktop polish wave 240, review 5188 B1 and B2): the frame that shows the session put away, or
  // restored, replaces the row the act ran from, and the focus it held falls. The act's opener is kept here, with the
  // put-away state that frame brings, until the frame comes; the effect below then places the focus as a sheet's close
  // does. Armed by Restore's press and by an archive's answer, never by a cancelled sheet.
  const turnFrom = useRef<{ from: Opener | null; putAway: boolean } | null>(null);
  const putAway = live !== null && isPutAway(live);
  const putAwayNow = useRef(putAway);
  putAwayNow.current = putAway;
  const [picker, setPicker] = useState<'model' | 'effort' | null>(null);
  const [reapOpen, setReapOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const composerRef = useRef<HTMLDivElement>(null);
  // The session pane (the chat and its overview card) and the chat in it (session overview card, wave B): the pane's own
  // width places the card, and a pointer down in the chat closes a floating one.
  const paneRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  // A routing write in flight, until the fleet frame reads it back — the
  // badge, its 60s timer and every carve-out that cancels it live in
  // `useQueuedRoute`. `live` is read below; `routeInfo` is read further down,
  // so the hook takes the same question in its own words.
  const queued = useQueuedRoute(live, (live?.route ?? null) !== null);

  useEffect(() => {
    // Session sockets live with the screen: resume rides `?since=` on return.
    useStore.getState().connect();
    return () => useStore.getState().disconnect();
  }, [useStore]);

  // Opening a session IS the ack — the honest signal that a human looked.
  // Keyed on `id`, not fired only once: navigating from one session straight
  // to another (no intervening fleet-screen visit) mounts this component
  // fresh with a new `id`, and that session is exactly as "seen" as one
  // reached via the fleet list.
  //
  // `bucketSince` rides along and is in the deps for two reasons. It floors
  // the stamp against the FLEET HOST's clock (seen.ts's `stampFor`: a device
  // running behind writes an ack older than the episode it just read, and the
  // badge never clears). And on a deep link the fleet snapshot has not landed
  // at mount, so the first fire has no episode to floor to — this re-fires
  // once it arrives. It is not a per-tick write: the dep is the timestamp
  // itself, so it fires only when the session actually enters a new episode,
  // which is exactly the episode this open screen is showing its human.
  const bucketSince = live?.bucketSince ?? null;
  useEffect(() => {
    ack(id, Date.now(), bucketSince);
  }, [id, bucketSince]);

  // Published on :root, not on .chat — ToastHost is not inside this subtree, and
  // custom properties only inherit downward. Cleared on unmount so the fleet
  // screen keeps the plain offset.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      document.documentElement.style.setProperty(
        '--composer-h', `${Math.round(entry!.contentRect.height)}px`);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty('--composer-h');
    };
  }, []);

  // id is `${wrapper}:${project}` — the header's identity before /ws/fleet lands.
  const wrapperFromId = id.split(':', 1)[0] ?? id;
  const project = live?.project ?? (id.slice(wrapperFromId.length + 1) || id);
  const wrapper = live?.wrapper ?? wrapperFromId;
  // R3: the session view's repo label is unconditional — not conditioned on
  // a card's context. `projects` is the fleet store's last successful
  // `/api/projects` read (Task 7). Three conditions render nothing here: no
  // read yet on this store instance (`projects === null`, D-3013), no row
  // for this project in that read, or a row whose `repo` is not `named` —
  // all three collapse deliberately at `repoLabel`, the one reader.
  const repo = repoLabel(projects?.find((r) => r.name === project)?.repo);
  // Chat reading Task L (D-8062): what the chat knows to resolve a name, for `ChatRef` and `linkify`. The ids the console
  // holds (the runs frame, the Waiting on you list and its cleared rows) are read as one string each, so a frame that changes
  // none of them changes no context and re-renders no name.
  const runIdsKey = useFleet((s) => s.runs.map((r) => r.id).join(','));
  const itemIdsKey = useFleet((s) => (s.waiting === null ? '' : [...s.waiting.items, ...s.waiting.cleared].map((i) => i.id).join(',')));
  // Desktop polish Task C21 (D-8172): whether this session claims an open run whose repository is not its home one, read as
  // one boolean, so a runs or projects frame that does not change the answer changes no context and re-renders no name.
  const runsElsewhere = useFleet((s) => claimsRunElsewhere(id, repo, s.runs, s.projects));
  const branch = live?.branch ?? null;
  const chatRefs = useMemo((): ChatRefContext => ({
    repo, project, branch, knownRuns: idSet(runIdsKey), knownItems: idSet(itemIdsKey), runsElsewhere,
  }), [repo, project, branch, runIdsKey, itemIdsKey, runsElsewhere]);
  const activeRuns = fleetRuns.filter((r) => !isRunClosed(r));
  const factsNow = useNow(30_000);
  // Review 3651 F1: the coordination reader gets this clock, so a worker's header reads a coordinator whose only wait is
  // a spawn in flight as waiting (`WAITING_ON_WORKERS`), the word that coordinator's row, header and lamp say.
  const coordination = live === null ? null
    : coordinationOf(live, parent === null ? [] : [parent], activeRuns, parentWorkersBusy, factsNow);
  // D-5545: the header's facts, from the model the fleet card reads, over the same inputs the card is given —
  // the active run and coordinator (`childRunContext`), whose code (`coordinationOf`), the project's pool
  // (`placementOfRow`, the cards' own spelling) and the coordinator's presence (`coordinatorPresence`, the orphan
  // marker's) — so the header can never know less than the card.
  const lookup = (sid: string): FleetSession | null => (parent !== null && parent.id === sid ? parent : null);
  const parentId = live === null ? null : parentIdOf(live, activeRuns);
  // Desktop polish Task C7, review 1128: the transcript's day, from this same clock. A row whose words read the clock
  // (the usage-limit pill) draws again when it changes, within one tick of local midnight. The row barrier skips the
  // day for every other row, so midnight alone redraws none of them; a bubble that another prop change redraws after
  // midnight sees the new day too, which costs it one memo miss and no markdown work (`ChatMarkdown`'s own memo).
  const day = dayKey(factsNow);
  const presence = parentId === null ? null : coordinatorPresence(parentId, lookup(parentId), fleetFrameSeen);
  const facts = live === null ? null : sessionFacts({
    session: live, now: factsNow, roster,
    projectPool: poolOfPlacement(placementOfRow(projects?.find((r) => r.name === live.project))),
    childRun: childRunContext(live, activeRuns, lookup),
    workingOn: coordination?.workingOn ?? null,
    coordinator: presence,
    coordinatorTitle: parentId === null || presence === null ? null : orphanGuidance(parentId, presence),
    worktrees: delegation === null ? null : worktreesOf(readDelegation(delegation).leases, worktreeKey),
    claudeLatest,
    claudeLaneLatest,
    workersBusy,
  });

  // Routing slice 6, Task 4: once `live.route` rides the wire, the pickers'
  // active row and the header's queued badge are DERIVED from it instead of
  // this screen's own optimistic `queued` state below. `route: null` (an
  // older ccd, or a session it has never routed) leaves every line here
  // inert and `queuedField` below falls through to exactly today's
  // behaviour — S6-R4's "nothing changes" contract.
  // Everything the ROUTING RECORD says, read once (`routeView`): the two
  // intended values, the two inert lanes, the two unreadable fields, and the
  // wire's own queued verdict. Pure, and ~95 lines of branch-by-branch
  // reasoning that had nothing to do with rendering.
  const routeInfo = live?.route ?? null;
  // D-8406: the lane's model files, which name each class's model in the picker and give its readback. The view's
  // transient word (R3b fix round 1, F2) is said in the picker's note, beside the last good read it kept.
  const laneView = useLaneModelsView(wrapper, undefined, picker === 'model');
  const laneModels = laneView.read;
  // D-8686: the roster row decides which option lists the two pickers show (`modelListProvider`).
  const entry = entryFor(roster, wrapper);
  const route = routeView(live, wrapper, entry, accountProvider(roster, wrapper), laneModels);
  // Wave 231 (spec §2.8): what the record says of the model and effort beyond their values (an ask not read back yet, a field
  // the lane sets, a read that failed), in the routing line's words, which the Session chips' pending marks say (the card's
  // Routing section, which drew the line, is gone).
  const marks = live === null ? undefined : routingLine(live, route, accountLabel(roster, wrapper), laneModels).chipMarks;
  const { classIntended, effortIntended, classInert, effortInert,
          classUnreadable, effortUnreadable } = route;
  // Exclusively one source or the other, never both: with `route` present the
  // wire is the sole answer (a stale local write must not re-light a badge
  // the wire already cleared); with `route: null`, today's local state.
  const queuedField: RouteField | null =
    routeInfo !== null ? route.wireQueuedField : queued.field;
  // A direct roster lookup, not a re-parse of a colour-token NAME: this used
  // to derive `data-acct` by stripping `--acct-` off `accountColorVar`'s
  // return value, which worked only for a wrapper whose colour happened to be
  // an `--acct-*` token. `claude-lab0`'s `colorVar` used to be the non-hue
  // `--ink-tertiary` (no account had it as a real hue), so the strip found no
  // `--acct-` prefix, `acct` came back `undefined`, and lab0 rendered in
  // `claude`'s cyan — a real user-visible bug this lookup closes, since
  // `accountHue` returns `undefined` for an unrostered wrapper and nothing
  // else.
  //
  // `'unknown'`, never a bare `undefined` here (fix round 1, finding 4): an
  // `undefined` value makes React omit the `data-acct` attribute entirely, no
  // `[data-acct]` rule in tokens.css matches, and `--acct-active` is left at
  // `:root`'s default — which is `--acct-cyan`. Before the roster arrives (or
  // for a wrapper it genuinely does not carry), every OTHER account used to
  // flash cyan — a real hue that reads as "this is the claude account" rather
  // than "unknown" — for exactly as long as the first `/api/accounts` poll
  // takes. `[data-acct='unknown']` (tokens.css) rebinds `--acct-active` to
  // neutral ink instead, the same fallback pair `accountColorVar` and
  // `SwapSheet`'s `AccountRow` already use for a hue-less wrapper.
  const acct = accountHue(roster, wrapper) ?? 'unknown';

  // The stream sends status only on change — until its first frame the fleet
  // snapshot speaks for the session (same fallback the header does), so a
  // dead session is read-only and a busy one wears the caret from first paint.
  const effectiveStatus = liveStatus(status, live);
  // D-6325: who asks, for the header of every ask surface. The held line comes from the header's own gated words
  // (`heldCoordinatorWords`: only a `working` row), so a dead or idle row that keeps a stale `withCoordinator` shows none.
  const heldWords = heldCoordinatorWords(live, status);
  const asker = live === null
    ? null
    : { session: sessionLabel(live), project: live.project, held: heldWords === null ? null : heldAskLine(heldWords.short) };
  const dead = effectiveStatus === 'dead';
  const pulsing = chatPulsing(live, effectiveStatus);
  const loading = uuid === null && missingFile === null;
  // An UNMEASURED absence is not an empty chat. When the resolver could not
  // finish looking (§5.2's `searchComplete: false`, which §5.5 makes routine
  // in remote mode) the banner below states the real fact and this screen
  // says nothing further — "No messages yet" over a host nobody could read is
  // exactly the confident empty chat this spec exists to delete. `fileMeasured`
  // gates the same way, one seam further in: a search can finish and still not
  // have measured the transcript itself (D-114). A COMPLETE, MEASURED search
  // that found nothing keeps the empty state: there genuinely is no
  // transcript, and that is worth saying.
  const empty = !loading && events.length === 0 && pending.length === 0 && searchComplete && fileMeasured;

  // The substrate gate (spec §4): under a standing fault the console cannot
  // SEE this session, so the destructive controls this screen owns — the
  // dead banner's Restart, the archive sheet (which re-reads it as it fires) and the header's Restore of a main
  // checkout (the same `/ensure` request as Restart) — refuse rather than fire at a
  // pane nobody can measure. Read through `substrateFault`, never
  // `live.substrate`: the live frame is cast, not revived, so an older
  // server's row lacks the key at runtime. `faultTitle` is SessionLine's
  // chip's own `tmux unreachable — <reason>` string — `substrateFaultText`
  // now, which is what this comment claimed for seven copies of it.
  const fault = live === null ? null : substrateFault(live);
  const faultTitle = live === null ? undefined : substrateFaultTitle(live);
  // D-5242: a sleeping session wakes when this screen shows it (`useWakeOnOpen`); until its row reads alive the
  // screen says so, offers Wake, and keeps the composer shut, so nothing is typed toward a pane that does not exist.
  const { asleepAt, waking, pending: wakePending, wake } = useWakeOnOpen(id, live, fault);
  const asleep = asleepAt !== null;

  const restart = (): Promise<void> =>
    ensureNow(id, (err) => `Couldn't restart — ${err instanceof Error ? err.message : String(err)}`);

  // Confirm-free: esc just sends. A 409 means the turn already ended — say so
  // quietly; anything else is a real failure. `background-only` (D-5236): the
  // main turn ended over background work the server would not Escape, because
  // Escape stops none of it — the toast says what still runs.
  const interrupt = async (source: 'keycap' | 'escape-key'): Promise<void> => {
    try {
      await api.interrupt(id, source);
    } catch (err) {
      const bg = err instanceof ApiError && err.status === 409 ? backgroundOnlyRefusal(err.body) : null;
      if (bg !== null) {
        toast(`The main turn has finished; ${backgroundTasksClause(bg)}.`
          + ` Escape would not stop ${bg.count === 1 || bg.count === null ? 'it' : 'them'}.`);
      } else if (err instanceof ApiError && err.status === 409) {
        toast(refusalText(err, INTERRUPT_REFUSAL_TEXT) ?? INTERRUPT_REFUSAL_TEXT['not-busy']);
      } else {
        toast(`Couldn't stop — ${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }
  };

  const openTerminal = (): void => setTerminalOpen(true);

  // Model / effort are one-tap: the chooser sheets write the routing record
  // (`api.route`) and ccd types it into the pane, session-only keystrokes —
  // never a slash command sent straight from here (a context-window switch
  // still surfaces its own confirm through DialogSheet).
  const changeModel = (): void => setPicker('model');
  const changeEffort = (): void => setPicker('effort');
  const pick = async (o: PickOption): Promise<void> => {
    setPicker(null);
    queued.clear();
    // Fix round 2, finding 2: once `route` rides the wire (`routeInfo !==
    // null`), it is the WHOLE STORY for this field — `queuedField` above
    // already derives straight from it, never from this local `queued`
    // state. Arming the 60s timer here regardless used to pop "Routing
    // queued; the pane has not confirmed it yet" a minute later for a field
    // the wire already read back (or, worse, one on `route.inert` — ccd will
    // never apply it on this lane, so nothing was ever going to confirm it)
    // — contradicting the very sheet/badge this same tap just updated. Keep
    // the optimistic local state only for the tap's own moment on a session
    // `route` says nothing about yet; an unrouted session keeps exactly
    // today's behaviour below.
    //
    // The timer, when armed, is installed in the SAME statement sequence as
    // `setQueued`, before the `await` below (fix round 1, finding 1) — not
    // after the write resolves. A fleet frame (or `route --apply`'s own pane
    // keystroke) can read the write back WHILE the HTTP request is still in
    // flight, and the read-back effect's `clearQueuedTimer()` has to find a
    // real timer at that moment or the resumed continuation below installs a
    // fresh one for a write that is already confirmed — a false 60s "not
    // confirmed" toast. Installing it here also means this call's own
    // leading `clearQueuedTimer()` always cancels a PRIOR pick's real timer,
    // never a not-yet-installed one, so a fast second tap can no longer leak
    // the first pick's handle.
    if (routeInfo === null) queued.arm(o.route.field, o.route.value, o.readback);
    try {
      await api.route(id, o.route.field, o.route.value);
      // Neither value leaves a mark the pane can read back — `auto` clears no
      // slider position it can be measured against, and `default` is what the
      // wrapper falls back to with no distinguishing model string of its own.
      // Absence, not a lie, so the 2xx response IS the confirmation. The
      // timer installed above must be cancelled here too, or it outlives its
      // own confirmation and fires the false toast 60s later. A no-op when
      // `routeInfo !== null` never armed one in the first place.
      if ((o.route.field === 'effort' && o.route.value === 'auto')
          || (o.route.field === 'class' && o.route.value === 'default')) {
        queued.clear();
      }
    } catch (err) {
      queued.clear();
      toast(failedTo('apply that', err), 'error');
    }
  };

  // The header's Restore, for a session already put away (workspace lifecycle §5.2): a workspace is restored, a main
  // checkout ensured (`restoreSession`). The header's "Stop session", its confirm and `stopSession` are gone: stop and
  // archive are one feature, and its sheet re-checks the substrate fault at the moment it fires.
  const restoreNow = async (): Promise<void> => {
    if (live === null) return;
    // Armed at the press, before the answer: the frame that restores it may come first.
    turnFrom.current = { from: openerNow(), putAway: false };
    try {
      await restoreSession(live);
    } catch (err) {
      turnFrom.current = null;
      toast(failedTo('restore', err), 'error');
    }
  };

  // The session's flows (W2 Task S2d, D-5466): the overview card's rows, the chips' and the header's doors and the PR
  // sheet run these, whichever skin's chrome is mounted.
  const actions: SessionActions = {
    changeModel,
    changeEffort,
    openHistory: () => setHistoryOpen(true),
    moveAccount: () => { swapFrom.current = openerNow(); setSwapOpen(true); },
    archive: () => { archiveFrom.current = openerNow(); setArchiveOpen(true); },
    restore: () => void restoreNow(),
    openTerminal,
    reapWorkspace: () => setReapOpen(true),
  };
  // Placed after each sheet's own give-back (its effect's cleanup runs first): an opener still on the page took the focus
  // back; one that went (Archive, now Restore) hands it to the row in its place, else the card (desktop polish wave 232).
  useEffect(() => {
    if (swapOpen) return;
    const from = swapFrom.current;
    swapFrom.current = null;
    placeAfterClose(from, SWAP_DOORS);
  }, [swapOpen]);
  useEffect(() => {
    if (archiveOpen) return;
    const from = archiveFrom.current;
    archiveFrom.current = null;
    placeAfterClose(from, ARCHIVE_DOORS);
  }, [archiveOpen]);
  // The archive answered: the sheet closes now, and the frame that turns Archive into Restore usually comes after it
  // (measured: the door answers after its `ccd` run and pushes no frame). A frame already here was placed by the close.
  const onArchived = (): void => {
    if (!putAwayNow.current) turnFrom.current = { from: archiveFrom.current, putAway: true };
  };
  useEffect(() => {
    const armed = turnFrom.current;
    if (armed === null || armed.putAway !== putAway) return;
    turnFrom.current = null;
    placeAfterClose(armed.from, ARCHIVE_DOORS);
  }, [putAway]);

  // The desktop Escape interrupt, once, here: neither skin's chrome holds it (W2 Task S2d). `busy` is `liveStatus`,
  // the one derivation the header's chip reads too.
  useEscapeInterrupt({
    busy: effectiveStatus === 'busy',
    onInterrupt: () => void interrupt('escape-key'),
    askInline,
  });

  // The chrome is the skin's (W2 Task S7c, D-5471): Refined's short header, or the shared header where a skin places
  // none (Instrument until S12) and outside a frame, as most suites render this screen. A part takes no props, so the
  // header's inputs reach it through `SessionChromeInputs`.
  const frameSet = useFrameSet();
  const SkinChrome = frameSet?.SessionChrome ?? null;
  // WHERE THE OVERVIEW CARD STANDS (session overview card, plan wave B): from the desk query and the session pane's own
  // measured width, never the window's, so a wider left panel moves it live (`overviewPlacement`, the one decider).
  const desk = useDesk();
  const paneWidth = useMeasured(paneRef, paneWidthOf);
  const placement = overviewPlacement(desk, paneWidth);
  // ONE INSTANCE PER WIDTH (W2 Task S8, D-5474, generalised): where the card holds the plan, the mail and the helpers
  // (every desk width, open or folded), the chat does not render their strips; on a phone they stay in the chat.
  const cardHoldsStrips = overviewHoldsStrips(placement);
  // The header's height on the pane, for a floating card to stand under it (`overview.css`), re-measured as the header
  // wraps. Re-found on a skin switch, which replaces the chrome and its header node.
  useEffect(() => {
    const pane = paneRef.current;
    const head = chatRef.current?.querySelector<HTMLElement>(':scope > .chat-head') ?? null;
    if (pane === null || head === null) return undefined;
    const publish = (): void => { pane.style.setProperty('--session-head-h', `${head.offsetHeight}px`); };
    publish();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(publish);
    ro.observe(head);
    return () => ro.disconnect();
  }, [frameSet]);
  const programmeSlug = live === null ? null : sessionProgramme(live, fleetRuns);
  const chromeInputs: SessionHeaderProps = {
    session: live,
    status,
    statusUpdatedAt,
    roster,
    repo,
    coordination,
    facts,
    onInterrupt: (source) => void interrupt(source),
    onBack: () => navigate(FLEET_PATH),
    queuedField,
    // PL11 (D-7986; spec §2, D30): the card's Programme section uses the session's programme, read off its row and the runs
    // it already holds, and named by the programme's title (review 1537 A10).
    programme: programmeSlug === null ? null : { slug: programmeSlug, title: programmeTitle(programmeSlug, fleetRuns) },
    fallback: deepLinkFallback(id, roster, projects, { title: project, wrapper }),
    ...(marks === undefined ? {} : { marks }),
  };

  return (
    // The drawer opener reaches everything the screen renders, the flows' sheets included (spec 2026-11-30 §3.2).
    <DocsDrawerOpenerContext value={docsDrawer.opener}>
    <SessionFlows key="session-flows" session={live} actions={actions}>
    {/* THE SESSION PANE (session overview card, plan wave B): the chat and the overview card, keyed children in one fixed
        order, so the chat (and the composer in it) keeps its node whatever the card does. The card is keyed by the
        session id: the next session mounts it afresh, so a column folded for one visit opens again on the next.
        THE ONE TIMERS READ (wave 241, spec 2.9): the provider wraps the pane at every width, so the session's timers are read
        once and live while the phone's sheet is closed and the card is not in the document: the card's Timers section and the
        handle's pending count both take it from here, and nothing else on the page asks for the timers. */}
    <SessionTimersProvider sessionId={id}>
    <div className="session-pane" ref={paneRef} data-overview={placement}>
    <div
      key="chat"
      ref={chatRef}
      className="chat"
      // The fallback focus when the Docs drawer closes and its link has gone (spec 2026-11-30 §6.3): a named region.
      tabIndex={-1}
      role="region"
      aria-label={live === null ? id : sessionLabel(live)}
      data-acct={acct}
      data-ask-inline={askInline ? 'true' : undefined}
      data-kb={kbInset > 0 ? 'true' : undefined}
      style={kbInset > 0 ? { paddingBottom: kbInset } : undefined}
    >
      {/* THE COMPOSER NEVER MOVES (D-5466): the chrome, the transcript, the strips and the composer are keyed children
          in one fixed order, so a switch replaces the chrome alone and the composer keeps its node and its text. */}
      <SessionChromeInputs key="chrome" value={chromeInputs}>
        {SkinChrome !== null ? <SkinChrome /> : <SessionHeader {...chromeInputs} />}
      </SessionChromeInputs>

      {conn === 'down' && (
        <div className={`chat-banner chat-banner--offline ${ATTENTION_DOT}`} role="status">
          Reconnecting…
        </div>
      )}

      {/* Rung 6 landed (§5.1, §5.2): the transcript being tailed lives under
          ANOTHER account's config dir — history a pre-fix swap left frozen
          where it was (M2: 17 of 23 rows carry residue like this on disk
          right now). It is real history and it renders; it is never rendered
          SILENTLY, because the operator has to know whose file this is before
          reading it as this account's conversation.

          The NAME degrades, the disclosure does not (final review, Minor 5).
          `foreignAccount` arrives on a cast frame from an independently
          versioned server, and an empty string sails through both the store's
          `?? null` and this `!== null` gate — measured at HEAD as "read from
          , not this session's own account." Suppressing the banner for it
          would trade a cosmetic defect for the exact silence D4 is about: a
          server saying "this came from somewhere else" but failing to say
          where is still a disclosure the operator needs. `accountLabel`
          already falls back to the raw id for a wrapper the roster does not
          have; this is the one step past that, where there is no id either. */}
      {strandedAccount !== null && (
        <div className="chat-banner" data-stranded="true" role="status">
          <span className="banner-copy">
            {`Stranded history — read from ${accountLabel(roster, strandedAccount).trim() || 'another account'}, not this session's own account.`}
          </span>
        </div>
      )}

      {/* Two different facts, two different sentences. A COMPLETE, MEASURED
          search that found nothing keeps today's wording. An INCOMPLETE
          search, or a complete one that could not measure the transcript
          itself (D-114), says the host could not be read — never "there is
          no transcript", which is the overloaded-null rule (b) forbids at a
          seam. `!fileMeasured` alone (missingFile === null, missing: false)
          reaches this banner too — the fourth combination, a present
          transcript whose bytes could not be read. */}
      {(missingFile !== null || !fileMeasured) && (
        <div className="chat-banner chat-banner--missing" role="status">
          <span>
            {searchComplete && fileMeasured
              ? "Can't find this session's transcript"
              : "Can't read the fleet host right now"}
          </span>
          <span className="banner-path">{missingFile ?? file ?? ''}</span>
          <Button variant="ghost" size="fit" onClick={openTerminal}>
            Open terminal
          </Button>
        </div>
      )}

      {/* ONE banner for a screen with no running pane. A dead row (no marker) is read-only and offers Restart; a
          sleeping one (D-5242) reads "Waking…" while its wake is out, and offers Wake, in the calm banner. */}
      {(dead || asleep) && (
        <div className={asleep ? 'chat-banner chat-banner--asleep' : 'chat-banner chat-banner--dead'} role="status">
          <span className="banner-copy">
            {asleep
              ? waking ? 'Waking…' : `${hibernatedWords(asleepAt, Date.now())} ago — the chat is read-only until it wakes.`
              : 'Not running — the chat is read-only.'}
          </span>
          <Button
            variant="ghost"
            size="fit"
            className="flex-none"
            onClick={asleep ? wake : () => void restart()}
            disabled={(asleep ? wakePending : restarting) || fault !== null}
            title={faultTitle}
          >
            {asleep ? 'Wake' : restarting ? 'Restarting…' : 'Restart session'}
          </Button>
        </div>
      )}

      <div key="body" className="chat-body">
        {loading ? (
          <div className="chat-skel">
            <Skeleton lines={1} className="skel--user" />
            <Skeleton lines={3} className="skel--assist" />
            <Skeleton lines={1} className="skel--user" />
            <Skeleton lines={2} className="skel--assist" />
          </div>
        ) : empty ? (
          <div className="chat-empty">
            <p className="chat-empty-mark" aria-hidden="true">
              ❯
            </p>
            <p className="chat-empty-title">No messages yet</p>
            <p className="chat-empty-copy">
              Say what you need — it lands in this session's Claude and the reply streams back
              here.
            </p>
          </div>
        ) : (
          <ChatRefsContext value={chatRefs}>
            <ChatList
              id={id}
              events={events}
              pending={pending}
              busy={pulsing}
              onRetry={onRetry}
              onDiscard={onDiscard}
              askPending={askPending}
              askWait={askWait}
              askBelow={askInline}
              answerLabel={answerLabel}
              onAnswer={onAnswer}
              day={day}
              older={older}
              onLoadOlder={onLoadOlder}
            />
          </ChatRefsContext>
        )}
      </div>

      {/* D-6326: the ask, answered where it is asked. At the desk the controller draws an inline card here, between the
          transcript and the strips, in a keyed slot of its own (never keyed by the skin, so a switch keeps the card
          and the composer's text); on a phone it draws the Sheet, which portals, and this slot holds nothing. */}
      <DialogSheet
        key="ask"
        id={id}
        store={useStore}
        onOpenTerminal={openTerminal}
        raise={raise}
        asker={asker}
        onInline={setAskInline}
      />

      {/* The strips in ONE container under the transcript, in both skins (W2 Task S7c). At a desk the overview card holds
          the mail, the helpers and the plan instead (session overview card, wave B); on a phone they stay here. The timers
          and the work state are in no strip at any width (wave 241, spec 2.9): the card draws both, the phone's sheet too,
          and the handle below names the pending timers. */}
      <div key="strips" className="chat-strips">
        {/* Above the plan, which stays the composer's neighbour. */}
        {!cardHoldsStrips && <MailStrip mail={mail} />}

        {/* Session helpers H2 (D-8872): the session's subagents and workflows, between the mail and the plan, where the
            workflow strip of D-5560 sat; at a desk the card holds them instead, as it holds the mail and the plan. */}
        {!cardHoldsStrips && <HelpersStripFor store={useStore} />}

        {/* Sits between the conversation and the composer — where the TUI puts it,
            directly above the prompt you're about to type into. */}
        {!cardHoldsStrips && <TaskStrip tasks={tasks} untouchedFor={staleFor(tasksTouchedAt, Date.now())} />}

        {/* The overview card's handle on a phone (session overview card, plan wave C): the strips' last keyed row, right
            above the composer, so it covers neither and the composer keeps its node as it comes and goes. A tap or an
            upward pull opens the card's sheet. Inside the strips, not beside them (the coordinator's ruling on a short
            phone, wave 215): the rule that yields height on a screen too short (the strips shrink and scroll) covers it
            too, so the composer stays in the viewport and the handle keeps its 44 px, reached by scrolling the strip area
            there. Wave D, which slims the header, is where it stops needing that scroll. */}
        {overviewDoor(placement) === 'handle' && <OverviewHandle key="overview-handle" />}
      </div>

      {/* Plain measuring shell so ToastHost's --composer-h offset has something
          to observe — Composer.tsx itself carries no ref to forward. */}
      <div key="composer" ref={composerRef} className="composer-measure">
        <Composer
          // send/resolve take the same opts shape the store does, so both cross
          // straight through — attachments included.
          onSend={useStore.getState().send}
          pending={pending}
          id={id}
          disabled={dead || asleep}
          placeholder={asleep ? 'It is asleep — it can take a message once it wakes' : dead ? 'Restart the session to send' : `Message ${project}`}
          onResolve={useStore.getState().resolve}
          // Stop in the send slot (W2 Task S7b, D-5471): the same LIVE `busy` the Escape interrupt reads.
          busy={effectiveStatus === 'busy'}
          onInterrupt={(source) => void interrupt(source)}
          askUp={askInline}
          // This screen binds the Escape interrupt (`useEscapeInterrupt`, above), so the composer's spoken sentence names it
          // and the shortcut sheet lists Stop the turn (`composerKeys.ts`). Passed only beside the hook:
          // `refined-session.test.tsx` goes red on a page that passes it without calling the hook, or calls it without it.
          escapeInterrupt
        />
      </div>

      <PickSheet
        open={picker === 'model'}
        onClose={() => setPicker(null)}
        eyebrow="model"
        title="Choose a model"
        note={lanePickerNote(laneModels, laneView.transient)}
        options={modelOptions(
          wrapper, entry, laneModels, live?.model ?? null,
          routeInfo
            ? {
              intended: classIntended, inert: classInert, unreadable: classUnreadable,
              // Whole-branch review M1: `.degraded` is a CLASS, so it reaches
              // the model picker alone — the effort sheet below passes none.
              degraded: routeInfo.degraded,
            }
            : undefined,
        )}
        onPick={(o) => void pick(o)}
      />
      <PickSheet
        open={picker === 'effort'}
        onClose={() => setPicker(null)}
        eyebrow="effort"
        title="Reasoning effort"
        options={effortOptions(
          wrapper, entry, route.effortLevels, live?.effort ?? null, live?.ultracode ?? false,
          routeInfo ? { intended: effortIntended, inert: effortInert, unreadable: effortUnreadable } : undefined,
        )}
        onPick={(o) => void pick(o)}
      />
      <SwapSheet
        // `home: null` — not `wrapper`. With no live row there is no home
        // account to read, and W3 §3.4's copy names the account a swap returns
        // to; naming the one it is leaving would be a guess wearing a fact's
        // clothes. `SwapSheet` renders the unnamed form for null.
        //
        // `held` is OMITTED from the synthetic row for the same reason, and
        // the omission is the answer, not an oversight (see `SwapSheetProps`):
        // a hold is read off the live fleet row, there is no live fleet row
        // here, so nobody measured it. `held: null` would claim this session
        // is unheld and earn it §3.4's unconditional return promise — which
        // §3.3 made false for a held session. The sheet hedges instead.
        session={live ?? { id, wrapper, project, home: null }}
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        fleet={useFleet}
      />
      {/* The one Archive (workspace lifecycle §5.2). No `onStopOnly`: "Stop only" survives in the actions sheet alone. */}
      <ArchiveSheet session={live} open={archiveOpen} onClose={() => setArchiveOpen(false)} onArchived={onArchived} fleet={useFleet} />
      <TerminalDrawer id={id} open={terminalOpen} onClose={() => setTerminalOpen(false)} />
      <DocsDrawer {...docsDrawer.drawer} fallbackFocus={() => chatRef.current} />
      <HistoryTab id={id} open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <ReapSheet
        session={live}
        open={reapOpen}
        onClose={() => setReapOpen(false)}
        onReaped={() => { setReapOpen(false); navigate(FLEET_PATH); }}
      />
    </div>
    <OverviewCard key={id} inputs={chromeInputs} placement={placement} chatRef={chatRef} />
    </div>
    </SessionTimersProvider>
    </SessionFlows>
    </DocsDrawerOpenerContext>
  );
}
