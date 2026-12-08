// The Throne Room, the Overlord's place (Overlord W1 home B, Task 4; spec 2026-11-09 §4, Table 4a; Overlord wave 299): L4. It is
// the Overlord's session, read from the top (the operator's steer of 2026-12-02: the settings screen and the session are two
// screens):
// - the header (slot `head`): the face, the Overlord's name, its state word (the designation's, which a bound Overlord's
//   readiness word overrides when it is not running: `placeWordOf`, review 4713 C), the readiness word with its since and Pause
//   (part 1, `ReadinessPart`), and a gear to Settings › The Overlord (`ThroneGear`);
// - the notes (slot `notes`), the lines under the header: a bound Overlord that has stopped, with a link to where its restart
//   lives (`StoppedNote`), each latch that holds the rung, with a link to its card (`LatchHolds`), and, with no Overlord
//   designated or after a failed first start, one sentence with a link to where Start lives (`StartNote`);
// - the banners (slot `banners`): the restore banner and the act head line;
// - the body (slot `body`): the report parts in Table 4a's order ("Since you were last here" (2), the portfolio strip (4) and the
//   capacity line (5); parts 3 and 6 join them when W3 and W2 draw them), then the chat (7), which fills the main area. From a
//   place 52rem wide the parts sit in a rail beside the chat; below it, in a panel above the chat that folds per device
//   (`ReportsPanel`, `overlord.css`). The chat is sized to end at the foot of the first screen (`useChatFill`, below), so its
//   thread scrolls inside it and its composer sits under the newest messages.
//
// Start, Open, Rebind, Restart and the ladder's rungs and Clear are drawn in Settings › The Overlord, never here
// (`overlord-place.test.tsx`'s census). Pause, its one door, asks no step-up, and its ladder doors are called with none
// (`useLadderDoors(null)`). The place keeps the screen's ONE step-up (auto-start PR 4, F3; the hook's one-instance rule): it
// mounts `useStepUp` once and hands the handle to `RestoreBanner` and to the consent's prompt, neither of which mounts one, and it
// draws that handle's step once (`ConfirmItsYou`), so the two parts never draw two (`hostDrawsStep` on both). A rung
// that cannot be read keeps the place and Pause (the home plan, `home-unmeasured-rules`).
//
// THE START LINE AND THE PROMPT (auto-start PR 4, Tasks 9 and 10): in the notes slot, `StartLine` draws the one line the start
// lane's cause decides (with Try again on a stop only), and, while the consent reads `unconfirmed`, `ConsentPrompt` holds the
// confirm. The place reads the Shadow lanes card (`GET /api/coord/lane-arm`) only while one of them needs it (`laneArmKeyOf`, L1:
// the consent unconfirmed, or a wait on the baseline or the lanes), again when that key changes and when the page comes back to
// the front (`useLaneArmRead`).
//
// It is drawn only under `overlord-v1`: `OverlordRoute` replaces the address with the Fleet's otherwise (plan question 9).
//
// ONE STREAM (ruled F3): the place opens the bound Overlord's session store through `useOverlordSessionStream`, so the
// store's existing visibility beat tells the server the place is on display; the chat piece reuses that handle.
//
// It decides nothing: every part reads the store or its own read and asks its L1 words module.
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { PageScaffold, useNow } from '@overlord/ui';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../accounts/useStepUp';
import { useConsent, useDesignationState, useOverlordStore, useReadiness } from '../stores/overlord';
import { ActHeadLiveLine } from './ActHeadLine';
import { CapacityLine } from './CapacityLine';
import { ChatPart } from './ChatPart';
import { useLaneArmRead, useSignInRead } from './ConsentConfirm';
import { FacePart } from './FacePart';
import { laneArmKeyOf, startOfReadiness } from './startLine';
import { StartLine } from './StartLinePart';
import { THRONE_WORDS, placeWordOf } from './placeWords';
import { PortfolioStrip } from './PortfolioStrip';
import { ReadinessPart } from './ReadinessPart';
import { RestoreBanner } from './RestoreBanner';
import { SincePart } from './SincePart';
import { ConsentPrompt, LatchHolds, NameCard, ReportsPanel, StartNote, StoppedNote, ThroneGear } from './ThroneParts';
import { speakerName } from '../fleet/characterWords';
import { useCharacter, useCharacterNames } from '../lib/character';
import { useLadderDoors } from './useLadderDoors';
import { useOverlordSessionStream } from './useOverlordSessionStream';
import './overlord.css';

const NO_STEP_UP_DEPS: StepUpDeps = {};
/** The place acts first and shows the step on `step-up-required` (`useStepUp`'s rule): the door is the authority. */
const ASSUME_FRESH = Infinity;
/** The page clock for the start line's next slot and the baseline wait. */
const CLOCK_MS = 30_000;

