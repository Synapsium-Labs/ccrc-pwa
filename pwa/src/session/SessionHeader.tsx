// Session header — the chat's sticky, safe-area-padded top strip, ONE line (session overview card, plan wave D): back
// chevron, the session's live name (fleet `name`, falling back to project),
// status meta (breathing dot + mono word; busy ticks a live elapsed clock) and
// the row's own fault beside it, and raised keycaps — `>_` opens the terminal drawer,
// `⋯` opens the lifecycle overflow menu (change model / move account /
// archive), and `esc` interrupts (DIRECTION: "a keycap, not an icon"), enabled
// only while the session is busy. Confirm-free: pressing esc just sends it.
// The esc cap is touch-only: where a physical keyboard exists ((pointer:
// fine)) it hides and the real Escape key takes over instead — the session
// screen's `useEscapeInterrupt`, never this header's (W2 Task S2d, D-5466).
// The ⋯ menu and the PR sheet are `SessionFlows`', opened through
// `useSessionFlows()`, so a skin switch that replaces this chrome keeps them.
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { FleetSession, RosterWire, RouteField, SessionStatus } from '../../../shared/api';
import {
  BackButton, Chip, Icon, Keycap, RoleBadge, StatusDot, TypedLabel, cn, useNow,
} from '@ccrc/ui';
import { commandDoor, doorMark } from '../command/door';
import { OverviewToggle } from '../inspector/OverviewToggle';
import { useMediaQuery } from '../lib/useMediaQuery';
// main's TypedLabel import is dropped, not lost: the component lives in
// @ccrc/ui now and the line above already carries it.
import { PrKeycap } from './PrKeycap';
import { useSessionFlows } from './SessionFlows';
import './chat.css';
import { chipTone, metaChipTone } from './chipTones';
import { CardMarker } from '../fleet/SessionMeta';
import type { Coordination } from '../fleet/fleetTree';
import { COORDINATOR_BADGE, WAITING_ON_WORKERS, type SessionFactSet } from '../fleet/sessionFacts';
// W2 Task S7a (D-5471): every word, chip and state below is the view's (`sessionHeaderView`), the one derivation both
// skins' session chrome render from. This part holds the hooks (the clock, the pointer query, the flows' doors) and
// the markup, nothing else.
import { headerChip, headerTickMs, sessionHeaderView, type SessionHeaderView } from './sessionHeaderView';

export interface SessionHeaderProps {
  session: FleetSession | null;
  status: SessionStatus | null;
  statusUpdatedAt: number | null;
  /** D-5237: called with the control that sent it, which the server records. The keycap's; the Escape key is the
   *  session screen's (`useEscapeInterrupt`). */
  onInterrupt: (source: 'keycap' | 'escape-key') => void;
  onBack: () => void;
  /** A routing write in flight on this field, until the pane reads it back
   *  or the 60s timeout clears it (routing spec §5.3, slice 4, Task 5) — the
   *  chip for THAT field wears a `queued` badge while this is non-null.
   *  Typed as the full `RouteField` union (only `class`/`effort` are ever
   *  passed — the two fields the model/effort pickers write — but the value
   *  arrives through `SessionScreen`'s general-purpose queue state, so this
   *  prop takes the same type rather than a narrower one no caller could
   *  satisfy without a cast). Defaults to `null` so a caller that never wires
   *  the picker's queue state renders exactly as it always did. */
  queuedField?: RouteField | null;
  /** Pre-snapshot identity derived from the session id (`deepLinkFallback`: its title, crumb and lane, the words the
   *  row will give) — keeps the header instant on deep links before `/ws/fleet` lands. */
  fallback?: { title: string; crumb?: string | null; wrapper: string };
  /** The account roster (`stores/fleet.ts`'s `roster`) — defaults to `[]` so
   *  a header rendered before the first poll lands degrades to
   *  `accountLabel`'s own raw-wrapper-name fallback rather than needing a
   *  roster it was never given. */
  roster?: readonly RosterWire[];
  /** The repository this session's project was last measured to be — R3:
   *  shown whenever known, there is no card here to imply it. `null`/absent
   *  renders nothing. */
  repo?: string | null;
  /** D-5527: who this session works for (`fleetTree.ts`'s `coordinationOf`) — its coordinator's id and
   *  state and the run number, which the session's facts do not carry. `null`: nobody's worker. */
  coordination?: Coordination | null;
  /** D-5545: the session's facts, from the same model the fleet card reads (`sessionFacts`), so the header
   *  holds every fact the card shows and the rest beside it. `null` before the first fleet frame. */
  facts?: SessionFactSet | null;
  /** PL11 (D-7986): the session's programme, its slug (`sessionProgramme`) and title, for the Goals door. `null`/absent: in
   *  none, no door. */
  programme?: { readonly slug: string; readonly title: string } | null;
}

