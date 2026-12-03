// The Throne Room's own small parts (Overlord wave 299, the operator's steer of 2026-12-02): L4, context C5. Each reads the store
// or the device's fold and asks its L1 words module (`placeWords.ts`, `ladderWords.ts`); none decides anything.
//
// - `ThroneGear`: the header's door to Settings › The Overlord, where Start, Open, Rebind, Restart and the ladder live. A door runs
//   the registry's `go-settings-overlord` command (`commandDoor`), never a handler of its own, so it and the palette agree.
// - `StartNote`: with no Overlord designated, or after a failed first start, one sentence with a link to that screen. It never
//   draws Start.
// - `StoppedNote` (review 4713 C): a bound Overlord whose readiness reads dead, in one line under the header with a link to where
//   its Restart lives, or its Rebind when it stopped restarting repeatedly. It comes before the latch lines.
// - `LatchHolds`: each latch that holds the rung, in one line under the header, with a link to the ladder card in Settings. The
//   link opens the section (a `#` fragment is outside the router's contract), where the ladder card is the third card.
// - `ReportsPanel`: the report parts in one region with a toggle. Its rail or panel shape is the stylesheet's (a container query
//   on the place), and the fold is the device's (`reportsFold.ts`), read once at mount and written on each toggle; a write the
//   store refuses still holds for the visit. It starts folded, so a phone opens on the chat.
//
// Class hooks for the place's one stylesheet: `ov-throne-gear`, `ov-throne-notes`, `ov-throne-note`, `ov-reports`,
// `ov-reports-toggle` and `ov-reports-body`.
import { useId, useState, type ReactNode } from 'react';
import { Button, Door, Icon, TextLink } from '@overlord/ui';
import { commandDoor } from '../command/door';
import { inAppClick } from '../fleet/settingsText';
import { useDesignationState, useLadder, useReadiness } from '../stores/overlord';
import { latchHoldsOf } from './ladderWords';
import { THRONE_WORDS, startNoteOf, stoppedNoteOf } from './placeWords';
import { readReportsOpen, rememberReportsOpen } from './reportsFold';

/** Where the moved controls live: Settings › The Overlord. */
const SETTINGS_OVERLORD_PATH = '/settings/overlord';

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

export function StartNote(): ReactNode {
  const note = startNoteOf(useDesignationState());
  if (note === null) return null;
  return (
    <p className="ov-throne-note" role="status" data-throne-start-note={note.kind}>
      {note.kind === 'failed' ? `${note.outcome} ${THRONE_WORDS.failedLead} ` : `${THRONE_WORDS.noneLead} `}
      <SettingsLink>{THRONE_WORDS.settingsLink}</SettingsLink>.
    </p>
  );
}

export function StoppedNote(): ReactNode {
  const note = stoppedNoteOf(useDesignationState(), useReadiness());
  if (note === null) return null;
  const restart = note.kind === 'restart';
  return (
    <p className="ov-throne-note" role="status" data-throne-stopped={note.kind}>
      {`${restart ? THRONE_WORDS.stoppedLead : THRONE_WORDS.repeatedLead} `}
      <SettingsLink>{restart ? THRONE_WORDS.restartLink : THRONE_WORDS.rebindLink}</SettingsLink>.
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
