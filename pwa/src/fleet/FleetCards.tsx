// The fleet's project cards (W2 Task S10, D-5473): the list `FleetScreen` drew inline until this task, lifted whole so
// two skins can place ONE list. Refined's fleet column draws it as before; Instrument's table (`FleetTable`) draws it
// in its project mode, so the cards' doors (the pool, archive-all, add workspace) and the rollup's rules (D-6088: an
// inactive project collapses, a coordinator's workers fold into one line, a row the operator is reading never moves,
// D-6090) hold in both skins, from one source. Nothing here was rewritten: the reads, the clock and the rollup's reset
// are the ones `FleetScreen` carried, moved with their comments.
//
// MEMOISED (C9, D-6441): the tree and the rollup are rebuilt only when what they read changes, and every callback a
// card is handed is stable, so `ProjectCard` and `SessionLine` (both `memo`'d, `lineProps.ts`) re-render only for what
// changed: a one-row frame rebuilds the tree, so the cards re-render, but one `SessionLine` only; a chrome change with
// the same fleet re-renders no card. No one-second clock runs here: a spawning dispatch's readout ticks itself
// (`ProjectCard`'s `PendingSpawn`). The rollup's clock is read on every render (`useRollupClock`), but with the same
// fleet, preferences and selection the rollup is rebuilt only when its next boundary moves (`roll.next`: a window end,
// or since Task G1b a programme box's stall boundary), so it reads `roll.now` only then.
//
// It reads the chrome's store (`useFleetChrome`), the one `FleetScreen` itself checks it was handed, so the cards and
// the screen around them always describe one fleet.
//
// THE PROJECTS WITH NO SESSIONS (desktop polish wave 206): the cards the rollup's `splitNoSessions` answers have nothing
// live to draw go into one disclosure at the foot of the list, closed by default and kept per device in the fold set
// (`NO_SESSIONS_FOLD_KEY`). Open, it draws those cards exactly as the list does, their doors unchanged.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode, RefObject } from 'react';
import { BareRow } from '@overlord/ui';
import { fleetTree, type FleetTreeGroup } from './fleetTree';
import { ProjectCard } from './ProjectCard';
import { isRunClosed } from './runWords';
import { NO_SESSIONS_FOLD_KEY, useFolded, useRollupPrefs } from './foldState';
import { useHoldView } from './useHoldView';
import { landingLineHoldPart, landingMarkerOf } from './landingLineView';
import { useBoxClock } from './useBoxClock';
import { cardBoxes, foldedCard } from './programmeBoxes';
import {
  FIRST_DRAW, NO_HAND, landedAdds, noSessionsTitle, prunePrefs, rollupFleet, splitNoSessions, toggleChildren, toggleProject,
  type LastDraw,
} from './rollup';
import type { FleetSession } from '../../../shared/api';
import { useProjectedHome } from './useProjectedHome';
import { useFleetChrome } from './FleetChrome';
import { useFleetFlows } from './FleetFlows';
import { acksSnapshot, subscribeAcks } from '../lib/seen';
import './fleet.css';

