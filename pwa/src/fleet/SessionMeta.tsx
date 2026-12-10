// A session's facts as a quiet flex row of cells — in TWO modes (D-5545).
//
// `card`: the fleet row's second line, a GLANCE — the state word, ONE context
// cell and at most ONE attention marker, exactly the facts `cardFacts` chose.
// `header`: the session's details — every other fact the session has, each in
// full, so the header and the overview card together are a superset of the card
// (since the card's wave D the details are the overview card's Session section's,
// and the header keeps the fault, `CardMarker`). Which facts exist,
// what they say and which one the card keeps is decided ONCE, by the pure model
// in `sessionFacts.ts`; this file only draws its answer.
//
// WHY IT IS ITS OWN FILE. `SessionLine` was one component with a 660-line body;
// this row was 295 of it. The derivations that came here with it (the lifecycle
// qualifier, the ask chip, the spawn chip, context pressure and its wedge
// signature — D-2011, D-2016, D-5231 —, the swap and strand markers, the
// substrate fault, both graph counters — D-1251, D-1613 —, the account hue —
// D-5455 — and the off-pool claim) moved on again in D-5545, into
// `sessionFacts.ts`, so the card and the header read ONE derivation.
//
// THE MARKERS ARE ONE CELL. Every attention marker — the substrate fault, the
// dead coordinator, `needs you`, `with coordinator` (D-5296, D-5390), the
// lifecycle qualifier, the strand, the swap refusal, the wedge, the limit, the
// context pressure, the hibernated coordinator (D-5242), the recent restart
// (D-5237), the unmeasured registry and off-pool — renders through `Marker`,
// in its old cell's class, so its ink is the rule fleet.css already grounds
// (no new colour identity) and `data-marker` names which one it is.
//
// The classes stay `sess-*`. fleet.css grounds them there and `.sess-meta >
// *:not(:first-child)::before` punctuates this row's cells from the parent
// rule — the shape moves, the ground stays.
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { RoleBadge, WARN_GLYPH } from '@overlord/ui';
import { programmeWaveTail, type ChildRunContext } from './runWords';
import { GraphChip, LastSpawnChip } from './chips';
import type { SpawnChip } from './spawnWords';
import {
  COORDINATOR_BADGE, PROGRAMME_BUDGET, cardFacts, cardStatusLine, headerMetaCells, heldWords, shortenByToken, type Fact, type MarkerKey,
  type SessionFactSet,
} from './sessionFacts';
import { buildText } from './buildWords';
import './fleet.css';

/** Each marker's ink: the class of the cell it used to be, so fleet.css's existing colour rule paints it. */
const MARKER_CLASS: Record<MarkerKey, string> = {
  unreachable: 'sess-substrate',
  'coordinator-gone': 'sess-warn',
  'needs-you': 'sess-state--waiting',
  'with-coordinator': 'sess-ask-state',
  lifecycle: 'sess-lifecycle',
  stranded: 'sess-stranded',
  'swap-blocked': 'sess-swapblocked',
  spawn: 'sess-spawn',
  stalled: 'sess-ctxpressure',
  limit: 'sess-warn',
  ctx: 'sess-ctxpressure',
  'coordinator-hibernated': 'sess-state--asleep',
  restarted: 'sess-restart',
  unreadable: 'sess-unmeasured',
  'off-pool': 'sess-offpool',
  behind: 'sess-unmeasured',
};

/**
 * A card fact that may not fit (verifier round 1): its FULL text and its token-shortened form, both drawn and both
 * `aria-hidden`, with the full text spoken once from an `sr-only` span. fleet.css picks: from the 900px desk
 * breakpoint the full form (it wraps at a space or a hyphen, never by an ellipsis; a name and a branch are cut at
 * a second line, a programme slug never is: D-6332), and below it the shortened form, except where `.sess-body`'s
 * own container query finds the column 320px wide or wider. Without a shorter form it is plain text.
 */
export function Fit({ full, short }: { full: string; short?: string | undefined }): ReactNode {
  if (short === undefined || short === full) return full;
  return (
    <>
      <span className="sr-only">{full}</span>
      <span className="fit-full" aria-hidden="true">{full}</span>
      <span className="fit-short" aria-hidden="true">{short}</span>
    </>
  );
}

/** One attention marker. `short` on the fleet row's card and in the header's fault (`CardMarker`), the full text in the
 *  session's details (the overview card's Session section); the full text always in `title`. */
