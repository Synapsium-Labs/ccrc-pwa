// The Throne Room's own small parts (Overlord wave 299, the operator's steer of 2026-12-02): L4, context C5. Each reads the store
// or the device's fold and asks its L1 words module (`placeWords.ts`, `ladderWords.ts`); none decides anything.
//
// - `ThroneGear`: the header's door to Settings › The Overlord, where Start, Open, Rebind, Restart and the ladder live. A door runs
//   the registry's `go-settings-overlord` command (`commandDoor`), never a handler of its own, so it and the palette agree.
// - `StartNote`: with no Overlord designated, or after a failed first start, one sentence with a link to that screen. It never
//   draws Start.
// - `ConsentPrompt` (auto-start PR 4): the consent's one-time confirm in the notes slot, drawn while the consent reads
//   `unconfirmed`; it takes the place's one step-up handle.
// - `StoppedNote` (review 4713 C, by cause since review 4725 F1): a bound Overlord whose readiness reads dead, in one line under
//   the header with a link to Settings › The Overlord, in words true for its cause (`stoppedNoteOf`): Restart when it would act,
//   Rebind after a third restart in the hour, a start or rebind under way while one is pending. It comes before the latch lines.
// - `LatchHolds`: each latch that holds the rung, in one line under the header, with a link to the ladder card in Settings. The
//   link opens the section (a `#` fragment is outside the router's contract), where the ladder card is the third card.
// - `ReportsPanel`: the report parts in one region with a toggle. Its rail or panel shape is the stylesheet's (a container query
//   on the place), and the fold is the device's (`reportsFold.ts`), read once at mount and written on each toggle; a write the
//   store refuses still holds for the visit. It starts folded, so a phone opens on the chat.
//
// - `NameCard` (delegated rulings PR 1): the one-time "Meet your Overlord" card with the name field, until it is saved or
//   put off; `nameCardShown` (L1) decides whether it draws.
//
// Class hooks for the place's one stylesheet: `ov-throne-gear`, `ov-throne-notes`, `ov-throne-note`, `ov-reports`,
// `ov-reports-toggle` and `ov-reports-body`.
import { useId, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Button, Door, Icon, TextLink, useNow } from '@overlord/ui';
import { commandDoor } from '../command/door';
import { NAME_CARD_WORDS, nameCardShown } from '../fleet/characterWords';
import { endNameCard, useCharacter, useCharacterNames } from '../lib/character';
import { NameSave } from './NameField';
import { inAppClick } from '../fleet/settingsText';
import {
  refreshOverlord, useConsent, useConsentRefused, useDesignationState, useLadder, useOverlordStore, useReadiness,
} from '../stores/overlord';
import { ConsentConfirm } from './ConsentConfirm';
import { consentPromptShown, type LaneArmRead, type SignInRead } from './consentWords';
import { capReadOf } from './homePlace';
import { latchHoldsOf } from './ladderWords';
import { startLineHoldsNotes, startOfReadiness } from './startLine';
import {
  STOPPED_LINE_WORDS, THRONE_WORDS, pendingOf, pendingStoppedWords, startNoteOf, stoppedNoteOf,
} from './placeWords';
import { readReportsOpen, rememberReportsOpen } from './reportsFold';

/** Where the moved controls live: Settings › The Overlord. */
const SETTINGS_OVERLORD_PATH = '/settings/overlord';
/** How often the stopped line re-reads the clock while an attempt is pending (the body part's own tick). */
const PENDING_TICK_MS = 30_000;

export function ThroneGear(): ReactNode {
  return (
    <Door
      {...commandDoor('go-settings-overlord')} glyph={<Icon name="settings" />} aria-label={THRONE_WORDS.gear}
      className="ov-throne-gear" data-throne-settings=""
    >
      Settings
    </Door>
  );
}

function SettingsLink({ children }: { readonly children: ReactNode }): ReactNode {
  return <TextLink href={SETTINGS_OVERLORD_PATH} onClick={inAppClick(SETTINGS_OVERLORD_PATH)}>{children}</TextLink>;
}

/** "Meet your Overlord" (delegated rulings PR 1, design Table 4a): the name field once, for an Overlord started before names
 *  existed. Save sends the name and the card's end in one request; "Not now" sends the end alone. Both are recorded on the
 *  server, so the card never returns. Whether it draws is `nameCardShown`'s (L1). */
