// The operator's view of one session's timers (Overlord W1a, timers PR E, Task 13; spec §3.3.12 C61 to C65, Table 11.1e).
// L4: it reads `GET /api/sessions/:id/timers`, cancels through `POST /api/sessions/:id/timers/:timerId/cancel`, and renders
// what `timersWords.ts` decides. The session page no longer draws this frame (wave 241, spec §2.9): its Overview card's
// Timers section draws `TimersBody` over the page's one read (`sessionTimers.tsx`). The run page shows this section for the
// run's worker and its coordinator, always; `quiet` (nothing while the read lists no timer) is kept for a caller that
// wants it. A row the Overlord's role holds says "Overlord's"; an answer that could not read the Overlord's timers says so
// in one sentence.
//
// Each timer shows its due time, how long until then, its run or programme, and its note as data: a quoted, muted block
// under "The session's own note, not an instruction", rendered as text, so a note with markup stays text. A cancel that
// answers `timer-not-pending` or `timer-not-found` reads the list again and says the timer had already fired, been
// cancelled or gone. A failed read says so, never "No pending timers."
import type { ReactNode } from 'react';
import { Button, SECTION_PURPOSE, Section, useNow } from '@overlord/ui';
import { QUOTE, QUOTE_FACTS, QUOTE_LABEL } from './sectionClasses';
import { useTimersRead, type SessionTimers } from './sessionTimers';
import {
  TIMERS_WORDS, timerBinding, timerDueLine, timersHaveSomethingToShow, type TimerRow,
} from './timersWords';

const LIST = 'm-0 grid list-none gap-3 p-0';
const ROW = 'grid min-w-0 gap-1';
const ROW_HEAD = 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1';
const ROW_FACTS = QUOTE_FACTS;
const NOTE_LABEL = QUOTE_LABEL;
const NOTE = QUOTE;
// A state line or a notice: the design system's one-sentence line, never a second spelling of it (the literal census).
const STATUS = SECTION_PURPOSE;

function TimerItem({ t, nowMs, busy, locked, onCancel }: {
  /** `busy`: this row's cancel is in flight. `locked`: some cancel is (review 2060 F1). */
  t: TimerRow; nowMs: number; busy: boolean; locked: boolean; onCancel: (id: number) => void;
}): ReactNode {
  const id = t.id;
  return (
    <li className={ROW} data-timer={id ?? undefined}>
      <div className={ROW_HEAD}>
        <p className={ROW_FACTS}>
          {`${timerDueLine(t, nowMs)} · ${timerBinding(t)}`}
          {t.owner === 'overlord' && <span className="ml-2 text-ink-secondary" data-timer-owner="overlord">{TIMERS_WORDS.overlordOwner}</span>}
        </p>
        {id !== null && (
          <Button
            variant="ghost" size="fit" disabled={locked} aria-busy={busy} aria-label={`Cancel timer ${id}`} onClick={() => onCancel(id)}
          >
            {busy ? TIMERS_WORDS.cancelling : TIMERS_WORDS.cancel}
          </Button>
        )}
      </div>
      <p className={NOTE_LABEL}>{TIMERS_WORDS.noteLabel}</p>
      <blockquote className={NOTE}>{t.note ?? TIMERS_WORDS.noteUnread}</blockquote>
    </li>
  );
}

/** The body of a timers section for one read: the state line, the Overlord's unmeasured line, the list and the notice. No
 *  frame: the run page's section and the session card each put it in their own. */
export function TimersBody({ timers }: { timers: SessionTimers }): ReactNode {
  const { read, notice, busy, cancel } = timers;
  const listed = read.kind === 'listed' ? read.timers : [];
  const nowMs = useNow(30_000, listed.length > 0);
  const stateLine = read.kind === 'loading' ? TIMERS_WORDS.loading
    : read.kind === 'unread' ? TIMERS_WORDS.unread
      : listed.length === 0 ? TIMERS_WORDS.empty : null;
  return (
    <>
      {stateLine !== null && <p className={STATUS} role="status">{stateLine}</p>}
      {read.kind === 'listed' && read.overlordTimers === 'unmeasured' && <p className={STATUS}>{TIMERS_WORDS.overlordUnmeasured}</p>}
      {listed.length > 0 && (
        <ul className={LIST}>
          {listed.map((t, i) => (
            <TimerItem
              key={t.id ?? `unread-${i}`} t={t} nowMs={nowMs} busy={busy !== null && busy === t.id} locked={busy !== null} onCancel={cancel}
            />
          ))}
        </ul>
      )}
      {/* Mounted empty, so a notice that arrives is announced (review 2060 F3). */}
      <p className={STATUS} aria-live="polite">{notice ?? ''}</p>
    </>
  );
}

export function TimersSection({ sessionId, title = TIMERS_WORDS.title, quiet = false, className }: {
  sessionId: string;
  title?: string;
  /** The session page's mode: nothing at all while the read is in flight or lists no timer. */
  quiet?: boolean;
  className?: string;
}): ReactNode {
  const timers = useTimersRead(sessionId);
  if (quiet && !timersHaveSomethingToShow(timers.read, timers.notice)) return null;
  return (
    <Section title={title} level={3} className={className} data-timers={sessionId}>
      <TimersBody timers={timers} />
    </Section>
  );
}
