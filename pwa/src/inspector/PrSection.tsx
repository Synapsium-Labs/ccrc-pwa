// The inspector's PR (W2 Task S8, D-5474): the workspace's PR state, and its door to `PrSheet`. The door runs
// `session-pr` (`commandDoor`), which the session screen's `SessionFlows` answers by opening its one PR sheet: the
// inspector sits outside that host, and owns no sheet of its own. A PR with a number draws the PR cap (`PrKeycap`). A PR
// with no number that the console has not read yet (`unchecked`) or could not read (`unknown`) draws one row: the sheet's
// own words (a failed read's reason and retry time among them) and a door named by what the sheet does there, Check or
// Retry (`prRowAction`). Since desktop polish wave 229 the header draws no PR door, so this section is where those states
// show (review fix round 1). Nothing else renders: a main checkout (`hasPrCap`), a row not read yet or carrying no PR
// object, and a workspace with no PR yet (`none`, `no-commits`), because the operator removed "Open PR" on purpose
// (desktop polish T3d, D-6334, and wave 229).
import { useId, type ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { PrKeycap, prSentence } from '../session/PrKeycap';
import { hasPrCap, prRowAction } from '../session/prCap';
import { InspectorSection } from './InspectorSection';
import { useSessionDoor } from './sessionDoor';
import { useInspectorSession } from './useInspectorSession';

/** `fold`: the overview card's section, folding from its heading (wave H); absent, the suites' open section. */
export function PrSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  // Inert, and marked so, until the session screen can run it (console speed C1, review 1464 F4).
  const door = useSessionDoor('session-pr');
  const wordsId = useId();
  if (session === null) return null;
  const row = session.row;
  // The row is not read yet before the first frame, and `pr` may be absent on a cast frame (the fleet wire is a cast);
  // the section tolerates both, so the number is read tolerantly once, here.
  const pr = row?.pr ?? null;
  if (!hasPrCap(row) || pr === null) return null;
  const action = prRowAction(pr);
  if (pr.number === null && action === null) return null;
  return (
    <InspectorSection id="pr" title="PR" fold={fold ? 'pr' : undefined}>
      <div className="insp-pr">
        {/* The card's row (wave H, spec §2.7): an icon for its kind, then the cap, or the numberless state's row. */}
        {fold && <Icon name="git-pull-request" />}
        {action === null
          ? <PrKeycap pr={pr} onOpen={door.onClick} data-command={door['data-command']} notYet={door.title} />
          : (
            <>
              <span className="insp-pr-words" id={wordsId}>{prSentence(pr, row.branch ?? undefined)}</span>
              <button type="button" className="insp-link" aria-describedby={wordsId} {...door}>{action}</button>
            </>
          )}
      </div>
    </InspectorSection>
  );
}