export function NameCard(): ReactNode {
  const names = useCharacterNames();
  const character = useCharacter();
  const designated = useDesignationState().kind === 'bound';
  const [busy, setBusy] = useState(false);
  if (!nameCardShown(names, character, designated)) return null;
  return (
    <section className="ov-throne-note ov-name-card" aria-label={NAME_CARD_WORDS.title} data-throne-name-card>
      <p className="ov-name-card-title">{NAME_CARD_WORDS.title}</p>
      <p className="ov-name-card-lead">{NAME_CARD_WORDS.lead}</p>
      <NameSave character={character} saved="" endCard>
        <Button variant="ghost" size="fit" data-name-card-not-now disabled={busy}
          onClick={() => { setBusy(true); void endNameCard().finally(() => setBusy(false)); }}>
          {NAME_CARD_WORDS.notNow}
        </Button>
      </NameSave>
    </section>
  );
}

/** Whether the start line holds the slot, so the two notes below yield to it (F8): a moving or failed line only (D-9442). Reads
 *  only; `startLineHoldsNotes` decides. */
function useStartLineDrawn(signIn: SignInRead): boolean {
  return startLineHoldsNotes(useConsent(), useConsentRefused(), useDesignationState(), startOfReadiness(useReadiness()), signIn);
}

/** The one-time prompt (C84, auto-start PR 4): the consent's confirm in the notes slot while the consent reads `unconfirmed`
 *  (`consentPromptShown`, L1). The step-up handle is the place's one (F3), and the place draws its step (`hostDrawsStep`), so the
 *  restore banner beside it never draws a second. A confirm or "Not by itself" reads the designation again, which takes the
 *  prompt away. */
export function ConsentPrompt({ stepUp, laneArm, signIn, now }: {
  readonly stepUp: ComponentProps<typeof ConsentConfirm>['stepUp']; readonly laneArm: LaneArmRead; readonly signIn: SignInRead;
  readonly now: number;
}): ReactNode {
  const consent = useConsent();
  const caps = useOverlordStore((s) => s.caps);
  const capRead = useMemo(() => capReadOf(caps), [caps]);
  if (consent === undefined || !consentPromptShown(consent, capRead, signIn)) return null;
  return (
    <div className="ov-throne-note" data-throne-consent-prompt="">
      <ConsentConfirm consent={consent} laneArm={laneArm} now={now} stepUp={stepUp} onDone={refreshOverlord} hostDrawsStep />
    </div>
  );
}

export function StartNote({ signIn }: { readonly signIn: SignInRead }): ReactNode {
  const note = startNoteOf(useDesignationState(), useStartLineDrawn(signIn));
  if (note === null) return null;
  return (
    <p className="ov-throne-note" role="status" data-throne-start-note={note.kind}>
      {note.kind === 'failed' ? `${note.outcome} ${THRONE_WORDS.failedLead} ` : `${THRONE_WORDS.noneLead} `}
      <SettingsLink>{THRONE_WORDS.settingsLink}</SettingsLink>.
    </p>
  );
}

export function StoppedNote({ signIn }: { readonly signIn: SignInRead }): ReactNode {
  const pending = pendingOf(useOverlordStore((s) => s.designation));
  // The clock ticks only while an attempt is pending, so the line leaves "under way" once its deadline passes.
  const now = useNow(PENDING_TICK_MS, pending !== null);
  const note = stoppedNoteOf(useDesignationState(), useReadiness(), pending, now, useStartLineDrawn(signIn));
  if (note === null) return null;
  const words = note.kind === 'pending' ? pendingStoppedWords(note.attempt) : STOPPED_LINE_WORDS[note.kind];
  return (
    <p className="ov-throne-note" role="status" data-throne-stopped={note.kind}>
      {`${words.lead} `}
      <SettingsLink>{words.link}</SettingsLink>.
    </p>
  );
}

export function LatchHolds(): ReactNode {
  const holds = latchHoldsOf(useLadder());
  return holds.map((h) => (
    <p key={h.cause} className="ov-throne-note" data-latch-hold={h.cause}>
      {`${h.text} `}
      <SettingsLink>{THRONE_WORDS.latchLink}</SettingsLink>
    </p>
  ));
}

export function ReportsPanel({ children }: { readonly children: ReactNode }): ReactNode {
  const [open, setOpen] = useState(() => readReportsOpen());
  const bodyId = useId();
  const flip = (): void => {
    const next = !open;
    setOpen(next);
    rememberReportsOpen(next);
  };
  return (
    <section className="ov-reports" aria-label={THRONE_WORDS.reports} data-throne-reports="" data-open={String(open)}>
      <Button
        variant="ghost" size="fit" className="ov-reports-toggle" aria-expanded={open} aria-controls={bodyId}
        data-throne-reports-toggle="" onClick={flip}
      >
        {THRONE_WORDS.reports}
      </Button>
      <div id={bodyId} className="ov-reports-body" data-throne-reports-body="">{children}</div>
    </section>
  );
}
