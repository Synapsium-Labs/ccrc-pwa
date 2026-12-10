// Project linking › Behaviour (D-9223): the one "migrate the other teams automatically" switch, under the automatic-ticket one.
// Presentational, as `LinearBehaviour` is: the value and the status are the card's own hierarchy answer's `rollout` (the card makes
// the one read of `GET /api/hierarchy`), a save goes through `POST /api/hierarchy/rollout`, and `onSaved` has the card read again.
// The card draws it only when the answer carries `rollout`: an older server omits it. A refused save keeps the old value on
// screen and says why. The status line is `rolloutStatusLine`'s sentence; this file decides nothing.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { OptionRow } from '@ccrc/ui';
import type { RolloutChoice, RolloutStatus } from '../../../../shared/plan';
import { ROLLOUT_TEXT, hierarchyOutcomeUnknown, hierarchyWriteText, rolloutStatusLine } from '../../fleet/hierarchyWords';
import { ResultLine, useResultLine } from '../../fleet/settingsText';
import { api } from '../../lib/api';

export function RolloutSwitch({ value, status, onSaved }: { value: RolloutChoice; status: RolloutStatus; onSaved: () => void }): ReactNode {
  const [shown, setShown] = useState<RolloutChoice>(value);
  useEffect(() => { setShown(value); }, [value]);
  const [busy, setBusy] = useState(false);
  const result = useResultLine();
  const flip = (): void => {
    const next: RolloutChoice = shown === 'on' ? 'off' : 'on';
    setBusy(true);
    result.clear();
    void api.saveRollout(next)
      .then(
        (a) => { setShown(a.rollout.value); onSaved(); },
        (err: unknown) => {
          // A write whose result is unknown may have landed: the card reads again, as after a success.
          if (hierarchyOutcomeUnknown(err)) onSaved();
          result.say(hierarchyWriteText(err), 'refusal');
        },
      )
      .finally(() => setBusy(false));
  };
  return (
    <div className="linear-behaviour" data-linear="rollout">
      <div className="linear-controls">
        <OptionRow label={ROLLOUT_TEXT.row} checked={shown === 'on'} disabled={busy} onClick={flip} />
      </div>
      <p className="settings-note" data-linear="rollout-status">{rolloutStatusLine(status)}</p>
      <ResultLine line={result.line} />
    </div>
  );
}
