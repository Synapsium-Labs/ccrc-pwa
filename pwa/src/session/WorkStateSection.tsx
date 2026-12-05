// The operator's view of one session's work state (collaboration section 3, Task 10; D-9398). L4: it reads
// `GET /api/sessions/:id/work-state` and renders what `workStateWords.ts` decides. The session page shows it quiet (nothing
// while the read is in flight or the state is empty); the run page shows it always, with the empty line. It shows the state
// in shadow too: it is the operator's read, not a session's context. Every session text is a muted quoted block rendered as
// text, so markup in a goal stays text. A failed read says so, never "No work state kept yet."
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { SECTION_PURPOSE, Section } from '@overlord/ui';
import { api } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import {
  WORK_STATE_WORDS as W, phaseLine, phaseMeaning, readWorkState, unreadableLine, workStateIsEmpty, type WorkStateRead,
} from './workStateWords';

const LIST = 'm-0 grid list-none gap-2 p-0';
const LABEL = 'm-0 text-2xs uppercase tracking-caps text-ink-tertiary';
const FACT = 'm-0 min-w-0 text-meta text-ink-primary';
const NOTE = 'm-0 whitespace-pre-wrap border-l-2 border-edge-subtle pl-3 text-meta text-ink-secondary [overflow-wrap:anywhere]';
const STATUS = SECTION_PURPOSE;

type Read = WorkStateRead | { readonly kind: 'loading' };

export function WorkStateSection({ sessionId, mode, className }: {
  sessionId: string;
  /** `quiet`: the session page, nothing while empty or loading. `always`: the run page, with the empty line. */
  mode: 'quiet' | 'always';
  className?: string;
}): ReactNode {
  const [read, setRead] = useState<Read>({ kind: 'loading' });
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

  if (read.kind === 'loading') {
    if (mode === 'quiet') return null;
    return <Section title={W.title} level={3} className={className} data-work-state={sessionId}><p className={STATUS} role="status">{W.loading}</p></Section>;
  }
  if (read.kind === 'failed') {
    return <Section title={W.title} level={3} className={className} data-work-state={sessionId}><p className={STATUS} role="status">{W.failed}</p></Section>;
  }
  const { state, thread } = read.view;
  const empty = workStateIsEmpty(state);
  if (empty && mode === 'quiet') return null;
  const phase = phaseLine(state);
  return (
    <Section title={W.title} level={3} className={className} data-work-state={sessionId}>
      {empty && <p className={STATUS} role="status">{W.empty}</p>}
      {state.goal !== null && (
        <div className="grid gap-1">
          <p className={LABEL}>{W.goalLabel}</p>
          <p className={LABEL}>{W.noteLabel}</p>
          <blockquote className={NOTE} data-work-goal>{state.goal}</blockquote>
        </div>
      )}
      {phase !== null && state.phase !== null && <p className={FACT} title={phaseMeaning(state.phase)}>{phase}</p>}
      {state.tried.length > 0 && (
        <div className="grid gap-1">
          <p className={LABEL}>{W.triedLabel}</p>
          <ul className={LIST}>
            {state.tried.map((t, i) => (
              <li key={i}><blockquote className={NOTE}>{`${t.what} — ${t.why}`}</blockquote></li>
            ))}
          </ul>
        </div>
      )}
      {state.artifacts.length > 0 && (
        <div className="grid gap-1">
          <p className={LABEL}>{W.artifactsLabel}</p>
          <ul className={LIST}>
            {state.artifacts.map((a, i) => (
              <li key={i}><blockquote className={NOTE}>{`${a.label}: ${a.ref}`}</blockquote></li>
            ))}
          </ul>
        </div>
      )}
      {thread.kind === 'note' && (
        <div className="grid gap-1">
          <p className={LABEL}>{W.threadLabel}</p>
          <blockquote className={NOTE}>{thread.waitsOn === '' ? thread.next : `${thread.next} (waits on ${thread.waitsOn})`}</blockquote>
        </div>
      )}
      {thread.kind === 'unmeasured' && <p className={STATUS}>{W.threadUnmeasured}</p>}
      {state.unreadable > 0 && <p className={STATUS}>{unreadableLine(state.unreadable)}</p>}
    </Section>
  );
}
