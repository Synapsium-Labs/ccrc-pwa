// The ladder's three doors (Overlord W1 home B, Task 4; plan "Authority", "The taking effect line" and "A latch's Clear is a
// raise"): L4. Since Overlord wave 299 two hosts call it, each once: the Throne Room, whose `ReadinessPart` draws Pause, and
// Settings › The Overlord's ladder card, whose `LadderPart` draws the rungs and Clear. Within a host the parts it feeds share one
// in-flight guard, one refusal line and one "taking effect" state.
//
// AUTHORITY. Pause and a rung lowered to `off` or `chat` ask no step-up. A rung raised above the operator's current one, and a
// latch's Clear (a raise), go through the host's one `stepUp.runAct`: the server's gate answers `step-up-required` where it
// must, and `runAct` shows the step and waits for the operator to press the act again. The direction of a rung move is
// `rungMovesUp` (L1), never decided here. The Throne Room draws no raise, so it passes no step-up (`null`): a raise or a Clear
// called there would be sent as it is, and the server's gate, the authority, would refuse it `step-up-required`, said in words.
//
// WHAT FOLLOWS A DOOR. Pause and a lowered rung whose answer carries a `narrowing`, present and not null, keep it (the "taking
// effect" line keys on that, never on `changed`: main answers Pause from `chat` with `changed: false` and no `narrowing`) and
// nudge the witness exchange (plan question 10). Clear answers no narrowing: none is kept, and no exchange follows. After EVERY
// door, success or refusal, the store is read again. A refusal is said in its sentence (`overlordRefusalText`); a 401 is left to
// the sign-in screen, as `RestoreBanner` leaves it.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NarrowingState, Rung } from '../../../shared/overlord-ladder';
import type { StepUp } from '../accounts/useStepUp';
import { ApiError, api, overlordRefusalText, type OverlordDoorAct } from '../lib/api';
import { nudgeWitness } from '../lib/witness';
import { refreshOverlord, useLadder, useOverlordStore } from '../stores/overlord';
import { rungMovesUp } from './ladderWords';

/** Which door the last answer or refusal belongs to: the part that owns that door draws its line and its sentence. */
export type LadderDoor = 'pause' | 'rung' | 'clear';

export interface LadderDoors {
  readonly busy: boolean;
  /** The last refusal's sentence, or null. */
  readonly said: string | null;
  /** The narrowing the last narrowing door answered, present and not null; null otherwise. */
  readonly narrowing: NarrowingState | null;
  /** The number of the newest ladder call the store had issued when that narrowing's door answered, null with no narrowing:
   *  `takingEffectLine` trusts only a read numbered above it, so a read issued before the answer is never taken for the door's
   *  change (home C's carried 4d). */
  readonly answeredSeq: number | null;
  /** The number of the ladder call whose answer the store's ladder read holds. */
  readonly readSeq: number;
  /** The door `said` and `narrowing` belong to. */
  readonly door: LadderDoor | null;
  pause(): Promise<void>;
  setRung(rung: Rung): Promise<void>;
  clear(cause: string): Promise<void>;
}

interface DoorAnswer { readonly narrowing?: NarrowingState | null }

/** The one reader of a narrowing door's answer: present and not null, or null. */
function narrowingOf(answer: unknown): NarrowingState | null {
  const n = (answer as DoorAnswer | null | undefined)?.narrowing;
  return n !== undefined && n !== null && typeof n === 'object' ? n : null;
}

export function useLadderDoors(stepUp: StepUp | null): LadderDoors {
  const ladder = useLadder();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [narrowing, setNarrowing] = useState<NarrowingState | null>(null);
  const [answeredSeq, setAnsweredSeq] = useState<number | null>(null);
  const readSeq = useOverlordStore((s) => s.ladderSeq);
  const [door, setDoor] = useState<LadderDoor | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The operator's rung as the last read has it: what a rung move is a raise from. Held in a ref so a door sent from an
  // earlier render still reads the newest read.
  const currentRung = useRef<string | null>(null);
  currentRung.current = ladder.state === 'answered' || ladder.state === 'stale' ? ladder.value.operatorRung : null;
  const stepUpRef = useRef(stepUp);
  stepUpRef.current = stepUp;

  const run = useCallback(async (
    which: LadderDoor, call: () => Promise<unknown>, opts: { stepped: boolean; narrows: boolean; act: OverlordDoorAct },
  ): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setSaid(null);
    setNarrowing(null);
    setAnsweredSeq(null);
    setDoor(which);
    try {
      let answer: unknown;
      let answerSeq = 0;
      const act = async (): Promise<void> => { answer = await call(); answerSeq = useOverlordStore.getState().ladderIssued(); };
      const host = stepUpRef.current;
      if (opts.stepped && host !== null) {
        const outcome = await host.runAct(act);
        if (outcome === 'step-up') return;
      } else {
        await act();
      }
      const n = opts.narrows ? narrowingOf(answer) : null;
      if (n !== null) {
        if (mounted.current) { setNarrowing(n); setAnsweredSeq(answerSeq); }
        nudgeWitness();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setSaid(overlordRefusalText(err, opts.act));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
      void refreshOverlord();
    }
  }, []);

  const pause = useCallback(() => run('pause', () => api.overlordPause(), { stepped: false, narrows: true, act: 'pause' }), [run]);
  const setRung = useCallback((rung: Rung) => {
    const raise = rungMovesUp(currentRung.current, rung);
    return run('rung', () => api.overlordRung(rung), { stepped: raise, narrows: !raise, act: raise ? 'raise' : 'lower' });
  }, [run]);
  const clear = useCallback((cause: string) => run('clear', () => api.clearLatch(cause), { stepped: true, narrows: false, act: 'clear' }), [run]);

  return { busy, said, narrowing, answeredSeq, readSeq, door, pause, setRung, clear };
}
