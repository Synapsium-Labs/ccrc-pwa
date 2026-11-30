// The inspector's Mail (W2 Task S8, D-5474): the session's outstanding mail. Rendered by `MailStrip`, the one owner of
// a delivery's status line (abandoned, parked, held, blocked: its precedence is the design system's, and a second
// renderer here would be a second answer). The wire carries `MailSummary` only, no body, so a `MailCard` (which renders
// an envelope's body) has nothing to show here (departure `mail-section-strip`).
// No mail renders nothing (desktop polish T3d, D-6334).
//
// The overview card draws the same section with `fold` (session overview card, plan wave A, task A1): the mail count
// beside the heading, and `MailStrip` handed the first `OVERVIEW_ROWS` deliveries, then "show N more". The rail passes
// nothing and hands it every delivery.
import { useId, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { MailStrip } from '@ccrc/ui';
import type { SessionStore } from '../stores/session';
import { InspectorSection, ShowMore } from './InspectorSection';
import { shownRows } from './overviewWords';
import { useInspectorSession } from './useInspectorSession';

function MailBody({ store, fold }: { store: SessionStore; fold: boolean }): ReactNode {
  const mail = useSyncExternalStore(store.subscribe, () => store.getState().mail);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (mail.length === 0) return null;
  if (!fold) {
    return (
      <InspectorSection id="mail" title="Mail">
        <MailStrip mail={mail} />
      </InspectorSection>
    );
  }
  const rows = shownRows(mail.length, expanded);
  return (
    <InspectorSection id="mail" title="Mail" count={mail.length}>
      <div id={listId}>
        <MailStrip mail={mail.slice(0, rows.shown)} />
      </div>
      <ShowMore more={rows.more} expanded={expanded} onToggle={() => setExpanded((v) => !v)} controls={listId} />
    </InspectorSection>
  );
}

/** `fold`: the overview card's section, with its count and its fold (A1); absent, the rail's, every delivery. */
export function MailSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  return session === null ? null : <MailBody store={session.store} fold={fold} />;
}
