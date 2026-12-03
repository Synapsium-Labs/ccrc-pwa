// The inspector's Mail (W2 Task S8, D-5474): the session's outstanding mail. Rendered by `MailStrip`, the one owner of
// a delivery's status line (abandoned, parked, held, blocked: its precedence is the design system's, and a second
// renderer here would be a second answer). The wire carries `MailSummary` only, no body, so a `MailCard` (which renders
// an envelope's body) has nothing to show here (departure `mail-section-strip`).
// No mail renders nothing (desktop polish T3d, D-6334).
//
// The overview card draws the same section with `fold` (session overview card, plan wave A, task A1): the mail count
// beside the heading, and the heading folds the section (wave H). The section CUTS NO ROW (wave B, B0: review 4450 F1, the
// coordinator's ruling; kept in wave H as the departure `card-mail-unsliced`, the coordinator's ruling on wave 221): the
// strip is handed every delivery, so a status mark is never read over a slice. In the card the heading's fold is the one
// fold over mail, so the strip draws its rows open with no head of its own (`rowsOnly`), each row titled with its one
// line, which the card cuts with an ellipsis. Mail starts folded, so the heading draws the strip head's own marks over
// every delivery (`MailMarks`: parked or blocked, and held N) beside the count, folded and open (review 4681 F1, the
// coordinator's ruling), and every row's own status line says which delivery they mean. The heading's marks and the rows
// read ONE clock, the section's, which it hands to both (review 4694 F4): the heading is drawn folded and the rows only when
// Mail opens, so two clocks would start at two times and could disagree near the held threshold.
// The suites' section passes nothing: the chat's strip, a head closed by default, and no count.
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { MailMarks, MailStrip, useNow } from '@ccrc/ui';
import type { SessionStore } from '../stores/session';
import { InspectorSection } from './InspectorSection';
import { useInspectorSession } from './useInspectorSession';

function MailBody({ store, fold }: { store: SessionStore; fold: boolean }): ReactNode {
  const mail = useSyncExternalStore(store.subscribe, () => store.getState().mail);
  // 30 s, the strip's own tick; only the card's section keeps a clock here, the rail's strip keeps its own. The later of
  // that clock's last tick and this render's time, read once and handed to the heading and the rows alike: the clock is
  // idle while there is no mail, so on the render mail arrives in its tick can be minutes old (wave 223, review 4699 L3-3;
  // `ConflictChip`'s rule, review 1225 F3). Still one value per render and one timer.
  const now = Math.max(useNow(30_000, fold && mail.length > 0), Date.now());
  if (mail.length === 0) return null;
  return (
    <InspectorSection
      id="mail"
      title="Mail"
      count={fold ? mail.length : undefined}
      fold={fold ? 'mail' : undefined}
      marks={fold ? <MailMarks mail={mail} now={now} /> : undefined}
    >
      <MailStrip mail={mail} rowsOnly={fold} now={fold ? now : undefined} />
    </InspectorSection>
  );
}

/** `fold`: the overview card's section, with its count (A1; the strip is its own fold, B0); absent, the rail's. Either
 *  way `MailStrip` is handed every delivery. */
export function MailSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  return session === null ? null : <MailBody store={session.store} fold={fold} />;
}
