// One session as a compact two-line row: dot · label, ··· on the first line;
// state · tally · ⚠ · account on the second, all on the same tap surface.
// Fighting for one line's worth of horizontal room made every trailing cell
// a candidate for squeezing or hiding (see fleet.css's history on this file);
// a second line ends that fight — the label gets the row's full width and
// the meta cells never need a grid track, a container query, or an
// always-rendered-but-empty placeholder to stay aligned.
//
// Replaces SessionCard in the fleet list. Three things are cut rather than
// shrunk. The attention SENTENCE ("Claude is asking you something") becomes the
// amber dot plus the word `waiting` — same information at a glance, and the
// sentence earned its space on a card that was already large. The limit
// sentence becomes `⚠`, with the full text in the actions sheet where there is
// room to say what will happen. The dead-card long-press becomes an explicit
// sheet action: a hidden gesture is the wrong home for recovery, and a worse
// one for "Remove workspace".
//
// There is no `inGroup` prop. A line is always inside a project card now, so
// the conditional that made SessionCard mean two different things is gone.
import { memo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { FleetSession, ProjectPoolWire, RosterWire } from '../../../shared/api';
import { Icon, StatusDot, TypedLabel, useNow } from '@overlord/ui';
import type { ChildRunContext } from './runWords';
import type { CoordinatorPresence } from './presence';
import { SessionMeta } from './SessionMeta';
import { cardFacts, cardStatusLine, sessionFacts, WAITING_ON_WORKERS } from './sessionFacts';
import { workersBusyOf } from './fleetTree';
import { sameLineProps } from './lineProps';
import { actionDoor } from '../command/door';
import { useFleetStore } from '../stores/fleet';
import { fleetClaudeLatest, laneClaudeLatest } from '../../../shared/claudeVersion';
import { providerRetryOf } from '../../../shared/provider-retry-wire';
import './fleet.css';


// The ROW's state word table moved to `sessionFacts.ts` (`STATE_WORD`, D-5545): the card and the header both
// read it there, so the two can never call one bucket by two words.


// The spawn verdict's table used to live HERE, private, on the stated grounds
// that it had no reader outside this file. Task 5 gave it one — the run board
// renders the same verdict off the same `FleetSession` — so it moved to
// `spawnWords.ts` WHOLE (the table, the unnameable degrade, and the
// dead/`started` conditions), rather than being exported in place or copied. A
// second table would be two names for one verdict; a second copy of the §1.7
// degrade would be two answers to "what does a build do with a word it has
// never heard of", which is the question that already cost this row one silent
// regression.

// Only ONE element may carry a given view-transition-name — a second aborts
// the transition entirely. The stamp is never cleared on navigation and these
// nodes are key-stable, so the previous holder has to be released here.
let stamped: HTMLElement | null = null;



/** D-5527: whose code a row works on, when its card is another project's — an icon beside a WORD, with a hidden lead
 *  that makes the accessible name a sentence. One spelling for a session row and a worktree row (delegation broker
 *  wave 4, `ProjectCard`). */
export function WorksOnChip({ project }: { project: string }): ReactNode {
  return (
    <span className="sess-workson" data-project={project} title={`works on ${project}’s code`}>
      <Icon name="folder-code" />
      <span className="sr-only">works on </span>
      <span className="sess-workson-name">{project}</span>
    </span>
  );
}

function SessionLineView({
  session,
  onOpen,
  selected = false,
  onActions,
  roster = [],
  projectPool = null,
  onOpenRun = null,
  workingOn = null,
  childRun,
  coordinator = null,
  coordinatorTitle,
  now,
  claudeLatest,
  claudeLaneLatest,
}: {
  session: FleetSession;
  onOpen: (id: string) => void;
  selected?: boolean; // the open session in the desktop sidebar
  onActions: (session: FleetSession) => void;
  /** The account roster, threaded down from `ProjectCard`/`FleetScreen`'s own
   *  `stores/fleet.ts` read. Defaults to `[]` so a line rendered before the
   *  first poll lands (or in a test that renders this component standalone)
   *  degrades to `accountLabel`/`accountColorVar`'s own raw-name/neutral-ink
   *  fallback rather than needing a roster it was never given. */
  roster?: readonly RosterWire[];
  /** This session's PROJECT's pool, derived by `ProjectCard` from its
   *  authoritative project measurement. `null` — the DEFAULT — is "nobody
   *  said", and the row then makes no pool claim at all: a line rendered
   *  standalone, or under an older server, stays byte-identical. */
  projectPool?: ProjectPoolWire | null;
  /** Task 5: what a tap on the hold reason should do, or `null` for "there is
   *  nowhere to go" — which is the DEFAULT, so every caller that has not been
   *  taught this renders the inert cell that shipped.
   *
   *  A CALLBACK, not a run id and not the runs list, because the decision is
   *  not this component's to make: whether the run board currently holds a row
   *  for this session is a question about `RunSummary[]`, which `ProjectCard`
   *  already has (Task 4 threaded it down for the nesting tree) and this row
   *  deliberately does not. That division is also what keeps the hold string
   *  DISPLAY-ONLY — see the note at the cell itself. */
  onOpenRun?: (() => void) | null;
  /** D-5527: the project whose code this row works on, when the card it renders
   *  on is another project's — a coordinator's dispatched child from a different
   *  project (`fleetTree.ts`'s `workingOnCard`, decided by the card, never here).
   *  Rendered INSIDE the row button, so it rides the accessible name. `null`
   *  renders nothing: a same-project row reads exactly as it did. */
  workingOn?: string | null;
  /** The active run and coordinator name for the child label (`SessionMeta`). */
  childRun?: ChildRunContext;
  /** D-5545: the presence of this row's coordinator when it is not a live row on this card (`orphanNote`):
   *  `dead` puts "coordinator gone" on the row, its one marker — the line the card used to repeat under it. */
  coordinator?: CoordinatorPresence | null;
  /** The orphan marker's guidance (`orphanNote`'s `title`). */
  coordinatorTitle?: string;
  /** The clock, for a test; the row ticks its own otherwise. */
  now?: number;
  /** D-8276: the fleet's newest Claude Code build, for a test or a caller that already holds it; absent, the row reads it
   *  from the fleet store (`fleetClaudeLatest` over every row the console holds). */
  claudeLatest?: string | null;
  /** D-8276: the newest build on this session's lane (what a restart reaches), as `claudeLatest`; absent, read from the
   *  fleet store (`laneClaudeLatest`). */
  claudeLaneLatest?: string | null;
}): ReactNode {
  // D-5545: every fact this row shows is decided by `sessionFacts`, the model the session header reads too —
  // so the card is a glance (the name, the state word, ONE context fact, at most ONE marker and the
  // cross-project chip) and the header a superset of it. The state word, the hibernated reading (D-5242), the
  // `role` read (D-5301 — THE ONE READER of `FleetSession.role` in `pwa/src` is `sessionFacts.ts` now) and the
  // dead row's silence about subagents and limits all moved there with it. The role badge, the account lane,
  // the task tally, the subagent disclosure and the waiting question's summary are header facts now
  // (`SessionDetails`), each still one tap away.
  const busy = session.status === 'busy';
  // Wave 173: what this coordinator's workers say, clock-free (`workersBusyOf`, the header's own reader): a primitive, so a
  // frame that changes no answer re-renders no row. A number is a wait on a spawn alone, which only a clock can call in
  // flight or stalled (`workersWaitAt`), so the row ticks while it holds one, as it does while busy. So does a provider retry,
  // whose time turns to now.
  const workersBusy = useFleetStore((st) => workersBusyOf(session, st.sessions, st.runs));
  const retrying = providerRetryOf(session.providerRetry) !== null;
  const tick = useNow(30_000, (busy || retrying || typeof workersBusy === 'number') && now === undefined);
  const storeLatest = useFleetStore((st) => fleetClaudeLatest(st.sessions));
  const storeLaneLatest = useFleetStore((st) => laneClaudeLatest(st.sessions, session.wrapper));
  const facts = sessionFacts({
    session, now: now ?? tick, roster, projectPool, ...(childRun === undefined ? {} : { childRun }),
    workingOn, coordinator, coordinatorTitle: coordinatorTitle ?? null,
    claudeLatest: claudeLatest === undefined ? storeLatest : claudeLatest,
    claudeLaneLatest: claudeLaneLatest === undefined ? storeLaneLatest : claudeLaneLatest,
    workersBusy,
  });
  const glance = cardFacts(facts);
  const label = glance.name.text;
  const asleep = facts.asleepAt !== null;

  // The tapped label is the shared element of the line->chat view transition:
  // stamping the name here (only on the line being opened) pairs it with the
  // chat header's `view-transition-name: session-title` (session/chat.css:61).
  const labelRef = useRef<HTMLButtonElement>(null);
  // The status line, whole: the label button's description (desktop polish wave 227), so a screen reader hears it after
  // the name even where the drawn line drops its state word or cuts its marker. `aria-description`, not a hidden copy for
  // `aria-describedby`: the drawn line's middots are CSS, and a copy would put its words in the row twice. The NAME stays
  // the session's name alone.
  const statusLine = cardStatusLine(glance, facts.spawn?.word ?? null);
  const open = (): void => {
    const el = labelRef.current;
    if (el) {
      if (stamped !== null && stamped !== el) stamped.style.viewTransitionName = '';
      el.style.viewTransitionName = 'session-title';
      stamped = el;
    }
    onOpen(session.id);
  };


  return (
    <div className={selected ? 'sess-line sess-line--active' : 'sess-line'} data-state={facts.state}>
      <span className="sess-lamp" data-status={session.bucket}>
        <StatusDot status={session.bucket} asleep={asleep} {...(facts.waitingOnWorkers ? { waitingLabel: WAITING_ON_WORKERS } : {})} />
      </span>

      {/* The two-line block. A plain <div>, NOT the row's button: it holds real controls of its own (the label button
          `.sess-open` and the hold, a <button> when there is a run to open), and a control inside a control is both
          invalid and unusable. Invalid because a <button>'s content
          model forbids ANY descendant with a tabindex attribute, interactive element or not. Unusable because the `button`
          role is Children-Presentational: Safari/VoiceOver exposes the whole subtree as ONE element, so an inner control is
          never a swipe stop and a double-tap activates the ANCESTOR, while RTL's `getByRole` (which does not model
          presentational children) reports a healthy button. (The subagent disclosure that first forced this split left the
          row with D-8771, and the session panel with H3, D-8875.)

          The row keeps its full-block tap surface anyway. This div's onClick is a CONVENIENCE forwarder for the dead space
          between cells (the meta line's gaps) and it stands down for one thing: any real control that was hit
          (`closest('button')` — one place, it covers every control this row ever grows, and it covers keyboard activation
          for free, since Enter/Space on a <button> dispatches a click that bubbles here exactly as a tap does). */}
      <div
        className="sess-body"
        onClick={(e) => {
          const el = e.target as HTMLElement;
          // One stand-down: any real control on the row (`closest('button')`
          // covers every one this row ever grows, keyboard activation
          // included — Enter/Space on a <button> dispatches a click that
          // bubbles here). The row draws no subagent list any more (D-8771,
          // and the session panel none since H3, D-8875), so the second
          // stand-down for one went with it.
          if (el.closest('button') !== null) return;
          open();
        }}
      >
        {/* Selection reached nothing but a className before this: there is no
            other aria-current in src. The row navigates to /s/<id>, so `page`
            is the correct token — this is not a listbox option. Still the
            element that carries the view-transition stamp, so chat.css's
            `view-transition-name: session-title` and shell.css's desktop
            opt-out both keep naming `.sess-open` and neither had to move. */}
        <button
          ref={labelRef}
          type="button"
          className="sess-open"
          aria-current={selected ? 'page' : undefined}
          aria-description={statusLine}
          title={glance.name.short === undefined || glance.name.short === label ? undefined : label}
          onClick={open}
        >
          {/* D-5545: the full name wherever the column holds it (wrapping at a hyphen or a space), and
              shortened by whole tokens only below the desk (`Fit`: fleet.css's container query for a wide
              tablet's track, and from 900px up the full form on up to two lines, where a longer name ends in the
              browser's clamp `…` at the end of the second line, D-6332). The
              button's accessible name is the FULL name either way (verifier round 1): both drawn forms are
              `aria-hidden`, and the name is spoken once. `title` is set for a `Fit` pair only: a plain name that
              the clamp cuts (mostly one unbroken token longer than two lines of its track, and at the narrowest
              track a name of wide capitals within the budget) keeps its full text in the DOM and in the session
              header, not in a `title`. */}
          {glance.name.short === undefined || glance.name.short === label ? (
            <TypedLabel className="sess-label" text={label} />
          ) : (
            <span className="sess-label-fit">
              <span className="sr-only">{label}</span>
              <span className="fit-full" aria-hidden="true"><TypedLabel className="sess-label" text={label} /></span>
              <span className="fit-short" aria-hidden="true"><TypedLabel className="sess-label" text={glance.name.short} /></span>
            </span>
          )}
          {/* D-5527: whose code this row works on, when its card is another
              project's. An icon beside a WORD (nothing is read out of shape
              alone); the hidden lead makes the accessible name a sentence. */}
          {workingOn !== null && <WorksOnChip project={workingOn} />}
          {/* D-5545: the repo label (spec §6, R3) and the role badge (D-5301) are header facts now — a row whose
              repo differs from its card's always carries the cross-project chip above, which already keeps two
              same-slug rows' accessible names apart. */}
        </button>
        <SessionMeta facts={facts} mode="card" onOpenRun={onOpenRun} />
        {/* D-5545: the waiting question's summary (it was a third line, clipped to an ellipsis) is the session header's
            now — the row says `needs you`, the header says what. The helpers are the session panel's Helpers section
            (session helpers H2 and H3), never the row's or the header's. */}
      </div>

      <button
        type="button"
        className="sess-actions"
        aria-label={`Actions for ${label}`}
        // The fleet flow's actions sheet, as a door the parity test finds in both skins (W2 Task S10, D-5473).
        {...actionDoor('open-actions', () => onActions(session))}
      >
        <span aria-hidden="true">···</span>
      </button>
    </div>
  );
}

// Memo'd (C9, D-6441): a one-row frame re-renders that row only; `childRun`, which its parent builds per call, by value.
export const SessionLine = memo(SessionLineView, sameLineProps);