/** The chrome's inputs, handed to a skin's `SessionChrome` part (W2 Task S7c, D-5471): a part takes no props (D-5678),
 *  so `SessionScreen` provides the header's props here and the part reads them. */
const SessionChromeInputsContext = createContext<SessionHeaderProps | null>(null);

export function SessionChromeInputs({ value, children }: { value: SessionHeaderProps; children?: ReactNode }): ReactNode {
  return <SessionChromeInputsContext.Provider value={value}>{children}</SessionChromeInputsContext.Provider>;
}

/** The header's inputs, for a skin's chrome. Throws outside `SessionScreen`, rather than inventing a session. */
export function useSessionChromeInputs(): SessionHeaderProps {
  const inputs = useContext(SessionChromeInputsContext);
  if (inputs === null) throw new Error('SessionChromeInputs is not mounted: the session screen provides it');
  return inputs;
}

/** The header's view with the part's hooks (the clock and the pointer query): what every session chrome, and the overview
 *  card, renders from. */
export function useSessionHeaderView({
  session, status, statusUpdatedAt, fallback, roster = [], queuedField = null, repo = null, coordination = null,
  facts = null, programme = null,
}: SessionHeaderProps): SessionHeaderView {
  // The clock ticks every second while `working` (the live elapsed clock), else every 30s.
  const now = useNow(headerTickMs(status, session));
  // The keycap exists because phone keyboards have no Escape key. Where one
  // exists the key is the better control and the cap is clutter; the binding
  // is the session screen's `useEscapeInterrupt` (W2 Task S2d), which reads the
  // same query, so the cap hides exactly where the key takes over.
  const finePointer = useMediaQuery('(pointer: fine)');
  return sessionHeaderView({
    session, status, statusUpdatedAt, queuedField, fallback, roster, repo, coordination, facts, now, finePointer, programme,
  });
}

/** Back to the fleet: a phone's way out (the desk hides every `.back-btn` in the detail pane). */
export function HeaderBack({ onBack }: { onBack: () => void }): ReactNode {
  return (
    <BackButton className="chat-back" aria-label="Back to fleet" onClick={onBack} {...doorMark('go-fleet')}>
      ‹
    </BackButton>
  );
}

/** The title's own node, both skins'. Only a present workspace row's title types in (`TypedLabel`), because only a
 *  change to it is a rename (`view.renames`). The fallback and a main checkout's title are plain text: a swap between
 *  the fallback and the row then draws plainly (a TypedLabel mounted afresh never animates), and a main checkout
 *  mounts no TypedLabel, as before the title was the label (desktop polish T3c, D-6333).
 *
 *  A COORDINATOR'S BADGE SITS HERE (desktop polish C51, D-8834; the coordinator's ruling of 2026-11-20 on the operator's
 *  look at C50): on the title line, right after the name, in both skins. It is the same `RoleBadge` C50 drew in the details
 *  row (the network icon, the accessible name "coordinator", the role title on hover), sized to the name's text (`chat.css`,
 *  `.chat-title-role`) and on its baseline, in the title's own ink.
 *
 *  IT IS GLUED TO THE NAME (review 2963 F1). A browser may break a line before an atomic inline such as the badge, and
 *  neither a word joiner nor a no-break space stops it (measured in Chrome, a probe page: 34 of 482 widths left the badge
 *  alone on a line of its own, with either). Only markup does: the name's last character and the badge sit in one
 *  `white-space: nowrap` box (`.chat-title-glue`), so the line can break anywhere it could before, except between that
 *  character and the badge. The last CHARACTER, not the last word, so a single token wider than the column keeps
 *  `overflow-wrap: break-word`'s emergency break inside it and the badge follows its last fragment.
 *
 *  THE COST: a coordinator's title is plain text, never a `TypedLabel`. The label's one text node and its `role="img"` root
 *  cannot hold a box that spans its last character and a sibling, so a rename of a coordinator's name no longer types in; it
 *  changes at once, as a main checkout's title does. */
