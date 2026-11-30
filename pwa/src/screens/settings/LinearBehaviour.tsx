// Settings › Linear › Behaviour (D-9205): the one automatic-ticket setting. Read from `GET /api/hierarchy`'s `autoTickets`
// (its own read: LinearSection's poll is the workspaces', not the hierarchy), written through
// `POST /api/hierarchy/auto-tickets`. The server's answer is what is shown. Drawn only when the answer carries the setting:
// an older server omits it, and so does a server that cannot read it, and neither is a state to draw a switch for.
// A refused save leaves the previous value on screen and says why, as the Project linking card's controls do.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { OptionRow } from '@ccrc/ui';
import type { AutoTicketChoice } from '../../../../shared/plan';
import { AUTO_TICKET_TEXT, hierarchyWriteText } from '../../fleet/hierarchyWords';
import { ResultLine, useResultLine } from '../../fleet/settingsText';
import { api } from '../../lib/api';

export function LinearBehaviour(): ReactNode {
  // `null`: no setting to draw (unread, an older server, a failed read, or the setting unreadable).
  const [value, setValue] = useState<AutoTicketChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const result = useResultLine();
  useEffect(() => {
    let live = true;
    void api.hierarchy().then(
      (a) => { if (live) setValue(a.autoTickets?.value ?? null); },
      () => { if (live) setValue(null); },
    );
    return () => { live = false; };
  }, []);
  if (value === null) return null;
  const flip = (): void => {
    const next: AutoTicketChoice = value === 'on' ? 'off' : 'on';
    setBusy(true);
    result.clear();
    void api.saveAutoTickets(next)
      .then(
        (a) => setValue(a.autoTickets.value),
        (err: unknown) => result.say(hierarchyWriteText(err), 'refusal'),
      )
      .finally(() => setBusy(false));
  };
  return (
    <div className="linear-behaviour" data-linear="behaviour">
      <h4 className="settings-note">{AUTO_TICKET_TEXT.heading}</h4>
      <div className="linear-controls">
        <OptionRow label={AUTO_TICKET_TEXT.row} checked={value === 'on'} disabled={busy} onClick={flip} />
        <span className="settings-note" data-linear="behaviour-value">{value === 'on' ? AUTO_TICKET_TEXT.on : AUTO_TICKET_TEXT.off}</span>
      </div>
      <ResultLine line={result.line} />
    </div>
  );
}