export function OverlordPlace({ stepUpDeps = NO_STEP_UP_DEPS }: { readonly stepUpDeps?: StepUpDeps } = {}): ReactNode {
  const state = useDesignationState();
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const laneArm = useLaneArmRead(laneArmKeyOf(useConsent(), startOfReadiness(useOverlordStore((s) => s.readiness))));
  // The console's sign-in, read once on mount and when the page comes back to the front: the prompt and the start line ask it.
  const signIn = useSignInRead();
  const now = useNow(CLOCK_MS, true);
  const designation = useOverlordStore((s) => s.designation);
  const readiness = useReadiness();
  // The header names the character as the operator named it (delegated rulings PR 1), or by its label.
  const character = useCharacter();
  const names = useCharacterNames();
  useOverlordSessionStream(state.kind === 'bound' ? state.sessionId : null);
  const doors = useLadderDoors(null);
  const placeRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  useChatFill(placeRef, chatRef);
  return (
    <PageScaffold title="Throne Room" wide>
      <div className="ov-place" data-overlord-place ref={placeRef}>
        <header className="ov-place-head" data-throne-head data-throne-slot="head">
          <FacePart scale={2} />
          <div className="ov-place-id">
            <p className="ov-place-name" data-overlord-name><bdi>{speakerName(character, names.names, THRONE_WORDS.name)}</bdi></p>
            <p className="ov-place-word" data-designation-word>{placeWordOf(designation, readiness)}</p>
          </div>
          <ReadinessPart doors={doors} />
          <ThroneGear />
        </header>
        <div className="ov-throne-notes" data-throne-slot="notes">
          <StartLine laneArm={laneArm} signIn={signIn} now={now} />
          <ConsentPrompt stepUp={stepUp} laneArm={laneArm} signIn={signIn} now={now} />
          <StoppedNote signIn={signIn} />
          <LatchHolds />
          <StartNote signIn={signIn} />
          <NameCard />
        </div>
        <div className="ov-throne-banners" data-throne-slot="banners">
          <ConfirmItsYou stepUp={stepUp} subject={THRONE_WORDS.stepSubject} />
          <RestoreBanner stepUp={stepUp} hostDrawsStep />
          <ActHeadLiveLine />
        </div>
        <div className="ov-throne-body" data-throne-slot="body">
          <ReportsPanel>
            <SincePart />
            <PortfolioStrip />
            <CapacityLine />
          </ReportsPanel>
          <div className="ov-throne-chat" ref={chatRef}>
            <ChatPart sessionId={state.kind === 'bound' ? state.sessionId : null} />
          </div>
        </div>
      </div>
    </PageScaffold>
  );
}

/** The chat fills the first screen (review 4725 F2): its thread scrolls inside it and its composer sits at its foot, above the
 *  phone bar, so the newest messages are just above the input and nothing is drawn over them. This measures, and decides
 *  nothing: it publishes where the chat starts inside the box that scrolls it (the shell's detail pane on a desk, the window on a
 *  phone) as `--ov-chat-top`, and that box's visible height as `--ov-port-h`, on the place; the stylesheet takes the chat's
 *  height from them, with its floor. It measures again when the place changes size, when the box that scrolls it does (on a
 *  desk the pane is a grid row under the accounts strip, which grows and shrinks on its own, review 4741 F1), and on a resize of
 *  the window. Observing a box already observed is a no-op, and a measure that changes nothing writes the same values, so the
 *  observer settles. */
function useChatFill(place: RefObject<HTMLDivElement | null>, chat: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const host = place.current;
    const el = chat.current;
    if (host === null || el === null) return undefined;
    let observer: ResizeObserver | null = null;
    let watched: HTMLElement | null = null;
    const measure = (): void => {
      // Asked each time: the shell's layout, and so which box scrolls, follows the width.
      const port = scrollingBoxOf(el);
      if (port !== watched) {
        if (watched !== null) observer?.unobserve(watched);
        if (port !== null) observer?.observe(port);
        watched = port;
      }
      const portTop = port === null ? 0 : port.getBoundingClientRect().top + port.clientTop;
      const scrolled = port === null ? window.scrollY : port.scrollTop;
      const top = el.getBoundingClientRect().top - portTop + scrolled;
      host.style.setProperty('--ov-chat-top', `${Math.round(top)}px`);
      host.style.setProperty('--ov-port-h', `${port === null ? window.innerHeight : port.clientHeight}px`);
    };
    observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [place, chat]);
}

/** The nearest ancestor that scrolls its content, or null for the window. */
const SCROLLING = new Set(['auto', 'scroll', 'overlay']);
function scrollingBoxOf(el: Element): HTMLElement | null {
  for (let e = el.parentElement; e !== null; e = e.parentElement) {
    if (SCROLLING.has(getComputedStyle(e).overflowY)) return e;
  }
  return null;
}