export function HeaderTitleText({ view }: { view: SessionHeaderView }): ReactNode {
  if (view.coordinatorRole) {
    const chars = Array.from(view.title);
    const last = chars.pop() ?? '';
    return (
      <span className="chat-title-text">
        {chars.join('')}
        <span className="chat-title-glue">
          {last}
          <RoleBadge {...COORDINATOR_BADGE} className="chat-title-role" />
        </span>
      </span>
    );
  }
  return view.renames
    ? <TypedLabel className="chat-title-text" text={view.title} />
    : <span className="chat-title-text">{view.title}</span>;
}

/** The crumb's own node, both skins' (Refined adds its class): typed in on the rule the title follows. */
export function HeaderCrumbText({ view, className = 'chat-crumb' }: { view: SessionHeaderView; className?: string }): ReactNode {
  if (view.crumb === null) return null;
  return view.renames
    ? <TypedLabel className={className} text={view.crumb} />
    : <span className={className}>{view.crumb}</span>;
}

/** The session's title, the project before it as its crumb ("project-a › ws-a"; desktop polish T3c, D-6333). The title
 *  text is a node of its own, so a skin that draws the crumb elsewhere (Refined's, above the title) keeps this one. */
export function HeaderTitle({ view }: { view: SessionHeaderView }): ReactNode {
  return (
    <h1 className="chat-title">
      {view.crumb !== null && (
        <>
          <HeaderCrumbText view={view} />
          <span className="chat-crumb-sep" aria-hidden="true">
            ›
          </span>
        </>
      )}
      <HeaderTitleText view={view} />
    </h1>
  );
}

/** The status: the lamp and its word (`with coordinator · <parent>` in its place while the parent holds the question). Nothing
 *  before the first frame gives a bucket. Its own part (overview card, wave A) because the header keeps it where the
 *  session's other facts leave for the overview card. */
export function HeaderStatus({ view }: { view: SessionHeaderView }): ReactNode {
  const statusChip = headerChip(view,'status');
  if (statusChip === undefined) return null;
  return (
    <>
      <StatusDot status={statusChip.bucket} asleep={statusChip.asleep} {...(statusChip.waiting ? { waitingLabel: WAITING_ON_WORKERS } : {})} />
      <span
        className={cn('status-line', `status-line--${statusChip.variant}`, statusChip.coordinator !== null && 'status-line--coordinator')}
        title={statusChip.title}
      >
        {statusChip.coordinator !== null ? (
          // D-5390: the phrase yields width before the parent's name does.
          <>
            <span className="status-line-lead">with coordinator</span>
            {' '}<span className="status-line-name">{`· ${statusChip.coordinator.short}`}</span>
          </>
        ) : statusChip.word}
      </span>
    </>
  );
}

/** THE HEADER'S ONE LINE AFTER THE TITLE (session overview card, plan wave D, tasks D1 and D2; spec §2.1): the status, the
 *  lamp and its word with the clock, then the fault beside it, the row's own attention marker (`view.fault`, drawn by the
 *  row's renderer, `CardMarker`), so a fault that needs attention now is seen without opening the card. Both skins draw it
 *  beside the title. Every other fact is the overview card's. */
export function HeaderStatusLine({ view }: { view: SessionHeaderView }): ReactNode {
  const spawn = headerChip(view, 'details')?.facts.spawn ?? null;
  if (headerChip(view, 'status') === undefined && view.fault === null) return null;
  return (
    <span className="chat-status">
      <HeaderStatus view={view} />
      <CardMarker marker={view.fault} spawn={spawn} />
    </span>
  );
}

/** The session's fact chips after the status, in the view's order: the lane, a restart, the repository, the archived chip,
 *  the model and effort doors, the branch. The overview card's Session section draws them, then every other fact
 *  (`SessionDetails`); the header draws none of them (wave D). */