function Marker({ fact, full }: { fact: Fact; full: boolean }): ReactNode {
  const key = fact.key as MarkerKey;
  const tip = fact.title ?? fact.text;
  return (
    <span
      className={`sess-marker ${MARKER_CLASS[key]}`}
      data-marker={key}
      {...(key === 'stalled' ? { 'data-wedge': true } : {})}
      title={tip}
    >
      {key === 'limit' && <span aria-hidden="true">{WARN_GLYPH} </span>}
      {full ? fact.text : (fact.short ?? fact.text)}
    </span>
  );
}

/** THE ROW'S ONE ATTENTION MARKER, shared (session overview card, plan wave D, task D1; spec §2.5, "the fault beside the
 *  status"): the fleet row's marker cell and the session header's fault, drawn by this one renderer from the one choice
 *  (`cardFacts(f).marker`; the header's `SessionHeaderView.fault` is exactly that), so the header and the row never
 *  disagree. A failed spawn is the spawn chip (`LastSpawnChip`, which carries its `data-spawn`); every other marker is
 *  `Marker` in its card form. `marker: null` draws nothing. */
export function CardMarker({ marker, spawn }: { marker: Fact | null; spawn: SpawnChip | null }): ReactNode {
  if (marker === null) return null;
  return marker.key === 'spawn' ? <LastSpawnChip chip={spawn} /> : <Marker fact={marker} full={false} />;
}

export interface SessionMetaProps {
  /** The session's facts, decided once by `sessionFacts` (D-5545). */
  facts: SessionFactSet;
  /** `card` draws the glance; `header` draws everything else, in full. */
  mode: 'card' | 'header';
  /** Where a tap on the hold opens the run board, or `null` for nowhere (Task 5). */
  onOpenRun: (() => void) | null;
}

