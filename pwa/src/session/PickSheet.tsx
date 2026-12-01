// A tappable chooser sheet — one-tap model / effort selection. Rows are the
// design system's `OptionRow`; the active row wears the ❯ + a filled dot.
// Tapping hands the whole row back to the caller, which writes the routing
// record (a context-window switch then surfaces its own confirm dialog
// through DialogSheet).
import type { ReactNode } from 'react';
import { OptionRow, Sheet } from '@overlord/ui';
import type { PickOption } from '../lib/models';
import './chat.css';

export interface PickSheetProps {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: string;
  options: PickOption[];
  onPick: (option: PickOption) => void;
  /** A sentence about the options, shown above them, or nothing (R3b: the model picker says why the lane's read named no
   *  model, `laneReadWords`). */
  note?: string | null;
}

export function PickSheet({ open, onClose, eyebrow, title, options, onPick, note }: PickSheetProps): ReactNode {
  return (
    <Sheet open={open} onClose={onClose} eyebrow={eyebrow} title={title}>
      {note != null && note !== '' && <p className="sheet-foot" data-testid="pick-note">{note}</p>}
      <div className="opts">
        {options.map((o) => (
          <OptionRow
            key={`${o.route.field}=${o.route.value}`}
            selected={o.active}
            glyph={o.active ? '❯' : ''}
            label={o.label}
            sublabel={o.sublabel}
            onClick={() => onPick(o)}
            // S6 Task 4: ccd's `.inert` names this field on the session's
            // CURRENT lane — the intended value still renders (the active
            // row), but there is nothing a queued badge could confirm, so
            // this replaces the enter dot rather than joining it. The marker
            // is the app's, not the row's: OptionRow has no opinion about
            // lanes, it just renders what the trailing slot is handed.
            marker={
              o.active && o.inertOnThisLane ? (
                <span className="opt-inert">inert on this lane</span>
              ) : undefined
            }
            enter={o.active && !o.inertOnThisLane ? '●' : undefined}
          >
            {o.active && o.degradedTo !== undefined && (
              // Whole-branch review M1: ccd's `.degraded` stamp — no lane
              // could serve the intended class, so it served one rung down
              // (spec §5.4). It sits BESIDE the intended row, inside the
              // body rather than in the right-hand marker slot, because
              // that slot is `inertOnThisLane`'s and a degraded field can
              // be inert too — two different facts, never one line.
              <span className="opt-degraded">serving {o.degradedTo} (share ceiling)</span>
            )}
          </OptionRow>
        ))}
      </div>
      <p className="sheet-foot">tap to switch — it applies in the session</p>
    </Sheet>
  );
}
