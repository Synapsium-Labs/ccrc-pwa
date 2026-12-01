// The session header's host for suites that render the header alone (W2 Task S2d; `session-host-test-wrapper`).
//
// `SessionHeader` no longer owns the ⋯ menu, the PR sheet or the Escape interrupt: `SessionScreen` hosts
// `SessionFlows` around it and calls `useEscapeInterrupt` once, and every menu item, chip and keycap that runs a
// session command is a `commandDoor`, run by the one `CommandLayer`. A suite that rendered `<SessionHeader {...p}/>`
// with the old handler props renders `<SessionHeaderHost {...p}/>` instead: the same props, wired the way
// `SessionScreen` wires them, so no assertion changes. One helper rather than a copy per suite (D-5676's reason), so
// the host a test mounts is the one the screen mounts.
import type { ReactNode } from 'react';
import { CommandLayer } from '../src/command/CommandLayer';
import { SessionFlows } from '../src/session/SessionFlows';
import { SessionHeader, useSessionHeaderView, type SessionHeaderProps } from '../src/session/SessionHeader';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { OVERVIEW_ID } from '../src/inspector/overviewTarget';
import { useEscapeInterrupt } from '../src/session/useEscapeInterrupt';
import { liveStatus } from '../src/session/liveStatus';

/** The header's props as they were before the lift: the flows' handlers beside the header's own. */
export interface HeaderHostProps extends SessionHeaderProps {
  onOpenTerminal: () => void;
  onChangeModel: () => void;
  onChangeEffort: () => void;
  onMoveAccount: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onOpenHistory: () => void;
  onReapWorkspace: () => void;
  /** False where the suite mounts its own `CommandLayer` (two layers would run each door twice). */
  layer?: boolean;
  /** Also draw the overview card's sections from the same inputs, after the header (session overview card wave D): the
   *  header keeps one line, and the session's other facts are the card's, so a suite that reads a fact the header drew
   *  before wave D reads it here, in `section[aria-label="Overview"]`. The sections are the card's own
   *  (`OverviewSections` over the header's own view), as the session screen draws them in an open card, under the card's own
 *  id (`OVERVIEW_ID`), which the worktree controls' focus fallback reads. */
  card?: boolean;
}

/** The overview card's body as an open card draws it, from the header's inputs. */
function CardSections({ inputs }: { inputs: SessionHeaderProps }): ReactNode {
  const view = useSessionHeaderView(inputs);
  return (
    <section id={OVERVIEW_ID} className="overview overview--column" aria-label="Overview" data-placement="column" data-open="true">
      <OverviewSections view={view} />
    </section>
  );
}

export function SessionHeaderHost(
  {
    onOpenTerminal, onChangeModel, onChangeEffort, onMoveAccount, onArchive, onRestore, onOpenHistory,
    onReapWorkspace, layer = true, card = false, ...header
  }: HeaderHostProps,
): ReactNode {
  const busy = liveStatus(header.status, header.session) === 'busy';
  useEscapeInterrupt({ busy, onInterrupt: () => header.onInterrupt('escape-key') });
  return (
    <>
      {layer && <CommandLayer openNewSession={() => {}} />}
      <SessionFlows
        session={header.session}
        title={header.session?.project ?? header.fallback?.title ?? '…'}
        actions={{
          changeModel: onChangeModel,
          changeEffort: onChangeEffort,
          openBrowser: () => {},
          openHistory: onOpenHistory,
          moveAccount: onMoveAccount,
          archive: onArchive,
          restore: onRestore,
          openTerminal: onOpenTerminal,
          reapWorkspace: onReapWorkspace,
        }}
      >
        <SessionHeader {...header} />
        {card && <CardSections inputs={header} />}
      </SessionFlows>
    </>
  );
}
