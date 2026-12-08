// The operator's view of one session's work state (collaboration section 3, Task 10; D-9398). L4: it reads
// `GET /api/sessions/:id/work-state` and renders what `workStateWords.ts` decides. The session page no longer draws this
// frame (wave 241, spec §2.9): its Overview card's Work state section draws `WorkStateBody` over `useWorkStateRead`. The run
// page shows this section always, with the empty line; `quiet` (nothing while the read is in flight or the state is empty)
// is kept for a caller that wants it. It shows the state
// in shadow too: it is the operator's read, not a session's context. Every session text is a muted quoted block rendered as
// text, so markup in a goal stays text. A failed read says so, never "No work state kept yet."
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { SECTION_PURPOSE, Section } from '@overlord/ui';
import type { WorkStateView } from '../../../shared/work-state';
import { api } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import { QUOTE as NOTE, QUOTE_FACTS as FACT, QUOTE_LABEL as LABEL } from './sectionClasses';
import {
  WORK_STATE_WORDS as W, otherRunLine, phaseLine, phaseMeaning, readWorkState, unreadableLine, workStateIsEmpty, type WorkStateRead,
} from './workStateWords';

const LIST = 'm-0 grid list-none gap-2 p-0';
const GROUP = 'grid gap-1';
const STATUS = SECTION_PURPOSE;

/** One labelled list of quoted lines a session wrote (the tried approaches, the artifacts). */
function QuotedList({ label, lines }: { label: string; lines: readonly string[] }): ReactNode {
  return (
    <div className={GROUP}>
      <p className={LABEL}>{label}</p>
      <ul className={LIST}>
        {lines.map((line, i) => <li key={i}><blockquote className={NOTE}>{line}</blockquote></li>)}
      </ul>
    </div>
  );
}

/** One labelled quoted note a session wrote (the phase's reason, the thread's next step). */
function QuotedNote({ label, text }: { label: string; text: string }): ReactNode {
  return (
    <div className={GROUP}>
      <p className={LABEL}>{label}</p>
      <blockquote className={NOTE}>{text}</blockquote>
    </div>
  );
}

/** The work-state read: in flight, or the answer narrowed (read or failed). */
export type WorkStateReadState = WorkStateRead | { readonly kind: 'loading' };

export function useWorkStateRead(sessionId: string): WorkStateReadState {
  const [read, setRead] = useState<WorkStateReadState>({ kind: 'loading' });
  useEffect(() => {
    let live = true;
    setRead({ kind: 'loading' });
    const load = (): void => {
      // Through `then`, so a client without the call is a failed read, never a throw.
      Promise.resolve().then(() => api.workState(sessionId)).then(
        (body) => { if (live) setRead(readWorkState(body)); },
        () => { if (live) setRead({ kind: 'failed', why: 'the read failed' }); },
      );
    };
    load();
    const stop = onPageVisible(load);
    return () => { live = false; stop(); };
  }, [sessionId]);
  return read;
}

/** The body of a read work state that is the state to show: the empty line when it holds nothing, else the goal, the phase,
 *  the reason, what was tried, the artifacts, the thread note and the unreadable count. No frame. */
export function WorkStateBody({ view }: { view: WorkStateView }): ReactNode {
  const { state, thread } = view;
  const empty = workStateIsEmpty(state);
  const phase = phaseLine(state);
  return (
    <>
      {empty && <p className={STATUS} role="status">{W.empty}</p>}
      {state.goal !== null && (
        <div className={GROUP}>
          <p className={LABEL}>{W.goalLabel}</p>
          <p className={LABEL}>{W.noteLabel}</p>
          <blockquote className={NOTE} data-work-goal>{state.goal}</blockquote>
        </div>
      )}
      {phase !== null && state.phase !== null && <p className={FACT} title={phaseMeaning(state.phase)}>{phase}</p>}
      {state.phase !== null && state.reason !== null && state.reason !== '' && <QuotedNote label={W.reasonLabel} text={state.reason} />}
      {state.tried.length > 0 && <QuotedList label={W.triedLabel} lines={state.tried.map((t) => `${t.what} — ${t.why}`)} />}
      {state.artifacts.length > 0 && <QuotedList label={W.artifactsLabel} lines={state.artifacts.map((a) => `${a.label}: ${a.ref}`)} />}
      {thread.kind === 'note' && (
        <QuotedNote label={W.threadLabel} text={thread.waitsOn === '' ? thread.next : `${thread.next} (waits on ${thread.waitsOn})`} />
      )}
      {thread.kind === 'unmeasured' && <p className={STATUS}>{W.threadUnmeasured}</p>}
      {state.unreadable > 0 && <p className={STATUS}>{unreadableLine(state.unreadable)}</p>}
    </>
  );
}

/** The failed read's one line, the same in the run page's section and the Overview card's (the design system's status-line
 *  class stays beside its `Section`, so the card takes this component rather than the class). */
export function WorkStateFailedLine(): ReactNode {
  return <p className={STATUS} role="status">{W.failed}</p>;
}

export function WorkStateSection({ sessionId, mode, runId, className }: {
  sessionId: string;
  /** `quiet`: the session page, nothing while empty or loading. `always`: the run page, with the empty line. */
  mode: 'quiet' | 'always';
  /** The run page's run: the state is shown only when the session's state is that run's; otherwise one line says which run
   *  the session works now (fix round 1, F3). Absent on the session page, which shows whatever the session keeps. */
  runId?: number;
  className?: string;
}): ReactNode {
  const read = useWorkStateRead(sessionId);
  if (read.kind === 'loading') {
    if (mode === 'quiet') return null;
    return <Section title={W.title} level={3} className={className} data-work-state={sessionId}><p className={STATUS} role="status">{W.loading}</p></Section>;
  }
  if (read.kind === 'failed') {
    return <Section title={W.title} level={3} className={className} data-work-state={sessionId}><WorkStateFailedLine /></Section>;
  }
  const other = runId === undefined ? null : otherRunLine(read.view.run, runId);
  if (other !== null) {
    return <Section title={W.title} level={3} className={className} data-work-state={sessionId}><p className={STATUS} role="status">{other}</p></Section>;
  }
  if (workStateIsEmpty(read.view.state) && mode === 'quiet') return null;
  return (
    <Section title={W.title} level={3} className={className} data-work-state={sessionId}>
      <WorkStateBody view={read.view} />
    </Section>
  );
}
