// L4: the console's first-run panel (effortless install wave 10; spec 2026-12-05 §2.7). Three steps, each with its state
// in words (never colour alone). Decisions live in `firstRunWords.ts` and on the server (`GET /api/setup`).
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
import { readFirstRunWire, type FirstRunStep, type FirstRunWire } from '../../../shared/firstRun';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { useFleetChrome } from './FleetChrome';
import { useFleetFlows } from './FleetFlows';
import { currentFirstRunStep, FIRST_RUN_STATE_LABEL, FIRST_RUN_TEXT } from './firstRunWords';
import { PROJECT_ADD_TEXT } from './projectAddWords';
import type { FirstRunStepId } from './firstRunWords';
import './firstRun.css';

export type FirstRunRead =
  | { kind: 'loading' }
  | { kind: 'absent' }
  | { kind: 'failed' }
  | { kind: 'ready'; wire: FirstRunWire };

/** Reads `api.setup()` on mount and again whenever the known-project count changes (step 2 turns done after an add) or,
 *  when the caller passes it, whether the fleet lists any session changes (step 3 turns done once a session has run, and
 *  the panel must not come back from an old answer; a count going from 3 to 4 changes no step, so it reads nothing).
 *  `/setup` passes none. An answer that is not the wire (`readFirstRunWire`) is `failed`, never steps with no states. A
 *  re-read that fails, or answers no wire, keeps a ready answer already drawn, so a drawn panel is never swapped for the
 *  plain block under a click (fix round 2); an absent re-read is a server that no longer serves the read, and is taken
 *  as said. The read has its own short limit (`SETUP_READ_MS`), after which it is `failed`. */
export function useFirstRun(hasSessions?: boolean): FirstRunRead {
  const { projects } = useFleetChrome();
  const count = projects.knownProjects.length;
  const [read, setRead] = useState<FirstRunRead>({ kind: 'loading' });
  useEffect(() => {
    let live = true;
    const failed = (): void => { if (live) setRead((was) => (was.kind === 'ready' ? was : { kind: 'failed' })); };
    api.setup().then(
      (a) => {
        if (!live) return;
        // A 200 whose body is null or a primitive is no object to ask `in` of: it is no wire, so it falls to the reader.
        if (typeof a === 'object' && a !== null && 'absent' in a) { setRead({ kind: 'absent' }); return; }
        const wire = readFirstRunWire(a);
        if (wire === null) failed(); else setRead({ kind: 'ready', wire });
      },
      failed,
    );
    return () => { live = false; };
  }, [count, hasSessions]);
  return read;
}

function StepState({ state }: { state: FirstRunStep }): ReactNode {
  return <span className="first-run-state" data-state={state}>{FIRST_RUN_STATE_LABEL[state]}</span>;
}

export function FirstRunPanel({ wire }: { wire: FirstRunWire }): ReactNode {
  const flows = useFleetFlows();
  const { projects } = useFleetChrome();
  const first = projects.knownProjects[0];
  const current: FirstRunStepId | null = currentFirstRunStep(wire);
  const startSession = (): void => (first !== undefined ? flows.openNewSessionOn(first) : flows.openNewSession());
  const item = (id: FirstRunStepId, title: string, body: ReactNode): ReactNode => (
    <li className="first-run-step" data-current={current === id ? 'true' : 'false'} aria-current={current === id ? 'step' : undefined}>
      <h3 className="first-run-step-title">{title}</h3>
      <StepState state={wire[id]} />
      {body}
    </li>
  );
  return (
    <section className="first-run" aria-label={FIRST_RUN_TEXT.pageTitle}>
      <p className="first-run-mark" aria-hidden="true">❯</p>
      <h2 className="first-run-title">{FIRST_RUN_TEXT.heading}</h2>
      <ol className="first-run-steps">
        {/* The command that finishes step 1 shows in both states (D-9471): the Accounts flow refuses the default first
            account and refuses on macOS, so its door alone could be a dead end. Armed adds that door beside it. */}
        {item('claude', FIRST_RUN_TEXT.claudeTitle, (
          <>
            <p className="first-run-copy">
              {FIRST_RUN_TEXT.darkLine} <code>{wire.claudeCommand}</code>
            </p>
            {wire.signInArmed && (
              <Button variant="ghost" onClick={() => navigate('/accounts')}>{FIRST_RUN_TEXT.armedLink}</Button>
            )}
          </>
        ))}
        {/* The Add project door keeps its one name here, as on the plain block and the runs line (fix round 2). */}
        {item('project', FIRST_RUN_TEXT.projectTitle,
          <Button variant="ghost" onClick={flows.openAddProject}>{PROJECT_ADD_TEXT.open}</Button>)}
        {item('session', FIRST_RUN_TEXT.sessionTitle,
          <Button variant="primary" onClick={startSession}>{FIRST_RUN_TEXT.startSession}</Button>)}
      </ol>
    </section>
  );
}

/** `/setup`: the panel whatever `everRan` says. */
export function SetupRoute(): ReactNode {
  const read = useFirstRun();
  // One page wrapper in every state, opening with the page's own h1 (the shell asks every routed page to say where you are).
  return (
    <div className="setup-page">
      <h1 className="setup-title">{FIRST_RUN_TEXT.pageTitle}</h1>
      {read.kind === 'loading' ? (
        <p className="shell-placeholder-copy" role="status">{FIRST_RUN_TEXT.loading}</p>
      ) : read.kind !== 'ready' ? (
        <p className="shell-placeholder-copy">{FIRST_RUN_TEXT.unavailable}</p>
      ) : (
        <FirstRunPanel wire={read.wire} />
      )}
    </div>
  );
}
