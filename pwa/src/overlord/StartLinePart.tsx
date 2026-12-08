// The Throne Room's start line (Overlord spec §4, "While it starts", and §3.2.1 C85, C86; auto-start PR 4, Task 10): L4, context C5.
// It draws the one line `startLineOf` decides, under the header: the headline (`startLineHeadOf`, with the designation's last
// outcome worded by `attemptOutcomeText`), for a wait the gate's sentence and the link to the one place that fixes it, the
// baseline wait, and the lanes not yet live; and Try again, which is drawn only on a stop (`failed`, nothing queued) and posts
// `{ tryAgain: true }` to the consent door with no step-up, then reads the designation again. A refusal is said in words.
//
// It decides nothing: `startLineOf` and `consentRefusalOf` are L1. The Shadow lanes card's read is the place's (`laneArm`).
import { useState, type ReactNode } from 'react';
import { Button, TextLink } from '@overlord/ui';
import { ApiError, api } from '../lib/api';
import { inAppClick } from '../fleet/settingsText';
import { refreshOverlord, useConsent, useConsentRefused, useDesignationState, useReadiness } from '../stores/overlord';
import { CONSENT_START_NOW_WORDS, baselineWaitText, consentRefusalOf, type LaneArmRead, type SignInRead } from './consentWords';
import { attemptOutcomeText, refusalWordOf } from './placeWords';
import { GATE_PLACE_PATH, START_LINE_WORDS, startLineHeadOf, startLineOf, startOfReadiness, type StartLine as Line } from './startLine';

const outcomeTextOf = (line: Line): string | null =>
  (line.kind === 'backing-off' || line.kind === 'failed' || line.kind === 'could-not-start') && line.outcome !== null
    ? attemptOutcomeText(line.outcome) : null;

const SECURITY_PATH = GATE_PLACE_PATH.security!;

export function StartLine({ laneArm, signIn, now }: {
  readonly laneArm: LaneArmRead;
  /** The console's sign-in as the place read it. */
  readonly signIn: SignInRead;
  readonly now: number;
}): ReactNode {
  const consent = useConsent();
  const refused = useConsentRefused();
  const designation = useDesignationState();
  const start = startOfReadiness(useReadiness());
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ readonly text: string; readonly link: boolean } | null>(null);
  const line = startLineOf({ consent, refused, designation, start, laneArm, signIn, now });
  if (line === null) return null;

  const tryAgain = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      await api.overlordAutoStart({ tryAgain: true });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) setRefusal(consentRefusalOf(err instanceof ApiError ? refusalWordOf(err.body) : null, 'try-again'));
    } finally {
      setBusy(false);
    }
    await refreshOverlord();
  };

  const path = line.kind === 'waiting' ? GATE_PLACE_PATH[line.place] : null;
  return (
    <div className="ov-throne-note" data-throne-start-line={line.kind} data-throne-start-gate={line.kind === 'waiting' ? line.gate : undefined}>
      <p role="status">{startLineHeadOf(line, outcomeTextOf(line))}</p>
      {line.kind === 'waiting' && (
        <>
          <p data-start-line-sentence>
            {`${line.sentence} `}
            {path !== null && line.link !== null && <TextLink href={path} onClick={inAppClick(path)}>{line.link}</TextLink>}
          </p>
          {line.baselineWait !== null && line.baselineWait.kind !== 'loading' && (
            <p data-start-line-baseline={line.baselineWait.kind}>{baselineWaitText(line.baselineWait)}</p>
          )}
          {line.lanes !== null && line.lanes.length > 0 && <p data-start-line-lanes>{`${START_LINE_WORDS.lanesNotLive} ${line.lanes.join(', ')}`}</p>}
        </>
      )}
      {line.kind === 'failed' && line.tryAgainQueued && <p data-start-line-queued>{START_LINE_WORDS.tryAgainQueued}</p>}
      {line.kind === 'failed' && line.tryAgain && (
        <Button variant="ghost" size="fit" data-start-line-control="try-again" disabled={busy} onClick={() => { void tryAgain(); }}>
          {busy ? START_LINE_WORDS.trying : START_LINE_WORDS.tryAgain}
        </Button>
      )}
      {refusal !== null && (
        <p role="alert" data-start-line-refusal>
          {refusal.text}
          {refusal.link && <>{' '}<TextLink href={SECURITY_PATH} onClick={inAppClick(SECURITY_PATH)}>{CONSENT_START_NOW_WORDS.signInLink}</TextLink></>}
        </p>
      )}
    </div>
  );
}
