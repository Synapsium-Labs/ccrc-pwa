// The session's lane meter, in the overview card's Session section under the lane chip (desktop polish wave 231, spec
// 2026-11-29 §2.8: the Lane section is gone, its meter moved here). It was the Lane section's body (W2 Task S8, D-5474):
// the lane's BINDING window, the fuller of its two (the one that runs out first, `bindingWindow`'s in laneOrder.ts),
// through `AccountMeterRow`, the accounts strip's and screen's own row, not a copy; a rolled-over window reads "0%"
// through `windowReading` (laneWords.ts), spoken as inferred, and the reset countdown means what it means there. The
// numbers come from the fleet store's `usage`, the store's one read of `GET /api/accounts`; a session route opens no poll
// of its own. Without a reading (the row or the usage not read yet, or no figure for this lane) it draws nothing. The lane's
// name is the chip above it, so the meter does not repeat it.
import type { ReactNode } from 'react';
import { useNow } from '@ccrc/ui';
import { AccountMeterRow } from '../fleet/AccountMeterRow';
import { bindingWindow } from '../fleet/laneOrder';
import { useFleetStore } from '../stores/fleet';
import { useInspectorSession } from './useInspectorSession';

function MeterOf({ wrapper }: { wrapper: string }): ReactNode {
  const usage = useFleetStore((s) => s.usage);
  const now = useNow(30_000);
  const reading = usage?.find((a) => a.wrapper === wrapper) ?? null;
  const win = reading === null ? null : bindingWindow(reading);
  if (reading === null || win === null) return null;
  return (
    <div className="insp-lane-meter">
      <AccountMeterRow
        label={win.label} pct={win.pct} resetAt={win.resetAt} nowSec={Math.floor(now / 1000)}
        rolledOver={win.rolledOver} off={reading.disabled || reading.authDead === true}
      />
    </div>
  );
}

/** The open session's lane meter, or nothing off a session route, before the first frame, or without a reading. */
export function LaneMeter(): ReactNode {
  const session = useInspectorSession();
  const wrapper = session?.row?.wrapper ?? null;
  return wrapper === null ? null : <MeterOf wrapper={wrapper} />;
}