export function FleetCards({ selectedId, onOpen }: {
  /** The open session, highlighted. */
  selectedId: string | null;
  onOpen: (id: string) => void;
}): ReactNode {
  const chrome = useFleetChrome();
  const useStore = chrome.store;
  const sessions = useStore((s) => s.sessions);
  const roster = useStore((s) => s.roster);
  const pools = useStore((s) => s.pools);
  const fleetFrameSeen = useStore((s) => s.fleetFrameSeen);
  // Delegation broker wave 4: the `delegation` frame, `null` when unavailable — never defaulted to an empty one, so
  // an older server's screen claims nothing (spec §5.13).
  const delegation = useStore((s) => s.delegation);
  // The unseen watermark, subscribed as `FleetScreen` subscribes it (seen.ts publishes; no re-read of storage).
  const acks = useSyncExternalStore(subscribeAcks, acksSnapshot);
  const flows = useFleetFlows();
  const projects = chrome.projects;
  const open = onOpen;
  // The same active-only list the screen's runs line counts (`isRunClosed`), read from the same frame.
  const runs = useStore((s) => s.runs);
  const activeRuns = useMemo(() => runs.filter((r) => !isRunClosed(r)), [runs]);
  const projected = useProjectedHome(true, useStore);
  // Task 4's clock, for the pending child's elapsed readout, is the readout's own now (C9, D-6441): `PendingSpawn`
  // runs `useNow(1_000)` while it is drawn, so a spawning dispatch ticks one readout, never this list. The cadence still
  // follows the content (the `SessionHeader`/`ToolCard` idiom `RunsScreen` adopted for the same window), and a fleet
  // with nothing spawning still runs no one-second timer at all: no pending row, no readout, no clock.
  // Fold state persists across navigation (foldState.ts) — useState here would
  // re-expand every project on the way back from a session.
  const [folded, toggleFold] = useFolded();
  // D-6088: the rollup's per-device preferences, and the clock its 30-minute window reads: one timer, for the next window
  // end or box stall boundary (`useBoxClock`), and the rollup reads `roll.now` only when it is rebuilt. A folded
  // card's "active … ago" runs its own 30 s interval (`ProjectCardHead`'s `LastActive`), so a quiet fleet runs that,
  // and no one-second timer.
  const [rollupPrefs, updateRollup] = useRollupPrefs();
  // Task G1b, G1d (D-7380, D-7373, D-7376): a programme box's threshold is the stall watch's own quiet time (the runs frame's,
  // read once in the store), its pause the coord frame's, and its clock this one, the hook the Status view reads too: the
  // timer also wakes when a box crosses its threshold (`nextStallBoundary`). The cards are handed the time read when `next`
  // last moved (`boxNow`): with the same runs, quiet time and pause no box crosses between two moves of `next`, so that time
  // reads every box's state as the real time would, and a memo'd card's props change only at a boundary or with a frame (C9).
  const { roll, boxNow, stallQuietMs, coordPaused } = useBoxClock(useStore, sessions, activeRuns);
  // The tree the cards draw, once, and its rollup over the same groups (D-6088). Memoised (C9): the rollup reads the
  // time when it is rebuilt, which is on a new tree, a new preference or selection, or a move of `roll.next` (a window's
  // end, or a box's stall boundary, where the rollup is rebuilt to the same answer: harmless, one rebuild a boundary).
  const tree = useMemo(
    () => fleetTree(sessions, projects.knownProjects, activeRuns, acks),
    [sessions, projects.knownProjects, activeRuns, acks]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `roll.next` stands for `roll.now`: it moves only at a boundary.
  const rollup = useMemo(() => rollupFleet(tree, rollupPrefs, roll.now, selectedId), [tree, rollupPrefs, selectedId, roll.next]);
  // Landing order wave 5k (D-9108): every card project's landing line, one read each on the one poll primitive, which
  // the chrome holds since desktop polish wave 216, so the overview card's Landing section reads the same poll (wave 218,
  // plan wave E2). Never spelled `landing` alone (`rings/pwa-one-owner`).
  const landingLine = chrome.landingLines;
  // Wave 206: which cards go into the section of projects with no sessions (`splitNoSessions`), and whether it is open.
  // The rule's holds read the last committed draw (a ref, written after each commit, so a draw never re-runs the split
  // for its own answer) and the card the operator's hand is on (`useCardHand`). A `+` in flight counts from the request
  // until the new row lands or the add fails (`awaitingRow`, review 4380 F3).
  const { adding, awaitingRow, rowLanded } = projects;
  const lastDraw = useRef<LastDraw>(FIRST_DRAW);
  const listRef = useRef<HTMLDivElement>(null);
  const hand = useCardHand(listRef);
  // Wave 216 (the coordinator's ruling 4): the card's landing marker counts as live, so a project with an entry and no
  // sessions stays out of the closed group; one reader decides whether the card draws it (`landingMarkerOf`).
  const split = useMemo(() => splitNoSessions(tree, (p) => ({
    landingLine: landingMarkerOf(landingLine.states.get(p)) !== null,
    adding: adding.has(p) || awaitingRow.has(p),
  }), selectedId, lastDraw.current, hand), [tree, landingLine.states, adding, awaitingRow, selectedId, hand]);
  useEffect(() => {
    lastDraw.current = { selectedId, holder: split.holder, section: new Set(split.noSessions.map((g) => g.project)) };
  }, [split, selectedId]);
  // The add's bridge ends when its card first draws a live row (`landedAdds`).
  useEffect(() => { for (const p of landedAdds(tree, awaitingRow)) rowLanded(p); }, [tree, awaitingRow, rowLanded]);
  const noSessionsOpen = folded.has(NO_SESSIONS_FOLD_KEY);
  // Rule 4's reset: a stored ▾ made in the other activity class, or an open worker line whose coordinator left, is
  // dropped — from a FRESH frame only, never from a cached snapshot (`fleetFrameSeen`). `prunePrefs` answers null when
  // nothing changes, so this writes nothing on an ordinary frame.
  // Keyed on what the reset reads — each card's class and the fleet's ids — so it runs when one of them moves.
  const pruneKey = `${[...rollup.cards].map(([p, c]) => `${p}:${c.cls}`).join('|')}#${sessions.map((s) => s.id).join('|')}`;
  useEffect(() => {
    if (!fleetFrameSeen) return;
    const ids = new Set(sessions.map((s) => s.id));
    updateRollup((p) => prunePrefs(p, rollup, ids) ?? p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pruneKey` is the dependency: it names every input read.
  }, [fleetFrameSeen, pruneKey, updateRollup]);
  // D-6090: a card rolled up or out on its own must not move the one the operator is reading (`useHoldView`); the list
  // itself is declared above, where the section's hand reads it.
  // A stall boundary can change which boxes a folded card keeps (spec §2.3) with no frame (Task G1b), so its part of the
  // key counts the kept boxes, by the composition the card itself draws (`cardBoxes`); an open card's is its rows. It counts
  // what a BOUNDARY moves and nothing else: a frame that grows a kept box's tray, or the more-line from 0 to 1, with the
  // same kept count grows the folded card with the key unchanged, as it did before G1b (review 1253 F1, left as it was).
  const holdKey = useMemo(() => {
    const groups = new Map(tree.map((g) => [g.project, g] as const));
    const kept = (p: string): number => {
      const g = groups.get(p);
      if (g === undefined) return 0;
      const { ranked } = cardBoxes(g.rows, g.runs, g.claimed, g.hues, boxNow, stallQuietMs, coordPaused);
      return foldedCard(ranked, [], []).keep.length;
    };
    // Wave 5k (F8, R8): a card's landing line joins its part; a card with none keeps today's part byte for byte. Since
    // wave 216 the card draws one marker line for it, so the part is the marker's presence.
    const line = (p: string): string => {
      const part = landingLineHoldPart(landingLine.states.get(p));
      return part === '' ? '' : `~${part}`;
    };
    // Wave 206: a card moving into or out of the section moves every card below its old place, so the section's members
    // and its fold join the key as a segment of their own, and the view holds across that move as across a roll-up. With
    // no such project the key is today's, byte for byte.
    const section = split.noSessions.length === 0 ? ''
      : `|#no-sessions:${noSessionsOpen ? 'open' : 'closed'}:${split.noSessions.map((g) => g.project).join(',')}`;
    return [...rollup.cards].map(([p, c]) => `${p}:${c.collapsed ? `-${kept(p)}` : c.rows.length}${line(p)}`).join('|') + section;
  }, [tree, rollup, boxNow, stallQuietMs, coordPaused, landingLine.states, split, noSessionsOpen]);
  useHoldView(listRef, holdKey);
  // "Archive all" in a card's Released fold (workspace lifecycle spec §5.1):
  // the cards read the loop's in-flight set, which the chrome holds (D-5468).
  // The ··· sheet's lifecycle, the guarded reap flow and the confirm's subject
  // are the chrome's too; this screen only opens them (`useFleetFlows`).
  const archiveAll = chrome.archiveAll;
  // The cards' callbacks, stable across renders (C9), so a memo'd card is handed the same function each time. The
  // project ▾ reads the NEWEST rollup from a ref: a toggle acts on the card as it is drawn now.
  const rollupRef = useRef(rollup);
  rollupRef.current = rollup;
  const onToggle = useCallback((key: string): void => {
    // A project's own key names its card; a sub-fold's key (`<project>::released`, `::archived`) names none.
    const card = rollupRef.current.cards.get(key);
    if (card !== undefined) updateRollup((p) => toggleProject(p, card, key));
    else toggleFold(key);
  }, [updateRollup, toggleFold]);
  const onToggleChildren = useCallback((id: string): void => updateRollup((p) => toggleChildren(p, id)), [updateRollup]);
  const onActions = useCallback((s: FleetSession): void => flows.openActions(s.id), [flows]);
  // Fleet-wide, by id: an orphan's coordinator is by construction NOT among its card's own sessions (D-3009).
  const byId = useMemo(() => new Map(sessions.map((s) => [s.id, s] as const)), [sessions]);
  const coordOf = useCallback((id: string): FleetSession | null => byId.get(id) ?? null, [byId]);

  const onToggleNoSessions = useCallback((): void => toggleFold(NO_SESSIONS_FOLD_KEY), [toggleFold]);

  // ONE spelling of a card, drawn in the list and in the section alike.
  const card = (g: FleetTreeGroup): ReactNode => (
        <ProjectCard
          key={g.project}
          group={g}
          onOpen={open}
          selectedId={selectedId}
          onAddWorkspace={flows.openAddWorkspace}
          projected={projected}
          placement={projects.placementFor(g.project)}
          poolFor={projects.poolFor}
          adding={projects.adding.has(g.project)}
          /* D-6088: the project fold and the worker lines are the rollup's (`rollup.ts`); the Released and
             Archived sub-folds keep `useFolded`. */
          rollup={rollup.cards.get(g.project)}
          /* Task G1b: the programme boxes' clock, threshold and pause (above). */
          boxNow={boxNow}
          stallQuietMs={stallQuietMs}
          coordPaused={coordPaused}
          onToggle={onToggle}
          onToggleChildren={onToggleChildren}
          onActions={onActions}
          roster={roster}
          pools={pools}
          onPool={flows.openPool}
          /* Task 4 (wave 2): THIS card's runs are the runs whose WORKER
             renders here — `runCard`, never `r.project`. A run kept on
             its worker's OWN project's card after the row moved would be
             spec §1's pure regression: one end on each card, no edge.
             Both lists are computed by `fleetTree` (D-5527), over the
             same card map as the rows; the filters described here live there. */
          runs={g.runs}
          /* The SECOND list (spec §3 F4): the runs this project is the
             HOME of, working somewhere else. NOT the exact complement of
             the filter above (D-2582): a run homed on a third project
             and working on a fourth is in NEITHER of this card's lists,
             and a crossing run appears in `runs` on the working card and
             in `abroad` on the home card — two different cards' lists —
             so there is no partition across cards either; the two
             filters are merely disjoint on this one card. What is true:
             that one asks where the work is, this one asks whose
             programme it is — and the two never merge, because only the
             first may reach `nestFleet`. `runHomeProject` rather than
             `r.homeProject`, for the house rule its own docstring
             gives — one reader per field — not because the tolerance is
             load-bearing at THIS `===` comparison: an older server's
             missing key makes `runHomeProject(r)` `null` and a raw
             `r.homeProject` `undefined`, and either one `=== g.project`
             is false, so the failure mode without the tolerant reader
             would have been a crossing run silently missing its abroad
             line on an older server, never every run landing on every
             card. And this predicate SPECIALIZES `crossingNote`'s
             decision rather than re-spelling it, which is the distinction
             D-2575 turns on: `crossingNote` asks whether a run is
             crossing AT ALL, judged from the run's own project, while
             this asks the same question from a THIRD party — the card
             whose project is neither necessarily the run's work nor its
             home. Named here so the next reader neither deletes it as a
             duplicate of that decision nor forks it into a second copy
             of it. Since wave 2 it also SUBTRACTS a run whose worker now
             renders on this very card — that run is a bracketed row
             here, and a second line for it would state the same wave
             twice (spec §6). */
          abroad={g.abroad}
          /* Fleet-wide, unlike every other lookup this card is handed —
             an orphan's coordinator is by construction NOT among this
             card's own sessions (D-3009), so a card-scoped read would
             always answer `null` for the one row that asks. */
          coordOf={coordOf}
          frameSeen={fleetFrameSeen}
          /* INVERTED against the project fold on purpose: foldState
             stores what is COLLAPSED, so absence means open — right for
             a project, wrong for an archive fold that must start
             closed. Under this composite key, presence means EXPANDED. */
          archivedOpen={folded.has(`${g.project}::archived`)}
          /* The same inversion, for the Released fold (workspace lifecycle spec §5.1). */
          releasedOpen={folded.has(`${g.project}::released`)}
          onArchiveReleased={flows.openArchiveAll}
          archivingReleased={archiveAll.archiving.has(g.project)}
          landingLine={landingLine.states.get(g.project)}
          onLandingLineReload={landingLine.reload}
        />
  );

  return (
    <div
      className="fleet-list"
      ref={listRef}
      data-delegation={delegation === null ? 'unavailable' : 'measured'}
    >
      {split.listed.map(card)}
      {split.noSessions.length > 0 && (
        /* Wave 206: after every other card, one disclosure, closed by default. Its cards are the list's own. */
        <section className="fleet-no-sessions" data-open={noSessionsOpen || undefined}>
          <BareRow className="fleet-no-sessions-toggle" aria-expanded={noSessionsOpen} onClick={onToggleNoSessions}>
            <span className="proj-card-chevron" aria-hidden="true">{noSessionsOpen ? '▾' : '▸'}</span>
            {noSessionsTitle(split.quiet, split.noSessions.length - split.quiet)}
          </BareRow>
          {noSessionsOpen && <div className="fleet-no-sessions-body">{split.noSessions.map(card)}</div>}
        </section>
      )}
    </div>
  );
}

/** How long a press released by a touch or a pen waits for its click before it counts as ending with none. A mouse's
 *  click follows its release in the same task, so a mouse press waits for no time at all; a touch's click comes from
 *  the browser's tap gesture after the release, so it is given a margin (above the 300 ms of the old double-tap wait). */
const TAP_CLICK_WAIT_MS = 500;

/** Review 4380 F2, F3: the cards the operator's hand is on, read from the page for the rule's first hold
 *  (`noSessionsCard`): focus or a tap inside a card of this list names it; focus moving into an open sheet keeps the
 *  card the sheet was opened from; focus or a tap anywhere else, with no sheet open, ends it. A card is named by its
 *  head's project name (`ProjectCardHead`'s `.proj-card-name`, the card's project verbatim), so the card's markup is
 *  unchanged. A focus that leaves for nowhere (a blur to the page) is read once the browser has settled where it went.
 *  Review 4384 P1: while a press is down nothing changes the hand; what the press and any focus it moved say is applied
 *  once its click has landed, so a held card moves on the first draw after the tap, never under the pointer between
 *  the press and its click. Review 4387 F2: the card the press is down on is held beside the hand from the press until
 *  the tap lands or the press ends, so a fleet frame that changes its sources meanwhile does not move it from under the
 *  pointer either.
 *  Review 4387 F1: only the primary button's press can end in a click, so only it counts; a right, middle or other
 *  button's press is no press here, and focus it moves acts at once. A press that ends with no click (the browser
 *  cancels it for a touch scroll, a context menu opens, the window loses focus, or it is released and no click follows:
 *  a press on a disabled control, a release outside the window) leaves the hand exactly as if there had been no press:
 *  the press's own card says nothing, what focus said meanwhile applies, and focus moves after it act at once.
 *  The zero timeout after the click is defensive (review 4387 F3): in a real browser a microtask checkpoint runs between
 *  two listeners of one event, so a hand applied in this capture listener could draw before the click reaches its
 *  target's own handler, and a card that draw remounted would drop the click. That needs the tapped card to move when the
 *  hand applies: the hand off it (a focus that settled outside every card during the press) while a fleet frame during
 *  the press changed its sources. No case reaches it, so none tells the timeout from a hand applied in the listener; the
 *  timeout keeps the hand's draw after every handler of the click. */
function useCardHand(list: RefObject<HTMLElement | null>): ReadonlySet<string> {
  const [hand, setHand] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  useEffect(() => {
    const cardOf = (el: EventTarget | null): string | null => {
      const root = list.current;
      if (root === null || !(el instanceof Element) || !root.contains(el)) return null;
      return el.closest('section.proj-card')?.querySelector('.proj-card-name')?.textContent ?? null;
    };
    /** What a read of `el` says: a card, no card (null), or keep the hand (`undefined`: outside every card, a sheet open). */
    const readOf = (el: EventTarget | null): string | null | undefined => {
      const card = cardOf(el);
      if (card !== null) return card;
      return document.querySelector('[role="dialog"][data-state="open"]') === null ? null : undefined;
    };
    /** The press that is down: what it and any focus it moved say so far (`next`, applied when its tap lands), and what
     *  focus alone said (`focus`, applied when it ends with no click). `undefined`: nothing said. */
    let press: { next: string | null | undefined; focus: string | null | undefined } | null = null;
    const read = (el: EventTarget | null): void => {
      const next = readOf(el);
      if (next === undefined) return;
      if (press === null) setHand(next);
      else { press.next = next; press.focus = next; }
    };
    let settle: ReturnType<typeof setTimeout> | undefined;
    let landed: ReturnType<typeof setTimeout> | undefined;
    let unclicked: ReturnType<typeof setTimeout> | undefined;
    /** The press is over: the hand takes `next` (`undefined`: stays), and the pressed card is no longer held. */
    const end = (next: string | null | undefined): void => {
      clearTimeout(unclicked);
      press = null;
      setPressed(null);
      if (next !== undefined) setHand(next);
    };
    const onFocusIn = (e: FocusEvent): void => { read(e.target); };
    const onFocusOut = (): void => {
      clearTimeout(settle);
      settle = setTimeout(() => { read(document.activeElement); }, 0);
    };
    const onPress = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      clearTimeout(landed);
      clearTimeout(unclicked);
      press = { next: readOf(e.target), focus: undefined };
      setPressed(cardOf(e.target));
    };
    /** A press that ends with no click: as if there had been none. */
    const onUnclicked = (): void => { if (press !== null) end(press.focus); };
    // Released: its click, if one comes, follows (a mouse's in this task, a tap gesture's soon after); if none does, the
    // press ended with none.
    const onRelease = (e: PointerEvent): void => {
      if (press === null || e.button !== 0) return;
      clearTimeout(unclicked);
      unclicked = setTimeout(onUnclicked, e.pointerType === 'mouse' ? 0 : TAP_CLICK_WAIT_MS);
    };
    // After the click's own handlers have run: the tap has landed where it was aimed.
    const onClick = (): void => {
      if (press === null) return;
      clearTimeout(unclicked);
      clearTimeout(landed);
      landed = setTimeout(() => { if (press !== null) end(press.next); }, 0);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('pointerup', onRelease, true);
    document.addEventListener('pointercancel', onUnclicked, true);
    document.addEventListener('contextmenu', onUnclicked, true);
    document.addEventListener('click', onClick, true);
    // The window losing focus: an element's blur does not bubble, so this listener hears the window's own blur alone.
    window.addEventListener('blur', onUnclicked);
    return () => {
      clearTimeout(settle);
      clearTimeout(landed);
      clearTimeout(unclicked);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('pointerup', onRelease, true);
      document.removeEventListener('pointercancel', onUnclicked, true);
      document.removeEventListener('contextmenu', onUnclicked, true);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('blur', onUnclicked);
    };
  }, [list]);
  return useMemo(() => (hand === null && pressed === null ? NO_HAND
    : new Set([hand, pressed].filter((p): p is string => p !== null))), [hand, pressed]);
}
