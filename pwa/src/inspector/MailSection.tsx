// The inspector's Mail (W2 Task S8, D-5474): the session's outstanding mail. Rendered by `MailStrip`, the one owner of
// a delivery's status line (abandoned, parked, held, blocked: its precedence is the design system's, and a second
// renderer here would be a second answer). The wire carries `MailSummary` only, no body, so a `MailCard` (which renders
// an envelope's body) has nothing to show here (departure `mail-section-strip`).
// No mail renders nothing (desktop polish T3d, D-6334).
//
// The overview card draws the same section with `fold` (session overview card, plan wave A, task A1): the mail count
// beside the heading. The section folds NOTHING itself (wave B, B0: review 4450 F1, the coordinator's ruling): `MailStrip`
// is its own fold, closed by default, and its count, newest headline and parked, blocked and held marks are read over the
// list it is handed, so it is handed every delivery and the heading's count is the strip's. A slice would hide an older
// delivery's parked mark while the strip is closed. The rail passes nothing and draws no count.
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { MailStrip } from '@ccrc/ui';
import type { SessionStore } from '../stores/session';
import { InspectorSection } from './InspectorSection';
import { useInspectorSession } from './useInspectorSession';

function MailBody({ store, fold }: { store: SessionStore; fold: boolean }): ReactNode {
  const mail = useSyncExternalStore(store.subscribe, () => store.getState().mail);
  if (mail.length === 0) return null;
  return (
    <InspectorSection id="mail" title="Mail" count={fold ? mail.length : undefined} fold={fold ? 'mail' : undefined}>
      <MailStrip mail={mail} />
    </InspectorSection>
  );
}

/** `fold`: the overview card's section, with its count (A1; the strip is its own fold, B0); absent, the rail's. Either
 *  way `MailStrip` is handed every delivery. */
export function MailSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  return session === null ? null : <MailBody store={session.store} fold={fold} />;
}
