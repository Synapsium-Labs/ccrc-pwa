// The Its session card's consent row, "Start the Overlord by itself" (Overlord spec §3.2.1 C84; auto-start PR 4, Task 11): L4, context
// C5. `consentRowOf` (L1) decides whether a row is drawn (none for an older server that serves no consent) and what it holds: the
// word, the class, the set and the lanes the record carries. Its switch is `consentSwitchOf`'s: turning it ON opens the confirm in
// the card, under the card's step-up (the host's handle, passed down: no `useStepUp` here, F3); turning it OFF posts `off` with no
// step-up; an unmeasured consent shows the reader's detail and offers no switch. Both answers read the designation again.
import { useState, type ReactNode } from 'react';
import { Button, TextLink } from '@overlord/ui';
import type { ConsentAnswer } from '../../../shared/overlord-consent';
import type { StepUp } from '../accounts/useStepUp';
import { inAppClick } from '../fleet/settingsText';
import { ApiError, api } from '../lib/api';
import { ConsentConfirm } from './ConsentConfirm';
import {
  CONSENT_CONFIRM_WORDS, CONSENT_ROW_WORDS, CONSENT_START_NOW_WORDS, CONSENT_SWITCH_WORDS, consentRefusalOf, consentRowOf, consentSwitchOf, consentValuesText,
  type LaneArmRead,
} from './consentWords';
import { refusalWordOf } from './placeWords';
import { GATE_PLACE_PATH } from './startLine';

const SECURITY_PATH = GATE_PLACE_PATH.security!;

export function ConsentRow({ consent, laneArm, now, stepUp, onDone }: {
  readonly consent: ConsentAnswer | undefined;
  readonly laneArm: LaneArmRead;
  readonly now: number;
  /** The card's step-up, the section's one (the card draws the step itself). */
  readonly stepUp: StepUp;
  readonly onDone: () => void | Promise<void>;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ readonly text: string; readonly link: boolean } | null>(null);
  const row = consentRowOf(consent);
  if (row === null || consent === undefined) return null;
  const sw = consentSwitchOf(row);

  const turnOff = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      await api.overlordAutoStart({ state: 'off' });
      await onDone();
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) setRefusal(consentRefusalOf(err instanceof ApiError ? refusalWordOf(err.body) : null, 'record'));
    } finally {
      setBusy(false);
    }
  };
  const done = async (): Promise<void> => { setOpen(false); await onDone(); };

  return (
    <div className="overlord-body" data-settings-consent-row={row.word}>
      <p className="overlord-body-note">
        <strong>{CONSENT_CONFIRM_WORDS.title}</strong>
        {`: ${CONSENT_ROW_WORDS[row.word]}`}
      </p>
      {row.values !== null && <p className="overlord-body-note" data-settings-consent-values>{consentValuesText(row.values)}</p>}
      {consent.read.word === 'unmeasured' && <p className="overlord-body-note" role="status" data-settings-consent-detail>{consent.read.detail}</p>}
      {sw !== null && !open && (
        <div className="overlord-body-actions">
          <Button
            variant="ghost" size="fit" data-settings-control="consent-switch" data-consent-switch={sw} disabled={busy}
            onClick={() => { if (sw === 'turn-on') setOpen(true); else void turnOff(); }}
          >
            {CONSENT_SWITCH_WORDS[sw]}
          </Button>
        </div>
      )}
      {open && (
        <>
          <ConsentConfirm consent={consent} laneArm={laneArm} now={now} stepUp={stepUp} onDone={done} hostDrawsStep level={4} />
          <div className="overlord-body-actions">
            <Button variant="ghost" size="fit" data-settings-control="consent-cancel" onClick={() => setOpen(false)}>
              {CONSENT_CONFIRM_WORDS.cancel}
            </Button>
          </div>
        </>
      )}
      {refusal !== null && (
        <p className="overlord-body-refusal" role="alert" data-settings-consent-refusal>
          {refusal.text}
          {refusal.link && <>{' '}<TextLink href={SECURITY_PATH} onClick={inAppClick(SECURITY_PATH)}>{CONSENT_START_NOW_WORDS.signInLink}</TextLink></>}
        </p>
      )}
    </div>
  );
}