export function SessionMeta({
  facts: f, mode, onOpenRun,
}: SessionMetaProps): ReactNode {
  const card = mode === 'card';
  const session = f.session;
  const glance = cardFacts(f);
  const ctx = glance.context;
  const labelRun = f.heldRun ?? (f.childOf?.data === 'child' ? f.activeRun : null);
  const metaStyle = labelRun === null ? undefined
    : ({ '--pw-wave': `${programmeWaveTail(labelRun).length}ch` } as CSSProperties);

  // THE HOLD — two forms of one cell (Task 5): a real `<button>` when the caller has a run board to open, so
  // `.sess-body`'s click forwarder stands down on `closest('button')`, else an inert span. THE REASON STRING IS
  // DISPLAY-ONLY (`rundefs.ts`'s `holdReason`, `run-routes.test.ts`'s scan): the run is never read out of it —
  // the caller answers "is there a run to open" from the run rows. The card shows the hold's programme and wave
  // (shortened by token) or the word `held`; the header shows the programme and wave in full, and the verbatim
  // reason in `title` and in the details (`SessionDetails`).
  const heldBody = f.heldRun !== null ? <ProgrammeWave run={f.heldRun} short={card} />
    : card ? 'held' : session.held === null ? null : heldWords(session.held);
  const heldText = f.heldRun !== null ? (glance.context?.text ?? '') : (session.held ?? '');
  const held = session.held === null ? null : onOpenRun === null ? (
    <span className="sess-held" data-held="true" title={f.heldTitle ?? undefined}>
      {heldBody}
    </span>
  ) : (
    <button
      type="button"
      className="sess-held"
      data-held="true"
      data-open="true"
      title={f.heldTitle ?? undefined}
      aria-label={`Open the run board — ${heldText}`}
      onClick={onOpenRun}
    >
      {heldBody}
    </button>
  );

  // The child label (wave 5; worded by the operator's ruling of 2026-10-18): its programme and wave, or "run not
  // on the board", or "child marker unreadable" — a short, fixed fact; the full sentence lives in `title`.
  const childCell = f.childOf !== null && f.heldRun === null ? (
    <span className="sess-child" data-child={f.childOf.data} title={f.childOf.title}>
      {f.childOf.data === 'child' && f.activeRun !== null ? <ProgrammeWave run={f.activeRun} short={card} /> : f.childOf.text}
    </span>
  ) : null;

  if (card) {
    const context = ctx === null ? null
      : ctx.key === 'programme' || ctx.key === 'hold' ? (held ?? childCell)
      : ctx.key === 'child-marker' ? childCell
      : <ContextCell fact={ctx} />;
    // TWO lines, never one squeezed line: the state word and its one marker, then the context fact on a line
    // of its own. Measured at 360: the text column is 226px, ~34 characters — `working · terminal-drawer… ·
    // wave 3 of 5 · coordinator gone` cut three cells to an ellipsis on one line, and fits on two.
    // The first of them, the STATUS LINE, is one line at every width (desktop polish wave 227, spec 2026-12-01 §3.1
    // R2-A): main let its marker wrap, and at a desk "3h" was drawn under and over the words beside it. In fleet.css a
    // state word that cannot fit drops whole, and only then is the marker cut, by an ellipsis; its whole text
    // (`cardStatusLine`) is its `title` here and the row button's description (`SessionLine`).
    const statusLine = cardStatusLine(glance, f.spawn?.word ?? null);
    return (
      <>
        <span className="sess-meta" title={statusLine}>
          <span className={`sess-state sess-state--${f.stateTone}`} title={glance.status.title}>{glance.status.text}</span>
          <CardMarker marker={glance.marker} spawn={f.spawn} />
        </span>
        {(glance.role !== null || context !== null) && (
          <span className="sess-meta sess-meta--context" style={metaStyle}>
            {/* D-8142: a coordinator's role, first on the context line; the middot rule separates it from the context.
                D-8817: drawn as the badge, never the word. */}
            {glance.role !== null && <RoleBadge {...COORDINATOR_BADGE} className="sess-role" />}
            {context}
          </span>
        )}
      </>
    );
  }

  // The header draws exactly the cells `headerMetaCells` names, in its order (desktop polish HF2, D-8877; review 2995 F3): that
  // list is the one reading of which cells this row has, and `detailsHaveFacts` asks it too. The programme and wave are the
  // coordination row's link in the header (`SessionCoordination`), so the hold cell is listed only for a hold no run explains,
  // and the child cell only for its hedge. No subagent and no delegated cell (session helpers H3, D-8875): the Helpers section
  // lists and counts them.
  return (
    <span className="sess-meta" style={metaStyle}>
      {headerMetaCells(f).map((c) => {
        switch (c.key) {
          case 'hold': return <Fragment key="hold">{held}</Fragment>;
          case 'child': return <Fragment key="child">{childCell}</Fragment>;
          // The last spawn's verdict (spawnWords.ts).
          case 'spawn': return <LastSpawnChip key="spawn" chip={f.spawn} />;
          // Task 19: the ask pre-emption lane's chip (design doc §2.8). Informational only.
          case 'ask-state': return f.askState === null ? null : (
            <span key="ask-state" className="sess-ask-state" data-ask-state={f.askState.state} title={f.askState.title}>
              {f.askState.label}
            </span>
          );
          // The cleanup bucket's merge facts: a merged PR's number and its reclaimable size, as two cells.
          case 'cleanup': return <span key={`${session.id}-cleanup-${c.at}`} className="sess-cleanup-fact">{c.text}</span>;
          case 'tasks': return f.tasks === null ? null : (
            <span key="tasks" className="sess-tally" title="tasks done of total">{f.tasks.done}/{f.tasks.total} tasks</span>
          );
          // The read counter (R4) with the gate's suffix (R5, D-1613) — a measured zero is a finding.
          case 'graph': return f.graph === null ? null : <GraphChip key="graph" reads={f.graph.reads} gated={f.graph.gated} />;
          // D-8276: the Claude Code build of a session on the newest one (one behind says it in its marker below).
          case 'build': return f.build.kind !== 'current' ? null
            : <span key="build" className="sess-unmeasured" data-build="current">{buildText(f.build.build)}</span>;
          // Every marker, in full — but the last spawn and the restart, which the header already draws (the spawn chip
          // above, the header's own restart chip): `headerMetaCells` leaves those two out.
          case 'marker': return <Marker key={c.fact.key} fact={c.fact} full />;
        }
      })}
    </span>
  );
}

/** A plain context cell — a PR or a branch: its short form on the card, the full text in `title`. */
function ContextCell({ fact }: { fact: Fact }): ReactNode {
  return (
    <span className="sess-context" data-context={fact.key} title={fact.title ?? fact.text}>
      <Fit full={fact.text} short={fact.short} />
    </span>
  );
}

/** `<programme> · wave 5 of 7` as two spans: the wave never shortens (D-5528), and on the card the programme
 *  slug is shortened by whole tokens (`shortenByToken`, D-5545) below the desk rather than cut by an ellipsis; from
 *  900px up it draws whole and wraps, and no line clamp reaches it (fleet.css, D-6332). The full text is
 *  `programmeWave`'s, character for character. */
function ProgrammeWave({ run, short }: { run: NonNullable<ChildRunContext['run']>; short: boolean }): ReactNode {
  return (
    <span className="sess-pw">
      <span className="sess-pw-prog">
        {short ? <Fit full={run.program} short={shortenByToken(run.program, PROGRAMME_BUDGET)} /> : run.program}
      </span>
      <span className="sess-pw-wave">{programmeWaveTail(run)}</span>
    </span>
  );
}