export function SessionFactChips({ view }: { view: SessionHeaderView }): ReactNode {
  const lane = headerChip(view,'lane');
  const restart = headerChip(view,'restart');
  const repoChip = headerChip(view,'repo');
  const archived = headerChip(view,'archived');
  const model = headerChip(view,'model');
  const effort = headerChip(view,'effort');
  const branch = headerChip(view,'branch');
  return (
    <>
      {lane !== undefined && (
        <Chip dot className={chipTone('active')} title={lane.title}>
          {lane.text}
        </Chip>
      )}
      {restart !== undefined && (
        <Chip className={chipTone('restart')} title={restart.title} data-restart={restart.cause}>
          {restart.text}
        </Chip>
      )}
      {repoChip !== undefined && (
        <Chip className={chipTone('repo')} title="repository">
          {repoChip.text}
        </Chip>
      )}
      {archived !== undefined && <Chip className={chipTone('archived')}>{archived.parts}</Chip>}
      {/* Tapping the model or effort chip opens its chooser. */}
      {model !== undefined && (model.text !== null ? (
        <button type="button" className={metaChipTone('model')} {...commandDoor('session-model')}>
          {/* D-5100's 🤖, drawn as the icon (W2 Task S7c). */}
          <span className="metachip-glyph" aria-hidden="true"><Icon name="bot" /></span>
          <span className="metachip-text">{model.text}</span>
          {model.queued && <span className="route-queued">queued</span>}
        </button>
      ) : (
        <span className="route-queued">queued</span>
      ))}
      {effort !== undefined && (
        <button
          type="button"
          className={metaChipTone(effort.ultra ? 'ultra' : 'plain')}
          {...commandDoor('session-effort')}
        >
          <span className="metachip-text">{effort.text}</span>
          {effort.queued && <span className="route-queued">queued</span>}
        </button>
      )}
      {branch !== undefined && (
        <span className={metaChipTone('branch')} title={branch.text}>
          <span className="metachip-glyph" aria-hidden="true">⎇</span>
          <span className="metachip-text">{branch.text}</span>
        </span>
      )}
    </>
  );
}

/** The doors on the header's edge, both skins': the terminal, the PR cap, ⋯ and the overview card's door, as ONE action
 *  family (desktop polish wave 219, the console visual polish's session pilot): a group named "Session actions", drawn as
 *  one quiet unit (`.chat-head-actions`, chat.css) so the doors read apart from the title and the status. Its order, names,
 *  commands and gates are the doors' own. `esc` is the shared header's alone, outside the group. */
export function HeaderDoors({ view, openMenu }: { view: SessionHeaderView; openMenu: () => void }): ReactNode {
  // The PR cap runs `session-pr` (D-5469's door rule), which opens `SessionFlows`' PR sheet.
  const prDoor = commandDoor('session-pr');
  const pr = headerChip(view,'pr');
  // The doors carry a visible word from 900 (`.keycap-word`, chat.css), and a `title` at every width; below 900 they
  // stay glyphs at 44px and the More sheet lists each door with its word (`sessionMenu`).
  return (
    <div className="chat-head-actions" role="group" aria-label="Session actions">
      <Keycap className="keycap--term" aria-label="Terminal" title="Terminal" {...commandDoor('open-terminal')}>
        <span aria-hidden="true">&gt;_</span>
        <span className="keycap-word" aria-hidden="true">Terminal</span>
      </Keycap>
      {/* The spec's order (session overview card §2.1; review 4558 F7): Terminal, Open PR, More, then the Overview button.
          `esc` keeps the OUTER edge because it is the interrupt and its position is muscle memory; on a fine pointer esc
          is absent. */}
      {pr !== undefined && (
        <PrKeycap pr={pr.pr} onOpen={prDoor.onClick} data-command={prDoor['data-command']} />
      )}
      <Keycap className="keycap--more" aria-label="More" title="More" onClick={openMenu}>
        <span aria-hidden="true">⋯</span>
        <span className="keycap-word" aria-hidden="true">More</span>
      </Keycap>
      {/* The overview card's door, last of the doors, only while the session screen places a card (session overview card
          wave B). */}
      <OverviewToggle />
    </div>
  );
}

export function SessionHeader(props: SessionHeaderProps): ReactNode {
  const { openMenu } = useSessionFlows();
  const view = useSessionHeaderView(props);
  // ONE LINE (session overview card, plan wave D): the crumb and title, the status and the fault beside them, then the
  // doors. Who it works for, the Goals door, the chips and the details are the overview card's (its Programme and Session
  // sections), drawn there once. Below 900 Back and the doors share the first row and the title line takes the next.
  return (
    <header className="chat-head">
      <HeaderBack onBack={props.onBack} />
      <div className="chat-title-wrap">
        <HeaderTitle view={view} />
        <HeaderStatusLine view={view} />
      </div>
      {/* The doors, the overview card's door last among them, as one group (`HeaderDoors`). */}
      <HeaderDoors view={view} openMenu={openMenu} />
      {/* The cap shows `esc`, so its name leads with it (label in name, D-8383). It stays outside the doors' group, on the
          header's outer edge. */}
      {view.stop.shown && (
        <Keycap className="keycap--esc" aria-label="Esc (Stop)" disabled={!view.stop.enabled} onClick={() => props.onInterrupt('keycap')}>
          esc
        </Keycap>
      )}
    </header>
  );
}
