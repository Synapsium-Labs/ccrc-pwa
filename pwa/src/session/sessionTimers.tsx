// The ONE owner of a session page's timers read (wave 241). L4: it reads `GET /api/sessions/:id/timers` and cancels through
// `POST /api/sessions/:id/timers/:timerId/cancel`, and nothing else on the page asks for either. The session page mounts
// `SessionTimersProvider` once; the Overview card's Timers section and the phone handle's pending count (next task) both read
// it through `useSessionTimers`, so the two share one read and one poll, alive while the phone sheet is closed and the card is
// not in the document. The run page's `TimersSection` has no provider: it calls `useTimersRead` directly, once per session it
// shows. What each answer means is `timersWords.ts`'s (L1); this file holds the state, the effects and the two acts.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import { TIMERS_WORDS, cancelOutcome, readTimers, type TimersRead } from './timersWords';

/** What a timers reader hands its consumers: the read, the one notice, the cancel in flight and the cancel itself. */
export interface SessionTimers {
  readonly read: TimersRead;
  readonly notice: string | null;
  readonly busy: number | null;
  readonly cancel: (timerId: number) => void;
}

export function useTimersRead(sessionId: string): SessionTimers {
  const [read, setRead] = useState<TimersRead>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  // The newest read or cancel wins: one started for another session, or before a newer one, lands nowhere (review 2060 F2).
  const seq = useRef(0);
  // The cancel in flight, if any: one at a time across the section (review 2060 F1). A ref, so a second tap in the same
  // render is refused before any state has moved.
  const inFlight = useRef<number | null>(null);
  // A notice survives the one read that follows it (the re-read after a cancel), so the operator sees it; the next
  // successful read clears it (review 2060 F3).
  const keepNotice = useRef(false);
  const load = useCallback((): void => {
    const mine = ++seq.current;
    // Through `then`, so a client without the call (an older build's stub) is an unread read, never a throw.
    Promise.resolve().then(() => api.sessionTimers(sessionId)).then(
      (body) => {
        if (seq.current !== mine) return;
        setRead(readTimers(body));
        if (keepNotice.current) keepNotice.current = false;
        else setNotice(null);
      },
      () => { if (seq.current === mine) setRead({ kind: 'unread' }); },
    );
  }, [sessionId]);
  useEffect(() => {
    setRead({ kind: 'loading' });
    setNotice(null);
    setBusy(null);
    inFlight.current = null;
    keepNotice.current = false;
    load();
    // A cancel in flight reads the list itself when it answers; a read beside it would drop that answer.
    const stop = onPageVisible(() => { if (inFlight.current === null) load(); });
    return () => { seq.current += 1; stop(); };
  }, [load]);

  const cancel = useCallback((timerId: number): void => {
    if (inFlight.current !== null) return;
    inFlight.current = timerId;
    const mine = ++seq.current;
    setBusy(timerId);
    setNotice(null);
    keepNotice.current = false;
    const done = (): boolean => {
      if (seq.current !== mine) return false;
      inFlight.current = null;
      setBusy(null);
      return true;
    };
    Promise.resolve().then(() => api.cancelSessionTimer(sessionId, timerId)).then(
      () => { if (done()) load(); },
      (err: unknown) => {
        if (!done()) return;
        const outcome = cancelOutcome(err);
        keepNotice.current = outcome.kind === 'gone';
        setNotice(outcome.kind === 'gone' ? TIMERS_WORDS.gone : outcome.text);
        if (outcome.kind === 'gone') load();
      },
    );
  }, [sessionId, load]);

  return useMemo(() => ({ read, notice, busy, cancel }), [read, notice, busy, cancel]);
}

const SessionTimersContext = createContext<SessionTimers | null>(null);

/** Reads the session's timers once and provides the read to everything under it. */
export function SessionTimersProvider({ sessionId, children }: { sessionId: string; children: ReactNode }): ReactNode {
  const timers = useTimersRead(sessionId);
  return <SessionTimersContext.Provider value={timers}>{children}</SessionTimersContext.Provider>;
}

/** The page's one timers read, or `null` outside a `SessionTimersProvider`. */
export function useSessionTimers(): SessionTimers | null {
  return useContext(SessionTimersContext);
}
