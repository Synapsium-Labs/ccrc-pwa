// Project linking › Behaviour (D-9205): the one automatic-ticket setting, at the top of the Project linking card. It is
// presentational: the value is the card's own hierarchy answer's `autoTickets` (the card makes the one read of
// `GET /api/hierarchy`, and this block makes none), and a save goes through `POST /api/hierarchy/auto-tickets`, after which
// `onSaved` has the card read again, so every row's "Default (On/Off)" word follows at once. The card draws it only when the
// answer carries the setting: an older server omits it, and so does a server that cannot read it, and neither is a state to
// draw a switch for. A refused save leaves the previous value on screen and says why, as the card's controls do.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { OptionRow } from '@overlord/ui';
import type { AutoTicketChoice } from '../../../../shared/plan';
import { AUTO_TICKET_TEXT, hierarchyOutcomeUnknown, hierarchyWriteText } from '../../fleet/hierarchyWords';
import { ResultLine, useResultLine } from '../../fleet/settingsText';
import { api } from '../../lib/api';

export function LinearBehaviour({ value, onSaved }: { value: AutoTicketChoice; onSaved: () => void }): ReactNode {
  // What the server's last answer said: the card's read, then the save's own answer until the read after it lands.
  const [shown, setShown] = useState<AutoTicketChoice>(value);
  useEffect(() => { setShown(value); }, [value]);
  const [busy, setBusy] = useState(false);
  const result = useResultLine();
  const flip = (): void => {
    const next: AutoTicketChoice = shown === 'on' ? 'off' : 'on';
    setBusy(true);
    result.clear();
    void api.saveAutoTickets(next)
      .then(
        (a) => { setShown(a.autoTickets.value); onSaved(); },
        (err: unknown) => {
          // A write whose result is unknown may have landed: the card reads again, as after a success.
          if (hierarchyOutcomeUnknown(err)) onSaved();
          result.say(hierarchyWriteText(err), 'refusal');
        },
      )
      .finally(() => setBusy(false));
  };
  return (
    <div className="linear-behaviour" data-linear="behaviour">
      <h4 className="settings-note">{AUTO_TICKET_TEXT.heading}</h4>
      <div className="linear-controls">
        <OptionRow label={AUTO_TICKET_TEXT.row} checked={shown === 'on'} disabled={busy} onClick={flip} />
        <span className="settings-note" data-linear="behaviour-value">{shown === 'on' ? AUTO_TICKET_TEXT.on : AUTO_TICKET_TEXT.off}</span>
      </div>
      <ResultLine line={result.line} />
    </div>
  );
}
